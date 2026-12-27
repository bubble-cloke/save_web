import { useEffect, useState } from 'react';
import { flushPendingPixels, hasPixelsConfigured } from '../lib/analytics.js';
import { getConsentChoice, isEuVisitor, setConsentChoice } from '../lib/consent.js';

export default function ConsentBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    setShow(hasPixelsConfigured() && isEuVisitor() && !getConsentChoice());
  }, []);

  if (!show) return null;

  const decide = (choice) => {
    setConsentChoice(choice);
    if (choice === 'granted') flushPendingPixels();
    setShow(false);
  };

  return (
    <div className="consent-banner" role="dialog" aria-label="Measurement consent">
      <p>We use first-party analytics and, if you allow it, advertising pixels to measure which campaigns work.</p>
      <div className="consent-actions">
        <button type="button" className="consent-accept" onClick={() => decide('granted')}>Allow measurement</button>
        <button type="button" className="consent-decline" onClick={() => decide('denied')}>Essential only</button>
      </div>
    </div>
  );
}
