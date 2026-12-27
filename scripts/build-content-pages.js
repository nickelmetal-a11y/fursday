// Writes the public content pages (Gurgaon service pages, become-a-host, guides) and
// public/sitemap.xml from scripts/content-data.js.
// Run: node scripts/build-content-pages.js   (re-run after editing the data file)
const fs = require('fs');
const path = require('path');
const { SERVICES, HOST_PAGE, GUIDES } = require('./content-data');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');
const SITE = 'https://app.fursday.in';
const UPDATED = '27 December 2026';

const legalSrc = fs.readFileSync(path.join(__dirname, 'build-legal-pages.js'), 'utf8');
const socialSrc = fs.readFileSync(path.join(root, 'src', 'socialLinks.js'), 'utf8');
const pick = (src, name) => (src.match(new RegExp(name + " = '([^']*)'")) || [])[1] || '';
const OPERATOR = pick(legalSrc, 'OPERATOR');
const UDYAM = pick(legalSrc, 'UDYAM');
const INSTAGRAM = pick(socialSrc, 'INSTAGRAM_URL');
const FACEBOOK = pick(socialSrc, 'FACEBOOK_URL');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cta = (slug, label) => `<a class="btn" href="${SITE}/?src=seo-${slug}">${esc(label || 'Open Fursday')}</a>`;

const sectionHtml = s => [
  s.h ? `<h2>${esc(s.h)}</h2>` : '',
  ...(s.p || []).map(p => `<p>${esc(p)}</p>`),
  s.ul ? `<ul>${s.ul.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '',
  s.ol ? `<ol>${s.ol.map(i => `<li>${esc(i)}</li>`).join('')}</ol>` : '',
].join('\n');

const faqHtml = faqs => faqs && faqs.length
  ? `<h2>Questions people ask</h2>\n` + faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')
  : '';

const faqJson = faqs => faqs && faqs.length ? `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
})}</script>` : '';

const articleJson = (g, url) => `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description,
  dateModified: '2026-12-27', mainEntityOfPage: url, image: SITE + '/share-card.png',
  author: { '@type': 'Organization', name: 'Fursday' }, publisher: { '@type': 'Organization', name: 'Fursday', logo: { '@type': 'ImageObject', url: SITE + '/logo512.png' } },
})}</script>`;

const social = [['Instagram', INSTAGRAM], ['Facebook', FACEBOOK]].filter(([, u]) => u)
  .map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('');

const page = ({ url, title, description, h1, kicker, body, jsonld, slug, ctaLabel }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.ico" sizes="32x32 48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#14254A">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Fursday">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/share-card.png">
<meta name="twitter:card" content="summary_large_image">
${jsonld || ''}
<style>
  :root { --navy:#14254A; --cream:#FBF8F3; --line:#E5DFD3; --muted:#5B6477; --card:#fff; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--cream); color:var(--navy); font:17px/1.7 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  .top { display:flex; align-items:center; justify-content:space-between; gap:12px; max-width:760px; margin:0 auto; padding:14px 16px; }
  .top a.logo { display:flex; align-items:center; gap:10px; color:var(--navy); font-weight:800; font-size:20px; text-decoration:none; }
  .top img { width:36px; height:36px; border-radius:9px; }
  main { max-width:760px; margin:0 auto; padding:8px 16px 56px; }
  h1 { font-size:32px; line-height:1.2; margin:18px 0 8px; text-wrap:balance; }
  h2 { font-size:21px; line-height:1.3; margin:32px 0 6px; }
  .kicker { color:var(--muted); font-size:14px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
  .lead { font-size:19px; color:#27365c; }
  p, li { max-width:68ch; }
  li { margin:6px 0; }
  .btn { display:inline-block; background:var(--navy); color:#fff; text-decoration:none; font-weight:700; padding:13px 24px; border-radius:12px; min-height:44px; }
  .box { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px; margin:32px 0 8px; }
  .box p { margin:0 0 14px; }
  details { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 16px; margin:8px 0; }
  summary { cursor:pointer; font-weight:600; }
  details p { margin:8px 0 0; color:#27365c; }
  .meta { color:var(--muted); font-size:14px; margin-top:28px; }
  nav.foot { margin-top:36px; padding-top:16px; border-top:1px solid var(--line); font-size:14px; display:flex; flex-wrap:wrap; gap:8px 18px; }
  nav.foot a { color:var(--navy); }
  .more a { display:block; margin:6px 0; }
</style>
</head>
<body>
<div class="top"><a class="logo" href="${SITE}/"><img src="/logo192.png" alt="">Fursday</a>${cta(slug, 'Open Fursday')}</div>
<main>
<div class="kicker">${esc(kicker)}</div>
<h1>${esc(h1)}</h1>
${body}
<div class="box"><p><strong>${esc(ctaLabel || 'Meet a host near you')}</strong><br>It is free to look, to message hosts and to book a meet and greet.</p>${cta(slug, ctaLabel || 'Find a host on Fursday')}</div>
<div class="meta">Last updated ${UPDATED}. Fursday is operated by ${esc(OPERATOR)}, India. Udyam Registration No. ${esc(UDYAM)}.</div>
<nav class="foot">
  <a href="/guides">Guides</a>
  <a href="/gurgaon/pet-boarding">Pet boarding</a>
  <a href="/gurgaon/dog-walking">Dog walking</a>
  <a href="/gurgaon/pet-daycare">Pet daycare</a>
  <a href="/gurgaon/pet-sitting">Pet sitting</a>
  <a href="/become-a-host">Become a host</a>
  <a href="/about">About</a>
  <a href="/terms">Terms</a>
  <a href="/privacy">Privacy</a>
  <a href="/contact">Contact</a>
  ${social}
</nav>
</main>
</body>
</html>
`;

const write = (rel, html) => {
  const file = path.join(pub, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
};

const urls = ['/', '/about', '/contact', '/new-year-boarding', '/terms', '/privacy', '/refund'];

SERVICES.forEach(s => {
  const url = `${SITE}/gurgaon/${s.slug}`;
  urls.push(`/gurgaon/${s.slug}`);
  write(`gurgaon/${s.slug}.html`, page({
    url, title: s.metaTitle, description: s.description, h1: s.title, kicker: 'Gurgaon', slug: s.slug,
    jsonld: faqJson(s.faqs),
    body: `<p class="lead">${esc(s.intro)}</p>\n${s.sections.map(sectionHtml).join('\n')}\n${faqHtml(s.faqs)}`,
  }));
});

urls.push('/become-a-host');
write('become-a-host.html', page({
  url: `${SITE}/become-a-host`, title: HOST_PAGE.metaTitle, description: HOST_PAGE.description, h1: HOST_PAGE.title,
  kicker: 'For hosts and walkers', slug: HOST_PAGE.slug, ctaLabel: 'Apply to become a host', jsonld: faqJson(HOST_PAGE.faqs),
  body: `<p class="lead">${esc(HOST_PAGE.intro)}</p>\n${HOST_PAGE.sections.map(sectionHtml).join('\n')}\n${faqHtml(HOST_PAGE.faqs)}`,
}));

const guideBySlug = Object.fromEntries(GUIDES.map(g => [g.slug, g]));
urls.push('/guides');
GUIDES.forEach(g => {
  const url = `${SITE}/guides/${g.slug}`;
  urls.push(`/guides/${g.slug}`);
  const more = (g.related || []).map(r => guideBySlug[r]).filter(Boolean)
    .map(r => `<a href="/guides/${r.slug}">${esc(r.title)}</a>`).join('');
  write(`guides/${g.slug}.html`, page({
    url, title: `${g.title} | Fursday`, description: g.description, h1: g.title, kicker: 'Fursday guide', slug: `guide-${g.slug}`,
    jsonld: articleJson(g, url),
    body: `${g.sections.map(sectionHtml).join('\n')}\n${more ? `<h2>Keep reading</h2><div class="more">${more}</div>` : ''}\n<p class="meta">General information, not veterinary or legal advice. Ask your vet about your own pet.</p>`,
  }));
});

write('guides/index.html', page({
  url: `${SITE}/guides`, title: 'Pet care guides for Gurgaon | Fursday',
  description: 'Practical guides on choosing a pet host, preparing for boarding, walking in the heat and more.',
  h1: 'Pet care guides', kicker: 'Fursday guides', slug: 'guides',
  body: `<p class="lead">Short, practical guides for pet parents and hosts in Gurgaon.</p>\n<div class="more">${GUIDES.map(g => `<h2><a href="/guides/${g.slug}">${esc(g.title)}</a></h2><p>${esc(g.description)}</p>`).join('\n')}</div>`,
}));

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${SITE}${u === '/' ? '/' : u}</loc></url>`).join('\n')}\n</urlset>\n`;
fs.writeFileSync(path.join(pub, 'sitemap.xml'), sitemap);

console.log(`Wrote ${SERVICES.length} service pages, become-a-host, ${GUIDES.length} guides, the guides index and sitemap.xml (${urls.length} urls)`);
