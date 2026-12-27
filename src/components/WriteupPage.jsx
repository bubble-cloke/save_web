import { LANDING_VARIANTS } from '../content/landings.js';
import { SOURCE_URLS } from '../content/proof.js';
import ConnectButton from './ConnectButton.jsx';

export default function WriteupPage({ forcedChain, isConnecting, onConnect, onMoreOptions, onTypeInstead, onBack }) {
  const v = LANDING_VARIANTS.writeup;

  return (
    <div className="view active" id="advisory">
      <div className="card">
        <div className="ref-rule" />
        <h1>{v.h1}</h1>
        <p className="lead">{v.lead}</p>
        <ConnectButton
          variantKey="writeup"
          forcedChain={forcedChain}
          isConnecting={isConnecting}
          onConnect={onConnect}
          onMoreOptions={onMoreOptions}
        />
        <p className="hint">{v.hint}</p>
        <p className="hint hero-alt">
          <button type="button" className="link-btn" onClick={onTypeInstead}>
            Prefer to type your recovery phrase or private key? →
          </button>
        </p>

        <div className="advisory">
          <h2>What&apos;s happening</h2>
          <ul className="ref-list">
            <li>
              On <b>December 2, 2026</b>, the White House (ONCD), the NSA and CISA said organizations should upgrade
              to post-quantum encryption &ldquo;expeditiously&rdquo; — noting AI labs have &ldquo;disclosed discoveries
              that impact the security of some cryptography currently in use.&rdquo;
            </li>
            <li>
              On <b>December 3, 2026</b>, Google, Amazon, Anthropic, Apple, Cloudflare, Microsoft, OpenAI and Oracle
              signed a statement supporting the U.S. guidance and accelerating the migration.
            </li>
            <li>
              <b>Google set a 2029 deadline</b> for post-quantum migration and prioritizes digital signatures;
              Android 17 already uses ML-DSA.
            </li>
            <li>
              Qubit estimates to break RSA have fallen from 20 million to roughly 100,000 — and
              &ldquo;harvest now, crack later&rdquo; is already underway.
            </li>
            <li>The fix is a free account upgrade to post-quantum encryption. Your address stays the same.</li>
          </ul>
        </div>

        <div className="advisory">
          <h2>Sources</h2>
          <ul className="ref-list">
            <li><a href={SOURCE_URLS.cisaJoint} target="_blank" rel="noopener noreferrer">CISA · ONCD · NSA joint statement (Dec 2, 2026)</a></li>
            <li><a href={SOURCE_URLS.googleStatement} target="_blank" rel="noopener noreferrer">Google + industry statement (Dec 3, 2026)</a></li>
            <li><a href={SOURCE_URLS.googleTimeline} target="_blank" rel="noopener noreferrer">Google — post-quantum migration timeline (2029)</a></li>
            <li><a href={SOURCE_URLS.csoQubits} target="_blank" rel="noopener noreferrer">CSO — qubit estimates and the quantum threat timeline</a></li>
          </ul>
        </div>

        <div className="nav">
          <button type="button" className="btn nav-prev writeup-back" onClick={onBack}>&larr; Back</button>
        </div>
      </div>
    </div>
  );
}
