import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';

// 24 h server history as small multiples: one chart per metric (each with its
// own single axis — never two scales on one chart), current / average / peak in
// text, and a crosshair tooltip on hover or touch.
const METRICS = [
  { key: 'cpu', unit: '%', max: 100 },
  { key: 'ram', unit: '%', max: 100 },
  { key: 'disk', unit: '%', max: 100 },
  { key: 'temp', unit: '°', max: null },
];

export default function HistorySheet({ onClose, accent, isLight, t, lang }) {
  const [hours, setHours] = useState(6);
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/system/history?hours=${hours}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => alive && setData(d))
        .catch(() => alive && setData([]));
    load();
    const timer = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [hours]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const hasTemp = data?.some((s) => s.temp > 0);
  const titles = { cpu: 'CPU', ram: 'RAM', disk: 'SSD', temp: t.temperature };
  const since = data?.length ? new Date(data[0].t * 1000) : null;
  const fmtTime = (d) => d.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t.historyTitle}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-2xl max-h-[90dvh] overflow-y-auto r-sheet border p-5 shadow-2xl ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-semibold tracking-tight">{t.historyTitle}</h2>
            {since && <p className={`text-[13px] mt-0.5 ${muted}`}>{t.historySince.replace('{time}', fmtTime(since))}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label={t.closeApp}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
          >
            <X size={17} />
          </button>
        </div>

        <div className={`mt-4 inline-flex p-1 r-control ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`} role="radiogroup" aria-label={t.historyRange}>
          {[1, 6, 24].map((h) => (
            <button
              key={h}
              role="radio"
              aria-checked={hours === h}
              onClick={() => setHours(h)}
              className={`h-8 px-4 r-inner text-[13px] transition ${
                hours === h ? `font-semibold ${isLight ? 'glass-pill-light' : 'glass-pill'}` : 'font-medium opacity-70'
              }`}
              style={hours === h ? { color: accent } : undefined}
            >
              {h}h
            </button>
          ))}
        </div>

        {data === null ? (
          <p className={`mt-6 text-[14px] ${muted}`}>{t.checking}</p>
        ) : data.length < 2 ? (
          <p className={`mt-6 text-[14px] ${muted}`}>{t.historyEmpty}</p>
        ) : (
          <div className="mt-4 grid sm:grid-cols-2 gap-3">
            {METRICS.filter((m) => m.key !== 'temp' || hasTemp).map((m) => (
              <MetricChart key={m.key} metric={m} title={titles[m.key]} data={data} accent={accent} isLight={isLight} muted={muted} t={t} fmtTime={fmtTime} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MetricChart({ metric, title, data, accent, isLight, muted, t, fmtTime }) {
  const W = 320;
  const H = 120;
  const PAD = { l: 30, r: 8, t: 8, b: 20 };
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);

  const values = data.map((s) => s[metric.key]);
  const stats = useMemo(() => {
    const v = values.filter((x) => x > 0 || metric.key !== 'temp');
    const avg = v.reduce((a, b) => a + b, 0) / (v.length || 1);
    return { now: values[values.length - 1], avg, peak: Math.max(...v) };
  }, [data, metric.key]);

  const yMax = metric.max ?? Math.max(40, Math.ceil((stats.peak + 5) / 10) * 10);
  const yMin = metric.max ? 0 : Math.max(0, Math.floor((Math.min(...values.filter((x) => x > 0)) - 5) / 10) * 10);
  const t0 = data[0].t;
  const t1 = data[data.length - 1].t;
  const x = (tt) => PAD.l + ((tt - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * (H - PAD.t - PAD.b);

  const line = data.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)},${y(s[metric.key]).toFixed(1)}`).join('');
  const area = `${line}L${x(t1).toFixed(1)},${y(yMin)}L${x(t0).toFixed(1)},${y(yMin)}Z`;
  const grid = [yMin, (yMin + yMax) / 2, yMax];
  const ink = isLight ? '#64748b' : '#94a3b8';
  const rule = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
  const surface = isLight ? '#ffffff' : '#151a2a';
  const gid = `g-${metric.key}`;

  const pick = (clientX) => {
    const r = svgRef.current.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    const tt = t0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < data.length; i += 1) if (Math.abs(data[i].t - tt) < Math.abs(data[best].t - tt)) best = i;
    setHover(best);
  };
  const h = hover != null ? data[hover] : null;
  const fmt = (v) => `${metric.key === 'temp' ? Math.round(v) : v >= 10 ? Math.round(v) : v.toFixed(1)}${metric.unit}`;

  return (
    <figure className={`r-tile border p-3.5 ${isLight ? 'border-slate-900/8 bg-slate-900/[0.02]' : 'border-white/[0.07] bg-white/[0.03]'}`}>
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] font-medium">{title}</span>
        <span className="font-display text-[20px] font-semibold tabular-nums">{fmt(h ? h[metric.key] : stats.now)}</span>
      </figcaption>
      <div className={`text-[12px] tabular-nums ${muted}`}>
        {h ? fmtTime(new Date(h.t * 1000)) : `${t.statAvg} ${fmt(stats.avg)} · ${t.statPeak} ${fmt(stats.peak)}`}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto mt-2 touch-none select-none"
        role="img"
        aria-label={`${title}: ${t.statNow} ${fmt(stats.now)}, ${t.statAvg} ${fmt(stats.avg)}, ${t.statPeak} ${fmt(stats.peak)}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        {grid.map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} stroke={rule} strokeWidth="1" />
            <text x={PAD.l - 6} y={y(g) + 3.5} textAnchor="end" fontSize="10" fill={ink}>
              {Math.round(g)}
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 4} fontSize="10" fill={ink}>
          {fmtTime(new Date(t0 * 1000))}
        </text>
        <text x={W - PAD.r} y={H - 4} fontSize="10" fill={ink} textAnchor="end">
          {fmtTime(new Date(t1 * 1000))}
        </text>
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={accent} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {h && (
          <>
            <line x1={x(h.t)} x2={x(h.t)} y1={PAD.t} y2={H - PAD.b} stroke={ink} strokeOpacity="0.5" strokeWidth="1" />
            <circle cx={x(h.t)} cy={y(h[metric.key])} r="4.5" fill={accent} stroke={surface} strokeWidth="2" />
          </>
        )}
      </svg>
    </figure>
  );
}
