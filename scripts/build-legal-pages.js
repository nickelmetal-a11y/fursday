// Writes public/terms.html, privacy.html, refund.html, contact.html and about.html from the
// same text the app shows (src/TermsAndConditions.js and src/PrivacyPolicy.js),
// so the public pages Razorpay reviews can never drift from the in-app ones.
// Run: node scripts/build-legal-pages.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const OPERATOR = 'Leela Mathur, sole proprietor of Fursday, Gurugram, Haryana';
const UPDATED = '7 December 2026';

const social = fs.readFileSync(path.join(root, 'src', 'socialLinks.js'), 'utf8');
const socialUrl = name => (social.match(new RegExp(name + " = '([^']*)'")) || [])[1] || '';
const SOCIAL_NAV = [['Instagram', socialUrl('INSTAGRAM_URL')], ['Facebook', socialUrl('FACEBOOK_URL')]]
  .filter(([, url]) => url)
  .map(([name, url]) => `  <a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`)
  .join('\n');

function sectionsOf(file) {
  const src = fs.readFileSync(path.join(root, 'src', file), 'utf8');
  const start = src.indexOf('const SECTIONS = [');
  const end = src.indexOf('\n];', start);
  return eval('(' + src.slice(start + 'const SECTIONS = '.length, end + 2) + ')');
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const paragraphs = text => text.split('\n\n').map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('\n');
const sectionHtml = s => '<h2>' + esc(s.title) + '</h2>\n' + paragraphs(s.content);

const page = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Fursday</title>
<style>
  body { margin: 0; background: #FBF8F3; color: #14254A; font: 16px/1.7 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  header a { color: #14254A; font-weight: 700; text-decoration: none; }
  h1 { font-size: 28px; margin: 24px 0 4px; }
  h2 { font-size: 18px; margin: 28px 0 4px; }
  .meta { color: #5b6477; font-size: 14px; margin-bottom: 8px; }
  nav { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e5dfd3; font-size: 14px; display: flex; flex-wrap: wrap; gap: 8px 20px; }
  nav a { color: #14254A; }
</style>
</head>
<body>
<main>
<header><a href="/">Fursday</a></header>
<h1>${title}</h1>
<div class="meta">Last updated: ${UPDATED}.</div>
${body}
<nav>
  <a href="/terms">Terms and Conditions</a>
  <a href="/privacy">Privacy Policy</a>
  <a href="/refund">Refund and Cancellation</a>
  <a href="/contact">Contact</a>
  <a href="/about">About</a>
  <a href="/delete-account">Delete account</a>
  <a href="/photo-credits">Photo credits</a>${SOCIAL_NAV ? "\n" + SOCIAL_NAV : ""}
</nav>
</main>
</body>
</html>
`;

const terms = sectionsOf('TermsAndConditions.js');
const privacy = sectionsOf('PrivacyPolicy.js');
const cancellation = terms.find(s => /cancellation/i.test(s.title));
const payments = terms.find(s => /payments/i.test(s.title));

const pages = {
  'about.html': page('About Fursday', `<p>Fursday is a pet care marketplace for Delhi NCR and Pune. Pet parents book independent local hosts for dog walks, daycare, drop-in visits and overnight stays. Fursday does not sell goods and does not transport animals. It is operated by ${OPERATOR}, India.</p>
<h2>How it works</h2>
<p>A pet parent finds a host, sends a booking request and agrees the details. The host accepts or declines. For a walk, the pet parent gives the host a 4-digit code to start the job, and the host sends a photo report when it is done.</p>
<h2>Who the hosts are</h2>
<p>Every host applies through the app. Our team reviews each application and approves a host only when the profile is complete, with a phone number, an ID document (PAN, driving licence or voter ID), a KYC check (a photo of the ID and a selfie, compared by hand by our team and then deleted) and payout details on file. Hosts can be paused or removed. Pet parents can rate and review every completed job.</p>
<h2>Safety and support</h2>
<p>The app has an SOS button, a support line and a dispute process. Our cancellation and refund rules are published on the <a href="/refund">Refund and Cancellation</a> page.</p>
<h2>How Fursday earns</h2>
<p>Fursday charges hosts a service commission on each booking (15%, lower for early hosts for a limited time).</p>
<h2>Contact</h2>
<p>Email <a href="mailto:support@fursday.in">support@fursday.in</a>. See the <a href="/contact">Contact</a> page for the Grievance Officer.</p>`),
  'new-year-boarding.html': page('New Year boarding in Gurgaon, 31 December to 2 January', `<p>Going away over New Year? Book a home host for your pet for the nights of 31 December and 1 January. Hosts are independent people in Gurgaon who look after pets in their own homes, and each host sets their own price and how many pets they take.</p>
<p><a href="https://app.fursday.in/?src=newyear-presale&amp;go=boarding&amp;from=2026-12-31&amp;to=2027-01-02" style="display:inline-block;background:#14254A;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:12px">See hosts free on 31 Dec to 2 Jan</a></p>
<h2>How it works</h2>
<p>1. Open the app and see the boarding hosts who are free on those dates. Read their profiles, reviews and prices. Every host is reviewed by our team before going live, and hosts carrying the blue Fursday Verified tick have also been visited by someone from Fursday.</p>
<p>2. Send a booking request for the dates. The host accepts or declines.</p>
<p>3. If online payment is shown at checkout, your payment is held as an advance and only taken when the host accepts. If the host declines or does not reply, nothing is charged: the hold is released, and your bank may take 5 to 7 working days to show that. If online payment is not shown, you pay the host directly (UPI or cash) when you meet.</p>
<p>4. When you hand your pet over, give the host the 4-digit code from your booking, and give it again at pick-up.</p>
<h2>Good to know</h2>
<p>Spots are limited because each host can take only a few pets a night. Cancellations follow our <a href="/refund">Refund and Cancellation</a> rules. If no host is free for your dates, you can still send a request to all hosts from the app.</p>`),
  'delete-account.html': page('Delete your Fursday account', `<p>This page explains how to delete your Fursday account and what happens to your data. The app is called Fursday, and it is operated by ${OPERATOR}, India.</p>
<h2>Delete it in the app</h2>
<p>Open the Fursday app, go to <strong>Account</strong>, choose <strong>Delete my account</strong> and confirm. Your request goes to our team, who confirm it and finish the deletion within 30 days.</p>
<h2>Cannot open the app?</h2>
<p>Email <a href="mailto:support@fursday.in">support@fursday.in</a> from the email address you use on Fursday, with the subject line "Delete my account". We will confirm it is you and start the deletion.</p>
<h2>What we delete</h2>
<p>Within 30 days we delete your profile, pet profiles, photos, saved addresses, chat messages and notification settings. Hosts' ID details (document type and last four characters), any KYC photos still held and bank or UPI details are deleted too.</p>
<h2>What we keep, and why</h2>
<p>Payment, refund and payout records are kept for the period the tax and accounting laws require. Records of reports about unsafe behaviour are kept so that a banned person cannot simply return. We keep these only for those purposes.</p>
<h2>Before you delete</h2>
<p>Open bookings must be finished or cancelled first. Deleting your account cannot be undone.</p>`),
  'photo-credits.html': page('Photo credits', `<p>The pet photos in the Fursday app and website are stock photographs. They are not Fursday hosts, customers or pets, and we never say they are. Thank you to the photographers.</p>
<h2>Home screen service photos</h2>
<p>Each photo was cropped to a square and reduced in size. The cropped copies are shared under the same licence as the originals.</p>
<ul>
<li><strong>Walk:</strong> <a href="https://commons.wikimedia.org/wiki/File:Maggie_doggie.jpg">"Maggie doggie"</a> by Shikhar king, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, via Wikimedia Commons.</li>
<li><strong>Boarding:</strong> <a href="https://commons.wikimedia.org/wiki/File:An_Indian_Spitz_breed_(female).jpg">"An Indian Spitz breed (female)"</a> by Utkarshsingh.1992, <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>, via Wikimedia Commons.</li>
<li><strong>Daycare:</strong> <a href="https://commons.wikimedia.org/wiki/File:Garden_of_Five_Senses_Puppies.jpg">"Garden of Five Senses Puppies"</a> by Pallav.journo, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, via Wikimedia Commons.</li>
<li><strong>Ask all hosts:</strong> <a href="https://commons.wikimedia.org/wiki/File:Indian_Spitz_Dog.jpg">"Indian Spitz Dog"</a> by UzumakiDiggy, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, via Wikimedia Commons.</li>
</ul>
<h2>Website photos</h2>
<p>The other pet photos on the website come from <a href="https://unsplash.com">Unsplash</a> and are used under the <a href="https://unsplash.com/license">Unsplash licence</a>.</p>
<h2>Home screen clips</h2>
<p>The short dog clips on the Home screen are free stock videos from <a href="https://mixkit.co">Mixkit</a>, used under the <a href="https://mixkit.co/license/#videoFree">Mixkit Stock Video Free License</a>. They are not Fursday hosts, customers or pets.</p>`),
  'terms.html': page('Terms and Conditions', terms.map(sectionHtml).join('\n')),
  'privacy.html': page('Privacy Policy', privacy.map(sectionHtml).join('\n')),
  'refund.html': page('Refund and Cancellation Policy', [cancellation, payments].map(sectionHtml).join('\n')),
  'contact.html': page('Contact Us', `<p>Fursday is a pet care marketplace connecting pet parents with independent hosts. It is operated by ${OPERATOR}, India.</p>
<h2>Support</h2>
<p>Email: <a href="mailto:support@fursday.in">support@fursday.in</a><br>For bookings, payments, refunds and account help.</p>
<h2>Grievance Officer</h2>
<p>Grievance Officer: Neha<br>Email: <a href="mailto:support@fursday.in">support@fursday.in</a><br>We acknowledge complaints within 24 hours and resolve them within 15 days.</p>
<h2>Website</h2>
<p><a href="https://app.fursday.in">https://app.fursday.in</a></p>`),
};

for (const [name, html] of Object.entries(pages)) fs.writeFileSync(path.join(root, 'public', name), html);
console.log('Wrote ' + Object.keys(pages).join(', '));
