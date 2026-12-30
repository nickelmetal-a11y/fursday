// Builds the system mind map in every format from one text outline.
//   Source (edit this): marketing/mindmap/fursday-system-mindmap.txt   (2 spaces per level, first line is the centre)
//   Output: .html (works offline, no internet needed), .svg, .md, and, when Microsoft Edge or Chrome is installed, .png and .pdf
//   It also refreshes the text copy of the map inside marketing/FURSDAY_MANUAL.md (run scripts/build-manual.js after).
// Usage: node scripts/build-mindmap.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const DIR = path.join(__dirname, '..', 'marketing', 'mindmap');
const BASE = path.join(DIR, 'fursday-system-mindmap');
const MANUAL = path.join(__dirname, '..', 'marketing', 'FURSDAY_MANUAL.md');
const TITLE = 'Fursday system mind map';
const UPDATED = new Date().toISOString().slice(0, 10);
const SUBTITLE = 'Which tool does what. No passwords or keys are shown. Details: marketing/FURSDAY_MANUAL.md. Updated ' + UPDATED + '.';

function parse(text) {
  const rows = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const root = { t: rows[0].trim(), c: [] };
  const stack = [{ indent: -1, node: root }];
  rows.slice(1).forEach((line) => {
    const indent = line.match(/^ */)[0].length;
    const node = { t: line.trim(), c: [] };
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    stack[stack.length - 1].node.c.push(node);
    stack.push({ indent, node });
  });
  return root;
}

// Pure function: tree in, SVG text out. It is also copied into the HTML page, so keep it free of outside references.
function buildSvg(tree, opts) {
  opts = opts || {};
  var collapsed = opts.collapsed || {};
  var PAL = ['#1F5A43', '#B8650A', '#2B5BA8', '#8E3B7A', '#A32B2B', '#0F7C86', '#7A6A12', '#4A4F8C'];
  var NAVY = '#14254A', INK = '#14254A', BG = '#FBF8F3';
  var PX = 12, PY = 8, GAPX = 54, GAPY = 9, MARGIN = 28;
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function sizeFor(d) { return d === 0 ? 20 : d === 1 ? 15 : 13; }
  function wrapAt(d) { return d === 0 ? 12 : d === 1 ? 22 : 30; }
  function wrap(text, n) {
    var words = text.split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      while (w.length > n) { if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, n)); w = w.slice(n); }
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= n) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }
  var counter = 0;
  function prep(node, depth, branch) {
    node.id = 'n' + (counter++);
    node.depth = depth;
    node.branch = branch;
    var size = sizeFor(depth);
    node.size = size;
    node.lines = wrap(node.t, wrapAt(depth));
    var longest = node.lines.reduce(function (m, l) { return Math.max(m, l.length); }, 1);
    node.w = Math.round(longest * size * (depth === 0 ? 0.62 : depth === 1 ? 0.6 : 0.56) + PX * 2 + (node.c.length ? 14 : 0));
    node.h = Math.round(node.lines.length * size * 1.32 + PY * 2);
    node.c.forEach(function (ch, i) { prep(ch, depth + 1, depth === 0 ? i : branch); });
  }
  prep(tree, 0, -1);
  function kids(n) { return collapsed[n.id] ? [] : n.c; }
  function height(n) {
    var k = kids(n);
    if (!k.length) return n.h;
    var sum = 0; k.forEach(function (c) { sum += height(c); });
    return Math.max(n.h, sum + GAPY * (k.length - 1));
  }
  var tops = tree.c;
  var hs = tops.map(height);
  var total = hs.reduce(function (a, b) { return a + b; }, 0);
  var best = 0, bestDiff = Infinity, acc = 0;
  for (var k = 0; k <= tops.length; k++) {
    var diff = Math.abs(acc - (total - acc));
    if (diff < bestDiff) { bestDiff = diff; best = k; }
    acc += hs[k] || 0;
  }
  var right = tops.slice(0, best), left = tops.slice(best);
  function sideHeight(list) { var s = 0; list.forEach(function (n) { s += height(n); }); return s + GAPY * Math.max(0, list.length - 1) + 0; }
  var H = Math.max(sideHeight(right), sideHeight(left), tree.h);
  function colWidths(list) {
    var cw = [];
    (function walk(ns, d) { ns.forEach(function (n) { cw[d] = Math.max(cw[d] || 0, n.w); walk(kids(n), d + 1); }); })(list, 1);
    return cw;
  }
  var boxes = [], links = [];
  function layoutSide(list, dir) {
    if (!list.length) return;
    var cw = colWidths(list), colX = [];
    var edge = dir > 0 ? tree.w / 2 : -tree.w / 2;
    var x = edge + dir * GAPX;
    for (var d = 1; d < cw.length; d++) { colX[d] = x; x += dir * (cw[d] + GAPX); }
    var sideH = sideHeight(list);
    function place(n, top, parent) {
      var th = height(n), k = kids(n);
      var cy;
      if (!k.length) cy = top + th / 2;
      else {
        var sum = 0; k.forEach(function (c) { sum += height(c); });
        sum += GAPY * (k.length - 1);
        var cur = top + (th - sum) / 2, first = null, last = null;
        k.forEach(function (c) {
          var ch = height(c);
          var cc = place(c, cur, n);
          if (first === null) first = cc; last = cc;
          cur += ch + GAPY;
        });
        cy = (first + last) / 2;
      }
      n.cy = cy;
      n.x = dir > 0 ? colX[n.depth] : colX[n.depth] - n.w;
      n.dir = dir;
      boxes.push(n);
      if (parent) links.push({ p: parent, c: n });
      return cy;
    }
    var cur = (H - sideH) / 2;
    list.forEach(function (n) {
      var th = height(n);
      place(n, cur, tree);
      cur += th + GAPY;
    });
  }
  tree.cy = H / 2; tree.x = -tree.w / 2; tree.dir = 0;
  layoutSide(right, 1);
  layoutSide(left, -1);
  boxes.push(tree);
  var minX = Infinity, maxX = -Infinity;
  boxes.forEach(function (n) { minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x + n.w + 12); });
  var head = opts.header ? 62 : 0;
  var offX = MARGIN - minX + 12, offY = MARGIN + head;
  var W = Math.ceil(maxX - minX + MARGIN * 2 + 12), Ht = Math.ceil(H + MARGIN * 2 + head);
  function col(n) { return n.branch < 0 ? NAVY : PAL[n.branch % PAL.length]; }
  var out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + Ht + '" width="' + W + '" height="' + Ht + '" role="img" aria-label="' + esc(opts.label || 'Fursday system mind map') + '" font-family="Inter, \'Segoe UI\', system-ui, -apple-system, Roboto, Arial, sans-serif">');
  out.push('<rect width="' + W + '" height="' + Ht + '" fill="' + BG + '"/>');
  if (opts.header) {
    out.push('<text x="' + MARGIN + '" y="' + (MARGIN + 18) + '" font-size="24" font-weight="700" fill="' + INK + '">' + esc(opts.title || '') + '</text>');
    out.push('<text x="' + MARGIN + '" y="' + (MARGIN + 40) + '" font-size="13" fill="#5B6477">' + esc(opts.subtitle || '') + '</text>');
  }
  links.forEach(function (l) {
    var p = l.p, c = l.c, dir = c.dir;
    var px = (p === tree ? 0 : (dir > 0 ? p.x + p.w : p.x)) + offX;
    var cx = (dir > 0 ? c.x : c.x + c.w) + offX;
    var py = p.cy + offY, cy = c.cy + offY, dx = Math.abs(cx - px) * 0.5 * dir;
    var wdt = c.depth === 1 ? 2.6 : c.depth === 2 ? 1.8 : 1.3;
    out.push('<path d="M' + px.toFixed(1) + ' ' + py.toFixed(1) + ' C' + (px + dx).toFixed(1) + ' ' + py.toFixed(1) + ' ' + (cx - dx).toFixed(1) + ' ' + cy.toFixed(1) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + '" fill="none" stroke="' + col(c) + '" stroke-width="' + wdt + '" stroke-opacity="' + (c.depth === 1 ? 0.9 : 0.55) + '" stroke-linecap="round"/>');
  });
  boxes.forEach(function (n) {
    var x = n.x + offX, y = n.cy + offY - n.h / 2, color = col(n);
    var has = n.c.length > 0, isCol = !!collapsed[n.id];
    var fill = n.depth <= 1 ? color : '#FFFFFF', txt = n.depth <= 1 ? '#FFFFFF' : INK;
    out.push('<g data-id="' + n.id + '"' + (has && n.depth > 0 ? ' class="has"' : '') + '>');
    out.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + n.w + '" height="' + n.h + '" rx="' + (n.depth === 0 ? 26 : 10) + '" fill="' + fill + '" stroke="' + color + '" stroke-width="1.6"/>');
    var lh = n.size * 1.32, ty = y + PY + n.size * 1.0;
    n.lines.forEach(function (ln, i) {
      var tx = n.depth === 0 ? x + n.w / 2 : x + PX;
      out.push('<text x="' + tx.toFixed(1) + '" y="' + (ty + i * lh).toFixed(1) + '" font-size="' + n.size + '" font-weight="' + (n.depth <= 1 ? 700 : 500) + '" fill="' + txt + '"' + (n.depth === 0 ? ' text-anchor="middle"' : '') + '>' + esc(ln) + '</text>');
    });
    if (has && n.depth > 0) {
      var bx = n.dir > 0 ? x + n.w : x, by = n.cy + offY;
      out.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="8.5" fill="#FFFFFF" stroke="' + color + '" stroke-width="1.6"/>');
      out.push('<text x="' + bx.toFixed(1) + '" y="' + (by + 4).toFixed(1) + '" font-size="' + (isCol ? 10 : 13) + '" font-weight="700" text-anchor="middle" fill="' + color + '">' + (isCol ? n.c.length : '\u2212') + '</text>');
    }
    out.push('</g>');
  });
  out.push('</svg>');
  return { svg: out.join(''), w: W, h: Ht, ids: (function () { var a = []; boxes.forEach(function (n) { a.push(n); }); return a; })() };
}

function outlineList(node) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<ul>' + node.c.map((n) => '<li>' + esc(n.t) + (n.c.length ? outlineList(n) : '') + '</li>').join('') + '</ul>';
}

function outlineMd(node, depth) {
  return node.c.map((n) => '  '.repeat(depth) + '- ' + n.t + '\n' + outlineMd(n, depth + 1)).join('');
}

function buildHtml(tree, treeJson) {
  const fnSource = buildSvg.toString();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${TITLE}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:Inter,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;background:#FBF8F3;color:#14254A}
  header{padding:16px 18px 10px}
  h1{font-size:22px;margin:0 0 4px}
  header p{margin:0 0 12px;color:#5B6477;font-size:14px}
  .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  button{font:inherit;font-size:14px;font-weight:600;border:1px solid #14254A;background:#fff;color:#14254A;border-radius:10px;padding:8px 12px;cursor:pointer}
  button:hover{background:#14254A;color:#fff}
  .hint{font-size:13px;color:#5B6477}
  #wrap{overflow:auto;border-top:1px solid #E5DFD3;border-bottom:1px solid #E5DFD3;background:#FBF8F3;height:calc(100vh - 150px);min-height:360px}
  #map svg{display:block}
  #map g.has{cursor:pointer}
  #map g.has:hover rect{stroke-width:2.6}
  details{padding:14px 18px 40px;max-width:900px}
  summary{cursor:pointer;font-weight:700}
  ul{padding-left:20px}
  li{margin:3px 0}
</style>
</head>
<body>
<header>
  <h1>${TITLE}</h1>
  <p>${SUBTITLE}</p>
  <div class="bar">
    <button id="expand" type="button">Open all</button>
    <button id="collapse" type="button">Close to main branches</button>
    <button id="zoomOut" type="button" aria-label="Zoom out">&minus;</button>
    <button id="zoomIn" type="button" aria-label="Zoom in">+</button>
    <button id="fit" type="button">Fit to screen</button>
    <span class="hint">Click a box with a circle to open or close it. Scroll to move around.</span>
  </div>
</header>
<div id="wrap"><div id="map"></div></div>
<details open>
  <summary>Text outline (also readable without scripts)</summary>
  ${outlineList(tree)}
</details>
<script>
var TREE = ${treeJson};
var buildSvg = ${fnSource};
(function () {
  var collapsed = {}, zoom = 1, last = null;
  var map = document.getElementById('map'), wrap = document.getElementById('wrap');
  function draw() {
    last = buildSvg(JSON.parse(JSON.stringify(TREE)), { collapsed: collapsed });
    map.innerHTML = last.svg;
    apply();
  }
  function apply() {
    var s = map.firstChild;
    s.setAttribute('width', Math.round(last.w * zoom));
    s.setAttribute('height', Math.round(last.h * zoom));
  }
  function fit() { zoom = Math.max(0.2, Math.min(1.2, (wrap.clientWidth - 8) / last.w)); apply(); }
  function allNodes(n, out) { out.push(n); n.c.forEach(function (c) { allNodes(c, out); }); return out; }
  function idsOf(filter) {
    var t = JSON.parse(JSON.stringify(TREE)), r = buildSvg(t, {}), ids = {};
    r.ids.forEach(function (n) { if (n.c.length && filter(n)) ids[n.id] = true; });
    return ids;
  }
  map.addEventListener('click', function (e) {
    var g = e.target.closest ? e.target.closest('g.has') : null;
    if (!g) return;
    var id = g.getAttribute('data-id');
    if (collapsed[id]) delete collapsed[id]; else collapsed[id] = true;
    draw();
  });
  document.getElementById('expand').onclick = function () { collapsed = {}; draw(); };
  document.getElementById('collapse').onclick = function () { collapsed = idsOf(function (n) { return n.depth === 1; }); draw(); };
  document.getElementById('zoomIn').onclick = function () { zoom = Math.min(2.5, zoom * 1.2); apply(); };
  document.getElementById('zoomOut').onclick = function () { zoom = Math.max(0.15, zoom / 1.2); apply(); };
  document.getElementById('fit').onclick = fit;
  draw();
  fit();
})();
</script>
</body>
</html>
`;
}

function findBrowser() {
  const list = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  return list.find((p) => fs.existsSync(p));
}

function raster(browser, svg, w, h) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fursday-mm-'));
  const page = path.join(tmp, 'map.html');
  fs.writeFileSync(page, '<!doctype html><meta charset="utf-8"><style>@page{size:' + w + 'px ' + h + 'px;margin:0}html,body{margin:0;padding:0;background:#FBF8F3}svg{display:block}</style>' + svg);
  const url = 'file:///' + page.replace(/\\/g, '/');
  const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + path.join(tmp, 'profile')];
  const png = BASE + '.png', pdf = BASE + '.pdf';
  const a = spawnSync(browser, common.concat(['--force-device-scale-factor=1.5', '--window-size=' + w + ',' + h, '--screenshot=' + png, url]), { timeout: 120000 });
  const b = spawnSync(browser, common.concat(['--no-pdf-header-footer', '--print-to-pdf=' + pdf, url]), { timeout: 120000 });
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* leave it */ }
  return { png: fs.existsSync(png) && a.status === 0, pdf: fs.existsSync(pdf) && b.status === 0 };
}

function main() {
  const source = fs.readFileSync(BASE + '.txt', 'utf8');
  const tree = parse(source);
  const treeJson = JSON.stringify(tree).replace(/</g, '\\u003c');

  fs.writeFileSync(BASE + '.html', buildHtml(tree, treeJson));

  const full = buildSvg(parse(source), { header: true, title: TITLE, subtitle: SUBTITLE });
  fs.writeFileSync(BASE + '.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + full.svg + '\n');

  fs.writeFileSync(BASE + '.md', '# ' + TITLE + '\n\n' + SUBTITLE + '\n\n- **' + tree.t + '**\n' + outlineMd(tree, 1));

  const browser = findBrowser();
  let note = 'no Edge or Chrome found, so no PNG or PDF';
  if (browser) {
    const r = raster(browser, full.svg, full.w, full.h);
    note = 'png ' + (r.png ? 'ok' : 'FAILED') + ', pdf ' + (r.pdf ? 'ok' : 'FAILED');
  }

  let manual = fs.readFileSync(MANUAL, 'utf8');
  const nl = manual.includes('\r\n') ? '\r\n' : '\n';
  const block = 'mindmap\n  root((' + tree.t + '))\n' + source.replace(/\r/g, '').split('\n').filter((l) => l.trim()).slice(1).map((l) => '  ' + l).join('\n');
  const re = /```mermaid\r?\nmindmap[\s\S]*?```/;
  if (re.test(manual)) {
    manual = manual.replace(re, () => ('```mermaid\n' + block + '\n```').replace(/\n/g, nl));
    fs.writeFileSync(MANUAL, manual);
  }
  console.log('Mind map written: html, svg, md (' + full.w + 'x' + full.h + '); ' + note + '. Manual copy refreshed; run scripts/build-manual.js next.');
}

main();
