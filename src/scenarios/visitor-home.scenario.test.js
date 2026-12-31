// Visitor Home: a visitor describes their pet in a few taps and sees which real hosts fit, with reasons,
// before signing up. Answers stay in the browser. A short card shows what the 4-digit code looks like.
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import App from '../App';
import PetMatcher from '../ui/PetMatcher';
import HandshakeCard from '../ui/HandshakeCard';
import HostPhoto from '../ui/HostPhoto';
import ExploreScreen from '../ExploreScreen';
import { payments } from '../testing/fakePayments';
import { useLanguage } from '../i18n';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));
jest.mock('../geolocationService', () => ({
  checkLocationRestriction: () => Promise.resolve({ allowed: true, ip: '127.0.0.1' }),
  getLocationRestrictedMessage: () => 'Coming soon to your area',
}));

const SLOW = { timeout: 8000 };
let setLang;
function Probe() { setLang = useLanguage().setLang; return null; }
afterEach(() => { if (setLang) act(() => setLang('en')); });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); payments.reset(); db.reset(buildSeed()); window.history.replaceState(null, '', '/'); });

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
    expect(screen.getByRole('heading', { name: 'For your pet, see if we have a host, a walker, a daycare or a stay.' })).toBeInTheDocument();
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
    expect(screen.getByText('No host is an obvious fit for your baby yet. The Fursday team has been told and is working on it. You can still browse everyone.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Browse all hosts' }));
    expect(onBrowse).toHaveBeenCalled();
  });

  test('M5: with no hosts yet it says hosts are joining', () => {
    render(<PetMatcher {...props({ hosts: [] })} />);
    tap('Large');
    expect(screen.getByText('No host is available in your area yet. The Fursday team has been told and is working on it.')).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'आपके पालतू के लिए देखें, क्या हमारे पास होस्ट, वॉकर, डेकेयर या स्टे है।' })).toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: 'For your pet, see if we have a host, a walker, a daycare or a stay.' }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The 4-digit handshake' })).toBeInTheDocument();
    expect(screen.getByText('Top hosts near you')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What Fursday is' })).toBeInTheDocument();
  }, 20000);

  test('M12: a signed-in parent does not see them', async () => {
    db.signInAs(IDS.ananya);
    render(<App />);
    expect(await screen.findByText('Top hosts near you', {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'For your pet, see if we have a host, a walker, a daycare or a stay.' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'The 4-digit handshake' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'What Fursday is' })).toBeNull();
  }, 20000);
});

describe('No host available: the Fursday team is told, the parent is reassured', () => {
  const noHostCalls = () => payments.calls.filter(c => c.action === 'no-host');
  const adminAlerts = () => db.rows('notifications', { user_id: IDS.admin, type: 'admin_no_host' });

  test('N1: a search with no hosts tells the admins once and tells the parent the team is working on it', async () => {
    render(<PetMatcher {...props({ hosts: [] })} city="Gurgaon" />);
    tap('Large');
    expect(screen.getByText('No host is available in your area yet. The Fursday team has been told and is working on it.')).toBeInTheDocument();
    await waitFor(() => expect(noHostCalls()).toHaveLength(1));
    expect(noHostCalls()[0]).toMatchObject({ context: 'matcher', city: 'Gurgaon', pet: 'large' });
    await waitFor(() => expect(adminAlerts()).toHaveLength(1));
    expect(adminAlerts()[0].title).toBe('A parent could not find a host');
    expect(adminAlerts()[0].body).toMatch(/Gurgaon/);
  });

  test('N2: the same search again in one session sends nothing more, and a different one within 12 hours does not alert twice', async () => {
    const { unmount } = render(<PetMatcher {...props({ hosts: [] })} city="Gurgaon" />);
    tap('Large');
    await waitFor(() => expect(noHostCalls()).toHaveLength(1));
    unmount();
    render(<PetMatcher {...props({ hosts: [] })} city="Gurgaon" />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true'));
    expect(noHostCalls()).toHaveLength(1);
    tap('Shy');
    await waitFor(() => expect(noHostCalls()).toHaveLength(2));
    await waitFor(() => expect(adminAlerts()).toHaveLength(1));
  });

  test('N3: when a host fits, nobody is told', async () => {
    render(<PetMatcher {...props()} city="Gurgaon" />);
    tap('Medium');
    expect(screen.getByRole('article', { name: 'Meera Rao' })).toBeInTheDocument();
    await new Promise(r => setTimeout(r, 50));
    expect(noHostCalls()).toHaveLength(0);
  });

  test('N4: hosts exist but none fits: the parent is told, the team is told, Browse still works', async () => {
    const onBrowse = jest.fn();
    render(<PetMatcher {...props({ hosts: [walker], onBrowse })} city="Gurgaon" />);
    tap('Giant');
    expect(screen.getByRole('status')).toHaveTextContent('The Fursday team has been told and is working on it.');
    await waitFor(() => expect(noHostCalls()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Browse all hosts' }));
    expect(onBrowse).toHaveBeenCalled();
  });

  test('N5: Explore with no hosts in the area says the team is working on it and tells the admins', async () => {
    const seed = buildSeed();
    seed.sitter_profiles = [];
    db.reset(seed);
    render(<ExploreScreen onBack={jest.fn()} city="Gurgaon" isGuest onRequireSignIn={jest.fn()} />);
    expect(await screen.findByText('No hosts found', {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText('The Fursday team has been told and is working on it.')).toBeInTheDocument();
    await waitFor(() => expect(noHostCalls()).toHaveLength(1));
    expect(noHostCalls()[0]).toMatchObject({ context: 'explore', city: 'Gurgaon' });
  });

  test('N6: Explore with hosts but a narrow filter does not alert anyone', async () => {
    render(<ExploreScreen onBack={jest.fn()} city="Gurgaon" isGuest onRequireSignIn={jest.fn()} />);
    expect(await screen.findByText(/Priya Kapoor/, {}, SLOW)).toBeInTheDocument();
    await new Promise(r => setTimeout(r, 50));
    expect(noHostCalls()).toHaveLength(0);
  });

  test('N7: in Hindi the reassurance is in Hindi', () => {
    render(<><Probe /><PetMatcher {...props({ hosts: [] })} city="Gurgaon" /></>);
    tap('Large');
    act(() => setLang('hi'));
    expect(screen.getByText('आपके इलाके में अभी कोई होस्ट उपलब्ध नहीं है। Fursday टीम को बता दिया गया है और वह इस पर काम कर रही है।')).toBeInTheDocument();
  });
});
