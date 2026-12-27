import React, { useMemo, useState } from 'react';
import { useLanguage } from './i18n';
import { useSupportContact, openWhatsAppSupport, callSupport } from './supportContact';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';
import SocialLinks from './ui/SocialLinks';

// Each answer is kept in both languages side by side so the two never drift apart.
const FAQ = [
  { group: 'parent', q: { en: 'How do I book a host?', hi: 'होस्ट कैसे बुक करें?' },
    a: { en: 'Tap a service on Home or open Explore, pick a host, then choose your pet, date and time. The host confirms the request. Online payment is being switched on; until it is, your host tells you how to pay (usually UPI or cash) and you pay them directly.', hi: 'होम पर कोई सेवा चुनें या Explore खोलें, होस्ट चुनें, फिर अपना पालतू, तारीख और समय चुनें। होस्ट अनुरोध स्वीकार करता है। ऑनलाइन भुगतान शुरू किया जा रहा है; तब तक आपका होस्ट बताएगा कि भुगतान कैसे करना है (आमतौर पर UPI या नकद) और आप सीधे होस्ट को भुगतान करते हैं।' } },
  { group: 'parent', q: { en: 'How do I get my baby ready for a host?', hi: 'होस्ट के लिए अपने बेबी को कैसे तैयार करें?' },
    a: { en: 'Keep a collar with an ID tag on, leave fresh water out, and tell the host honestly if your baby can be nervous or aggressive (you confirm this when booking). Mention any medicines in the booking notes, and share the 4-digit start code only when the host is at your door.', hi: 'पहचान टैग वाला पट्टा पहनाकर रखें, ताज़ा पानी रखें, और अगर आपका बेबी घबराता या आक्रामक हो सकता है तो होस्ट को सच बताएँ (बुकिंग के समय आप इसकी पुष्टि करते हैं)। कोई दवा हो तो बुकिंग नोट्स में लिखें, और 4 अंकों का स्टार्ट कोड तभी बताएँ जब होस्ट आपके दरवाज़े पर हो।' } },
  { group: 'parent', q: { en: 'How are hosts verified?', hi: 'होस्ट का सत्यापन कैसे होता है?' },
    a: { en: 'Every host completes KYC before going live: an ID document (PAN, driving licence or voter ID) plus a photo of it and a selfie, which a Fursday team member compares by hand. The photos are deleted after the decision. Every profile has a "Checked by Fursday" card that lists what is done (KYC, phone, home photos for boarding hosts, a visit by our team) and says "Not yet" for anything that is not. A blue tick means a team member met the host or saw their home in person. Reviews come only from parents who completed a booking.', hi: 'हर होस्ट लाइव होने से पहले केवाईसी पूरा करता है: पहचान पत्र (पैन, ड्राइविंग लाइसेंस या वोटर आईडी), उसकी फ़ोटो और एक सेल्फ़ी, जिसे Fursday टीम का सदस्य हाथ से मिलाता है। फ़ैसले के बाद फ़ोटो मिटा दी जाती हैं। हर प्रोफ़ाइल पर "Fursday की जाँच" कार्ड होता है, जो बताता है कि क्या पूरा हुआ है (केवाईसी, फ़ोन, बोर्डिंग होस्ट के घर की फ़ोटो, हमारी टीम की मुलाक़ात) और जो बाकी है उसके आगे "अभी नहीं" लिखा होता है। नीले टिक का मतलब है कि टीम का कोई सदस्य होस्ट से मिला है या उनका घर देखा है। रिव्यू केवल उन्हीं माता-पिता के होते हैं जिन्होंने बुकिंग पूरी की।' } },
  { group: 'parent', q: { en: 'Is the price fair?', hi: 'क्या कीमत सही है?' },
    a: { en: 'Each host sets their own price and you see it before you book. The price on a card or profile is what you pay for that service; nothing is added at checkout. Weekends, holidays, more than one pet and long stays can change it, and the review screen shows the exact total before you pay. Use "Lowest price" in Explore to compare.', hi: 'हर होस्ट अपनी कीमत खुद तय करता है और बुकिंग से पहले आपको दिख जाती है। कार्ड या प्रोफ़ाइल पर दिखी कीमत ही उस सेवा के लिए आप देते हैं; चेकआउट पर कुछ नहीं जुड़ता। वीकेंड, छुट्टी, एक से ज़्यादा बेबी और लंबे ठहराव पर कीमत बदल सकती है, और भुगतान से पहले रिव्यू स्क्रीन पर पूरी रकम दिखती है। तुलना के लिए Explore में "सबसे कम कीमत" चुनें।' } },
  { group: 'parent', q: { en: 'What happens after I report someone?', hi: 'किसी की शिकायत करने के बाद क्या होता है?' },
    a: { en: 'Every report goes to the Fursday safety team. We read it and reply within 72 hours. Depending on what we find, we can warn, pause or remove a host. You can also block the person straight away, so they cannot message or book you.', hi: 'हर शिकायत Fursday की सुरक्षा टीम तक पहुँचती है। हम उसे पढ़ते हैं और 72 घंटे में जवाब देते हैं। जो मिलता है उसके हिसाब से हम होस्ट को चेतावनी दे सकते हैं, रोक सकते हैं या हटा सकते हैं। आप उस व्यक्ति को तुरंत ब्लॉक भी कर सकते हैं, फिर वे आपको मैसेज या बुक नहीं कर पाएँगे।' } },
  { group: 'parent', q: { en: 'What is the refund policy if I cancel?', hi: 'रद्द करने पर रिफ़ंड नीति क्या है?' },
    a: { en: '72 hours or more before the service: 100% refund. 24 to 72 hours before: 75%. Less than 24 hours: no refund. If the host cancels, you always get 100% back. Refunds on online payments reach you in 5 to 7 working days. If you paid your host directly, you and the host settle the refund between you using the same percentages, and we help if you ask.', hi: 'सेवा से 72 घंटे या उससे पहले: 100% रिफ़ंड। 24 से 72 घंटे पहले: 75%। 24 घंटे से कम: कोई रिफ़ंड नहीं। अगर होस्ट रद्द करता है, तो आपको हमेशा 100% वापस मिलता है। ऑनलाइन भुगतान का रिफ़ंड 5 से 7 कार्यदिवस में आता है। अगर आपने होस्ट को सीधे भुगतान किया है, तो रिफ़ंड आप और होस्ट इन्हीं प्रतिशतों से आपस में तय करते हैं, और कहने पर हम मदद करते हैं।' } },
  { group: 'parent', q: { en: 'I paid online. Where is my money?', hi: 'मैंने ऑनलाइन भुगतान किया। मेरा पैसा कहाँ है?' },
    a: { en: 'Fursday holds it safely. The host is paid only after the service is done and a 24-hour check has passed. If your UPI app finished the payment after the screen closed, open the booking and tap "I already paid: check again". You can open a receipt from the booking as soon as it is paid.', hi: 'Fursday इसे सुरक्षित रखता है। सेवा पूरी होने और 24 घंटे की जाँच के बाद ही होस्ट को भुगतान होता है। अगर आपके UPI ऐप ने स्क्रीन बंद होने के बाद भुगतान पूरा किया, तो बुकिंग खोलकर "मैंने भुगतान कर दिया: दोबारा जाँचें" पर टैप करें। भुगतान होते ही आप बुकिंग से रसीद खोल सकते हैं।' } },
  { group: 'parent', q: { en: 'How do I cancel a booking the host already accepted?', hi: 'होस्ट द्वारा स्वीकार की गई बुकिंग कैसे रद्द करें?' },
    a: { en: 'Open the booking and tap "Request cancellation" with a reason. Fursday confirms it, usually within a few hours, and the refund follows the policy above. Until then the booking stays on. You can follow the refund on the cancelled booking.', hi: 'बुकिंग खोलकर कारण के साथ "रद्द करने का अनुरोध" पर टैप करें। Fursday इसे आमतौर पर कुछ घंटों में पक्का करता है और रिफ़ंड ऊपर दी नीति के अनुसार मिलता है। तब तक बुकिंग चालू रहती है। रद्द हुई बुकिंग पर आप रिफ़ंड की स्थिति देख सकते हैं।' } },
  { group: 'parent', q: { en: 'Can I add a booking to my phone calendar?', hi: 'क्या मैं बुकिंग अपने फ़ोन कैलेंडर में जोड़ सकता/सकती हूँ?' },
    a: { en: 'Yes. On an accepted booking tap "Add to calendar" and pick Google Calendar, or download the .ics file for Apple or Outlook on the web. The entry never contains your start code.', hi: 'हाँ। स्वीकार की गई बुकिंग पर "कैलेंडर में जोड़ें" दबाएँ और Google कैलेंडर चुनें, या वेब पर Apple/Outlook के लिए .ics फ़ाइल डाउनलोड करें। एंट्री में आपका स्टार्ट कोड कभी नहीं होता।' } },
  { group: 'parent', q: { en: 'What is the 4-digit start code?', hi: '4 अंकों का स्टार्ट कोड क्या है?' },
    a: { en: 'When your walker arrives, share the code shown on your booking. The walk starts only after the walker enters it, so you always know the service has really begun.', hi: 'जब वॉकर पहुँचे, तो अपनी बुकिंग पर दिखा कोड बताएँ। वॉकर के कोड डालने के बाद ही सैर शुरू होती है, ताकि आपको पता रहे कि सेवा सच में शुरू हुई है।' } },
  { group: 'parent', q: { en: 'How do I change the time of a booking?', hi: 'बुकिंग का समय कैसे बदलें?' },
    a: { en: 'Open the booking and message your host in chat to agree a new time. If the new time does not work for them, cancel and book again; the refund rules above apply.', hi: 'बुकिंग खोलें और चैट में होस्ट से नए समय पर बात करें। अगर नया समय उनके लिए ठीक नहीं है, तो रद्द करके दोबारा बुक करें; ऊपर दिए रिफ़ंड नियम लागू होंगे।' } },
  { group: 'parent', q: { en: 'The host did not turn up. What now?', hi: 'होस्ट नहीं आया, अब क्या करें?' },
    a: { en: 'Use SOS or WhatsApp support right away. If the host does not show up, you get a full refund (if you paid your host directly, we help you get it back from them) and we follow up with the host.', hi: 'तुरंत SOS या WhatsApp सपोर्ट का उपयोग करें। होस्ट के न आने पर आपको पूरा रिफ़ंड मिलता है (अगर आपने होस्ट को सीधे भुगतान किया था, तो उनसे वापस दिलाने में हम मदद करते हैं) और हम होस्ट से बात करते हैं।' } },
  { group: 'parent', q: { en: 'How do I report a problem or raise a complaint?', hi: 'समस्या या शिकायत कैसे दर्ज करें?' },
    a: { en: 'Open the booking in Bookings within 24 hours and tap "Report a problem with this host", or "Dispute" on a completed booking. We reply within 72 hours.', hi: 'बुकिंग्स में 24 घंटे के अंदर बुकिंग खोलें और "इस होस्ट की शिकायत करें" पर, या पूरी हुई बुकिंग पर "विवाद दर्ज करें" पर टैप करें। हम 72 घंटे में जवाब देते हैं।' } },
  { group: 'parent', q: { en: 'How do promo codes work?', hi: 'प्रोमो कोड कैसे काम करते हैं?' },
    a: { en: 'Enter the code on the review step before booking. Each code can be used once per person. The discount comes from Fursday, never from your host\'s earnings.', hi: 'बुकिंग से पहले रिव्यू स्टेप पर कोड डालें। हर कोड एक व्यक्ति एक बार ही उपयोग कर सकता है। छूट Fursday देता है, आपके होस्ट की कमाई से कभी नहीं कटती।' } },
  { group: 'sitter', q: { en: 'How do I get approved as a host?', hi: 'होस्ट के रूप में मंज़ूरी कैसे मिलती है?' },
    a: { en: 'Finish all 8 signup steps, including your ID document and UPI, then add your ID photo and a selfie for KYC. The team reviews you, usually within 24 to 48 hours. If something needs fixing, you will see the reason on your profile; update it and we review again.', hi: 'पहचान पत्र और UPI सहित सभी 8 साइनअप स्टेप पूरे करें, फिर केवाईसी के लिए अपने पहचान पत्र की फ़ोटो और एक सेल्फ़ी जोड़ें। टीम आमतौर पर 24 से 48 घंटे में जाँच करती है। अगर कुछ ठीक करना है, तो कारण आपकी प्रोफ़ाइल पर दिखेगा; उसे अपडेट करें और हम दोबारा जाँच करेंगे।' } },
  { group: 'sitter', q: { en: 'How much does Fursday take?', hi: 'Fursday कितना कमीशन लेता है?' },
    a: { en: 'You set your price. Fursday earns a 15% service fee (its commission) on it. With online payment, parents pay the fee on top and you keep 100% of the price you set; otherwise the fee comes out of your price and you keep 85%, and the app shows which applies. For Founding Hosts the fee is lower for the first 3 months: 0% for the first 10 hosts and 5% for the next 10.', hi: 'कीमत आप तय करते हैं। Fursday उस पर 15% सेवा शुल्क लेता है। ऑनलाइन भुगतान में माता-पिता यह शुल्क ऊपर से देते हैं और आप अपनी तय कीमत का 100% पाते हैं; नहीं तो शुल्क आपकी कीमत में से कटता है और आपको 85% मिलता है। ऐप दिखाता है कि कौन सा लागू है। फ़ाउंडिंग होस्ट के लिए शुरू के 3 महीने शुल्क कम है: पहले 10 होस्ट 0% और अगले 10 होस्ट 5%।' } },
  { group: 'sitter', q: { en: 'When do I get paid?', hi: 'मुझे भुगतान कब मिलता है?' },
    a: { en: 'When a parent pays online, your share goes to the UPI ID on your profile after the booking is complete, normally within 48 hours; check Earnings for the status of each payout. While online payment is not yet on, you tell the parent how to pay (UPI or cash) and are paid directly, and Fursday will tell you beforehand how any fee is settled.', hi: 'जब माता-पिता ऑनलाइन भुगतान करते हैं, तो बुकिंग पूरी होने के बाद आपका हिस्सा आपकी प्रोफ़ाइल वाले UPI ID पर आमतौर पर 48 घंटे में आता है; हर भुगतान की स्थिति कमाई सेक्शन में देखें। जब तक ऑनलाइन भुगतान चालू नहीं है, आप माता-पिता को भुगतान का तरीका (UPI या नकद) बताते हैं और सीधे भुगतान पाते हैं, और कमीशन कैसे लिया जाएगा यह Fursday पहले बता देगा।' } },
  { group: 'sitter', q: { en: 'How do I start and finish a walk?', hi: 'सैर कैसे शुरू और खत्म करें?' },
    a: { en: 'At the door, ask the parent for their 4-digit code and enter it to start. When you finish, add photos and a walk report; parents who get reports book again far more often.', hi: 'दरवाज़े पर माता-पिता से 4 अंकों का कोड लें और शुरू करने के लिए डालें। खत्म होने पर फ़ोटो और वॉक रिपोर्ट जोड़ें; रिपोर्ट पाने वाले माता-पिता कहीं ज़्यादा दोबारा बुक करते हैं।' } },
  { group: 'sitter', q: { en: 'I have a problem with a parent or a booking.', hi: 'मुझे किसी माता-पिता या बुकिंग से समस्या है।' },
    a: { en: 'If you feel unsafe, press SOS. For anything else, contact support on WhatsApp with the booking reference; we reply within 24 hours.', hi: 'अगर आप असुरक्षित महसूस करें, तो SOS दबाएँ। बाकी किसी भी बात के लिए बुकिंग नंबर के साथ WhatsApp पर सपोर्ट से संपर्क करें; हम 24 घंटे में जवाब देते हैं।' } },
  { group: 'account', q: { en: 'How do I switch to Hindi?', hi: 'अंग्रेज़ी में कैसे बदलें?' },
    a: { en: 'Tap the EN / हि button at the top of any screen.', hi: 'किसी भी स्क्रीन के ऊपर EN / हि बटन पर टैप करें।' } },
  { group: 'account', q: { en: 'How do I delete my account?', hi: 'अपना खाता कैसे डिलीट करें?' },
    a: { en: 'Go to Settings and tap "Delete my account". We remove your personal data within 30 days, apart from payment records the law requires us to keep.', hi: 'Settings में जाकर "मेरा खाता डिलीट करें" पर टैप करें। हम 30 दिन में आपका निजी डेटा हटा देते हैं, सिवाय उन भुगतान रिकॉर्ड के जिन्हें कानूनन रखना ज़रूरी है।' } },
];

const GROUPS = [
  { id: 'parent', label: { en: 'Pet parents', hi: 'पालतू माता-पिता' } },
  { id: 'sitter', label: { en: 'Hosts', hi: 'होस्ट' } },
  { id: 'account', label: { en: 'Account', hi: 'खाता' } },
];

export default function HelpScreen({ onBack, onOpenGuides, city, isSitter }) {
  const { lang, t: tr } = useLanguage();
  const L = (o) => o[lang] || o.en;
  const { whatsapp, phone } = useSupportContact();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  const [group, setGroup] = useState(isSitter ? 'sitter' : 'parent');
  const hi = lang === 'hi';

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ.filter(f => (q ? (L(f.q) + ' ' + L(f.a)).toLowerCase().includes(q) : f.group === group));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, group, lang]);

  const contactBtn = { flex: 1, minWidth: 0, minHeight: 72, borderRadius: radius.lg, border: `1px solid ${color.line}`, background: color.surface, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: font.sm, fontWeight: 600, fontFamily: font.family, color: color.ink, cursor: 'pointer', boxSizing: 'border-box' };
  const contactIcon = (name, tone) => (
    <span style={{ width: 36, height: 36, borderRadius: radius.pill, background: tone ? color[tone + 'Soft'] : color.navySoft, color: tone ? color[tone] : color.navy, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={18} />
    </span>
  );

  return (
    <div style={{ ...ui.page, paddingBottom: 40 }}>
      <div style={ui.header}>
        <button onClick={onBack} aria-label={hi ? 'वापस' : 'Back'} style={ui.backButton}>
          <Icon name="arrowLeft" size={20} />
        </button>
        <h1 style={ui.headerTitle}>{hi ? 'मदद और सवाल' : 'Help & FAQ'}</h1>
      </div>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, background: color.surface, border: `1px solid ${color.line}`, borderRadius: radius.md, padding: '0 14px', minHeight: 48 }}>
          <Icon name="search" size={18} color={color.muted} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={hi ? 'अपना सवाल खोजें' : 'Search your question'} aria-label={hi ? 'खोजें' : 'Search'}
            style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontSize: 15, padding: '12px 0', background: 'transparent', fontFamily: font.family, color: color.ink }} />
        </label>

        <div>
          <h2 style={ui.sectionTitle}>{hi ? 'हमसे बात करें' : 'Talk to us'}</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={{ ...contactBtn, opacity: whatsapp ? 1 : 0.5 }} disabled={!whatsapp} onClick={() => openWhatsAppSupport(whatsapp, hi ? 'नमस्ते, मुझे Fursday में मदद चाहिए' : 'Hi, I need help with Fursday')}>
              {contactIcon('message', 'success')}WhatsApp
            </button>
            <button style={{ ...contactBtn, opacity: phone ? 1 : 0.5 }} disabled={!phone} onClick={() => callSupport(phone)}>
              {contactIcon('phone')}{hi ? 'कॉल करें' : 'Call'}
            </button>
            <a href="mailto:support@fursday.in" style={{ ...contactBtn, textDecoration: 'none' }}>
              {contactIcon('mail', 'info')}{hi ? 'ईमेल' : 'Email'}
            </a>
          </div>
          <div style={{ fontSize: font.sm, color: color.muted, marginTop: 8, lineHeight: 1.5 }}>{hi ? 'हम आमतौर पर 24 घंटे में जवाब देते हैं। आपात स्थिति में Settings में SOS दबाएँ।' : 'We usually reply within 24 hours. In an emergency, use SOS in Settings.'}</div>
        </div>

        {onOpenGuides && !query && (
          <button type="button" onClick={onOpenGuides} style={{ ...ui.card, display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: font.family, minHeight: 56 }}>
            <span style={{ ...ui.iconTile, flexShrink: 0 }}><Icon name="bulb" size={20} /></span>
            <span style={{ flex: 1, fontSize: font.md, fontWeight: 600, color: color.ink }}>{tr('guides_helpLink')}</span>
            <Icon name="chevronRight" size={18} color={color.muted} />
          </button>
        )}

        <div>
          {!query && (
            <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 12, overflowX: 'auto' }}>
              {GROUPS.map(g => (
                <button key={g.id} role="tab" aria-selected={group === g.id} onClick={() => { setGroup(g.id); setOpen(null); }}
                  style={{ ...ui.chip(group === g.id), minHeight: 40, flexShrink: 0 }}>
                  {L(g.label)}
                </button>
              ))}
            </div>
          )}

          {results.length === 0 && (
            <div style={{ ...ui.card, textAlign: 'center', padding: 24, fontSize: 13, color: color.muted }}>
              <div style={{ ...ui.iconTile, margin: '0 auto 10px' }}><Icon name="search" /></div>
              {hi ? 'कोई जवाब नहीं मिला। ऊपर WhatsApp पर पूछें।' : 'No answer found. Ask us on WhatsApp above.'}
            </div>
          )}
          {results.length > 0 && (
            <div style={{ background: color.surface, borderRadius: radius.lg, overflow: 'hidden', border: `1px solid ${color.line}` }}>
              {results.map((f, i) => {
                const key = f.q.en;
                const isOpen = open === key;
                return (
                  <div key={key} style={{ borderTop: i ? `1px solid ${color.line}` : 'none' }}>
                    <button onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}
                      style={{ width: '100%', minHeight: 56, padding: '12px 16px', background: 'none', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', fontSize: font.md, fontWeight: 600, fontFamily: font.family, color: color.ink }}>
                      <span>{L(f.q)}</span>
                      <Icon name="chevronDown" size={18} color={isOpen ? color.navy : color.faint} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                    </button>
                    {isOpen && <div style={{ padding: '0 16px 16px', fontSize: font.md, color: color.text, lineHeight: 1.65 }}>{L(f.a)}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <SocialLinks />
      </div>
    </div>
  );
}
