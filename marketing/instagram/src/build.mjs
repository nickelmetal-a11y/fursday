// Builds Instagram "Become a Host" promo assets: 3 square feed posts + a 5-slide carousel.
// Needs: npm i puppeteer-core   and Chrome at the path below.
// Usage: node build.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || './out');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL_SHOW = 'app.fursday.in';
const PHOTOS = path.resolve(HERE, '../../../public/web/photos');
const photo = (name) => 'file:///' + path.join(PHOTOS, name).replace(/\\/g, '/');

const NAVY = '#14254A';
const SAFFRON = '#E8892B';
const CREAM = '#FBF8F3';
const INK = '#15192A';
const MUTED = '#6A7085';
const BORDER = '#ECE5DA';

const pawLogo = (c = '#fff') => `<svg width="26" height="26" viewBox="0 0 100 100"><g fill="${c}"><ellipse cx="50" cy="64" rx="21" ry="25"/><ellipse cx="27" cy="34" rx="9.5" ry="12.5" transform="rotate(-18 27 34)"/><ellipse cx="45" cy="24" rx="9.5" ry="13" transform="rotate(-6 45 24)"/><ellipse cx="64" cy="25" rx="9" ry="12.5" transform="rotate(8 64 25)"/><ellipse cx="78" cy="37" rx="8.5" ry="11.5" transform="rotate(24 78 37)"/></g></svg>`;

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v9h14v-9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  alert: '<path d="M12 3l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
};
const icon = (n, c = '#fff', sw = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;
const TILES = [NAVY, SAFFRON, '#2F7D5A', '#0E7C86'];

const CSS = `
@page { margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: ${CREAM}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Inter', sans-serif; color: ${INK}; -webkit-font-smoothing: antialiased; }
.frame { width: 1080px; height: 1080px; position: relative; overflow: hidden; background: ${CREAM}; display: flex; flex-direction: column; padding: 60px 68px 52px; }
.frame.center { justify-content: center; gap: 40px; }
.frame.center .top { position: absolute; top: 60px; left: 68px; right: 68px; }
.top { display: flex; align-items: center; justify-content: space-between; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand .mark { width: 42px; height: 42px; border-radius: 12px; background: ${NAVY}; display: flex; align-items: center; justify-content: center; }
.brand span { font-size: 24px; font-weight: 700; color: ${NAVY}; letter-spacing: -.3px; }
.eyebrow { font-size: 15px; font-weight: 700; letter-spacing: .6px; color: ${NAVY}; background: #fff; border: 1px solid ${BORDER}; padding: 10px 20px; border-radius: 999px; }
.photo { margin-top: 32px; border-radius: 28px; overflow: hidden; height: 440px; position: relative; box-shadow: 0 18px 40px rgba(20,37,74,.14); }
.photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.photo .scrim { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(20,37,74,0) 55%, rgba(20,37,74,.38) 100%); }
h1 { margin-top: 44px; font-size: 68px; line-height: 1.12; font-weight: 700; letter-spacing: -1px; color: ${NAVY}; max-width: 880px; }
h1 .acc { color: ${SAFFRON}; }
.sub { margin-top: 20px; font-size: 32px; line-height: 1.42; font-weight: 500; color: ${MUTED}; max-width: 860px; }
.spacer { flex: 1 1 auto; }
.bottomrow { display: flex; align-items: center; justify-content: space-between; margin-top: 24px; }
.cta { display: flex; align-items: center; gap: 12px; background: ${NAVY}; color: #fff; border-radius: 999px; padding: 18px 30px; font-size: 28px; font-weight: 700; }
.cta .mark { width: 30px; height: 30px; }
.footline { font-size: 20px; font-weight: 600; color: ${MUTED}; }
.badge { margin-top: 28px; display: inline-flex; align-items: center; gap: 16px; background: #FFF4E6; border: 1px solid #F3D9A0; border-radius: 20px; padding: 18px 26px; align-self: flex-start; }
.badge .dot { width: 14px; height: 14px; border-radius: 50%; background: ${SAFFRON}; flex-shrink: 0; }
.badge b { font-size: 26px; font-weight: 700; color: ${NAVY}; }
.pager { position: absolute; right: 68px; bottom: 52px; font-size: 20px; font-weight: 700; color: ${MUTED}; background: #fff; border: 1px solid ${BORDER}; border-radius: 999px; padding: 8px 18px; }
.grid4 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 48px; }
.offer { background: #fff; border: 1px solid ${BORDER}; border-radius: 22px; padding: 28px 26px; }
.offer .tile { width: 56px; height: 56px; border-radius: 16px; display: flex; align-items: center; justify-content: center; }
.offer .tile svg { width: 28px; height: 28px; }
.offer b { display: block; margin-top: 18px; font-size: 30px; font-weight: 700; color: ${NAVY}; }
.offer span { display: block; margin-top: 6px; font-size: 20px; line-height: 1.4; color: ${MUTED}; font-weight: 500; }
.steps { margin-top: 56px; display: flex; flex-direction: column; gap: 32px; }
.step { display: flex; gap: 22px; align-items: flex-start; }
.step .n { width: 48px; height: 48px; border-radius: 50%; background: ${SAFFRON}; color: #fff; font-weight: 700; font-size: 24px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.step b { display: block; font-size: 30px; font-weight: 700; color: ${NAVY}; }
.step span { display: block; margin-top: 4px; font-size: 21px; line-height: 1.45; color: ${MUTED}; font-weight: 500; }
.cards { margin-top: 44px; display: flex; flex-direction: column; gap: 18px; }
.card { background: #fff; border: 1px solid ${BORDER}; border-radius: 20px; padding: 24px 26px; display: flex; gap: 20px; align-items: flex-start; }
.card .tile { width: 48px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.card .tile svg { width: 24px; height: 24px; }
.card b { display: block; font-size: 27px; font-weight: 700; color: ${NAVY}; }
.card span { display: block; margin-top: 4px; font-size: 19px; line-height: 1.42; color: ${MUTED}; font-weight: 500; }
`;

const docHead = (title) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<style>${CSS}</style></head><body>`;

function postFrame({ eyebrow, img, head, sub, badge, cta = true, foot = 'Fursday · Delhi NCR & Pune' }) {
  return `<section class="frame">
    <div class="top"><div class="brand"><div class="mark">${pawLogo()}</div><span>Fursday</span></div><span class="eyebrow">${eyebrow}</span></div>
    ${img ? `<div class="photo"><img src="${photo(img)}"><div class="scrim"></div></div>` : ''}
    <h1>${head}</h1>
    <p class="sub">${sub}</p>
    ${badge ? `<div class="badge"><div class="dot"></div><b>${badge}</b></div>` : ''}
    <div class="spacer"></div>
    <div class="bottomrow">
      ${cta ? `<div class="cta">${pawLogo()}<span>${URL_SHOW}</span></div>` : '<span></span>'}
      <span class="footline">${foot}</span>
    </div>
  </section>`;
}

function slideHook(n) {
  return `<section class="frame">
    <div class="top"><div class="brand"><div class="mark">${pawLogo()}</div><span>Fursday</span></div><span class="eyebrow">BECOME A HOST · GURGAON</span></div>
    <div class="photo" style="height:500px"><img src="${photo('jack-russell.jpg')}"><div class="scrim"></div></div>
    <h1>Get paid to do what you'd do anyway — <span class="acc">hang out with pets.</span></h1>
    <p class="sub">Swipe to see how Fursday Hosts work, on your own time.</p>
    <div class="spacer"></div>
    <div class="pager">${n}</div>
  </section>`;
}

function slideOffers(n) {
  const offers = [
    ['home', 'Home boarding', 'Pets stay with you overnight'],
    ['sun', 'Daycare', 'A fun day at your place'],
    ['key', 'House-sitting', "Stay at the pet parent's home"],
    ['clock', '30 & 60-min walks', 'Near your own neighbourhood'],
  ];
  const html = offers.map(([i, h, d], k) => `<div class="offer"><div class="tile" style="background:${TILES[k % 4]}">${icon(i)}</div><b>${h}</b><span>${d}</span></div>`).join('');
  return `<section class="frame center">
    <div class="top"><div class="brand"><div class="mark">${pawLogo()}</div><span>Fursday</span></div><span class="eyebrow">WHAT YOU CAN OFFER</span></div>
    <h1 style="margin-top:0">Choose the care you want to give.</h1>
    <div class="grid4" style="margin-top:0">${html}</div>
    <p class="sub" style="font-size:24px;margin-top:0">You pick your area, your days and your own prices.</p>
    <div class="pager">${n}</div>
  </section>`;
}

function slideSteps(n) {
  const steps = [
    ['Sign in', `Open ${URL_SHOW} and sign in with an email code.`],
    ['Build your profile', 'Add a photo, your services, prices, area and days.'],
    ['Get approved', 'Our team reviews your profile, then requests start reaching you.'],
  ];
  const html = steps.map(([h, d], k) => `<div class="step"><div class="n">${k + 1}</div><div><b>${h}</b><span>${d}</span></div></div>`).join('');
  return `<section class="frame center">
    <div class="top"><div class="brand"><div class="mark">${pawLogo()}</div><span>Fursday</span></div><span class="eyebrow">HOW TO JOIN</span></div>
    <h1 style="margin-top:0">Three steps. Five minutes.</h1>
    <div class="steps" style="margin-top:0">${html}</div>
    <div class="pager">${n}</div>
  </section>`;
}

function slideWhy(n) {
  const why = [
    ['calendar', "You're in charge", 'Set your own prices, days and how many pets you take. Pause any time.'],
    ['lock', 'Safe handovers', 'The parent\u2019s 4-digit code starts and ends every booking.'],
    ['alert', 'Help close by', 'An emergency button in the app, and a support team behind you.'],
  ];
  const html = why.map(([i, h, d], k) => `<div class="card"><div class="tile" style="background:${TILES[(k + 1) % 4]}">${icon(i)}</div><div><b>${h}</b><span>${d}</span></div></div>`).join('');
  return `<section class="frame center">
    <div class="top"><div class="brand"><div class="mark">${pawLogo()}</div><span>Fursday</span></div><span class="eyebrow">WHY FURSDAY</span></div>
    <h1 style="margin-top:0">Built so you can say yes with confidence.</h1>
    <div class="cards" style="margin-top:0">${html}</div>
    <div class="pager">${n}</div>
  </section>`;
}

function slideCTA(n) {
  return postFrame({
    eyebrow: 'FOUNDING HOST',
    img: 'golden-rose.jpg',
    head: 'Ready to start?',
    sub: "Free to join. Launch phase: pet parents pay you directly (UPI or cash).",
    badge: '0% fee for Hosts 1\u201310 \u00b7 5% for Hosts 11\u201320 \u00b7 3 months each',
    cta: true,
    foot: '',
  }).replace('</section>', `<div class="pager">${n}</div></section>`);
}

async function render(browser, name, html) {
  const htmlPath = path.join(OUT, name + '.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  const page = await browser.newPage();
  await page.setViewport({ width: 540, height: 540, deviceScaleFactor: 2 });
  await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 20000))]));
  const sel = await page.$('.frame');
  await sel.screenshot({ path: path.join(OUT, name + '.png') });
  await page.close();
  console.log('rendered', name);
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--force-color-profile=srgb'] });

// 3 single square posts
await render(browser, 'Fursday-IG-Host-Post-A', docHead('Post A') + postFrame({
  eyebrow: 'BECOME A HOST · GURGAON',
  img: 'spaniel-park.jpg',
  head: "Get paid to do what you'd do anyway — <span class=\"acc\">hang out with pets.</span>",
  sub: 'Turn spare time into real income, caring for pets in your own neighbourhood.',
}) + '</body></html>');

await render(browser, 'Fursday-IG-Host-Post-B', docHead('Post B') + postFrame({
  eyebrow: 'BECOME A HOST · GURGAON',
  img: 'city-walk.jpg',
  head: 'Your hours. Your pets. <span class="acc">Your prices.</span>',
  sub: 'Walks, daycare, boarding or house-sitting — you decide what you offer and when.',
}) + '</body></html>');

await render(browser, 'Fursday-IG-Host-Post-C', docHead('Post C') + postFrame({
  eyebrow: 'BECOME A HOST · GURGAON',
  img: 'husky.jpg',
  head: 'Founding Host spots are <span class="acc">open now.</span>',
  sub: "Hosts 1\u201310 pay 0% fee for 3 months. Hosts 11\u201320 pay 5%. You always keep your own price.",
  badge: '0% fee for Hosts 1\u201310 \u00b7 5% for Hosts 11\u201320 \u00b7 3 months each',
}) + '</body></html>');

// 5-slide carousel
const slides = [slideHook, slideOffers, slideSteps, slideWhy, slideCTA];
for (let i = 0; i < slides.length; i++) {
  await render(browser, `Fursday-IG-Host-Carousel-${i + 1}`, docHead(`Carousel ${i + 1}`) + slides[i](`${i + 1}/${slides.length}`) + '</body></html>');
}

await browser.close();
console.log('done');
