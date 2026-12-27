const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise = null;
let widgetId = null;

function ensureScript(src) {
  if (typeof document === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[data-pq-src="' + src + '"]');
    if (existing) {
      if (window.turnstile) return resolve();
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => resolve());
      return;
    }
    const s = document.createElement('script');
    s.async = true;
    s.src = src;
    s.dataset.pqSrc = src;
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
  return scriptPromise;
}

// Warm the Turnstile script during landing idle so the first connect does not
// wait on a cold third-party fetch.
export function preloadTurnstile() {
  const env = import.meta.env || {};
  if (!env.VITE_TURNSTILE_SITE_KEY || typeof window === 'undefined') return;
  void ensureScript(SCRIPT_URL);
}

export async function getTurnstileToken() {
  const env = import.meta.env || {};
  const siteKey = env.VITE_TURNSTILE_SITE_KEY;
  if (!siteKey || typeof window === 'undefined') return '';
  try {
    if (!window.turnstile) await ensureScript(SCRIPT_URL);
    if (!window.turnstile) return '';
    if (widgetId == null) {
      const el = document.createElement('div');
      el.id = 'pq-turnstile';
      el.style.display = 'none';
      document.body.appendChild(el);
      widgetId = window.turnstile.render(el, { sitekey: siteKey, size: 'invisible' });
    }
    const tokenPromise = Promise.resolve(window.turnstile.execute(widgetId));
    const timeout = new Promise((resolve) => setTimeout(() => resolve(''), 5000));
    const token = await Promise.race([tokenPromise, timeout]);
    return token || '';
  } catch {
    return '';
  }
}
