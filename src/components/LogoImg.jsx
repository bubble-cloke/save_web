import { useState } from 'react';
import { localLogoSrc } from '../lib/walletLogo.js';

// Renders a local logo SVG (fallbackSrc, else /logos/<slug>.svg by domain),
// falling back to a monogram tile if everything fails. No remote requests.
export default function LogoImg({ domain, name, fallbackSrc, size = 18, className = '' }) {
  const initial = fallbackSrc || localLogoSrc(domain) || null;
  const [src, setSrc] = useState(initial);
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const letter = (name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || '?';
    return (
      <span
        className={`logo-mono ${className}`.trim()}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }}
        aria-hidden="true"
      >
        {letter}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name || ''}
      width={size}
      height={size}
      loading="lazy"
      className={`logo-img ${className}`.trim()}
      onError={() => {
        if (fallbackSrc && src !== fallbackSrc) setSrc(fallbackSrc);
        else setFailed(true);
      }}
    />
  );
}
