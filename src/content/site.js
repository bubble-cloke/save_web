export const SITE = {
  name: 'Post-Quantum Wallet Security',
  legalName: 'Post-Quantum Security Advisory',
  contactEmail: 'support@pqwalletcheck.example',
  legalAddress: '',
  publicUrl: 'https://pqwalletcheck.example',
  disclaimer: 'Not affiliated with MetaMask, Phantom, Ledger, Coinbase, Google, Apple, CISA, NSA or any other company or agency mentioned.',
};

export const EVENT_VALUES = {
  wallet_connected: 1,
  upgrade_complete: 10,
};

export function publicUrl() {
  const env = import.meta.env || {};
  const base = env.VITE_PUBLIC_URL || (typeof window !== 'undefined' ? window.location.origin : SITE.publicUrl);
  return String(base || '').replace(/\/$/, '');
}

export function currentJobUrl() {
  if (typeof window === 'undefined') return publicUrl();
  const path = window.location.pathname && window.location.pathname !== '/' ? window.location.pathname : '/';
  return publicUrl() + path + window.location.search;
}

export function shareLinks({ url, text }) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return {
    x: 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u,
    telegram: 'https://t.me/share/url?url=' + u + '&text=' + t,
  };
}
