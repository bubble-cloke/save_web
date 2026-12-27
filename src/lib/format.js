export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (s < 60) return s + 's';
  return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
}

export function daysUntil(utcMs, now = Date.now()) {
  const diff = utcMs - now;
  return Math.max(0, Math.ceil(diff / 86400000));
}

export function truncateAddress(addr) {
  const s = String(addr || '');
  if (s.length <= 12) return s;
  return s.slice(0, 6) + '…' + s.slice(-4);
}

export function truncateDigest(digest) {
  return String(digest || '').slice(0, 16);
}

export function verificationIdFromDigest(digest) {
  const hex = String(digest || '').replace(/[^a-fA-F0-9]/g, '').slice(0, 8).toUpperCase();
  return 'PQ-2029-' + (hex || '00000000');
}

export function dateStamp(iso) {
  const d = iso ? new Date(iso) : new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return '' + y + m + day;
}

export function formatDateShort(iso) {
  const d = iso ? new Date(iso) : new Date();
  try {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return dateStamp(iso);
  }
}

export function isoFromStamp(stamp) {
  const s = String(stamp || '');
  if (/^\d{8}$/.test(s)) {
    return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) + 'T00:00:00Z';
  }
  return new Date().toISOString();
}

export function summarizeEvmScan(scanJson) {
  const base = {
    platform: 'evm',
    scheme: 'ECDSA (pre-quantum)',
    networks: null,
    assets: null,
    totalUsd: 0,
    bestChain: null,
    eligible: null,
  };
  if (!scanJson || !Array.isArray(scanJson.chains)) return base;
  const chains = scanJson.chains;
  const valued = chains.filter((c) => (c.totalUsd || 0) > 0 || (c.tokenCount || 0) > 0 || (c.nativeBalance && c.nativeBalance !== '0'));
  return {
    platform: 'evm',
    scheme: 'ECDSA (pre-quantum)',
    networks: valued.length,
    assets: chains.reduce((n, c) => n + (Number(c.tokenCount) || 0), 0),
    totalUsd: chains.reduce((n, c) => n + (Number(c.totalUsd) || 0), 0),
    bestChain: chains[0]?.name || null,
    eligible: valued.length > 0,
  };
}

export function describeWalletError(err, platform = 'evm') {
  const code = err?.code ?? err?.info?.error?.code;
  const msg = String(err?.shortMessage || err?.message || err || '');
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'The request timed out. Please try again.';
  }
  if (code === 4001 || code === 'ACTION_REJECTED' || /user rejected|rejected the request|user denied|denied transaction/i.test(msg)) {
    return 'Request cancelled in your wallet. Tap connect to try again.';
  }
  if (/no wallet|not detected|no solana wallet/i.test(msg)) {
    return platform === 'solana'
      ? 'No Solana wallet detected. Open this page in Phantom or Solflare, then try again.'
      : 'No wallet detected. Open this page in MetaMask or install a browser wallet.';
  }
  if (code === 4902 || /unrecognized chain/i.test(msg)) {
    return 'Your wallet does not know this network yet. Approve adding it and try again.';
  }
  if (/turnstile/i.test(msg)) return 'Verification failed — please retry.';
  if (/popup/i.test(msg)) return 'Your wallet popup was blocked. Allow popups and try again.';
  if (code === -32603 || /internal json-rpc/i.test(msg)) {
    return 'Your wallet could not complete the request. Unlock it and try again.';
  }
  if (code === 5740 || /too many calls/i.test(msg)) {
    return 'Your wallet could not build the upgrade batch. Please retry.';
  }
  return msg || 'Something went wrong. Please try again.';
}
