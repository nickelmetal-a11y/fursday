// Care level, "take a tour" and "Refer & earn" entry points on the two home screens:
// parent Home and host Jobs, run through the real <App/>.
import React from 'react';
import { render, screen, fireEvent, waitFor, configure } from '@testing-library/react';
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

configure({ asyncUtilTimeout: 8000 });
const SLOW = { timeout: 8000 };

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  window.history.replaceState(null, '', '/');
  window.alert = jest.fn();
  window.confirm = jest.fn(() => true);
});

async function openHome(userId) {
  db.signInAs(userId);
  render(<App />);
  await screen.findByText('Top hosts near you', {}, SLOW);
}

async function openJobs(userId) {
  await openHome(userId);
  fireEvent.click(await screen.findByRole('button', { name: /^Switch to host mode/ }, SLOW));
  await screen.findByRole('button', { name: /^New \(/ }, SLOW);
}

describe('parent Home', () => {
  test('shows the care level, a tour invitation and a Refer & earn card that opens the referral screen', async () => {
    await openHome(IDS.ananya);
    expect(await screen.findByRole('button', { name: /^Care level:/ }, SLOW)).toBeInTheDocument();
    expect(screen.getByText('New here? Take a one-minute tour')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Refer & earn'));
    expect(await screen.findByText('Your code', {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText('Top hosts near you')).toBeNull();
  });

  test('"Not now" hides the tour invitation and remembers the choice on this device', async () => {
    await openHome(IDS.ananya);
    fireEvent.click(screen.getByText('Not now'));
    expect(screen.queryByText('New here? Take a one-minute tour')).toBeNull();
    await waitFor(() => expect(Object.keys(localStorage).some(k => k.startsWith('fursday_tour_parent_'))).toBe(true));
  });
});

describe('host Jobs', () => {
  test('shows the care level, a tour invitation and a Refer & earn card that opens the referral screen', async () => {
    await openJobs(IDS.priyaUser);
    expect(await screen.findByRole('button', { name: /^Care level:/ }, SLOW)).toBeInTheDocument();
    expect(screen.getByText('New here? Take a one-minute tour')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Refer & earn'));
    expect(await screen.findByText('Your code', {}, SLOW)).toBeInTheDocument();
  });

  test('the host tour opens with host steps', async () => {
    await openJobs(IDS.priyaUser);
    fireEvent.click(screen.getByText('Start tour'));
    expect(await screen.findByText('Your Jobs screen')).toBeInTheDocument();
  });
});
