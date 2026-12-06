// Home-screen widgets added in 0.11.0: per-container CPU / RAM, network throughput,
// uptime, bookmarks. Data: /api/containers/stats, /api/system/network,
// /api/system/uptime (polled only while the page is visible); bookmarks live in the
// widget itself (Settings `widgets[].links`).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, TimerReset, Trash2, X } from 'lucide-react';
import { Card, Title } from './Widgets';
import { openWeb } from './HomeDock';

// GET a JSON endpoint every `ms` while the page is visible (and once on return).
export function usePoll(url, ms) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    let timer = null;
    if (!url) return undefined;
    const load = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        if (alive) {
          setData(d);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      }
      if (alive) timer = setTimeout(load, ms);
    };
    load();
    const wake = () => !document.hidden && load();
    document.addEventListener('visibilitychange', wake);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [url, ms]);
  return { data, error };
}

export const fmtBytes = (b, digits = 1) => {
  if (b == null || !Number.isFinite(b)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = b;
  while (v >= 1000 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(digits)} ${u[i]}`;
};
const fmtRate = (b) => `${fmtBytes(b)}/s`;

// 93784 s → "1 ngày 2 giờ" / "1d 2h".
export function fmtDuration(sec, t, long = false) {
  if (sec == null || !Number.isFinite(sec)) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const part = (n, k) => (long ? t[`dur_${k}`].replace('{n}', n) : `${n}${t[`dur_${k}_short`]}`);
  if (d > 0) return h ? `${part(d, 'd')} ${part(h, 'h')}` : part(d, 'd');
  if (h > 0) return m ? `${part(h, 'h')} ${part(m, 'm')}` : part(h, 'h');
  return part(Math.max(1, m), 'm');
}

// Duration as big numbers with small units ("12 days 5 h"), on one line.
function durParts(sec) {
  if (sec == null || !Number.isFinite(sec)) return [];
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return h ? [[d, 'd'], [h, 'h']] : [[d, 'd']];
  if (h > 0) return m ? [[h, 'h'], [m, 'm']] : [[h, 'h']];
  return [[Math.max(1, m), 'm']];
}
// Largest unit only ("12 days"), for small tiles.
const shortDur = (sec, t) => durParts(sec).slice(0, 1).map(([n, k]) => `${n}${t[`dur_${k}_short`]}`).join('') || '—';

export function BigDuration({ sec, t, numClass, unitClass = 'font-sans text-[0.5em] font-semibold opacity-70', ...rest }) {
  const parts = durParts(sec);
  if (!parts.length) return <span className={numClass} {...rest}>—</span>;
  return (
    <span className="whitespace-nowrap" {...rest}>
      {parts.map(([n, k], i) => (
        <span key={k}>
          {i > 0 && ' '}
          <span className={numClass}>{n}</span>
          <span className={unitClass}>{t[`dur_${k}_short`]}</span>
        </span>
      ))}
    </span>
  );
}

function Bar({ value, color }) {
  return (
    <span className="block h-[5px] rounded-full bg-current/10 overflow-hidden" style={{ backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)' }}>
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, Math.min(100, value || 0))}%`, backgroundColor: color }} />
    </span>
  );
}

const Empty = ({ text }) => <div className="flex-1 grid place-items-center text-center text-[12.5px] opacity-60 px-2">{text}</div>;

// ── CPU / RAM per container ─────────────────────────────────────────────
export function ContainersWidget({ size, variant = 'cpu', glassClass, surfaceStyle, t, iconFor, nameFor }) {
  const { data, error } = usePoll('/api/containers/stats', 10000);
  const list = (data?.containers || []).filter((c) => !c.hidden);
  const byMem = variant === 'mem';
  const sorted = [...list].sort((a, b) => (byMem ? b.memBytes - a.memBytes : b.cpuPercent - a.cpuPercent));
  const cpuSum = list.reduce((n, c) => n + (c.cpuPercent || 0), 0);
  const memSum = list.reduce((n, c) => n + (c.memBytes || 0), 0);
  const title = t.widget_containers;
  const cpuColor = '#34d399';
  const memColor = '#a78bfa';
  const status = !data ? (error ? t.widgetLoadFailed : t.loading) : data.available === false ? t.containersNoDocker : list.length === 0 ? t.containersNone : null;
  const name = (c) => nameFor?.(c) || c.name;

  if (size === 'xs' || size === 'sm') {
    const rows = size === 'sm' ? sorted.slice(0, 3) : [];
    return (
      <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" data-size={size} data-widget-containers aria-label={title}>
        <Title type="containers" text={title} />
        {status ? (
          <Empty text={status} />
        ) : (
          <>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="font-display text-[24px] font-semibold tabular-nums leading-none">{byMem ? fmtBytes(memSum) : `${Math.round(cpuSum)}%`}</span>
              <span className="text-[11.5px] opacity-60 truncate">{byMem ? t.containersRam : t.containersCpu}</span>
            </div>
            <div className="text-[11.5px] opacity-60">{t.containersRunning.replace('{n}', list.length)}</div>
            {rows.length > 0 && (
              <ul className="mt-auto space-y-1.5 pt-2">
                {rows.map((c) => (
                  <li key={c.id} className="text-[12px] leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span className="flex-1 truncate font-medium">{name(c)}</span>
                      <span className="tabular-nums opacity-70">{byMem ? fmtBytes(c.memBytes) : `${c.cpuPercent}%`}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
    );
  }
  const rows = sorted.slice(0, size === 'lg' ? 8 : 4);
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" data-size={size} data-widget-containers aria-label={title}>
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <Title type="containers" text={title} />
        </div>
        {!status && (
          <span className="text-[11.5px] opacity-60 tabular-nums shrink-0">
            {t.containersCpu} {Math.round(cpuSum)}% · {t.containersRam} {fmtBytes(memSum)}
          </span>
        )}
      </div>
      {status ? (
        <Empty text={status} />
      ) : (
        <ul className="mt-2.5 space-y-2">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-2.5" data-container-row={c.rawName}>
              {iconFor && <span className="shrink-0">{iconFor(c)}</span>}
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 text-[13px] leading-tight">
                  <span className="flex-1 truncate font-medium">{name(c)}</span>
                  <span className="tabular-nums text-[12px] shrink-0" style={{ color: cpuColor }}>
                    {c.cpuPercent}%
                  </span>
                  <span className="tabular-nums text-[12px] shrink-0 w-[64px] text-right" style={{ color: memColor }}>
                    {fmtBytes(c.memBytes)}
                  </span>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  <Bar value={c.cpuPercent} color={cpuColor} />
                  <Bar value={c.memPercent} color={memColor} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── Network throughput ──────────────────────────────────────────────────
function Spark({ points, h = 44 }) {
  if (!points || points.length < 2) return <div style={{ height: h }} />;
  const W = 200;
  const max = Math.max(1, ...points.map((p) => Math.max(p.rx, p.tx)));
  const path = (k) =>
    points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * W).toFixed(1)} ${(h - 2 - (p[k] / max) * (h - 6)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="w-full block" style={{ height: h }} aria-hidden>
      <path d={`${path('rx')} L${W} ${h} L0 ${h} Z`} fill="#38bdf8" fillOpacity="0.15" />
      <path d={path('rx')} fill="none" stroke="#38bdf8" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
      <path d={path('tx')} fill="none" stroke="#f472b6" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function NetworkWidget({ size, glassClass, surfaceStyle, t }) {
  const { data, error } = usePoll('/api/system/network', 5000);
  const title = t.widget_network;
  const rates = (
    <div className={`flex ${size === 'md' ? 'gap-5' : 'flex-col gap-0.5'} tabular-nums`}>
      <span className="flex items-center gap-1">
        <ArrowDown size={14} className="text-sky-400" aria-label={t.netDown} />
        <span className={`font-semibold whitespace-nowrap ${size === 'xs' ? 'text-[15px]' : size === 'sm' ? 'text-[17px]' : 'text-[19px]'}`} data-net-rx>
          {data ? fmtRate(data.rxRate) : '—'}
        </span>
      </span>
      <span className="flex items-center gap-1">
        <ArrowUp size={14} className="text-pink-400" aria-label={t.netUp} />
        <span className={`font-semibold whitespace-nowrap ${size === 'xs' ? 'text-[15px]' : size === 'sm' ? 'text-[17px]' : 'text-[19px]'}`}>{data ? fmtRate(data.txRate) : '—'}</span>
      </span>
    </div>
  );
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" data-size={size} data-widget-network aria-label={title}>
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <Title type="network" text={title} />
        </div>
        {size === 'md' && data?.interfaces?.length > 0 && <span className="text-[11px] opacity-50 truncate">{data.interfaces.join(' · ')}</span>}
      </div>
      {!data && error ? (
        <Empty text={t.widgetLoadFailed} />
      ) : (
        <>
          <div className="mt-1.5">{rates}</div>
          {(
            <div className={`mt-auto ${size === 'xs' ? 'pt-1.5 -mx-0.5' : 'pt-2'}`} data-net-spark>
              <Spark points={data?.history} h={size === 'md' ? 52 : size === 'xs' ? 24 : 36} />
              {size === 'md' && (
                <div className="mt-1 flex justify-between text-[11px] opacity-55 tabular-nums">
                  <span>
                    {t.netTotal}: ↓ {fmtBytes(data?.rxTotal)} · ↑ {fmtBytes(data?.txTotal)}
                  </span>
                  {data?.scope === 'container' && <span title={t.netScopeHelp}>{t.netScopeContainer}</span>}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// ── Uptime ──────────────────────────────────────────────────────────────
export function UptimeWidget({ size, glassClass, surfaceStyle, t, nameFor }) {
  const { data } = usePoll('/api/system/uptime', 60000);
  const stats = usePoll(size === 'md' ? '/api/containers/stats' : '', 60000);
  const title = t.widget_uptime;
  const now = Date.now();
  const recent = (stats.data?.containers || [])
    .filter((c) => !c.hidden && c.startedAt && !c.startedAt.startsWith('0001'))
    .map((c) => ({ ...c, up: (now - Date.parse(c.startedAt)) / 1000 }))
    .sort((a, b) => a.up - b.up)
    .slice(0, 3);
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" data-size={size} data-widget-uptime aria-label={title}>
      <Title type="uptime" text={title} />
      <div className={`mt-1.5 ${size === 'md' ? 'flex items-end gap-6' : ''}`}>
        <div className="min-w-0">
          <div className={`font-display font-semibold tabular-nums leading-none ${size === 'xs' ? 'text-[22px]' : 'text-[28px]'}`} data-uptime-host>
            {data ? <BigDuration sec={data.hostSeconds} t={t} /> : '—'}
          </div>
          <div className="mt-1 text-[11.5px] opacity-60 truncate">{t.uptimeServer}</div>
        </div>
        {size !== 'xs' && data && (
          <div className={`${size === 'md' ? '' : 'mt-auto pt-2'} text-[12px] leading-snug opacity-75 tabular-nums min-w-0`}>
            <div className="truncate">Home OS · {size === 'md' ? fmtDuration(data.homeOsSeconds, t) : shortDur(data.homeOsSeconds, t)}</div>
            <div className="truncate">
              {t.uptimeLoad} {data.load1?.toFixed(2)}
            </div>
          </div>
        )}
      </div>
      {size === 'md' && recent.length > 0 && (
        <div className="mt-auto pt-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide opacity-50 mb-1">{t.uptimeRecent}</div>
          <ul className="space-y-0.5">
            {recent.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-[12.5px]">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.up < 3600 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                <span className="flex-1 truncate font-medium">{nameFor?.(c) || c.name}</span>
                <span className="opacity-60 tabular-nums">{fmtDuration(c.up, t)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ── Server overview: CPU / RAM / disk rings + network + uptime in one card ──
const RING = { cpu: '#34d399', ram: '#38bdf8', disk: '#a78bfa' };
function Rings({ values, px, stroke }) {
  const keys = ['cpu', 'ram', 'disk'];
  return (
    <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} className="shrink-0 -rotate-90" aria-hidden>
      {keys.map((k, i) => {
        const r = px / 2 - stroke / 2 - i * (stroke + 2.5);
        const c = 2 * Math.PI * r;
        const v = Math.max(0, Math.min(100, values[k] || 0));
        return (
          <g key={k}>
            <circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke={RING[k]} strokeOpacity="0.18" strokeWidth={stroke} />
            <circle
              cx={px / 2}
              cy={px / 2}
              r={r}
              fill="none"
              stroke={RING[k]}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${(v / 100) * c} ${c}`}
              style={{ transition: 'stroke-dasharray 0.6s ease' }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function OverviewWidget({ size, glassClass, surfaceStyle, t, metrics, runningCount, onOpen }) {
  const net = usePoll('/api/system/network', size === 'lg' ? 5000 : 10000).data;
  const up = usePoll('/api/system/uptime', 60000).data;
  const m = metrics || {};
  const vals = { cpu: m.cpuPercent, ram: m.ramPercent, disk: m.diskPercent };
  const pct = (v) => (v == null ? '—' : `${Math.round(v)}%`);
  const gb = (u, tot) => (tot ? `${u} / ${tot} GB` : '');
  const rows = [
    { k: 'cpu', label: 'CPU', detail: m.tempC > 0 ? `${Math.round(m.tempC)}°C` : '' },
    { k: 'ram', label: 'RAM', detail: gb(m.ramUsedGb, m.ramTotalGb) },
    { k: 'disk', label: t.overviewDisk, detail: gb(m.diskUsedGb, m.diskTotalGb) },
  ];
  const small = size === 'sm';
  const footer = (
    <div className={`flex items-center tabular-nums whitespace-nowrap ${small ? 'gap-2 text-[11.5px]' : 'gap-3.5 text-[12.5px]'}`} data-overview-footer>
      <span className="flex items-center gap-0.5 min-w-0">
        <ArrowDown size={small ? 12 : 13} className="text-sky-400 shrink-0" aria-label={t.netDown} />
        <span className="font-semibold">{net ? fmtRate(net.rxRate) : '—'}</span>
      </span>
      {!small && (
        <span className="flex items-center gap-0.5 min-w-0">
          <ArrowUp size={13} className="text-pink-400 shrink-0" aria-label={t.netUp} />
          <span className="font-semibold">{net ? fmtRate(net.txRate) : '—'}</span>
        </span>
      )}
      <span className="ml-auto flex items-center gap-1 opacity-75" title={t.uptimeServer} data-overview-uptime>
        <TimerReset size={small ? 12 : 13} className="text-lime-400 shrink-0" aria-hidden />
        {up ? (small ? shortDur(up.hostSeconds, t) : fmtDuration(up.hostSeconds, t)) : '—'}
      </span>
    </div>
  );
  return (
    <Card
      glassClass={glassClass}
      surfaceStyle={surfaceStyle}
      className={`flex flex-col ${onOpen ? 'cursor-pointer' : ''}`}
      data-size={size}
      data-widget-overview
      aria-label={t.widget_overview}
      onClick={onOpen}
    >
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <Title type="overview" text={t.widget_overview} />
        </div>
        {!small && runningCount > 0 && <span className="text-[11.5px] opacity-55 whitespace-nowrap">{t.overviewRunning.replace('{n}', runningCount)}</span>}
      </div>
      <div className={`flex items-center ${small ? 'gap-2 mt-1.5 flex-1' : 'gap-4 mt-2.5'}`}>
        <Rings values={vals} px={small ? 58 : 96} stroke={small ? 6 : 9} />
        <ul className={`flex-1 min-w-0 ${small ? 'space-y-1' : 'space-y-2'}`}>
          {rows.map((r) => (
            <li key={r.k} className="flex items-baseline gap-1.5 min-w-0" data-overview-row={r.k}>
              {!small && <span className="w-2 h-2 rounded-full shrink-0 self-center" style={{ backgroundColor: RING[r.k] }} />}
              <span className={`shrink-0 ${small ? 'text-[11px] font-semibold' : 'text-[12.5px] opacity-65'}`} style={small ? { color: RING[r.k] } : undefined}>
                {r.label}
              </span>
              {!small && r.detail && <span className="text-[11.5px] opacity-45 truncate tabular-nums">{r.detail}</span>}
              <span className={`ml-auto font-semibold tabular-nums ${small ? 'text-[13.5px]' : 'text-[17px]'}`}>{pct(vals[r.k])}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${small ? 'mt-2' : 'mt-3 pt-2.5 border-t border-current/10'}`} style={small ? undefined : { borderColor: 'color-mix(in srgb, currentColor 10%, transparent)' }}>
        {footer}
        {size === 'lg' && (
          <div className="mt-2">
            <Spark points={net?.history} h={44} />
            <div className="mt-1.5 flex justify-between text-[11px] opacity-55 tabular-nums">
              <span>Home OS · {up ? fmtDuration(up.homeOsSeconds, t) : '—'}</span>
              <span>
                {t.uptimeLoad} {up?.load1?.toFixed(2) ?? '—'}
              </span>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

// ── Bookmarks ───────────────────────────────────────────────────────────
const hostOf = (u) => {
  try {
    return new URL(u).host;
  } catch {
    return u;
  }
};
export const normalizeUrl = (u) => {
  const s = (u || '').trim();
  if (!s) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
};
const safeUrl = (u) => /^https?:\/\//i.test(u || '');
const hue = (s) => [...(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function LinkIcon({ link, px }) {
  const [failed, setFailed] = useState(false);
  const label = (link.title || hostOf(link.url) || '?').trim();
  let fav = '';
  try {
    fav = new URL('/favicon.ico', link.url).href;
  } catch {
    fav = '';
  }
  return (
    <span
      className="relative grid place-items-center shrink-0 overflow-hidden text-white font-semibold"
      style={{ width: px, height: px, borderRadius: Math.round(px * 0.28), background: `hsl(${hue(hostOf(link.url))} 55% 45%)`, fontSize: px * 0.42 }}
      aria-hidden
    >
      {label.charAt(0).toUpperCase()}
      {fav && !failed && (
        <img src={fav} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 m-auto bg-white" style={{ width: px * 0.62, height: px * 0.62, borderRadius: 6 }} />
      )}
    </span>
  );
}

export function BookmarksWidget({ size, glassClass, surfaceStyle, t, widget, editMode, onEdit }) {
  const links = (Array.isArray(widget.links) ? widget.links : []).filter((l) => l && safeUrl(l.url));
  const title = widget.title || t.widget_bookmarks;
  const max = size === 'sm' ? 4 : size === 'md' ? 8 : 12;
  const shown = links.slice(0, max);
  const open = (l) => !editMode && openWeb(l.url);
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" data-size={size} data-widget-bookmarks aria-label={title}>
      <Title type="bookmarks" text={title} />
      {shown.length === 0 ? (
        <button type="button" onClick={onEdit} className="flex-1 grid place-items-center text-center text-[12.5px] opacity-70 px-2 py-3" data-bookmarks-empty>
          {t.bookmarksEmpty}
        </button>
      ) : size === 'lg' ? (
        <ul className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-x-4">
          {shown.map((l, i) => (
            <li key={i}>
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => editMode && e.preventDefault()}
                className="flex items-center gap-2.5 py-1.5 min-w-0"
                data-bookmark={l.url}
              >
                <LinkIcon link={l} px={30} />
                <span className="flex-1 min-w-0 leading-tight">
                  <span className="block text-[14px] font-medium truncate">{l.title || hostOf(l.url)}</span>
                  <span className="block text-[11.5px] opacity-55 truncate">{hostOf(l.url)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={`mt-2 grid ${size === 'sm' ? 'grid-cols-2' : 'grid-cols-4'} gap-x-2 gap-y-2.5`}>
          {shown.map((l, i) => (
            <li key={i} className="min-w-0">
              <button type="button" onClick={() => open(l)} className="w-full flex flex-col items-center gap-1 min-w-0 active:scale-95 transition-transform" data-bookmark={l.url} title={l.url}>
                <LinkIcon link={l} px={size === 'sm' ? 36 : 40} />
                <span className="w-full text-center text-[11.5px] font-medium truncate">{l.title || hostOf(l.url)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Sheet to edit a Bookmarks widget: title + rows of name / address.
export function BookmarksEditor({ widget, onSave, onClose, t, isLight, accent }) {
  const [title, setTitle] = useState(widget.title || '');
  const [rows, setRows] = useState(() => (Array.isArray(widget.links) && widget.links.length ? widget.links.map((l) => ({ ...l })) : [{ title: '', url: '' }]));
  const first = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const input = `w-full h-10 px-3 rounded-[12px] text-[14.5px] outline-none border focus:ring-2 ${
    isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/10'
  }`;
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  const clean = rows.map((r) => ({ title: (r.title || '').trim().slice(0, 60), url: normalizeUrl(r.url) })).filter((r) => r.url && safeUrl(r.url));
  const bad = rows.some((r) => (r.url || '').trim() && !safeUrl(normalizeUrl(r.url)));
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t.bookmarksEdit}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[85dvh] overflow-y-auto overscroll-contain r-sheet border p-4 shadow-2xl ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
        data-bookmarks-editor
      >
        <div className="flex items-center gap-2">
          <h2 className="flex-1 pl-1 text-[19px] font-semibold tracking-tight">{t.bookmarksEdit}</h2>
          <button onClick={onClose} aria-label={t.closeApp} className={`w-9 h-9 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            <X size={16} />
          </button>
        </div>
        <label className="block mt-3">
          <span className={`block text-[12.5px] mb-1 ${muted}`}>{t.bookmarksTitle}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.widget_bookmarks} className={input} style={{ '--tw-ring-color': accent }} maxLength={40} />
        </label>
        <ul className="mt-3 space-y-2.5">
          {rows.map((r, i) => (
            <li key={i} className={`p-2.5 rounded-[14px] border ${isLight ? 'border-slate-900/8' : 'border-white/[0.08]'}`} data-bookmark-row={i}>
              <div className="flex gap-2">
                <input
                  ref={i === 0 ? first : undefined}
                  value={r.title}
                  onChange={(e) => set(i, { title: e.target.value })}
                  placeholder={t.bookmarksName}
                  aria-label={t.bookmarksName}
                  className={`${input} flex-[2]`}
                  style={{ '--tw-ring-color': accent }}
                />
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t.widgetMoveUp || 'Up'} className="w-9 shrink-0 grid place-items-center disabled:opacity-30">
                  <ChevronUp size={17} />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t.widgetMoveDown} className="w-9 shrink-0 grid place-items-center disabled:opacity-30">
                  <ChevronDown size={17} />
                </button>
                <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t.remove} className="w-9 shrink-0 grid place-items-center text-rose-400">
                  <Trash2 size={16} />
                </button>
              </div>
              <input
                value={r.url}
                onChange={(e) => set(i, { url: e.target.value })}
                placeholder="https://… / 192.168.1.10:8080"
                aria-label={t.bookmarksUrl}
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className={`${input} mt-2`}
                style={{ '--tw-ring-color': accent }}
              />
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setRows([...rows, { title: '', url: '' }])}
          disabled={rows.length >= 12}
          className={`mt-3 w-full h-10 rounded-full text-[14px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 ${isLight ? 'glass-pill-light' : 'glass-pill'}`}
          style={{ color: accent }}
          data-bookmark-add
        >
          <Plus size={16} />
          {t.bookmarksAdd}
        </button>
        {bad && <p className="mt-2 text-[12.5px] text-rose-400">{t.bookmarksBadUrl}</p>}
        <p className={`mt-2 text-[12px] ${muted}`}>{t.bookmarksHelp}</p>
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" onClick={onClose} className={`h-10 px-4 rounded-full text-[14px] font-semibold ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={() => onSave({ title: title.trim().slice(0, 40), links: clean })}
            className="h-10 px-5 rounded-full text-[14px] font-semibold text-white"
            style={{ backgroundColor: accent }}
            data-bookmarks-save
          >
            {t.save}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
