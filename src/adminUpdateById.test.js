import { updateById, NOT_SAVED } from './AdminUI';

let mockResult;
jest.mock('./supabase', () => ({
  supabase: { from: () => ({ update: () => ({ eq: () => ({ select: () => Promise.resolve(mockResult) }) }) }) },
}));

test('a change the database kept is a success', async () => {
  mockResult = { data: [{ id: 'h1' }], error: null };
  expect((await updateById('sitter_profiles', 'h1', { status: 'suspended' })).error).toBeNull();
});

test('row security that skips the change (no row back) is reported, not shown as success', async () => {
  mockResult = { data: [], error: null };
  expect((await updateById('sitter_profiles', 'h1', { status: 'suspended' })).error.message).toBe(NOT_SAVED);
});

test('a database error is passed on', async () => {
  mockResult = { data: null, error: { message: 'Only Fursday can change a host\'s status' } };
  expect((await updateById('sitter_profiles', 'h1', { status: 'active' })).error.message).toMatch(/Only Fursday/);
});
