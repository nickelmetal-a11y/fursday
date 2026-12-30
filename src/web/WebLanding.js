import React, { useEffect, useRef } from 'react';
import Icon from '../ui/Icon';
import VerifiedTick from '../ui/VerifiedTick';
import PetMatcher from '../ui/PetMatcher';
import PromoBanner from '../PromoBanner';
import SitterRating from '../SitterRating';
import Carousel from './Carousel';
import WebFooter from './WebFooter';
import { PHOTOS } from './photos';
import { GUIDES } from '../data/guides';
import { INSTAGRAM_URL } from '../socialLinks';
import { useLanguage } from '../i18n';
import './strings';
import './landingStrings';
import './landing.css';

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=swap';

// Front door of the website for visitors on a computer. Everything here maps to something the product really does;
// buttons open the same screens the app uses (the app's handlers are passed in).
export default function WebLanding({ hosts = [], loading, promo, onFind, onService, onOpenHost, onSignIn, onBecomeHost, onUsePromo, onOpenGuide, onAllGuides }) {
  const { t: tr } = useLanguage();
  const root = useRef(null);

  useEffect(() => {
    if (!document.querySelector('link[data-fw-font]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = FONT_HREF; l.setAttribute('data-fw-font', '1');
      document.head.appendChild(l);
    }
  }, []);

  useEffect(() => {
    const els = root.current ? root.current.querySelectorAll('.lp-rise') : [];
    if (typeof IntersectionObserver === 'undefined') { els.forEach(e => e.classList.add('in')); return undefined; }
    const io = new IntersectionObserver((entries) => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: 0.12 });
    els.forEach(e => io.observe(e));
    return () => io.disconnect();
  }, [hosts.length, loading]);

  const how = () => { const el = document.getElementById('lp-how'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const ticker = ['landing_m1', 'landing_m2', 'landing_m3', 'landing_m4', 'landing_m5', 'landing_m6', 'landing_m7', 'landing_m8', 'landing_m9'].map(k => tr(k));
  const services = [
    { id: 'walk30', photo: PHOTOS.walk, title: tr('landing_walkT'), body: tr('landing_walkB') },
    { id: 'boarding', photo: PHOTOS.terrier, title: tr('landing_stayT'), body: tr('landing_stayB') },
    { id: 'daycare', photo: PHOTOS.collie, title: tr('landing_dayT'), body: tr('landing_dayB') },
    { id: 'broadcast', photo: PHOTOS.corgi, title: tr('landing_nearT'), body: tr('landing_nearB') },
  ];
  const story = [PHOTOS.spaniel, PHOTOS.golden, PHOTOS.terrier, PHOTOS.husky, PHOTOS.collie, PHOTOS.lab];
  const trust = [
    { icon: 'shield', t: tr('landing_t1T'), b: tr('landing_t1B') },
    { icon: 'check', t: tr('landing_t2T'), b: tr('landing_t2B') },
    { icon: 'key', t: tr('landing_t3T'), b: tr('landing_t3B') },
    { icon: 'sos', t: tr('landing_t4T'), b: tr('landing_t4B') },
  ];
  const guides = GUIDES.slice(0, 3);

  return (
    <div className="lp" ref={root}>
      <section className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div>
            <span className="lp-eyebrow"><i />{tr('landing_eyebrow')}</span>
            <h1 className="lp-disp lp-h1">{tr('landing_h1a')} <em>{tr('landing_h1b')}</em> {tr('landing_h1c')}</h1>
            <p className="lp-lead">{tr('landing_sub')}</p>
            <div className="lp-cta-row">
              <button type="button" className="lp-btn" onClick={onFind}>{tr('landing_ctaFind')}<Icon name="chevronRight" size={20} /></button>
              <button type="button" className="lp-btn ghost" onClick={how}>{tr('landing_ctaHow')}</button>
            </div>
            <div className="lp-chips">
              {[['shield', 'landing_chip1'], ['key', 'landing_chip2'], ['heart', 'landing_chip3']].map(([ic, k]) => (
                <span key={k} className="lp-chip"><Icon name={ic} size={15} />{tr(k)}</span>
              ))}
            </div>
          </div>
          <div className="lp-collage" aria-hidden={false}>
            <div className="lp-photo main"><img src={PHOTOS.pug.src} alt={PHOTOS.pug.alt} fetchPriority="high" /></div>
            <div className="lp-photo a"><img src={PHOTOS.corgi.src} alt={PHOTOS.corgi.alt} /></div>
            <div className="lp-photo b"><img src={PHOTOS.lab.src} alt={PHOTOS.lab.alt} /></div>
            <span className="lp-sticker s1"><Icon name="heart" size={16} />{tr('landing_stk1')}</span>
            <span className="lp-sticker s2">{tr('landing_stk2')}<span className="code">{['4', '2', '7', '1'].map((d, i) => <b key={i}>{d}</b>)}</span></span>
            <span className="lp-sticker s3"><Icon name="shield" size={16} color="#1F7A4D" />{tr('landing_stk3')}</span>
          </div>
        </div>
      </section>

      <div className="lp-marq" aria-hidden="true">
        <div className="lp-marq-track">
          {[0, 1].map(n => <div key={n} style={{ display: 'flex' }}>{ticker.map((w, i) => <span key={i}>{w}</span>)}</div>)}
        </div>
      </div>

      {promo && <div className="lp-promo"><div className="lp-wrap"><PromoBanner promo={promo} onUse={onUsePromo} /></div></div>}

      <section className="lp-sec">
        <div className="lp-wrap lp-match">
          <div className="lp-match-photo lp-rise"><img src={PHOTOS.beagle.src} alt={PHOTOS.beagle.alt} loading="lazy" /></div>
          <div className="lp-rise">
            <p className="lp-kicker">{tr('landing_matchEyebrow')}</p>
            <h2 className="lp-disp lp-h2">{tr('landing_matchTitle')}</h2>
            <p className="lp-lead" style={{ marginBottom: 24 }}>{tr('landing_matchSub')}</p>
            <div className="lp-match-card">
              <PetMatcher hosts={hosts} loading={loading} onOpenHost={onOpenHost} onBrowse={onFind} onSignIn={onSignIn} />
            </div>
          </div>
        </div>
      </section>

      <section className="lp-sec" style={{ paddingTop: 20 }}>
        <div className="lp-wrap">
          <div className="lp-svc-head lp-rise">
            <div>
              <p className="lp-kicker">{tr('landing_svcEyebrow')}</p>
              <h2 className="lp-disp lp-h2">{tr('landing_svcTitle')}</h2>
            </div>
          </div>
          <div className="lp-svc">
            {services.map(s => (
              <button key={s.id} type="button" className="lp-card-btn lp-rise" onClick={() => onService(s.id)}>
                <img src={s.photo.src} alt="" loading="lazy" />
                <span className="go"><Icon name="chevronRight" size={20} /></span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec lp-story" id="lp-how">
        <div className="lp-wrap">
          <div className="lp-rise" style={{ marginBottom: 28 }}>
            <p className="lp-kicker">{tr('landing_storyEyebrow')}</p>
            <h2 className="lp-disp lp-h2">{tr('landing_storyTitle')}</h2>
          </div>
          <Carousel label={tr('landing_storyTitle')} autoMs={6000}>
            {story.map((p, i) => (
              <article key={i} className="lp-slide">
                <div className="lp-slide-img"><img src={p.src} alt={p.alt} loading="lazy" /><span className="lp-slide-n">{i + 1}</span></div>
                <div className="lp-slide-b"><h3>{tr(`landing_s${i + 1}T`)}</h3><p>{tr(`landing_s${i + 1}B`)}</p></div>
              </article>
            ))}
          </Carousel>
        </div>
      </section>

      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-svc-head lp-rise">
            <div>
              <p className="lp-kicker">{tr('landing_hostsEyebrow')}</p>
              <h2 className="lp-disp lp-h2">{tr('landing_hostsTitle')}</h2>
            </div>
            {hosts.length > 0 && <button type="button" className="lp-btn ghost" onClick={onFind}>{tr('landing_hostsAll')}</button>}
          </div>
          {hosts.length > 0 ? (
            <Carousel label={tr('landing_hostsTitle')}>
              {hosts.map(h => (
                <button key={h.id} type="button" className="lp-host" onClick={() => onOpenHost(h)} aria-label={h.name}>
                  <span className="lp-host-img">{h.profilePhoto ? <img src={h.profilePhoto} alt="" loading="lazy" /> : <Icon name="paw" size={56} color="#14254A" style={{ opacity: 0.35 }} />}</span>
                  <span className="lp-host-b">
                    <span className="lp-host-n"><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</span>{h.fursdayVerified && <VerifiedTick size={16} />}{h.verified && <Icon name="shield" size={15} color="#1F7A4D" />}</span>
                    <span className="lp-host-m"><SitterRating rating={h.rating} count={h.reviewCount} />{h.price ? <> · {h.price}</> : null}</span>
                  </span>
                </button>
              ))}
            </Carousel>
          ) : !loading && (
            <div className="lp-empty lp-rise">
              <Icon name="paw" size={32} color="#14254A" />
              <span style={{ flex: 1 }}>{tr('landing_hostsNone')}</span>
              <button type="button" className="lp-btn" onClick={onBecomeHost}>{tr('web_becomeHost')}</button>
            </div>
          )}
        </div>
      </section>

      <section className="lp-sec" style={{ paddingTop: 0 }}>
        <div className="lp-wrap">
          <div className="lp-rise">
            <p className="lp-kicker">{tr('landing_trustEyebrow')}</p>
            <h2 className="lp-disp lp-h2">{tr('landing_trustTitle')}</h2>
          </div>
          <div className="lp-trust">
            {trust.map(x => (
              <div key={x.t} className="lp-tcard lp-rise">
                <span className="ic">{x.icon === 'check' ? <VerifiedTick size={30} /> : <Icon name={x.icon} size={26} />}</span>
                <h3>{x.t}</h3>
                <p>{x.b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '0 24px' }}>
        <div className="lp-band lp-rise">
          <div className="lp-band-body">
            <p className="lp-kicker">{tr('landing_hostBandEyebrow')}</p>
            <h2 className="lp-disp lp-h2">{tr('landing_hostBandTitle')}</h2>
            <ul>{['landing_hostB1', 'landing_hostB2', 'landing_hostB3'].map(k => <li key={k}><span><Icon name="check" size={16} /></span>{tr(k)}</li>)}</ul>
            <button type="button" className="lp-btn light" onClick={onBecomeHost}>{tr('web_becomeHost')}<Icon name="chevronRight" size={20} /></button>
          </div>
          <div className="lp-band-img"><img src={PHOTOS.husky.src} alt={PHOTOS.husky.alt} loading="lazy" /></div>
        </div>
      </section>

      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-svc-head lp-rise">
            <div>
              <p className="lp-kicker">{tr('landing_guidesEyebrow')}</p>
              <h2 className="lp-disp lp-h2">{tr('landing_guidesTitle')}</h2>
            </div>
            <button type="button" className="lp-btn ghost" onClick={onAllGuides}>{tr('landing_guidesAll')}</button>
          </div>
          <div className="lp-guides" style={{ marginTop: 0 }}>
            {guides.map(g => (
              <button key={g.slug} type="button" className="lp-guide lp-rise" onClick={() => onOpenGuide(g.slug)}>
                <h3>{g.title}</h3>
                <p>{g.description}</p>
                <span className="more">{tr('home_seeAll')}<Icon name="chevronRight" size={16} /></span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec" style={{ paddingTop: 0 }}>
        <div className="lp-wrap">
          <h2 className="lp-disp lp-h2 lp-rise" style={{ textAlign: 'center' }}>{tr('landing_faqTitle')}</h2>
          <div className="lp-faq">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <details key={n} className="lp-rise">
                <summary>{tr(`landing_q${n}`)}</summary>
                <p>{tr(`landing_a${n}`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '0 24px' }}>
        <div className="lp-final lp-rise">
          <div>
            <h2 className="lp-disp lp-h2">{tr('landing_ctaTitle')}</h2>
            <p className="lp-lead">{tr('landing_ctaSub')}</p>
            <div className="lp-cta-row">
              <button type="button" className="lp-btn light" onClick={onFind}>{tr('landing_ctaFind')}<Icon name="chevronRight" size={20} /></button>
              {INSTAGRAM_URL && <a className="lp-btn outline" href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer"><Icon name="instagram" size={20} />{tr('landing_insta')}</a>}
            </div>
          </div>
          <div className="lp-final-photos" aria-hidden="true">
            <div className="lp-photo p1"><img src={PHOTOS.pug.src} alt="" loading="lazy" /></div>
            <div className="lp-photo p2"><img src={PHOTOS.beagle.src} alt="" loading="lazy" /></div>
          </div>
        </div>
        <p className="lp-note">{tr('landing_photoNote')}</p>
      </section>

      <WebFooter />
    </div>
  );
}
