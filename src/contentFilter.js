// A basic filter for severe abuse in chat, reviews and public profile text. It is a word
// list, so it catches the obvious cases and nothing cleverer; people report the rest
// (src/ReportBlockSheet.js) and admins act on those reports.
// Kept narrow on purpose: this is a pet app, so words such as "bitch" or "dog" are fine.

const LATIN = new RegExp(
  '^(?:' + [
    'f+u+c+k\\w*', 'motherf\\w*', 'cunts?', 'sluts?', 'whores?', 'rap(?:e|ed|ist|ists|ing)',
    'nigger\\w*', 'nigga\\w*', 'fagg?ots?', 'retards?',
    'madarch\\w*', 'behench\\w*', 'bhench\\w*', 'ch[uo]ti(?:ya|ye|yaa)\\w*',
    'bhos(?:d|ad)\\w*', 'gandu\\w*', 'randi\\w*', 'harami\\w*', 'haramz\\w*',
  ].join('|') + ')$',
  'i'
);

const DEVANAGARI = /(मादरचोद|बहनचोद|चूतिया|भोसड़ी|रंडी|हरामी|हरामखोर|गांडू)/;

const THREAT = /\b(?:i(?:'ll| will| am going to|'m going to)\s+(?:kill|murder|hurt)|(?:kill|murder)\s+(?:you|u|him|her|them))\b/i;

// Letters swapped for look-alike digits and symbols, so "f*ck" and "sh1t"-style
// spellings of the words above still match.
const LOOKALIKE = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', '$': 's', '*': 'u' };

const tokensOf = (s) => s.split(/[^a-z]+/).filter(Boolean);

export function checkText(text) {
  const raw = String(text || '');
  if (!raw.trim()) return { ok: true };
  if (DEVANAGARI.test(raw)) return { ok: false, reason: 'abuse' };
  if (THREAT.test(raw)) return { ok: false, reason: 'threat' };
  const lower = raw.toLowerCase();
  const swapped = lower.replace(/[01345@$*]/g, (c) => LOOKALIKE[c]);
  if ([...tokensOf(lower), ...tokensOf(swapped)].some((tok) => LATIN.test(tok))) return { ok: false, reason: 'abuse' };
  return { ok: true };
}

export const textAllowed = (text) => checkText(text).ok;
