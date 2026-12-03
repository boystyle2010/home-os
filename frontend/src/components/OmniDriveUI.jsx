// OmniDrive Pro as the core "Files" app of Home OS: storage status shared by the
// Storage widget and Settings; the read-only API token stays on the Home OS server
// (/api/omnidrive/*), never in the browser.
import { useEffect, useState } from 'react';
import { FolderOpen, HardDrive, Loader2 } from 'lucide-react';

let shared = null;
const subs = new Set();
let inflight = null;

export function loadOmniDrive(fresh = false, refresh = false) {
  if (inflight && !fresh) return inflight;
  const q = refresh ? '?fresh=1&refresh=1' : fresh ? '?fresh=1' : '';
  inflight = fetch(`/api/omnidrive/status${q}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d) {
        shared = d;
        subs.forEach((fn) => fn(d));
      }
      return d;
    })
    .catch(() => shared)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useOmniDrive() {
  const [st, setSt] = useState(shared);
  useEffect(() => {
    subs.add(setSt);
    if (!shared) loadOmniDrive();
    const timer = setInterval(() => !document.hidden && loadOmniDrive(), 10 * 60 * 1000);
    return () => {
      subs.delete(setSt);
      clearInterval(timer);
    };
  }, []);
  return st;
}

// 1536 → "1.5 KB" (binary units, like Finder / Files on iOS show them).
export function fmtBytes(n, lang) {
  if (!n || n < 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  const digits = v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 1;
  return `${new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN', { maximumFractionDigits: digits }).format(v)} ${u[i]}`;
}

const toneOf = (pct) => (pct >= 90 ? 'var(--bad)' : pct >= 75 ? 'var(--warn)' : '#38bdf8');
const FOLDER_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#fb923c'];

function Ring({ pct, size, stroke, color, track, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, pct)) / 100} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

// Storage widget: disk use of the OmniDrive server and the biggest folders.
// Tapping opens the Files app (OmniDrive), a folder row opens that folder.
export function StorageWidget({ size, glassClass, surfaceStyle, t, isLight, lang, onOpen }) {
  const st = useOmniDrive();
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const track = isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)';
  const pct = st?.ok && st.total ? Math.round((st.used / st.total) * 100) : 0;
  const color = toneOf(pct);
  const open = (path) => onOpen?.(path);
  const head = (
    <button onClick={() => open('')} className="w-full flex items-center gap-1.5 text-[12.5px] font-semibold opacity-80 text-left">
      <HardDrive size={14} style={{ color: '#38bdf8' }} aria-hidden />
      <span className="truncate flex-1">{t.widget_storage}</span>
    </button>
  );
  let body;
  if (!st) body = <Loader2 size={16} className={`mt-3 animate-spin ${muted}`} />;
  else if (!st.configured) body = <p className={`mt-2 text-[12.5px] leading-snug ${muted}`}>{t.odNotConfigured}</p>;
  else if (!st.ok) body = <p className="mt-2 text-[12.5px] leading-snug line-clamp-4" style={{ color: 'var(--warn)' }}>{st.error}</p>;
  else if (size === 'xs')
    body = (
      <button onClick={() => open('')} className="mt-1.5 w-full flex items-center gap-2.5 text-left">
        <Ring pct={pct} size={44} stroke={5} color={color} track={track}>
          <span className="text-[11.5px] font-semibold tabular-nums">{pct}%</span>
        </Ring>
        <span className="min-w-0 leading-tight">
          <span className="block text-[15px] font-semibold tabular-nums truncate">{fmtBytes(st.free, lang)}</span>
          <span className={`block text-[11.5px] ${muted}`}>{t.odFree}</span>
        </span>
      </button>
    );
  else if (size === 'sm')
    body = (
      <button onClick={() => open('')} className="mt-2 w-full flex flex-col items-center text-center">
        <Ring pct={pct} size={86} stroke={9} color={color} track={track}>
          <span className="leading-none">
            <span className="block text-[20px] font-semibold tabular-nums">{pct}%</span>
            <span className={`block text-[10.5px] mt-0.5 ${muted}`}>{t.odUsed}</span>
          </span>
        </Ring>
        <span className={`mt-2 text-[12px] tabular-nums ${muted}`}>
          {fmtBytes(st.free, lang)} {t.odFree.toLowerCase()}
        </span>
      </button>
    );
  else {
    const folders = st.folders.filter((f) => f.bytes > 0).slice(0, size === 'lg' ? 6 : 3);
    const top = Math.max(1, ...folders.map((f) => f.bytes));
    body = (
      <div className="mt-2.5 flex items-start gap-4">
        <button onClick={() => open('')} className="flex flex-col items-center shrink-0" aria-label={t.odOpenFiles}>
          <Ring pct={pct} size={84} stroke={9} color={color} track={track}>
            <span className="text-[18px] font-semibold tabular-nums">{pct}%</span>
          </Ring>
          <span className={`mt-1.5 text-[11.5px] tabular-nums ${muted}`}>
            {fmtBytes(st.used, lang)} / {fmtBytes(st.total, lang)}
          </span>
        </button>
        <ul className="flex-1 min-w-0 space-y-2">
          {folders.length === 0 && <li className={`text-[12.5px] ${muted}`}>{t.odNoFolders}</li>}
          {folders.map((f, i) => (
            <li key={f.name}>
              <button onClick={() => open(`/${f.name}/`)} className="w-full text-left" data-storage-folder={f.name}>
                <span className="flex items-center gap-1.5 text-[13px]">
                  <FolderOpen size={13} style={{ color: FOLDER_COLORS[i % FOLDER_COLORS.length] }} className="shrink-0" />
                  <span className="flex-1 min-w-0 truncate font-medium">{f.name}</span>
                  <span className={`tabular-nums text-[12px] ${muted}`}>{fmtBytes(f.bytes, lang)}</span>
                </span>
                <span className="mt-1 block h-[5px] rounded-full overflow-hidden" style={{ background: track }}>
                  <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (f.bytes / top) * 100)}%`, background: FOLDER_COLORS[i % FOLDER_COLORS.length] }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <section className={`${glassClass} h-full p-3.5`} style={surfaceStyle} aria-label={t.widget_storage} data-widget-storage>
      {head}
      {body}
    </section>
  );
}
