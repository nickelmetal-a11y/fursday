import { cleanId, idLast4, idOnFile, idText, isValidId } from './hostId';

test('cleanId upper-cases and drops spaces and dashes', () => {
  expect(cleanId('abcde 1234-f')).toBe('ABCDE1234F');
  expect(cleanId(null)).toBe('');
});

test('each document has its own shape', () => {
  expect(isValidId('pan', 'abcde1234f')).toBe(true);
  expect(isValidId('pan', 'ABCDE12345')).toBe(false);
  expect(isValidId('voter_id', 'ABC1234567')).toBe(true);
  expect(isValidId('voter_id', 'AB12345678')).toBe(false);
  expect(isValidId('driving_licence', 'DL-04 2011 0149646')).toBe(true);
  expect(isValidId('driving_licence', '12345')).toBe(false);
  expect(isValidId('aadhaar', '123412341234')).toBe(false);
});

test('only the last four characters are kept', () => {
  expect(idLast4('abcde 1234 f')).toBe('234F');
});

test('what is on file: new fields first, a legacy Aadhaar number by its last four digits', () => {
  expect(idOnFile({ id_type: 'pan', id_last4: '234F', aadhaar_number: '999999999999' })).toEqual({ type: 'pan', last4: '234F' });
  expect(idOnFile({ aadhaar_number: '1234 1234 5678' })).toEqual({ type: 'aadhaar', last4: '5678' });
  expect(idOnFile({ aadhaar_number: null })).toBeNull();
  expect(idOnFile(null)).toBeNull();
});

test('idText reads as type and last four', () => {
  expect(idText({ id_type: 'voter_id', id_last4: '4567' })).toBe('Voter ID ending 4567');
  expect(idText({})).toBeNull();
});
