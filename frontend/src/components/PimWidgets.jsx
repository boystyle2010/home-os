// Calendar and Notes widgets (Apple-style) and their home-screen app icons.
import { useEffect, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { ClockIcon } from './ClockIcon';
import { lunarLabel, lunarOf } from '../lunar';
import { cap, eventColor, eventsOn, localeOf, noteParts, relTime, sameDay, saveNote, timeLabel, upcoming, usePim } from '../pim';

export const CAL_RED = '#ff453a';
export const NOTES_YELLOW = '#ffd60a';

function useToday() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Re-render a little after midnight and every minute (cheap).
    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    const wake = () => !document.hidden && setNow(new Date());
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  return now;
}

const weekStart = (lang) => (lang === 'en' ? 0 : 1); // Sunday in English, Monday in Vietnamese

// 6×7 (or 5×7) cells for a month; null = blank.
export function monthCells(year, month, lang) {
  const first = (new Date(year, month, 1).getDay() - weekStart(lang) + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(year, month, i + 1))];
}

export function weekdayHeads(lang, style = 'narrow') {
  const fmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: style });
  // 2024-01-07 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 7 + ((i + weekStart(lang)) % 7))));
}

const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;

export function WidgetShell({ glassClass, surfaceStyle, className = '', onOpen, label, children, ...rest }) {
  return (
    <section
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={label}
      onClick={onOpen}
      onKeyDown={(e) => onOpen && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
      className={`${glassClass} h-full overflow-hidden ${onOpen ? 'cursor-pointer transition-transform active:scale-[0.98]' : ''} ${className}`}
      style={surfaceStyle}
      {...rest}
    >
      {children}
    </section>
  );
}

function MiniMonth({ now, events, lang, compact, showLunar, isLight, fluid = false }) {
  const cells = monthCells(now.getFullYear(), now.getMonth(), lang);
  const heads = weekdayHeads(lang);
  return (
    // fluid: sizes follow the tile (cqmin of the @container), like the iOS small Month widget.
    <div
      className={`grid grid-cols-7 text-center tabular-nums ${fluid ? '' : compact ? 'gap-y-[1px] text-[10.5px]' : 'gap-y-1 text-[12.5px]'}`}
      style={fluid ? { fontSize: '8cqmin', rowGap: '0.6cqmin', fontWeight: 500 } : undefined}
    >
      {heads.map((h, i) => (
        <div key={`h${i}`} className={`font-semibold ${fluid ? '' : compact ? 'text-[9.5px]' : 'text-[11px]'} opacity-55`} style={fluid ? { fontSize: '6.8cqmin', marginBottom: '2.4cqmin', fontWeight: 600 } : undefined}>
          {h}
        </div>
      ))}
      {cells.map((d, i) => {
        if (!d) return <div key={i} />;
        const today = sameDay(d, now);
        const has = events && eventsOn(events, d).length > 0;
        const lunar = showLunar && !compact ? lunarOf(d) : null;
        return (
          <div key={i} className="flex flex-col items-center justify-start" style={{ minHeight: fluid ? '12.3cqmin' : compact ? 17 : lunar ? 40 : 24 }}>
            <span
              className={`relative flex items-center justify-center rounded-full ${fluid ? (today ? 'font-bold' : 'font-medium') : 'font-semibold'} ${fluid ? '' : compact ? 'w-[17px] h-[17px]' : 'w-[24px] h-[24px]'} ${
                today ? 'text-white' : isWeekend(d) ? 'opacity-50' : ''
              }`}
              style={{ ...(today ? { backgroundColor: CAL_RED } : {}), ...(fluid ? { width: '11.8cqmin', height: '11.8cqmin' } : {}) }}
            >
              {d.getDate()}
              {/* Without lunar dates: a short red line under the day (Apple style). */}
              {has && !today && !lunar && (
                <span className="absolute left-1/2 -translate-x-1/2 rounded-full" style={{ bottom: compact ? -1 : -2, width: fluid ? '5cqmin' : compact ? 8 : 12, height: 2, backgroundColor: CAL_RED }} aria-hidden />
              )}
            </span>
            {lunar && (
              <span className={`text-[8.5px] leading-tight mt-[1px] ${lunar.day === 1 ? 'font-semibold' : 'opacity-45'}`} style={lunar.day === 1 ? { color: CAL_RED } : undefined}>
                {lunar.day === 1 ? `${lunar.day}/${lunar.month}` : lunar.day}
              </span>
            )}
            {/* With lunar dates: a dot under the lunar day, so nothing overlaps. */}
            {lunar && <span className="w-[4px] h-[4px] rounded-full mt-[2px]" style={{ backgroundColor: has ? CAL_RED : 'transparent' }} aria-hidden />}
          </div>
        );
      })}
    </div>
  );
}

function UpNext({ items, t, lang, use24h, max, now, accent, isLight }) {
  if (!items.length) return <p className="text-[12.5px] opacity-55 leading-snug">{t.calNoEvents}</p>;
  const locale = localeOf(lang);
  return (
    <ul className="space-y-1.5 min-w-0">
      {items.slice(0, max).map(({ event: e, day }) => (
        <li key={`${e.id}-${day.toDateString()}`} className="flex gap-2 min-w-0">
          <span className="w-[3px] rounded-full shrink-0" style={{ backgroundColor: eventColor(e, accent) }} aria-hidden />
          <span className="min-w-0 leading-tight">
            <span className="block text-[13px] font-semibold truncate">{e.title}</span>
            <span className={`block text-[11.5px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {sameDay(day, now) ? '' : `${cap(new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric' }).format(day))} · `}
              {timeLabel(e, t, use24h)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Calendar widget. S: "date" (weekday, big day, lunar date) or "month" (grid);
// M: today + up next beside the month; L: month with lunar days + up next.
export function CalendarWidget({ size, variant = 'date', glassClass, surfaceStyle, t, lang, isLight, accent, use24h, showLunar = true, onOpen }) {
  const now = useToday();
  const events = usePim('events');
  const locale = localeOf(lang);
  const wdShort = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(now);
  const monShort = new Intl.DateTimeFormat(locale, { month: 'short' }).format(now);
  const monLong = cap(new Intl.DateTimeFormat(locale, { month: 'long' }).format(now));
  const lunar = showLunar ? lunarLabel(now) : '';
  const label = cap(new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(now));
  const shell = { glassClass, surfaceStyle, onOpen, label, 'data-cal': `${size}-${size === 'sm' ? variant : 'x'}` };
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';

  // XS: a short tile — the big day on the left; weekday, month and lunar date stacked
  // next to it (left-aligned); the whole group is centred. Sizes follow the tile width (cqw) so it fits narrow phones.
  if (size === 'xs') {
    return (
      <WidgetShell {...shell} className="@container" data-size="xs">
        <div className="h-full flex items-center justify-center px-[8cqw] gap-[5cqw]">
          <span className="font-semibold leading-[0.8] tabular-nums tracking-[-0.04em] shrink-0" style={{ fontSize: '35cqw', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
            {now.getDate()}
          </span>
          <div className="min-w-0 flex flex-col items-start text-left font-bold leading-[1.15]" style={{ fontSize: '8.6cqw' }}>
            <span className="truncate max-w-full" style={{ color: CAL_RED }}>{cap(wdShort)}</span>
            <span className="truncate max-w-full">{lang === 'vi' ? `Thg ${now.getMonth() + 1}` : cap(monShort)}</span>
            {lunar && <span className={`truncate max-w-full font-semibold mt-[2cqw] ${muted}`}>{lunar}</span>}
          </div>
        </div>
      </WidgetShell>
    );
  }

  if (size === 'sm' && variant === 'month') {
    return (
      <WidgetShell {...shell} className="@container aspect-square flex flex-col justify-center p-3.5">
        {/* "DEC | 24/10": same size and baseline, a hairline divider (iOS) */}
        <div className="flex items-center font-semibold leading-none px-[2.5cqmin]" style={{ fontSize: '10cqmin', marginBottom: '4cqmin' }}>
          <span className="uppercase tracking-[0.02em]" style={{ color: CAL_RED }}>{monShort.replace('.', '')}</span>
          {lunar && (
            <>
              <span className="self-stretch mx-[2.6cqmin] w-px opacity-30" style={{ background: 'currentColor' }} aria-hidden />
              <span className={muted}>{lunar}</span>
            </>
          )}
        </div>
        <MiniMonth now={now} events={events} lang={lang} compact fluid isLight={isLight} />
      </WidgetShell>
    );
  }

  if (size === 'sm') {
    const next = upcoming(events, now, 1, 1)[0];
    return (
      <WidgetShell {...shell} className="@container aspect-square flex flex-col items-center justify-center text-center p-3">
        <div className="font-bold leading-none whitespace-nowrap" style={{ fontSize: '14cqmin' }}>
          <span style={{ color: CAL_RED }}>{cap(wdShort)}</span> <span className={muted}>{cap(monShort)}</span>
        </div>
        <div className="font-semibold leading-[0.9] tabular-nums tracking-tight" style={{ fontSize: '58cqmin', margin: '3cqmin 0 3.5cqmin', fontFamily: 'system-ui, -apple-system, "SF Pro Rounded", sans-serif' }}>
          {now.getDate()}
        </div>
        <div className={`font-semibold leading-tight max-w-full truncate ${muted}`} style={{ fontSize: '13.5cqmin' }}>
          {lunar || (next ? next.event.title : '')}
        </div>
      </WidgetShell>
    );
  }

  const items = upcoming(events, now, 30, 6);

  if (size === 'md') {
    return (
      <WidgetShell {...shell} className="p-3.5 flex gap-3.5">
        <div className="w-[44%] min-w-0 flex flex-col">
          <div className="text-[12px] font-bold uppercase tracking-wide" style={{ color: CAL_RED }}>
            {new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now)}
          </div>
          <div className="font-display text-[40px] leading-none font-bold tabular-nums mt-0.5">{now.getDate()}</div>
          {lunar && <div className={`text-[11.5px] font-semibold mt-0.5 ${muted}`}>{lunar} {t.calLunarShort}</div>}
          <div className="mt-2 min-h-0 flex-1 overflow-hidden">
            <UpNext items={items} t={t} lang={lang} use24h={use24h} max={2} now={now} accent={accent} isLight={isLight} />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-bold uppercase tracking-wide mb-1" style={{ color: CAL_RED }}>
            {monLong}
          </div>
          <MiniMonth now={now} events={events} lang={lang} compact isLight={isLight} />
        </div>
      </WidgetShell>
    );
  }

  // lg
  return (
    <WidgetShell {...shell} className="p-4">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <div className="text-[15px] font-bold uppercase tracking-wide" style={{ color: CAL_RED }}>
          {monLong} <span className={`font-semibold ${muted}`}>{now.getFullYear()}</span>
        </div>
        {lunar && <div className={`text-[12.5px] font-semibold ${muted}`}>{t.calLunarShort} {lunar}</div>}
      </div>
      <MiniMonth now={now} events={events} lang={lang} showLunar={showLunar} isLight={isLight} />
      <div className={`mt-3 pt-3 border-t ${isLight ? 'border-slate-900/10' : 'border-white/10'}`}>
        <div className={`text-[11.5px] font-bold uppercase tracking-wide mb-1.5 ${muted}`}>{t.calUpNext}</div>
        <UpNext items={items} t={t} lang={lang} use24h={use24h} max={3} now={now} accent={accent} isLight={isLight} />
      </div>
    </WidgetShell>
  );
}

// Notes widget: one note (widget.noteId) or the most recent ones.
export function NotesWidget({ widget, size, glassClass, surfaceStyle, t, lang, isLight, onOpen, onPatch }) {
  const notes = usePim('notes');
  const migrating = useRef(false);
  // 0.6 notes kept their text inside the widget: move it into the Notes app once.
  useEffect(() => {
    if (!widget.text || widget.noteId || migrating.current) return;
    migrating.current = true;
    saveNote({ body: widget.text })
      .then((n) => onPatch({ noteId: n.id, text: undefined }))
      .catch(() => {
        migrating.current = false;
      });
  }, [widget.text, widget.noteId]);

  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const pinned = widget.noteId ? (notes || []).find((n) => n.id === widget.noteId) : null;
  const list = pinned ? [pinned] : (notes || []).slice(0, size === 'sm' || size === 'xs' ? 1 : size === 'md' ? 3 : 6);
  const header = (
    <div className="flex items-center justify-between gap-1">
      <div className="flex items-center gap-1 text-[13px] font-bold min-w-0" style={{ color: NOTES_YELLOW }}>
        <span className="shrink-0 flex"><NotesGlyph size={16} /></span>
        <span className="truncate whitespace-nowrap">{t.notesApp}</span>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onOpen({ newNote: true });
        }}
        aria-label={t.notesNew}
        className="w-6 h-6 -mr-1 shrink-0 rounded-full flex items-center justify-center"
        style={{ color: NOTES_YELLOW }}
      >
        <Plus size={18} strokeWidth={2.4} />
      </button>
    </div>
  );

  if (list.length === 0) {
    return (
      <WidgetShell glassClass={glassClass} surfaceStyle={surfaceStyle} onOpen={() => onOpen({ newNote: true })} label={t.notesApp} className={`p-3.5 flex flex-col ${size === 'sm' ? 'min-h-[9.5rem]' : ''}`}>
        {header}
        <p className={`mt-2 text-[13px] leading-snug ${muted}`}>{notes ? t.notesEmpty : ''}</p>
      </WidgetShell>
    );
  }

  if (list.length === 1 || size === 'sm' || size === 'xs') {
    const n = list[0];
    const { title, preview } = noteParts(n.body);
    return (
      <WidgetShell glassClass={glassClass} surfaceStyle={surfaceStyle} onOpen={() => onOpen({ noteId: n.id })} label={`${t.notesApp}: ${title}`} className={`p-3.5 flex flex-col ${size === 'sm' ? 'min-h-[9.5rem]' : ''}`}>
        {header}
        <div className={`mt-1.5 text-[14.5px] font-bold leading-snug break-words ${size === 'xs' ? 'line-clamp-1' : 'line-clamp-2'}`}>{title || t.notesUntitled}</div>
        <p className={`mt-0.5 text-[13px] leading-snug break-words ${muted} ${size === 'xs' ? 'line-clamp-1' : size === 'sm' ? 'line-clamp-2' : size === 'md' ? 'line-clamp-3' : 'line-clamp-[10]'}`}>{preview}</p>
        <div className={`mt-auto pt-1 text-[11.5px] font-medium ${muted}`}>{relTime(n.updatedAt, lang)}</div>
      </WidgetShell>
    );
  }

  return (
    <WidgetShell glassClass={glassClass} surfaceStyle={surfaceStyle} onOpen={() => onOpen({})} label={t.notesApp} className="p-3.5">
      {header}
      <ul className={`mt-1.5 divide-y ${isLight ? 'divide-slate-900/8' : 'divide-white/8'}`}>
        {list.map((n) => {
          const { title, preview } = noteParts(n.body);
          return (
            <li key={n.id}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen({ noteId: n.id });
                }}
                className="w-full text-left py-1.5 min-w-0 block"
              >
                <span className="block text-[13.5px] font-semibold truncate">{title || t.notesUntitled}</span>
                <span className={`block text-[12px] truncate ${muted}`}>
                  {relTime(n.updatedAt, lang)}
                  {preview && `  ${preview}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </WidgetShell>
  );
}

export function NotesGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3.5" y="3" width="17" height="18" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M3.5 8.5h17" stroke="currentColor" strokeWidth="2" />
      <path d="M7.5 13h9M7.5 16.5h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const ICON_BOX = {
  xs: 32,
  sm: 40,
  md: 48,
  lg: 56,
  xl: 60,
  'home-s': 50,
  'home-l': 70,
};

// Live Calendar app icon (weekday + day, like iOS) and Notes icon, drawn to
// the same squircle sizes as AppIcon.
export function BuiltinAppIcon({ kind, size = 'xl', lang, isLight }) {
  const now = useToday();
  const px = ICON_BOX[size] || 48;
  const responsive = size === 'xl' ? 'w-[60px] h-[60px] sm:w-16 sm:h-16' : size === 'home-s' ? 'w-[50px] h-[50px] sm:w-[54px] sm:h-[54px]' : size === 'home-l' ? 'w-[70px] h-[70px] sm:w-[76px] sm:h-[76px]' : '';
  const style = responsive ? undefined : { width: px, height: px };
  const face = isLight ? '#ffffff' : '#1c1c1e';
  const ink = isLight ? '#111' : '#fff';
  if (kind === 'clock') return <ClockIcon className={responsive} style={style} />;
  if (kind === 'weather') {
    // Weather app icon: blue sky gradient with a sun and a white cloud (iOS-like).
    return (
      <div className={`${responsive} ios-squircle relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.28)]`} style={{ ...style, background: 'linear-gradient(160deg,#4fb3ff 0%,#1f6fe0 100%)' }} data-builtin-icon="weather">
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
          <circle cx="62" cy="36" r="17" fill="#ffd60a" />
          <path d="M27 76h40a14 14 0 0 0 1.5-27.9A20 20 0 0 0 30.4 50 13 13 0 0 0 27 76Z" fill="#fff" />
        </svg>
      </div>
    );
  }
  if (kind === 'calendar') {
    const wd = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short' }).format(now).replace('.', '');
    return (
      <div className={`${responsive} ios-squircle relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.28)]`} style={{ ...style, background: face }} data-builtin-icon="calendar">
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
          <text x="50" y="27" textAnchor="middle" fontSize="17" fontWeight="600" fill={CAL_RED} fontFamily="system-ui, -apple-system, sans-serif">
            {cap(wd)}
          </text>
          <text x="50" y="80" textAnchor="middle" fontSize="54" fontWeight="300" fill={ink} fontFamily="system-ui, -apple-system, sans-serif" letterSpacing="-2">
            {now.getDate()}
          </text>
        </svg>
      </div>
    );
  }
  return (
    <div className={`${responsive} ios-squircle relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.28)]`} style={{ ...style, background: face }} data-builtin-icon="notes">
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
        <defs>
          <linearGradient id="hosNotesTop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe14d" />
            <stop offset="1" stopColor="#ffc800" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="100" height="30" fill="url(#hosNotesTop)" />
        {[46, 62, 78].map((y) => (
          <line key={y} x1="12" x2="88" y1={y} y2={y} stroke={isLight ? '#d4d4d8' : '#3f3f46'} strokeWidth="2" />
        ))}
        <path d="M14 30 h72" stroke="rgba(0,0,0,0.12)" strokeWidth="1.5" strokeDasharray="2 3" />
      </svg>
    </div>
  );
}

// Edit-mode sheet: which note a Notes widget shows (or the latest notes).
export function NotePicker({ widget, t, lang, isLight, onPick, onClose }) {
  const notes = usePim('notes');
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const row = `w-full flex items-center gap-3 px-4 py-3 text-left ${isLight ? 'active:bg-slate-900/5' : 'active:bg-white/5'}`;
  const pick = (id) => {
    onPick(id);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t.notesPickTitle}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-md max-h-[80dvh] flex flex-col r-sheet border shadow-2xl ${isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'}`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-center gap-2 p-4 pb-2">
          <h2 className="flex-1 pl-1 text-[19px] font-semibold tracking-tight">{t.notesPickTitle}</h2>
          <button onClick={onClose} aria-label={t.closeApp} className={`w-9 h-9 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            <X size={16} />
          </button>
        </div>
        <ul className={`overflow-y-auto overscroll-contain divide-y pb-3 ${isLight ? 'divide-slate-900/8' : 'divide-white/8'}`} data-note-picker>
          <li>
            <button className={row} onClick={() => pick(undefined)} data-note-pick="latest">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold">{t.notesPickLatest}</span>
                <span className={`block text-[12.5px] ${muted}`}>{t.notesPickLatestDesc}</span>
              </span>
              {!widget.noteId && <Check size={18} style={{ color: NOTES_YELLOW }} />}
            </button>
          </li>
          {(notes || []).map((n) => {
            const { title, preview } = noteParts(n.body);
            return (
              <li key={n.id}>
                <button className={row} onClick={() => pick(n.id)} data-note-pick={n.id}>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold truncate">{title || t.notesUntitled}</span>
                    <span className={`block text-[12.5px] truncate ${muted}`}>
                      {relTime(n.updatedAt, lang)}
                      {preview ? ` · ${preview}` : ''}
                    </span>
                  </span>
                  {widget.noteId === n.id && <Check size={18} style={{ color: NOTES_YELLOW }} />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
