import { FAQ_ITEMS } from '../content/proof.js';

export default function Faq() {
  return (
    <div className="faq">
      {FAQ_ITEMS.map((item, i) => (
        <details className="faq-item" key={i}>
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}
    </div>
  );
}
