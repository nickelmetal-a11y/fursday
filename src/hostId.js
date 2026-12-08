// Host ID document. The host types the whole number; only the type and its last
// four characters ever leave the phone (sitter_pii.id_type, id_last4).
export const ID_TYPES = ['pan', 'driving_licence', 'voter_id'];
export const ID_NAMES = { pan: 'PAN', driving_licence: 'Driving licence', voter_id: 'Voter ID', aadhaar: 'Aadhaar' };

const SHAPES = {
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  voter_id: /^[A-Z]{3}[0-9]{7}$/,
  driving_licence: /^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,13}$/,
};

export const cleanId = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
export const isValidId = (type, raw) => !!SHAPES[type] && SHAPES[type].test(cleanId(raw));
export const idLast4 = (raw) => cleanId(raw).slice(-4);

// What is on file for a host. Hosts who signed up before migration 053 may still
// hold a legacy aadhaar_number; it counts as on file, shown by its last four digits.
export function idOnFile(row) {
  if (!row) return null;
  if (row.id_last4) return { type: row.id_type || null, last4: row.id_last4 };
  const legacy = String(row.aadhaar_number || '').replace(/\D/g, '').slice(-4);
  return legacy ? { type: 'aadhaar', last4: legacy } : null;
}

export function idText(row) {
  const f = idOnFile(row);
  return f ? (ID_NAMES[f.type] || 'ID') + ' ending ' + f.last4 : null;
}
