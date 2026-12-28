// Computer-sized screens: Find care shows filters in a side panel and hosts as photo cards,
// and the host profile has a sticky booking panel. Phones keep the app layout.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import ExploreScreen from '../ExploreScreen';
import SitterProfile from '../SitterProfile';
import { toSitterCard } from '../sitterCard';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('leaflet', () => {
  const map = { setView: () => map, fitBounds: () => map, invalidateSize: () => {}, remove: () => {} };
  return {
    __esModule: true,
    default: {
      map: () => map, tileLayer: () => ({ addTo: () => {} }),
      layerGroup: () => { const g = { addTo: () => g, clearLayers: () => {} }; return g; },
      divIcon: (o) => o, marker: () => { const m = { on: () => m, addTo: () => m }; return m; },
    },
  };
});
jest.mock('leaflet/dist/leaflet.css', () => ({}));

const realMatchMedia = window.matchMedia;
const setWide = (on) => {
  window.matchMedia = (q) => ({ matches: on && /min-width:\s*960px/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} });
};

beforeEach(() => { localStorage.clear(); db.reset(buildSeed()); });
afterEach(() => { window.matchMedia = realMatchMedia; });

describe('Website: Find care on a computer', () => {
  test('F1: filters sit in a side panel (no Filters button) and hosts are photo cards', async () => {
    setWide(true);
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} onViewProfile={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    const panel = screen.getByRole('complementary', { name: 'Filter hosts' });
    expect(within(panel).getByText('Free on')).toBeInTheDocument();
    expect(within(panel).getByText('Pet size accepted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filters/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(document.querySelectorAll('article').length).toBeGreaterThan(1);
  });

  test('F2: a size chosen in the side panel narrows the cards at once', async () => {
    setWide(true);
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} onViewProfile={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    const before = document.querySelectorAll('article').length;
    fireEvent.click(screen.getByRole('button', { name: 'Giant (40 kg+)' }));
    expect(document.querySelectorAll('article').length).toBeLessThanOrEqual(before);
    expect(screen.getByRole('button', { name: /Remove filter/ })).toBeInTheDocument();
  });

  test('F3: a card opens the profile and Request booking starts a booking', async () => {
    setWide(true);
    const onBook = jest.fn(); const onViewProfile = jest.fn();
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={onBook} onViewProfile={onViewProfile} />);
    await screen.findByText('Priya Kapoor');
    fireEvent.click(screen.getByRole('button', { name: /^Priya Kapoor/ }));
    expect(onViewProfile).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Request booking' })[0]);
    expect(onBook).toHaveBeenCalled();
  });

  test('F4: on a phone the app layout stays (Filters button, no side panel)', async () => {
    setWide(false);
    render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} onViewProfile={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByRole('button', { name: /^Filters/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });
});

describe('Website: host profile on a computer', () => {
  const card = () => toSitterCard({ ...db.one('sitter_profiles', { id: IDS.priya }), users: { name: 'Priya Kapoor' } }, 'Gurgaon');

  test('P1: the booking panel sits beside the profile and the bottom bar is gone', () => {
    setWide(true);
    const onBook = jest.fn();
    render(<SitterProfile sitter={card()} city="Gurgaon" onBack={jest.fn()} onBook={onBook} />);
    const panel = screen.getByRole('complementary');
    fireEvent.click(within(panel).getByRole('button', { name: 'Book now' }));
    expect(onBook).toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'Book now' })).toHaveLength(1);
  });

  test('P2: on a phone the bottom bar is used and there is no side panel', () => {
    setWide(false);
    render(<SitterProfile sitter={card()} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Book now' })).toHaveLength(1);
  });

  test('P3: the question box moves into the side panel on a computer', () => {
    setWide(true);
    const onAsk = jest.fn();
    render(<SitterProfile sitter={card()} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} onAskQuestion={onAsk} />);
    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Ask a question' }));
    expect(onAsk).toHaveBeenCalled();
  });
});
