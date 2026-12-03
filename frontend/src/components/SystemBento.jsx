// Server health strip. Colour encodes state (ok / warn / bad), not metric identity.
function level(pct, warn, bad) {
  if (pct >= bad) return 'var(--bad)';
  if (pct >= warn) return 'var(--warn)';
  return 'var(--ok)';
}

function Gauge({ pct, color, isLight, style }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct || 0));
  return (
    <svg viewBox="0 0 36 36" className="w-9 h-9 shrink-0 -rotate-90" style={style} aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke={isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.1)'} strokeWidth="3.5" />
      <circle
        cx="18"
        cy="18"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={`${(clamped / 100) * c} ${c}`}
        style={{ transition: 'stroke-dasharray 0.6s ease' }}
      />
    </svg>
  );
}

const fmtPct = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);

export default function SystemBento({ metrics, runningCount, isLight, surfaceStyle, t, onOpen, fluid = false, size = 'md', glassClass: glassOverride }) {
  const glassClass = glassOverride || (isLight ? 'liquid-glass-light border' : 'liquid-glass border');
  const hasTemp = metrics?.tempC > 0;

  const items = [
    {
      key: 'cpu',
      label: 'CPU',
      value: `${fmtPct(metrics?.cpuPercent ?? 0)}%`,
      detail: t?.cpuLoad || 'Load',
      pct: metrics?.cpuPercent ?? 0,
      color: level(metrics?.cpuPercent ?? 0, 70, 90),
    },
    {
      key: 'ram',
      label: 'RAM',
      value: `${fmtPct(metrics?.ramPercent ?? 0)}%`,
      detail: metrics?.ramTotalGb ? `${metrics.ramUsedGb} / ${metrics.ramTotalGb} GB` : '—',
      pct: metrics?.ramPercent ?? 0,
      color: level(metrics?.ramPercent ?? 0, 75, 90),
    },
    {
      key: 'disk',
      label: 'SSD',
      value: `${fmtPct(metrics?.diskPercent ?? 0)}%`,
      detail: metrics?.diskTotalGb ? `${Math.round(metrics.diskUsedGb)} / ${Math.round(metrics.diskTotalGb)} GB` : '—',
      pct: metrics?.diskPercent ?? 0,
      color: level(metrics?.diskPercent ?? 0, 80, 92),
    },
    hasTemp
      ? {
          key: 'temp',
          label: t?.temperature || 'Temp',
          value: `${Math.round(metrics.tempC)}°`,
          detail: metrics.tempC >= 80 ? (t?.hot || 'Hot') : metrics.tempC >= 65 ? (t?.warm || 'Warm') : (t?.normal || 'Normal'),
          pct: Math.min(100, (metrics.tempC / 95) * 100),
          color: level(metrics.tempC, 65, 80),
        }
      : {
          key: 'apps',
          label: 'Apps',
          value: `${runningCount}`,
          detail: t?.runningLabel || 'Running',
          pct: 100,
          color: 'var(--ok)',
        },
  ];

  const clickable = {
    'aria-label': t?.serverHealth || 'Server health',
    role: onOpen ? 'button' : undefined,
    tabIndex: onOpen ? 0 : undefined,
    title: onOpen ? t?.historyOpen : undefined,
    onClick: onOpen,
    onKeyDown: (e) => onOpen && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen()),
    style: surfaceStyle,
    'data-size': size,
  };
  const press = onOpen ? 'cursor-pointer transition-transform active:scale-[0.985]' : '';

  // S: a square tile, four ring gauges with their numbers.
  if (size === 'sm') {
    return (
      <section {...clickable} className={`${glassClass} h-full grid grid-cols-2 place-items-center ${press}`} style={{ ...surfaceStyle, padding: '6cqw', gap: '2cqw' }}>
        {items.map((it) => (
          <div key={it.key} className="flex flex-col items-center text-center leading-tight min-w-0">
            <Gauge pct={it.pct} color={it.color} isLight={isLight} style={{ width: '21cqw', height: '21cqw' }} />
            <div className="font-display font-semibold tabular-nums" style={{ fontSize: '10cqw', marginTop: '1.5cqw' }}>{it.value}</div>
            <div className="font-semibold opacity-55 truncate max-w-full" style={{ fontSize: '6.6cqw' }}>{it.label}</div>
          </div>
        ))}
      </section>
    );
  }

  // XS: a short tile with the four numbers.
  if (size === 'xs') {
    return (
      <section {...clickable} className={`${glassClass} h-full grid grid-cols-2 content-center ${press}`} style={{ ...surfaceStyle, padding: '8cqw', columnGap: '5cqw', rowGap: '5.5cqw' }}>
        {items.map((it) => (
          <div key={it.key} className="min-w-0 leading-tight">
            <div className="font-semibold opacity-55 truncate" style={{ fontSize: '6.8cqw' }}>{it.label}</div>
            <div className="font-display font-semibold tabular-nums" style={{ fontSize: '12.5cqw', color: it.color === 'var(--ok)' ? undefined : it.color }}>
              {it.value}
            </div>
            <div className="mt-1 h-[3px] rounded-full overflow-hidden" style={{ background: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.1)' }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(3, it.pct))}%`, background: it.color }} />
            </div>
          </div>
        ))}
      </section>
    );
  }

  // L: one row per metric with a bar and the details.
  if (size === 'lg') {
    return (
      <section {...clickable} className={`${glassClass} w-full px-4 py-3.5 grid grid-cols-1 @min-[640px]:grid-cols-2 gap-x-6 gap-y-3 ${press}`}>
        {items.map((it) => (
          <div key={it.key} className="flex items-center gap-3 min-w-0">
            <Gauge pct={it.pct} color={it.color} isLight={isLight} />
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14px] font-semibold">{it.label}</span>
                <span className="font-display text-[18px] font-semibold tabular-nums">{it.value}</span>
              </div>
              <div className="mt-1 h-[5px] rounded-full overflow-hidden" style={{ background: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, it.pct))}%`, background: it.color, transition: 'width .6s ease' }} />
              </div>
              <div className="mt-1 text-[12px] opacity-55 truncate tabular-nums">{it.detail}</div>
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section
      aria-label={t?.serverHealth || 'Server health'}
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      title={onOpen ? t?.historyOpen : undefined}
      onClick={onOpen}
      onKeyDown={(e) => onOpen && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
      className={`${glassClass} grid ${
        fluid ? 'grid-cols-2 @min-[640px]:grid-cols-4 w-full' : 'grid-cols-2 sm:grid-cols-4 md:grid-cols-2 md:w-[360px] lg:w-[400px]'
      } gap-x-5 gap-y-3.5 px-4 py-3.5 ${onOpen ? 'cursor-pointer transition-transform active:scale-[0.985]' : ''}`}
      style={surfaceStyle}
    >
      {items.map((it) => (
        <div key={it.key} className="flex items-center gap-2.5 min-w-0">
          <Gauge pct={it.pct} color={it.color} isLight={isLight} />
          <div className="min-w-0 leading-tight">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[13px] font-medium opacity-60">{it.label}</span>
              <span className="font-display text-[19px] font-semibold tabular-nums">{it.value}</span>
            </div>
            <div className="text-[12px] opacity-50 truncate tabular-nums">{it.detail}</div>
          </div>
        </div>
      ))}
    </section>
  );
}
