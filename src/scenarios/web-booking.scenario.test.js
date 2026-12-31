// Computer-sized screens: booking shows a summary beside the form, payment has a sticky pay panel,
// chat sits in a centred panel. Phones keep the app layout (no summary, fixed bottom pay bar).
import React from 'react';
import { render, screen, fireEvent, configure } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import BookingFlow from '../BookingFlow';
import PaymentScreen from '../PaymentScreen';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../paymentsClient', () => require('../testing/fakePayments'));
jest.mock('../geolocationService', () => ({
  checkLocationRestriction: () => Promise.resolve({ allowed: true, ip: '127.0.0.1' }),
  getLocationRestrictedMessage: () => 'Coming soon to your area',
}));

configure({ asyncUtilTimeout: 8000 });
const SLOW = { timeout: 8000 };

const realMatchMedia = window.matchMedia;
const setWide = (on) => {
  window.matchMedia = (q) => ({ matches: on && /min-width:\s*960px/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} });
};

const ORDER = { amount: 40000, mode: 'simulated', booking_ref: 'FUR-P' };
const host = { id: IDS.priya, name: 'Priya Kapoor', area: 'Sector 45' };

beforeEach(() => { localStorage.clear(); db.reset(buildSeed()); db.signInAs(IDS.ananya); });
afterEach(() => { window.matchMedia = realMatchMedia; });

describe('Website: booking and payment on a computer', () => {
  test('B1: the booking form has a summary beside it that follows the choices', async () => {
    setWide(true);
    render(<BookingFlow sitter={host} city="Gurgaon" onBack={() => {}} />);
    await screen.findByText('Request a walker', {}, SLOW);
    const rail = document.querySelector('.fw-book-rail');
    expect(rail).not.toBeNull();
    expect(document.querySelector('.fw-book-grid')).not.toBeNull();
    expect(rail).toHaveTextContent('Priya Kapoor');
    expect(rail).toHaveTextContent('Sector 45');
    expect(rail).not.toHaveTextContent('Service');
    fireEvent.click(screen.getByText('Request a walker'));
    expect(document.querySelector('.fw-book-rail')).toHaveTextContent('Service');
  });

  test('B2: on a phone there is no summary rail', async () => {
    setWide(false);
    render(<BookingFlow sitter={host} city="Gurgaon" onBack={() => {}} />);
    await screen.findByText('Request a walker', {}, SLOW);
    expect(document.querySelector('.fw-book-rail')).toBeNull();
  });

  test('P1: payment has a pay panel beside the summary on a computer, and no fixed bottom bar', async () => {
    setWide(true);
    render(<PaymentScreen onBack={jest.fn()} onSuccess={jest.fn()} order={ORDER} booking={{ id: 'bk-unpaid', amount: 40000, service: 'Walk', ref: 'FUR-P1', sitterName: 'Priya Kapoor' }} />);
    await screen.findByRole('button', { name: /Pay Rs\.400|Pay/ }, SLOW);
    const side = document.querySelector('.fw-pay-side');
    expect(side).not.toBeNull();
    expect(side.querySelector('button')).not.toBeNull();
    expect(document.querySelector('div[style*="position: fixed"][style*="bottom: 0"]')).toBeNull();
  });

  test('P2: on a phone the pay button stays in the fixed bottom bar', async () => {
    setWide(false);
    render(<PaymentScreen onBack={jest.fn()} onSuccess={jest.fn()} order={ORDER} booking={{ id: 'bk-unpaid', amount: 40000, service: 'Walk', ref: 'FUR-P2', sitterName: 'Priya Kapoor' }} />);
    await screen.findByRole('button', { name: /Pay/ }, SLOW);
    expect(document.querySelector('.fw-pay-side')).toBeNull();
    expect(document.querySelector('div[style*="position: fixed"][style*="bottom: 0"]')).not.toBeNull();
  });
});
