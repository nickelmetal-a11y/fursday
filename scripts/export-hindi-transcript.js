// Writes every Hindi sentence in the app, grouped by screen, as a PDF to read through and a CSV to correct.
//   Reads: src/i18n.js, src/web/strings.js, src/web/landingStrings.js, and the Hindi email lines in api/notify.js.
//   Writes: marketing/hindi-transcript/Fursday-Hindi-transcript-<date>.pdf (needs Microsoft Edge or Chrome), .csv and .html
// Text that no screen asks for any more is left out and counted at the end, so nobody reviews copy that is not shown.
// Usage: node scripts/export-hindi-transcript.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'marketing', 'hindi-transcript');
const DATE = new Date().toISOString().slice(0, 10);
const BASE = path.join(OUT, 'Fursday-Hindi-transcript-' + DATE);

function balanced(src, i, open, close) {
  let d = 0;
  let q = null;
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '/' && src[k + 1] === '/') { while (k < src.length && src[k] !== '\n') k++; continue; }
    if (c === open) d++;
    else if (c === close) { d--; if (d === 0) return k; }
  }
  throw new Error('unbalanced');
}

// The dictionaries are plain object literals of strings in our own source files.
function loadObject(file, marker) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const i = src.indexOf(marker);
  if (i < 0) throw new Error(file + ': ' + marker + ' not found');
  const o = src.indexOf('{', i);
  const e = balanced(src, o, '{', '}');
  return (0, eval)('(' + src.slice(o, e + 1) + ')');
}

const main = loadObject('src/i18n.js', 'const translations =');
const web = loadObject('src/web/strings.js', 'registerTranslations(');
const landing = loadObject('src/web/landingStrings.js', 'registerTranslations(');
const en = Object.assign({}, main.en, web.en, landing.en);
const hi = Object.assign({}, main.hi, web.hi, landing.hi);

// Which keys does any screen still ask for? A key counts if its name appears in a source file, or if a screen builds the name from a prefix.
function sourceFiles(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (d.name !== 'testing') sourceFiles(p, out); return; }
    if (/\.js$/.test(d.name) && !/\.test\.js$/.test(d.name) && !['i18n.js', 'strings.js', 'landingStrings.js'].includes(d.name)) out.push(p);
  });
  return out;
}
const code = sourceFiles(path.join(ROOT, 'src'), []).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const dynamic = new Set();
(code.match(/['"`]([A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]*)(?:['"`]\s*\+|\$\{)/g) || []).forEach((m) => dynamic.add(m.replace(/^['"`]/, '').replace(/(['"`]\s*\+|\$\{)$/, '')));
(code.match(/['"`]([A-Za-z][A-Za-z0-9]*_(?:[A-Za-z0-9_]*_)?)['"`]/g) || []).forEach((m) => dynamic.add(m.slice(1, -1)));
const used = (k) => code.includes("'" + k + "'") || code.includes('"' + k + '"') || code.includes('`' + k + '`') || [...dynamic].some((p) => k.startsWith(p));

// Page names in the order a person meets them. A key goes to the first page whose prefix list has the part of the key before its first underscore.
const PAGES = [
  ['Sign in and first sign-up', ['login', 'guest', 'password', 'firstLogin', 'heard', 'welcome', 'taglineEmail', 'taglineOtp', 'yourEmail', 'continueWithEmail', 'sending', 'noPasswordNeeded', 'codeSentTo', 'checkInbox', 'signIn', 'verifying', 'useDifferentEmail', 'resendCode', 'trustAadhaar', 'trustGps', 'trustInsurance', 'phone']],
  ['Website landing page (computers) and top bar', ['landing', 'web']],
  ['Home (parent)', ['home', 'greeting', 'matcher', 'handshake', 'whatis', 'install', 'care', 'tour', 'refer', 'referral', 'pick', 'nohost', 'city', 'outside', 'comingSoon', 'splash', 'footerExpanding']],
  ['Saved addresses', ['addr']],
  ['Care guides', ['guides']],
  ['Explore: find a host, filters, map', ['explore', 'filter', 'match', 'highlight', 'service', 'ask', 'rating', 'badge']],
  ['Host profile (what a parent sees)', ['sitterProfile', 'boardingProfile', 'checks', 'check', 'verified', 'share', 'availView']],
  ['Booking a host', ['bookingFlow', 'pricing', 'prestay', 'cal']],
  ['Pay (online payment screen)', ['payment', 'pay']],
  ['Bookings: my bookings, live updates, reviews, reports', ['bookings', 'review', 'prev', 'tip', 'photoUpload', 'walkReport', 'stay', 'stayline', 'disputeForm', 'report', 'blocked', 'account']],
  ['Changing or cancelling a booking, refunds, receipts', ['change', 'changes', 'noShow', 'cancelReq', 'cancelPolicy', 'refund', 'receipt', 'receiptModal']],
  ['Nearby requests', ['nearby', 'broadcast']],
  ['Chat and messages', ['chat', 'convo', 'inbox', 'message', 'call']],
  ['My pets', ['pet', 'petCare', 'photo']],
  ['Account, settings and help', ['settings', 'profile', 'notifications', 'feedback', 'social', 'terms', 'privacy', 'common', 'nav', 'sitterMode']],
  ['Host sign-up (becoming a host)', ['sitterOnboarding', 'onbEst', 'onbResp', 'onbType', 'onbHome', 'hostId', 'kyc']],
  ['Host: edit profile, home, calendar, area', ['sitterEdit', 'bhome', 'strength', 'area', 'calendar', 'host', 'bring']],
  ['Host: Jobs and Earnings', ['sitter', 'earn', 'fy', 'journey', 'pendingApproval', 'live', 'thisMonth', 'payoutNote', 'newRequests', 'yourRating', 'totalWalks', 'tabNew', 'tabRequests', 'tabUpcoming', 'tabActive', 'tabPast', 'noNewRequests', 'noUpcomingJobs', 'noActiveWalks', 'noPastJobs', 'newRequestHint', 'confirmedHint', 'accept', 'decline', 'newBookingBanner', 'walkInProgress', 'onMyWay', 'arrived', 'enterOtpTitleWalk', 'enterOtpTitleDrop', 'enterOtpTitleVisit', 'finishCodeTitle', 'finishCodeHint', 'finishCodeWrong', 'finishWithoutCode', 'otpHint', 'start', 'sos', 'parentCollected', 'completeWalk', 'uploadPhotos', 'photosUploaded', 'homeNav', 'jobsNav', 'earningsNav', 'editProfileNav', 'needHelp', 'loadingJobs']],
];
const pageOf = (k) => {
  const p = k.split('_')[0];
  const hit = PAGES.find(([, prefixes]) => prefixes.includes(p));
  return hit ? hit[0] : 'Other screens';
};

const rows = [];
const unused = [];
Object.keys(hi).forEach((k) => {
  if (!used(k)) { unused.push(k); return; }
  rows.push({ page: pageOf(k), key: k, en: String(en[k] == null ? '' : en[k]), hi: String(hi[k]) });
});

// Hindi lines of the emails (welcome and reminder emails), from api/notify.js.
const notify = fs.readFileSync(path.join(ROOT, 'api', 'notify.js'), 'utf8');
const mailRows = [];
(function () {
  const re = /^\s+hi:\s*\[/gm;
  let m;
  while ((m = re.exec(notify))) {
    const open = notify.indexOf('[', m.index);
    const close = balanced(notify, open, '[', ']');
    const items = (0, eval)(notify.slice(open, close + 1));
    const before = notify.slice(0, m.index);
    const names = before.match(/^ {2}([A-Za-z_0-9]+):\s*(?:\([^)]*\)\s*=>\s*)?(?:\(\{|\{)/gm) || [];
    const name = names.length ? names[names.length - 1].trim().split(':')[0] : 'email';
    items.forEach((t, i) => mailRows.push({ page: 'Emails (sent in English, then Hindi)', key: name + '#' + (i + 1), en: '', hi: t }));
  }
}());
const all = rows.concat(mailRows);

const order = PAGES.map(([n]) => n).concat(['Other screens', 'Emails (sent in English, then Hindi)']);
const byPage = new Map();
order.forEach((n) => byPage.set(n, []));
all.forEach((r) => byPage.get(r.page).push(r));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const parts = [];
const toc = [];
let n = 0;
order.forEach((name) => {
  const list = byPage.get(name);
  if (!list.length) return;
  const id = 'p' + (++n);
  toc.push('<li><a href="#' + id + '">' + esc(name) + '</a> <span>' + list.length + '</span></li>');
  parts.push('<h2 id="' + id + '">' + n + '. ' + esc(name) + '</h2>');
  list.forEach((r) => {
    parts.push('<div class="e"><div class="hi">' + esc(r.hi) + '</div>' + (r.en ? '<div class="en">' + esc(r.en) + '</div>' : '') + '</div>');
  });
});

const html = '<!doctype html><html lang="hi"><head><meta charset="utf-8"><title>Fursday: Hindi text by screen</title><style>'
  + '@page{size:A4;margin:16mm 14mm}'
  + 'body{font-family:"Noto Sans Devanagari","Nirmala UI","Mangal",Inter,"Segoe UI",Arial,sans-serif;color:#15192A;font-size:12.5pt;line-height:1.5}'
  + 'h1{font-size:22pt;margin:0 0 4px;color:#14254A}'
  + '.sub{color:#5B6477;font-size:10.5pt;margin:0 0 14px}'
  + 'h2{font-size:15pt;color:#14254A;margin:26px 0 8px;padding-top:10px;border-top:2px solid #14254A;break-after:avoid}'
  + '.toc{columns:2;font-size:11pt;padding-left:18px}.toc li{margin:2px 0;break-inside:avoid}.toc span{color:#5B6477}'
  + '.e{break-inside:avoid;margin:0 0 9px;padding-left:10px;border-left:3px solid #E5DFD3}'
  + '.hi{font-size:13pt}.en{font-size:9.5pt;color:#6A7085}'
  + '.note{background:#FBF8F3;border:1px solid #E5DFD3;border-radius:8px;padding:8px 12px;font-size:10.5pt}'
  + '</style></head><body>'
  + '<h1>Fursday: every Hindi sentence, screen by screen</h1>'
  + '<p class="sub">Made ' + DATE + '. ' + all.length + ' sentences on ' + n + ' screens. The grey English line under each one is only there to show what it means.</p>'
  + '<div class="note">Words in curly brackets, such as {name} or {pet}, are filled in by the app (a person\'s name, a pet\'s name, a price, a date). Leave them as they are. Please mark anything that sounds wrong, unnatural or too formal. The attached sheet has the same text with a key for every line, so a correction can be matched to the exact place.</div>'
  + '<h2 style="border-top:none">Screens</h2><ol class="toc">' + toc.join('') + '</ol>'
  + parts.join('')
  + '</body></html>';

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(BASE + '.html', html);

const csvCell = (s) => '"' + String(s).replace(/"/g, '""') + '"';
fs.writeFileSync(BASE + '.csv', '\ufeff' + 'Screen,Key,Hindi (what the app shows),English (for reference)\r\n' + all.map((r) => [r.page, r.key, r.hi, r.en].map(csvCell).join(',')).join('\r\n') + '\r\n');

function findBrowser() {
  return [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean).find((p) => fs.existsSync(p));
}

let pdfNote = 'no Edge or Chrome found, so no PDF';
const browser = findBrowser();
if (browser) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fursday-hi-'));
  const url = 'file:///' + (BASE + '.html').replace(/\\/g, '/');
  const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + path.join(tmp, 'profile'), '--no-pdf-header-footer', '--print-to-pdf=' + BASE + '.pdf', url], { timeout: 240000 });
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* leave it */ }
  pdfNote = fs.existsSync(BASE + '.pdf') && r.status === 0 ? 'pdf ok' : 'pdf FAILED';
}
if (process.env.SHOW_UNUSED) console.log('Unused keys: ' + unused.join(' '));
console.log(all.length + ' sentences (' + rows.length + ' on screens, ' + mailRows.length + ' in emails) on ' + n + ' screens; skipped ' + unused.length + ' unused keys; ' + pdfNote + '.');
