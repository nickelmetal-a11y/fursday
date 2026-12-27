// In-app Care guides: a list, an article with related links, a Home teaser, and the same pet wording as the rest of the app.
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import GuidesScreen, { GuidesTeaser, minutesToRead } from '../GuidesScreen';
import SettingsScreen from '../SettingsScreen';
import { GUIDES } from '../data/guides';
import { useLanguage } from '../i18n';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

let setLang;
function Probe() { setLang = useLanguage().setLang; return null; }
afterEach(() => { if (setLang) act(() => setLang('en')); });
beforeEach(() => { localStorage.clear(); db.reset(buildSeed()); });

describe('Care guides', () => {
  test('G1: the data has nine parent guides, none for hosts, and parent-facing text never says dog', () => {
    expect(GUIDES).toHaveLength(9);
    expect(GUIDES.find(g => g.slug === 'host-your-first-pet-guest')).toBeUndefined();
    const text = JSON.stringify(GUIDES.map(({ slug, ...rest }) => rest));
    expect(text).not.toMatch(/dog/i);
    GUIDES.forEach(g => g.related.forEach(r => expect(GUIDES.some(x => x.slug === r)).toBe(true)));
  });

  test('G2: the list shows every guide with a reading time', () => {
    render(<GuidesScreen onBack={jest.fn()} />);
    expect(screen.getByRole('heading', { name: 'Care guides' })).toBeInTheDocument();
    GUIDES.forEach(g => expect(screen.getByText(g.title)).toBeInTheDocument());
    expect(screen.getAllByText(/min read$/)).toHaveLength(GUIDES.length);
    expect(minutesToRead(GUIDES[0])).toBeGreaterThanOrEqual(1);
  });

  test('G3: opening a guide shows its text and related guides; Back returns to the list, then leaves', () => {
    const onBack = jest.fn();
    render(<GuidesScreen onBack={onBack} />);
    fireEvent.click(screen.getByText(GUIDES[0].title));
    expect(screen.getByRole('heading', { name: GUIDES[0].title })).toBeInTheDocument();
    const related = screen.getByRole('region', { name: 'Related guides' });
    const first = GUIDES.find(g => g.slug === GUIDES[0].related[0]);
    fireEvent.click(within(related).getByText(first.title));
    expect(screen.getByRole('heading', { name: first.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText(GUIDES[1].title)).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('G4: a guide opened straight from Home goes back to Home, not to the list', () => {
    const onBack = jest.fn();
    render(<GuidesScreen onBack={onBack} initialSlug={GUIDES[2].slug} />);
    expect(screen.getByRole('heading', { name: GUIDES[2].title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('G5: the Home teaser lists three guides and has See all', () => {
    const onOpen = jest.fn();
    const onSeeAll = jest.fn();
    render(<GuidesTeaser onOpen={onOpen} onSeeAll={onSeeAll} />);
    fireEvent.click(screen.getByText(GUIDES[1].title));
    expect(onOpen).toHaveBeenCalledWith(GUIDES[1].slug);
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    expect(onSeeAll).toHaveBeenCalled();
    expect(screen.queryByText(GUIDES[3].title)).toBeNull();
  });

  test('G6: in Hindi the screen says the guides are in English for now', () => {
    render(<Probe />);
    act(() => setLang('hi'));
    render(<GuidesScreen onBack={jest.fn()} />);
    expect(screen.getByText('ये गाइड अभी अंग्रेज़ी में हैं।')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'केयर गाइड' })).toBeInTheDocument();
  });

  test('G7: Settings has a Care guides row that opens the list', async () => {
    db.signInAs(IDS.ananya);
    render(<SettingsScreen onBack={jest.fn()} city="Gurgaon" userName="Ananya" onNav={jest.fn()} />);
    fireEvent.click(await screen.findByText('Care guides', {}, { timeout: 8000 }));
    expect(screen.getByText('Short, practical reads for pet parents in Gurgaon.')).toBeInTheDocument();
  });
});
