// Tapping a notification opens the screen it is about, for parents and sitters.
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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
const notify = (userId, type, title) => db.insert('notifications', { user_id: userId, type, title, body: '', read: false, sent_at: new Date().toISOString() });

async function openApp(userId) {
  db.signInAs(userId);
  render(<App />);
  await screen.findByRole('navigation', { name: 'Main' }, SLOW);
}

async function tapNotification(title) {
  fireEvent.click(screen.getAllByRole('button', { name: 'Notifications' })[0]);
  fireEvent.click(await screen.findByRole('button', { name: new RegExp('^Open: ' + title) }, SLOW));
}

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  window.alert = jest.fn();
});

afterEach(cleanup);

test('a sitter tapping "New request near you" lands on the Nearby requests tab', async () => {
  notify(IDS.priyaUser, 'broadcast_request', 'New request near you');
  await openApp(IDS.priyaUser);
  fireEvent.click(await screen.findByText('Switch to sitter mode', {}, SLOW));
  await screen.findByRole('button', { name: /^Open requests \(\d+\)$/ }, SLOW);
  await tapNotification('New request near you');
  expect(await screen.findByRole('button', { name: /^Open requests/, pressed: true }, SLOW)).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
}, 30000);

test('a sitter tapping a sitter notification from the parent Home switches into sitter mode', async () => {
  notify(IDS.priyaUser, 'booking_request', 'New booking request');
  await openApp(IDS.priyaUser);
  await screen.findByText('Switch to sitter mode', {}, SLOW);
  await tapNotification('New booking request');
  expect(await screen.findByRole('button', { name: /^New \(\d+\)$/, pressed: true }, SLOW)).toBeInTheDocument();
}, 30000);

test('a parent tapping "Sitter accepted" lands on Bookings', async () => {
  notify(IDS.ananya, 'booking_accepted', 'Priya accepted your walk');
  await openApp(IDS.ananya);
  await tapNotification('Priya accepted your walk');
  expect(await screen.findByText('My Bookings', {}, SLOW)).toBeInTheDocument();
}, 30000);

test('a notification with nowhere to go only marks itself read', async () => {
  const n = notify(IDS.ananya, 'referral_bonus_applied', 'Referral credit added');
  await openApp(IDS.ananya);
  fireEvent.click(screen.getAllByRole('button', { name: 'Notifications' })[0]);
  fireEvent.click(await screen.findByRole('button', { name: /^Mark as read: Referral credit added/ }, SLOW));
  await screen.findByRole('dialog', { name: 'Notifications' });
  await new Promise(r => setTimeout(r, 50));
  expect(db.one('notifications', { id: n.id }).read).toBe(true);
}, 30000);
