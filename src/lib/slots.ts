/** Free start times (minutes from midnight) for one person on one day. The database checks again when saving. */
export function freeTimes(o: { open: number; close: number; step: number; minutes: number; from: number; busy: [number, number][] }): number[] {
  const out: number[] = [];
  if (o.minutes <= 0) return out;
  for (let m = o.open; m + o.minutes <= o.close; m += o.step) {
    if (m >= o.from && !o.busy.some(([a, b]) => a < m + o.minutes && b > m)) out.push(m);
  }
  return out;
}
