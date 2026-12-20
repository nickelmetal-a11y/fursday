// The pass and kill lines for the Admin growth page. Each hypothesis names the live number it is read on
// (`metric` returns { num, den } from the growth report), the pass line and the kill line as percentages,
// and whether higher is better. With fewer than 100 in the denominator the reading is a range
// (Wilson 95% interval), and a verdict is given only when the whole range is past a line.

export const wilson = (num, den, z = 1.96) => {
  if (!den) return null;
  const p = num / den;
  const d = 1 + (z * z) / den;
  const centre = (p + (z * z) / (2 * den)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / den + (z * z) / (4 * den * den))) / d;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
};

export const HYPOTHESES = [];

export function readout(h, report) {
  if (h.manual) return { text: 'Enter by hand', verdict: 'Manual', tone: 'neutral' };
  if (h.untestable) return { text: '—', verdict: "Can't test yet", tone: 'neutral' };
  const m = h.metric(report);
  if (!m || !m.den) return { text: 'No data', verdict: 'No data', tone: 'neutral' };
  const p = m.num / m.den;
  const range = wilson(m.num, m.den);
  const shown = Math.round(p * 100) + '% (' + m.num + ' of ' + m.den + ')';
  const text = m.den < 100 ? shown + ', likely ' + Math.round(range.low * 100) + '–' + Math.round(range.high * 100) + '%' : shown;
  const better = h.higherIsBetter !== false;
  const passed = better ? range.low * 100 >= h.passAt : range.high * 100 <= h.passAt;
  const killed = better ? range.high * 100 < h.killAt : range.low * 100 > h.killAt;
  if (passed) return { text, verdict: 'Pass', tone: 'success' };
  if (killed) return { text, verdict: 'Kill', tone: 'danger' };
  return { text, verdict: 'Keep testing', tone: 'warning' };
}
