// One phone number, one account (migration 050). Spacing, +91 and a leading 0 do not
// make a number different, and the app says so before the person types more.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db, supabase } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import { phoneAvailable, isPhoneTaken } from '../phoneCheck';
import { saveMyProfile } from '../saveMyProfile';
import SettingsScreen from '../SettingsScreen';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

beforeEach(() => { db.reset(buildSeed()); db.signInAs(IDS.ananya); });

test('P1: a number used by another account is not available, in any spelling', async () => {
  expect(await phoneAvailable('+91 98100 00002')).toBe(false);
  expect(await phoneAvailable('09810000002')).toBe(false);
  expect(await phoneAvailable('9810000002')).toBe(false);
  expect(await phoneAvailable('9810000099')).toBe(true);
});

test('P2: your own number is still available to you', async () => {
  expect(await phoneAvailable('+919810000001')).toBe(true);
});

test('P3: saving a taken number is refused by the database, and a free one is saved', async () => {
  const taken = await saveMyProfile(IDS.ananya, { phone: '+919810000002' }, 'ananya@test.example');
  expect(isPhoneTaken(taken.error)).toBe(true);
  expect(db.one('users', { id: IDS.ananya }).phone).toBe('9810000001');

  const free = await saveMyProfile(IDS.ananya, { phone: '+919810000077' }, 'ananya@test.example');
  expect(free.error).toBeNull();
  expect(db.one('users', { id: IDS.ananya }).phone).toBe('+919810000077');
});

test('P4: Settings tells the person the number is already used and keeps the old one', async () => {
  render(<SettingsScreen onBack={jest.fn()} city="Gurgaon" userName="Ananya Sharma" onNav={jest.fn()} />);
  await screen.findByText('Manage your account');
  fireEvent.click(screen.getByText('Edit profile'));
  fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+91 98100 00002' } });
  fireEvent.click(screen.getByText('Save'));
  expect(await screen.findByText(/already used by another Fursday account/i)).toBeInTheDocument();
  await waitFor(() => expect(db.one('users', { id: IDS.ananya }).phone).toBe('9810000001'));
});

test('P5: an update that does not touch the phone is never blocked', async () => {
  const { error } = await supabase.from('users').update({ name: 'Ananya S.' }).eq('id', IDS.ananya);
  expect(error).toBeNull();
});
