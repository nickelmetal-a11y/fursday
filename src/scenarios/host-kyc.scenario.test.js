// Host KYC: the host sends an ID photo and a selfie, an admin compares them and decides,
// the photos are deleted, and only an approved KYC shows "KYC verified". In-memory database.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../testing/fakeSupabase';
import { buildSeed, IDS } from '../testing/seed';
import KycUpload from '../KycUpload';
import KycReview from '../AdminKyc';
import { hostChecklist, missingRequired } from '../hostChecklist';

jest.mock('../supabase', () => require('../testing/fakeSupabase'));
jest.mock('../compressImage', () => ({ compressImage: (file) => Promise.resolve(file) }));

const vikram = () => db.one('sitter_profiles', { id: IDS.vikram });
const photo = (name) => new File(['x'], name, { type: 'image/jpeg' });
const notes = (type) => db.rows('notifications', { user_id: IDS.vikramUser, type });

const submitKyc = async () => {
  db.signInAs(IDS.vikramUser);
  Object.assign(vikram(), { id_type: 'pan', id_last4: '234F' });
  const { container } = render(<KycUpload profile={vikram()} />);
  await screen.findByText('KYC check');
  const [docInput, selfieInput] = container.querySelectorAll('input[type="file"]');
  fireEvent.change(docInput, { target: { files: [photo('id.jpg')] } });
  fireEvent.change(selfieInput, { target: { files: [photo('me.jpg')] } });
  fireEvent.click(screen.getByRole('button', { name: /Send for KYC check/i }));
  await screen.findByText('KYC under review');
};

beforeEach(() => {
  localStorage.clear();
  db.reset(buildSeed());
  global.URL.createObjectURL = jest.fn(() => 'blob:preview');
});

describe('Host KYC', () => {
  test('K1: the host sends two photos and sees "under review"; a submitted row and two stored files exist', async () => {
    await submitKyc();
    const rows = db.rows('host_kyc', { host_user_id: IDS.vikramUser });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'submitted', id_type: 'pan', id_last4: '234F' });
    expect(rows[0].doc_path).toMatch(new RegExp('^' + IDS.vikramUser + '/'));
    expect(db.rows('_storage', { bucket: 'kyc' })).toHaveLength(2);
    expect(vikram().aadhaar_verified).toBeFalsy();
  });

  test('K2: without an ID on file the host is asked to add it first and cannot send photos', async () => {
    db.signInAs(IDS.vikramUser);
    Object.assign(vikram(), { id_type: null, id_last4: null, aadhaar_number: null });
    render(<KycUpload profile={vikram()} />);
    await screen.findByText('KYC check');
    expect(screen.queryByRole('button', { name: /Send for KYC check/i })).toBeNull();
    expect(db.rows('host_kyc')).toHaveLength(0);
  });

  test('K3: an admin approves: host is KYC verified, files are deleted, the host is told', async () => {
    await submitKyc();
    db.signInAs(IDS.admin);
    const onDecided = jest.fn();
    render(<KycReview sitter={{ ...vikram(), user_id: IDS.vikramUser }} onDecided={onDecided} />);
    fireEvent.click(await screen.findByRole('button', { name: /Review KYC/i }));
    expect(await screen.findByAltText('ID document')).toBeInTheDocument();
    expect(screen.getByAltText('Selfie')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve KYC/i }));
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith(true, true));

    expect(vikram().aadhaar_verified).toBe(true);
    expect(vikram().aadhaar_verified_at).toBeTruthy();
    const row = db.one('host_kyc', { host_user_id: IDS.vikramUser });
    expect(row).toMatchObject({ status: 'approved', doc_path: null, selfie_path: null });
    expect(row.files_removed_at).toBeTruthy();
    expect(db.rows('_storage', { bucket: 'kyc' })).toHaveLength(0);
    expect(notes('kyc_approved')).toHaveLength(1);
    expect(db.rows('admin_audit_logs', { action: 'kyc_approved', resource_id: IDS.vikram })).toHaveLength(1);
  });

  test('K4: sending back needs a real reason; the host then sees it and can send again', async () => {
    await submitKyc();
    db.signInAs(IDS.admin);
    const onDecided = jest.fn();
    const view = render(<KycReview sitter={{ ...vikram(), user_id: IDS.vikramUser }} onDecided={onDecided} />);
    fireEvent.click(await screen.findByRole('button', { name: /Review KYC/i }));
    await screen.findByAltText('ID document');

    fireEvent.click(screen.getByRole('button', { name: /Ask for another try/i }));
    expect(await screen.findByText(/at least 10 characters/i)).toBeInTheDocument();
    expect(db.one('host_kyc', { host_user_id: IDS.vikramUser }).status).toBe('submitted');

    fireEvent.change(screen.getByLabelText('Reason to send back'), { target: { value: 'The selfie is too dark to see your face' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask for another try/i }));
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith(false, true));
    expect(db.one('host_kyc', { host_user_id: IDS.vikramUser })).toMatchObject({ status: 'rejected', reason: 'The selfie is too dark to see your face' });
    expect(vikram().aadhaar_verified).toBeFalsy();
    expect(db.rows('_storage', { bucket: 'kyc' })).toHaveLength(0);
    expect(notes('kyc_rejected')).toHaveLength(1);
    view.unmount();

    db.signInAs(IDS.vikramUser);
    render(<KycUpload profile={vikram()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The selfie is too dark to see your face');
    expect(screen.getByRole('button', { name: /Send for KYC check/i })).toBeInTheDocument();
  });

  test('K5: KYC is a required checklist item until an admin approves it', () => {
    const base = { profile_photo_url: 'x.jpg', users: { phone: '9810000001' }, bio: 'I have looked after dogs for ten years.', id_type: 'pan', id_last4: '234F', upi_id: 'a@upi', sitter_services: [{ service_type: 'walk', price_paise: 30000, is_active: true }], base_area: 'Baner' };
    expect(missingRequired(hostChecklist(base, null)).map(i => i.id)).toEqual(['kyc']);
    expect(missingRequired(hostChecklist({ ...base, aadhaar_verified: true }, null))).toEqual([]);
  });

  test('K6: a non-admin cannot decide a KYC', async () => {
    await submitKyc();
    db.signInAs(IDS.ananya);
    const row = db.one('host_kyc', { host_user_id: IDS.vikramUser });
    await expect(Promise.resolve().then(() => require('../testing/fakeSupabase').supabase.rpc('admin_decide_kyc', { p_id: row.id, p_approve: true, p_reason: null }))).resolves.toMatchObject({ error: expect.anything() });
    expect(db.one('host_kyc', { id: row.id }).status).toBe('submitted');
    expect(vikram().aadhaar_verified).toBeFalsy();
  });

  test('K7: an already-verified host sees "KYC verified" and no upload form', async () => {
    db.signInAs(IDS.vikramUser);
    Object.assign(vikram(), { aadhaar_verified: true });
    render(<KycUpload profile={vikram()} />);
    expect(await screen.findByText('KYC verified')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send for KYC check/i })).toBeNull();
  });
});
