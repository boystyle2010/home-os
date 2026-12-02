import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  HeartPulse,
  Loader2,
  Minus,
  Plus,
  Power,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { WIDGET_TYPES } from '../constants';
import { useServerConfig } from './ServerSettings';

export const WIDGET_META = {
  clock: { Icon: Clock, color: '#38bdf8' },
  system: { Icon: Cpu, color: '#34d399' },
  search: { Icon: Search, color: '#94a3b8' },
  status: { Icon: HeartPulse, color: '#f472b6' },
  calendar: { Icon: CalendarDays, color: '#f87171' },
  wol: { Icon: Power, color: '#fbbf24' },
  notes: { Icon: StickyNote, color: '#facc15' },
};

const SIZE_LABEL = { sm: 'S', md: 'M', lg: 'L' };

// Wraps a widget on the home screen. In edit mode the widget stops reacting to
// taps and shows remove / move / resize controls.
export function WidgetFrame({ widget, editMode, span, first, last, onRemove, onMove, onResize, t, isLight, children, label }) {
  const sizes = WIDGET_TYPES[widget.type].sizes;
  const btn = `w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-30 ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`;
  return (
    <div data-widget={widget.type} className={`relative min-w-0 ${span} ${editMode ? 'pb-5' : ''}`}>
      <div className={`h-full ${editMode ? 'pointer-events-none select-none animate-jiggle-soft' : ''}`} aria-hidden={editMode || undefined}>
        {children}
      </div>
      {editMode && (
        <>
          <div
            className="absolute inset-0 bottom-5 pointer-events-none border-2 border-dashed"
            style={{ borderRadius: 'var(--radius-card)', borderColor: isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)' }}
            aria-hidden
          />
          <button
            onClick={onRemove}
            aria-label={`${t.remove} ${label}`}
            className="absolute -top-2 -left-2 z-10 w-[24px] h-[24px] rounded-full bg-slate-600/95 text-white flex items-center justify-center shadow-md ring-1 ring-white/25"
          >
            <Minus size={14} strokeWidth={3.2} />
          </button>
          <div
            role="toolbar"
            aria-label={label}
            className={`absolute left-1/2 -translate-x-1/2 bottom-0 z-10 flex items-center gap-0.5 p-1 rounded-full border shadow-lg ${
              isLight ? 'liquid-glass-light bg-white/80 border-white text-slate-800' : 'liquid-glass bg-[#1c2235]/80 border-white/15 text-slate-100'
            }`}
            style={{ borderRadius: 9999 }}
          >
            <button onClick={() => onMove(-1)} disabled={first} aria-label={t.widgetMoveUp} title={t.widgetMoveUp} className={btn}>
              <ChevronUp size={16} />
            </button>
            {sizes.length > 1 && (
              <button
                onClick={() => onResize(sizes[(sizes.indexOf(widget.size) + 1) % sizes.length])}
                aria-label={`${t.widgetSize}: ${t[`widgetSize_${widget.size}`]}`}
                title={t.widgetSize}
                className={`h-8 px-2.5 rounded-full text-[12px] font-bold flex items-center gap-1 ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`}
              >
                {sizes.map((s) => (
                  <span key={s} className={s === widget.size ? '' : 'opacity-35'}>
                    {SIZE_LABEL[s]}
                  </span>
                ))}
              </button>
            )}
            <button onClick={() => onMove(1)} disabled={last} aria-label={t.widgetMoveDown} title={t.widgetMoveDown} className={btn}>
              <ChevronDown size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Card({ glassClass, surfaceStyle, className = '', children, ...rest }) {
  return (
    <section className={`${glassClass} h-full p-3.5 ${className}`} style={surfaceStyle} {...rest}>
      {children}
    </section>
  );
}

function Title({ type, text }) {
  const { Icon, color } = WIDGET_META[type];
  return (
    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold opacity-80">
      <Icon size={14} style={{ color }} aria-hidden />
      <span className="truncate">{text}</span>
    </div>
  );
}

// App status: how many pinned apps are up, and which ones need a look.
export function StatusWidget({ size, total, problems, glassClass, surfaceStyle, t, onOpenApp }) {
  const ok = total - problems.length;
  const pct = total ? ok / total : 1;
  const color = problems.length === 0 ? 'var(--ok)' : problems.some((p) => !p.warn) ? 'var(--bad)' : 'var(--warn)';
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label={t.widget_status}>
      <Title type="status" text={t.widget_status} />
      <div className={`mt-2.5 flex ${size === 'sm' ? 'flex-col items-start gap-2' : 'items-center gap-4'}`}>
        <div className="flex items-center gap-3">
          <svg width="54" height="54" viewBox="0 0 54 54" className="-rotate-90 shrink-0" aria-hidden>
            <circle cx="27" cy="27" r={R} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="6" />
            <circle cx="27" cy="27" r={R} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} />
          </svg>
          <div className="leading-tight">
            <div className="font-display text-[26px] font-semibold tabular-nums">
              {ok}
              <span className="text-[16px] opacity-50">/{total}</span>
            </div>
            <div className="text-[12px] opacity-60">{problems.length ? t.statusIssues.replace('{n}', problems.length) : t.statusAllGood}</div>
          </div>
        </div>
        {size !== 'sm' && (
          <ul className="flex-1 min-w-0 space-y-1">
            {problems.slice(0, 3).map((p) => (
              <li key={p.app.id}>
                <button onClick={() => onOpenApp(p.app)} className="w-full flex items-center gap-2 text-left text-[13px] min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.warn ? 'var(--warn)' : 'var(--bad)' }} />
                  <span className="font-medium truncate">{p.app.name}</span>
                  <span className="opacity-50 truncate">{p.text}</span>
                </button>
              </li>
            ))}
            {problems.length === 0 && <li className="text-[13px] opacity-60">{t.statusAllGoodLong}</li>}
          </ul>
        )}
      </div>
    </Card>
  );
}

// Calendar: today on a small tile, the month on a medium one.
export function CalendarWidget({ size, glassClass, surfaceStyle, lang, accent }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now);
  const month = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(now);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (size === 'sm') {
    return (
      <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label={`${weekday} ${now.toLocaleDateString(locale)}`}>
        <div className="text-[12.5px] font-bold uppercase tracking-wide" style={{ color: accent }}>
          {weekday}
        </div>
        <div className="font-display text-[46px] leading-none font-semibold tabular-nums mt-1">{now.getDate()}</div>
        <div className="text-[12.5px] opacity-60 mt-1.5 truncate">{cap(month)}</div>
      </Card>
    );
  }
  // Month grid, weeks starting on Monday.
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const heads = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i))
  );
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label={cap(month)}>
      <div className="flex items-baseline justify-between">
        <div className="text-[13px] font-bold uppercase tracking-wide" style={{ color: accent }}>
          {cap(month)}
        </div>
        <div className="text-[12px] opacity-60">{cap(weekday)}</div>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-y-0.5 text-center text-[12px] tabular-nums">
        {heads.map((h, i) => (
          <div key={`h${i}`} className="opacity-45 font-semibold">
            {h}
          </div>
        ))}
        {cells.map((d, i) => (
          <div key={i} className="flex items-center justify-center h-[22px]">
            {d && (
              <span
                className={`w-[22px] h-[22px] rounded-full flex items-center justify-center ${d === now.getDate() ? 'font-bold text-white' : 'opacity-80'}`}
                style={d === now.getDate() ? { backgroundColor: accent } : undefined}
              >
                {d}
              </span>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

// Wake-on-LAN shortcuts for the devices saved in Settings.
export function WolWidget({ size, glassClass, surfaceStyle, t, accent, isLight }) {
  const server = useServerConfig();
  const [state, setState] = useState({});
  const devices = server.conf?.wakeDevices || [];
  const wake = async (d) => {
    setState((s) => ({ ...s, [d.id]: 'busy' }));
    try {
      const res = await fetch(`/api/wol/${encodeURIComponent(d.id)}`, { method: 'POST' });
      setState((s) => ({ ...s, [d.id]: res.ok ? 'sent' : 'error' }));
    } catch {
      setState((s) => ({ ...s, [d.id]: 'error' }));
    }
    setTimeout(() => setState((s) => ({ ...s, [d.id]: undefined })), 3000);
  };
  const shown = devices.slice(0, size === 'sm' ? 2 : size === 'md' ? 4 : 8);
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label="Wake-on-LAN">
      <Title type="wol" text="Wake-on-LAN" />
      {server.conf && devices.length === 0 ? (
        <p className="mt-2 text-[13px] opacity-60">{t.wolWidgetEmpty}</p>
      ) : (
        <div className={`mt-2.5 grid gap-2 ${size === 'lg' ? 'grid-cols-2 md:grid-cols-4' : size === 'md' ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {shown.map((d) => {
            const st = state[d.id];
            return (
              <button
                key={d.id}
                onClick={() => wake(d)}
                disabled={st === 'busy'}
                className={`h-10 px-3 r-control flex items-center gap-2 text-[13px] font-semibold min-w-0 transition ${isLight ? 'glass-pill-light' : 'glass-pill'}`}
                style={{ color: st === 'error' ? 'var(--bad)' : st === 'sent' ? 'var(--ok)' : accent }}
                title={`${t.wolWake} ${d.name}`}
              >
                {st === 'busy' ? <Loader2 size={15} className="animate-spin shrink-0" /> : st === 'sent' ? <Check size={15} className="shrink-0" /> : <Power size={15} className="shrink-0" />}
                <span className={`truncate ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>{st === 'sent' ? t.wolSent : st === 'error' ? t.wolFailed : d.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// A note saved with the home-screen settings (debounced while typing).
export function NotesWidget({ widget, size, glassClass, surfaceStyle, t, onChange, editMode }) {
  const [text, setText] = useState(widget.text || '');
  const timer = useRef(null);
  useEffect(() => setText(widget.text || ''), [widget.text]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (v) => {
    setText(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(v), 700);
  };
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} className="flex flex-col" aria-label={t.widget_notes}>
      <Title type="notes" text={t.widget_notes} />
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => {
          clearTimeout(timer.current);
          if (text !== (widget.text || '')) onChange(text);
        }}
        placeholder={t.notesPlaceholder}
        aria-label={t.widget_notes}
        tabIndex={editMode ? -1 : 0}
        rows={size === 'sm' ? 4 : 3}
        className="mt-1.5 flex-1 w-full resize-none bg-transparent outline-none text-[14px] leading-snug placeholder:opacity-50"
      />
    </Card>
  );
}

// Widget gallery: every widget type with a short description.
export function WidgetGallery({ widgets, onAdd, onClose, t, isLight, accent }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const have = new Set(widgets.map((w) => w.type));
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t.widgetGallery}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[85dvh] overflow-y-auto r-sheet border p-4 shadow-2xl ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-center gap-2">
          <h2 className="flex-1 pl-1 text-[19px] font-semibold tracking-tight">{t.widgetGallery}</h2>
          <button onClick={onClose} aria-label={t.closeApp} className={`w-9 h-9 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            <X size={16} />
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          {Object.keys(WIDGET_TYPES).map((type) => {
            const { Icon, color } = WIDGET_META[type];
            const added = WIDGET_TYPES[type].single && have.has(type);
            return (
              <li key={type} className={`flex items-center gap-3 p-3 r-tile border ${isLight ? 'border-slate-900/8 bg-slate-900/[0.02]' : 'border-white/[0.07] bg-white/[0.03]'}`}>
                <span className="w-11 h-11 rounded-[12px] flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
                  <Icon size={21} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-semibold">{t[`widget_${type}`]}</span>
                  <span className={`block text-[12.5px] leading-snug ${muted}`}>{t[`widgetDesc_${type}`]}</span>
                </span>
                <button
                  onClick={() => onAdd(type)}
                  disabled={added}
                  aria-label={`${t.addWidget}: ${t[`widget_${type}`]}`}
                  className={`h-9 px-3.5 rounded-full text-[13px] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50 ${added ? '' : isLight ? 'glass-pill-light' : 'glass-pill'}`}
                  style={{ color: added ? undefined : accent }}
                >
                  {added ? <Check size={15} /> : <Plus size={15} />}
                  {added ? t.widgetAdded : t.add}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
