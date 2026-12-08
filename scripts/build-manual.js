// Writes marketing/FURSDAY_MANUAL.html from marketing/FURSDAY_MANUAL.md: one self-contained page
// (no internet needed) with a sidebar, search, dark mode and print styles.
// Run after editing the .md file: node scripts/build-manual.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'marketing', 'FURSDAY_MANUAL.md'), 'utf8').replace(/\r\n/g, '\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function inline(raw) {
  const codes = [];
  let s = esc(raw).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(>])(https?:\/\/[^\s<)|]+[^\s<).,;|])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + codes[+i] + '</code>');
}

function mindmapTree(text) {
  const items = [];
  text.split('\n').slice(1).forEach((line) => {
    if (!line.trim()) return;
    const depth = (line.match(/^ */)[0].length) / 2;
    const label = line.trim().replace(/^root\(\((.*)\)\)$/, '$1');
    items.push({ depth, label });
  });
  let pos = 0;
  const level = (depth) => {
    let html = '';
    while (pos < items.length && items[pos].depth === depth) {
      const it = items[pos++];
      const kids = pos < items.length && items[pos].depth > depth ? '<ul>' + level(depth + 1) + '</ul>' : '';
      html += '<li><span>' + esc(it.label) + '</span>' + kids + '</li>';
    }
    return html;
  };
  return '<div class="mindmap"><ul class="mm-root">' + level(1) + '</ul></div>';
}

const lines = src.split('\n');
const out = [];
const nav = [];
let part = null;
let i = 0;
let title = 'Fursday System Manual';
let updated = '';
let sectionOpen = false;

const closeSection = () => { if (sectionOpen) { out.push('</section>'); sectionOpen = false; } };

while (i < lines.length) {
  const line = lines[i];
  if (!line.trim()) { i++; continue; }

  let m;
  if ((m = line.match(/^# (Part [A-Z])\. (.+)$/))) {
    closeSection();
    part = { id: slug(m[1] + ' ' + m[2]), label: m[1], name: m[2], items: [] };
    nav.push(part);
    out.push('<div class="part" id="' + part.id + '"><span class="part-label">' + esc(m[1]) + '</span><h2 class="part-title">' + esc(m[2]) + '</h2></div>');
    i++; continue;
  }
  if ((m = line.match(/^# (.+)$/))) { title = m[1]; i++; continue; }
  if ((m = line.match(/^## (\d+)\. (.+)$/))) {
    closeSection();
    const id = 's' + m[1] + '-' + slug(m[2]);
    if (part) part.items.push({ id, num: m[1], name: m[2] });
    out.push('<section class="sec" id="' + id + '"><h3><span class="num">' + m[1] + '</span>' + inline(m[2]) + '</h3>');
    sectionOpen = true; i++; continue;
  }
  if ((m = line.match(/^### (.+)$/))) { out.push('<h4>' + inline(m[1]) + '</h4>'); i++; continue; }
  if (/^---+$/.test(line.trim())) { i++; continue; }
  if ((m = line.match(/^Last updated: (\d{4}-\d{2}-\d{2})/))) { updated = m[1]; i++; continue; }

  if (line.startsWith('```')) {
    const kind = line.slice(3).trim();
    const body = [];
    i++;
    while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]);
    i++;
    out.push(kind === 'mermaid' ? mindmapTree(body.join('\n')) : '<pre><code>' + esc(body.join('\n')) + '</code></pre>');
    continue;
  }

  if (line.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
    const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const head = cells(rows[0]);
    const body = rows.slice(2).map(cells);
    out.push('<div class="tablewrap"><table><thead><tr>' + head.map((h) => '<th>' + inline(h) + '</th>').join('') + '</tr></thead><tbody>' +
      body.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
    continue;
  }

  if (/^(- |\d+\. )/.test(line)) {
    const ordered = /^\d+\. /.test(line);
    const items = [];
    while (i < lines.length && /^(- |\d+\. )/.test(lines[i])) items.push(lines[i++].replace(/^(- |\d+\. )/, ''));
    const tag = ordered ? 'ol' : 'ul';
    out.push('<' + tag + '>' + items.map((t) => '<li>' + inline(t) + '</li>').join('') + '</' + tag + '>');
    continue;
  }

  const para = [];
  while (i < lines.length && lines[i].trim() && !/^(#|\||```|- |\d+\. |---)/.test(lines[i])) para.push(lines[i++]);
  if (!para.length) throw new Error('Cannot read manual line ' + (i + 1) + ': ' + lines[i]);
  const text = para.join(' ');
  const callout = /^\*\*No passwords/.test(text) || /^\*\*(Open owner decision|What is lost)/.test(text);
  out.push('<p' + (callout ? ' class="callout"' : '') + '>' + inline(text) + '</p>');
}
closeSection();

const navHtml = nav.map((p) => '<div class="navpart"><a class="navpart-title" href="#' + p.id + '"><b>' + esc(p.label) + '</b> ' + esc(p.name) + '</a>' +
  p.items.map((s) => '<a class="navitem" href="#' + s.id + '" data-text="' + esc((s.num + ' ' + s.name).toLowerCase()) + '"><span>' + s.num + '</span>' + esc(s.name) + '</a>').join('') + '</div>').join('');

const css = `
:root{--bg:#FBF8F3;--surface:#FFFFFF;--ink:#14254A;--text:#2B3447;--muted:#6B7488;--line:#E7E0D3;--accent:#C8601B;--accent-soft:#FBEBDD;--green:#1F5A43;--green-soft:#E6F0EA;--code:#F1ECE2;--shadow:0 1px 2px rgba(20,37,74,.06),0 8px 24px rgba(20,37,74,.06)}
@media (prefers-color-scheme:dark){:root{--bg:#10151F;--surface:#171E2B;--ink:#EAF0FB;--text:#CBD4E4;--muted:#8E9AB3;--line:#26324A;--accent:#F0954F;--accent-soft:#2A2118;--green:#7FD1A8;--green-soft:#15281F;--code:#1D2636;--shadow:none}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:20px}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.layout{display:grid;grid-template-columns:300px minmax(0,1fr);min-height:100vh}
aside{position:sticky;top:0;height:100vh;overflow-y:auto;padding:24px 18px 40px;border-right:1px solid var(--line);background:var(--surface)}
.brand{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#E8863A,#fff 50%,#2E8B57);display:grid;place-items:center;color:#14254A;font-weight:800;font-family:Georgia,serif;font-size:19px;border:1px solid var(--line)}
.brand b{font:700 17px/1.1 Georgia,"Times New Roman",serif;color:var(--ink)}.brand small{display:block;color:var(--muted);font-size:12px}
#q{width:100%;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit;font-size:14px;margin-bottom:14px}
#q:focus{outline:2px solid var(--accent);outline-offset:1px}
.navpart{margin-bottom:14px}.navpart-title{display:block;font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--accent);text-decoration:none;font-weight:700;margin:12px 0 4px}
.navpart-title b{color:var(--ink)}
.navitem{display:flex;gap:8px;padding:5px 8px;border-radius:8px;color:var(--text);text-decoration:none;font-size:14px;line-height:1.35}
.navitem span{color:var(--muted);min-width:22px;font-variant-numeric:tabular-nums}
.navitem:hover{background:var(--accent-soft)}.navitem.on{background:var(--accent-soft);color:var(--ink);font-weight:600}
main{padding:0 clamp(18px,5vw,64px) 80px;max-width:1040px;width:100%}
.hero{padding:56px 0 28px;border-bottom:1px solid var(--line);margin-bottom:8px}
.hero .eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
.hero h1{font:700 clamp(34px,5vw,52px)/1.08 Georgia,"Times New Roman",serif;color:var(--ink);margin:10px 0 12px;text-wrap:balance}
.hero p{margin:0;color:var(--muted);max-width:60ch}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.chip{font-size:12.5px;padding:5px 11px;border-radius:99px;background:var(--surface);border:1px solid var(--line);color:var(--ink)}
.chip.warn{background:var(--accent-soft);border-color:transparent;color:var(--accent);font-weight:600}.chip.ok{background:var(--green-soft);border-color:transparent;color:var(--green);font-weight:600}
.part{margin:64px 0 8px;padding-top:28px;border-top:3px solid var(--ink)}
.part-label{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:700}
.part-title{font:700 clamp(26px,3.4vw,34px)/1.15 Georgia,"Times New Roman",serif;color:var(--ink);margin:4px 0 0}
.sec{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:22px 26px;margin:18px 0;box-shadow:var(--shadow)}
.sec h3{display:flex;gap:12px;align-items:baseline;font:700 21px/1.25 Georgia,"Times New Roman",serif;color:var(--ink);margin:0 0 10px}
.num{font:600 13px ui-sans-serif,system-ui,sans-serif;color:var(--accent);background:var(--accent-soft);border-radius:8px;padding:2px 8px;min-width:30px;text-align:center}
h4{font-size:15px;color:var(--ink);margin:22px 0 4px;letter-spacing:.01em}
p{margin:10px 0}ul,ol{margin:8px 0;padding-left:22px}li{margin:5px 0}li::marker{color:var(--accent)}
strong{color:var(--ink)}a{color:var(--accent);text-underline-offset:2px;word-break:break-word}
code{font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);padding:1px 6px;border-radius:6px;color:var(--ink);word-break:break-word}
pre{background:var(--code);padding:14px;border-radius:12px;overflow-x:auto}pre code{background:none;padding:0}
.callout{background:var(--accent-soft);border-left:4px solid var(--accent);padding:12px 16px;border-radius:0 12px 12px 0;color:var(--ink)}
.tablewrap{overflow-x:auto;margin:14px 0;border:1px solid var(--line);border-radius:12px}
table{border-collapse:collapse;width:100%;font-size:14.5px;min-width:520px}
th{background:var(--code);color:var(--ink);text-align:left;font-weight:700;font-size:12.5px;letter-spacing:.04em;text-transform:uppercase}
th,td{padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}tbody tr:last-child td{border-bottom:none}tbody tr:nth-child(even){background:color-mix(in srgb,var(--code) 45%,transparent)}
td:first-child{font-weight:600;color:var(--ink)}
.mindmap{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:18px 22px;margin:14px 0}
.mm-root,.mm-root ul{list-style:none;margin:0;padding-left:20px;border-left:2px solid var(--line)}.mm-root{border:none;padding:0}
.mm-root>li>span{font:700 22px Georgia,serif;color:var(--ink)}.mm-root>li>ul>li>span{font-weight:700;color:var(--accent)}
.mm-root li{margin:4px 0;position:relative}.mm-root li span{font-size:14.5px}
#top{position:fixed;right:18px;bottom:18px;background:var(--ink);color:var(--bg);border-radius:99px;padding:8px 14px;font-size:13px;text-decoration:none;opacity:0;pointer-events:none;transition:opacity .2s}
#top.show{opacity:.9;pointer-events:auto}
.menu{display:none}
.hidden{display:none!important}
footer{margin-top:60px;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:16px}
@media (max-width:900px){.layout{grid-template-columns:1fr}aside{position:static;height:auto;border-right:none;border-bottom:1px solid var(--line)}.navparts{display:none}aside.open .navparts{display:block}.menu{display:inline-block;background:none;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:7px 12px;font:inherit;font-size:14px;margin-bottom:10px}.sec{padding:18px}}
@media print{aside,#top{display:none}.layout{display:block}.sec{box-shadow:none;break-inside:avoid-page}body{background:#fff;color:#000}main{max-width:none;padding:0}}
`;

const js = `
const q=document.getElementById('q');const items=[...document.querySelectorAll('.navitem')];const secs=[...document.querySelectorAll('.sec')];
const text=new Map(secs.map(s=>[s.id,s.textContent.toLowerCase()]));
q.addEventListener('input',()=>{const v=q.value.trim().toLowerCase();items.forEach(a=>{const id=a.getAttribute('href').slice(1);a.classList.toggle('hidden',!!v&&!(a.dataset.text.includes(v)||(text.get(id)||'').includes(v)))});secs.forEach(s=>s.classList.toggle('hidden',!!v&&!(text.get(s.id)||'').includes(v)))});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();q.focus()}});
const io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){items.forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+e.target.id))}})},{rootMargin:'-20% 0px -70% 0px'});
secs.forEach(s=>io.observe(s));
const top=document.getElementById('top');addEventListener('scroll',()=>top.classList.toggle('show',scrollY>600),{passive:true});
document.querySelector('.menu').addEventListener('click',()=>document.querySelector('aside').classList.toggle('open'));
`;

const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>' + esc(title) + '</title><meta name="color-scheme" content="light dark"><style>' + css + '</style></head><body>' +
  '<div class="layout"><aside><div class="brand"><div class="logo">F</div><div><b>Fursday</b><small>System manual</small></div></div>' +
  '<button class="menu" type="button">Contents</button><input id="q" type="search" placeholder="Search the manual (Ctrl+K)" aria-label="Search the manual">' +
  '<nav class="navparts">' + navHtml + '</nav></aside>' +
  '<main><header class="hero"><div class="eyebrow">Fursday · Pet care marketplace</div><h1>' + esc(title) + '</h1>' +
  '<p>Which tool does what, how the product and the money work, how to run the admin, and what to do next. Updated ' + esc(updated) + '.</p>' +
  '<div class="chips"><span class="chip ok">Customer app live</span><span class="chip warn">Online payment blocked</span><span class="chip">Pilot: pay the host directly</span><span class="chip">Public repo: no secrets here</span></div></header>' +
  out.join('\n') + '<footer>Generated from marketing/FURSDAY_MANUAL.md by scripts/build-manual.js. Edit the .md file, then run <code>node scripts/build-manual.js</code>.</footer></main></div>' +
  '<a id="top" href="#">Top</a><script>' + js + '</script></body></html>';

fs.writeFileSync(path.join(root, 'marketing', 'FURSDAY_MANUAL.html'), html);
console.log('Wrote marketing/FURSDAY_MANUAL.html (' + Math.round(html.length / 1024) + ' KB, ' + nav.length + ' parts)');
