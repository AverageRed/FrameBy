import { canEdit, clamp, errorMessage, escapeHTML, options, type OpenStudioDialog, type StudioToast } from "./browser-ui";
import { ratios } from "./guidance";
import { EditHistory } from "./history";
import { bounded } from "./project-normalization";
import { render3DStage, LENS_PRESETS, lensToFov } from "./scene3d-stage";
import type { StagePass, createWebGLStage } from "./scene3d-webgl";
import type { KeyframeGroup, Scene3D, SceneCamera, SceneObject, SceneObjectShape, StoryNode } from "./types";

type SceneDragState = {
  x: number;
  y: number;
  object: SceneObject | null;
  scale?: number;
};

type SceneAnchor = {
  x: number;
  y: number;
  depth: number;
  scale: number;
  index: number;
  r: number;
};

type ProjectedPoint = {
  x: number;
  y: number;
  depth: number;
  scale: number;
};

function starterScene(n: StoryNode): Scene3D {
  const pitch = n.camera === "Low angle" ? -7 : n.camera === "Top-down" ? 72 : n.camera === "High angle" ? 40 : 12;
  const distance = n.camera.includes("Close") ? 5 : n.camera.includes("wide") ? 15 : 10;
  return {
    camera: { yaw: n.camera === "Over the shoulder" ? -23 : 10, pitch, distance, fov: 45 },
    objects: [
      { label: "Subject", shape: "person", x: 0, y: 0, z: 0, w: 0.85, h: 2, d: 0.6, color: "#d49a79" },
      { label: "Foreground prop", shape: "box", x: 2, y: 0, z: 1, w: 1, h: 0.8, d: 1, color: "#a2a1ca" },
      { label: "Background", shape: "box", x: 0, y: 0, z: 4, w: 6, h: 3, d: 0.5, color: "#62698b" },
    ],
  };
}
export function sceneProjection(camera: SceneCamera, w: number, h: number): (coords: [number, number, number]) => ProjectedPoint | null {
  const rad = Math.PI / 180, yaw = camera.yaw * rad, pitch = camera.pitch * rad;
  const sin = Math.sin(yaw), cos = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const focal = h / (2 * Math.tan((camera.fov * rad) / 2));
  return ([x, y, z]) => {
    const right = x * cos - z * sin, forward = x * sin + z * cos;
    const up = (y - 1.1) * cp + forward * sp;
    const depth = camera.distance + forward * cp - (y - 1.1) * sp;
    if (depth < 0.3) return null;
    return { x: w / 2 + (right * focal) / depth, y: h / 2 - (up * focal) / depth, depth, scale: focal / depth };
  };
}
export function paintScene(canvas: HTMLCanvasElement, scene: Scene3D, selectedIdx = -1, mode: "shaded" | "depth" = "shaded"): SceneAnchor[] {
  return render3DStage(canvas, scene, { selectedIdx, mode });
}
export function frameDimensions(ratio: string): [number, number] {
  const [a, b] = (ratios.includes(ratio) ? ratio : "16:9").split(":").map(Number);
  return [a >= b ? 960 : Math.round((960 * a) / b), b >= a ? 960 : Math.round((960 * b) / a)];
}
export function blockoutCanvas(n: StoryNode, scene: Scene3D, selectedIdx = -1, mode: "shaded" | "depth" = "shaded"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = frameDimensions(n.ratio);
  paintScene(canvas, scene, selectedIdx, mode);
  return canvas;
}
export function dragScene(scene: Scene3D, drag: SceneDragState, dx: number, dy: number, canvasScale: number): void {
  if (drag.object) {
    const yaw = (scene.camera.yaw * Math.PI) / 180;
    const scale = canvasScale / (drag.scale || 1);
    drag.object.x = clamp(drag.object.x + (dx * Math.cos(yaw) - dy * Math.sin(yaw)) * scale, -12, 12);
    drag.object.z = clamp(drag.object.z + (-dx * Math.sin(yaw) - dy * Math.cos(yaw)) * scale, -12, 12);
  } else {
    scene.camera.yaw = ((scene.camera.yaw + dx * 0.35 + 540) % 360) - 180;
    scene.camera.pitch = clamp(scene.camera.pitch + dy * 0.24, -15, 75);
  }
}
export function openPrevisStage({
  n, group, openDialog, toast, downloadPass, draftScene, canSave, onSave,
}: {
  n: StoryNode;
  group?: KeyframeGroup;
  openDialog: OpenStudioDialog;
  toast: StudioToast;
  downloadPass: (data: string, pass: StagePass) => void;
  draftScene: () => Promise<Scene3D | null>;
  canSave: () => boolean;
  onSave: (capture: { scene: Scene3D; useSharedSet: boolean; blockoutMedia: string; depthMedia: string; normalMedia: string }, makeImage: boolean) => void;
}) {
  let useSharedSet = Boolean(group && (n.useSharedSet || group.sharedScene3D));
  const initialObjects = useSharedSet && group?.sharedScene3D?.objects?.length
    ? structuredClone(group.sharedScene3D.objects)
    : structuredClone((n.scene3D || starterScene(n)).objects);
  let scene: Scene3D = {
    camera: structuredClone((n.scene3D || starterScene(n)).camera),
    objects: initialObjects,
  };
  let index = 0;
  let drag: SceneDragState | null = null;
  let anchors: SceneAnchor[] = [];
  let working = false;
  let stageMode: StagePass = "shaded";
  let webgl: ReturnType<typeof createWebGLStage> | undefined;
  const history = new EditHistory<{ scene: Scene3D; shared: boolean; index: number }>();
  let pointerStart: ReturnType<typeof snapshot> | undefined;
  let editingField: EventTarget | null = null;
  const snapshot = () => ({ scene, shared: useSharedSet, index });
  const body = openDialog("3D Pre-Vis Stage · " + n.title,
    '<div class="blockout-layout"><div class="blockout-stage">' +
      '<div class="input-actions" style="margin-bottom:6px">' +
        LENS_PRESETS.map((lens) => '<button type="button" class="control" data-lens-mm="' + lens.mm + '">' + lens.label + '</button>').join("") +
        '<span class="grow"></span>' +
        '<button type="button" class="control" id="stage-undo">Undo</button><button type="button" class="control" id="stage-redo">Redo</button>' +
        '<label class="tiny">View <select id="block-mode" aria-label="Pre-vis render pass"><option value="shaded">Shaded</option><option value="depth">Depth</option><option value="normal" disabled>Normals</option></select></label>' +
      '</div>' +
      '<canvas aria-label="Movable 3D scene"></canvas>' +
    '</div>' +
    '<aside class="link-section">' +
      (group ? '<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="block-shared-set"' + (useSharedSet ? " checked" : "") + '><span>Shared set for “' + escapeHTML(group.name) + '” (per-shot camera bookmark)</span></label>' : "") +
      '<div class="input-actions"><button type="button" class="control" id="block-ai">Draft from references</button><button type="button" class="control" id="block-add">Add object</button></div>' +
      '<div id="block-camera" class="blockout-fields"></div><label>Object<select id="block-objects" aria-label="Scene object"></select></label><div id="block-transform" class="blockout-fields"></div>' +
      '<div id="block-pose" class="blockout-fields"></div>' +
      '<button type="button" class="ghost danger" id="block-remove">Remove object</button></aside></div>' +
    '<p class="hint" id="block-status">Drag an object to move it. Drag empty space to orbit.</p>' +
    '<div class="modal-foot"><button type="button" class="control" id="block-export-pass">Download view</button><button type="button" class="control" id="block-save">Save blockout</button><button type="button" class="primary" id="block-image">Generate image from view</button></div>',
    { wide: true, onClose: () => webgl?.dispose() });
  const dialog = body.closest("dialog")!;
  const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode) => root.querySelector<T>(selector);
  dialog.classList.add("blockout-dialog");
  const canvas = $<HTMLCanvasElement>("canvas", body)!;
  const dimensions = blockoutCanvas(n, scene);
  canvas.width = dimensions.width; canvas.height = dimensions.height;
  type ControlSpec = [string, string, number, number, number];
  const controls = (items: ControlSpec[], target: Record<string, unknown>, scope = "") =>
    items.map(([name, key, min, max, step]) => '<label>' + name + '<input aria-label="' + name + '" data-axis="' + key + '"' + (scope ? ' data-scope="' + scope + '"' : "") + ' type="number" min="' + min + '" max="' + max + '" step="' + step + '" value="' + String(target[key] ?? 0) + '"></label>').join("");
  function draw() {
    $<HTMLButtonElement>("#stage-undo", body)!.disabled = !history.canUndo;
    $<HTMLButtonElement>("#stage-redo", body)!.disabled = !history.canRedo;
    anchors = webgl ? webgl.draw(canvas, scene, stageMode, index) : paintScene(canvas, scene, index, stageMode === "depth" ? "depth" : "shaded");
  }
  void import("./scene3d-webgl").then(({ createWebGLStage }) => {
    if (!body.isConnected || !dialog.open) return;
    webgl = createWebGLStage();
    $<HTMLOptionElement>('#block-mode option[value="normal"]', body)!.disabled = false;
    $("#block-status", body)!.textContent = "Captures include shaded, depth, and normal PNG passes.";
    draw();
  }).catch(() => {
    const status = $("#block-status", body);
    if (status) status.textContent = "WebGL is unavailable. Using the 2D stage with approximate depth.";
  });
  function refresh() {
    $("#block-camera", body)!.innerHTML = controls([["Orbit yaw", "yaw", -180, 180, 1], ["Camera pitch", "pitch", -15, 75, 1], ["Camera distance", "distance", 4, 26, 0.1], ["Lens FOV", "fov", 20, 80, 1]], scene.camera);
    $("#block-objects", body)!.innerHTML = scene.objects.map((obj, i) => '<option value="' + i + '"' + (i === index ? " selected" : "") + '>' + escapeHTML(obj.label) + '</option>').join("");
    const activeObj = scene.objects[index];
    $("#block-transform", body)!.innerHTML = activeObj ? '<label>Shape<select id="block-shape">' + options(["box", "person", "sphere"], activeObj.shape) + '</select></label>' +
      '<label>Color<input id="block-color" type="color" value="' + activeObj.color + '"></label>' +
      controls([["X", "x", -12, 12, 0.1], ["Height Y", "y", 0, 8, 0.1], ["Depth Z", "z", -12, 12, 0.1],
        ["Width", "w", 0.2, 10, 0.1], ["Height", "h", 0.2, 10, 0.1], ["Depth", "d", 0.2, 10, 0.1]], activeObj) : "";
    if (activeObj) {
      activeObj.pose ??= { rotY: 0, armL: 15, armR: 15, legSpread: 10, lean: 0 };
      $("#block-pose", body)!.innerHTML = activeObj.shape === "person"
        ? controls([["Turn Y°", "rotY", -180, 180, 5], ["Left arm°", "armL", -150, 150, 5], ["Right arm°", "armR", -150, 150, 5], ["Lean°", "lean", -45, 45, 5]], activeObj.pose, "pose")
        : controls([["Turn Y°", "rotY", -180, 180, 5]], activeObj.pose, "pose");
    } else {
      $("#block-pose", body)!.innerHTML = "";
    }
    $<HTMLButtonElement>("#block-remove", body)!.disabled = !activeObj;
    for (const btnEl of body.querySelectorAll<HTMLButtonElement>("[data-lens-mm]")) {
      btnEl.classList.toggle("active", Number(btnEl.dataset.lensMm) === scene.camera.lensMm);
    }
    draw();
  }
  function step(redo: boolean) {
    const state = history.step(snapshot(), redo);
    if (!state) return;
    ({ scene, shared: useSharedSet, index } = state);
    const checkbox = $<HTMLInputElement>("#block-shared-set", body);
    if (checkbox) checkbox.checked = useSharedSet;
    refresh();
  }
  $("#stage-undo", body)!.onclick = () => step(false);
  $("#stage-redo", body)!.onclick = () => step(true);
  body.onkeydown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !canEdit(event.target)) {
      event.preventDefault();
      step(event.shiftKey);
    }
  };
  for (const lensBtn of body.querySelectorAll<HTMLButtonElement>("[data-lens-mm]")) {
    lensBtn.onclick = () => {
      history.record(snapshot());
      const mm = Number(lensBtn.dataset.lensMm);
      scene.camera.lensMm = mm;
      scene.camera.fov = lensToFov(mm);
      refresh();
    };
  }
  $<HTMLSelectElement>("#block-mode", body)!.onchange = (event) => {
    stageMode = (event.currentTarget as HTMLSelectElement).value as StagePass;
    draw();
  };
  function currentPass(pass: StagePass): string {
    const image = document.createElement("canvas");
    [image.width, image.height] = frameDimensions(n.ratio);
    if (webgl) webgl.draw(image, scene, pass, -1);
    else paintScene(image, scene, -1, pass === "depth" ? "depth" : "shaded");
    return image.toDataURL("image/png");
  }
  $("#block-export-pass", body)!.onclick = () =>
    downloadPass(currentPass(stageMode), stageMode);
  $<HTMLInputElement>("#block-shared-set", body)?.addEventListener("change", (event) => {
    history.record(snapshot());
    useSharedSet = (event.currentTarget as HTMLInputElement).checked;
    if (useSharedSet && group?.sharedScene3D?.objects?.length) {
      scene.objects = structuredClone(group.sharedScene3D.objects);
      index = Math.min(index, Math.max(0, scene.objects.length - 1));
    }
    refresh();
  });
  body.addEventListener("focusout", () => { editingField = null; });
  body.oninput = (event: Event) => {
    const field = event.target as HTMLInputElement;
    const key = field.dataset.axis;
    if (((key && field.value !== "") || field.id === "block-color") && editingField !== field) {
      history.record(snapshot());
      editingField = field;
    }
    if (key && field.value !== "") {
      if (field.dataset.scope === "pose" && scene.objects[index]) {
        const pose = (scene.objects[index].pose ??= {});
        (pose as Record<string, number>)[key] = bounded(field.value, (pose as Record<string, number>)[key] ?? 0, Number(field.min), Number(field.max));
      } else {
        const obj = (field.closest("#block-camera") ? scene.camera : scene.objects[index]) as Record<string, number>;
        obj[key] = bounded(field.value, obj[key], Number(field.min), Number(field.max));
      }
    }
    if (field.id === "block-color" && scene.objects[index]) scene.objects[index].color = field.value;
    draw();
  };
  body.onchange = (event: Event) => {
    const target = event.target as HTMLSelectElement;
    if (target.id === "block-objects") { index = Number(target.value); refresh(); }
    if (target.id === "block-shape" && scene.objects[index]) { history.record(snapshot()); scene.objects[index].shape = target.value as SceneObjectShape; refresh(); }
  };
  $("#block-add", body)!.onclick = () => {
    if (scene.objects.length >= 20) { toast("This scene already has 20 objects."); return; }
    history.record(snapshot());
    scene.objects.push({ label: "Figure " + (scene.objects.length + 1), shape: "person", x: 0, y: 0, z: 0, w: 0.85, h: 1.9, d: 0.6, color: "#b5a8ee", pose: { rotY: 0, armL: 15, armR: 15, lean: 0 } });
    index = scene.objects.length - 1; refresh();
  };
  $("#block-remove", body)!.onclick = () => { history.record(snapshot()); scene.objects.splice(index, 1); index = Math.min(index, scene.objects.length - 1); refresh(); };
  canvas.onpointerdown = (event: PointerEvent) => {
    if (event.button !== 0 || working) return;
    const r = canvas.getBoundingClientRect(), x = ((event.clientX - r.left) * canvas.width) / r.width, y = ((event.clientY - r.top) * canvas.height) / r.height;
    const hit = anchors.filter((point) => Math.hypot(point.x - x, point.y - y) < point.r).sort((a, b) => a.depth - b.depth)[0];
    if (hit) index = hit.index;
    drag = { x: event.clientX, y: event.clientY, object: hit ? scene.objects[index] : null, scale: hit?.scale };
    pointerStart = structuredClone(snapshot());
    canvas.setPointerCapture(event.pointerId); draw();
  };
  canvas.onpointermove = (event: PointerEvent) => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    dragScene(scene, drag, dx, dy, canvas.width / canvas.clientWidth);
    drag.x = event.clientX; drag.y = event.clientY; draw();
  };
  canvas.onpointerup = () => {
    if (pointerStart && JSON.stringify(pointerStart.scene) !== JSON.stringify(scene)) history.record(pointerStart);
    pointerStart = undefined; drag = null; refresh();
  };
  canvas.onpointercancel = () => {
    if (pointerStart) scene = pointerStart.scene;
    pointerStart = undefined; drag = null; refresh();
  };
  $("#block-ai", body)!.onclick = async () => {
    const button = $<HTMLButtonElement>("#block-ai", body)!;
    working = true; button.disabled = true; button.textContent = "Drafting…";
    try {
      const result = await draftScene();
      if (!body.isConnected) return;
      if (!result?.objects.length) throw new Error("No objects were returned.");
      if (body.isConnected) { history.record(snapshot()); scene = result; index = 0; refresh(); }
    } catch (error: unknown) { toast("Could not draft a blockout. " + errorMessage(error), true); }
    finally { working = false; button.disabled = false; button.textContent = "Draft from references"; }
  };
  function storeScene(makeImage: boolean) {
    if (working || !canSave()) return;
    const blockoutMedia = currentPass("shaded");
    const depthMedia = currentPass("depth");
    const normalMedia = webgl ? currentPass("normal") : "";
    dialog.close();
    onSave({ scene, useSharedSet, blockoutMedia, depthMedia, normalMedia }, makeImage);
  }
  $("#block-save", body)!.onclick = () => storeScene(false);
  $("#block-image", body)!.onclick = () => storeScene(true);
  refresh();
}
