/**
 * Whether a place is open at a given moment, from OpenStreetMap's opening_hours.
 *
 * Reads the plain forms most places use: "24/7", "06:00-23:00", "Mo-Sa 08:00-20:00; Su 09:00-18:00". For anything it does
 * not fully understand the answer is null, unknown, because a wrong "open" sends a tired driver to a locked door.
 */
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const dayList = (text: string): number[] | null => {
  const out: number[] = [];
  for (const part of text.split(',')) {
    const [a, b, more] = part.trim().split('-').map((d) => DAYS.indexOf(d.trim()));
    if (a < 0 || b === -1 || more !== undefined) return null;
    for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === (b ?? a)) break; }
  }
  return out;
};
const minutes = (h: string, m: string) => Number(h) * 60 + Number(m);

export const openAt = (hours: string | null, when: number): boolean | null => {
  if (!hours) return null;
  if (/^24\/7$/.test(hours.trim())) return true;
  const week: [number, number][][] = Array.from({ length: 7 }, () => []);
  for (const rule of hours.split(';').map((r) => r.trim()).filter(Boolean)) {
    const m = rule.match(/^((?:[A-Z][a-z](?:\s*[-,]\s*[A-Z][a-z])*)\s+)?(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/);
    const days = m && (m[1] ? dayList(m[1]) : [0, 1, 2, 3, 4, 5, 6]);
    if (!m || !days) return null;
    const spans = /^\d/.test(m[2]) ? m[2].split(',').map((s): [number, number] => { const [, a, b, c, d] = s.match(/(\d+):(\d+)\s*-\s*(\d+):(\d+)/)!; return [minutes(a, b), minutes(c, d)]; }) : [];
    for (const d of days) week[d] = spans;
  }
  const t = new Date(when), now = t.getHours() * 60 + t.getMinutes(), today = t.getDay();
  return week[today].some(([a, b]) => (b > a ? now >= a && now < b : now >= a)) || week[(today + 6) % 7].some(([a, b]) => b <= a && now < b);
};
