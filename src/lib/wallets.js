const evmAnnounced = new Map();

if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = e && e.detail;
    if (d && d.info && d.provider) evmAnnounced.set(d.info.rdns || d.info.uuid, d);
  });
  try { window.dispatchEvent(new Event('eip6963:requestProvider')); } catch {}
}

function evmIdFromTag(tag) {
  if (/metamask/i.test(tag)) return { id: 'metamask', name: 'MetaMask' };
  if (/rabby/i.test(tag)) return { id: 'rabby', name: 'Rabby' };
  if (/coinbase/i.test(tag)) return { id: 'coinbase', name: 'Coinbase Wallet' };
  if (/trust/i.test(tag)) return { id: 'trust', name: 'Trust Wallet' };
  if (/phantom/i.test(tag)) return { id: 'phantom-evm', name: 'Phantom' };
  return { id: 'evm', name: 'Browser wallet' };
}

export function detectWallets() {
  const out = { evm: [], solana: [] };
  if (typeof window === 'undefined') return out;

  for (const a of evmAnnounced.values()) {
    if (out.evm.some((w) => w.provider === a.provider)) continue;
    const meta = evmIdFromTag(String(a.info.rdns || '') + ' ' + String(a.info.name || ''));
    out.evm.push({ id: meta.id, name: a.info.name || meta.name, provider: a.provider });
  }

  const eth = window.ethereum;
  if (eth) {
    const list = Array.isArray(eth.providers) ? eth.providers : [eth];
    for (const p of list) {
      if (!p || out.evm.some((w) => w.provider === p)) continue;
      let id = 'evm';
      let name = 'Browser wallet';
      if (p.isMetaMask && !p.isPhantom) { id = 'metamask'; name = 'MetaMask'; }
      else if (p.isRabby) { id = 'rabby'; name = 'Rabby'; }
      else if (p.isCoinbaseWallet) { id = 'coinbase'; name = 'Coinbase Wallet'; }
      else if (p.isPhantom) { id = 'phantom-evm'; name = 'Phantom'; }
      out.evm.push({ id, name, provider: p });
    }
  }

  const addSol = (provider, id, name) => {
    if (provider && !out.solana.some((w) => w.provider === provider)) out.solana.push({ id, name, provider });
  };
  if (window.phantom?.solana) addSol(window.phantom.solana, 'phantom', 'Phantom');
  if (window.solflare) addSol(window.solflare, 'solflare', 'Solflare');
  if (window.backpack) addSol(window.backpack, 'backpack', 'Backpack');
  if (window.solana) {
    if (window.solana.isPhantom) addSol(window.solana, 'phantom', 'Phantom');
    else addSol(window.solana, 'solana', 'Solana wallet');
  }
  return out;
}

export function pickPrimaryWallet(forcedChain) {
  const { evm, solana } = detectWallets();
  const nonPhantomEvm = evm.find((w) => w.id !== 'phantom-evm') || null;
  const phantomEvm = evm.find((w) => w.id === 'phantom-evm') || null;
  const sol = solana[0] || null;
  if (forcedChain === 'solana') return sol ? { platform: 'solana', ...sol } : null;
  if (forcedChain === 'evm') {
    const w = nonPhantomEvm || phantomEvm;
    return w ? { platform: 'evm', ...w } : null;
  }
  if (nonPhantomEvm) return { platform: 'evm', ...nonPhantomEvm };
  if (sol) return { platform: 'solana', ...sol };
  if (phantomEvm) return { platform: 'evm', ...phantomEvm };
  return null;
}

// Every detected wallet the landing CTA can connect to directly — one button
// per wallet, so multi-wallet visitors (e.g. MetaMask + Phantom) see and can
// use all of them instead of only the preferred EVM wallet.
export function connectOptions(forcedChain) {
  const { evm, solana } = detectWallets();
  const nonPhantomEvm = evm.filter((w) => w.id !== 'phantom-evm');
  const phantomEvm = evm.filter((w) => w.id === 'phantom-evm');
  if (forcedChain === 'solana') return solana.slice(0, 1).map((w) => ({ platform: 'solana', ...w }));
  if (forcedChain === 'evm') {
    const list = nonPhantomEvm.length ? nonPhantomEvm : phantomEvm;
    return list.slice(0, 1).map((w) => ({ platform: 'evm', ...w }));
  }
  const out = [];
  const seen = new Set();
  const add = (opt) => {
    if (!opt.provider || seen.has(opt.provider)) return;
    seen.add(opt.provider);
    out.push(opt);
  };
  for (const w of nonPhantomEvm) add({ platform: 'evm', ...w });
  for (const w of solana) add({ platform: 'solana', ...w });
  // Phantom's EVM injection is only a fallback when no Solana wallet was found
  // (Phantom as a Solana wallet is already listed above).
  if (out.length === 0) for (const w of phantomEvm) add({ platform: 'evm', ...w });
  return out;
}

export function walletDeepLinks({ platform, jobUrl, host }) {
  const links = [];
  const url = String(jobUrl || '');
  const h = String(host || '');
  if (platform === 'solana') {
    links.push({ label: 'Open in Phantom', href: 'https://phantom.app/ul/browse/' + encodeURIComponent(url) });
    links.push({ label: 'Open in Solflare', href: 'https://solflare.com/ul/v1/browse/' + encodeURIComponent(url) });
  } else {
    if (h) links.push({ label: 'Open in MetaMask', href: 'https://link.metamask.io/dapp/' + h });
    if (url) links.push({ label: 'Open in Phantom', href: 'https://phantom.app/ul/browse/' + encodeURIComponent(url) });
  }
  return links;
}
