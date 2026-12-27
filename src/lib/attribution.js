const TRACKED_KEYS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'gclid', 'fbclid', 'ttclid', 'twclid', 'xclid', 'rdt_cid', 'yclid', 'msclkid',
  'ref', 'v', 'chain',
];
const FIRST_KEY = 'pq_first';
const LAST_KEY = 'pq_last';
const COOKIE = 'pq_attr';
let snapshot = null;

function safeStore() {
  try { return window.localStorage; } catch { return null; }
}

export function parseAttribution(search, referrer) {
  const q = new URLSearchParams(search || '');
  const out = {};
  for (const k of TRACKED_KEYS) {
    const val = q.get(k);
    if (val) out[k] = String(val).slice(0, 400);
  }
  if (referrer) out.referrer = String(referrer).slice(0, 500);
  out.ts = new Date().toISOString();
  return out;
}

export function initAttribution() {
  if (snapshot) return snapshot;
  if (typeof window === 'undefined') return {};
  const store = safeStore();
  let first = null;
  try {
    const raw = store && store.getItem(FIRST_KEY);
    if (raw) first = JSON.parse(raw);
  } catch { first = null; }
  const cur = parseAttribution(window.location.search, document.referrer);
  try { cur.landing_url = String(window.location.href).slice(0, 500); } catch {}
  if (!first) {
    first = cur;
    try { if (store) store.setItem(FIRST_KEY, JSON.stringify(first)); } catch {}
  }
  try { if (store) store.setItem(LAST_KEY, JSON.stringify(cur)); } catch {}
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = COOKIE + '=' + encodeURIComponent(JSON.stringify(cur)) + '; max-age=' + (90 * 86400) + '; path=/; SameSite=Lax' + secure;
  } catch {}
  snapshot = { ...cur };
  if (first.utm_source) snapshot.first_source = String(first.utm_source).slice(0, 500);
  if (first.utm_campaign) snapshot.first_campaign = String(first.utm_campaign).slice(0, 500);
  if (first.utm_content) snapshot.first_content = String(first.utm_content).slice(0, 500);
  return snapshot;
}

export function getAttribution() {
  return snapshot || initAttribution();
}

export function getQueryVariant() {
  if (typeof window === 'undefined') return null;
  try { return new URLSearchParams(window.location.search).get('v'); } catch { return null; }
}
