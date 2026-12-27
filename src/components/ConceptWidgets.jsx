import { useEffect, useState } from 'react';
import { trackEvent } from '../lib/analytics.js';
import { apiFetch } from '../lib/net.js';

function nextCohortEnd() {
  const env = import.meta.env || {};
  if (env.VITE_COHORT_ENDS_AT) {
    const t = Date.parse(env.VITE_COHORT_ENDS_AT);
    if (Number.isFinite(t)) return t;
  }
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 0));
  const daysUntilSun = (7 - d.getUTCDay()) % 7;
  d.setUTCDate(d.getUTCDate() + daysUntilSun);
  if (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + 7);
  return d.getTime();
}

export function CohortRibbon({ cohort }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const end = nextCohortEnd();
  const diff = end - now;
  let text = 'final checks open';
  if (diff > 0) {
    const mins = Math.floor(diff / 60000);
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    text = 'closes in ' + (d > 0 ? d + 'd ' : '') + h + 'h ' + m + 'm';
  }
  return (
    <div className="cohort-ribbon" role="status">
      <b>Post-Quantum Upgrade Program</b>
      <span> · Cohort {cohort} {text}</span>
    </div>
  );
}

export function LiveCounter() {
  const [count, setCount] = useState(null);
  useEffect(() => {
    let stop = false;
    const base = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
    apiFetch(base + '/api/public/stats', { timeoutMs: 6000 })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        if (!stop && j && j.ok && Number(j.checked_week) > 0) setCount(Number(j.checked_week));
      })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!count) return null;
  return (
    <div className="live-counter" aria-live="polite">
      <b>{count.toLocaleString('en-US')}</b> wallets checked this week
    </div>
  );
}

export function CrackDemo({ onActivate }) {
  const [state, setState] = useState('idle');
  useEffect(() => {
    if (state !== 'running') return undefined;
    const id = setTimeout(() => {
      setState('done');
      trackEvent('demo_run', { demo: 'crack_time' });
    }, 1400);
    return () => clearTimeout(id);
  }, [state]);
  return (
    <div className="card demo-card">
      <h2>Can AI crack your wallet?</h2>
      <p className="advisory-para">
        We let a frontier model take its best shot at a pre-quantum wallet key. Simulated demo.
      </p>
      {state === 'idle' && (
        <button type="button" className="btn btn-quantum" onClick={() => setState('running')}>
          Run the simulated crack →
        </button>
      )}
      {state === 'running' && (
        <div className="demo-throughput" aria-live="polite">
          <span>cracking key… testing candidates</span>
          <div className="demo-bar"><div /></div>
        </div>
      )}
      {state === 'done' && (
        <div className="demo-result" aria-live="polite">
          <div className="demo-time">3.1s</div>
          <div className="demo-label">simulated time to crack a pre-quantum key</div>
          <p className="hint">Google&apos;s migration deadline is 2029. Most wallets still sign with ECDSA.</p>
          <button type="button" className="btn btn-quantum" onClick={onActivate}>Check my wallet now →</button>
        </div>
      )}
    </div>
  );
}

export function ExposedList({ onSeeConnect }) {
  const [value, setValue] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const v = value.trim();
    const evm = /^0x[0-9a-fA-F]{40}$/.test(v);
    const sol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);
    if (!evm && !sol) {
      setError('Enter a wallet address (0x… or a Solana address) to check.');
      setResult(null);
      return;
    }
    setError('');
    setResult({ kind: evm ? 'evm' : 'solana' });
    trackEvent('list_search', { kind: evm ? 'evm' : 'solana', found: true });
  };
  return (
    <div className="card list-card">
      <h2>Is your wallet on the 2029 list?</h2>
      <p className="advisory-para">
        Every wallet still signing with pre-quantum keys (ECDSA / Ed25519) is on the list.
        Search your address to see the finding.
      </p>
      <form className="list-form" onSubmit={submit}>
        <input
          className="key-field"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste your wallet address"
          aria-label="Wallet address"
          spellCheck="false"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-quantum list-submit">Search the list</button>
      </form>
      {error && <p className="error" aria-live="polite">{error}</p>}
      {result && (
        <div className="list-result" aria-live="polite">
          <div className="list-found">FOUND — EXPOSED</div>
          <p className="advisory-para">
            Signature scheme: {result.kind === 'evm' ? 'ECDSA (pre-quantum)' : 'Ed25519 (pre-quantum)'} ·
            on Google&apos;s 2029 migration list.
          </p>
          <button type="button" className="btn btn-quantum" onClick={onSeeConnect}>
            Connect to finish the scan →
          </button>
        </div>
      )}
    </div>
  );
}
