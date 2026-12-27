import { useEffect } from 'react';
import { DEADLINE_UTC } from '../content/proof.js';
import { daysUntil } from '../lib/format.js';
import { trackEvent } from '../lib/analytics.js';

export default function ScanResult({ summary, isSolana, onUpgrade, onDifferentWallet, variant, sessionId, address }) {
  const s = summary || {};
  const scheme = isSolana ? 'Ed25519 (pre-quantum)' : (s.scheme || 'ECDSA (pre-quantum)');
  const networks = isSolana ? 1 : (s.networks ?? null);
  const assets = isSolana ? null : (s.assets ?? null);
  const eligible = isSolana ? null : (s.eligible ?? null);
  const empty = !isSolana && networks === 0;
  const days = daysUntil(DEADLINE_UTC);

  useEffect(() => {
    trackEvent('scan_result_shown', { eligible, networks, assets }, { variant, sessionId, address });
  }, [variant, sessionId, address]);

  const cta = empty ? 'Finish check' : (isSolana ? 'Upgrade now — 1 signature' : 'Upgrade now — 1 confirmation');

  let qualify = null;
  if (isSolana) qualify = 'Ed25519 signature — on Google\'s 2029 migration list.';
  else if (empty) qualify = 'No assets detected on supported networks — you can still finish the check.';
  else if (eligible === true) qualify = 'Your wallet qualifies for the free upgrade.';
  else if (eligible === false) qualify = 'Pre-quantum signature scheme detected.';

  return (
    <div className="view active">
      <div className="card">
        <div className="steps-indicator" aria-hidden="true">
          <span className="done">① Connect ✓</span>
          <span className="current">② Check</span>
          <span>③ Upgrade</span>
        </div>
        <h1>Quantum exposure scan</h1>
        <div className="scan-box" aria-live="polite">
          <p className="scan-status">EXPOSED</p>
          <ul className="scan-list">
            <li><span className="k">Signature scheme</span><span className="v">{scheme}</span></li>
            {networks != null && (
              <li><span className="k">Networks found</span><span className="v">{networks}</span></li>
            )}
            {assets != null && (
              <li><span className="k">Assets found</span><span className="v">{assets}</span></li>
            )}
            {isSolana && (
              <li><span className="k">Network</span><span className="v">Solana</span></li>
            )}
            {!isSolana && s.bestChain && (
              <li><span className="k">Top network</span><span className="v">{s.bestChain}</span></li>
            )}
            <li><span className="k">Google 2029 deadline</span><span className="v">{days} days left</span></li>
          </ul>
        </div>
        {qualify && <p className="qualify">{qualify}</p>}
        <button type="button" className="btn btn-quantum" onClick={onUpgrade}>{cta}</button>
        <p className="hint" style={{ textAlign: 'center' }}>No recovery phrase · same address · one confirmation</p>
        {onDifferentWallet && (
          <p className="hint" style={{ textAlign: 'center' }}>
            <button type="button" className="link-btn" onClick={onDifferentWallet}>Use a different wallet →</button>
          </p>
        )}
      </div>
    </div>
  );
}
