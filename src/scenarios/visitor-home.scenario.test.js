// Visitor Home: a visitor describes their pet in a few taps and sees which real hosts fit, with reasons,
// before signing up. Answers stay in the browser. A short card shows what the 4-digit code looks like.
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import App from '../App';
import PetMatcher from '../ui/PetMatcher';
import HandshakeCard from '../ui/HandshakeCard';
import HostPhoto from '../ui/HostPhoto';
import { useLanguage } from '../i18n';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../geolocationService', () => ({
  checkLocationRestriction: () => Promise.resolve({ allowed: true, ip: '127.0.0.1' }),
  getLocationRestrictedMessage: () => 'Coming soon to your area',
}));

const SLOW = { timeout: 8000 };
let setLang;
function Probe() { setLang = useLanguage().setLang; return null; }
afterEach(() => { if (setLang) act(() => setLang('en')); });
beforeEach(() => { localStorage.clear(); db.reset(buildSeed()); window.history.replaceState(null, '', '/'); });

const homeHost = {
  id: 'h1', name: 'Meera Rao', rating: 4.8, reviewCount: 5, price: 'Rs.600/night', verified: true, fursdayVerified: false, profilePhoto: null,
  provider_type: 'boarding', highlights: ['Puppies'], requiresVaccination: false,
  home_details: { sizes: ['medium', 'large'], kids: 'none', other_pets: 'none', someone_home: 'all_day', outdoor: ['garden'] },
};
const walker = {
  id: 'h2', name: 'Arjun Walks', rating: null, reviewCount: 0, price: 'Rs.225/walk', verified: false, fursdayVerified: false, profilePhoto: null,
  provider_type: 'sitter', highlights: [], requiresVaccination: false, home_details: {},
};
const props = (over = {}) => ({ hosts: [homeHost, walker], loading: false, onOpenHost: jest.fn(), onBrowse: jest.fn(), onSignIn: jest.fn(), ...over });
const tap = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('Pet matcher for visitors', () => {
  test('M1: before any tap it asks for a choice and shows no hosts', () => {
    render(<PetMatcher {...props()} />);
    expect(screen.getByRole('heading', { name: 'Tell us about your pet. See who fits.' })).toBeInTheDocument();
    expect(screen.getByText('Pick what describes your pet to see matches.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
  });

  test('M2: a medium, shy pet matches the home host with reasons, and not the walker', () => {
    render(<PetMatcher {...props()} />);
    fireEvent.change(screen.getByLabelText("Pet's name (optional)"), { target: { value: 'Bruno' } });
    tap('Medium'); tap('Shy');
    expect(screen.getByText('Hosts that fit Bruno')).toBeInTheDocument();
    const card = screen.getByRole('article', { name: 'Meera Rao' });
    expect(within(card).getByText("Takes pets of Bruno's size")).toBeInTheDocument();
    expect(within(card).getByText('No young children at home, a calmer space for Bruno')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Arjun Walks' })).toBeNull();
  });

  test('M3: with no name typed the reasons say "your baby", and nothing says dog', () => {
    const { container } = render(<PetMatcher {...props()} />);
    tap('Medium');
    expect(screen.getByText('Hosts that fit your baby')).toBeInTheDocument();
    expect(screen.getByText("Takes pets of your baby's size")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/dog/i);
  });

  test('M4: when no host stands out it says so plainly and still offers Browse', () => {
    const onBrowse = jest.fn();
    render(<PetMatcher {...props({ onBrowse })} />);
    tap('Small');
    expect(screen.getByText('No host stands out for this pet yet. Browse everyone to see all options.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Browse all hosts' }));
    expect(onBrowse).toHaveBeenCalled();
  });

  test('M5: with no hosts yet it says hosts are joining', () => {
    render(<PetMatcher {...props({ hosts: [] })} />);
    tap('Large');
    expect(screen.getByText('Hosts are joining in your area. Check back soon.')).toBeInTheDocument();
  });

  test('M6: the answers survive a reload and a second tap clears a choice', () => {
    const { unmount } = render(<PetMatcher {...props()} />);
    tap('Large');
    expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    unmount();
    render(<PetMatcher {...props()} />);
    expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    tap('Large');
    expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Pick what describes your pet to see matches.')).toBeInTheDocument();
  });

  test('M7: See profile, Browse and Save call the screen, and Save names the pet', () => {
    const p = props();
    render(<PetMatcher {...p} />);
    fireEvent.change(screen.getByLabelText("Pet's name (optional)"), { target: { value: 'Bruno' } });
    tap('Medium');
    fireEvent.click(screen.getByRole('button', { name: 'See profile: Meera Rao' }));
    expect(p.onOpenHost).toHaveBeenCalledWith(homeHost);
    fireEvent.click(screen.getByRole('button', { name: 'Save Bruno to my account' }));
    expect(p.onSignIn).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Browse all hosts' }));
    expect(p.onBrowse).toHaveBeenCalled();
  });

  test('M8: the footer counts only KYC-verified hosts, or says answers stay on the phone', () => {
    const { unmount } = render(<PetMatcher {...props()} />);
    expect(screen.getByText('1 host on Fursday is KYC-verified')).toBeInTheDocument();
    unmount();
    render(<PetMatcher {...props({ hosts: [walker] })} />);
    expect(screen.queryByText(/KYC-verified/)).toBeNull();
    expect(screen.getByText('Your answers stay on this phone until you sign in.')).toBeInTheDocument();
  });

  test('M9: in Hindi the matcher and the handshake card read in Hindi', () => {
    render(<><Probe /><PetMatcher {...props()} /><HandshakeCard /></>);
    act(() => setLang('hi'));
    expect(screen.getByRole('heading', { name: 'अपने पालतू के बारे में बताएँ। देखें कौन सही बैठता है।' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '4 अंकों का हैंडशेक' })).toBeInTheDocument();
  });

  test('M10: a host with no photo gets a paw tile, not a letter', () => {
    const { container } = render(<HostPhoto host={walker} size={64} />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.textContent).toBe('');
  });
});

describe('Home for a visitor and for a signed-in parent', () => {
  test('M11: a visitor sees the matcher and the handshake card', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Tell us about your pet. See who fits.' }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The 4-digit handshake' })).toBeInTheDocument();
    expect(screen.getByText('Top hosts near you')).toBeInTheDocument();
  }, 20000);

  test('M12: a signed-in parent does not see them', async () => {
    db.signInAs(IDS.ananya);
    render(<App />);
    expect(await screen.findByText('Top hosts near you', {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tell us about your pet. See who fits.' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'The 4-digit handshake' })).toBeNull();
  }, 20000);
});
