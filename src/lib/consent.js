const KEY = 'pq_consent';

export function getConsentChoice() {
  try { return window.localStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function setConsentChoice(choice) {
  try { window.localStorage.setItem(KEY, choice); } catch {}
}

export function isEuVisitor() {
  if (typeof navigator === 'undefined') return false;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^(Europe|Atlantic|Arctic)\//.test(tz)) return true;
    const lang = String(navigator.language || '').toUpperCase();
    if (/^(DE|FR|ES|IT|NL|BE|AT|SE|DK|FI|IE|PT|PL|CZ|SK|HU|RO|BG|HR|SI|EE|LV|LT|LU|MT|CY|GR|NO|IS|LI|GB|UK|CH)\b/.test(lang)) return true;
  } catch {}
  return false;
}
