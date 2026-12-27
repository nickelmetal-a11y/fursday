import React, { useState } from 'react';
import { useLanguage } from './i18n';
import { color, font, radius, ui } from './theme';
import Icon from './ui/Icon';

const SECTIONS = [
  {
    title: "1. Platform overview",
    content: "Fursday is a technology platform that connects pet owners (Pet Parents) with independent pet care providers (Hosts). “Host” means a person offering pet care through Fursday, including walks. Fursday is not a pet care provider itself; every service is provided by an independent Host. By creating an account or using Fursday you agree to these Terms. These Terms are governed by the laws of India.",
  },
  {
    title: "2. Payments and payouts",
    content: "Online payment through Fursday is being switched on step by step. Until it is on for a booking, the Host tells the Pet Parent how to pay (for example UPI or cash) and the Pet Parent pays the Host directly. Fursday does not hold or refund a payment made directly to a Host. Pay Hosts only at the meeting or after the service, never in advance. A Host who asks for payment before the service may be suspended or removed. Cancellations, refunds and disputes for those bookings are settled between the Pet Parent and the Host, using the percentages in section 3, and Fursday helps mediate (section 8).\n\nWhen a booking is paid online, Pet Parents pay when they book, through Fursday's payment gateway, on the Host's behalf.\n\nUntil the Host accepts, the payment is only authorised (held), not charged. If the Host declines, or does not reply within 24 hours, the hold is released in full and the Pet Parent is not charged. Banks can take a few working days to show a released hold.\n\nWhen the Host accepts, the payment is captured and held. It is not paid to the Host until 24 hours after the service ends. If the Pet Parent reports a problem or raises a dispute in that time, the payout is paused until Fursday decides (section 8). Otherwise the Host's share is released and paid to their registered UPI ID, normally within 48 hours of release.\n\nCancellations are refunded under section 3. Payment processing fees are absorbed by Fursday. Promo codes are funded by Fursday and never reduce the Host's share.",
  },
  {
    title: "3. Cancellation and refund policy",
    content: "Cancelled by the Pet Parent 72 hours or more before the service: 100% refund.\n\nCancelled 24 to 72 hours before: 75% refund.\n\nCancelled less than 24 hours before, or Pet Parent no-show: no refund.\n\nCancelled by the Host: 100% refund to the Pet Parent. Repeated Host cancellations lead to a warning, then suspension.\n\nRefunds go back to the original payment method within 5 to 7 working days. Fursday makes the final decision on disputed cancellations.\n\nThese rules apply to payments made through Fursday. For a booking paid directly to a Host, the Pet Parent and the Host settle any refund between themselves using the same percentages, and Fursday helps if asked.",
  },
  {
    title: "4. Host responsibilities",
    content: "Hosts must give accurate information during signup, including a valid ID document (PAN, driving licence or voter ID), a photo of that ID and a selfie for KYC (Know Your Customer), and a UPI ID for payouts. A Fursday admin compares the photos with the application and the host is shown as KYC verified only after that check; KYC is a manual comparison by our team, not a check against a government database. Hosts are responsible for the safety and wellbeing of pets in their care, must start each service with the Pet Parent's code and finish it with the same code (unless the Pet Parent is not there, which is recorded), and must send a walk report after every completed service. Hosts must keep a rating of 3.5 or above to stay active. Hosts can earn badges and small thank-you bonuses for finishing their profile and for completed bookings made through Fursday. A bonus is a promotional credit, not money held for the Host: it cannot be withdrawn on its own, topped up, transferred or spent on bookings, it unlocks only once the Host has completed the booking value Fursday sets (currently Rs.500), it expires if not unlocked in time (currently 120 days), and it is paid with a payout. Jobs that are refunded or disputed do not count. Fursday may change or end these bonuses for future earnings. Fursday may suspend or remove any Host who breaks these Terms.",
  },
  {
    title: "5. Pet Parent responsibilities",
    content: "Pet Parents must give accurate pet information, including health conditions, vaccination status and behaviour. Failing to disclose known aggressive behaviour may make the Pet Parent liable for injuries to the Host. Pet Parents must make sure the Host can get in and can reach them during the service. Pet Parents must give the booking code only to the Host they booked, when the Host arrives and before the service begins, and again when their pet is handed back, and must never share it with anyone else. Pet Parents must not arrange services outside Fursday with Hosts they met through Fursday.",
  },
  {
    title: "6. Safety and liability",
    content: "Fursday reviews each Host's profile and ID details before approval and offers an in-app SOS that reaches Fursday support during a booking. Fursday does not currently provide insurance cover for pets or Hosts. Every booking has a 4-digit code in the Pet Parent's app. It is there for everyone's safety: the Pet Parent gives it to the Host before the service begins, the Host enters it to start, and the same code is used again when the pet is handed back. Fursday records when the code was entered and matched at the start and at the finish, and when a finish was done without it because the Pet Parent was not there. If the code is not given or not checked, is shared with someone else, or a service starts or ends without it, Fursday is not responsible for what happens during or after that service. Fursday is not liable for incidents outside the booked service window, and its maximum liability in any dispute is limited to the value of the booking concerned. All parties agree to try Fursday mediation before taking legal action.",
  },
  {
    title: "7. Commission and pricing",
    content: "Each Host sets their own price. Fursday earns a service fee of 15% of that price. The price a Pet Parent sees on the booking screen is the total they pay and already includes Fursday's service fee, and the Host receives the full price they set. On a booking where the fee is not added to the price, the fee is taken from the Host's price, so the Host receives 85%. The booking screen always shows the total before the Pet Parent confirms, and there are no hidden deductions. Founding Hosts get a lower fee for their first 3 months, counted from the day Fursday grants the perk: on their bookings the fee is 0% for the first 10 approved Hosts and 5% for the next 10; after that the standard 15% applies. The rate on each booking is fixed when the booking is made. Fursday will give Hosts 30 days' notice before changing the fee. On a booking the Pet Parent pays directly to the Host, Fursday will tell the Host beforehand how any fee is settled, and Founding Host rates still apply. A promo code lowers what the Pet Parent pays, never the Host's price.",
  },
  {
    title: "8. Disputes and complaints",
    content: "Report a problem from the booking itself in the app, or contact support, within 24 hours of the incident. Fursday will investigate and decide within 72 hours, and may refund, withhold or redistribute payments in cases of dispute or fraud. Disputes not resolved through Fursday mediation are subject to the courts of Gurugram, Haryana, India.",
  },
  {
    title: "9. Community rules and reporting",
    content: "Everyone on Fursday must treat other people with respect. You must not send or post anything abusive, threatening, harassing, sexually explicit, hateful, discriminatory or illegal, or anything that is false, misleading or spam. You must not use Fursday to pressure, scam or harm another person or their pet.\n\nTo report a chat message, a review or a profile, use the Report button on that screen. To stop another person contacting you or booking you, block them from the same button; you can undo this in Account, Blocked people. Fursday reviews every report within 24 hours. We may remove content, warn, suspend or close the account of anyone who breaks these rules, and we may share information with the police where the law requires.",
  },
  {
    title: "10. Grievance Officer",
    content: "In line with the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021:\n\nGrievance Officer: Neha\nEmail: support@fursday.in\n\nWe acknowledge complaints within 24 hours and resolve them within 15 days.",
  },
  {
    title: "11. Account deletion and termination",
    content: "You can ask to delete your account at any time from Settings in the app. Fursday may suspend or close any account that breaks these Terms, commits fraud or harms other users. Pending payouts may be withheld where an account is closed for fraud or serious misconduct.",
  },
  {
    title: "12. Changes to these Terms",
    content: "Fursday may update these Terms. We will tell you about significant changes by email or in the app. Continuing to use Fursday after a change means you accept the updated Terms. This version is effective from 8 December 2026.",
  },
];

export default function TermsAndConditions({ onBack, city }) {
  const { t: tr, lang } = useLanguage();
  const [openSection, setOpenSection] = useState(null);

  return (
    <div style={{ ...ui.page, paddingBottom:40 }}>
      <div style={ui.header}>
        <button type="button" aria-label={tr('common_back')} onClick={onBack} style={ui.backButton}>
          <Icon name="arrowLeft" size={20} />
        </button>
        <div style={{ minWidth:0 }}>
          <h1 style={ui.headerTitle}>{tr('terms_title')}</h1>
          <div style={{ fontSize:font.sm, color:color.muted }}>{tr('terms_lastUpdated')}</div>
        </div>
      </div>

      <div style={{ padding:16 }}>
        <div style={{ display:'flex', gap:10, alignItems:'flex-start', background:color.infoSoft, borderRadius:radius.md, padding:'12px 14px', marginBottom:16, fontSize:13, color:color.info, lineHeight:1.6 }}>
          <Icon name="info" size={18} style={{ marginTop:1 }} />
          <div>
            {tr('terms_intro')}
            {lang === 'hi' && <div style={{ marginTop:6, fontSize:font.sm }}>{tr('terms_legalEnglishNote')}</div>}
          </div>
        </div>

        <section aria-label={tr('terms_payTitle')} style={{ ...ui.card, marginBottom:16 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:font.md, fontWeight:700, color:color.ink, marginBottom:6 }}>
            <Icon name="shield" size={18} color={color.navy} />{tr('terms_payTitle')}
          </div>
          {['terms_pay1', 'terms_pay2', 'terms_pay3', 'terms_pay4'].map((k, i) => (
            <div key={k} style={{ display:'flex', gap:10, padding:'8px 0', borderTop:i ? `1px solid ${color.line}` : 'none', fontSize:13, color:color.text, lineHeight:1.6 }}>
              <span style={{ fontWeight:700, color:color.navy, fontVariantNumeric:'tabular-nums' }}>{i + 1}</span><span>{tr(k)}</span>
            </div>
          ))}
        </section>

        <div style={{ background:color.surface, borderRadius:radius.lg, border:`1px solid ${color.line}`, overflow:'hidden' }}>
          {SECTIONS.map((s, i) => {
            const isOpen = openSection === i;
            return (
              <div key={i} style={{ borderTop:i ? `1px solid ${color.line}` : 'none' }}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpenSection(isOpen ? null : i)}
                  style={{ width:'100%', minHeight:52, border:'none', background:'none', fontFamily:font.family, textAlign:'left', padding:'12px 16px', display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, cursor:'pointer' }}>
                  <div style={{ fontSize:font.md, fontWeight:600, color:color.ink, flex:1 }}>{s.title}</div>
                  <Icon name="chevronDown" size={18} color={isOpen ? color.navy : color.faint} style={{ transform:isOpen ? 'rotate(180deg)' : 'none', transition:'transform 0.15s' }} />
                </button>
                {isOpen && (
                  <div style={{ padding:'0 16px 16px', fontSize:13, color:color.text, lineHeight:1.75, whiteSpace:'pre-line' }}>
                    {s.content}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ textAlign:'center', padding:'20px 0', fontSize:font.sm, color:color.muted, lineHeight:1.6 }}>
          {tr('terms_footer')}
        </div>
      </div>
    </div>
  );
}