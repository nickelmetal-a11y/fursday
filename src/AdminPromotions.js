import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { color, font, radius, ui } from './theme';
import PromoBanner from './PromoBanner';
import { A, Badge, ChipGroup, ConfirmDialog, DataTable, EmptyState, Notice, SectionHeader, Skeleton, Toast, Toolbar, SearchBox, fmtDate, updateById } from './AdminUI';

const isoDateInDays = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

const emptyForm = () => ({
  code: '',
  discountType: 'flat', // 'flat' | 'percent'
  discountValue: '',
  maxDiscountAmount: '',
  minBookingAmount: '',
  maxUses: '',
  validUntil: isoDateInDays(90),
  description: '',
  featuredHome: true,
});

const localDate = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return isoDateInDays(90);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

const formFromPromo = (p) => ({
  code: p.code,
  discountType: p.discount_amount ? 'flat' : 'percent',
  discountValue: String(p.discount_amount || p.discount_percent || ''),
  maxDiscountAmount: p.max_discount_amount ? String(p.max_discount_amount) : '',
  minBookingAmount: p.min_booking_amount ? String(p.min_booking_amount) : '',
  maxUses: p.max_uses ? String(p.max_uses) : '',
  validUntil: localDate(p.valid_until),
  description: p.description || '',
  featuredHome: !!p.featured_home,
});

function statusOf(promo) {
  if (promo.status !== 'active') return 'paused';
  if (new Date(promo.valid_until) < new Date()) return 'expired';
  return 'active';
}
const STATUS_TONE = { active: 'success', expired: 'danger', paused: 'neutral' };

export default function AdminPromotions() {
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const formRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const discountValue = parseFloat(form.discountValue) || 0;
  // Fursday earns 15% of a booking. The database cuts any discount down to what Fursday earns on that booking (less the gateway's cost), so a code can never lose money; this shows how much of it a typical booking gets.
  const typicalBooking = Math.max(parseFloat(form.minBookingAmount) || 0, 349);
  const discountRs = form.discountType === 'flat' ? discountValue : Math.min(typicalBooking * discountValue / 100, parseFloat(form.maxDiscountAmount) || Infinity);
  const cutRs = typicalBooking * 0.15;
  const cappedRs = Math.max(0, Math.floor(cutRs - typicalBooking * 0.025));
  const limited = discountRs > cappedRs;
  const previewPromo = {
    code: form.code.trim().toUpperCase() || 'YOURCODE',
    discount_amount: form.discountType === 'flat' ? discountValue : null,
    discount_percent: form.discountType === 'percent' ? discountValue : 0,
    description: form.description.trim(),
  };

  useEffect(() => { loadPromos(); }, []);
  useEffect(() => { if (editing) formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }, [editing]);

  const flash = (msg) => { setActionMsg(msg); setTimeout(() => setActionMsg(''), 2500); };
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  async function loadPromos() {
    setLoading(true);
    const { data } = await supabase.from('promo_codes').select('*').order('created_at', { ascending: false });
    setPromos(data || []);
    setLoading(false);
  }

  const savePromo = async () => {
    setError('');
    const code = form.code.trim().toUpperCase();
    const value = parseFloat(form.discountValue);
    if (!code) { setError('Enter a code'); return; }
    if (!value || value <= 0) { setError('Enter a discount value greater than 0'); return; }
    if (form.discountType === 'percent' && value > 100) { setError('Percent off cannot exceed 100'); return; }
    const validUntil = new Date(form.validUntil + 'T23:59:59');
    if (isNaN(validUntil) || validUntil < new Date()) { setError('Pick an expiry date in the future'); return; }
    const maxUses = form.maxUses ? parseInt(form.maxUses, 10) : null;
    if (editing && maxUses && maxUses < (editing.times_used || 0)) { setError('Max uses cannot be below the ' + editing.times_used + ' already used'); return; }
    setSaving(true);
    try {
      if (editing) {
        if (form.featuredHome && !editing.featured_home) {
          await supabase.from('promo_codes').update({ featured_home: false }).eq('featured_home', true);
        }
        const { error: updateError } = await updateById('promo_codes', editing.id, {
          discount_percent: form.discountType === 'percent' ? value : 0,
          discount_amount: form.discountType === 'flat' ? value : null,
          max_discount_amount: form.discountType === 'percent' && form.maxDiscountAmount ? parseFloat(form.maxDiscountAmount) : null,
          min_booking_amount: form.minBookingAmount ? parseFloat(form.minBookingAmount) : 0,
          max_uses: maxUses,
          valid_until: validUntil.toISOString(),
          description: form.description.trim() || null,
          featured_home: form.featuredHome,
        });
        if (updateError) { setError(updateError.message); setSaving(false); return; }
        const savedCode = editing.code;
        closeForm();
        await loadPromos();
        flash(savedCode + ' updated');
        setSaving(false);
        return;
      }
      // Only one promo is ever featured on the home page at a time — a
      // fresh declaration replaces whatever was shown before.
      if (form.featuredHome) {
        await supabase.from('promo_codes').update({ featured_home: false }).eq('featured_home', true);
      }
      const { error: insertError } = await supabase.from('promo_codes').insert({
        code,
        discount_percent: form.discountType === 'percent' ? value : 0,
        discount_amount: form.discountType === 'flat' ? value : null,
        max_discount_amount: form.maxDiscountAmount ? parseFloat(form.maxDiscountAmount) : null,
        min_booking_amount: form.minBookingAmount ? parseFloat(form.minBookingAmount) : 0,
        max_uses: maxUses,
        valid_from: new Date().toISOString(),
        valid_until: validUntil.toISOString(),
        status: 'active',
        description: form.description.trim() || null,
        featured_home: form.featuredHome,
      });
      if (insertError) {
        setError(insertError.code === '23505' ? 'A promo with code ' + code + ' already exists' : insertError.message);
        setSaving(false);
        return;
      }
      closeForm();
      await loadPromos();
      flash('Promotion created');
    } catch (e) {
      setError('Something went wrong saving the promotion');
    }
    setSaving(false);
  };

  const closeForm = () => { setShowForm(false); setEditing(null); setForm(emptyForm()); setError(''); };
  const startEdit = (promo) => {
    setEditing(promo);
    setForm(formFromPromo(promo));
    setError('');
    setShowForm(true);
  };

  const toggleFeatured = async (promo) => {
    if (!promo.featured_home) {
      await supabase.from('promo_codes').update({ featured_home: false }).eq('featured_home', true);
      const { error } = await updateById('promo_codes', promo.id, { featured_home: true });
      flash(error ? 'Could not update ' + promo.code + ': ' + error.message : promo.code + ' is now shown on the home page');
    } else {
      const { error } = await updateById('promo_codes', promo.id, { featured_home: false });
      flash(error ? 'Could not update ' + promo.code + ': ' + error.message : promo.code + ' removed from the home page');
    }
    loadPromos();
  };

  const togglePaused = async (promo) => {
    const newStatus = promo.status === 'active' ? 'paused' : 'active';
    const { error } = await updateById('promo_codes', promo.id, { status: newStatus });
    flash(error ? 'Could not update ' + promo.code + ': ' + error.message : promo.code + (newStatus === 'paused' ? ' paused' : ' reactivated'));
    loadPromos();
  };

  const deletePromo = async (promo) => {
    setConfirmDelete(null);
    await supabase.from('promo_codes').delete().eq('id', promo.id);
    flash(promo.code + ' deleted');
    loadPromos();
  };

  const q = query.trim().toLowerCase();
  const shown = promos.filter(p => (filter === 'all' || statusOf(p) === filter) && (!q || p.code.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q)));

  const columns = [
    { key: 'code', label: 'Code', render: p => (
      <div style={{ minWidth: 140 }}>
        <div style={{ fontSize: font.md, fontWeight: 700, letterSpacing: 0.5 }}>{p.code}</div>
        {p.description && <div style={{ ...A.muted, fontSize: font.xs }}>"{p.description}"</div>}
      </div>
    ) },
    { key: 'discount', label: 'Discount', render: p => (
      <span>
        {p.discount_amount ? 'Rs.' + p.discount_amount + ' off' : p.discount_percent + '% off'}
        {p.max_discount_amount ? ' (up to Rs.' + p.max_discount_amount + ')' : ''}
        {p.min_booking_amount ? ' · min Rs.' + p.min_booking_amount : ''}
      </span>
    ) },
    { key: 'usage', label: 'Used', align: 'right', render: p => (
      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
        <span>{p.times_used || 0}{p.max_uses ? ' / ' + p.max_uses : 'x'}</span>
        {p.max_uses > 0 && (
          <span style={{ display: 'block', height: 4, borderRadius: 2, background: color.tile, width: 80, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: Math.min(100, ((p.times_used || 0) / p.max_uses) * 100) + '%', background: color.saffron }} />
          </span>
        )}
      </div>
    ) },
    { key: 'expires', label: 'Expires', nowrap: true, render: p => fmtDate(p.valid_until) },
    { key: 'status', label: 'Status', render: p => (
      <div style={A.stack(4)}>
        <Badge tone={STATUS_TONE[statusOf(p)]}>{statusOf(p).toUpperCase()}</Badge>
        {p.featured_home && <Badge tone="saffron">ON HOME PAGE</Badge>}
      </div>
    ) },
    { key: 'actions', label: 'Actions', render: p => (
      <div style={{ ...A.row(6), flexWrap: 'nowrap' }}>
        <button onClick={() => startEdit(p)} style={A.small} aria-label={'Edit ' + p.code}>Edit</button>
        <button onClick={() => toggleFeatured(p)} style={A.small}>{p.featured_home ? 'Remove from home' : 'Show on home'}</button>
        <button onClick={() => togglePaused(p)} style={A.small}>{p.status === 'active' ? 'Pause' : 'Activate'}</button>
        <button onClick={() => setConfirmDelete(p)} style={A.smallDanger}>Delete</button>
      </div>
    ) },
  ];

  const fieldLabel = (id, text) => <label htmlFor={id} style={ui.label}>{text}</label>;

  return (
    <div>
      <Toast message={actionMsg} />
      <SectionHeader title={'Promotions (' + promos.length + ')'} subtitle="One promo can be featured on the home page at a time."
        action={<button onClick={() => { if (showForm) closeForm(); else { setEditing(null); setForm(emptyForm()); setShowForm(true); setError(''); } }} style={showForm ? A.secondary : A.primary}>{showForm ? 'Cancel' : '+ New promotion'}</button>} />

      {showForm && (
        <section ref={formRef} style={{ ...ui.card, marginBottom: 16, display: 'flex', gap: 24, flexWrap: 'wrap-reverse' }}>
          <div style={{ flex: '1 1 320px', ...A.stack(14) }}>
            {editing && <div style={{ fontSize: font.lg, fontWeight: 700 }}>Edit promotion</div>}
            <div>
              {fieldLabel('promo-code', 'Code')}
              <input id="promo-code" value={form.code} readOnly={!!editing} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="e.g. DIWALI2026" style={{ ...A.input, textTransform: 'uppercase', ...(editing ? { background: color.tile, color: color.muted } : null) }} />
              {editing && <div style={{ ...A.muted, marginTop: 4 }}>The code cannot change, because people may already have it. To use a new code, create a new promotion.</div>}
            </div>
            <div>
              <span style={ui.label}>Discount type</span>
              <ChipGroup label="Discount type" value={form.discountType} onChange={(v) => setForm(f => ({ ...f, discountType: v }))}
                options={[{ id: 'flat', label: 'Flat Rs. amount' }, { id: 'percent', label: '% off' }]} />
            </div>
            <div>
              {fieldLabel('promo-value', form.discountType === 'flat' ? 'Discount amount (Rs.)' : 'Discount percent (%)')}
              <input id="promo-value" value={form.discountValue} onChange={set('discountValue')} type="number" placeholder={form.discountType === 'flat' ? 'e.g. 100' : 'e.g. 20'} style={A.input} />
            </div>
            {form.discountType === 'percent' && (
              <div>
                {fieldLabel('promo-cap', 'Max discount cap (Rs., optional)')}
                <input id="promo-cap" value={form.maxDiscountAmount} onChange={set('maxDiscountAmount')} type="number" placeholder="e.g. 200" style={A.input} />
              </div>
            )}
            <div>
              {fieldLabel('promo-min', 'Minimum booking amount (Rs., optional)')}
              <input id="promo-min" value={form.minBookingAmount} onChange={set('minBookingAmount')} type="number" placeholder="e.g. 0" style={A.input} />
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 140px' }}>
                {fieldLabel('promo-expiry', 'Expires on')}
                <input id="promo-expiry" value={form.validUntil} onChange={set('validUntil')} type="date" aria-label="Expires on" style={A.input} />
              </div>
              <div style={{ flex: '1 1 140px' }}>
                {fieldLabel('promo-uses', 'Max total uses (optional)')}
                <input id="promo-uses" value={form.maxUses} onChange={set('maxUses')} type="number" placeholder="Unlimited" style={A.input} />
              </div>
            </div>
            <div>
              {fieldLabel('promo-text', 'Banner text (shown to users, optional)')}
              <input id="promo-text" value={form.description} onChange={set('description')} placeholder="e.g. on your first Fursday booking" style={A.input} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: font.md, color: color.text, cursor: 'pointer', minHeight: 36 }}>
              <input type="checkbox" checked={form.featuredHome} onChange={e => setForm(f => ({ ...f, featuredHome: e.target.checked }))} />
              Show on home page banner (replaces whatever's currently featured)
            </label>
            {error && <Notice tone="danger" icon="alert">{error}</Notice>}
            <button onClick={savePromo} disabled={saving} style={{ ...A.primary, width: '100%' }}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Create promotion'}</button>
          </div>
          <div style={{ flex: '1 1 300px', ...A.stack(12) }}>
            <div style={{ fontSize: font.xs, fontWeight: 600, color: color.muted, letterSpacing: 0.5, textTransform: 'uppercase' }}>Live preview — what users will see</div>
            <div style={{ maxWidth: 360, pointerEvents: 'none', borderRadius: radius.lg }}>
              <PromoBanner promo={previewPromo} onUse={() => {}} />
            </div>
            {discountValue > 0 && limited && (
              <Notice tone="warning" icon="alert">
                Money-safe: a code can never cost Fursday money. On a Rs.{typicalBooking} booking Fursday earns Rs.{Math.round(cutRs)}, so the discount is cut down to <b>about Rs.{cappedRs}</b> (not Rs.{Math.round(discountRs)}), and it is refused where Fursday earns nothing (for example a Founding host at 0%). Bigger bookings get a bigger discount.
              </Notice>
            )}
          </div>
        </section>
      )}

      {!loading && promos.length > 0 && (
        <Toolbar>
          <SearchBox label="Search promotions" value={query} onChange={setQuery} placeholder="Search code or banner text" />
          <ChipGroup label="Filter promotions by status" value={filter} onChange={setFilter}
            options={[{ id: 'all', label: 'All' }, { id: 'active', label: 'Active' }, { id: 'paused', label: 'Paused' }, { id: 'expired', label: 'Expired' }]} />
        </Toolbar>
      )}

      {loading ? <Skeleton rows={4} /> : promos.length === 0 ? (
        <EmptyState icon="tag" title="No promotions yet." text="Create a code to offer a discount, and feature it on the home page." />
      ) : shown.length === 0 ? (
        <EmptyState icon="search" title="No promotions match" />
      ) : (
        <DataTable label="Promotions" columns={columns} rows={shown} />
      )}

      {confirmDelete && (
        <ConfirmDialog title={'Delete ' + confirmDelete.code + '?'} tone="danger" confirmLabel="Delete promo" onCancel={() => setConfirmDelete(null)} onConfirm={() => deletePromo(confirmDelete)}>
          People can no longer use this code. This cannot be undone; pause it instead if you may want it back.
        </ConfirmDialog>
      )}
    </div>
  );
}
