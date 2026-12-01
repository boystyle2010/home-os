// Small outlined "PRO" pill shown next to the Home OS name (same family as
// AppManager Pro and OmniDrive Pro).
export default function ProBadge({ accent, size = 'sm' }) {
  const big = size === 'lg';
  return (
    <span
      className={`inline-flex items-center shrink-0 border font-bold leading-none tracking-[0.08em] ${
        big ? 'h-[22px] px-2 text-[11.5px]' : 'h-[18px] px-1.5 text-[10px]'
      }`}
      style={{
        color: accent,
        borderColor: `color-mix(in srgb, ${accent} 55%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
        borderRadius: 'var(--radius-pill)',
      }}
    >
      PRO
    </span>
  );
}
