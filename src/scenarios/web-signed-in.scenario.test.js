// Computer-sized screens: the signed-in parent pages and the host pages use a wider page with
// two columns (Home, Bookings, My pets, Account, host Jobs / Earnings / Profile). Phones keep the app layout.
import React from 'react';
import { render, screen, fireEvent, waitFor, within, configure } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import App from '../App';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));
jest.mock('../compressImage', () => ({ compressImage: (file) => Promise.resolve(file) }));
jest.mock('../geolocationService', () => ({
  checkLocationRestriction: () => Promise.resolve({ allowed: true, ip: '127.0.0.1' }),
  getLocationRestrictedMessage: () => 'Coming soon to your area',
}));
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

configure({ asyncUtilTimeout: 8000 });
const SLOW = { timeout: 8000 };

const realMatchMedia = window.matchMedia;
const setWide = (on) => {
  window.matchMedia = (q) => ({ matches: on && /min-width:\s*960px/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} });
};

beforeEach(() => { localStorage.clear(); window.history.replaceState(null, '', '/'); db.reset(buildSeed()); });
afterEach(() => { window.matchMedia = realMatchMedia; });

async function open(userId, role) {
  if (role) localStorage.setItem('fursday_role_' + userId, role);
  db.signInAs(userId);
  render(<App />);
}
const go = (name) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Main menu' })).getByRole('button', { name }));

describe('Website: signed-in parent pages on a computer', () => {
  test('S1: Home puts services and hosts in the main column and offers in a side column', async () => {
    setWide(true);
    await open(IDS.ananya);
    await screen.findByText('Top hosts near you', {}, SLOW);
    const grid = document.querySelector('.fw-home-grid');
    expect(grid).not.toBeNull();
    expect(within(grid.querySelector('.fw-main')).getByText('Book a service')).toBeInTheDocument();
    expect(within(grid.querySelector('.fw-main')).getByText('Top hosts near you')).toBeInTheDocument();
    expect(within(grid.querySelector('.fw-rail')).getByText('Refer & earn')).toBeInTheDocument();
    expect(document.documentElement.classList.contains('fw-wide')).toBe(true);
  });

  test('S2: Bookings shows the cards in a two-column grid', async () => {
    setWide(true);
    await open(IDS.ananya);
    await screen.findByText('Top hosts near you', {}, SLOW);
    go('Bookings');
    await waitFor(() => expect(screen.queryByText('Loading your bookings...')).toBeNull(), SLOW);
    const grid = document.querySelector('.fw-cols2');
    expect(grid).not.toBeNull();
    expect(document.querySelector('.fw-tabpage')).not.toBeNull();
    expect(grid.children.length).toBeGreaterThan(0);
  });

  test('S3: My pets has the profile and account on the left and the pets on the right', async () => {
    setWide(true);
    await open(IDS.ananya);
    await screen.findByText('Top hosts near you', {}, SLOW);
    go('My Pets');
    const col = await waitFor(() => { const c = document.querySelector('.fw-pets-col'); expect(c).not.toBeNull(); return c; }, SLOW);
    expect(within(col).getByText('My Pets')).toBeInTheDocument();
    expect(within(col).getByText('Bruno')).toBeInTheDocument();
    expect(within(document.querySelector('.fw-pets-grid')).getByText('Sign out')).toBeInTheDocument();
  });

  test('S4: Account lays its cards out in two columns', async () => {
    setWide(true);
    await open(IDS.ananya);
    await screen.findByText('Top hosts near you', {}, SLOW);
    go('Account');
    await waitFor(() => expect(document.querySelector('.fw-masonry')).not.toBeNull(), SLOW);
    expect(within(document.querySelector('.fw-masonry')).getByText('Sign out')).toBeInTheDocument();
  });

  test('S5: a phone keeps the single-column app layout', async () => {
    setWide(false);
    await open(IDS.ananya);
    await screen.findByText('Top hosts near you', {}, SLOW);
    expect(document.querySelector('.fw-home-grid')).toBeNull();
    expect(document.documentElement.classList.contains('fw-wide')).toBe(false);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });
});

describe('Website: host pages on a computer', () => {
  test('H1: Jobs keeps requests in the main column and tools in a side column', async () => {
    setWide(true);
    await open(IDS.priyaUser, 'host');
    await screen.findByRole('button', { name: /^New \(/ }, SLOW);
    const grid = document.querySelector('.fw-jobs-grid');
    expect(grid).not.toBeNull();
    expect(within(grid.querySelector('.fw-jobs-main')).getByRole('button', { name: /^New \(/ })).toBeInTheDocument();
    expect(within(grid.querySelector('.fw-side')).getByText('Refer & earn')).toBeInTheDocument();
  });

  test('H2: Earnings lays its cards out in two columns', async () => {
    setWide(true);
    await open(IDS.priyaUser, 'host');
    await screen.findByRole('button', { name: /^New \(/ }, SLOW);
    go('Earnings');
    await waitFor(() => expect(document.querySelector('.fw-masonry')).not.toBeNull(), SLOW);
    expect(await within(document.querySelector('.fw-masonry')).findByText('Earnings per booking', {}, SLOW)).toBeInTheDocument();
  });

  test('H3: Profile has its sections as a side menu with the form beside it', async () => {
    setWide(true);
    await open(IDS.priyaUser, 'host');
    await screen.findByRole('button', { name: /^New \(/ }, SLOW);
    go('Profile');
    await waitFor(() => expect(document.querySelector('.fw-edit-grid')).not.toBeNull(), SLOW);
    const tabs = document.querySelector('.fw-edit-tabs');
    expect(within(tabs).getByRole('button', { name: 'Services' })).toBeInTheDocument();
    fireEvent.click(within(tabs).getByRole('button', { name: 'Payout' }));
    expect(within(document.querySelector('.fw-edit-body')).getAllByText(/UPI/i).length).toBeGreaterThan(0);
  });

  test('H4: a phone keeps the single-column host layout', async () => {
    setWide(false);
    await open(IDS.priyaUser, 'host');
    await screen.findByRole('button', { name: /^New \(/ }, SLOW);
    expect(screen.getByRole('button', { name: /^New \(/ })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('fw-wide')).toBe(false);
  });
});
