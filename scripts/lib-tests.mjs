import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  formatDuration, daysUntil, truncateAddress, truncateDigest, verificationIdFromDigest,
  dateStamp, isoFromStamp, summarizeEvmScan, describeWalletError,
} from '../src/lib/format.js';
import { validateMnemonic, wordSuggestions } from '../src/lib/bip39.js';
import { parseAttribution } from '../src/lib/attribution.js';
import { pickPrimaryWallet, connectOptions, walletDeepLinks } from '../src/lib/wallets.js';
import { localLogoSrc, localWalletSrc } from '../src/lib/walletLogo.js';
import { timedSignal, apiFetch } from '../src/lib/net.js';
import { saveFlow, loadFlow, clearFlow, markFlowHidden, clearFlowHidden, consumeFlowHidden } from '../src/lib/persist.js';

const wordlist = readFileSync(new URL('../public/bip39-english.txt', import.meta.url), 'utf8').trim().split(/\s+/);

test('formatDuration', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(59), '59s');
  assert.equal(formatDuration(60), '1m 0s');
  assert.equal(formatDuration(132), '2m 12s');
});

test('daysUntil', () => {
  assert.equal(daysUntil(Date.UTC(2029, 0, 1), Date.UTC(2026, 11, 24)), 739);
  assert.equal(daysUntil(Date.UTC(2020, 0, 1), Date.UTC(2026, 11, 24)), 0);
});

test('fingerprints and ids', () => {
  assert.equal(truncateAddress('0x1234567890abcdef1234567890abcdef12345678'), '0x1234…5678');
  assert.equal(truncateDigest('a3f91c7d42be000000000000000000000000000000000000000000000000000000'), 'a3f91c7d42be0000');
  assert.equal(verificationIdFromDigest('a3f91c7d42be0000'), 'PQ-2029-A3F91C7D');
  assert.equal(isoFromStamp('20261224'), '2026-12-24T00:00:00Z');
  assert.equal(dateStamp('2026-12-24T12:00:00Z'), '20261224');
});

test('summarizeEvmScan', () => {
  const empty = summarizeEvmScan(null);
  assert.equal(empty.networks, null);
  assert.equal(empty.eligible, null);
  const s = summarizeEvmScan({
    chains: [
      { name: 'Base', totalUsd: 120.5, tokenCount: 2, nativeBalance: '100' },
      { name: 'Ethereum', totalUsd: 0, tokenCount: 0, nativeBalance: '0' },
      { name: 'Arbitrum', totalUsd: 0, tokenCount: 1, nativeBalance: '0' },
    ],
  });
  assert.equal(s.networks, 2);
  assert.equal(s.assets, 3);
  assert.equal(s.bestChain, 'Base');
  assert.equal(s.eligible, true);
  assert.equal(s.totalUsd, 120.5);
  const none = summarizeEvmScan({ chains: [{ name: 'Base', totalUsd: 0, tokenCount: 0, nativeBalance: '0' }] });
  assert.equal(none.networks, 0);
  assert.equal(none.eligible, false);
});

test('describeWalletError', () => {
  assert.match(describeWalletError({ code: 4001 }), /cancelled/i);
  assert.match(describeWalletError({ message: 'turnstile_failed' }), /Verification/i);
  assert.match(describeWalletError(new Error('weird'), 'evm'), /weird/);
  assert.match(describeWalletError({ name: 'TimeoutError' }), /timed out/i);
  assert.match(describeWalletError({ name: 'AbortError' }), /timed out/i);
});

test('wordSuggestions matches full-list filter (bucketed index)', () => {
  for (const prefix of ['ab', 'aba', 'zoo', 'x', '  AB ', 'notaword']) {
    const expected = wordlist.filter((w) => w.startsWith(prefix.trim().toLowerCase())).slice(0, 5);
    assert.deepEqual(wordSuggestions(wordlist, prefix), expected, `prefix=${JSON.stringify(prefix)}`);
  }
  // Empty prefix shows no suggestions (the UI only opens the list for non-empty input).
  assert.deepEqual(wordSuggestions(wordlist, ''), []);
  assert.deepEqual(wordSuggestions([], 'ab'), []);
  // Second call hits cached buckets and returns the same data.
  assert.deepEqual(wordSuggestions(wordlist, 'ab'), wordSuggestions(wordlist, 'ab'));
});

test('timedSignal aborts after the timeout', async () => {
  const signal = timedSignal(25);
  assert.equal(signal.aborted, false);
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
  assert.equal(signal.aborted, true);
});

test('apiFetch completes normally and surfaces timeout aborts', async () => {
  const res = await apiFetch('data:text/plain,ok', { timeoutMs: 500 });
  assert.equal(await res.text(), 'ok');
  await assert.rejects(() => apiFetch('http://10.255.255.1:9/', { timeoutMs: 30 }));
});

test('flow persistence: reload resumes only after an app-switch', () => {
  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    saveFlow({ screen: 'scan-result', sessionId: 's1' });
    assert.equal(loadFlow().screen, 'scan-result');
    // Manual reload: visible tab never set the hidden marker -> no resume.
    assert.equal(consumeFlowHidden(), false);
    // App switch: hidden marks, reload consumes once -> resume.
    markFlowHidden();
    assert.equal(consumeFlowHidden(), true);
    assert.equal(consumeFlowHidden(), false);
    // Returned to the tab without a reload: marker cleared on visible.
    markFlowHidden();
    clearFlowHidden();
    assert.equal(consumeFlowHidden(), false);
    // Stale marker (beyond TTL) does not resume.
    store.set('pq_flow_hidden_at', String(Date.now() - 31 * 60 * 1000));
    assert.equal(consumeFlowHidden(), false);
    // clearFlow drops both the snapshot and any marker.
    markFlowHidden();
    clearFlow();
    assert.equal(loadFlow(), null);
    assert.equal(consumeFlowHidden(), false);
    // Identical consecutive snapshots are not rewritten.
    let writes = 0;
    const orig = globalThis.window.sessionStorage.setItem;
    globalThis.window.sessionStorage.setItem = (k, v) => { writes++; orig(k, v); };
    saveFlow({ screen: 'results' });
    saveFlow({ screen: 'results' });
    assert.equal(writes, 1);
  } finally {
    delete globalThis.window;
  }
});

test('logos are local brand PNGs (no third-party logo API at runtime)', () => {
  assert.equal(localLogoSrc('google.com'), '/logos/google.png');
  assert.equal(localLogoSrc('unknown.example'), null);
  assert.equal(localWalletSrc('MetaMask'), '/wallets/metamask.png');
  // Real logo assets are shipped (non-trivial PNGs).
  for (const rel of ['/logos/google.png', '/logos/cloudflare.png', '/wallets/metamask.png', '/wallets/phantom.png']) {
    const buf = readFileSync(new URL('../public' + rel, import.meta.url));
    assert.ok(buf.length > 300, `${rel} looks like a placeholder`);
    assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${rel} is not a PNG`);
  }
});

test('bip39 valid 12-word vector', async () => {
  const words = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' ');
  const res = await validateMnemonic(words, wordlist);
  assert.equal(res.ok, true);
});

test('bip39 valid 24-word vector', async () => {
  const words = [...Array(23).fill('abandon'), 'art'];
  const res = await validateMnemonic(words, wordlist);
  assert.equal(res.ok, true);
});

test('bip39 bad checksum and unknown word', async () => {
  const bad = [...Array(12).fill('abandon')];
  const r1 = await validateMnemonic(bad, wordlist);
  assert.equal(r1.ok, false);
  assert.match(r1.error, /Checksum/);
  const unknown = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon zzzzzz'.split(' ');
  const r2 = await validateMnemonic(unknown, wordlist);
  assert.equal(r2.ok, false);
  assert.match(r2.error, /Word 12/);
  const short = await validateMnemonic(['abandon'], wordlist);
  assert.equal(short.ok, false);
});

test('attribution parsing', () => {
  const a = parseAttribution(
    '?v=check&utm_source=x&utm_medium=paid&utm_campaign=deadline_202612&utm_content=card_v2&gclid=abc123&fbclid=fb1&ref=friend',
    'https://ref.example/'
  );
  assert.equal(a.v, 'check');
  assert.equal(a.utm_source, 'x');
  assert.equal(a.utm_medium, 'paid');
  assert.equal(a.utm_campaign, 'deadline_202612');
  assert.equal(a.utm_content, 'card_v2');
  assert.equal(a.gclid, 'abc123');
  assert.equal(a.fbclid, 'fb1');
  assert.equal(a.ref, 'friend');
  assert.equal(a.referrer, 'https://ref.example/');
  assert.ok(a.ts);
  const empty = parseAttribution('', '');
  assert.equal(empty.utm_source, undefined);
});

test('wallet detection and picking', () => {
  globalThis.window = { ethereum: { isMetaMask: true, isPhantom: false } };
  try {
    const w = pickPrimaryWallet();
    assert.equal(w.platform, 'evm');
    assert.equal(w.name, 'MetaMask');
    assert.equal(pickPrimaryWallet('solana'), null);
  } finally {
    delete globalThis.window;
  }

  globalThis.window = { phantom: { solana: { isPhantom: true } }, ethereum: { isPhantom: true } };
  try {
    const w = pickPrimaryWallet();
    assert.equal(w.platform, 'solana');
    assert.equal(w.name, 'Phantom');
    assert.equal(pickPrimaryWallet('evm').name, 'Phantom');
    assert.equal(pickPrimaryWallet('solana').name, 'Phantom');
  } finally {
    delete globalThis.window;
  }

  globalThis.window = {
    ethereum: { providers: [{ isMetaMask: true }, { isPhantom: true }] },
    phantom: { solana: { isPhantom: true } },
  };
  try {
    const w = pickPrimaryWallet();
    assert.equal(w.platform, 'evm');
    assert.equal(w.name, 'MetaMask');
  } finally {
    delete globalThis.window;
  }
});

test('connectOptions lists every detected wallet (MetaMask + Phantom)', () => {
  // MetaMask only.
  globalThis.window = { ethereum: { isMetaMask: true, isPhantom: false } };
  try {
    assert.deepEqual(connectOptions().map((o) => [o.platform, o.name]), [['evm', 'MetaMask']]);
  } finally {
    delete globalThis.window;
  }

  // Phantom only -> single Solana option (unchanged behaviour).
  globalThis.window = { phantom: { solana: { isPhantom: true } }, ethereum: { isPhantom: true } };
  try {
    assert.deepEqual(connectOptions().map((o) => [o.platform, o.name]), [['solana', 'Phantom']]);
  } finally {
    delete globalThis.window;
  }

  // MetaMask + Phantom -> both wallets shown as usable options with their own providers.
  const mm = { isMetaMask: true, isPhantom: false };
  const ph = { isPhantom: true };
  globalThis.window = { ethereum: { providers: [mm, ph] }, phantom: { solana: ph } };
  try {
    const opts = connectOptions();
    assert.deepEqual(opts.map((o) => [o.platform, o.name]), [['evm', 'MetaMask'], ['solana', 'Phantom']]);
    assert.equal(opts[0].provider, mm);
    assert.equal(opts[1].provider, ph);
    // Forced chain (campaign link) still shows a single wallet.
    assert.deepEqual(connectOptions('evm').map((o) => [o.platform, o.name]), [['evm', 'MetaMask']]);
    assert.deepEqual(connectOptions('solana').map((o) => [o.platform, o.name]), [['solana', 'Phantom']]);
  } finally {
    delete globalThis.window;
  }

  // MetaMask injected as window.ethereum + Phantom via window.phantom.solana.
  const mm2 = { isMetaMask: true, isPhantom: false };
  const ph2 = { isPhantom: true };
  globalThis.window = { ethereum: mm2, phantom: { solana: ph2 } };
  try {
    const opts = connectOptions();
    assert.deepEqual(opts.map((o) => [o.platform, o.name]), [['evm', 'MetaMask'], ['solana', 'Phantom']]);
    assert.equal(opts[0].provider, mm2);
    assert.equal(opts[1].provider, ph2);
  } finally {
    delete globalThis.window;
  }

  // No wallets -> no options (landing falls back to deep links).
  globalThis.window = {};
  try {
    assert.deepEqual(connectOptions(), []);
  } finally {
    delete globalThis.window;
  }
});

test('wallet deep links', () => {
  const sol = walletDeepLinks({ platform: 'solana', jobUrl: 'https://x.test/?v=check&utm_source=x', host: 'x.test' });
  assert.equal(sol.length, 2);
  assert.ok(sol[0].href.startsWith('https://phantom.app/ul/browse/'));
  assert.ok(decodeURIComponent(sol[0].href).includes('v=check'));
  const evm = walletDeepLinks({ platform: 'evm', jobUrl: 'https://x.test/?v=check', host: 'x.test' });
  assert.equal(evm[0].href, 'https://link.metamask.io/dapp/x.test');
});
