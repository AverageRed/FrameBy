import type { Scene3D, SceneCamera, SceneObject } from "./types";

export const LENS_PRESETS: { mm: number; label: string; fov: number }[] = [
  { mm: 24, label: "24mm Wide", fov: 73 },
  { mm: 35, label: "35mm Cinema", fov: 54 },
  { mm: 50, label: "50mm Standard", fov: 40 },
  { mm: 85, label: "85mm Portrait", fov: 24 },
];

export function lensToFov(mm: number): number {
  const preset = LENS_PRESETS.find((p) => p.mm === mm);
  if (preset) return preset.fov;
  return Math.max(20, Math.min(80, Math.round((2 * Math.atan(18 / Math.max(14, mm)) * 180) / Math.PI)));
}

export type StageAnchor = {
  x: number;
  y: number;
  depth: number;
  scale: number;
  index: number;
  r: number;
};

type Vec3 = [number, number, number];
type Projected = { x: number; y: number; depth: number; scale: number };

function makeProjector(camera: SceneCamera, w: number, h: number): (v: Vec3) => Projected | null {
  const rad = Math.PI / 180;
  const yaw = camera.yaw * rad;
  const pitch = camera.pitch * rad;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const tx = camera.targetX ?? 0;
  const ty = camera.targetY ?? 1.1;
  const tz = camera.targetZ ?? 0;
  const focal = h / (2 * Math.tan((camera.fov * rad) / 2));

  return ([x, y, z]) => {
    const rx = x - tx;
    const ry = y - ty;
    const rz = z - tz;
    const right = rx * cos - rz * sin;
    const forward = rx * sin + rz * cos;
    const up = ry * cp + forward * sp;
    const depth = camera.distance + forward * cp - ry * sp;
    if (depth < 0.3) return null;
    return { x: w / 2 + (right * focal) / depth, y: h / 2 - (up * focal) / depth, depth, scale: focal / depth };
  };
}

function rotateY(v: Vec3, deg: number): Vec3 {
  if (!deg) return v;
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
}

function depthShade(depth: number, near = 1.5, far = 26): string {
  const t = Math.max(0, Math.min(1, 1 - (depth - near) / Math.max(1, far - near)));
  const v = Math.round(t * 255);
  return `rgb(${v},${v},${v})`;
}

/**
 * Renders the 3D pre-vis stage onto a canvas in either "shaded" (lit pre-vis with articulated mannequins)
 * or "depth" (normalized grayscale Z-depth pass for ControlNet / depth-guided generation) mode.
 */
export function render3DStage(
  canvas: HTMLCanvasElement,
  scene: Scene3D,
  options: { selectedIdx?: number; mode?: "shaded" | "depth"; showGrid?: boolean } = {},
): StageAnchor[] {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  const isDepth = options.mode === "depth";
  const selectedIdx = options.selectedIdx ?? -1;
  const project = makeProjector(scene.camera, w, h);

  if (isDepth) {
    ctx.fillStyle = "#080808";
    ctx.fillRect(0, 0, w, h);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#141522");
    bg.addColorStop(0.55, "#232439");
    bg.addColorStop(1, "#313248");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  // Floor plane & grid
  if (!isDepth && options.showGrid !== false) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#8a82b03a";
    for (let i = -12; i <= 12; i++) {
      const lines: [Vec3, Vec3][] = [
        [[i, 0, -12], [i, 0, 16]],
        [[-12, 0, i], [12, 0, i]],
      ];
      for (const [a3, b3] of lines) {
        const a = project(a3);
        const b = project(b3);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
  } else if (isDepth) {
    // Subtle depth gradient for floor horizon
    for (let z = -10; z <= 14; z += 1.5) {
      const a = project([-12, 0, z]);
      const b = project([12, 0, z]);
      const c = project([12, 0, z + 1.5]);
      const d = project([-12, 0, z + 1.5]);
      if (a && b && c && d) {
        const avgD = (a.depth + b.depth + c.depth + d.depth) / 4;
        ctx.fillStyle = depthShade(avgD, 1.5, 28);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  const drawables: { depth: number; draw: () => void }[] = [];

  const pushBox = (
    cx: number,
    cy: number,
    cz: number,
    bw: number,
    bh: number,
    bd: number,
    rotYDeg: number,
    color: string,
    edge: string,
  ) => {
    const localCorners: Vec3[] = [
      [-bw / 2, -bh / 2, -bd / 2], [bw / 2, -bh / 2, -bd / 2], [bw / 2, -bh / 2, bd / 2], [-bw / 2, -bh / 2, bd / 2],
      [-bw / 2, bh / 2, -bd / 2], [bw / 2, bh / 2, -bd / 2], [bw / 2, bh / 2, bd / 2], [-bw / 2, bh / 2, bd / 2],
    ];
    const verts = localCorners.map((pt) => {
      const r = rotateY(pt, rotYDeg);
      return project([cx + r[0], cy + r[1], cz + r[2]]);
    });
    const faces = [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
    ];
    const shades = ["cc", "a8", "84", "b4", "f0"];
    faces.forEach((idxs, j) => {
      const pts = idxs.map((k) => verts[k]);
      if (pts.some((p) => !p)) return;
      const valid = pts as Projected[];
      const depth = valid.reduce((sum, p) => sum + p.depth, 0) / 4;
      drawables.push({
        depth,
        draw: () => {
          ctx.beginPath();
          valid.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.closePath();
          ctx.fillStyle = isDepth ? depthShade(depth) : `${color}${shades[j]}`;
          ctx.fill();
          if (!isDepth) {
            ctx.strokeStyle = edge;
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        },
      });
    });
  };

  const pushLimb = (a3: Vec3, b3: Vec3, thickness: number, color: string, edge: string) => {
    const a = project(a3);
    const b = project(b3);
    if (!a || !b) return;
    const depth = (a.depth + b.depth) / 2;
    drawables.push({
      depth,
      draw: () => {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(3, thickness * ((a.scale + b.scale) / 2));
        ctx.strokeStyle = isDepth ? depthShade(depth) : color;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (!isDepth) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = edge;
          ctx.stroke();
        }
        ctx.restore();
      },
    });
  };

  const pushArticulatedPerson = (obj: SceneObject, edge: string) => {
    const rotY = obj.pose?.rotY ?? 0;
    const armL = ((obj.pose?.armL ?? 15) * Math.PI) / 180;
    const armR = ((obj.pose?.armR ?? 15) * Math.PI) / 180;
    const legSpread = ((obj.pose?.legSpread ?? 10) * Math.PI) / 180;
    const lean = ((obj.pose?.lean ?? 0) * Math.PI) / 180;
    const toWorld = (lx: number, ly: number, lz: number): Vec3 => {
      const leanedY = ly * Math.cos(lean) - lz * Math.sin(lean);
      const leanedZ = ly * Math.sin(lean) + lz * Math.cos(lean);
      const r = rotateY([lx, leanedY, leanedZ], rotY);
      return [obj.x + r[0], obj.y + r[1], obj.z + r[2]];
    };

    const h = obj.h;
    const w0 = obj.w;
    const hipY = h * 0.46;
    const shoulderY = h * 0.78;
    const headY = h * 0.9;
    const torsoW = w0 * 0.56;
    const armLen = h * 0.34;
    const legLen = h * 0.46;

    // Legs
    pushLimb(toWorld(-torsoW * 0.3, hipY, 0), toWorld(-torsoW * 0.3 - Math.sin(legSpread) * legLen * 0.5, 0.04, 0), w0 * 0.18, obj.color, edge);
    pushLimb(toWorld(torsoW * 0.3, hipY, 0), toWorld(torsoW * 0.3 + Math.sin(legSpread) * legLen * 0.5, 0.04, 0), w0 * 0.18, obj.color, edge);

    // Torso box
    const torsoMid = toWorld(0, (hipY + shoulderY) / 2, 0);
    pushBox(torsoMid[0], torsoMid[1], torsoMid[2], torsoW, shoulderY - hipY, obj.d * 0.55, rotY, obj.color, edge);

    // Arms
    pushLimb(
      toWorld(-torsoW * 0.62, shoulderY, 0),
      toWorld(-torsoW * 0.62 - Math.sin(armL) * armLen, shoulderY - Math.cos(armL) * armLen, Math.sin(armL) * 0.18),
      w0 * 0.14,
      obj.color,
      edge,
    );
    pushLimb(
      toWorld(torsoW * 0.62, shoulderY, 0),
      toWorld(torsoW * 0.62 + Math.sin(armR) * armLen, shoulderY - Math.cos(armR) * armLen, Math.sin(armR) * 0.18),
      w0 * 0.14,
      obj.color,
      edge,
    );

    // Head sphere
    const headPt = project(toWorld(0, headY, 0));
    if (headPt) {
      drawables.push({
        depth: headPt.depth,
        draw: () => {
          const r = Math.max(4, h * 0.095 * headPt.scale);
          ctx.beginPath();
          ctx.arc(headPt.x, headPt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = isDepth ? depthShade(headPt.depth) : obj.color;
          ctx.fill();
          if (!isDepth) {
            ctx.strokeStyle = edge;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        },
      });
    }
  };

  const anchors = scene.objects
    .map((obj, i): StageAnchor | null => {
      const anchor = project([obj.x, obj.y + obj.h / 2, obj.z]);
      if (!anchor) return null;
      const edge = i === selectedIdx ? "#f6d5ff" : "#1f2033";

      if (obj.shape === "box") {
        pushBox(obj.x, obj.y + obj.h / 2, obj.z, obj.w, obj.h, obj.d, obj.pose?.rotY ?? 0, obj.color, edge);
      } else if (obj.shape === "person") {
        pushArticulatedPerson(obj, edge);
      } else {
        drawables.push({
          depth: anchor.depth,
          draw: () => {
            ctx.beginPath();
            ctx.ellipse(anchor.x, anchor.y, Math.max(2, (obj.w * anchor.scale) / 2), Math.max(2, (obj.h * anchor.scale) / 2), 0, 0, Math.PI * 2);
            ctx.fillStyle = isDepth ? depthShade(anchor.depth) : obj.color;
            ctx.fill();
            if (!isDepth) {
              ctx.strokeStyle = edge;
              ctx.lineWidth = 1.3;
              ctx.stroke();
            }
          },
        });
      }

      if (!isDepth) {
        drawables.push({
          depth: anchor.depth - 0.05,
          draw: () => {
            ctx.font = "600 11px system-ui, sans-serif";
            ctx.fillStyle = i === selectedIdx ? "#f6d5ff" : "#d9d4ebcc";
            ctx.textAlign = "center";
            ctx.fillText(obj.label, anchor.x, anchor.y - Math.max(12, obj.h * anchor.scale * 0.56));
          },
        });
      }

      return { ...anchor, index: i, r: Math.max(obj.w, obj.h) * anchor.scale * 0.55 };
    })
    .filter((item): item is StageAnchor => item !== null);

  drawables.sort((a, b) => b.depth - a.depth).forEach((item) => item.draw());

  if (!isDepth) {
    const lensLabel = scene.camera.lensMm ? `${scene.camera.lensMm}mm` : `${Math.round(scene.camera.fov)}° FOV`;
    ctx.fillStyle = "rgba(15,15,24,0.72)";
    ctx.fillRect(10, 10, 128, 24);
    ctx.fillStyle = "#dcd6f7";
    ctx.font = "600 11px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`CAM · ${lensLabel} · ${scene.camera.distance.toFixed(1)}m`, 18, 26);
  }

  return anchors;
}
