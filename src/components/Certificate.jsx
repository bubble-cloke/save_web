import { useEffect, useState } from 'react';
import { publicUrl, shareLinks } from '../content/site.js';
import { dateStamp, formatDateShort } from '../lib/format.js';
import { trackEvent } from '../lib/analytics.js';

export function CertificateCard({ fingerprint, network, date, verificationId, compact }) {
  return (
    <div className={'cert-card' + (compact ? ' compact' : '')}>
      <div className="cert-ribbon">2029-READY</div>
      <div className="cert-seal" aria-hidden="true">✓</div>
      <div className="cert-kicker">Certificate of Migration</div>
      <div className="cert-title">Post-Quantum Verified</div>
      <div className="cert-rows">
        <div><span>Holder</span><b>{fingerprint || '—'}</b></div>
        <div><span>Standard</span><b>ML-DSA-87 (FIPS 204)</b></div>
        <div><span>Network</span><b>{network || '—'}</b></div>
        <div><span>Verified</span><b><time dateTime={date}>{formatDateShort(date)}</time></b></div>
      </div>
      <div className="cert-id">Verification ID · {verificationId}</div>
    </div>
  );
}

export function ShareButtons({ url, text, onShare }) {
  const [copied, setCopied] = useState(false);
  const links = shareLinks({ url, text });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      try {
        const t = document.createElement('textarea');
        t.value = url;
        document.body.appendChild(t);
        t.select();
        document.execCommand('copy');
        t.remove();
      } catch {}
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    if (onShare) onShare('copy');
  };
  return (
    <div className="share-row">
      <a
        className="share-btn"
        href={links.x}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onShare && onShare('x')}
      >
        Share on X
      </a>
      <a
        className="share-btn"
        href={links.telegram}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onShare && onShare('telegram')}
      >
        Telegram
      </a>
      <button type="button" className="share-btn" onClick={copy}>{copied ? 'Copied ✓' : 'Copy link'}</button>
    </div>
  );
}

export default function CertificateScreen({ params, onCheck }) {
  const id = String(params?.id || 'PQ-2029-00000000').slice(0, 32);
  const fp = String(params?.fp || '—').slice(0, 40);
  const network = String(params?.network || '—').slice(0, 40);
  const date = params?.date || new Date().toISOString();

  useEffect(() => {
    trackEvent('certificate_view', { cert: id, standalone: true });
  }, [id]);

  const url = publicUrl() + '/?cert=' + encodeURIComponent(id) + '&fp=' + encodeURIComponent(fp) +
    '&n=' + encodeURIComponent(network) + '&d=' + dateStamp(date);
  const text = "My wallet is Post-Quantum Verified for Google's 2029 deadline. Check yours:";

  return (
    <div className="view active">
      <div className="card cert-screen">
        <CertificateCard fingerprint={fp} network={network} date={date} verificationId={id} />
        <ShareButtons url={url} text={text} />
        <button type="button" className="btn btn-quantum" onClick={onCheck}>Check your wallet</button>
        <p className="hint">Post-Quantum Verified certificates are issued after a free 60-second wallet checkup.</p>
      </div>
    </div>
  );
}
