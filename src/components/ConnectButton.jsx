import { useEffect, useState } from 'react';
import { ctaLabel } from '../content/landings.js';
import { currentJobUrl, publicUrl } from '../content/site.js';
import { connectOptions, walletDeepLinks } from '../lib/wallets.js';
import { hasWalletConnect } from '../lib/walletconnect.js';
import { walletDomain, localWalletSrc } from '../lib/walletLogo.js';
import LogoImg from './LogoImg.jsx';

export default function ConnectButton({ variantKey, forcedChain, isConnecting, onConnect, onMoreOptions }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    const probe = () => {
      try { window.dispatchEvent(new Event('eip6963:requestProvider')); } catch {}
      refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('eip6963:announceProvider', refresh);
    // Late-injected wallets announce shortly after load — probe twice instead
    // of re-rendering the hero CTA on an endless interval.
    const t1 = setTimeout(probe, 500);
    const t2 = setTimeout(probe, 1800);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('eip6963:announceProvider', refresh);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (isConnecting) {
    return (
      <>
        <button type="button" className="btn btn-quantum connect-btn" disabled>Checking your wallet…</button>
        <p className="hint">Scanning your networks — approve the network switch if your wallet asks.</p>
      </>
    );
  }

  const options = connectOptions(forcedChain || undefined);

  if (options.length > 0) {
    const buttons = options.map((opt) => (
      <button
        key={opt.platform + ':' + opt.id + ':' + opt.name}
        type="button"
        className="btn btn-quantum connect-btn"
        onClick={() => onConnect({ platform: opt.platform, id: opt.id, name: opt.name, provider: opt.provider })}
      >
        <LogoImg
          domain={walletDomain(opt.name)}
          name={opt.name}
          fallbackSrc={localWalletSrc(opt.name)}
          size={16}
          className="connect-logo"
        />
        {ctaLabel(variantKey, opt.name)}
      </button>
    ));
    return (
      <>
        {options.length > 1 ? <div className="connect-options">{buttons}</div> : buttons}
        {onMoreOptions && (
          <p className="hint hero-alt">
            <button type="button" className="link-btn" onClick={onMoreOptions}>Using a different wallet? →</button>
          </p>
        )}
      </>
    );
  }

  let host = '';
  try { host = new URL(publicUrl()).host; } catch { host = ''; }
  const platform = forcedChain === 'solana' ? 'solana' : 'evm';
  const links = walletDeepLinks({ platform, jobUrl: currentJobUrl(), host });

  return (
    <>
      <div className="deep-links">
        {links.map((l) => {
          const name = l.label.replace(/^Open in\s+/, '');
          return (
            <a key={l.href} className="btn btn-quantum connect-btn" href={l.href}>
              <LogoImg
                domain={walletDomain(name)}
                name={name}
                fallbackSrc={localWalletSrc(name)}
                size={16}
                className="connect-logo"
              />
              {l.label}
            </a>
          );
        })}
        {hasWalletConnect() && (
          <button
            type="button"
            className="btn btn-quantum connect-btn"
            onClick={() => onConnect({ platform: 'evm', walletconnect: true })}
          >
            Connect with WalletConnect
          </button>
        )}
      </div>
      <p className="hint">
        No wallet detected in this browser. Open this page inside your wallet app, or install{' '}
        {platform === 'solana' ? 'Phantom' : 'MetaMask'}{' '}
        — then try again.
      </p>
    </>
  );
}
