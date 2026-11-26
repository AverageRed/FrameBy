import { adjustmentControls, type ImageEdits } from "./image-edits";

export function paintEditedImage(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  edits: ImageEdits,
  maxSize: number,
  showCrop = false,
): CanvasRenderingContext2D {
  const crop = (!showCrop && edits.crop) || { x: 0, y: 0, width: 1, height: 1 };
  const sw = image.naturalWidth * crop.width, sh = image.naturalHeight * crop.height;
  const angle = (showCrop ? 0 : edits.rotation) * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const width = sw * cos + sh * sin, height = sw * sin + sh * cos;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  canvas.width = Math.max(1, Math.ceil(width * scale - 1e-7));
  canvas.height = Math.max(1, Math.ceil(height * scale - 1e-7));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is unavailable.");
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.scale(!showCrop && edits.flipX ? -1 : 1, !showCrop && edits.flipY ? -1 : 1);
  ctx.drawImage(image, image.naturalWidth * crop.x, image.naturalHeight * crop.y, sw, sh, -sw * scale / 2, -sh * scale / 2, sw * scale, sh * scale);
  ctx.restore();
  if (!showCrop && adjustmentControls.some(([key]) => edits[key] !== 0)) adjustPixels(ctx, edits);
  return ctx;
}

function adjustPixels(ctx: CanvasRenderingContext2D, edits: ImageEdits) {
  const { width, height } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  const brightness = 1 + edits.brightness / 100, contrast = 1 + edits.contrast / 100;
  const saturation = 1 + edits.saturation / 100, warmth = edits.warmth * 0.48;
  const sepia = edits.sepia / 100, fade = edits.fade / 100;
  const radians = edits.hue * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  // CSS hue-rotate color matrix, applied before the saturation adjustment.
  const hue = [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
  ];
  const clamp = (value: number) => Math.min(255, Math.max(0, value));
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const hr = r * hue[0] + g * hue[1] + b * hue[2];
    const hg = r * hue[3] + g * hue[4] + b * hue[5];
    const hb = r * hue[6] + g * hue[7] + b * hue[8];
    const luma = hr * 0.213 + hg * 0.715 + hb * 0.072;
    const light = clamp(luma) / 255;
    const tone = edits.highlights * light ** 2 * 0.65 + edits.shadows * (1 - light) ** 2 * 0.65;
    const sr = luma + (hr - luma) * saturation + warmth;
    const sg = luma + (hg - luma) * saturation;
    const sb = luma + (hb - luma) * saturation - warmth;
    const tr = sr * (1 - sepia) + sepia * (0.393 * sr + 0.769 * sg + 0.189 * sb);
    const tg = sg * (1 - sepia) + sepia * (0.349 * sr + 0.686 * sg + 0.168 * sb);
    const tb = sb * (1 - sepia) + sepia * (0.272 * sr + 0.534 * sg + 0.131 * sb);
    const pixel = i / 4;
    const x = 2 * (pixel % width + 0.5) / width - 1;
    const y = 2 * (Math.floor(pixel / width) + 0.5) / height - 1;
    const shading = 1 - edits.vignette / 100 * Math.min(1, (x * x + y * y) / 2) * 0.85;
    data[i] = (((tr * brightness - 128) * contrast + 128 + tone) * (1 - fade * 0.42) + fade * 55) * shading;
    data[i + 1] = (((tg * brightness - 128) * contrast + 128 + tone) * (1 - fade * 0.42) + fade * 55) * shading;
    data[i + 2] = (((tb * brightness - 128) * contrast + 128 + tone) * (1 - fade * 0.42) + fade * 55) * shading;
  }
  if (edits.sharpness && width > 2 && height > 2) {
    const original = data.slice(), row = width * 4, strength = edits.sharpness / 190;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const offset = y * row + x * 4;
        const alpha = offset + 3;
        if (original[alpha] !== 255 || original[alpha - 4] !== 255 || original[alpha + 4] !== 255 || original[alpha - row] !== 255 || original[alpha + row] !== 255) continue;
        for (let c = 0; c < 3; c++) {
          const i = offset + c;
          data[i] = original[i] + strength * (4 * original[i] - original[i - 4] - original[i + 4] - original[i - row] - original[i + row]);
        }
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
