import { getAttribution } from './attribution.js';
import { EVENT_VALUES } from '../content/site.js';
import { getConsentChoice, isEuVisitor } from './consent.js';

const env = import.meta.env || {};
const EVENT_ENDPOINT = '/api/event';
const fired = new Set();
const pendingPixels = [];

export function hasPixelsConfigured() {
  return !!(
    (env.VITE_GOOGLE_ADS_ID && (env.VITE_GOOGLE_ADS_CONNECT_LABEL || env.VITE_GOOGLE_ADS_COMPLETE_LABEL)) ||
    env.VITE_X_PIXEL_ID ||
    env.VITE_META_PIXEL_ID ||
    env.VITE_REDDIT_PIXEL_ID
  );
}

export function flushPendingPixels() {
  const queued = pendingPixels.splice(0);
  for (const event of queued) firePixels(event);
}

function isDebug() {
  if (typeof window === 'undefined') return false;
  try { return new URLSearchParams(window.location.search).get('debug') === '1'; } catch { return false; }
}

function once(key) {
  if (fired.has(key)) return false;
  fired.add(key);
  return true;
}

function send(payload) {
  if (typeof window === 'undefined') return;
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const ok = navigator.sendBeacon(EVENT_ENDPOINT, new Blob([body], { type: 'application/json' }));
      if (ok) return;
    }
    fetch(EVENT_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch {}
}

function loadScript(src) {
  if (typeof document === 'undefined') return;
  if (document.querySelector('script[data-pq-src="' + src + '"]')) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  s.dataset.pqSrc = src;
  document.head.appendChild(s);
}

function ensureGtag(id) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
  }
  if (!window.__pqGtagIds) window.__pqGtagIds = {};
  if (!window.__pqGtagIds[id]) {
    window.__pqGtagIds[id] = true;
    window.gtag('config', id);
    loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id));
  }
}

function ensureX(pid) {
  if (typeof window === 'undefined') return;
  if (!window.twq) {
    const queue = [];
    const twq = function twq() {
      if (twq.exe) twq.exe.apply(twq, arguments);
      else queue.push(arguments);
    };
    twq.version = '1.1';
    twq.queue = queue;
    window.twq = twq;
    loadScript('https://static.ads-twitter.com/uwt.js');
  }
  if (!window.__pqTwqInit) {
    window.__pqTwqInit = true;
    window.twq('config', pid);
  }
}

function ensureMeta(pid) {
  if (typeof window === 'undefined') return;
  if (!window.fbq) {
    const fbq = function fbq() { fbq.queue.push(arguments); };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = '2.0';
    window.fbq = fbq;
    loadScript('https://connect.facebook.net/en_US/fbevents.js');
  }
  if (!window.__pqFbqInit) {
    window.__pqFbqInit = true;
    window.fbq('init', pid);
    window.fbq('track', 'PageView');
  }
}

function ensureReddit(pid) {
  if (typeof window === 'undefined') return;
  if (!window.rdt) {
    const callQueue = [];
    const rdt = function rdt() {
      if (rdt.sendEvent) rdt.sendEvent.apply(rdt, arguments);
      else callQueue.push(arguments);
    };
    rdt.callQueue = callQueue;
    window.rdt = rdt;
    loadScript('https://www.redditstatic.com/ads/pixel.js');
  }
  if (!window.__pqRdtInit) {
    window.__pqRdtInit = true;
    window.rdt('init', pid);
    window.rdt('track', 'PageVisit');
  }
}

function firePixels(event) {
  if (!hasPixelsConfigured()) return;
  const choice = getConsentChoice();
  if (isEuVisitor() && !choice) {
    pendingPixels.push(event);
    return;
  }
  if (choice === 'denied') return;
  const value = EVENT_VALUES[event] || 0;
  try {
    const gId = env.VITE_GOOGLE_ADS_ID;
    const gLabel = event === 'wallet_connected' ? env.VITE_GOOGLE_ADS_CONNECT_LABEL : env.VITE_GOOGLE_ADS_COMPLETE_LABEL;
    if (gId && gLabel) {
      ensureGtag(gId);
      window.gtag('event', 'conversion', { send_to: gId + '/' + gLabel, value, currency: 'USD' });
    }
    const xId = env.VITE_X_PIXEL_ID;
    if (xId) {
      ensureX(xId);
      const xEvent = event === 'wallet_connected' ? (env.VITE_X_CONNECT_EVENT_ID || 'WalletConnected') : (env.VITE_X_COMPLETE_EVENT_ID || 'UpgradeComplete');
      window.twq('event', xEvent, { value });
    }
    const mId = env.VITE_META_PIXEL_ID;
    if (mId) {
      ensureMeta(mId);
      window.fbq('track', event === 'wallet_connected' ? 'Lead' : 'CompleteRegistration', { value, currency: 'USD' });
    }
    const rId = env.VITE_REDDIT_PIXEL_ID;
    if (rId) {
      ensureReddit(rId);
      if (event === 'wallet_connected') window.rdt('track', 'Lead', { value });
    }
  } catch {}
}

function cleanMap(obj, maxVal = 500) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'object') continue;
    out[String(k).slice(0, 60)] = String(v).slice(0, maxVal);
  }
  return out;
}

export function trackEvent(event, meta = {}, opts = {}) {
  const rawAttr = getAttribution();
  const attribution = cleanMap(rawAttr);
  const payload = {
    event,
    sessionId: opts.sessionId || undefined,
    address: opts.address || undefined,
    variant: opts.variant || rawAttr.v || undefined,
    attribution,
    meta,
  };
  if (event === 'wallet_connected' || event === 'upgrade_complete' || event === 'sign_started') {
    const key = event + ':' + (opts.sessionId || '') + ':' + (opts.address || '');
    if (!once(key)) return;
  }
  send(payload);
  if (event === 'wallet_connected' || event === 'upgrade_complete') firePixels(event);
  if (isDebug()) {
    try { console.debug('[pq]', event, payload); } catch {}
  }
}

export function trackPageview(event, meta = {}) {
  trackEvent(event || 'lp_view', meta);
}
