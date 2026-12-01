// Small "PRO" glass pill next to the Home OS name (same family as AppManager
// Pro and OmniDrive Pro). The text is trimmed to its cap height so the letters
// sit exactly in the middle of the pill.
export default function ProBadge({ accent, isLight = false, size = 'sm' }) {
  const big = size === 'lg';
  return (
    <span
      className={`pro-badge ${isLight ? 'glass-pill-light' : 'glass-pill'} inline-flex items-center justify-center shrink-0 font-bold tracking-[0.1em] ${
        big ? 'h-[22px] pl-[9px] pr-[7.5px] text-[11px]' : 'h-[19px] pl-[7.5px] pr-[6px] text-[9.5px]'
      }`}
      style={{ color: accent, borderRadius: 'var(--radius-pill)', transform: big ? undefined : 'translateY(-0.5px)' }}
    >
      <span className="pro-badge-text">PRO</span>
    </span>
  );
}
