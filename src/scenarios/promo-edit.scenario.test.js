import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import AdminPromotions from '../AdminPromotions';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

const future = new Date(Date.now() + 30 * 86400000).toISOString();

beforeEach(() => {
  db.reset(buildSeed());
  db.table('promo_codes').length = 0;
  db.insert('promo_codes', { code: 'WELCOME100', discount_percent: 0, discount_amount: 100, max_discount_amount: null, min_booking_amount: 300, max_uses: 100, times_used: 4, valid_until: future, status: 'active', description: 'on your first booking', featured_home: true });
  db.insert('promo_codes', { code: 'DIWALI20', discount_percent: 20, discount_amount: null, max_discount_amount: 200, min_booking_amount: 0, max_uses: null, times_used: 0, valid_until: future, status: 'active', description: null, featured_home: false });
  db.signInAs(IDS.admin);
});

const promo = (code) => db.one('promo_codes', { code });

test('E1: Edit fills the form with the saved values and keeps the code fixed', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit WELCOME100' }));
  expect(screen.getByText('Edit promotion')).toBeInTheDocument();
  expect(screen.getByLabelText('Code')).toHaveValue('WELCOME100');
  expect(screen.getByLabelText('Code')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Discount amount (Rs.)')).toHaveValue(100);
  expect(screen.getByLabelText('Minimum booking amount (Rs., optional)')).toHaveValue(300);
  expect(screen.getByLabelText('Max total uses (optional)')).toHaveValue(100);
  expect(screen.getByLabelText('Banner text (shown to users, optional)')).toHaveValue('on your first booking');
});

test('E2: saving changes updates the same promo and does not create another', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit WELCOME100' }));
  fireEvent.change(screen.getByLabelText('Discount amount (Rs.)'), { target: { value: '75' } });
  fireEvent.change(screen.getByLabelText('Banner text (shown to users, optional)'), { target: { value: 'for new members' } });
  fireEvent.change(screen.getByLabelText('Max total uses (optional)'), { target: { value: '250' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  await waitFor(() => expect(promo('WELCOME100').discount_amount).toBe(75));
  expect(promo('WELCOME100')).toMatchObject({ description: 'for new members', max_uses: 250, times_used: 4, status: 'active', featured_home: true });
  expect(db.table('promo_codes')).toHaveLength(2);
  expect(await screen.findByText('WELCOME100 updated')).toBeInTheDocument();
  expect(screen.queryByText('Edit promotion')).toBeNull();
});

test('E3: switching a flat promo to a percent promo clears the flat amount', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit WELCOME100' }));
  fireEvent.click(screen.getByRole('button', { name: '% off' }));
  fireEvent.change(screen.getByLabelText('Discount percent (%)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(promo('WELCOME100').discount_percent).toBe(10));
  expect(promo('WELCOME100').discount_amount).toBeNull();
});

test('E4: max uses cannot be set below the uses already made', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit WELCOME100' }));
  fireEvent.change(screen.getByLabelText('Max total uses (optional)'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Max uses cannot be below the 4 already used')).toBeInTheDocument();
  expect(promo('WELCOME100').max_uses).toBe(100);
});

test('E5: featuring a different promo on the home page replaces the old one', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit DIWALI20' }));
  fireEvent.click(screen.getByLabelText(/Show on home page banner/));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(promo('DIWALI20').featured_home).toBe(true));
  expect(promo('WELCOME100').featured_home).toBe(false);
});

test('E6: Cancel closes the form without saving, and New promotion starts blank', async () => {
  render(<AdminPromotions />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit WELCOME100' }));
  fireEvent.change(screen.getByLabelText('Discount amount (Rs.)'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(promo('WELCOME100').discount_amount).toBe(100);
  fireEvent.click(screen.getByRole('button', { name: '+ New promotion' }));
  expect(screen.getByLabelText('Code')).toHaveValue('');
  expect(screen.getByLabelText('Code')).not.toHaveAttribute('readonly');
});
