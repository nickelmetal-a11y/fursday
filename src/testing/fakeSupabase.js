// In-memory stand-in for the Supabase client, used by the scenario tests in
// src/scenarios/. Real screens run against it unchanged, so a scenario can
// play the parent, switch to the sitter, then the admin, and inspect the rows
// each action actually wrote. It does not reproduce Postgres RLS; security
// rules are checked separately against the live database.

let tables = {};
let currentUser = null;
let idCounter = 0;
let rpcHandlers = {};
let channels = [];
const authListeners = new Set();

const newId = () => 'id-' + (++idCounter);
const clone = (v) => JSON.parse(JSON.stringify(v));

export const db = {
  reset(seed = {}) {
    tables = clone(seed);
    currentUser = null;
    idCounter = 0;
    rpcHandlers = { ...defaultRpcs };
    channels = [];
  },
  table(name) { return (tables[name] = tables[name] || []); },
  rows(name, where = {}) { return db.table(name).filter(r => Object.entries(where).every(([k, v]) => r[k] === v)); },
  one(name, where) { return db.rows(name, where)[0]; },
  insert(name, row) { const r = { id: newId(), created_at: new Date().toISOString(), ...row }; db.table(name).push(r); return r; },
  signInAs(userId) {
    const u = db.one('users', { id: userId });
    currentUser = userId ? { id: userId, email: u?.email || userId + '@test.example' } : null;
    authListeners.forEach(fn => fn(currentUser ? 'SIGNED_IN' : 'SIGNED_OUT', currentUser ? { user: currentUser } : null));
  },
  get user() { return currentUser; },
  onRpc(name, fn) { rpcHandlers[name] = fn; },
  channelCount() { return channels.length; },
};

// --- relations: which column links a row to an embedded table -------------
function resolveEmbed(parentTable, row, embedTable) {
  if (embedTable === 'sitter_services' || embedTable === 'sitter_profile_photos') {
    return db.table(embedTable).filter(r => r.sitter_id === row.id);
  }
  const fkByTable = {
    users: ['user_id', 'pet_parent_id', 'reviewer_id', 'reported_by'],
    sitter_profiles: ['sitter_id'],
    bookings: ['booking_id'],
    cities: ['city_id'],
    pet_profiles: ['pet_id'],
  };
  const fk = (fkByTable[embedTable] || [embedTable.replace(/s$/, '') + '_id']).find(c => row[c] !== undefined);
  if (!fk || row[fk] == null) return null;
  return db.table(embedTable).find(r => r.id === row[fk]) || null;
}

function parseSelect(str) {
  const embeds = [];
  let depth = 0, start = -1, name = '';
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '(') { if (depth === 0) { name = str.slice(0, i).split(',').pop().trim(); start = i + 1; } depth++; }
    else if (c === ')') { depth--; if (depth === 0) embeds.push({ table: name.split('!')[0].split(':').pop(), inner: str.slice(start, i) }); }
  }
  return embeds;
}

function withEmbeds(parentTable, row, selectStr) {
  const out = { ...row };
  for (const e of parseSelect(selectStr || '')) {
    const v = resolveEmbed(parentTable, row, e.table);
    out[e.table] = Array.isArray(v) ? v.map(x => withEmbeds(e.table, x, e.inner)) : v ? withEmbeds(e.table, v, e.inner) : null;
  }
  return out;
}

// Mirrors normalize_phone (migration 050): the same 10 digits whatever the prefix or spacing.
function normalizePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

// --- query builder ----------------------------------------------------------
function builder(tableName) {
  const filters = [];
  let mode = 'select', payload = null, selectStr = '*', returning = false;
  let orderBy = null, limitN = null, single = false, maybe = false, upsertKey = null;

  const api = {
    select(s = '*') { if (mode === 'select') selectStr = s; else { returning = true; selectStr = s; } return api; },
    insert(rows) { mode = 'insert'; payload = rows; return api; },
    upsert(rows, opts = {}) { mode = 'upsert'; payload = rows; upsertKey = opts.onConflict || 'id'; return api; },
    update(fields) { mode = 'update'; payload = fields; return api; },
    delete() { mode = 'delete'; return api; },
    eq(c, v) { filters.push(r => r[c] === v); return api; },
    neq(c, v) { filters.push(r => r[c] !== v); return api; },
    in(c, vs) { filters.push(r => vs.includes(r[c])); return api; },
    is(c, v) { filters.push(r => (v === null ? r[c] == null : r[c] === v)); return api; },
    not(c, op, v) { filters.push(r => (op === 'is' && v === null ? r[c] != null : r[c] !== v)); return api; },
    gte(c, v) { filters.push(r => r[c] >= v); return api; },
    lte(c, v) { filters.push(r => r[c] <= v); return api; },
    gt(c, v) { filters.push(r => r[c] > v); return api; },
    lt(c, v) { filters.push(r => r[c] < v); return api; },
    ilike(c, v) { const re = new RegExp('^' + v.replace(/%/g, '.*') + '$', 'i'); filters.push(r => re.test(r[c] || '')); return api; },
    or() { return api; },
    order(c, { ascending = true } = {}) { orderBy = { c, ascending }; return api; },
    limit(n) { limitN = n; return api; },
    range(a, b) { limitN = b - a + 1; return api; },
    single() { single = true; return api; },
    maybeSingle() { single = true; maybe = true; return api; },
    then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
  };

  function finish(rows) {
    let data = rows.map(r => withEmbeds(tableName, r, selectStr));
    if (orderBy) data.sort((a, b) => (a[orderBy.c] > b[orderBy.c] ? 1 : -1) * (orderBy.ascending ? 1 : -1));
    if (limitN != null) data = data.slice(0, limitN);
    if (single) {
      if (data.length === 1) return { data: data[0], error: null };
      if (data.length === 0 && maybe) return { data: null, error: null };
      return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
    }
    return { data, error: null };
  }

  // Mirrors migration 062's trigger: with markup pricing on, a new booking carries the host's service-fee rate and no commission.
  function withBookingFee(p) {
    if (tableName !== 'bookings' || String(db.one('app_settings', { key: 'markup_pricing' })?.value || '').toLowerCase() !== 'on') return p;
    const host = db.one('sitter_profiles', { id: p.sitter_id });
    const founding = host?.is_founding_sitter && (!host.founding_until || Date.parse(host.founding_until) > Date.now());
    return { ...p, commission_pct: 0, service_fee_pct: founding ? Number(host.founding_pct ?? 0) : 15 };
  }

  function run() {
    const t = db.table(tableName);
    const match = r => filters.every(f => f(r));
    if (mode === 'select') return finish(t.filter(match));
    const list = Array.isArray(payload) ? payload : [payload];
    if (tableName === 'users' && (mode === 'insert' || mode === 'update') && payload?.phone) {
      const mine = mode === 'update' ? t.filter(match).map(r => r.id) : [];
      if (t.some(r => !mine.includes(r.id) && normalizePhone(r.phone) && normalizePhone(r.phone) === normalizePhone(payload.phone))) {
        return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "users_phone_unique"' } };
      }
    }
    if (mode === 'insert') {
      const added = list.map(p => db.insert(tableName, withBookingFee(p)));
      added.forEach(r => fire(tableName, 'INSERT', r));
      return returning ? finish(added) : { data: null, error: null };
    }
    if (mode === 'upsert') {
      const out = list.map(p => {
        const existing = t.find(r => r[upsertKey] !== undefined && r[upsertKey] === p[upsertKey]);
        if (existing) { Object.assign(existing, p); fire(tableName, 'UPDATE', existing); return existing; }
        const r = db.insert(tableName, p); fire(tableName, 'INSERT', r); return r;
      });
      return returning ? finish(out) : { data: null, error: null };
    }
    if (mode === 'update') {
      const changed = t.filter(match);
      changed.forEach(r => { Object.assign(r, payload); fire(tableName, 'UPDATE', r); });
      return returning ? finish(changed) : { data: null, error: null };
    }
    if (mode === 'delete') {
      const keep = t.filter(r => !match(r));
      tables[tableName] = keep;
      return { data: null, error: null };
    }
    return { data: null, error: null };
  }
  return api;
}

// Mirrors issue_credit_code (migration 049): a single-use personal promo code.
let creditSeq = 0;
function issueCreditCode(userId, rupees) {
  const code = 'FRD' + String(++creditSeq).padStart(6, '0');
  db.insert('promo_codes', { code, discount_percent: 0, discount_amount: rupees, max_uses: 1, times_used: 0, status: 'active', owner_user_id: userId });
  return code;
}

// Mirrors trigger trg_reward_referrer (migration 049): the friend is rewarded once.
function rewardReferrer(booking) {
  if (booking.status !== 'completed' || booking.service_type === 'meet_greet') return;
  const r = db.table('referrals').find(x => x.referred_user_id === booking.pet_parent_id && x.status === 'used');
  if (!r) return;
  const reward = Number(db.one('app_settings', { key: 'referral_reward_rs' })?.value || 100);
  issueCreditCode(r.referrer_id, reward);
  db.insert('referral_bonuses', { user_id: r.referrer_id, amount: reward, type: 'referral_reward', source_booking_id: booking.id, status: 'applied', applied_at: new Date().toISOString() });
  r.status = 'rewarded';
}

// Mirrors trigger reviews_refresh_sitter_rating (migration 032).
function afterWrite(table, row) {
  if (table === 'bookings' && row) rewardReferrer(row);
  if (table !== 'reviews' || !row?.sitter_id) return;
  const list = db.rows('reviews', { sitter_id: row.sitter_id });
  const sp = db.one('sitter_profiles', { id: row.sitter_id });
  if (!sp) return;
  const avg = list.length ? Math.round((list.reduce((a, r) => a + (r.rating || 0), 0) / list.length) * 100) / 100 : 0;
  Object.assign(sp, { review_count: list.length, avg_rating: avg, rating: avg });
}

function fire(table, event, row) {
  afterWrite(table, row);
  channels.forEach(ch => ch.handlers.forEach(h => {
    if (h.config.table && h.config.table !== table) return;
    if (h.config.event && h.config.event !== '*' && h.config.event !== event) return;
    if (h.config.filter) {
      const [col, rest] = h.config.filter.split('=');
      const val = rest.replace(/^eq\./, '');
      if (String(row[col]) !== val) return;
    }
    h.cb({ eventType: event, new: { ...row } });
  }));
}

// --- RPCs mirroring the SQL functions in supabase/migrations ---------------
const defaultRpcs = {
  get_user_contact: ({ target_id }) => {
    const u = db.one('users', { id: target_id });
    return u ? [{ phone: u.phone || null, email: u.email || null }] : [];
  },
  // Mirrors 066: only an admin decides; approving marks the host KYC verified, rejecting needs a reason.
  admin_review_pet: ({ p_id, p_reviewed }) => {
    const me = currentUser && db.one('users', { id: currentUser.id });
    if (!me || !me.is_admin) throw new Error('Only admins can review pet profiles');
    const pet = db.one('pet_profiles', { id: p_id });
    if (pet) Object.assign(pet, { reviewed_at: p_reviewed ? new Date().toISOString() : null, reviewed_by: p_reviewed ? me.id : null });
    return null;
  },
  admin_decide_kyc: ({ p_id, p_approve, p_reason }) => {
    const me = currentUser && db.one('users', { id: currentUser.id });
    if (!me || !me.is_admin) throw new Error('Only admins can decide KYC');
    if (!p_approve && String(p_reason || '').trim().length < 10) throw new Error('Give the host a reason of at least 10 characters');
    const r = db.one('host_kyc', { id: p_id });
    if (!r || r.status !== 'submitted') throw new Error('This KYC submission is not waiting for a decision');
    Object.assign(r, { status: p_approve ? 'approved' : 'rejected', reason: p_approve ? null : String(p_reason).trim(), decided_at: new Date().toISOString(), decided_by: me.id });
    if (p_approve) { const sp = db.one('sitter_profiles', { user_id: r.host_user_id }); if (sp) Object.assign(sp, { aadhaar_verified: true, aadhaar_verified_at: new Date().toISOString() }); }
    return r;
  },
  // Mirrors 065: only a blank is filled, tags are cleaned to [a-z0-9_.-] and cut to 60 / 40 characters.
  record_signup_source: ({ p_src, p_heard }) => {
    const u = currentUser && db.one('users', { id: currentUser.id });
    if (!u) return null;
    const clean = (v, n) => String(v || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, n) || null;
    u.signup_source = u.signup_source || clean(p_src, 60);
    u.heard_from = u.heard_from || clean(p_heard, 40);
    return null;
  },
  phone_available: ({ p }) => !db.table('users').some(u => u.id !== currentUser?.id && normalizePhone(u.phone) && normalizePhone(u.phone) === normalizePhone(p)),
  admin_set_blocked: ({ target, blocked, reason }) => {
    const u = db.one('users', { id: target });
    if (!u) throw new Error('no such user');
    Object.assign(u, { is_blocked: blocked, blocked_reason: blocked ? reason : null });
    return null;
  },
  is_admin_account: () => !!(currentUser && db.one('users', { id: currentUser.id })?.is_admin),
  is_admin_user: () => !!(currentUser && db.one('users', { id: currentUser.id })?.is_admin),
  preview_promo: ({ p_code, p_amount_rupees, p_cap_rupees = null }) => {
    const p = db.table('promo_codes').find(x => x.code.toUpperCase() === String(p_code).toUpperCase() && x.status === 'active');
    if (!p) return { error: 'invalid' };
    if (p.owner_user_id && p.owner_user_id !== currentUser?.id) return { error: 'invalid' };
    if (p.max_uses != null && (p.times_used || 0) >= p.max_uses) return { error: 'exhausted' };
    if (currentUser && db.rows('promo_usage', { promo_id: p.id, user_id: currentUser.id }).length) return { error: 'already_used' };
    if (p.min_booking_amount && p_amount_rupees < p.min_booking_amount) return { error: 'min_amount', min_amount: p.min_booking_amount };
    let d = Math.max(p.discount_amount || 0, ((p.discount_percent || 0) * p_amount_rupees) / 100);
    if (p.max_discount_amount) d = Math.min(d, p.max_discount_amount);
    d = Math.round(Math.min(d, p_amount_rupees));
    const asked = d;
    if (p_cap_rupees != null) {
      d = Math.min(d, Math.floor(Math.max(p_cap_rupees, 0)));
      if (d < 1) return { error: 'no_margin' };
    }
    return { promo_id: p.id, code: p.code, discount: d, capped: d < asked };
  },
  // Mirrors apply_referral_code (migration 049).
  apply_referral_code: ({ p_code }) => {
    if (!currentUser) return { error: 'not_signed_in' };
    const r = db.table('referrals').find(x => String(x.referral_code).toUpperCase() === String(p_code || '').trim().toUpperCase());
    if (!r) return { error: 'invalid' };
    if (r.referrer_id === currentUser.id) return { error: 'own_code' };
    if (db.table('referrals').some(x => x.referred_user_id === currentUser.id)) return { error: 'already_referred' };
    if (db.table('bookings').some(x => x.pet_parent_id === currentUser.id)) return { error: 'not_new' };
    const setting = (k, d) => Number(db.one('app_settings', { key: k })?.value || d);
    const reward = setting('referral_reward_rs', 100), signup = setting('referral_signup_rs', 100);
    db.insert('referrals', { referrer_id: r.referrer_id, referred_user_id: currentUser.id, referral_code: r.referral_code + '-' + currentUser.id.slice(0, 6), status: 'used' });
    const code = issueCreditCode(currentUser.id, signup);
    db.insert('referral_bonuses', { user_id: currentUser.id, amount: signup, type: 'signup_bonus', status: 'applied', applied_at: new Date().toISOString() });
    return { ok: true, reward, signup, code };
  },
  apply_promo_to_booking: ({ p_booking_id, p_code }) => {
    const b = db.one('bookings', { id: p_booking_id });
    if (!b || b.pet_parent_id !== currentUser?.id) return { error: 'not_your_booking' };
    const fee = Math.round(b.sitter_payout_paise * Number(b.service_fee_pct || 0) / 10000) * 100;
    // Mirrors migration 064: a promo can take off at most Fursday's earnings on the booking less the gateway's cost.
    const gwRow = db.one('app_settings', { key: 'gateway_fee_pct' });
    const gw = /^[0-9]+(\.[0-9]+)?$/.test(String(gwRow?.value ?? '')) ? Number(gwRow.value) : 2.5;
    // The real database always stamps commission_pct (migration 040); the fake only does under markup pricing.
    const host = db.one('sitter_profiles', { id: b.sitter_id });
    const founding = host?.is_founding_sitter && (!host.founding_until || Date.parse(host.founding_until) > Date.now());
    const commission = b.commission_pct != null ? Number(b.commission_pct) : (Number(b.service_fee_pct) > 0 ? 0 : (founding ? 0 : 15));
    const cap = Math.floor(Math.max(0, ((fee + b.sitter_payout_paise * commission / 100) - (b.sitter_payout_paise + fee) * gw / 100) / 100));
    const prev = defaultRpcs.preview_promo({ p_code, p_amount_rupees: (b.sitter_payout_paise + fee) / 100, p_cap_rupees: cap });
    if (prev.error) return prev;
    b.gross_amount_paise = Math.max(0, b.sitter_payout_paise + fee - prev.discount * 100);
    db.insert('promo_usage', { promo_id: prev.promo_id, user_id: currentUser.id, booking_id: b.id, discount_amount: prev.discount });
    return prev;
  },
};

// --- the client ----------------------------------------------------------------
export const supabase = {
  from: (t) => builder(t),
  rpc: (name, args) => {
    const h = rpcHandlers[name];
    if (!h) return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function ' + name } });
    try { return Promise.resolve({ data: h(args || {}), error: null }); }
    catch (e) { return Promise.resolve({ data: null, error: { message: e.message } }); }
  },
  auth: {
    getUser: () => Promise.resolve({ data: { user: currentUser }, error: null }),
    getSession: () => Promise.resolve({ data: { session: currentUser ? { user: currentUser } : null }, error: null }),
    onAuthStateChange: (fn) => { authListeners.add(fn); return { data: { subscription: { unsubscribe: () => authListeners.delete(fn) } } }; },
    signOut: () => { db.signInAs(null); return Promise.resolve({ error: null }); },
    signInWithOtp: () => Promise.resolve({ error: null }),
    updateUser: ({ password } = {}) => (password && password.startsWith('stale') ? Promise.resolve({ data: null, error: { message: 'Password update requires reauthentication' } }) : Promise.resolve({ data: { user: currentUser }, error: null })),
    verifyOtp: () => Promise.resolve({ data: { user: currentUser }, error: null }),
    // The only accepted password is "right-password"; the account is found by its email.
    signInWithPassword: ({ email, password }) => {
      const u = db.table('users').find(x => (x.email || '').toLowerCase() === (email || '').toLowerCase());
      if (!u || password !== 'right-password') return Promise.resolve({ data: { user: null }, error: { message: 'Invalid login credentials' } });
      db.signInAs(u.id);
      return Promise.resolve({ data: { user: currentUser }, error: null });
    },
    mfa: {
      getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } }),
      listFactors: () => Promise.resolve({ data: { totp: [], all: [] } }),
    },
  },
  storage: {
    from: (bucket) => ({
      upload: (path) => { db.insert('_storage', { bucket, path }); return Promise.resolve({ data: { path }, error: null }); },
      createSignedUrl: (path) => Promise.resolve(db.one('_storage', { bucket, path }) ? { data: { signedUrl: 'https://storage.test/signed/' + bucket + '/' + path }, error: null } : { data: null, error: { message: 'Object not found' } }),
      remove: (paths) => { (paths || []).forEach(path => { const o = db.one('_storage', { bucket, path }); if (o) db.table('_storage').splice(db.table('_storage').indexOf(o), 1); }); return Promise.resolve({ data: paths, error: null }); },
      getPublicUrl: (path) => ({ data: { publicUrl: 'https://storage.test/' + bucket + '/' + path } }),
    }),
  },
  channel: (name) => {
    const ch = { name, handlers: [] };
    ch.on = (_type, config, cb) => { ch.handlers.push({ config: config || {}, cb }); return ch; };
    ch.subscribe = () => { channels.push(ch); return ch; };
    ch.unsubscribe = () => { channels = channels.filter(c => c !== ch); };
    return ch;
  },
  removeChannel: (ch) => { channels = channels.filter(c => c !== ch); return Promise.resolve(); },
};

export const sendLocalNotification = () => {};
export const requestNotifications = () => Promise.resolve();
