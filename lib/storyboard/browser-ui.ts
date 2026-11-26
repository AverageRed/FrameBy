const HTML_ESCAPE_CHARS: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const escapeHTML = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPE_CHARS[char] ?? char);
export const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? "Unexpected error.");
}


export function readData(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error || new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function imageFrom(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors && /^https:/i.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img); img.onerror = () => reject(new Error("An image could not be read."));
    img.src = src;
  });
}

export function canEdit(element: EventTarget | null): boolean {
  return element instanceof Element && element.matches("input,textarea,select,[contenteditable]");
}

export function options(items: readonly string[], value: string): string {
  return items.map((item) => "<option" + (item === value ? " selected" : "") + ">" + escapeHTML(item) + "</option>").join("");
}

export const imageFiles = "image/png,image/jpeg,image/webp,image/avif,image/svg+xml,.svg";

export type OpenStudioDialog = (title: string, markup: string, options?: { wide?: boolean; onClose?: () => void }) => HTMLElement;
export type StudioToast = (message: string, error?: boolean) => void;
