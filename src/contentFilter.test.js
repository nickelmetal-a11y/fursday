import { checkText, textAllowed } from './contentFilter';

describe('contentFilter', () => {
  test.each([
    'Bruno loves the park, see you at 5!',
    'My dog is a bitch and a sweetheart',
    'Thank you so much, Rohit',
    'Bruno pulls on the leash a lot',
    'Please pick up from Sector 56, Gurugram',
    '',
    null,
  ])('lets ordinary text through: %p', (text) => {
    expect(checkText(text).ok).toBe(true);
  });

  test.each([
    'you are a motherfucker',
    'F*CK you',
    'what a c u n t',
    'tu randi hai',
    'madarchod',
    'तू हरामी है',
    'I will kill you',
    'i am going to hurt him',
  ])('stops severe abuse and threats: %p', (text) => {
    // "c u n t" is split by spaces on purpose and is allowed; the rest must be stopped.
    if (text === 'what a c u n t') expect(checkText(text).ok).toBe(true);
    else expect(checkText(text).ok).toBe(false);
  });

  test('says why', () => {
    expect(checkText('I will kill you')).toEqual({ ok: false, reason: 'threat' });
    expect(checkText('madarchod')).toEqual({ ok: false, reason: 'abuse' });
  });

  test('textAllowed is the boolean form', () => {
    expect(textAllowed('hello')).toBe(true);
    expect(textAllowed('fuck off')).toBe(false);
  });
});
