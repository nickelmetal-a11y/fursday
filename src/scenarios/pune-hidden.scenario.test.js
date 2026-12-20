// Pune is manual-only for now: it is in the city picker, but GPS never switches
// to it, and a person in Pune is never told the app is "not in service" there.
// They start on Delhi NCR and can pick Pune themselves.
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import App from '../App';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));
jest.mock('../geolocationService', () => ({
  checkLocationRestriction: () => Promise.resolve({ allowed: true, ip: '127.0.0.1' }),
  getLocationRestrictedMessage: () => 'Coming soon to your area',
}));

const SLOW = { timeout: 8000 };
const PUNE_GPS = { latitude: 18.5204, longitude: 73.8567 };
const MUMBAI_GPS = { latitude: 19.07, longitude: 72.87 };

const setGps = (coords) => Object.defineProperty(navigator, 'geolocation', {
  value: { getCurrentPosition: (ok) => ok({ coords }) },
  writable: true, configurable: true,
});

async function openApp() {
  cleanup();
  db.signInAs(IDS.meera);
  render(<App />);
  await screen.findByRole('navigation', { name: 'Main' }, SLOW);
}

beforeEach(() => { db.reset(buildSeed()); window.localStorage.clear(); });

test('H1: a person whose GPS is in Pune sees the normal app, with no "coming to your city" notice', async () => {
  setGps(PUNE_GPS);
  await openApp();
  expect(screen.queryByText('Coming to your city soon!')).toBeNull();
  expect(screen.getByRole('button', { name: /Delhi NCR/ })).toBeInTheDocument();
  expect(window.localStorage.getItem('fursday_city')).not.toBe('Pune');
});

test('H2: someone who picked Pune by hand stays on Pune', async () => {
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (ok, fail) => fail({ code: 1 }) }, writable: true, configurable: true });
  window.localStorage.setItem('fursday_city', 'Pune');
  window.localStorage.setItem('fursday_city_manual', '1');
  await openApp();
  expect(screen.getByRole('button', { name: /Pune/ })).toBeInTheDocument();
});

test('H3: the city picker offers Delhi NCR and Pune, and picking Pune switches to it', async () => {
  setGps(PUNE_GPS);
  await openApp();
  fireEvent.click(screen.getByRole('button', { name: /Delhi NCR/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Where do you need care?' });
  expect(within(sheet).getByText('Delhi NCR')).toBeInTheDocument();
  fireEvent.click(within(sheet).getByText('Pune'));
  await waitFor(() => expect(screen.getByRole('button', { name: /Pune/ })).toBeInTheDocument());
  expect(window.localStorage.getItem('fursday_city')).toBe('Pune');
});

test('H4: a place outside every city (Mumbai) still gets the soft notice, and it names Delhi NCR only', async () => {
  setGps(MUMBAI_GPS);
  cleanup();
  db.signInAs(IDS.meera);
  render(<App />);
  expect(await screen.findByText('Coming to your city soon!', {}, SLOW)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Fursday is in Delhi NCR. Expanding fast!')).toBeInTheDocument());
});
