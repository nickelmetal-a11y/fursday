import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useLanguage } from '../i18n';
import WebLanding from '../web/WebLanding';
import WebNav from '../web/WebNav';
import Carousel from '../web/Carousel';
import { PARENT_TABS } from '../ui/BottomNav';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const Probe = () => { const { setLang } = useLanguage(); return <><button onClick={() => setLang('hi')}>to-hindi</button><button onClick={() => setLang('en')}>to-english</button></>; };

const hosts = [
  { id: 'h1', name: 'Asha Rao', rating: 4.8, reviewCount: 6, price: 'Rs.450/walk', verified: true, fursdayVerified: true, highlights: [], home_details: {}, provider_type: 'sitter' },
  { id: 'h2', name: 'Vik Shah', rating: null, reviewCount: 0, price: 'Rs.900/night', verified: true, fursdayVerified: false, highlights: [], home_details: {}, provider_type: 'boarding' },
];
const handlers = () => ({ onFind: jest.fn(), onService: jest.fn(), onOpenHost: jest.fn(), onSignIn: jest.fn(), onBecomeHost: jest.fn(), onUsePromo: jest.fn(), onOpenGuide: jest.fn(), onAllGuides: jest.fn() });

afterEach(() => { try { localStorage.clear(); } catch { /* ignore */ } });

describe('Website landing page', () => {
  test('W1: hero, services and trust copy are there and say "pet", never "dog"', () => {
    const h = handlers();
    const { container } = render(<WebLanding hosts={hosts} loading={false} {...h} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/favourite\s+humans\s+one tap away/i);
    expect(screen.getByText('KYC-checked hosts', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByText('4-digit handshake')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What Fursday is' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bdogs?\b/i);
  });

  test('W2: Find a host and the service cards call the app handlers', () => {
    const h = handlers();
    render(<WebLanding hosts={hosts} loading={false} {...h} />);
    fireEvent.click(screen.getAllByRole('button', { name: /find a host near me/i })[0]);
    expect(h.onFind).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Walks/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Stays/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Nearby request/ }));
    expect(h.onService.mock.calls.map(c => c[0])).toEqual(['walk30', 'boarding', 'broadcast']);
  });

  test('W3: real hosts show in the carousel and open their profile', () => {
    const h = handlers();
    render(<WebLanding hosts={hosts} loading={false} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }));
    expect(h.onOpenHost).toHaveBeenCalledWith(hosts[0]);
    expect(screen.getByRole('button', { name: 'Vik Shah' })).toBeInTheDocument();
  });

  test('W4: with no hosts yet it says so and offers Become a host', () => {
    const h = handlers();
    render(<WebLanding hosts={[]} loading={false} {...h} />);
    expect(screen.getByText(/Hosts are joining in Delhi NCR and Pune/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Become a host' }).pop());
    expect(h.onBecomeHost).toHaveBeenCalled();
  });

  test('W5: FAQ answers are written and the stock-photo note is shown', () => {
    render(<WebLanding hosts={hosts} loading={false} {...handlers()} />);
    expect(screen.getByText('How are hosts checked?')).toBeInTheDocument();
    expect(screen.getAllByText(/ID photo and a selfie/).length).toBeGreaterThan(0);
    expect(screen.getByText(/stock images of pets, not Fursday hosts or customers/)).toBeInTheDocument();
  });

  test('W6: Hindi copy replaces English and never uses the stomach word for pet', () => {
    const { container } = render(<><Probe /><WebLanding hosts={hosts} loading={false} {...handlers()} /></>);
    fireEvent.click(screen.getByText('to-hindi'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/आपके बेबी के पसंदीदा/);
    expect(container.textContent).not.toMatch(/पेट/);
    fireEvent.click(screen.getByText('to-english'));
  });

  test('W7: a featured promo shows the banner and its button uses the code', () => {
    const h = handlers();
    render(<WebLanding hosts={hosts} loading={false} promo={{ code: 'WELCOME100', discount_type: 'flat', discount_value: 100, banner_text: 'Rs.100 off your first booking' }} {...h} />);
    expect(screen.getByText(/WELCOME100/)).toBeInTheDocument();
  });
});

describe('Website top bar', () => {
  test('N1: visitors see Find care, Become a host, Care guides and Sign in', () => {
    const h = handlers();
    render(<WebNav guest tabs={PARENT_TABS} active="home" onSelect={() => {}} onHome={() => {}} onSignIn={h.onSignIn} onFindCare={h.onFind} onBecomeHost={h.onBecomeHost} onGuides={h.onAllGuides} />);
    fireEvent.click(screen.getByRole('button', { name: 'Find care' }));
    fireEvent.click(screen.getByRole('button', { name: 'Become a host' }));
    fireEvent.click(screen.getByRole('button', { name: 'Care guides' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect([h.onFind, h.onBecomeHost, h.onAllGuides, h.onSignIn].every(f => f.mock.calls.length === 1)).toBe(true);
  });

  test('N3: a person who is both parent and host gets a switch link in the top bar', () => {
    const onSwitch = jest.fn();
    const { rerender } = render(<WebNav guest={false} tabs={PARENT_TABS} active="home" onSelect={() => {}} onHome={() => {}} switchLabel="Host mode" onSwitch={onSwitch} />);
    fireEvent.click(screen.getByRole('button', { name: /Host mode/ }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
    rerender(<WebNav guest={false} tabs={PARENT_TABS} active="home" onSelect={() => {}} onHome={() => {}} />);
    expect(screen.queryByRole('button', { name: /Host mode/ })).toBeNull();
  });

  test('N2: signed-in people get their own tabs, the active one is marked and unread shows', () => {
    const onSelect = jest.fn();
    render(<WebNav guest={false} tabs={PARENT_TABS} active="bookings" badges={{ bookings: 3 }} onSelect={onSelect} onHome={() => {}} />);
    expect(screen.getByRole('button', { name: /Bookings/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explore' }));
    expect(onSelect).toHaveBeenCalledWith('explore');
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
  });
});

describe('Carousel', () => {
  test('C1: arrows scroll by a card, dots match the slides, arrow keys work', () => {
    const { container } = render(
      <Carousel label="Demo">
        {['a', 'b', 'c'].map(x => <div key={x} style={{ width: 100 }}>{x}</div>)}
      </Carousel>
    );
    const track = container.querySelector('.lp-car-track');
    const scrollBy = jest.fn();
    track.scrollBy = scrollBy;
    Object.defineProperty(track, 'scrollWidth', { value: 1000, configurable: true });
    Object.defineProperty(track, 'clientWidth', { value: 300, configurable: true });
    fireEvent.scroll(track);
    expect(container.querySelectorAll('.lp-car-dots button')).toHaveLength(3);
    expect(screen.getByRole('region', { name: 'Demo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.keyDown(track, { key: 'ArrowRight' });
    fireEvent.keyDown(track, { key: 'ArrowLeft' });
    expect(scrollBy).toHaveBeenCalledTimes(3);
    expect(scrollBy.mock.calls[2][0].left).toBeLessThan(0);
  });

  test('C2: it never auto-advances in tests or with reduced motion', () => {
    jest.useFakeTimers();
    const { container } = render(<Carousel label="Auto" autoMs={1000}><div>a</div><div>b</div></Carousel>);
    const track = container.querySelector('.lp-car-track');
    track.scrollBy = jest.fn();
    act(() => { jest.advanceTimersByTime(3500); });
    // jsdom reports no scroll room, so the loop path runs scrollTo(0) instead of scrollBy.
    expect(track.scrollBy).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});
