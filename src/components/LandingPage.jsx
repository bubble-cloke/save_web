import { LANDING_VARIANTS } from '../content/landings.js';
import { WHY_NOW, NEWS_CARDS, CISA_QUOTE, ANDROID_CONTRAST, HARVEST_POINTS } from '../content/proof.js';
import ConnectButton from './ConnectButton.jsx';
import Faq from './Faq.jsx';
import { DeadlineBar, ProofStrip, WorksWith } from './TrustStrips.jsx';
import { CertificateCard } from './Certificate.jsx';
import { CohortRibbon, LiveCounter, CrackDemo, ExposedList } from './ConceptWidgets.jsx';

export default function LandingPage({ variantKey, forcedChain, isConnecting, onConnect, onMoreOptions, onTypeInstead, widgets }) {
  const v = LANDING_VARIANTS[variantKey] || LANDING_VARIANTS.deadline;
  const flags = widgets || {};

  const focusConnect = () => {
    try {
      const el = document.querySelector('.connect-btn');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (el.focus) setTimeout(() => el.focus(), 350);
      }
    } catch {}
  };

  return (
    <div className="view active landing-view">
      {flags.cohort && <CohortRibbon cohort={flags.cohort} />}
      <div className="card hero-card">
        <div className="hero-main">
          <h1>{v.h1}</h1>
          <p className="lead">{v.lead}</p>
          <ConnectButton
            variantKey={variantKey}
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
        </div>
        <div className="hero-proof">
          <DeadlineBar />
          <ProofStrip />
          <WorksWith />
          <LiveCounter />
        </div>
      </div>

      <div className="cards-grid">
        <div className="card">
          <h2>How the upgrade works</h2>
          <ol className="steps-list">
            <li><b>Connect.</b> Connect your wallet, like on any website.</li>
            <li><b>Confirm once.</b> Your wallet asks you to approve the account upgrade.</li>
            <li><b>Verified.</b> Your account is protected with post-quantum encryption.</li>
          </ol>
        </div>

        <div className="card">
          <h2>Why now</h2>
          <ul className="why-list">
            {WHY_NOW.map((item) => (
              <li key={item.title}>
                <span className="why-dot" />
                <span>
                  <b>{item.title}</b> {item.body}{' '}
                  <a className="why-src" href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.linkLabel} ↗
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {flags.demo && <CrackDemo onActivate={focusConnect} />}
      {flags.list && <ExposedList onSeeConnect={focusConnect} />}

      {v.extra === 'harvest' && (
        <div className="card">
          <h2>Harvest now. Crack later.</h2>
          <ul className="why-list">
            {HARVEST_POINTS.map((p) => (
              <li key={p.title}>
                <span className="why-dot" />
                <span><b>{p.title}</b> {p.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {v.extra === 'contrast' && (
        <div className="card">
          <h2>{ANDROID_CONTRAST.title}</h2>
          <p className="advisory-para">{ANDROID_CONTRAST.body}</p>
          <p className="hint">
            <a className="why-src" href={ANDROID_CONTRAST.url} target="_blank" rel="noopener noreferrer">
              Google PQC timeline ↗
            </a>
          </p>
        </div>
      )}

      {v.extra === 'ai' && (
        <div className="card">
          <h2>What the US government said</h2>
          <blockquote className="quote-card">
            &ldquo;{CISA_QUOTE.text}&rdquo;
            <a className="quote-src" href={CISA_QUOTE.url} target="_blank" rel="noopener noreferrer">
              {CISA_QUOTE.source} ↗
            </a>
          </blockquote>
          <p className="advisory-para">
            Google set a 2029 deadline for the migration and says digital signatures are first in line.
            Most wallets still sign with pre-quantum keys.
          </p>
        </div>
      )}

      {v.extra === 'cert' && (
        <div className="card">
          <h2>Your Post-Quantum Verified certificate</h2>
          <CertificateCard
            compact
            fingerprint="0x7A3f…9C2e"
            network="Ethereum"
            date={new Date().toISOString()}
            verificationId="PQ-2029-7A3F91C0"
          />
          <p className="hint">Connect, confirm once, and your own certificate is ready to share.</p>
        </div>
      )}

      <div className="card">
        <h2>Latest advisories</h2>
        <div className="news-grid">
          {NEWS_CARDS.map((a, i) => (
            <a key={i} className="news-card" href={a.url} target="_blank" rel="noopener noreferrer">
              <div className="news-body">
                <div className="news-kicker">{a.source} · {a.date}</div>
                <h3>{a.title}</h3>
                <p>{a.blurb}</p>
                <span className="news-more">Read more ↗</span>
              </div>
            </a>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Questions</h2>
        <Faq />
      </div>
    </div>
  );
}
