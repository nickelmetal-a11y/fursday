import React from 'react';
import { render, act } from '@testing-library/react';
import useTabUrl, { tabFromPath, TAB_PATHS } from './useTabUrl';

function Harness(props) { useTabUrl(props); return null; }
const base = { ready: true, isGuest: false, isHost: false };

describe('web addresses for the main tabs', () => {
  test('U1: every tab has its own address and the address maps back to the tab', () => {
    Object.entries(TAB_PATHS).forEach(([tab, path]) => expect(tabFromPath(path)).toBe(tab));
    expect(tabFromPath('/find/')).toBe('explore');
    expect(tabFromPath('/s/some-host')).toBeNull();
    expect(tabFromPath('/terms')).toBeNull();
  });

  test('U2: changing tab adds a history entry with the new address', () => {
    window.history.replaceState(null, '', '/');
    const go = jest.fn();
    const { rerender } = render(<Harness {...base} tab="home" go={go} />);
    rerender(<Harness {...base} tab="explore" go={go} />);
    expect(window.location.pathname).toBe('/find');
    rerender(<Harness {...base} tab="bookings" go={go} />);
    expect(window.location.pathname).toBe('/bookings');
    expect(go).not.toHaveBeenCalled();
  });

  test('U3: the browser Back button opens the earlier tab', () => {
    window.history.replaceState(null, '', '/');
    const go = jest.fn();
    render(<Harness {...base} tab="explore" go={go} />);
    window.history.replaceState(null, '', '/pets');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(go).toHaveBeenCalledWith('pets');
  });

  test('U4: opening a tab address (a refresh or shared link) opens that tab and keeps the address', () => {
    window.history.replaceState(null, '', '/find?src=wa-test');
    const go = jest.fn();
    render(<Harness {...base} tab="home" go={go} />);
    expect(go).toHaveBeenCalledWith('explore');
    expect(window.location.pathname).toBe('/find');
    expect(window.location.search).toBe('?src=wa-test');
  });

  test('U5: a visitor cannot open My bookings by address (sent to the front page)', () => {
    window.history.replaceState(null, '', '/bookings');
    const go = jest.fn();
    render(<Harness {...base} isGuest tab="home" go={go} />);
    expect(go).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');
  });

  test('U6: host addresses work only for a host, and parents never land on them', () => {
    window.history.replaceState(null, '', '/host/earnings');
    const goHost = jest.fn();
    render(<Harness {...base} isHost tab="host-jobs" go={goHost} />);
    expect(goHost).toHaveBeenCalledWith('host-earnings');

    window.history.replaceState(null, '', '/host/earnings');
    const goParent = jest.fn();
    render(<Harness {...base} tab="home" go={goParent} />);
    expect(goParent).not.toHaveBeenCalled();
  });

  test('U10: a parent who opens a host address is sent to the front page after a short wait', () => {
    jest.useFakeTimers();
    try {
      window.history.replaceState(null, '', '/host/earnings');
      render(<Harness {...base} tab="home" go={jest.fn()} />);
      act(() => { jest.advanceTimersByTime(3100); });
      expect(window.location.pathname).toBe('/');
    } finally { jest.useRealTimers(); }
  });

  test('U9: a host address waits for host mode to switch on, then opens that tab', () => {
    window.history.replaceState(null, '', '/host/earnings');
    const go = jest.fn();
    const { rerender } = render(<Harness {...base} tab="home" go={go} />);
    expect(go).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/host/earnings');
    rerender(<Harness {...base} isHost tab="host-jobs" go={go} />);
    expect(go).toHaveBeenCalledWith('host-earnings');
    expect(window.location.pathname).toBe('/host/earnings');
  });

  test('U7: screens without a tab (booking, a profile) leave the address alone, and share links are kept', () => {
    window.history.replaceState(null, '', '/find');
    render(<Harness {...base} tab={null} go={jest.fn()} />);
    expect(window.location.pathname).toBe('/find');
    window.history.replaceState(null, '', '/s/priya-dlf');
    render(<Harness {...base} tab="home" go={jest.fn()} />);
    expect(window.location.pathname).toBe('/s/priya-dlf');
  });

  test('U8: nothing happens until the app has finished loading', () => {
    window.history.replaceState(null, '', '/');
    const go = jest.fn();
    render(<Harness {...base} ready={false} tab="explore" go={go} />);
    expect(window.location.pathname).toBe('/');
  });
});
