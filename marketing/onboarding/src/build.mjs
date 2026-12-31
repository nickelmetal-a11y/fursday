// Builds the Host and Walker onboarding pamphlets (A4, English side + Hindi side).
// Needs: npm i puppeteer-core qrcode   and Chrome at the path below.
// Usage: node build.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import puppeteer from 'puppeteer-core';

const OUT = path.resolve(process.argv[2] || './out');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL_SHOW = 'app.fursday.in';
const MAIL = 'support@fursday.in';

const qrSvg = await QRCode.toString('https://' + URL_SHOW, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#14231B', light: '#FFFFFF' } });

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v9h14v-9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  heart: '<path d="M12 20s-7-4.6-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.4-7 10-7 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  shield: '<path d="M12 2l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5l8-3z"/><path d="M9 12l2 2 4-4"/>',
  star: '<path d="M12 2l2.6 5.9 6.4.6-4.8 4.3 1.4 6.3L12 16l-5.6 3.1 1.4-6.3L3 8.5l6.4-.6z"/>',
  alert: '<path d="M12 3l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  paw: '<ellipse cx="12" cy="15.5" rx="4.6" ry="4"/><ellipse cx="5.8" cy="10" rx="2" ry="2.7" transform="rotate(-18 5.8 10)"/><ellipse cx="10" cy="6.2" rx="2" ry="2.8" transform="rotate(-6 10 6.2)"/><ellipse cx="14.4" cy="6.2" rx="2" ry="2.8" transform="rotate(8 14.4 6.2)"/><ellipse cx="18.4" cy="10" rx="2" ry="2.7" transform="rotate(20 18.4 10)"/>',
};
const icon = (n, c = '#fff', sw = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;
const pawLogo = '<svg width="28" height="28" viewBox="0 0 100 100"><g fill="#fff"><ellipse cx="50" cy="64" rx="21" ry="25"/><ellipse cx="27" cy="34" rx="9.5" ry="12.5" transform="rotate(-18 27 34)"/><ellipse cx="45" cy="24" rx="9.5" ry="13" transform="rotate(-6 45 24)"/><ellipse cx="64" cy="25" rx="9" ry="12.5" transform="rotate(8 64 25)"/><ellipse cx="78" cy="37" rx="8.5" ry="11.5" transform="rotate(24 78 37)"/></g></svg>';
const bigPaw = '<svg viewBox="0 0 100 100"><g fill="#fff"><ellipse cx="50" cy="64" rx="21" ry="25"/><ellipse cx="27" cy="34" rx="9.5" ry="12.5" transform="rotate(-18 27 34)"/><ellipse cx="45" cy="24" rx="9.5" ry="13" transform="rotate(-6 45 24)"/><ellipse cx="64" cy="25" rx="9" ry="12.5" transform="rotate(8 64 25)"/><ellipse cx="78" cy="37" rx="8.5" ry="11.5" transform="rotate(24 78 37)"/></g></svg>';
const acc = (s) => s.replace(/\*([^*]+)\*/g, '<span class="acc">$1</span>');

const THEMES = {
  host: { ink: '#14231B', h1: '#123D2C', h2: '#1F5A43', h3: '#2F7D5A', accent: '#F5A623', accText: '#FFD27A', bg: '#F4F7F2', border: '#DAE5DA', label: '#1F5A43', cta: '#123D2C', fbg: '#FFF4DC', fborder: '#F3D9A0', flabel: '#B4590E', sun: false },
  walker: { ink: '#14254A', h1: '#14254A', h2: '#1D3B86', h3: '#2F5BC0', accent: '#FF8A3D', accText: '#FFC27A', bg: '#F3F6FD', border: '#DAE2F4', label: '#1D3B86', cta: '#14254A', fbg: '#FFEFE0', fborder: '#F6CFA6', flabel: '#B4590E', sun: true },
};
const TILES = ['#1F5A43', '#E8892B', '#0E7C86', '#C23B6B'];

const CONTENT = {
  host: {
    en: {
      eyebrow: 'BECOME A HOST · GURGAON',
      h1: 'Open your home to *pets* who need a friend.',
      sub: 'Join Fursday as a Host. Look after pets at your place or theirs. You choose the pets, the days and your own prices.',
      fitLabel: 'Great for', fit: ['Work-from-home', 'Homemakers', 'Retired, home all day', 'Pet-friendly homes'],
      offerLabel: 'WHAT YOU CAN OFFER',
      offers: [['home', 'Home boarding', 'Pets stay with you overnight'], ['sun', 'Daycare', 'A fun day at your place'], ['key', 'House-sitting', 'Stay at the pet parent’s home'], ['clock', 'Drop-in visits', 'A short visit to play and check in']],
      stepsLabel: 'HOW TO JOIN',
      steps: [['Sign in', `Open ${URL_SHOW} and sign in with an email code.`], ['Choose Host', 'Tap “Offer pet care and earn” and pick Home boarding.'], ['Fill your profile', 'Add photo, ID details, prices, area and days. Save and finish later.'], ['Get approved', 'Our team reviews you. Once approved, requests reach you in the app.']],
      whyLabel: 'WHY FURSDAY',
      why: [['calendar', 'You’re in charge', 'Set your prices, days and how many pets you take. Pause any time.'], ['heart', 'Know before you say yes', 'Pet details, vaccination and behaviour notes come up front.'], ['lock', 'Safe handovers', 'The parent’s 4-digit code starts and ends each booking. Daily updates for stays.'], ['shield', 'Your ID stays private', 'We keep only the ID type and last 4 characters, never the full number.'], ['star', 'Get recognised', 'Earn badges as you grow. Hosts we visit in person can earn a blue Fursday Verified tick.'], ['alert', 'Help close by', 'An emergency button in the app and a support team behind you.']],
      fLabel: 'FOUNDING HOST', fTitle: 'First 20 hosts get launch benefits', fDesc: 'Early members get special benefits at launch. Spots are limited, so apply early.', fPill: 'Limited spots',
      askLabel: 'WHAT WE ASK OF YOU',
      asks: ['Keep your profile and photos honest.', 'Reply to requests quickly.', 'Keep pets safe and share updates.', 'Report any bite or injury in the app straight away.'],
      ctaTitle: 'Ready to start?', ctaLine: `Scan, or visit <b>${URL_SHOW}</b>`, ctaSmall: ['Free to join · App in Hindi and English', 'Launch phase: parents pay you directly (UPI or cash).', `Questions? ${MAIL}`],
      foot: 'Fursday', footR: 'Pet care in Gurgaon',
    },
    hi: {
      eyebrow: 'होस्ट बनें · गुरुग्राम',
      h1: 'जिन *पेट्स* को एक दोस्त चाहिए, उनके लिए अपना घर खोलिए।',
      sub: 'Fursday के होस्ट बनिए। पेट्स की देखभाल अपने घर पर करें या उनके घर जाकर। कौन से पेट्स, कौन से दिन और कितनी कीमत, सब आप तय करें।',
      fitLabel: 'इनके लिए बढ़िया', fit: ['घर से काम करने वाले', 'गृहिणियां', 'रिटायर्ड, दिन भर घर पर', 'पेट-फ्रेंडली घर'],
      offerLabel: 'आप क्या दे सकते हैं',
      offers: [['home', 'होम बोर्डिंग', 'पेट रात भर आपके साथ रहता है'], ['sun', 'डेकेयर', 'आपके घर पर मज़ेदार दिन'], ['key', 'हाउस-सिटिंग', 'पेट पैरेंट के घर पर रुकना'], ['clock', 'ड्रॉप-इन विज़िट', 'छोटी विज़िट: खेलना और हालचाल लेना']],
      stepsLabel: 'कैसे जुड़ें',
      steps: [['साइन इन करें', `${URL_SHOW} खोलें और ईमेल कोड से साइन इन करें।`], ['होस्ट चुनें', '“पेट केयर देकर कमाई करनी है” दबाएं और होम बोर्डिंग चुनें।'], ['प्रोफ़ाइल भरें', 'फोटो, ID की जानकारी, कीमत, इलाका और दिन जोड़ें। बाद में भी पूरा कर सकते हैं।'], ['अप्रूवल पाएं', 'हमारी टीम आपको जांचेगी। अप्रूव होते ही रिक्वेस्ट ऐप में आने लगेंगी।']],
      whyLabel: 'Fursday क्यों',
      why: [['calendar', 'आप मालिक हैं', 'अपनी कीमत, दिन और पेट्स की संख्या खुद तय करें। जब चाहें रोक दें।'], ['heart', 'हां कहने से पहले जानें', 'पेट की जानकारी, टीकाकरण और व्यवहार के नोट्स पहले ही मिलते हैं।'], ['lock', 'सुरक्षित हैंडओवर', 'पेट पैरेंट का 4 अंकों का कोड हर बुकिंग शुरू और खत्म करता है। स्टे में रोज़ अपडेट।'], ['shield', 'आपकी ID सुरक्षित', 'हम सिर्फ़ ID का प्रकार और आख़िरी 4 अक्षर रखते हैं, पूरा नंबर कभी नहीं।'], ['star', 'पहचान पाएं', 'आगे बढ़ते हुए बैज कमाएं। जिन होस्ट से हमारी टीम मिलती है, उन्हें नीला Fursday Verified टिक मिल सकता है।'], ['alert', 'मदद पास में', 'ऐप में इमरजेंसी बटन और आपके पीछे सपोर्ट टीम।']],
      fLabel: 'फाउंडिंग होस्ट', fTitle: 'पहले 20 होस्ट को लॉन्च के खास फायदे', fDesc: 'शुरुआती सदस्यों को लॉन्च पर खास फायदे मिलेंगे। जगहें सीमित हैं, जल्दी अप्लाई करें।', fPill: 'सीमित जगहें',
      askLabel: 'हम आपसे क्या चाहते हैं',
      asks: ['प्रोफ़ाइल और फोटो सच्चे रखें।', 'रिक्वेस्ट का जल्दी जवाब दें।', 'पेट्स को सुरक्षित रखें और अपडेट भेजें।', 'कोई काटना या चोट लगे तो तुरंत ऐप में बताएं।'],
      ctaTitle: 'शुरू करने के लिए तैयार?', ctaLine: `स्कैन करें, या खोलें <b>${URL_SHOW}</b>`, ctaSmall: ['जुड़ना मुफ़्त · ऐप हिंदी और अंग्रेज़ी में', 'लॉन्च के दौरान पेट पैरेंट सीधे आपको भुगतान करेंगे (UPI या कैश)।', `सवाल? ${MAIL}`],
      foot: 'Fursday', footR: 'गुरुग्राम में पेट केयर',
    },
  },
  walker: {
    en: {
      eyebrow: 'BECOME A WALKER · GURGAON',
      h1: 'Love a good walk? Take a *pet* along.',
      sub: 'Join Fursday as a Walker. Walk pets in your own neighbourhood, at times that suit you. You choose your area, your slots and your prices.',
      fitLabel: 'Great for', fit: ['Students', 'Homemakers', 'Retired and active', 'Fitness lovers', 'Early risers'],
      offerLabel: 'WHAT YOU CAN OFFER',
      offers: [['paw', '30-minute walks', 'A quick walk near home'], ['paw', '60-minute walks', 'A long walk and play time'], ['clock', 'Your slots', 'Morning, afternoon or evening'], ['pin', 'Near home', 'Pick your area, up to 15 km']],
      stepsLabel: 'HOW TO JOIN',
      steps: [['Sign in', `Open ${URL_SHOW} and sign in with an email code.`], ['Choose Walker', 'Tap “Offer pet care and earn” and pick Walks.'], ['Fill your profile', 'Add photo, ID details, prices, area and slots. We keep only the ID type and last 4 characters.'], ['Get approved', 'Our team reviews you. Once approved, walk requests reach you in the app.']],
      whyLabel: 'WHY FURSDAY',
      why: [['calendar', 'Your time, your slots', 'Choose days and times. Block dates or pause any time.'], ['pin', 'Walks near home', 'Requests come from pet parents close to your area.'], ['lock', 'Start with a code', 'The parent’s 4-digit code starts and ends each walk.'], ['camera', 'Photo walk report', 'Share photos after every walk so parents see the fun.'], ['star', 'Grow as you go', 'Earn badges and a care level with every walk.'], ['alert', 'Help close by', 'An emergency button in the app and a support team behind you.']],
      fLabel: 'FOUNDING HOST', fTitle: 'First 20 to join get launch benefits', fDesc: 'The first 20 hosts and walkers get special benefits at launch. Spots are limited, so apply early.', fPill: 'Limited spots',
      askLabel: 'WHAT WE ASK OF YOU',
      asks: ['Arrive on time and start only with the parent’s code.', 'Carry bags and wipes. Always pick up after the pet.', 'No food or medicine unless agreed beforehand.', 'Report any bite or injury in the app straight away.'],
      ctaTitle: 'Ready to start?', ctaLine: `Scan, or visit <b>${URL_SHOW}</b>`, ctaSmall: ['Free to join · App in Hindi and English', 'Launch phase: parents pay you directly (UPI or cash).', `Questions? ${MAIL}`],
      foot: 'Fursday', footR: 'Pet care in Gurgaon',
    },
    hi: {
      eyebrow: 'वॉकर बनें · गुरुग्राम',
      h1: 'टहलना पसंद है? साथ में एक *पेट* को भी ले चलिए।',
      sub: 'Fursday के वॉकर बनिए। अपने ही इलाके में, अपने सुविधाजनक समय पर पेट्स को वॉक कराइए। इलाका, समय और कीमत आप तय करें।',
      fitLabel: 'इनके लिए बढ़िया', fit: ['स्टूडेंट्स', 'गृहिणियां', 'रिटायर्ड और एक्टिव', 'फिटनेस पसंद लोग', 'सुबह जल्दी उठने वाले'],
      offerLabel: 'आप क्या दे सकते हैं',
      offers: [['paw', '30 मिनट की वॉक', 'घर के पास एक छोटी वॉक'], ['paw', '60 मिनट की वॉक', 'लंबी वॉक और खेल-कूद'], ['clock', 'आपके स्लॉट', 'सुबह, दोपहर या शाम'], ['pin', 'घर के पास', 'अपना इलाका चुनें, 15 किमी तक']],
      stepsLabel: 'कैसे जुड़ें',
      steps: [['साइन इन करें', `${URL_SHOW} खोलें और ईमेल कोड से साइन इन करें।`], ['वॉकर चुनें', '“पेट केयर देकर कमाई करनी है” दबाएं और वॉक चुनें।'], ['प्रोफ़ाइल भरें', 'फोटो, ID की जानकारी, कीमत, इलाका और स्लॉट जोड़ें। हम ID का सिर्फ़ प्रकार और आख़िरी 4 अक्षर रखते हैं।'], ['अप्रूवल पाएं', 'हमारी टीम आपको जांचेगी। अप्रूव होते ही वॉक रिक्वेस्ट ऐप में आने लगेंगी।']],
      whyLabel: 'Fursday क्यों',
      why: [['calendar', 'आपका समय, आपके स्लॉट', 'दिन और समय खुद चुनें। तारीखें ब्लॉक करें या जब चाहें रोक दें।'], ['pin', 'घर के पास वॉक', 'रिक्वेस्ट आपके इलाके के पास के पेट पैरेंट्स से आती हैं।'], ['lock', 'कोड से शुरुआत', 'पेट पैरेंट का 4 अंकों का कोड हर वॉक शुरू और खत्म करता है।'], ['camera', 'फोटो वॉक रिपोर्ट', 'हर वॉक के बाद फोटो भेजें, ताकि पेट पैरेंट्स मस्ती देख सकें।'], ['star', 'आगे बढ़ते जाएं', 'हर वॉक के साथ बैज और केयर लेवल कमाएं।'], ['alert', 'मदद पास में', 'ऐप में इमरजेंसी बटन और आपके पीछे सपोर्ट टीम।']],
      fLabel: 'फाउंडिंग होस्ट', fTitle: 'पहले 20 को लॉन्च के खास फायदे', fDesc: 'पहले 20 होस्ट और वॉकर को लॉन्च पर खास फायदे मिलेंगे। जगहें सीमित हैं, जल्दी अप्लाई करें।', fPill: 'सीमित जगहें',
      askLabel: 'हम आपसे क्या चाहते हैं',
      asks: ['समय पर पहुंचें और सिर्फ़ पेट पैरेंट के कोड से वॉक शुरू करें।', 'बैग और वाइप्स साथ रखें। हमेशा गंदगी साफ करें।', 'पहले से तय हुए बिना खाना या दवा न दें।', 'कोई काटना या चोट लगे तो तुरंत ऐप में बताएं।'],
      ctaTitle: 'शुरू करने के लिए तैयार?', ctaLine: `स्कैन करें, या खोलें <b>${URL_SHOW}</b>`, ctaSmall: ['जुड़ना मुफ़्त · ऐप हिंदी और अंग्रेज़ी में', 'लॉन्च के दौरान पेट पैरेंट सीधे आपको भुगतान करेंगे (UPI या कैश)।', `सवाल? ${MAIL}`],
      foot: 'Fursday', footR: 'गुरुग्राम में पेट केयर',
    },
  },
};

const CSS = (t) => `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Poppins','Noto Sans Devanagari','Nirmala UI','Segoe UI',sans-serif; color: ${t.ink}; -webkit-font-smoothing: antialiased; }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; display: flex; flex-direction: column; background: ${t.bg}; break-after: page; page-break-after: always; }
.page:last-child { break-after: auto; page-break-after: auto; }
.hero { flex-shrink: 0; position: relative; background: linear-gradient(127deg, ${t.h1} 0%, ${t.h2} 58%, ${t.h3} 100%); padding: 28px 44px 20px; color: #fff; overflow: hidden; }
.hero .deco { position: absolute; border-radius: 50%; background: #fff; opacity: .1; }
.hero .d1 { width: 280px; height: 280px; top: -130px; right: -90px; }
.hero .d2 { width: 130px; height: 130px; bottom: -60px; left: 150px; opacity: .07; }
.hero .sun { position: absolute; width: 150px; height: 150px; border-radius: 50%; right: -24px; top: 78px; background: radial-gradient(circle at 40% 40%, ${t.accText} 0%, ${t.accent} 65%, rgba(255,138,61,0) 72%); opacity: .9; }
.hero .bigpaw { position: absolute; width: 170px; height: 170px; right: 28px; bottom: -34px; opacity: .1; transform: rotate(16deg); }
.brandrow { display: flex; align-items: center; justify-content: space-between; position: relative; z-index: 2; }
.brand { display: flex; align-items: center; gap: 9px; font-size: 20px; font-weight: 800; letter-spacing: -.2px; }
.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: .7px; background: #fff; color: ${t.h2}; padding: 6px 13px; border-radius: 999px; }
h1 { position: relative; z-index: 2; margin-top: 16px; font-size: 34px; line-height: 1.16; font-weight: 800; letter-spacing: -.5px; max-width: 540px; }
.hi h1 { font-size: 31px; line-height: 1.3; letter-spacing: 0; }
h1 .acc { color: ${t.accText}; }
.sub { position: relative; z-index: 2; margin-top: 9px; font-size: 14px; line-height: 1.5; max-width: 540px; color: rgba(255,255,255,.93); font-weight: 500; }
.hi .sub { line-height: 1.55; font-size: 13.5px; }
.fit { position: relative; z-index: 2; margin-top: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.fit .fl { font-size: 11px; font-weight: 700; color: rgba(255,255,255,.8); margin-right: 3px; }
.fit .pill { font-size: 12px; font-weight: 600; padding: 4px 11px; border-radius: 999px; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.32); }
.body { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; padding: 14px 44px 0; min-height: 0; }
.lab { font-size: 11px; font-weight: 800; letter-spacing: .8px; color: ${t.label}; margin-bottom: 7px; text-transform: uppercase; }
.hi .lab { letter-spacing: 0; font-size: 12.5px; text-transform: none; }
.offers { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.offer { background: #fff; border: 1px solid ${t.border}; border-radius: 14px; padding: 10px 11px 10px; }
.tile { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.tile svg { width: 17px; height: 17px; }
.offer .hd { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; }
.offer .tile { width: 26px; height: 26px; border-radius: 8px; }
.offer .tile svg { width: 14px; height: 14px; }
.offer b { display: block; font-size: 13px; font-weight: 700; line-height: 1.25; }
.offer span { display: block; font-size: 11.2px; line-height: 1.38; color: #566057; }
.hi .offer span { line-height: 1.5; }
.steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.step .hd { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.step .n { width: 24px; height: 24px; border-radius: 50%; background: ${t.accent}; color: ${t.ink}; font-weight: 800; font-size: 12.5px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.step b { display: block; font-size: 13px; font-weight: 700; line-height: 1.25; }
.step span { display: block; font-size: 11.2px; line-height: 1.42; color: #566057; }
.hi .step span { line-height: 1.5; }
.why { display: grid; grid-template-columns: 1fr 1fr; gap: 9px 10px; }
.card { background: #fff; border: 1px solid ${t.border}; border-radius: 14px; padding: 8px 11px; display: flex; gap: 10px; align-items: flex-start; }
.card b { display: block; font-size: 13px; font-weight: 700; line-height: 1.25; }
.card span { display: block; margin-top: 2px; font-size: 11.2px; line-height: 1.4; color: #566057; }
.hi .card span { line-height: 1.5; }
.found { background: ${t.fbg}; border: 1px solid ${t.fborder}; border-radius: 14px; padding: 9px 15px; display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.found .fl { font-size: 10.5px; font-weight: 800; letter-spacing: .7px; color: ${t.flabel}; }
.hi .found .fl { letter-spacing: 0; font-size: 12px; }
.found h3 { font-size: 16px; font-weight: 800; margin-top: 1px; }
.found p { font-size: 11.5px; color: #5d5547; margin-top: 2px; line-height: 1.4; font-weight: 500; }
.hi .found p { line-height: 1.5; }
.found .pill2 { flex-shrink: 0; background: ${t.ink}; color: #fff; font-size: 11px; font-weight: 800; padding: 6px 13px; border-radius: 999px; white-space: nowrap; }
.asks { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; }
.ask { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; font-weight: 600; line-height: 1.35; }
.hi .ask { line-height: 1.5; }
.ask i { width: 18px; height: 18px; border-radius: 50%; background: ${t.label}; flex-shrink: 0; display: flex; align-items: center; justify-content: center; margin-top: 1px; }
.ask i svg { width: 11px; height: 11px; }
.cta { margin: 10px 44px 0; background: ${t.cta}; color: #fff; border-radius: 20px; padding: 11px 18px; display: flex; align-items: center; gap: 16px; }
.qr { width: 86px; height: 86px; background: #fff; border-radius: 12px; padding: 7px; flex-shrink: 0; }
.qr svg { width: 100%; height: 100%; display: block; }
.cta h3 { font-size: 19px; font-weight: 800; line-height: 1.25; }
.cta .line { margin-top: 3px; font-size: 14.5px; font-weight: 600; color: ${t.accText}; }
.cta .line b { color: #fff; font-weight: 800; }
.cta .small { margin-top: 5px; font-size: 11px; line-height: 1.5; color: rgba(255,255,255,.78); }
.hi .cta .small { line-height: 1.6; }
.foot { margin: 7px 44px 10px; display: flex; justify-content: space-between; font-size: 11px; color: #7b8479; font-weight: 600; }
`;

function pageHtml(kind, lang) {
  const t = THEMES[kind];
  const c = CONTENT[kind][lang];
  const offers = c.offers.map(([i, h, d], k) => `<div class="offer"><div class="hd"><div class="tile" style="background:${TILES[k % 4]}">${icon(i)}</div><b>${h}</b></div><span>${d}</span></div>`).join('');
  const steps = c.steps.map(([h, d], k) => `<div class="step"><div class="hd"><div class="n">${k + 1}</div><b>${h}</b></div><span>${d}</span></div>`).join('');
  const why = c.why.map(([i, h, d], k) => `<div class="card"><div class="tile" style="background:${TILES[(k + 1) % 4]}">${icon(i)}</div><div><b>${h}</b><span>${d}</span></div></div>`).join('');
  const asks = c.asks.map((a) => `<div class="ask"><i>${icon('check', '#fff', 3)}</i><div>${a}</div></div>`).join('');
  const fit = c.fit.map((f) => `<span class="pill">${f}</span>`).join('');
  return `<section class="page ${lang}">
  <div class="hero">
    <div class="deco d1"></div><div class="deco d2"></div>
    ${t.sun ? '<div class="sun"></div>' : ''}
    <div class="bigpaw">${bigPaw}</div>
    <div class="brandrow"><div class="brand">${pawLogo}<span>Fursday</span></div><span class="eyebrow">${c.eyebrow}</span></div>
    <h1>${acc(c.h1)}</h1>
    <p class="sub">${c.sub}</p>
    <div class="fit"><span class="fl">${c.fitLabel}:</span>${fit}</div>
  </div>
  <div class="body">
    <div><div class="lab">${c.offerLabel}</div><div class="offers">${offers}</div></div>
    <div><div class="lab">${c.stepsLabel}</div><div class="steps">${steps}</div></div>
    <div><div class="lab">${c.whyLabel}</div><div class="why">${why}</div></div>
    <div class="found"><div><div class="fl">${c.fLabel}</div><h3>${c.fTitle}</h3><p>${c.fDesc}</p></div><span class="pill2">${c.fPill}</span></div>
    <div><div class="lab">${c.askLabel}</div><div class="asks">${asks}</div></div>
  </div>
  <div class="cta">
    <div class="qr">${qrSvg}</div>
    <div><h3>${c.ctaTitle}</h3><div class="line">${c.ctaLine}</div><div class="small">${c.ctaSmall.join('<br>')}</div></div>
  </div>
  <div class="foot"><span>${c.foot}</span><span>${c.footR}</span></div>
</section>`;
}

function docHtml(kind) {
  const t = THEMES[kind];
  const title = kind === 'host' ? 'Fursday Host Pamphlet' : 'Fursday Walker Pamphlet';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&family=Noto+Sans+Devanagari:wght@500;600;700;800&display=swap">
<style>${CSS(t)}</style></head><body>${pageHtml(kind, 'en')}${pageHtml(kind, 'hi')}</body></html>`;
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--force-color-profile=srgb'] });
for (const kind of ['host', 'walker']) {
  const name = `Fursday-${kind === 'host' ? 'Host' : 'Walker'}-Pamphlet`;
  const htmlPath = path.join(OUT, name + '.html');
  fs.writeFileSync(htmlPath, docHtml(kind), 'utf8');
  const page = await browser.newPage();
  await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
  await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 20000))]));
  console.log(name, 'fonts', await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length), 'loaded');
  const fit = await page.evaluate(() => [...document.querySelectorAll('.page')].map((p) => {
    const body = p.querySelector('.body');
    const kids = [...body.children];
    const need = kids.reduce((s, k) => s + k.getBoundingClientRect().height, 0) + (kids.length - 1) * 12;
    return { lang: p.className, bodyH: Math.round(body.clientHeight), contentH: Math.round(need), pageScroll: p.scrollHeight - p.clientHeight };
  }));
  console.log(name, JSON.stringify(fit));
  await page.pdf({ path: path.join(OUT, name + '.pdf'), width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true });
  const pages = await page.$$('.page');
  const langs = ['en', 'hi'];
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(OUT, `${name}-${langs[i]}.png`) });
  await page.close();
}
await browser.close();
