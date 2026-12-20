import { useState, useEffect } from 'react';
import { supabase } from './supabase';
import { foundingPctOf, STANDARD_COMMISSION_PCT } from './foundingTiers';

// Markup pricing (migration 062): the host keeps the price they set and the parent pays that price plus a
// Fursday service fee on top (15%, less for a Founding host while the perk lasts). Admin -> Settings ->
// Markup pricing (app_settings.markup_pricing, 'on' or 'off'; a missing row means off). The rate of each
// booking is fixed when it is made (bookings.service_fee_pct, set by the database).
export const markupOn = (value) => String(value ?? '').trim().toLowerCase() === 'on';

// The service-fee rate on a host's new bookings today.
export const feePctOf = (sitter, at) => foundingPctOf(sitter, at) ?? STANDARD_COMMISSION_PCT;

// Whole rupees, so the parent sees round numbers. The server uses feePaise with the same rounding.
export const feeRupees = (hostRupees, pct) => Math.round(Number(hostRupees || 0) * Number(pct || 0) / 100);
export const feePaise = (hostPaise, pct) => Math.round(Number(hostPaise || 0) * Number(pct || 0) / 10000) * 100;

let model = null;
let loading = null;
const listeners = new Set();

// Reads the switch once and keeps it. Anything that fails counts as off, so a parent is never charged a fee by mistake.
export function loadServiceFeeModel() {
  if (!loading) {
    loading = (async () => {
      let on = false;
      try {
        const { data } = await supabase.from('app_settings').select('key,value').eq('key', 'markup_pricing');
        on = markupOn(data && data[0] ? data[0].value : null);
      } catch (e) { /* unknown: off */ }
      model = on;
      listeners.forEach(fn => fn(on));
      return on;
    })();
  }
  return loading;
}

export const serviceFeeOn = () => model === true;

// A fresh read (the switch may have been flipped since the page loaded). Used right before a booking is saved.
export function refreshServiceFeeModel() {
  loading = null;
  return loadServiceFeeModel();
}

// Admin Settings changed the switch: forget what was loaded.
export function resetServiceFeeModel(next = null) {
  loading = null;
  model = next;
  listeners.forEach(fn => fn(next === true));
}

// true or false once known; false while loading.
export function useServiceFee() {
  const [on, setOn] = useState(model === true);
  useEffect(() => {
    listeners.add(setOn);
    loadServiceFeeModel().then(setOn);
    return () => { listeners.delete(setOn); };
  }, []);
  return on;
}

// A promo may never make Fursday lose money (migration 064): the most it can take off one booking is
// Fursday's cut (the fee or commission, in rupees) less the payment gateway's cost on the full price.
// GATEWAY_PCT matches the database default for app_settings 'gateway_fee_pct'; the database decides.
export const GATEWAY_PCT = 2.5;
export const promoCapRupees = (grossRupees, cutRupees, gatewayPct = GATEWAY_PCT) =>
  Math.max(0, Math.floor(Number(cutRupees || 0) - Number(grossRupees || 0) * gatewayPct / 100));

// What a parent pays for a host price they quote (rupees), whole-rupee fee included. Off: the host price itself.
export const parentRupees = (hostRupees, sitter, on = serviceFeeOn()) => {
  const base = Number(hostRupees || 0);
  return on ? base + feeRupees(base, feePctOf(sitter)) : base;
};
export const parentPaise = (hostPaise, sitter, on = serviceFeeOn()) => {
  const base = Number(hostPaise || 0);
  return on ? base + feePaise(base, feePctOf(sitter)) : base;
};
// What a host sees as the job's price: their own price when the booking carries a service fee (the gross includes the fee).
export const hostPricePaise = (b) => (Number(b?.service_fee_pct) > 0 ? (b.sitter_payout_paise || 0) : (b?.gross_amount_paise || 0));
// The part of a parent's total that is the host's own price (for a host's view of a budget).
export const hostShareOfTotal = (totalRupees, sitter, on = serviceFeeOn()) =>
  on ? Math.floor(Number(totalRupees || 0) / (1 + feePctOf(sitter) / 100)) : Number(totalRupees || 0);
