const RESYNC_MS = 50; // jump back onto the coarse clock past this much drift
const SLEW = 0.05; // share of the remaining drift corrected each read

/**
 * Follows a coarse clock that updates in steps (`heard`: the Web Audio clock, which some browsers
 * only move every 10–20 ms) by running on a fine one (`perf`: performance.now()) and easing toward
 * the coarse one, so frames advance evenly. Holds still while the coarse clock isn't `running`.
 * Reads without `at` never go backwards; `at` asks about a past moment (an input event's time).
 */
export function smoothClock() {
  let lead: number | null = null; // smoothed heard minus perf
  let last = -Infinity;
  return (heard: number, perf: number, running: boolean, at?: number) => {
    let t = heard;
    if (running) {
      const drift = heard - (perf + (lead ?? 0));
      if (lead === null || Math.abs(drift) > RESYNC_MS) lead = heard - perf;
      else lead += drift * SLEW;
      t = Math.min(at ?? perf, perf) + lead;
    } else lead = null;
    if (at !== undefined) return t;
    last = Math.max(last, t);
    return last;
  };
}
