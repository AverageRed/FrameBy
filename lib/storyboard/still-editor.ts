import { canEdit, clamp, errorMessage, escapeHTML, imageFiles, imageFrom, readData, type OpenStudioDialog, type StudioToast } from "./browser-ui";
import { icon } from "./icons";
import { adjustmentControls, describeImageEdits, imagePresets, normalizeImageEdits, type ImageCrop, type ImageEdits } from "./image-edits";
import { paintEditedImage } from "./image-edit-canvas";
import { EditHistory } from "./history";
import { stillURL } from "./project-normalization";
import type { LayerBlendMode, MarkType, NodeLayer, NodeMark, Point2D, StoryNode } from "./types";

function markGeometry(mark: NodeMark): { x: number; y: number; w: number; h: number } {
  const a = mark.points[0], b = mark.points.at(-1) ?? mark.points[0];
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}
function markShape(mark: NodeMark, i: number): string {
  const { x, y, w, h } = markGeometry(mark);
  const shape = mark.type === "box" ? '<rect x="' + x * 1000 + '" y="' + y * 1000 + '" width="' + w * 1000 + '" height="' + h * 1000 + '"/>' :
    '<polyline points="' + mark.points.map(([px, py]) => px * 1000 + "," + py * 1000).join(" ") + '"/>';
  const bx = (mark.type === "box" ? x : mark.points[0][0]) * 1000;
  const by = (mark.type === "box" ? y : mark.points[0][1]) * 1000;
  return "<g>" + shape + '<circle cx="' + clamp(bx, 16, 984) + '" cy="' + clamp(by, 16, 984) + '" r="14"/><text x="' + clamp(bx, 16, 984) + '" y="' + (clamp(by, 16, 984) + 5) + '">' + (i + 1) + "</text></g>";
}
export async function composeStill(base: string, layers: NodeLayer[], edits = normalizeImageEdits()): Promise<string> {
  const adjusted = Boolean(describeImageEdits(edits));
  if (!layers.length && !adjusted) return "";
  const [image, ...art] = await Promise.all([imageFrom(base, true), ...layers.map((layer) => imageFrom(layer.media, true))]);
  const canvas = document.createElement("canvas");
  const ctx = paintEditedImage(canvas, image, edits, adjusted ? 4096 : Infinity);
  layers.forEach((layer, i) => {
    const original = art[i];
    const w = canvas.width * layer.width;
    const h = (w * original.naturalHeight) / original.naturalWidth;
    const x = canvas.width * layer.x;
    const y = canvas.height * layer.y;
    ctx.save();
    ctx.globalAlpha = clamp(layer.opacity ?? 1, 0.05, 1);
    ctx.globalCompositeOperation = (layer.blendMode || "source-over") as GlobalCompositeOperation;
    if (layer.rotation) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.drawImage(original, -w / 2, -h / 2, w, h);
    } else {
      ctx.drawImage(original, x, y, w, h);
    }
    ctx.restore();
  });
  return canvas.toDataURL("image/png");
}
async function markedStill(base: string, marks: NodeMark[]): Promise<string> {
  const image = await imageFrom(base, true);
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!;
  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const w = canvas.width = Math.round(image.naturalWidth * scale), h = canvas.height = Math.round(image.naturalHeight * scale);
  ctx.drawImage(image, 0, 0, w, h);
  const radius = Math.max(8, Math.min(w, h) * 0.027);
  ctx.lineWidth = Math.max(3, radius * 0.25); ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.font = "bold " + Math.round(radius * 1.18) + "px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  marks.forEach((mark, i) => {
    const { x, y, w: mw, h: mh } = markGeometry(mark);
    ctx.strokeStyle = "#f83284"; ctx.fillStyle = "#f8328444";
    if (mark.type === "box") { ctx.fillRect(x * w, y * h, mw * w, mh * h); ctx.strokeRect(x * w, y * h, mw * w, mh * h); }
    else {
      ctx.beginPath();
      mark.points.forEach(([px, py], index) => (index ? ctx.lineTo(px * w, py * h) : ctx.moveTo(px * w, py * h)));
      ctx.stroke();
    }
    const bx = clamp((mark.type === "box" ? x : mark.points[0][0]) * w, radius, w - radius);
    const by = clamp((mark.type === "box" ? y : mark.points[0][1]) * h, radius, h - radius);
    ctx.fillStyle = "#d50f62"; ctx.beginPath(); ctx.arc(bx, by, radius, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(String(i + 1), bx, by);
  });
  return canvas.toDataURL("image/jpeg", 0.88);
}
export function openStillEditor({
  n, base, original, seedLayers, openDialog, filePicker, toast, stampLayer, saveRevision, savePlacement,
}: {
  n: StoryNode;
  base: string;
  original: string;
  seedLayers: NodeLayer[] | null;
  openDialog: OpenStudioDialog;
  filePicker: (accept: string, action: (file: File) => void | Promise<void>) => void;
  toast: StudioToast;
  stampLayer: (layer: NodeLayer) => Promise<void>;
  saveRevision: (marks: NodeMark[], base: string, markup: string, source: string, layers: NodeLayer[], edits?: ImageEdits) => void;
  savePlacement: (layers: NodeLayer[], media: string, source: string, edits?: ImageEdits) => void;
}) {
  let source = original;
  let edits = normalizeImageEdits(n.imageEdits);
  const priorMarks = n.markupBase === base ? n.marks || [] : [];
  let marks: NodeMark[] = structuredClone(priorMarks);
  let layers: NodeLayer[] = structuredClone(n.layers || []);
  if (seedLayers) layers.push(...seedLayers.slice(0, Math.max(0, 32 - layers.length)));
  let tool: MarkType | "place" | "adjust" | "crop" = seedLayers ? "place" : "adjust", previewMarks = true, working = false, live: NodeMark | null = null, drag: { id: number; dx: number; dy: number } | null = null;
  const history = new EditHistory<ReturnType<typeof snapshot>>();
  let editingField: EventTarget | null = null;
  let draftBefore: ReturnType<typeof snapshot> | undefined;
  function snapshot() { return { marks, layers, layerIndex, source, edits }; }
  let cropStart: Point2D | null = null;
  let cropDraft: ImageCrop | undefined;
  let layerIndex = layers.length - 1;
  const body = openDialog("Image Studio · " + n.title,
    '<div class="studio-main"><div class="studio-stage"><img alt="Still being edited" draggable="false"><canvas aria-label="Edited still" hidden></canvas><div class="studio-crop-guide" hidden></div><div class="studio-overlays"></div><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Markup canvas"></svg></div><p class="hint" id="studio-empty">Import an image to start editing.</p></div>' +
    '<aside class="studio-side"><div class="input-actions"><button class="control" id="tool-adjust">Adjust</button><button class="control" id="tool-crop">Crop</button><button class="control" id="tool-box">Box</button><button class="control" id="tool-brush">Brush</button><button class="control" id="tool-place">Place original</button></div>' +
    '<div class="input-actions"><button class="control" id="mark-undo">Undo</button><button class="control" id="mark-redo">Redo</button></div>' +
    '<div class="input-actions"><button class="control" id="studio-upload">Import image</button><button class="control" id="studio-reset">Reset adjustments</button></div>' +
    '<section id="studio-adjustments" class="link-section"><label>Filter preset<select id="studio-preset">' +
      '<option value="" disabled>Custom adjustments</option>' + Object.keys(imagePresets).map((key) => '<option>' + escapeHTML(key) + '</option>').join("") + '</select></label>' +
      '<div class="input-actions"><button class="control" id="rotate-left" aria-label="Rotate left 90 degrees">↶ 90°</button><button class="control" id="rotate-right" aria-label="Rotate right 90 degrees">↷ 90°</button><button class="control" id="flip-x">Flip H</button><button class="control" id="flip-y">Flip V</button></div>' +
      '<div class="image-adjustments">' + [["rotation", "Rotation", -180, 180], ...adjustmentControls].map(([key, label, min, max]) =>
        '<label><span>' + label + ' <output data-adjust-value="' + key + '"></output></span><input data-adjust="' + key + '" type="range" min="' + min + '" max="' + max + '"></label>',
      ).join("") + '</div></section>' +
    '<section id="studio-crop" class="link-section"><p class="hint">Drag a rectangle on the original image to crop it.</p><div class="input-actions"><button class="control" id="apply-crop">Preview crop</button><button class="control" id="clear-crop">Clear crop</button></div></section>' +
    '<p class="hint" id="studio-preview-error" role="status" hidden></p>' +
    '<button class="primary" id="save-image">Save image edits</button>' +
    '<div id="studio-marks" class="link-section"><button class="control" id="mark-toggle">Hide marks</button>' +
    '<p class="tiny">Highlight areas and give each mark an edit instruction. Save the revision as a new variant.</p><div id="mark-list" class="link-section"></div>' +
    '<button class="primary" id="save-marked">Save revision variant</button></div>' +
    '<div id="studio-layers" class="link-section" hidden><p class="tiny">Drag artwork on the image. Placement uses the original pixels and transparency.</p>' +
    '<div class="input-actions"><button class="control" id="add-art">Import artwork</button></div><div id="layer-list" class="link-section"></div>' +
    '<div id="layer-controls"></div><button class="primary" id="save-placement">Save placement</button></div></aside>', { wide: true });
  const dialog = body.closest("dialog")!;
  const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode) => root.querySelector<T>(selector);
  dialog.classList.add("studio-dialog");
  const stage = $<HTMLElement>(".studio-stage", body)!, img = $<HTMLImageElement>("img", stage)!, svg = $<SVGSVGElement>("svg", stage)!, overlays = $<HTMLElement>(".studio-overlays", stage)!;
  const canvas = $<HTMLCanvasElement>("canvas", stage)!;
  const cropGuide = $(".studio-crop-guide", stage)!;
  const empty = $("#studio-empty", body)!;
  const previewError = $("#studio-preview-error", body)!;
  const tools = ["adjust", "crop", "box", "brush", "place"] as const;
  let frame = 0;
  let previewSource = "";
  let requestSource = "";
  function showCropGuide() {
    const crop = cropDraft || edits.crop;
    cropGuide.hidden = tool !== "crop" || !crop;
    if (crop) Object.assign(cropGuide.style, {
      left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.width * 100 + "%", height: crop.height * 100 + "%",
    });
  }
  function refreshPreview() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!body.isConnected || !dialog.open) return;
      stage.hidden = !source;
      empty.hidden = Boolean(source);
      if (!source) { previewError.hidden = true; return; }
      if (requestSource !== source) {
        requestSource = source;
        previewSource = "";
        if (/^https:/i.test(source)) img.crossOrigin = "anonymous";
        else img.removeAttribute("crossorigin");
        img.src = source;
        return;
      }
      if (previewSource !== source) return;
      const painted = tool === "crop" || Boolean(describeImageEdits(edits));
      try {
        if (painted) paintEditedImage(canvas, img, edits, 1000, tool === "crop");
        img.hidden = painted;
        canvas.hidden = !painted;
        const ratio = painted ? canvas.width / canvas.height : img.naturalWidth / img.naturalHeight;
        stage.style.setProperty("--ratio", String(ratio));
        previewError.hidden = true;
        showCropGuide();
      } catch {
        img.hidden = false;
        canvas.hidden = true;
        previewError.textContent = "This image could not be adjusted. Import a local copy to edit it.";
        previewError.hidden = false;
      }
    });
  }
  img.onload = () => { previewSource = requestSource; refreshPreview(); };
  img.onerror = () => {
    if (img.crossOrigin === "anonymous") {
      img.removeAttribute("crossorigin");
      img.src = requestSource;
      return;
    }
    previewError.textContent = "Could not load this image.";
    previewError.hidden = false;
  };
  function refreshAdjustmentValues() {
    for (const field of body.querySelectorAll<HTMLInputElement>("[data-adjust]")) {
      const key = field.dataset.adjust as "rotation" | (typeof adjustmentControls)[number][0];
      field.value = String(edits[key]);
      $(`[data-adjust-value="${key}"]`, body)!.textContent = field.value + (key === "rotation" || key === "hue" ? "°" : "");
    }
    const preset = $<HTMLSelectElement>("#studio-preset", body)!;
    preset.value = edits.preset ?? (adjustmentControls.some(([key]) => edits[key]) ? "" : "Original");
    $("#flip-x", body)!.setAttribute("aria-pressed", String(edits.flipX));
    $("#flip-y", body)!.setAttribute("aria-pressed", String(edits.flipY));
    $<HTMLButtonElement>("#studio-reset", body)!.disabled = working || !describeImageEdits(edits);
  }
  function historyControls() {
    $<HTMLButtonElement>("#mark-undo", body)!.disabled = !history.canUndo;
    $<HTMLButtonElement>("#mark-redo", body)!.disabled = !history.canRedo;
  }
  function record() { editingField = null; history.record(snapshot()); historyControls(); }
  function recordField(event: Event) {
    if (editingField !== event.target) { record(); editingField = event.target; }
  }
  function draw() {
    svg.innerHTML = previewMarks ? [...marks, ...(live ? [live] : [])].map((mark, i) => markShape(mark, i)).join("") : "";
  }
  function place() {
    const cssBlend = (b?: LayerBlendMode) => (b === "multiply" || b === "screen" || b === "overlay" ? b : "normal");
    overlays.innerHTML = layers.map((layer, i) =>
      '<img data-layer="' + i + '" draggable="false" alt="' + escapeHTML(layer.title) + '" src="' + escapeHTML(layer.media) +
      '" style="left:' + layer.x * 100 + "%;top:" + layer.y * 100 + "%;width:" + layer.width * 100 +
      "%;opacity:" + (layer.opacity ?? 1) + ";mix-blend-mode:" + cssBlend(layer.blendMode) +
      (layer.rotation ? ";transform:rotate(" + layer.rotation + "deg)" : "") +
      '"' + (tool === "place" && i === layerIndex ? ' class="layer-selected"' : "") + '>',
    ).join("");
  }
  function refresh() {
    stage.classList.toggle("placing", tool === "place");
    stage.classList.toggle("cropping", tool === "crop");
    stage.classList.toggle("adjusting", tool === "adjust");
    for (const key of tools) $("#tool-" + key, body)!.setAttribute("aria-pressed", String(key === tool));
    $("#studio-marks", body)!.hidden = tool !== "box" && tool !== "brush";
    $("#studio-layers", body)!.hidden = tool !== "place";
    $("#studio-crop", body)!.hidden = tool !== "crop";
    $<HTMLButtonElement>("#clear-crop", body)!.disabled = working || !edits.crop;
    $("#studio-adjustments", body)!.hidden = tool !== "adjust" || !source;
    for (const key of tools) $<HTMLButtonElement>("#tool-" + key, body)!.disabled = working || (!source && key !== "adjust");
    $<HTMLButtonElement>("#save-image", body)!.disabled = working || !source;
    $<HTMLButtonElement>("#studio-upload", body)!.disabled = working;
    refreshAdjustmentValues();
    refreshPreview();
    historyControls();
    $("#mark-toggle", body)!.textContent = previewMarks ? "Hide marks" : "Show marks";
    $<HTMLButtonElement>("#save-marked", body)!.disabled = !marks.length || working;
    $<HTMLButtonElement>("#save-placement", body)!.disabled = working || !source;
    $("#mark-list", body)!.innerHTML = marks.map((mark, i) => '<label class="mark-row"><span>Mark ' + (i + 1) + '</span><input aria-label="Instruction for mark ' + (i + 1) + '" data-note="' + i + '" maxlength="800" value="' + escapeHTML(mark.note) + '" placeholder="What should change?"><button type="button" class="icon sm" data-remove-mark="' + i + '" aria-label="Remove mark ' + (i + 1) + '">' + icon("close") + '</button></label>').join("");
    $("#layer-list", body)!.innerHTML = layers.map((layer, i) => '<button type="button" class="control" aria-pressed="' + (layerIndex === i) + '" data-pick-layer="' + i + '">' + (i + 1) + ". " + escapeHTML(layer.title) + '</button>').join("");
    const layer = layers[layerIndex];
    $("#layer-controls", body)!.innerHTML = layer
      ? '<label class="tiny">Artwork width <input id="layer-width" type="range" min="2" max="100" value="' + Math.round(layer.width * 100) + '"></label>' +
        '<div class="field-row"><label class="tiny">X (%)<input id="layer-x" type="number" min="0" max="99" value="' + Math.round(layer.x * 100) + '"></label><label class="tiny">Y (%)<input id="layer-y" type="number" min="0" max="99" value="' + Math.round(layer.y * 100) + '"></label></div>' +
        '<div class="field-row"><label class="tiny">Rotation (°)<input id="layer-rotation" type="number" min="-180" max="180" value="' + Math.round(layer.rotation ?? 0) + '"></label>' +
        '<label class="tiny">Opacity (%)<input id="layer-opacity" type="number" min="5" max="100" value="' + Math.round((layer.opacity ?? 1) * 100) + '"></label></div>' +
        '<label class="tiny">Blend mode<select id="layer-blend">' +
          (["source-over", "multiply", "screen", "overlay"] as const).map((bm) => '<option value="' + bm + '"' + ((layer.blendMode || "source-over") === bm ? " selected" : "") + '>' + (bm === "source-over" ? "Normal" : bm[0].toUpperCase() + bm.slice(1)) + '</option>').join("") +
        '</select></label>' +
        '<div class="input-actions">' +
          '<button type="button" id="layer-up" class="control"' + (layerIndex >= layers.length - 1 ? " disabled" : "") + '>Bring forward</button>' +
          '<button type="button" id="layer-down" class="control"' + (layerIndex <= 0 ? " disabled" : "") + '>Send back</button>' +
        '</div>' +
        '<div class="input-actions">' +
          (n?.groupId ? '<button type="button" id="stamp-group-layer" class="control">Apply layer to all shots in group</button>' : "") +
          '<button type="button" id="remove-art" class="ghost danger">Remove artwork</button>' +
        '</div>'
      : "";
    if (layer) {
      const specs: [string, "width" | "x" | "y", number][] = [["width", "width", 1], ["x", "x", 0.99], ["y", "y", 0.99]];
      for (const [key, property, max] of specs) {
        $<HTMLInputElement>("#layer-" + key, body)!.oninput = (event: Event) => {
          recordField(event);
          layer[property] = clamp(Number((event.target as HTMLInputElement).value) / 100, key === "width" ? 0.02 : 0, max);
          place();
        };
      }
      $<HTMLInputElement>("#layer-rotation", body)!.oninput = (event: Event) => {
        recordField(event);
        layer.rotation = clamp(Number((event.target as HTMLInputElement).value) || 0, -180, 180);
        place();
      };
      $<HTMLInputElement>("#layer-opacity", body)!.oninput = (event: Event) => {
        recordField(event);
        layer.opacity = clamp((Number((event.target as HTMLInputElement).value) || 100) / 100, 0.05, 1);
        place();
      };
      $<HTMLSelectElement>("#layer-blend", body)!.onchange = (event: Event) => {
        recordField(event);
        layer.blendMode = ((event.target as HTMLSelectElement).value || "source-over") as LayerBlendMode;
        place();
      };
      $("#layer-up", body)!.onclick = () => {
        if (layerIndex >= layers.length - 1) return;
        record();
        [layers[layerIndex], layers[layerIndex + 1]] = [layers[layerIndex + 1], layers[layerIndex]];
        layerIndex += 1; refresh();
      };
      $("#layer-down", body)!.onclick = () => {
        if (layerIndex <= 0) return;
        record();
        [layers[layerIndex], layers[layerIndex - 1]] = [layers[layerIndex - 1], layers[layerIndex]];
        layerIndex -= 1; refresh();
      };
      $("#stamp-group-layer", body)?.addEventListener("click", () => {
        const stampedLayer = structuredClone(layer);
        void transact(() => stampLayer(stampedLayer));
      });
      $("#remove-art", body)!.onclick = () => { record(); layers.splice(layerIndex, 1); layerIndex = Math.min(layerIndex, layers.length - 1); refresh(); };
    }
    draw(); place();
  }
  function point(event: PointerEvent): Point2D {
    const r = stage.getBoundingClientRect();
    return [clamp((event.clientX - r.left) / r.width, 0, 1), clamp((event.clientY - r.top) / r.height, 0, 1)];
  }
  stage.onpointerdown = (event: PointerEvent) => {
    if (event.button !== 0 || working || tool === "adjust" || previewSource !== source) return;
    const pt = point(event);
    const target = event.target as HTMLElement;
    if (tool === "crop") {
      cropStart = pt;
      cropDraft = undefined;
    } else if (tool === "place") {
      if (!target.matches("[data-layer]")) return;
      layerIndex = Number(target.dataset.layer);
      const layer = layers[layerIndex];
      draftBefore = structuredClone(snapshot());
      drag = { id: event.pointerId, dx: pt[0] - layer.x, dy: pt[1] - layer.y };
      refresh();
    } else {
      if (marks.length >= 60) return;
      previewMarks = true;
      live = { type: tool, points: [pt, pt], note: "" };
    }
    stage.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = (event: PointerEvent) => {
    if (!drag && !live && !cropStart) return;
    const pt = point(event);
    if (cropStart) {
      cropDraft = {
        x: Math.min(cropStart[0], pt[0]), y: Math.min(cropStart[1], pt[1]),
        width: Math.abs(cropStart[0] - pt[0]), height: Math.abs(cropStart[1] - pt[1]),
      };
      showCropGuide();
    } else if (drag?.id === event.pointerId) {
      const layer = layers[layerIndex];
      const snap = (v: number, targets: number[]) => {
        for (const t of targets) if (Math.abs(v - t) < 0.02) return t;
        return v;
      };
      const rawX = clamp(pt[0] - drag.dx, 0, 0.99);
      const rawY = clamp(pt[1] - drag.dy, 0, 0.99);
      layer.x = snap(rawX, [0.05, 0.1, 0.5 - layer.width / 2, 0.9 - layer.width, 0.95 - layer.width]);
      layer.y = snap(rawY, [0.05, 0.1, 0.45, 0.85, 0.9]);
      place();
    } else if (live) {
      if (live.type === "box") live.points[1] = pt;
      else if (live.points.length < 2500) live.points.push(pt);
      draw();
    }
  };
  stage.onpointerup = () => {
    if (cropStart) {
      const crop = cropDraft;
      cropStart = null; cropDraft = undefined;
      if (crop && crop.width >= 0.02 && crop.height >= 0.02) {
        record(); edits = normalizeImageEdits({ ...edits, crop });
      }
      refresh();
      return;
    }
    if (drag) {
      if (draftBefore && JSON.stringify(draftBefore.layers) !== JSON.stringify(layers)) history.record(draftBefore);
      drag = null; draftBefore = undefined; refresh(); return;
    }
    if (!live) return;
    const mark = live; live = null;
    const endPt = mark.points.at(-1) ?? mark.points[0];
    const length = Math.hypot(endPt[0] - mark.points[0][0], endPt[1] - mark.points[0][1]);
    if (length > 0.005 || mark.points.length > 5) { record(); marks.push(mark); }
    refresh();
    if (marks.at(-1) === mark) $<HTMLInputElement>('[data-note="' + (marks.length - 1) + '"]', body)?.focus();
  };
  stage.onpointercancel = () => {
    if (draftBefore) layers = draftBefore.layers;
    draftBefore = undefined; drag = null; live = null; cropStart = null; cropDraft = undefined; refresh();
  };
  for (const key of tools) $("#tool-" + key, body)!.onclick = () => { tool = key; refresh(); };
  function step(redo: boolean) {
    if (working) return;
    const next = history.step(snapshot(), redo);
    if (next) { ({ marks, layers, layerIndex, source, edits } = next);
      if (!source) tool = "adjust"; editingField = null; refresh(); }
  }
  $("#mark-undo", body)!.onclick = () => step(false);
  $("#mark-redo", body)!.onclick = () => step(true);
  $("#mark-toggle", body)!.onclick = () => { previewMarks = !previewMarks; draw(); $("#mark-toggle", body)!.textContent = previewMarks ? "Hide marks" : "Show marks"; };
  body.onkeydown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && (!canEdit(event.target) || (event.target instanceof HTMLInputElement && event.target.type === "range"))) {
      event.preventDefault(); step(event.shiftKey);
    }
  };
  function changeEdits(next: ImageEdits) {
    record();
    edits = next;
    refresh();
  }
  $<HTMLSelectElement>("#studio-preset", body)!.onchange = (event) => {
    const preset = (event.target as HTMLSelectElement).value as keyof typeof imagePresets;
    const tone = Object.fromEntries(adjustmentControls.map(([key]) => [key, 0]));
    changeEdits(normalizeImageEdits({ ...edits, ...tone, ...imagePresets[preset], preset }));
  };
  $("#studio-reset", body)!.onclick = () => changeEdits(normalizeImageEdits());
  $("#apply-crop", body)!.onclick = () => { tool = "adjust"; refresh(); };
  $("#clear-crop", body)!.onclick = () => {
    if (edits.crop) changeEdits({ ...edits, crop: undefined });
  };
  for (const [id, amount] of [["rotate-left", -90], ["rotate-right", 90]] as const) {
    $("#" + id, body)!.onclick = () => changeEdits({ ...edits, rotation: ((edits.rotation + amount + 540) % 360) - 180 });
  }
  $("#flip-x", body)!.onclick = () => changeEdits({ ...edits, flipX: !edits.flipX });
  $("#flip-y", body)!.onclick = () => changeEdits({ ...edits, flipY: !edits.flipY });
  body.addEventListener("change", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.matches("[data-adjust]")) editingField = null;
  });
  $("#studio-upload", body)!.onclick = () => filePicker(imageFiles + ",image/gif", async (file) => {
    if (file.size > 20 * 1024 * 1024) throw new Error("Choose an image smaller than 20 MB.");
    const media = stillURL(await readData(file));
    if (!media) throw new Error("Choose a supported image.");
    await imageFrom(media);
    if (!body.isConnected || !dialog.open || working) return;
    record(); source = media; edits = normalizeImageEdits(); marks = []; tool = "adjust"; refresh();
  });
  body.addEventListener("focusout", () => { editingField = null; });
  body.oninput = (event: Event) => {
    const target = event.target as HTMLInputElement;
    if (target.matches("[data-adjust]")) {
      const key = target.dataset.adjust as "rotation" | (typeof adjustmentControls)[number][0];
      recordField(event);
      edits = { ...edits, [key]: Number(target.value), ...(key === "rotation" ? {} : { preset: undefined }) };
      refreshAdjustmentValues();
      refreshPreview();
    } else if (target.matches("[data-note]")) {
      recordField(event);
      marks[Number(target.dataset.note)].note = target.value;
    }
  };
  body.onclick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const remove = target?.closest<HTMLElement>("[data-remove-mark]"), layer = target?.closest<HTMLElement>("[data-pick-layer]");
    if (remove) { record(); marks.splice(Number(remove.dataset.removeMark), 1); refresh(); }
    if (layer) { layerIndex = Number(layer.dataset.pickLayer); refresh(); }
  };
  $("#add-art", body)!.onclick = () => filePicker(imageFiles, async (file) => {
    if (layers.length >= 32) throw new Error("This composition already has 32 layers.");
    if (file.size > 20 * 1024 * 1024) throw new Error("Choose artwork smaller than 20 MB.");
    const media = stillURL(await readData(file));
    if (!media) throw new Error("Choose a PNG, SVG, or other supported image.");
    await imageFrom(media, true);
    record();
      layers.push({ title: file.name, media, x: 0.12, y: 0.12, width: 0.23 }); layerIndex = layers.length - 1; refresh();
  });
  async function transact(work: () => Promise<void>) {
    if (working) return;
    working = true;
    for (const element of body.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input,select,button")) element.disabled = true;
    try { await work(); }
    catch (error: unknown) { toast("Could not save this edit. " + errorMessage(error), true); }
    finally {
      working = false;
      if (body.isConnected && dialog.open) {
        for (const element of body.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input,select,button")) element.disabled = false;
        refresh();
      }
    }
  }
  $("#save-marked", body)!.onclick = () => transact(async () => {
    const snapshot = structuredClone(marks);
    const adjusted = Boolean(describeImageEdits(edits));
    const display = await composeStill(source, layers, edits) || source;
    const markup = await markedStill(display, snapshot);
    if (!body.isConnected || !dialog.open) return;
    saveRevision(snapshot, display, markup, source, structuredClone(layers), adjusted ? edits : undefined);
    dialog.close(); toast("Revision variant saved. Generate it to apply the marked edits.");
  });
  async function saveImage() {
    const placement = tool === "place";
    const snapshot = structuredClone(layers), compositionMedia = await composeStill(source, snapshot, edits);
    if (!body.isConnected || !dialog.open) return;
    savePlacement(snapshot, compositionMedia, source, describeImageEdits(edits) ? edits : undefined);
    dialog.close();
    toast(placement ? "Artwork placement saved." : "Image saved to this node.");
  }
  $("#save-placement", body)!.onclick = $("#save-image", body)!.onclick = () => transact(saveImage);
  refresh();
}

