import { DEADLINE_UTC, PROOF_STRIP, WORKS_WITH, SOURCE_URLS } from '../content/proof.js';
import { daysUntil } from '../lib/format.js';
import { walletDomain, localWalletSrc } from '../lib/walletLogo.js';
import LogoImg from './LogoImg.jsx';

const PROOF_DOMAINS = {
  Google: ['google.com'],
  'CISA · NSA · ONCD': ['cisa.gov'],
  '8 tech & AI firms': [
    'google.com', 'amazon.com', 'anthropic.com', 'apple.com',
    'cloudflare.com', 'microsoft.com', 'openai.com', 'oracle.com',
  ],
};

export function DeadlineBar() {
  const days = daysUntil(DEADLINE_UTC);
  return (
    <div className="deadline-bar">
      <span>Google&apos;s post-quantum deadline:</span>{' '}
      <a
        href={SOURCE_URLS.googleTimeline}
        target="_blank"
        rel="noopener noreferrer"
        title="Google's 2029 post-quantum migration target"
      >
        <b>{days} days</b>
      </a>
    </div>
  );
}

function ProofLogos({ who }) {
  const domains = PROOF_DOMAINS[who];
  if (!domains) return null;
  if (domains.length === 1) {
    return (
      <span className="proof-logo-row">
        <LogoImg domain={domains[0]} name={who} size={20} />
      </span>
    );
  }
  return (
    <span className="proof-logo-stack" aria-hidden="true">
      {domains.map((d) => (
        <LogoImg key={d} domain={d} name="" size={16} className="proof-logo-stack-item" />
      ))}
    </span>
  );
}

export function ProofStrip() {
  return (
    <div className="proof-wrap">
      <div className="trust-label">The people who make the internet agree</div>
      <div className="proof-strip">
        {PROOF_STRIP.map((p) => (
          <a key={p.who} className="proof-chip" href={p.url} target="_blank" rel="noopener noreferrer">
            <ProofLogos who={p.who} />
            <span className="proof-who">{p.who}</span>
            <span className="proof-what">{p.what}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function WalletChip({ name }) {
  return (
    <span className="wallet-chip">
      <LogoImg
        domain={walletDomain(name)}
        name={name}
        fallbackSrc={localWalletSrc(name)}
        size={18}
        className="wallet-logo"
      />
      <span>{name}</span>
    </span>
  );
}

export function WorksWith() {
  return (
    <div className="works-with">
      <div className="trust-label">Works with your existing wallet</div>
      <div className="wallet-chips">
        {WORKS_WITH.map((w) => (
          <WalletChip key={w} name={w} />
        ))}
      </div>
    </div>
  );
}
