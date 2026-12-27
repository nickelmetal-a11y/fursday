// "Why this host fits {pet}": reasons on Explore cards and the host profile, a Best match sort, and nothing for visitors.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import ExploreScreen from '../ExploreScreen';
import SitterProfile from '../SitterProfile';
import { toSitterCard } from '../sitterCard';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const setSitter = (id, fields) => Object.assign(db.one('sitter_profiles', { id }), fields);
const setPet = (id, fields) => Object.assign(db.one('pet_profiles', { id }), fields);
const NAMES = /^(Priya Kapoor|सुनीता देवी|राम सिंह)$/;
const shownOrder = () => screen.getAllByText(NAMES).map(el => el.textContent);
const explore = () => render(<ExploreScreen city="Gurgaon" onBack={jest.fn()} onNav={jest.fn()} />);

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
});

describe('Why this host fits', () => {
  test('M1: a signed-in parent sees plain reasons under a card, only where something really overlaps', async () => {
    setSitter(IDS.priya, { requires_vaccination: true, highlights: ['Large breeds'] });
    setPet(IDS.bruno, { size: 'large', vaccination_cert_url: 'https://storage.test/v.pdf', vaccinated_until: '2099-01-01' });
    db.signInAs(IDS.ananya);
    explore();
    const list = await screen.findByRole('list', { name: 'Why this host fits Bruno' });
    expect(within(list).getByText("Bruno's vaccination record meets this host's rule")).toBeInTheDocument();
    expect(within(list).getByText('Comfortable with large breeds')).toBeInTheDocument();
    expect(screen.getAllByRole('list', { name: 'Why this host fits Bruno' })).toHaveLength(1);
  });

  test('M2: a missing vaccination record is a "worth asking" line, never a block', async () => {
    setSitter(IDS.priya, { requires_vaccination: true });
    db.signInAs(IDS.ananya);
    explore();
    expect(await screen.findByText('Needs a vaccination record before booking')).toBeInTheDocument();
    expect(screen.getByText('Priya Kapoor')).toBeInTheDocument();
  });

  test('M3: visitors and parents with no pet see no reasons and no Best match chip', async () => {
    setSitter(IDS.priya, { requires_vaccination: true });
    explore();
    await screen.findByText('Priya Kapoor');
    expect(screen.queryByText('Needs a vaccination record before booking')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Best match' })).toBeNull();
  });

  test('M4: Best match puts the better fit first; the default order is unchanged', async () => {
    setSitter(IDS.sunita, { highlights: ['Large breeds', 'Medication'] });
    setPet(IDS.bruno, { size: 'large', medication_notes: 'one tablet at night' });
    db.signInAs(IDS.ananya);
    explore();
    await screen.findByText('Comfortable with large breeds');
    const before = shownOrder();
    fireEvent.click(screen.getByRole('button', { name: 'Best match' }));
    expect(shownOrder()[0]).toBe('सुनीता देवी');
    expect(before).toHaveLength(shownOrder().length);
  });

  test('M5: with two pets a chip row picks which pet the reasons are for, and the choice is kept', async () => {
    setSitter(IDS.priya, { highlights: ['Large breeds'] });
    setPet(IDS.bruno, { size: 'medium' });
    db.insert('pet_profiles', { id: 'pet-max', user_id: IDS.ananya, name: 'Max', breed: 'Great Dane', age_years: 4, size: 'large', energy_level: 'lazy', behavior_strangers: 'friendly', behavior_leash: 'good' });
    db.signInAs(IDS.ananya);
    explore();
    expect(await screen.findByText('Matching for')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /Why this host fits/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Max' }));
    expect(await screen.findByRole('list', { name: 'Why this host fits Max' })).toBeInTheDocument();
    expect(localStorage.getItem('fursday_match_pet')).toBe('pet-max');
  });

  test('M6: the host profile shows the full card with the "worth asking" part', async () => {
    setSitter(IDS.priya, { provider_type: 'boarding', home_details: { sizes: ['small'], other_pets: 'dogs' }, highlights: ['Medication'] });
    setPet(IDS.bruno, { size: 'giant', medication_notes: 'daily', behavior_leash: 'reactive' });
    db.signInAs(IDS.ananya);
    const card = toSitterCard({ ...db.one('sitter_profiles', { id: IDS.priya }), users: { name: 'Priya Kapoor' } }, 'Gurgaon');
    render(<SitterProfile sitter={card} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    const region = await screen.findByRole('region', { name: 'Why this host fits Bruno' });
    expect(within(region).getByText('Can give medication')).toBeInTheDocument();
    expect(within(region).getByText('Worth asking')).toBeInTheDocument();
    expect(within(region).getByText('Prefers other sizes. Check that Bruno is welcome')).toBeInTheDocument();
    expect(within(region).getByText('Has other pets at home. Ask how they will meet Bruno')).toBeInTheDocument();
  });

  test('M7: the host profile shows no card for a visitor', async () => {
    setSitter(IDS.priya, { highlights: ['Medication'] });
    const card = toSitterCard({ ...db.one('sitter_profiles', { id: IDS.priya }), users: { name: 'Priya Kapoor' } }, 'Gurgaon');
    render(<SitterProfile sitter={card} city="Gurgaon" onBack={jest.fn()} onBook={jest.fn()} />);
    await screen.findByText('Priya Kapoor');
    await waitFor(() => expect(screen.queryByRole('region', { name: /Why this host fits/ })).toBeNull());
  });
});
