import React from 'react';
import { useLanguage } from './i18n';
import { color, font, ui } from './theme';
import { ID_TYPES, cleanId, idOnFile, isValidId } from './hostId';

// Pick the document, type its number. `onFile` is what the host saved before.
export default function HostIdField({ idPrefix, type, onType, value, onValue, onFile }) {
  const { t } = useLanguage();
  const saved = idOnFile(onFile);
  const invalid = !!value && !isValidId(type, value);
  return (
    <div>
      <div role="group" aria-label={t('hostId_typeLabel')} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {ID_TYPES.map(k => (
          <button key={k} type="button" aria-pressed={type === k} onClick={() => onType(k)} style={ui.chip(type === k)}>{t('hostId_' + k)}</button>
        ))}
      </div>
      <label htmlFor={idPrefix + '-id'} style={{ ...ui.label }}>{t('hostId_numberLabel')}</label>
      <input id={idPrefix + '-id'} value={value} onChange={e => onValue(cleanId(e.target.value))} autoCapitalize="characters" autoComplete="off"
        placeholder={t('hostId_placeholder_' + type)} style={{ ...ui.input, letterSpacing: 1.5 }} />
      {invalid && <div role="alert" style={{ marginTop: 8, fontSize: font.sm, color: color.warning }}>{t('hostId_invalid_' + type)}</div>}
      {saved && !value && <div style={{ marginTop: 8, fontSize: font.sm, color: color.success }}>{t('hostId_onFile', { type: t('hostId_' + (saved.type || 'pan')), last4: saved.last4 })}</div>}
      <div style={{ marginTop: 8, fontSize: font.sm, color: color.muted, lineHeight: 1.5 }}>{t('hostId_hint')}</div>
    </div>
  );
}
