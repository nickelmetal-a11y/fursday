import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { color, radius } from './theme';
import Icon from './ui/Icon';
import { A, ChipGroup, DataTable, EmptyState, KpiTile, SectionHeader, Skeleton } from './AdminUI';
import { commissionPctOf } from './adminInsights';

const rupees = (paise) => Math.round((paise || 0) / 100);
const inr = (n) => 'Rs.' + Math.round(n).toLocaleString('en-IN');

// Monday of the booking's week, as YYYY-MM-DD, so weeks sort as strings.
export const weekStart = (iso) => {
  const d = new Date(iso);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return d.toISOString().split('T')[0];
};

// Fursday keeps commission on the sitter's price; promo discounts come out of
// that. A tip is in sitter_payout_paise but not in gross, and passes straight through.
export const platformTake = (b, rate) => (b.gross_amount_paise || 0) - Math.round(((b.sitter_payout_paise || b.gross_amount_paise || 0) - (b.tip_paise || 0)) * (1 - rate));

// Money the parent was charged (captured), as opposed to an unpaid booking or a voided hold.
const CHARGED = ['held', 'paid', 'partially_refunded', 'refunded'];
const NOTHING = { gmv: 0, take: 0, refund: 0, fee: 0 };
// What one booking adds to the books, in paise. A cancelled booking counts only
// what the parent was charged and not refunded: a late cancellation's fee. When
// the server kept a payout for the sitter (api/payments cancel sets
// sitter_payout_paise to their share and a payout_status), the fee splits like a
// booking: the sitter gets their share less commission, Fursday keeps the rest.
export function bookingMoney(b, rate) {
  const gross = b.gross_amount_paise || 0;
  if (b.status === 'completed') return { ...NOTHING, gmv: gross, take: platformTake(b, rate) };
  if (b.status !== 'cancelled' || !CHARGED.includes(b.payment_status)) return NOTHING;
  const refund = Math.min(gross, Math.max(b.refund_amount_paise || 0, b.refunded_amount_paise || 0));
  const fee = gross - refund;
  const sitterShare = b.payout_status && fee > 0 ? Math.round((b.sitter_payout_paise || 0) * (1 - rate)) : 0;
  return { gmv: fee, take: fee - sitterShare, refund, fee };
}

export const toCsv = (rows, rateOf = () => 0.15) => {
  const cols = ['booking_ref', 'booking_date', 'time_slot', 'service_type', 'status', 'payment_status', 'payout_status', 'city', 'parent_paid_rs', 'sitter_price_rs', 'refund_rs', 'cancellation_fee_rs', 'gmv_rs', 'fursday_revenue_rs'];
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...rows.map(b => {
    const m = bookingMoney(b, rateOf(b));
    return [b.booking_ref, b.booking_date, b.time_slot, b.service_type, b.status, b.payment_status, b.payout_status, b.cities?.name,
      rupees(b.gross_amount_paise), rupees(b.sitter_payout_paise || b.gross_amount_paise), rupees(m.refund), rupees(m.fee), rupees(m.gmv), rupees(m.take)].map(esc).join(',');
  })].join('\n');
};

export default function AdminReports() {
  const [all, setAll] = useState([]);
  const [founding, setFounding] = useState({});
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('all');

  useEffect(() => {
    (async () => {
      const [{ data: b }, { data: sp }] = await Promise.all([
        supabase.from('bookings').select('*, cities(name)').order('created_at', { ascending: false }),
        supabase.from('sitter_profiles').select('id, is_founding_sitter'),
      ]);
      setAll(b || []);
      setFounding(Object.fromEntries((sp || []).map(s => [s.id, !!s.is_founding_sitter])));
      setLoading(false);
    })();
  }, []);

  if (loading) return <Skeleton rows={5} label="Loading reports..." />;

  const cities = [...new Set(all.map(b => b.cities?.name).filter(Boolean))].sort();
  const bookings = city === 'all' ? all : all.filter(b => b.cities?.name === city);
  const rate = (b) => commissionPctOf(b, { is_founding_sitter: founding[b.sitter_id] }) / 100;
  const completed = bookings.filter(b => b.status === 'completed');
  const cancelled = bookings.filter(b => b.status === 'cancelled');
  const total = { gmv: 0, take: 0, refund: 0, fee: 0 };
  const weeks = {};
  bookings.forEach(b => {
    const m = bookingMoney(b, rate(b));
    Object.keys(total).forEach(f => { total[f] += m[f]; });
    const k = weekStart(b.booking_date || b.created_at);
    weeks[k] = weeks[k] || { bookings: 0, completed: 0, gmv: 0, fees: 0, take: 0 };
    weeks[k].bookings += 1;
    if (b.status === 'completed') weeks[k].completed += 1;
    weeks[k].gmv += m.gmv / 100;
    weeks[k].fees += m.fee / 100;
    weeks[k].take += m.take / 100;
  });
  const gmv = total.gmv / 100, take = total.take / 100, refunds = total.refund / 100, fees = total.fee / 100;
  const cancelRate = bookings.length ? Math.round((cancelled.length / bookings.length) * 100) : 0;
  const weekRows = Object.entries(weeks).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 12).map(([wk, w]) => ({ id: wk, ...w }));
  const maxGmv = Math.max(1, ...weekRows.map(w => w.gmv));

  const download = () => {
    const blob = new Blob([toCsv(bookings, rate)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fursday-bookings-' + (city === 'all' ? '' : city.toLowerCase() + '-') + new Date().toISOString().split('T')[0] + '.csv';
    a.click();
  };

  const columns = [
    { key: 'week', label: 'Week of', nowrap: true, render: w => new Date(w.id).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) },
    { key: 'bookings', label: 'Bookings', align: 'right' },
    { key: 'completed', label: 'Completed', align: 'right' },
    { key: 'gmv', label: 'GMV', align: 'right', render: w => (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 160 }}>
        <div aria-hidden="true" style={{ height: 8, borderRadius: radius.sm, background: color.navy, width: Math.max(2, (w.gmv / maxGmv) * 90) + 'px' }} />
        <span>{inr(w.gmv)}</span>
      </div>
    ) },
    { key: 'fees', label: 'Cancellation fees', align: 'right', render: w => inr(w.fees) },
    { key: 'take', label: 'Revenue', align: 'right', render: w => inr(w.take) },
  ];

  return (
    <div style={A.stack(16)}>
      {cities.length > 1 && (
        <ChipGroup label="Filter reports by city" value={city} onChange={setCity} options={[{ id: 'all', label: 'All cities' }, ...cities.map(c => ({ id: c, label: c }))]} />
      )}
      <div style={A.grid(170)}>
        <KpiTile label="Completed bookings" value={completed.length} />
        <KpiTile label="GMV (completed + cancellation fees)" value={inr(gmv)} />
        <KpiTile label="Cancellation fees kept" value={inr(fees)} />
        <KpiTile label="Fursday revenue" value={inr(take)} tone={take < 0 ? 'danger' : 'success'} />
        <KpiTile label="Refunded" value={inr(refunds)} />
        <KpiTile label="Cancellation rate" value={cancelRate + '%'} tone={cancelRate >= 20 ? 'danger' : undefined} />
      </div>

      <section>
        <SectionHeader title="By week (last 12)" subtitle="GMV is completed bookings plus what late cancellations kept. Revenue is Fursday's commission after Founding Host and promo costs, including its share of cancellation fees."
          action={<button onClick={download} style={A.primary}><Icon name="download" size={18} />Download bookings (CSV)</button>} />
        {weekRows.length === 0
          ? <EmptyState icon="chart" title="No bookings yet." />
          : <DataTable label="Bookings by week" columns={columns} rows={weekRows} />}
      </section>
    </div>
  );
}
