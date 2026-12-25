/** All times in ms. `alerts` are moments the forecast was warning; `closures` are camera-confirmed eye closures. */
export const GAP = 10_000;      // warnings closer than this are one warning
export const HORIZON = 120_000; // a warning counts for a closure up to two minutes later

export const warningStats = (alerts: number[], closures: number[], from: number, to: number) => {
  const group = (times: number[]) => {
    const out: { start: number; end: number }[] = [];
    for (const t of [...times].sort((a, b) => a - b)) {
      const last = out[out.length - 1];
      if (last && t - last.end <= GAP) last.end = t;
      else out.push({ start: t, end: t });
    }
    return out;
  };
  const warnings = group(alerts), events = group(closures);
  const used = new Set<number>();
  const leads: number[] = [];
  let late = 0;
  events.forEach((e, k) => {
    const since = Math.max(e.start - HORIZON, k ? events[k - 1].end : -Infinity);
    const i = warnings.findIndex((w) => w.end >= since && w.start <= e.end + GAP);
    if (i < 0) return;
    used.add(i);
    if (warnings[i].start < e.start) leads.push((e.start - Math.max(warnings[i].start, since)) / 1000);
    else late++;
  });
  const sorted = [...leads].sort((a, b) => a - b), m = sorted.length >> 1;
  const falseAlarms = warnings.length - used.size, hours = (to - from) / 3_600_000;
  return {
    closures: events.length, warnedBefore: leads.length, missedOrLate: events.length - leads.length, late,
    medianLeadSec: sorted.length ? (sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2) : null,
    falseAlarms, falseAlarmsPerHour: hours > 0 ? falseAlarms / hours : null
  };
};
