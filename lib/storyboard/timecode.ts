export function timecode(seconds: number, precision: 0 | 2 | 3 = 2): string {
  const scale = 10 ** precision;
  const units = Math.max(0, Math.round(seconds * scale));
  const whole = Math.floor(units / scale);
  const clock = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return clock.slice(precision === 3 || clock[0] ? 0 : 1).map((part) => String(part).padStart(2, "0")).join(":")
    + (precision ? "." + String(units % scale).padStart(precision, "0") : "");
}

export function timedShots<Shot extends { seconds: number }>(shots: readonly Shot[]) {
  let end = 0;
  return shots.map((shot) => {
    const start = end;
    end += shot.seconds;
    return { shot, start, end };
  });
}
