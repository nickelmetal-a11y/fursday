import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import InstallPrompt, { InstallLink, resetInstallPrompt } from './InstallPrompt';

const UA = window.navigator.userAgent;

function offerInstall(outcome = 'accepted') {
  const ev = new Event('beforeinstallprompt', { cancelable: true });
  ev.prompt = jest.fn(() => Promise.resolve());
  ev.userChoice = Promise.resolve({ outcome });
  act(() => { window.dispatchEvent(ev); });
  return ev;
}

function setUserAgent(value) {
  Object.defineProperty(window.navigator, 'userAgent', { value, configurable: true });
}

afterEach(() => {
  resetInstallPrompt();
  setUserAgent(UA);
  delete window.matchMedia;
});

describe('InstallPrompt: open the app or stay on the website', () => {
  test('I1: shows nothing when the browser cannot install the app', () => {
    const { container } = render(<InstallPrompt />);
    expect(container).toBeEmptyDOMElement();
  });

  test('I2: when the browser offers install, the card shows both choices and Install opens the browser prompt', async () => {
    render(<InstallPrompt />);
    const ev = offerInstall('accepted');
    expect(await screen.findByText('Get the Fursday app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stay on website' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Install app' }));
    await waitFor(() => expect(ev.prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Get the Fursday app')).not.toBeInTheDocument());
  });

  test('I3: Stay on website hides the card and it stays hidden on the next visit', async () => {
    const first = render(<InstallPrompt />);
    offerInstall();
    fireEvent.click(await screen.findByRole('button', { name: 'Stay on website' }));
    expect(screen.queryByText('Get the Fursday app')).not.toBeInTheDocument();
    first.unmount();
    resetInstallPrompt();
    render(<InstallPrompt />);
    offerInstall();
    expect(screen.queryByText('Get the Fursday app')).not.toBeInTheDocument();
  });

  test('I4: a declined browser prompt is remembered like Stay on website', async () => {
    render(<InstallPrompt />);
    offerInstall('dismissed');
    fireEvent.click(await screen.findByRole('button', { name: 'Install app' }));
    await waitFor(() => expect(screen.queryByText('Get the Fursday app')).not.toBeInTheDocument());
    expect(localStorage.getItem('fursday_install_later')).toBeTruthy();
  });

  test('I5: on an iPhone the card explains Add to Home Screen', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1');
    render(<InstallPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'How to install' }));
    expect(screen.getByRole('status')).toHaveTextContent('Add to Home Screen');
  });

  test('I6: nothing shows once the app is already open from the home screen', () => {
    window.matchMedia = (q) => ({ matches: q.includes('standalone'), addEventListener() {}, removeEventListener() {} });
    const { container } = render(<InstallPrompt />);
    offerInstall();
    expect(container).toBeEmptyDOMElement();
  });

  test('I8: on a computer the top bar gets a quiet Install app link while the browser can install, and it opens the browser prompt', async () => {
    window.matchMedia = (q) => ({ matches: q.includes('min-width: 960px'), addEventListener() {}, removeEventListener() {} });
    const { container } = render(<InstallLink />);
    expect(container).toBeEmptyDOMElement();
    const ev = offerInstall('accepted');
    fireEvent.click(await screen.findByRole('button', { name: /Install app/ }));
    await waitFor(() => expect(ev.prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  test('I7: nothing shows on a computer-width screen', () => {
    window.matchMedia = (q) => ({ matches: q.includes('min-width: 960px'), addEventListener() {}, removeEventListener() {} });
    const { container } = render(<InstallPrompt />);
    offerInstall();
    expect(container).toBeEmptyDOMElement();
  });
});
