import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudSun,
  Clock,
  Cpu,
  HeartPulse,
  Loader2,
  Minus,
  Plus,
  Power,
  Search,
  StickyNote,
  HardDrive,
  Hourglass,
  Timer,
  CalendarClock,
  Bookmark,
  Boxes,
  Activity,
  MemoryStick,
  Pencil,
  TimerReset,
  Gauge,
  X,
} from 'lucide-react';
import { WIDGET_TYPES } from '../constants';
import { useServerConfig } from './ServerSettings';

export const WIDGET_META = {
  clock: { Icon: Clock, color: '#38bdf8' },
  weather: { Icon: CloudSun, color: '#60a5fa' },
  system: { Icon: Cpu, color: '#34d399' },
  search: { Icon: Search, color: '#94a3b8' },
  status: { Icon: HeartPulse, color: '#f472b6' },
  calendar: { Icon: CalendarDays, color: '#f87171' },
  wol: { Icon: Power, color: '#fbbf24' },
  notes: { Icon: StickyNote, color: '#facc15' },
  updates: { Icon: ArrowUpCircle, color: '#38bdf8' },
  storage: { Icon: HardDrive, color: '#38bdf8' },
  timer: { Icon: Hourglass, color: '#ff9f0a' },
  containers: { Icon: Boxes, color: '#34d399' },
  network: { Icon: Activity, color: '#38bdf8' },
  uptime: { Icon: TimerReset, color: '#a3e635' },
  bookmarks: { Icon: Bookmark, color: '#fb923c' },
  overview: { Icon: Gauge, color: '#34d399' },
};

// Widgets added in one of several styles: one button per style, on a row under the text.
const GALLERY_VARIANTS = {
  weather: ['hourly', 'week'],
  calendar: ['date', 'month'],
  timer: ['timer', 'stopwatch', 'countdown'],
  containers: ['cpu', 'mem'],
};

const SIZE_LABEL = { xs: 'XS', sm: 'S', md: 'M', lg: 'L' };

// Wraps a widget on the home screen. In edit mode the widget stops reacting to
// taps and shows remove / move / resize controls.
export function WidgetFrame({ widget, editMode, selected, span, first, last, onRemove, onMove, onResize, onVariant, onPage, onConfigure, configureLabel, pageLabel, t, isLight, children, label, onDragStart, lifted }) {
  const sizes = WIDGET_TYPES[widget.type].sizes;
  const variants = WIDGET_TYPES[widget.type].variants;
  const variant = widget.variant || variants?.[0];
  const btn = `w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-30 ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`;
  // The toolbar is centred under the widget; under a half-width widget it is wider than the
  // widget, so shift it back inside the screen (12px margin).
  const barRef = useRef(null);
  const [barShift, setBarShift] = useState(0);
  useLayoutEffect(() => {
    if (!selected || !barRef.current) return;
    // Measured from layout sizes, not getBoundingClientRect: the pop-in animation scales it.
    const el = barRef.current;
    const pr = el.parentElement.getBoundingClientRect();
    const left = pr.left + pr.width / 2 - el.offsetWidth / 2;
    const right = left + el.offsetWidth;
    const vw = document.documentElement.clientWidth;
    const shift = left < 12 ? 12 - left : right > vw - 12 ? vw - 12 - right : 0;
    if (Math.abs(shift - barShift) > 0.5) setBarShift(shift);
  });
  return (
    // In edit mode the whole widget can be dragged to a new place (left / right / up / down).
    <div
      data-widget={widget.type}
      data-widget-id={widget.id}
      className={`relative min-w-0 ${span} ${editMode ? `${selected ? 'pb-[58px]' : 'pb-5'} cursor-grab` : ''} ${lifted ? 'opacity-25' : ''} transition-opacity`}
      style={editMode ? { touchAction: 'none', WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' } : undefined}
      onPointerDown={editMode ? (e) => !e.target.closest('[data-no-drag]') && onDragStart?.(e) : undefined}
      onTouchStart={editMode ? (e) => !e.target.closest('[data-no-drag]') && onDragStart?.(e) : undefined}
    >
      {/* Each size has its own shape (iOS-like): XS = short tile, S = square; M / L follow
          their content (and text widgets such as Notes always do). Rows no longer stretch a
          widget to its neighbour's height. */}
      <div
        className={`h-full ${editMode ? 'pointer-events-none select-none animate-jiggle-soft' : ''}`}
        style={WIDGET_TYPES[widget.type].freeHeight ? undefined : widget.size === 'xs' ? { aspectRatio: '6 / 5', height: 'auto' } : widget.size === 'sm' ? { aspectRatio: '1 / 1', height: 'auto' } : undefined}
        aria-hidden={editMode || undefined}
      >
        {children}
      </div>
      {editMode && (
        <>
          <div
            className={`absolute inset-0 pointer-events-none border-2 ${selected ? 'bottom-[58px] border-solid' : 'bottom-5 border-dashed'}`}
            style={{
              borderRadius: 'var(--radius-card)',
              borderColor: selected ? 'var(--accent, #38bdf8)' : isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)',
            }}
            aria-hidden
          />
          <button
            onClick={onRemove}
            data-no-drag
            aria-label={`${t.remove} ${label}`}
            className="absolute -top-2 -left-2 z-10 w-[24px] h-[24px] rounded-full bg-slate-600/95 text-white flex items-center justify-center shadow-md ring-1 ring-white/25"
          >
            <Minus size={14} strokeWidth={3.2} />
          </button>
          {selected && (
          <div
            ref={barRef}
            role="toolbar"
            data-no-drag
            aria-label={label}
            className={`absolute left-1/2 -translate-x-1/2 bottom-1.5 z-30 max-w-[calc(100vw-24px)] flex items-center gap-0.5 p-1 rounded-full border shadow-lg animate-toolbar-in ${
              isLight ? 'liquid-glass-light bg-white/80 border-white text-slate-800' : 'liquid-glass bg-[#1c2235]/80 border-white/15 text-slate-100'
            }`}
            style={{ borderRadius: 9999, marginLeft: barShift }}
          >
            <button onClick={() => onMove(-1)} disabled={first} aria-label={t.widgetMoveUp} title={t.widgetMoveUp} className={btn}>
              <ChevronLeft size={16} />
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
            {variants && [].concat(WIDGET_TYPES[widget.type].variantSize).includes(widget.size) && (
              <button
                onClick={() => onVariant(variants[(variants.indexOf(variant) + 1) % variants.length])}
                aria-label={`${t.widgetStyle}: ${t[`widgetVariant_${variant}`]}`}
                title={t.widgetStyle}
                className={btn}
              >
                {variant === 'weather' ? <Cloud size={16} /> : variant === 'plain' ? <CloudOff size={16} /> : variant === 'month' ? <CalendarRange size={16} /> : variant === 'week' ? <CalendarDays size={16} /> : variant === 'hourly' ? <Clock size={16} /> : variant === 'timer' ? <Hourglass size={16} /> : variant === 'stopwatch' ? <Timer size={16} /> : variant === 'countdown' ? <CalendarClock size={16} /> : variant === 'cpu' ? <Cpu size={16} /> : variant === 'mem' ? <MemoryStick size={16} /> : <CalendarDays size={16} />}
              </button>
            )}
            {onConfigure && (
              <button onClick={onConfigure} aria-label={configureLabel || t.notesPickTitle} title={configureLabel || t.notesPickTitle} className={btn} data-widget-configure>
                {widget.type === 'notes' ? <StickyNote size={16} /> : <Pencil size={16} />}
              </button>
            )}
            {onPage && (
              <button onClick={onPage} aria-label={`${t.moveToNextPage} (${pageLabel})`} title={t.moveToNextPage} className={`h-8 px-2.5 rounded-full text-[12px] font-bold whitespace-nowrap ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`}>
                {pageLabel}
              </button>
            )}
            <button onClick={() => onMove(1)} disabled={last} aria-label={t.widgetMoveDown} title={t.widgetMoveDown} className={btn}>
              <ChevronRight size={16} />
            </button>
          </div>
          )}
        </>
      )}
    </div>
  );
}

export function Card({ glassClass, surfaceStyle, className = '', children, ...rest }) {
  return (
    <section className={`${glassClass} h-full p-3.5 ${className}`} style={surfaceStyle} {...rest}>
      {children}
    </section>
  );
}

export function Title({ type, text }) {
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
  const ring = (px, stroke) => (
    <svg width={px} height={px} viewBox="0 0 54 54" className="-rotate-90 shrink-0" aria-hidden>
      <circle cx="27" cy="27" r={R} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth={stroke} />
      <circle cx="27" cy="27" r={R} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} />
    </svg>
  );
  const summary = problems.length ? t.statusIssues.replace('{n}', problems.length) : t.statusAllGood;
  // XS and S share one layout: title on top, the ring and the count centred in the rest
  // (XS side by side, S stacked with a bigger ring).
  if (size === 'xs' || size === 'sm') {
    const sm = size === 'sm';
    return (
      <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label={t.widget_status} className="flex flex-col" data-size={size}>
        <Title type="status" text={t.widget_status} />
        <div className={`flex-1 min-h-0 flex items-center ${sm ? 'flex-col justify-center gap-1.5 text-center' : 'gap-3'}`}>
          {sm ? (
            <div className="relative grid place-items-center">
              {ring(76, 6)}
              <div className="absolute font-display text-[24px] font-semibold tabular-nums leading-none">
                {ok}
                <span className="text-[13px] opacity-50">/{total}</span>
              </div>
            </div>
          ) : (
            ring(44, 7)
          )}
          <div className="leading-tight min-w-0 max-w-full">
            {!sm && (
              <div className="font-display text-[24px] font-semibold tabular-nums">
                {ok}
                <span className="text-[14px] opacity-50">/{total}</span>
              </div>
            )}
            <div className={`opacity-60 truncate ${sm ? 'text-[12.5px]' : 'text-[11.5px]'}`}>{summary}</div>
          </div>
        </div>
      </Card>
    );
  }
  return (
    <Card glassClass={glassClass} surfaceStyle={surfaceStyle} aria-label={t.widget_status}>
      <Title type="status" text={t.widget_status} />
      <div className="mt-2.5 flex items-center gap-4">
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

// Widget gallery: every widget type with a short description, plus the
// Calendar / Notes app icons that go into the app grid.
// Add a widget: widgets listed by group (any type missing here goes into the last group).
const GALLERY_GROUP_DEF = [
  { id: 'time', types: ['clock', 'weather', 'calendar', 'timer'] },
  { id: 'server', types: ['overview', 'system', 'containers', 'storage', 'network', 'uptime'] },
  { id: 'apps', types: ['status', 'updates', 'search'] },
  { id: 'tools', types: ['notes', 'bookmarks', 'wol'] },
];
const GALLERY_GROUPS = (() => {
  const listed = new Set(GALLERY_GROUP_DEF.flatMap((g) => g.types));
  const rest = Object.keys(WIDGET_TYPES).filter((k) => !listed.has(k));
  return GALLERY_GROUP_DEF.map((g, i) => ({
    ...g,
    types: [...g.types.filter((k) => WIDGET_TYPES[k]), ...(i === GALLERY_GROUP_DEF.length - 1 ? rest : [])],
  }));
})();

export function WidgetGallery({ widgets, onAdd, onAddIcon, iconsAdded = {}, renderIcon, onClose, t, isLight, accent }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const have = new Set(widgets.map((w) => w.type));
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const row = `flex items-center gap-3 p-3 r-tile border ${isLight ? 'border-slate-900/8 bg-slate-900/[0.02]' : 'border-white/[0.07] bg-white/[0.03]'}`;
  const addBtn = (label, onClick, added, aria, key) => (
    <button
      key={key}
      onClick={onClick}
      disabled={added}
      aria-label={aria}
      className={`h-9 rounded-full text-[13px] font-semibold flex items-center gap-1 disabled:opacity-50 ${key ? 'w-full justify-center px-2 min-w-0 whitespace-nowrap' : 'px-3.5 shrink-0'} ${added ? '' : isLight ? 'glass-pill-light' : 'glass-pill'}`}
      style={{ color: added ? undefined : accent }}
    >
      {added ? <Check size={15} /> : <Plus size={15} />}
      {label}
    </button>
  );
  const heading = (text) => <h3 className={`pt-2 px-1 text-[12px] font-semibold uppercase tracking-wide ${muted}`}>{text}</h3>;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t.widgetGallery}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[85dvh] flex flex-col overflow-hidden r-sheet border shadow-2xl ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
      >
        {/* Title stays put; only the list below scrolls */}
        <div className={`shrink-0 flex items-center gap-2 px-4 pt-4 pb-2 border-b ${isLight ? 'border-slate-900/[0.06]' : 'border-white/[0.06]'}`} data-gallery-head>
          <h2 className="flex-1 pl-1 text-[19px] font-semibold tracking-tight">{t.widgetGallery}</h2>
          <button onClick={onClose} aria-label={t.closeApp} className={`w-9 h-9 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 pt-1" data-gallery-list>
        {GALLERY_GROUPS.map((g) => (
        <section key={g.id} data-gallery-group={g.id}>
        {heading(t[`galGrp_${g.id}`])}
        <ul className="mt-2 mb-3 space-y-2">
          {g.types.map((type) => {
            const { Icon, color } = WIDGET_META[type];
            const added = WIDGET_TYPES[type].single && have.has(type);
            const choices = GALLERY_VARIANTS[type];
            if (choices) {
              const name = t[`widget_${type}`];
              return (
                <li key={type} className={`${row} flex-wrap`} data-gallery={type}>
                  <span className="w-11 h-11 rounded-[12px] flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
                    <Icon size={21} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold">{name}</span>
                    <span className={`block text-[12.5px] leading-snug ${muted}`}>{t[`widgetDesc_${type}`]}</span>
                  </span>
                  <span className="basis-full grid gap-1.5" style={{ gridTemplateColumns: `repeat(${choices.length}, minmax(0, 1fr))` }} data-gallery-variants>
                    {choices.map((v) => addBtn(t[`widgetVariant_${v}`], () => onAdd(type, { variant: v }), false, `${t.addWidget}: ${name} ${t[`widgetVariant_${v}`]}`, v))}
                  </span>
                </li>
              );
            }
            return (
              <li key={type} className={row} data-gallery={type}>
                <span className="w-11 h-11 rounded-[12px] flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
                  <Icon size={21} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-semibold">{t[`widget_${type}`]}</span>
                  <span className={`block text-[12.5px] leading-snug ${muted}`}>{t[`widgetDesc_${type}`]}</span>
                </span>
                {addBtn(added ? t.widgetAdded : t.add, () => onAdd(type), added, `${t.addWidget}: ${t[`widget_${type}`]}`)}
              </li>
            );
          })}
        </ul>
        </section>
        ))}
        {onAddIcon && (
          <>
            {heading(t.galleryIcons)}
            <p className={`px-1 mt-1 text-[12.5px] leading-snug ${muted}`}>{t.galleryIconsHelp}</p>
            <ul className="mt-2 space-y-2">
              {['calendar', 'notes', 'weather', 'clock'].map((kind) => (
                <li key={kind} className={row} data-gallery-icon={kind}>
                  <span className="w-11 h-11 flex items-center justify-center shrink-0 [&>*]:!w-11 [&>*]:!h-11">{renderIcon(kind)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold">{t[`${kind}App`]}</span>
                    <span className={`block text-[12.5px] leading-snug ${muted}`}>{t[`iconDesc_${kind}`]}</span>
                  </span>
                  {addBtn(iconsAdded[kind] ? t.widgetAdded : t.add, () => onAddIcon(kind), iconsAdded[kind], `${t.add}: ${t[`${kind}App`]}`)}
                </li>
              ))}
            </ul>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
