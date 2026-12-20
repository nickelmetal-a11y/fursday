// Optional password sign-in for everyone: set it in Account, use it on the sign-in screen, forgot it falls back to the email code.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import SettingsScreen from '../SettingsScreen';
import LoginScreen from '../LoginScreen';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));

beforeEach(() => {
  db.reset(buildSeed());
  window.alert = jest.fn();
  window.confirm = jest.fn(() => true);
});

const openPasswordRow = async () => {
  db.signInAs(IDS.ananya);
  render(<SettingsScreen onBack={jest.fn()} city="Gurgaon" userName="Ananya Sharma" onNav={jest.fn()} />);
  await screen.findByText('Manage your account');
  fireEvent.click(await screen.findByRole('button', { name: /Password for sign-in/ }));
};
const fill = (a, b) => {
  fireEvent.change(screen.getByLabelText('New password (8 or more characters)'), { target: { value: a } });
  fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: b } });
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
};

describe('set a password in Account', () => {
  test('PW1: a short password and two different passwords are refused before anything is sent', async () => {
    await openPasswordRow();
    fill('short', 'short');
    expect(await screen.findByText('Use at least 8 characters.')).toBeInTheDocument();
    fill('longenough1', 'different22');
    expect(await screen.findByText('The two passwords do not match.')).toBeInTheDocument();
  });

  test('PW2: a good password is saved and the form closes', async () => {
    await openPasswordRow();
    fill('longenough1', 'longenough1');
    expect(await screen.findByText('Password saved. Next time you can sign in with it.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Type it again')).toBeNull();
  });

  test('PW3: when the session is too old the person is told to sign in again with the email code', async () => {
    await openPasswordRow();
    fill('stale-password-1', 'stale-password-1');
    expect(await screen.findByText(/sign out and sign in again with the email code/)).toBeInTheDocument();
  });
});

describe('sign in with a password', () => {
  test('PW4: the password option is offered to everyone and "forgot it" goes back to the email code', async () => {
    db.signInAs(null);
    render(<LoginScreen onLogin={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Have a password? Sign in with it' }));
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot it? Use the email code instead' }));
    await waitFor(() => expect(screen.queryByLabelText('Password')).toBeNull());
    expect(screen.getByRole('button', { name: 'Have a password? Sign in with it' })).toBeInTheDocument();
  });
});
