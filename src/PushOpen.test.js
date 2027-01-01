// Tapping a push alert opens the screen it belongs to.
import React from 'react';
import { render, waitFor, act } from '@testing-library/react';

const mockRows = {};
const mockUpdates = [];
jest.mock('./supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (c, id) => ({ maybeSingle: async () => ({ data: mockRows[id] || null }) }) }),
      update: (patch) => ({ eq: async (c, id) => { mockUpdates.push({ id, patch }); return { error: null }; } }),
    }),
  },
}));

const PushOpen = require('./PushOpen').default;

const row = (extra) => ({ id: 'n1', user_id: 'u1', type: 'booking_request', read: false, ...extra });

beforeEach(() => { Object.keys(mockRows).forEach(k => delete mockRows[k]); mockUpdates.length = 0; });
afterEach(() => { delete navigator.serviceWorker; window.history.replaceState(null, '', '/'); });

test('a closed app started by the alert (?n=id) opens that screen, cleans the address and marks it read', async () => {
  mockRows.n1 = row();
  window.history.replaceState(null, '', '/host/jobs?n=n1&src=wa');
  const opened = jest.fn();
  const onOpen = jest.fn(() => opened);
  render(<PushOpen userId="u1" onOpen={onOpen} />);
  await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
  expect(onOpen).toHaveBeenCalledWith(mockRows.n1);
  expect(window.location.search).toBe('?src=wa');
  expect(mockUpdates).toEqual([{ id: 'n1', patch: { read: true } }]);
});

test("someone else's notification is ignored", async () => {
  mockRows.n1 = row({ user_id: 'u2' });
  window.history.replaceState(null, '', '/?n=n1');
  const onOpen = jest.fn(() => jest.fn());
  render(<PushOpen userId="u1" onOpen={onOpen} />);
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(onOpen).not.toHaveBeenCalled();
});

test('the link may not be known at first (host status still loading): it is retried', async () => {
  mockRows.n1 = row();
  window.history.replaceState(null, '', '/?n=n1');
  const opened = jest.fn();
  const { rerender } = render(<PushOpen userId="u1" onOpen={() => null} />);
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(opened).not.toHaveBeenCalled();
  rerender(<PushOpen userId="u1" onOpen={() => opened} />);
  await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
});

test('an open app is told by the service worker which alert was tapped', async () => {
  mockRows.n9 = row({ id: 'n9', type: 'booking_confirmed' });
  let listener;
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: (t, fn) => { listener = fn; }, removeEventListener: () => {} } });
  const opened = jest.fn();
  render(<PushOpen userId="u1" onOpen={() => opened} />);
  await act(async () => { listener({ data: { type: 'fursday-notification', notification_id: 'n9' } }); });
  await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
});
