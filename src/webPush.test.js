// Turning on browser alerts: what happens on each kind of device, and what is
// saved. The browser's own push pieces are faked; the server side is in
// notifyApi.test.js.
const mockSaved = [];
const mockRemoved = [];
let mockRpcError = null;
jest.mock('./supabase', () => ({
  supabase: {
    rpc: async (name, args) => { mockSaved.push({ name, args }); return { error: mockRpcError }; },
    from: () => ({ delete: () => ({ eq: async (col, val) => { mockRemoved.push({ col, val }); return { error: null }; } }) }),
  },
}));

const { enableWebPush, disableWebPush, webPushActive, webPushSupported, needsHomeScreen } = require('./webPush');

const KEY = 'BAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8wMTIzNDU2Nzg5Ojs8PT4_QEFCQ0RFRkdISUpLTE1OT1BRUlNUVVZXWFlaW1xdXl9gYWJjZA';
const ORIGINAL = {};

function fakeBrowser({ permission = 'default', asked = 'granted', existing = null, ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120', standalone = false } = {}) {
  const subscription = existing || {
    endpoint: 'https://push.example/abc',
    getKey: (n) => new Uint8Array(n === 'p256dh' ? [1, 2, 3] : [4, 5, 6]).buffer,
    unsubscribe: jest.fn(async () => true),
  };
  const subscribe = jest.fn(async () => subscription);
  const unsubscribe = subscription.unsubscribe;
  const reg = { pushManager: { getSubscription: async () => existing, subscribe } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => reg, getRegistration: async () => reg, ready: Promise.resolve(reg) } });
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua });
  window.PushManager = function PushManager() {};
  window.Notification = { permission, requestPermission: jest.fn(async () => asked) };
  window.matchMedia = () => ({ matches: standalone });
  global.fetch = async () => ({ json: async () => ({ key: KEY }) });
  return { subscribe, unsubscribe, subscription };
}

beforeAll(() => { ORIGINAL.ua = navigator.userAgent; ORIGINAL.matchMedia = window.matchMedia; });
beforeEach(() => { mockSaved.length = 0; mockRemoved.length = 0; mockRpcError = null; });
afterEach(() => {
  delete navigator.serviceWorker; delete window.PushManager; delete window.Notification;
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ORIGINAL.ua });
  window.matchMedia = ORIGINAL.matchMedia;
});

test('a browser without push support says so and asks nothing', async () => {
  expect(webPushSupported()).toBe(false);
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'unsupported' });
});

test('iPhone in Safari (not on the Home Screen) is told to add it first', async () => {
  fakeBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605.1' });
  expect(needsHomeScreen()).toBe(true);
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'home_screen' });
  expect(window.Notification.requestPermission).not.toHaveBeenCalled();
});

test('iPhone with Fursday on the Home Screen can turn alerts on', async () => {
  fakeBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', standalone: true });
  expect(needsHomeScreen()).toBe(false);
  expect((await enableWebPush()).granted).toBe(true);
});

test('a blocked or declined permission is reported, nothing saved', async () => {
  fakeBrowser({ asked: 'denied' });
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'denied' });
  fakeBrowser({ permission: 'denied' });
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'denied' });
  expect(mockSaved).toHaveLength(0);
});

test('allowed: subscribes with the server key and saves the browser for this person', async () => {
  const b = fakeBrowser();
  expect(await enableWebPush()).toEqual({ granted: true });
  expect(b.subscribe).toHaveBeenCalledTimes(1);
  expect(b.subscribe.mock.calls[0][0].userVisibleOnly).toBe(true);
  expect(b.subscribe.mock.calls[0][0].applicationServerKey).toBeInstanceOf(Uint8Array);
  expect(mockSaved).toEqual([{ name: 'save_push_subscription', args: expect.objectContaining({ p_endpoint: 'https://push.example/abc', p_p256dh: 'AQID', p_auth: 'BAUG' }) }]);
});

test('an existing subscription is reused, not created again', async () => {
  const existing = { endpoint: 'https://push.example/old', getKey: () => new Uint8Array([9]).buffer, unsubscribe: jest.fn() };
  const b = fakeBrowser({ existing });
  expect((await enableWebPush()).granted).toBe(true);
  expect(b.subscribe).not.toHaveBeenCalled();
  expect(mockSaved[0].args.p_endpoint).toBe('https://push.example/old');
});

test('server keys not set yet, or the save fails: reported as failed', async () => {
  fakeBrowser();
  global.fetch = async () => ({ json: async () => ({ key: null }) });
  expect((await enableWebPush()).reason).toBe('failed');
  fakeBrowser();
  mockRpcError = { message: 'function save_push_subscription does not exist' };
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect((await enableWebPush()).reason).toBe('failed');
  spy.mockRestore();
});

test('turning alerts off removes the saved browser and unsubscribes', async () => {
  const existing = { endpoint: 'https://push.example/old', getKey: () => new Uint8Array([9]).buffer, unsubscribe: jest.fn(async () => true) };
  fakeBrowser({ existing });
  await disableWebPush();
  expect(mockRemoved).toEqual([{ col: 'endpoint', val: 'https://push.example/old' }]);
  expect(existing.unsubscribe).toHaveBeenCalled();
});

test('alerts count as on only when allowed AND this browser is saved as a subscription', async () => {
  expect(await webPushActive()).toBe(false);
  fakeBrowser({ permission: 'default' });
  expect(await webPushActive()).toBe(false);
  fakeBrowser({ permission: 'granted' });
  expect(await webPushActive()).toBe(false);
  fakeBrowser({ permission: 'granted', existing: { endpoint: 'https://push.example/old', getKey: () => new Uint8Array([9]).buffer, unsubscribe: jest.fn() } });
  expect(await webPushActive()).toBe(true);
});

test('a failure carries its cause so it can be read off the screen', async () => {
  fakeBrowser();
  mockRpcError = { message: 'function save_push_subscription does not exist' };
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'failed', detail: 'function save_push_subscription does not exist' });
  fakeBrowser();
  global.fetch = async () => ({ json: async () => ({ key: null }) });
  expect(await enableWebPush()).toEqual({ granted: false, reason: 'failed', detail: 'key' });
  spy.mockRestore();
});
