// Wallet / proof logo resolution — real brand logos are shipped locally as
// 64px PNGs in public/wallets/ and public/logos/ (sourced from logos.hunter.io
// at build-prep time, no third-party logo API requests at runtime).

export const WALLET_DOMAINS = {
  MetaMask: 'metamask.io',
  Phantom: 'phantom.app',
  Ledger: 'ledger.com',
  Trezor: 'trezor.io',
  'Coinbase Wallet': 'coinbase.com',
  Rabby: 'rabby.io',
  'Trust Wallet': 'trustwallet.com',
  Solflare: 'solflare.com',
  Backpack: 'backpack.app',
};

export const WALLET_SLUGS = {
  MetaMask: 'metamask',
  Phantom: 'phantom',
  Ledger: 'ledger',
  Trezor: 'trezor',
  'Coinbase Wallet': 'coinbase',
  Rabby: 'rabby',
  'Trust Wallet': 'trustwallet',
  Solflare: 'solflare',
  Backpack: 'backpack',
};

// Proof-strip domains → /logos/<slug>.png.
export const PROOF_LOGO_SLUGS = {
  'google.com': 'google',
  'cisa.gov': 'cisa',
  'amazon.com': 'amazon',
  'anthropic.com': 'anthropic',
  'apple.com': 'apple',
  'cloudflare.com': 'cloudflare',
  'microsoft.com': 'microsoft',
  'openai.com': 'openai',
  'oracle.com': 'oracle',
};

export function walletDomain(name) {
  return WALLET_DOMAINS[name] || null;
}

export function localLogoSrc(domain) {
  const slug = PROOF_LOGO_SLUGS[domain];
  return slug ? `/logos/${slug}.png` : null;
}

export function localWalletSrc(name) {
  return `/wallets/${WALLET_SLUGS[name] || name.toLowerCase()}.png`;
}

export const ALL_WALLET_NAMES = Object.keys(WALLET_SLUGS);
