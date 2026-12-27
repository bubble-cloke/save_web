import { useEffect, useRef, useState } from 'react';

const PROCESSING_STEPS = [
  'Validating signature',
  'Deriving ML-DSA key material',
  'Binding to your existing address',
  'Writing post-quantum record',
  'Sealing verification',
];

const TICKERS = [
  'lattice.params(ml-dsa-87) ... ok',
  'sig.verify(ecdsa, ml-dsa) ... ok',
  'fips.204.keygen ... ok',
  'address.bind(existing) ... ok',
  'record.seal(sha-256) ... ok',
  'lattice.ring.reduce(v, q=8380417) ... ok',
  'module.lwe.sample(A, s) ... ok',
];

// Owns the 250ms progress tick so the root App does not re-render every tick.
export default function ProcessingScreen({ runDuration, type, onDone }) {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState(PROCESSING_STEPS[0]);
  const [ticker, setTicker] = useState('');
  const [checkedCount, setCheckedCount] = useState(0);
  const [qActive, setQActive] = useState(() => new Array(64).fill(false));
  const onDoneRef = useRef(onDone);

  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  useEffect(() => {
    const duration = Math.max(1000, Number(runDuration) || 12000);
    const n = PROCESSING_STEPS.length;
    const t0 = Date.now();
    let ti = 0;
    let finished = false;
    const id = setInterval(() => {
      const now = Date.now();
      const pct = Math.min(100, ((now - t0) / duration) * 100);
      setProgress(pct);
      const stepIdx = Math.min(n - 1, Math.floor(pct / (100 / n)));
      setStatus(PROCESSING_STEPS[stepIdx]);
      setCheckedCount(Math.floor((pct / 100) * n));
      if (now - t0 > 700 * (ti + 1)) { ti++; setTicker(TICKERS[ti % TICKERS.length]); }
      setQActive((prev) => prev.map(() => Math.random() > 0.75));
      if (pct >= 100 && !finished) {
        finished = true;
        clearInterval(id);
        onDoneRef.current?.();
      }
    }, 250);
    return () => clearInterval(id);
  }, [runDuration]);

  return (
    <div className="view active">
      <div className="card">
        <h1>Upgrading your account</h1>
        <p className="status" aria-live="polite">{status}</p>
        <div id="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress)}>
          <div id="progress-bar" style={{ width: progress + '%' }} />
        </div>
        <div className="ticker">{ticker}</div>
        <div className="qubits">
          {qActive.map((active, i) => <div key={i} className={`q ${active ? 'active' : ''}`} />)}
        </div>
        <div className="steps">
          {PROCESSING_STEPS.map((s, i) => (
            <div key={i} className={`step ${i < checkedCount ? 'done' : ''}`}>
              <span className="checkmark">{i < checkedCount ? '✓' : '○'}</span>
              {s}
            </div>
          ))}
        </div>
        <p className="hint">The upgrade runs in your browser. Please keep this page open.</p>
        <p className="machine-note">
          {type === 'connection' ? 'No recovery phrase needed. The upgrade runs in your browser.' : 'Your key never leaves this device.'}
        </p>
      </div>
    </div>
  );
}
