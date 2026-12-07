import { isValidEmail, suggestEmail } from './emailCheck';

test('catches typos of common domains', () => {
  expect(suggestEmail('meenakshi@gmail.comm')).toBe('meenakshi@gmail.com');
  expect(suggestEmail('a@gmial.com')).toBe('a@gmail.com');
  expect(suggestEmail('a@gmail.con')).toBe('a@gmail.com');
  expect(suggestEmail('a@yahooo.com')).toBe('a@yahoo.com');
});

test('leaves correct and unrelated domains alone', () => {
  expect(suggestEmail('a@gmail.com')).toBeNull();
  expect(suggestEmail('a@fursday.in')).toBeNull();
  expect(suggestEmail('a@accenture.com')).toBeNull();
  expect(suggestEmail('a@test.example')).toBeNull();
  expect(suggestEmail('nodomain')).toBeNull();
});

test('validates the shape of an address', () => {
  expect(isValidEmail('a@b.in')).toBe(true);
  expect(isValidEmail('a@b')).toBe(false);
  expect(isValidEmail('a b@c.com')).toBe(false);
  expect(isValidEmail('@c.com')).toBe(false);
});
