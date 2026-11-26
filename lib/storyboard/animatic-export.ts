export const animaticFrameRate = 24;
export const maxAnimaticBytes = 96 * 1024 * 1024;
export const maxAnimaticSeconds = 300;
export const maxAnimaticShots = 120;

export type AnimaticManifest = {
  width: number;
  height: number;
  clips: {
    frames: number;
    source: "still" | "motion" | "video";
    voice: boolean;
    transition?: { kind: "cut" | "crossfade" | "fade-black"; duration: number };
  }[];
  music?: { volume: number; duckVolume: number };
};
