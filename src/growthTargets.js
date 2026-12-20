// The pass and kill lines for the Admin growth page (H1 to H13). Each hypothesis has a `type`:
//   pct    metric(report) -> { num, den }; passAt / killAt in percent; higherIsBetter false flips the direction.
//   count  metric(report) -> { value }; pass at or above passAt, kill below killBelow.
//   ratio  metric(report) -> { a: {num, den}, b: {num, den} }; pass when a is at least `times` x b, kill when a is below b.
//   avg    metric(report) -> { n, value }; pass at or above passAt, kill below killBelow.
//   cost   metric(report) -> { spend, families }; lower is better, pass at or below passAt, kill above killAbove.
//   manual (offline survey) and untestable (feature not built) show no verdict.
// With fewer than 100 in a percentage the reading is a 95% range (Wilson). A verdict is given only when the
// whole range is past the line; otherwise "Keep testing".

export const wilson = (num, den, z = 1.96) => {
  if (!den) return null;
  const p = num / den;
  const d = 1 + (z * z) / den;
  const centre = (p + (z * z) / (2 * den)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / den + (z * z) / (4 * den * den))) / d;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
};

const m = (report) => report?.measures || {};
const rupees = (n) => 'Rs.' + Math.round(n).toLocaleString('en-IN');

export const HYPOTHESES = [
  { id: 'H1', type: 'manual', name: 'A care problem exists', pass: '40%+ of 100 surveyed', kill: 'Under 20%', note: () => 'Offline survey: a missed walk, no backup or a travel-care problem in the last 3 months.' },
  { id: 'H2', type: 'count', name: 'Parents pay online in advance', pass: '20+ families', kill: 'Fewer than 5', passAt: 20, killBelow: 5,
    metric: r => ({ value: m(r).boarding?.parents ?? 0 }), unit: 'families', note: () => 'Parents with a paid boarding booking in the window. Choose the window that matches the 10 pre-sale days.' },
  { id: 'H3', type: 'ratio', name: 'Boarding is the better entry', pass: 'Boarding rate 2x the walk rate', kill: 'Below the walk rate', times: 2,
    metric: r => ({ a: { num: m(r).boarding?.paid ?? 0, den: m(r).boarding?.requested ?? 0 }, b: { num: m(r).walk?.paid ?? 0, den: m(r).walk?.requested ?? 0 } }), note: () => 'Request to paid, boarding against 30 and 60 minute walks.' },
  { id: 'H4', type: 'pct', name: 'All-in +15% price accepted', pass: '50%+', kill: 'Under 25%', passAt: 50, killAt: 25,
    metric: r => ({ num: Math.min(r.funnel.paid, r.funnel.checkout), den: r.funnel.checkout }), note: () => 'Paid, out of checkouts opened.' },
  { id: 'H5', type: 'count', name: 'Enough hosts in one area', pass: '10 hosts', kill: 'Fewer than 4', passAt: 10, killBelow: 4,
    metric: r => ({ value: m(r).cluster?.hosts ?? 0 }), unit: 'hosts', note: r => m(r).cluster?.area ? 'Live and unpaused in ' + m(r).cluster.area + ' (' + (m(r).cluster.live ?? 0) + ' live in all).' : 'No area has a live host yet.' },
  { id: 'H6', type: 'count', name: 'Walkers bring their families', pass: '3 of 10 approached', kill: 'None', passAt: 3, killBelow: 1,
    metric: r => ({ value: m(r).host_link_hosts ?? 0 }), unit: 'hosts', note: () => 'Hosts with a booking from a family that joined through their own link. The number approached is yours to count.' },
  { id: 'H7', type: 'pct', name: 'Hosts reply fast', pass: '80%+ in 2h and 70%+ accepted', kill: 'Under 50% in 2h', passAt: 80, killAt: 50,
    metric: r => ({ num: r.reply.within_2h, den: r.reply.due_2h }),
    extra: { label: 'accepted', atLeast: 70, metric: r => ({ num: Math.min(r.reply.accepted, r.reply.answered), den: r.reply.answered }) },
    note: () => 'Requests at least 2 hours old that the host accepted or declined within 2 hours.' },
  { id: 'H8', type: 'manual', name: 'Trust features drive choice', pass: '6 of 10 interviewed', kill: '2 or fewer', note: r => {
    const l = m(r).verified_lift;
    if (!l || !(l.views_v && l.views_n)) return 'Interviews are offline. Requests per profile view, Verified against not, show here once there are views on both.';
    const a = (100 * l.req_v) / l.views_v, b = (100 * l.req_n) / l.views_n;
    return 'Requests per 100 profile views: Verified ' + a.toFixed(1) + ', others ' + b.toFixed(1) + (b ? ' (' + (a / b).toFixed(1) + 'x; aim for 1.5x).' : '.');
  } },
  { id: 'H9', type: 'pct', name: 'Families rebook in the app', pass: '50%+', kill: 'Under 25%', passAt: 50, killAt: 25,
    metric: r => ({ num: m(r).rebook30?.rebooked ?? 0, den: m(r).rebook30?.eligible ?? 0 }), note: () => 'First finished booking at least 30 days ago; another paid or finished one within 30 days of it.' },
  { id: 'H10', type: 'pct', higherIsBetter: false, name: 'Leakage stays low (lower is better)', pass: 'Under 20%', kill: 'Over 40%', passAt: 20, killAt: 40,
    metric: r => ({ num: m(r).leakage?.leaked ?? 0, den: m(r).leakage?.pairs ?? 0 }), note: () => 'Parent and host pairs with 2+ finished bookings and nothing for 45 days while both are active.' },
  { id: 'H11', type: 'untestable', name: 'Backup cover keeps families', pass: '+15 points renewal', kill: 'No difference', note: () => 'The backup cover feature is not built.' },
  { id: 'H12', type: 'avg', name: 'Each booking makes money', pass: 'Rs.40+ per Rs.400 booking', kill: 'Below Rs.0 on average', passAt: 40, killBelow: 0,
    metric: r => ({ n: m(r).keep_per_400?.n ?? 0, value: m(r).keep_per_400?.rupees ?? null }), note: () => 'What Fursday keeps on a finished booking, scaled to a Rs.400 host price, after the gateway fee (taken as 2.5%) and promos.' },
  { id: 'H13', type: 'cost', name: 'Cheap family acquisition (lower is better)', pass: 'Rs.500 or less', kill: 'Over Rs.1,500', passAt: 500, killAbove: 1500,
    metric: r => {
      const rows = (r.sources || []).filter(s => s.spend > 0);
      return { spend: rows.reduce((a, s) => a + s.spend, 0), families: rows.reduce((a, s) => a + s.paid, 0) };
    }, note: () => 'Spend you enter per tag, divided by first paying families from those tags.' },
];

const MIN_AVG_N = 10;

export function readout(h, report) {
  const note = h.note ? h.note(report) : '';
  const out = (text, verdict, tone) => ({ text, verdict, tone, note });
  if (h.type === 'manual') return out('Enter by hand', 'Manual', 'neutral');
  if (h.type === 'untestable') return out('—', "Can't test yet", 'neutral');
  const x = h.metric(report);

  if (h.type === 'count') {
    const v = x.value;
    const text = v + ' ' + (h.unit || '');
    if (v >= h.passAt) return out(text, 'Pass', 'success');
    if (v < h.killBelow) return out(text, 'Kill', 'danger');
    return out(text, 'Keep testing', 'warning');
  }

  if (h.type === 'ratio') {
    if (!x.a.den || !x.b.den) return out('No data', 'No data', 'neutral');
    const ra = wilson(x.a.num, x.a.den), rb = wilson(x.b.num, x.b.den);
    const pa = Math.round((100 * x.a.num) / x.a.den), pb = Math.round((100 * x.b.num) / x.b.den);
    const text = 'Boarding ' + pa + '% (' + x.a.num + ' of ' + x.a.den + '), walks ' + pb + '% (' + x.b.num + ' of ' + x.b.den + ')';
    if (ra.low >= h.times * rb.high && x.a.num > 0) return out(text, 'Pass', 'success');
    if (ra.high < rb.low) return out(text, 'Kill', 'danger');
    return out(text, 'Keep testing', 'warning');
  }

  if (h.type === 'avg') {
    if (!x.n || x.value == null) return out('No data', 'No data', 'neutral');
    const text = rupees(x.value) + ' per Rs.400 (' + x.n + ' bookings)';
    if (x.n < MIN_AVG_N) return out(text, 'Keep testing', 'warning');
    if (x.value >= h.passAt) return out(text, 'Pass', 'success');
    if (x.value < h.killBelow) return out(text, 'Kill', 'danger');
    return out(text, 'Keep testing', 'warning');
  }

  if (h.type === 'cost') {
    if (!x.spend) return out('Enter spend for a tag', 'No data', 'neutral');
    if (!x.families) return out(rupees(x.spend) + ' spent, no paying family yet', 'Keep testing', 'warning');
    const per = x.spend / x.families;
    const text = rupees(per) + ' per family (' + rupees(x.spend) + ' for ' + x.families + ')';
    if (per <= h.passAt) return out(text, 'Pass', 'success');
    if (per > h.killAbove) return out(text, 'Kill', 'danger');
    return out(text, 'Keep testing', 'warning');
  }

  if (!x || !x.den) return out('No data', 'No data', 'neutral');
  const p = x.num / x.den;
  const range = wilson(x.num, x.den);
  const shown = Math.round(p * 100) + '% (' + x.num + ' of ' + x.den + ')';
  const text = x.den < 100 ? shown + ', likely ' + Math.round(range.low * 100) + '–' + Math.round(range.high * 100) + '%' : shown;
  const better = h.higherIsBetter !== false;
  let passed = better ? range.low * 100 >= h.passAt : range.high * 100 < h.passAt;
  const killed = better ? range.high * 100 < h.killAt : range.low * 100 > h.killAt;
  let extraText = '';
  if (h.extra) {
    const e = h.extra.metric(report);
    const er = e && e.den ? wilson(e.num, e.den) : null;
    extraText = e && e.den ? '; ' + h.extra.label + ' ' + Math.round((100 * e.num) / e.den) + '%' : '; no ' + h.extra.label + ' data';
    if (passed && !(er && er.low * 100 >= h.extra.atLeast)) passed = false;
  }
  if (passed) return out(text + extraText, 'Pass', 'success');
  if (killed) return out(text + extraText, 'Kill', 'danger');
  return out(text + extraText, 'Keep testing', 'warning');
}
