export default function OptionRow({ selected, onClick, children, disabled }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={!!selected}
      className={'opt' + (selected ? ' selected' : '')}
      onClick={onClick}
      disabled={disabled}
    >
      <span className={'radio-dot' + (selected ? ' on' : '')} aria-hidden="true" />
      <span className="opt-label">{children}</span>
    </button>
  );
}
