// The built-in Calendar and Notes apps (full screen, Apple-style), opened from
// their home-screen icons and widgets. Data: /api/calendar/events, /api/notes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Bold, Check, ChevronLeft, ChevronRight, Folder, FolderMinus, FolderPlus, Heading1, Heading2, Italic, List, ListChecks, ListOrdered, Loader2, MapPin, Pencil, Pin, PinOff, Plus, Quote, Search, SquarePen, Strikethrough, Trash2, X } from 'lucide-react';
import { NoteRender, applyInline, applyLineFormat, continueList, toggleCheck } from './NoteRich';
import { lunarOf, lunarYearName } from '../lunar';
import {
  EVENT_COLORS,
  addDays,
  cap,
  dayKey,
  deleteEvent,
  deleteNote,
  eventColor,
  eventsOn,
  localeOf,
  noteParts,
  relTime,
  sameDay,
  saveEvent,
  saveNote,
  timeLabel,
  usePim,
} from '../pim';
import { CAL_RED, NOTES_YELLOW, monthCells, weekdayHeads } from './PimWidgets';
import { AgendaList, TimeGrid, weekStartOf } from './CalendarViews';

// Full-screen app frame over the Home OS wallpaper (dimmed for legibility), so
// the status-bar area and the app share one background — no black band on iPhone.
export function AppScreen({ isLight, children, label, wallpaper }) {
  useEffect(() => {
    document.documentElement.classList.add('sheet-open');
    return () => document.documentElement.classList.remove('sheet-open');
  }, []);
  return (
    <div
      role="dialog"
      aria-label={label}
      className={`fixed inset-0 z-40 flex flex-col animate-app-open ${isLight ? 'text-slate-900' : 'text-slate-50'}`}
      style={{ background: 'var(--base)' }}
    >
      <div className="absolute inset-0" style={{ background: wallpaper || 'var(--base)' }} aria-hidden />
      {/* Dim for legibility, but not at the very top: the status bar shows the plain Home OS
          colour (--base), so the top of the app must match it exactly. */}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to bottom, transparent 0, transparent calc(var(--bar-top) + 10px), ${isLight ? 'rgba(242,242,247,0.5)' : 'rgba(0,0,0,0.4)'} calc(var(--bar-top) + 160px))`,
        }}
        aria-hidden
      />
      <div className="relative flex-1 min-h-0 flex flex-col">{children}</div>
    </div>
  );
}

// iOS 26 style controls: round glass buttons and capsules floating over the content.
export function GlassButton({ onClick, label, children, color, className = '', pressed, isLight }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} h-11 min-w-11 px-3 rounded-full flex items-center justify-center gap-1 text-[16px] font-medium shrink-0 ${className}`}
      style={color ? { color } : undefined}
    >
      {children}
    </button>
  );
}

function GlassGroup({ children, isLight }) {
  return <div className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} h-11 rounded-full flex items-center px-1`}>{children}</div>;
}

// Floating top bar: the content scrolls under a progressive blur (strong at the
// top, fading out), like iOS 26 apps.
export function TopBar({ left, right, children, isLight }) {
  return (
    <div className="absolute top-0 inset-x-0 z-20 pointer-events-none">
      <div
        className="absolute inset-x-0 top-0 ios-top-blur"
        style={{ height: 'calc(var(--bar-top) + 84px)', '--tint': 'var(--base)' }}
        aria-hidden
      />
      <div className="relative flex items-center gap-2 px-safe [--gutter:14px] pb-3" style={{ paddingTop: 'calc(var(--bar-top) - 2px)' }}>
        <div className="flex-1 min-w-0 flex items-center gap-2 pointer-events-auto">{left}</div>
        {children}
        <div className="flex-1 min-w-0 flex items-center justify-end gap-2 pointer-events-auto">{right}</div>
      </div>
    </div>
  );
}

const topPad = { paddingTop: 'calc(var(--bar-top) + 58px)' };
const textBtn = 'h-10 px-2 rounded-full flex items-center gap-0.5 text-[16.5px] font-normal';
const iconBtn = 'w-10 h-10 rounded-full flex items-center justify-center';

// ── Calendar ─────────────────────────────────────────────────────────────

export function CalendarApp({ onClose, t, lang, isLight, accent, use24h, showLunar, onToggleLunar, wallpaper }) {
  const events = usePim('events');
  const today = new Date();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);
  const [editing, setEditing] = useState(null);
  // Day / Week / Month / List (remembered on this device) and search.
  const [view, setViewState] = useState(() => {
    try {
      const v = localStorage.getItem('homeos_cal_view');
      return ['day', 'week', 'month', 'list'].includes(v) ? v : 'month';
    } catch {
      return 'month';
    }
  });
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem('homeos_cal_view', v);
    } catch {
      // storage unavailable
    }
  };
  const [query, setQuery] = useState(null); // null = search closed
  const searching = query !== null;
  const pick = (d, v = view) => {
    setSelected(d);
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    if (v !== view) setView(v);
  };
  const locale = localeOf(lang);
  const cells = monthCells(month.getFullYear(), month.getMonth(), lang);
  const heads = weekdayHeads(lang, 'narrow');
  const dayEvents = eventsOn(events, selected);
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const sep = isLight ? 'border-slate-900/10' : 'border-white/[0.14]';
  const first = cells.findIndex(Boolean);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push([...cells.slice(i, i + 7), ...Array(Math.max(0, 7 - cells.slice(i, i + 7).length)).fill(null)]);

  const go = (n) => {
    if (view === 'day' || view === 'week' || view === 'list') {
      pick(addDays(selected, n * (view === 'day' ? 1 : view === 'week' ? 7 : 30)));
      return;
    }
    const m = new Date(month.getFullYear(), month.getMonth() + n, 1);
    setMonth(m);
    setSelected(sameDay(m, new Date(today.getFullYear(), today.getMonth(), 1)) ? today : m);
  };
  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelected(today);
  };
  // Horizontal swipe changes the month.
  const swipe = useRef(null);
  const onDown = (e) => (swipe.current = { x: e.clientX, y: e.clientY });
  const onUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(dx < 0 ? 1 : -1);
  };
  const monShort = new Intl.DateTimeFormat(locale, { month: 'short' }).format(month).replace('.', '');
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStartOf(selected, lang), i));
  const views = [
    ['day', t.calViewDay],
    ['week', t.calViewWeek],
    ['month', t.calViewMonth],
    ['list', t.calViewList],
  ];
  const viewBar = (
    <div className="px-safe [--gutter:16px] mb-3">
      <div className={`grid grid-cols-4 p-[3px] rounded-[10px] ${isLight ? 'bg-slate-900/[0.07]' : 'bg-white/[0.1]'}`} role="tablist" aria-label={t.calView}>
        {views.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={view === k}
            onClick={() => setView(k)}
            className={`h-8 rounded-[8px] text-[13.5px] font-semibold transition-colors ${view === k ? (isLight ? 'bg-white shadow-sm' : 'bg-white/[0.22]') : 'opacity-75'}`}
            data-cal-view={k}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
  const heading =
    view === 'day'
      ? cap(new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(selected))
      : view === 'list'
      ? t.calUpcoming
      : cap(new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(view === 'week' ? weekDays[3] : month));
  const newAt = (d, h) =>
    setEditing({ date: dayKey(d), allDay: false, start: `${String(h).padStart(2, '0')}:00`, end: `${String(Math.min(23, h + 1)).padStart(2, '0')}:${h >= 23 ? '59' : '00'}`, repeat: 'none', title: '' });
  const lunarSel = lunarOf(selected);

  return (
    <AppScreen isLight={isLight} label={t.calendarApp} wallpaper={wallpaper}>
      <TopBar
        isLight={isLight}
        left={
          <GlassButton onClick={onClose} label={t.home} color={CAL_RED} isLight={isLight} className="pl-2 pr-3.5">
            <ChevronLeft size={22} />
            <span className={isLight ? 'text-slate-900' : 'text-white'}>{month.getFullYear()}</span>
          </GlassButton>
        }
        right={
          <GlassGroup isLight={isLight}>
            <button onClick={() => setQuery(searching ? null : '')} aria-pressed={searching} aria-label={t.calSearch} title={t.calSearch} className={`w-10 h-9 rounded-full flex items-center justify-center ${isLight ? 'text-slate-900' : 'text-white'}`} data-cal-search-btn>
              {searching ? <X size={20} /> : <Search size={19} />}
            </button>
            <button onClick={onToggleLunar} aria-pressed={showLunar} title={t.calShowLunar} aria-label={t.calShowLunar} className={`h-9 px-3 rounded-full text-[14px] font-semibold ${showLunar ? '' : 'opacity-45'}`} style={{ color: CAL_RED }}>
              {t.calLunarShort}
            </button>
            <button onClick={() => setEditing({ date: dayKey(selected), allDay: true, repeat: 'none', title: '' })} aria-label={t.calNewEvent} className={`w-10 h-9 rounded-full flex items-center justify-center ${isLight ? 'text-slate-900' : 'text-white'}`}>
              <Plus size={22} />
            </button>
          </GlassGroup>
        }
      />
      {searching ? (
        <div className="flex-1 flex flex-col min-h-0" style={topPad}>
          <div className="max-w-3xl w-full mx-auto px-safe [--gutter:16px] pb-2">
            <label className={`h-10 px-3 rounded-[12px] flex items-center gap-2 ${isLight ? 'bg-slate-900/[0.07]' : 'bg-white/[0.1]'}`}>
              <Search size={16} className="opacity-60 shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.calSearchPlaceholder}
                aria-label={t.calSearch}
                className="flex-1 min-w-0 bg-transparent outline-none text-[16px]"
                data-cal-search
              />
              {query && (
                <button onClick={() => setQuery('')} aria-label={t.clear} className="opacity-60">
                  <X size={16} />
                </button>
              )}
            </label>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <div className="max-w-3xl mx-auto">
              {query.trim() ? (
                <AgendaList events={events} from={today} lang={lang} isLight={isLight} use24h={use24h} t={t} query={query} onEdit={setEditing} onPick={(d) => { setQuery(null); pick(d, 'day'); }} />
              ) : (
                <p className={`px-safe [--gutter:16px] pt-8 text-center text-[14.5px] ${muted}`}>{t.calSearchHint}</p>
              )}
            </div>
          </div>
        </div>
      ) : view !== 'month' ? (
        <div className="flex-1 flex flex-col min-h-0" style={topPad}>
          <div className="max-w-3xl w-full mx-auto flex-1 flex flex-col min-h-0">
            <div className="px-safe [--gutter:16px] flex items-end justify-between mb-3">
              <h1 className="text-[28px] font-bold tracking-tight leading-none truncate">{heading}</h1>
              {showLunar && view === 'day' && (
                <span className={`text-[13px] font-medium pb-0.5 shrink-0 ${muted}`}>
                  {t.calLunarShort} {lunarSel.day}/{lunarSel.month}
                  {lunarSel.leap ? 'n' : ''}
                </span>
              )}
            </div>
            {viewBar}
            {view === 'list' ? (
              <div className="flex-1 overflow-y-auto overscroll-contain">
                <AgendaList events={events} from={selected} lang={lang} isLight={isLight} use24h={use24h} t={t} onEdit={setEditing} onPick={(d) => pick(d, 'day')} />
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0 touch-pan-y" onPointerDown={onDown} onPointerUp={onUp}>
                <TimeGrid
                  days={view === 'day' ? [selected] : weekDays}
                  events={events}
                  lang={lang}
                  isLight={isLight}
                  use24h={use24h}
                  t={t}
                  selected={selected}
                  onPick={(d) => pick(d, 'day')}
                  onEdit={setEditing}
                  onNew={newAt}
                />
              </div>
            )}
          </div>
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto overscroll-contain" style={topPad}>
        <div className="max-w-3xl mx-auto">
          {viewBar}
          <div className="px-safe [--gutter:16px] flex items-end justify-between">
            <h1 className="text-[34px] font-bold tracking-tight leading-none">{cap(new Intl.DateTimeFormat(locale, { month: 'long' }).format(month))}</h1>
            {showLunar && <span className={`text-[14px] font-medium pb-0.5 ${muted}`}>{lunarYearName(lunarOf(new Date(month.getFullYear(), month.getMonth(), 15)).year)}</span>}
          </div>
          <div className={`mt-3 grid grid-cols-7 text-center text-[12px] font-semibold pb-1.5 border-b ${sep} ${muted}`}>
            {heads.map((h, i) => (
              <div key={i}>{h}</div>
            ))}
          </div>

          <div className="touch-pan-y select-none" onPointerDown={onDown} onPointerUp={onUp} data-cal-grid>
            {weeks.map((week, wi) => (
              <div key={wi} className="relative">
                {/* Month label above the first week, aligned to the 1st, like iOS */}
                {wi === 0 && (
                  <div className="grid grid-cols-7">
                    <div className="text-[19px] font-semibold pl-2 pt-2 pb-1 whitespace-nowrap" style={{ gridColumn: `${first + 1} / -1`, color: CAL_RED }}>
                      {cap(monShort)}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-7">
                  {week.map((d, i) => {
                    if (!d) return <div key={i} />;
                    const isToday = sameDay(d, today);
                    const isSel = sameDay(d, selected);
                    const evs = eventsOn(events, d);
                    const l = showLunar ? lunarOf(d) : null;
                    const weekend = d.getDay() === 0 || d.getDay() === 6;
                    return (
                      <button
                        key={i}
                        onClick={() => setSelected(d)}
                        className={`min-h-[104px] flex flex-col items-center pt-1.5 pb-2 border-t ${sep}`}
                        aria-label={cap(new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(d))}
                        aria-pressed={isSel}
                      >
                        <span
                          className={`w-11 h-11 rounded-full flex flex-col items-center justify-center leading-none ${weekend && !isSel && !isToday ? muted : ''}`}
                          style={
                            isToday
                              ? { backgroundColor: CAL_RED, color: '#fff' }
                              : isSel
                              ? { backgroundColor: isLight ? '#111' : '#fff', color: isLight ? '#fff' : '#000' }
                              : undefined
                          }
                        >
                          <span className="text-[19px] font-semibold tabular-nums">{d.getDate()}</span>
                          {l && (
                            <span
                              className={`text-[10px] mt-[2px] font-medium tabular-nums ${isToday || isSel ? '' : l.day === 1 ? '' : 'opacity-60'}`}
                              style={!isToday && !isSel && l.day === 1 ? { color: CAL_RED } : undefined}
                            >
                              {l.day === 1 ? `${l.day}/${l.month}` : l.day}
                            </span>
                          )}
                        </span>
                        <span className="mt-1.5 w-full px-[3px] space-y-[3px]">
                          {evs.slice(0, 2).map((e) => (
                            <span
                              key={e.id}
                              className="block truncate rounded-[6px] px-1.5 py-[2px] text-[10.5px] font-semibold text-left"
                              style={{ backgroundColor: `color-mix(in srgb, ${eventColor(e, CAL_RED)} 30%, transparent)`, color: eventColor(e, CAL_RED) }}
                            >
                              {e.title}
                            </span>
                          ))}
                          {evs.length > 2 && <span className={`block text-[10.5px] font-semibold ${muted}`}>+{evs.length - 2}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className={`px-safe [--gutter:16px] pt-4 pb-32 border-t ${sep}`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[17px] font-semibold">{cap(new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(selected))}</h2>
              {showLunar && (
                <span className={`text-[13px] font-medium ${muted}`}>
                  {t.calLunarShort} {lunarSel.day}/{lunarSel.month}
                  {lunarSel.leap ? 'n' : ''}
                </span>
              )}
            </div>
            {events == null ? (
              <Loader2 size={16} className={`mt-4 animate-spin ${muted}`} />
            ) : dayEvents.length === 0 ? (
              <p className={`mt-3 text-[15px] ${muted}`}>{t.calNoEventsDay}</p>
            ) : (
              <ul className={`mt-2 rounded-[22px] overflow-hidden divide-y backdrop-blur-xl ${isLight ? 'bg-white/70 divide-slate-900/8' : 'bg-white/[0.09] divide-white/[0.08]'}`}>
                {dayEvents.map((e) => (
                  <li key={e.id}>
                    <button onClick={() => setEditing(e)} className="w-full text-left flex items-stretch gap-3 px-4 py-3">
                      <span className="w-[4px] rounded-full shrink-0" style={{ backgroundColor: eventColor(e, CAL_RED) }} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[16px] font-semibold truncate">{e.title}</span>
                        {e.location && (
                          <span className={`flex items-center gap-1 text-[13px] truncate ${muted}`}>
                            <MapPin size={12} className="shrink-0" />
                            {e.location}
                          </span>
                        )}
                      </span>
                      <span className={`text-[13.5px] text-right shrink-0 tabular-nums ${muted}`}>{timeLabel(e, t, use24h)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Floating bottom controls, like iOS: Today on the left, month arrows on the right */}
      <div data-bottom-bar className="absolute bottom-0 inset-x-0 z-20 flex items-center justify-between px-safe [--gutter:16px] pointer-events-none" style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}>
        <GlassButton onClick={goToday} label={t.calToday} isLight={isLight} className="pointer-events-auto px-5 h-12 text-[17px]">
          {t.calToday}
        </GlassButton>
        <div className="pointer-events-auto">
          <GlassGroup isLight={isLight}>
            <button onClick={() => go(-1)} aria-label={view === 'day' ? t.calPrevDay : view === 'week' ? t.calPrevWeek : t.calPrevMonth} className="w-11 h-9 rounded-full flex items-center justify-center" style={{ color: CAL_RED }}>
              <ChevronLeft size={22} />
            </button>
            <button onClick={() => go(1)} aria-label={view === 'day' ? t.calNextDay : view === 'week' ? t.calNextWeek : t.calNextMonth} className="w-11 h-9 rounded-full flex items-center justify-center" style={{ color: CAL_RED }}>
              <ChevronRight size={22} />
            </button>
          </GlassGroup>
        </div>
      </div>
      {editing && <EventSheet event={editing} onClose={() => setEditing(null)} t={t} lang={lang} isLight={isLight} />}
    </AppScreen>
  );
}

function Row({ label, children, isLight }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-1.5 min-h-[46px]">
      <span className="text-[16px] shrink-0">{label}</span>
      <div className="min-w-0 flex flex-wrap items-center justify-end gap-1.5">{children}</div>
    </div>
  );
}

// Reminder choices (minutes before; all-day events count from 09:00 of the day).
const ALERTS_TIMED = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const ALERTS_ALLDAY = [0, 1440, 2880, 10080];
const alertLabel = (t, m, allDay) =>
  allDay ? t[{ 0: 'calAlert_day0', 1440: 'calAlert_day1', 2880: 'calAlert_day2', 10080: 'calAlert_week' }[m]] || t[`calAlert_${m}`] : m === 0 ? t.calAlert_at : t[`calAlert_${m}`];

function EventSheet({ event, onClose, t, isLight }) {
  const [f, setF] = useState(() => ({
    title: '',
    location: '',
    allDay: true,
    date: dayKey(new Date()),
    endDate: '',
    start: '09:00',
    end: '10:00',
    repeat: 'none',
    color: '',
    notes: '',
    ...event,
    start: event.start || '09:00',
    end: event.end || (event.start ? '' : '10:00'),
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  // Glass over the calendar's wallpaper (not a flat black sheet).
  const group = `rounded-[12px] overflow-hidden divide-y ${isLight ? 'bg-white/80 divide-slate-900/8' : 'bg-white/[0.08] divide-white/[0.08]'}`;
  const input = 'bg-transparent outline-none text-[16px] text-right';
  // Apple-style grey pills for the date and time pickers.
  const pill = `h-[34px] px-2.5 rounded-[8px] outline-none text-[15px] min-w-0 ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.1]'}`;
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';

  const submit = async () => {
    if (!f.title.trim()) return setErr(t.calTitleRequired);
    setBusy(true);
    setErr('');
    try {
      const body = { ...f, endDate: f.endDate && f.endDate > f.date ? f.endDate : '' };
      if (body.allDay) {
        body.start = '';
        body.end = '';
      }
      if (body.alert === undefined || body.alert === null || body.alert === '') delete body.alert;
      else body.alert = Number(body.alert);
      body.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      await saveEvent(body);
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label={event.id ? t.calEditEvent : t.calNewEvent}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[14px] sm:rounded-[14px] backdrop-blur-2xl backdrop-saturate-150 ${isLight ? 'bg-[#f2f2f7]/85' : 'bg-[#16161c]/75 border-t border-white/10'}`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-2 pt-2 pb-1 backdrop-blur-xl" style={{ background: isLight ? 'rgba(242,242,247,.6)' : 'rgba(22,22,28,.55)' }}>
          <button onClick={onClose} className={textBtn} style={{ color: CAL_RED }}>
            {t.cancel}
          </button>
          <span className="text-[16.5px] font-semibold">{event.id ? t.calEditEvent : t.calNewEvent}</span>
          <button onClick={submit} disabled={busy} className={`${textBtn} font-semibold disabled:opacity-50`} style={{ color: CAL_RED }}>
            {busy ? <Loader2 size={18} className="animate-spin" /> : event.id ? t.done : t.add}
          </button>
        </div>
        <div className="p-4 pt-2 space-y-5" style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
          <div className={group}>
            <input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={t.calTitle} aria-label={t.calTitle} autoFocus={!event.id} className="w-full bg-transparent outline-none px-4 h-[46px] text-[16px]" />
            <input value={f.location} onChange={(e) => set('location', e.target.value)} placeholder={t.calLocation} aria-label={t.calLocation} className="w-full bg-transparent outline-none px-4 h-[46px] text-[16px]" />
          </div>
          <div className={group}>
            <Row label={t.allDay} isLight={isLight}>
              <button
                role="switch"
                aria-checked={f.allDay}
                aria-label={t.allDay}
                onClick={() => set('allDay', !f.allDay)}
                className="w-[51px] h-[31px] rounded-full p-[2px] transition-colors"
                style={{ backgroundColor: f.allDay ? '#34c759' : isLight ? '#e5e5ea' : '#39393d' }}
              >
                <span className="block w-[27px] h-[27px] rounded-full bg-white shadow transition-transform" style={{ transform: f.allDay ? 'translateX(20px)' : 'none' }} />
              </button>
            </Row>
            <Row label={t.calStarts} isLight={isLight}>
              <input type="date" value={f.date} onChange={(e) => e.target.value && set('date', e.target.value)} aria-label={t.calStarts} className={`${pill} w-[9.5rem]`} />
              {!f.allDay && <input type="time" value={f.start} onChange={(e) => set('start', e.target.value)} aria-label={t.calStartTime} className={`${pill} w-[7.5rem]`} />}
            </Row>
            <Row label={t.calEnds} isLight={isLight}>
              <input type="date" value={f.endDate || f.date} min={f.date} onChange={(e) => set('endDate', e.target.value)} aria-label={t.calEnds} className={`${pill} w-[9.5rem]`} />
              {!f.allDay && <input type="time" value={f.end} onChange={(e) => set('end', e.target.value)} aria-label={t.calEndTime} className={`${pill} w-[7.5rem]`} />}
            </Row>
            <Row label={t.calRepeat} isLight={isLight}>
              <select value={f.repeat} onChange={(e) => set('repeat', e.target.value)} aria-label={t.calRepeat} className={`${input} ${muted} appearance-none pr-1`}>
                {['none', 'daily', 'weekly', 'monthly', 'yearly', 'lunar-yearly'].map((r) => (
                  <option key={r} value={r}>
                    {t[`calRepeat_${r}`]}
                  </option>
                ))}
              </select>
            </Row>
          </div>
          <div>
            <div className={group}>
              <Row label={t.calAlert} isLight={isLight}>
                <select
                  value={f.alert ?? ''}
                  onChange={(e) => set('alert', e.target.value === '' ? null : Number(e.target.value))}
                  aria-label={t.calAlert}
                  data-cal-alert
                  className={`${input} ${muted} appearance-none pr-1`}
                >
                  <option value="">{t.calAlert_none}</option>
                  {[...new Set([...(f.allDay ? ALERTS_ALLDAY : ALERTS_TIMED), ...(f.alert != null ? [f.alert] : [])])]
                    .sort((a, b) => a - b)
                    .map((m) => (
                      <option key={m} value={m}>
                        {alertLabel(t, m, f.allDay)}
                      </option>
                    ))}
                </select>
              </Row>
            </div>
            {f.alert != null && <p className={`px-4 pt-1.5 text-[12.5px] leading-snug ${muted}`}>{t.calAlertNote}</p>}
          </div>
          <div className={`${group} px-4 py-3`}>
            <div className={`text-[13px] mb-2 ${muted}`}>{t.calColor}</div>
            <div className="flex flex-wrap gap-2.5">
              {EVENT_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => set('color', c)}
                  aria-label={c}
                  aria-pressed={(f.color || EVENT_COLORS[0]) === c}
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: c, boxShadow: (f.color || EVENT_COLORS[0]) === c ? `0 0 0 3px ${isLight ? '#f2f2f7' : '#0d0d0f'}, 0 0 0 5px ${c}` : 'none' }}
                />
              ))}
            </div>
          </div>
          <div className={group}>
            <textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder={t.calNotes} aria-label={t.calNotes} rows={3} className="w-full bg-transparent outline-none px-4 py-3 text-[16px] resize-none" />
          </div>
          {err && <p className="text-[14px] px-1" style={{ color: 'var(--bad)' }}>{err}</p>}
          {event.id && (
            <div className={group}>
              {!confirmDel ? (
                <button onClick={() => setConfirmDel(true)} className="w-full h-[46px] text-[16px]" style={{ color: CAL_RED }}>
                  {t.calDelete}
                </button>
              ) : (
                <div className="p-3 space-y-2">
                  <p className={`text-[13.5px] text-center ${muted}`}>
                    {event.repeat && event.repeat !== 'none' ? t.calDeleteRepeatWarn : t.calDeleteWarn}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmDel(false)} className={`flex-1 h-10 rounded-[10px] text-[15px] ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
                      {t.cancel}
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await deleteEvent(event);
                          onClose();
                        } catch (e) {
                          setErr(e.message);
                        }
                      }}
                      className="flex-1 h-10 rounded-[10px] text-[15px] font-semibold text-white"
                      style={{ backgroundColor: CAL_RED }}
                    >
                      {t.calDelete}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Notes ────────────────────────────────────────────────────────────────

export function NotesApp({ onClose, t, lang, isLight, initial, wallpaper }) {
  const notes = usePim('notes');
  const [openId, setOpenId] = useState(initial?.noteId || (initial?.newNote ? 'new' : null));
  const [q, setQ] = useState('');
  // Folders (0.11.0): null = all notes; a name = that folder. Folders are the names used by
  // notes, plus ones made here that are still empty (kept until the app closes).
  const [folder, setFolder] = useState(null);
  const [made, setMade] = useState([]);
  const [folderSheet, setFolderSheet] = useState(null); // { mode: 'new' | 'rename' | 'delete', name }
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const folders = useMemo(() => {
    const set = new Set(made);
    for (const n of notes || []) if (n.folder) set.add(n.folder);
    return [...set].sort((a, b) => a.localeCompare(b, localeOf(lang)));
  }, [notes, made, lang]);
  const countIn = (f) => (notes || []).filter((n) => n.folder === f).length;
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let list = notes || [];
    if (folder != null) list = list.filter((n) => n.folder === folder);
    return s ? list.filter((n) => n.body.toLowerCase().includes(s)) : list;
  }, [notes, q, folder]);
  // iOS-style sections: Pinned, Today, Yesterday, Previous 7 days, then by month.
  const sections = useMemo(() => {
    const locale = localeOf(lang);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const out = [];
    const push = (key, title, n) => {
      let s = out.find((x) => x.key === key);
      if (!s) out.push((s = { key, title, items: [] }));
      s.items.push(n);
    };
    for (const n of filtered) {
      if (n.pinned) {
        push('pinned', t.notesPinned, n);
        continue;
      }
      const d = new Date(n.updatedAt);
      if (n.updatedAt >= startToday) push('today', t.calToday, n);
      else if (n.updatedAt >= startToday - 86400000) push('yesterday', t.notesYesterday, n);
      else if (n.updatedAt >= startToday - 7 * 86400000) push('week', t.notesPrev7, n);
      else {
        const opts = d.getFullYear() === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' };
        push(`m${d.getFullYear()}-${d.getMonth()}`, cap(new Intl.DateTimeFormat(locale, opts).format(d)), n);
      }
    }
    const order = { pinned: 0, today: 1, yesterday: 2, week: 3 };
    return out.sort((a, b) => (order[a.key] ?? 9) - (order[b.key] ?? 9));
  }, [filtered, lang, t]);
  const card = `rounded-[22px] overflow-hidden backdrop-blur-xl ${isLight ? 'bg-white/70' : 'bg-white/[0.09]'}`;
  const line = isLight ? 'border-slate-900/8' : 'border-white/[0.1]';

  // Rename / delete a folder = change the folder of every note in it.
  const moveAll = async (from, to) => {
    for (const n of (notes || []).filter((x) => x.folder === from)) {
      await saveNote({ ...n, folder: to });
    }
  };
  const submitFolder = async (name) => {
    const sheet = folderSheet;
    setFolderSheet(null);
    if (sheet.mode === 'delete') {
      await moveAll(sheet.name, '').catch(() => {});
      setMade((m) => m.filter((x) => x !== sheet.name));
      setFolder(null);
      return;
    }
    const clean = (name || '').trim().slice(0, 40);
    if (!clean) return;
    if (sheet.mode === 'rename') {
      await moveAll(sheet.name, clean).catch(() => {});
      setMade((m) => m.map((x) => (x === sheet.name ? clean : x)));
    } else if (!folders.includes(clean)) setMade((m) => [...m, clean]);
    setFolder(clean);
  };

  if (openId) {
    const note = openId === 'new' ? null : (notes || []).find((n) => n.id === openId);
    if (openId !== 'new' && notes && !note) {
      // Deleted elsewhere: back to the list.
      setTimeout(() => setOpenId(null));
    }
    return (
      <AppScreen isLight={isLight} label={t.notesApp} wallpaper={wallpaper}>
        <NoteEditor
          key="editor"
          note={note}
          folder={folder || ''}
          folders={folders}
          onNewFolder={(f) => setMade((m) => (m.includes(f) ? m : [...m, f]))}
          onBack={() => setOpenId(null)}
          onCreated={(n) => setOpenId(n.id)}
          t={t}
          lang={lang}
          isLight={isLight}
        />
      </AppScreen>
    );
  }

  const chip = (active) =>
    `h-9 px-3.5 rounded-full text-[14.5px] font-semibold whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
      active ? 'text-black' : `ios-glass-btn ${isLight ? 'ios-glass-light' : ''}`
    }`;
  return (
    <AppScreen isLight={isLight} label={t.notesApp} wallpaper={wallpaper}>
      <TopBar isLight={isLight} left={<GlassButton onClick={onClose} label={t.home} isLight={isLight} className="w-11 px-0"><ChevronLeft size={24} /></GlassButton>} />
      <div className="flex-1 overflow-y-auto overscroll-contain" style={topPad}>
        <div className="max-w-2xl mx-auto px-safe [--gutter:16px] pb-16">
          <div className="flex items-end gap-2">
            <h1 className="flex-1 min-w-0 text-[34px] font-bold tracking-tight leading-tight truncate">{folder ?? t.notesApp}</h1>
            {folder != null && (
              <span className="flex gap-1.5 pb-1.5">
                <button onClick={() => setFolderSheet({ mode: 'rename', name: folder })} aria-label={t.notesFolderRename} className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} w-10 h-10 rounded-full flex items-center justify-center`} style={{ color: NOTES_YELLOW }} data-folder-rename>
                  <Pencil size={17} />
                </button>
                <button onClick={() => setFolderSheet({ mode: 'delete', name: folder })} aria-label={t.notesFolderDelete} className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} w-10 h-10 rounded-full flex items-center justify-center`} style={{ color: NOTES_YELLOW }} data-folder-delete>
                  <FolderMinus size={17} />
                </button>
              </span>
            )}
          </div>
          <div className={`text-[15px] ${muted}`}>{t.notesCount.replace('{n}', folder == null ? (notes || []).length : countIn(folder))}</div>

          {/* Folders */}
          <div className="mt-3 -mx-1 px-1 flex gap-2 overflow-x-auto no-scrollbar pb-1" data-note-folders>
            <button onClick={() => setFolder(null)} className={chip(folder == null)} style={folder == null ? { backgroundColor: NOTES_YELLOW } : undefined} aria-pressed={folder == null}>
              {t.notesFolderAll}
            </button>
            {folders.map((f) => (
              <button key={f} onClick={() => setFolder(f)} className={chip(folder === f)} style={folder === f ? { backgroundColor: NOTES_YELLOW } : undefined} aria-pressed={folder === f} data-folder={f}>
                <Folder size={15} />
                {f}
                <span className="opacity-60 tabular-nums">{countIn(f)}</span>
              </button>
            ))}
            <button onClick={() => setFolderSheet({ mode: 'new', name: '' })} className={chip(false)} aria-label={t.notesFolderNew} data-folder-new>
              <FolderPlus size={16} style={{ color: NOTES_YELLOW }} />
              {t.notesFolderNew}
            </button>
          </div>

          {/* Search (glass capsule) with New note beside it */}
          <div className="mt-3 flex items-center gap-2.5">
            <label className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} flex-1 h-12 px-4 rounded-full flex items-center gap-2.5`} data-notes-search>
              <Search size={19} className={muted} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.notesSearch} aria-label={t.notesSearch} className="flex-1 min-w-0 bg-transparent outline-none text-[17px]" />
              {q && (
                <button onClick={() => setQ('')} aria-label={t.clear} className={muted}>
                  <X size={17} />
                </button>
              )}
            </label>
            <GlassButton onClick={() => setOpenId('new')} label={t.notesNew} isLight={isLight} className="w-12 h-12 px-0" color={NOTES_YELLOW}>
              <SquarePen size={21} />
            </GlassButton>
          </div>

          {notes == null ? (
            <Loader2 size={18} className={`mt-6 animate-spin ${muted}`} />
          ) : filtered.length === 0 ? (
            <p className={`text-center text-[15px] pt-12 ${muted}`}>{q ? t.noResults.replace('{q}', q.trim()) : folder != null ? t.notesFolderEmpty : t.notesEmpty}</p>
          ) : (
            sections.map((sec) => (
              <section key={sec.key} className="mt-6">
                <h2 className="text-[20px] font-bold px-1 mb-2">{sec.title}</h2>
                <ul className={card}>
                  {sec.items.map((n, i) => {
                    const { title, preview } = noteParts(n.body);
                    return (
                      <li key={n.id} className="px-4">
                        <button onClick={() => setOpenId(n.id)} className={`w-full text-left py-3 min-w-0 block ${i ? `border-t ${line}` : ''}`} data-note={n.id}>
                          <span className="block text-[16.5px] font-semibold truncate">{title || t.notesUntitled}</span>
                          <span className={`block text-[14.5px] truncate mt-0.5 ${muted}`}>
                            <span className={isLight ? 'text-slate-600' : 'text-slate-300'}>{relTime(n.updatedAt, lang)}</span>
                            {'  '}
                            {preview || t.notesNoText}
                          </span>
                          {folder == null && n.folder && (
                            <span className={`flex items-center gap-1 text-[12.5px] mt-0.5 ${muted}`}>
                              <Folder size={12} />
                              {n.folder}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
      {folderSheet && <FolderSheet sheet={folderSheet} count={folderSheet.name ? countIn(folderSheet.name) : 0} onSubmit={submitFolder} onClose={() => setFolderSheet(null)} t={t} isLight={isLight} />}
    </AppScreen>
  );
}

// New folder / rename / delete (notes stay, they move out of the folder).
function FolderSheet({ sheet, count, onSubmit, onClose, t, isLight }) {
  const [name, setName] = useState(sheet.mode === 'rename' ? sheet.name : '');
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const del = sheet.mode === 'delete';
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(name);
        }}
        className={`animate-sheet w-full max-w-sm rounded-[14px] p-4 space-y-3 ${isLight ? 'bg-white' : 'bg-[#1c1c1e]'}`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
        data-folder-sheet={sheet.mode}
      >
        <p className="text-[16px] font-semibold text-center">{del ? t.notesFolderDelete : sheet.mode === 'rename' ? t.notesFolderRename : t.notesFolderNew}</p>
        {del ? (
          <p className={`text-[13.5px] text-center ${muted}`}>{t.notesFolderDeleteHelp.replace('{name}', sheet.name).replace('{n}', count)}</p>
        ) : (
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder={t.notesFolderName}
            aria-label={t.notesFolderName}
            className={`w-full h-11 px-3 rounded-[10px] outline-none text-[16px] ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.1]'}`}
            data-folder-name
          />
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={`flex-1 h-11 rounded-[10px] text-[15px] ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={!del && !name.trim()}
            className="flex-1 h-11 rounded-[10px] text-[15px] font-semibold disabled:opacity-40"
            style={del ? { backgroundColor: 'var(--bad)', color: '#fff' } : { backgroundColor: NOTES_YELLOW, color: '#000' }}
            data-folder-ok
          >
            {del ? t.notesFolderDelete : sheet.mode === 'rename' ? t.save : t.add}
          </button>
        </div>
      </form>
    </div>
  );
}

// Moves the format bar above the on-screen keyboard (iOS keeps fixed elements behind it).
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const set = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    set();
    vv.addEventListener('resize', set);
    vv.addEventListener('scroll', set);
    return () => {
      vv.removeEventListener('resize', set);
      vv.removeEventListener('scroll', set);
    };
  }, []);
  return inset;
}

function NoteEditor({ note, folder: newFolder = '', folders, onNewFolder, onBack, onCreated, t, lang, isLight }) {
  const [body, setBody] = useState(note?.body || '');
  const [state, setState] = useState(''); // '' | saving | error
  const [confirmDel, setConfirmDel] = useState(false);
  // A note opens formatted (checklists can be ticked); tapping the text edits it.
  const [editing, setEditing] = useState(!note);
  const [folder, setFolder] = useState(note?.folder ?? newFolder);
  const [pickFolder, setPickFolder] = useState(false);
  const saved = useRef(note?.body || '');
  const savedFolder = useRef(note?.folder ?? newFolder);
  const idRef = useRef(note?.id || null);
  const timer = useRef(null);
  const creating = useRef(null);
  const area = useRef(null);
  const kb = useKeyboardInset();
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const meta = () => ({ pinned: note?.pinned || false, color: note?.color || '' });

  const flush = async (text, f = folder) => {
    clearTimeout(timer.current);
    if (text === saved.current && f === savedFolder.current) return;
    if (!idRef.current && !text.trim()) return;
    setState('saving');
    try {
      if (!idRef.current) {
        // Only one create, even when typing fast.
        creating.current = creating.current || saveNote({ body: text, folder: f });
        const n = await creating.current;
        idRef.current = n.id;
        saved.current = n.body;
        savedFolder.current = n.folder || '';
        if (n.body !== text || savedFolder.current !== f) {
          const u = await saveNote({ ...n, body: text, folder: f });
          saved.current = u.body;
          savedFolder.current = u.folder || '';
        }
        onCreated?.(n);
      } else {
        const u = await saveNote({ id: idRef.current, body: text, folder: f, ...meta() });
        saved.current = u.body;
        savedFolder.current = u.folder || '';
      }
      setState('');
    } catch {
      setState('error');
    }
  };
  const change = (v) => {
    setBody(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(v), 600);
  };
  const back = async () => {
    await flush(body);
    // An emptied note disappears, like in Apple Notes.
    if (idRef.current && !body.trim()) await deleteNote({ id: idRef.current }).catch(() => {});
    onBack();
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // Format bar / Enter: change the text and keep the selection where it belongs.
  const apply = (fn) => {
    const el = area.current;
    if (!el) return;
    const r = fn(el.value, el.selectionStart, el.selectionEnd);
    if (!r) return false;
    // Commit at once and put the caret back before the next key arrives.
    flushSync(() => change(r.value));
    el.focus();
    el.setSelectionRange(r.start, r.end);
    return true;
  };
  const startEditing = (atEnd = true) => {
    setEditing(true);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      if (atEnd) el.setSelectionRange(el.value.length, el.value.length);
    });
  };
  const tools = [
    ['h1', t.notesFmtTitle, <Heading1 key="i" size={19} />, (v, a, b) => applyLineFormat(v, a, b, 'h1')],
    ['h2', t.notesFmtHeading, <Heading2 key="i" size={19} />, (v, a, b) => applyLineFormat(v, a, b, 'h2')],
    ['bold', t.notesFmtBold, <Bold key="i" size={18} />, (v, a, b) => applyInline(v, a, b, '**')],
    ['italic', t.notesFmtItalic, <Italic key="i" size={18} />, (v, a, b) => applyInline(v, a, b, '*')],
    ['strike', t.notesFmtStrike, <Strikethrough key="i" size={18} />, (v, a, b) => applyInline(v, a, b, '~~')],
    ['check', t.notesFmtChecklist, <ListChecks key="i" size={19} />, (v, a, b) => applyLineFormat(v, a, b, 'check')],
    ['bullet', t.notesFmtBullets, <List key="i" size={19} />, (v, a, b) => applyLineFormat(v, a, b, 'bullet')],
    ['number', t.notesFmtNumbers, <ListOrdered key="i" size={19} />, (v, a, b) => applyLineFormat(v, a, b, 'number')],
    ['quote', t.notesFmtQuote, <Quote key="i" size={17} />, (v, a, b) => applyLineFormat(v, a, b, 'quote')],
  ];

  const when = note ? new Date(note.updatedAt) : new Date();
  const stamp = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: 'long', timeStyle: 'short' }).format(when);
  const glass = `ios-glass-btn ${isLight ? 'ios-glass-light' : ''}`;
  return (
    <>
      <TopBar
        isLight={isLight}
        left={
          <GlassButton onClick={back} label={t.notesApp} isLight={isLight} className="w-11 px-0" color={NOTES_YELLOW}>
            <ChevronLeft size={24} />
          </GlassButton>
        }
        right={
          <>
            {state === 'saving' && <Loader2 size={16} className={`animate-spin ${muted}`} aria-label={t.saving} />}
            {state === 'error' && <span className="text-[12.5px]" style={{ color: 'var(--bad)' }}>{t.saveFailed}</span>}
            <button onClick={() => setPickFolder(true)} aria-label={t.notesMoveToFolder} title={t.notesMoveToFolder} className={`${glass} w-11 h-11 rounded-full flex items-center justify-center`} style={{ color: NOTES_YELLOW }} data-note-folder-btn>
              <Folder size={19} />
            </button>
            {note && (
              <button
                onClick={() => saveNote({ ...note, body: saved.current, folder: savedFolder.current, pinned: !note.pinned }).catch(() => setState('error'))}
                aria-label={note.pinned ? t.notesUnpin : t.notesPin}
                aria-pressed={note.pinned}
                className={`${glass} w-11 h-11 rounded-full flex items-center justify-center`}
                style={{ color: NOTES_YELLOW }}
              >
                {note.pinned ? <PinOff size={19} /> : <Pin size={19} />}
              </button>
            )}
            {note && (
              <button onClick={() => setConfirmDel(true)} aria-label={t.notesDelete} className={`${glass} w-11 h-11 rounded-full flex items-center justify-center`} style={{ color: NOTES_YELLOW }}>
                <Trash2 size={19} />
              </button>
            )}
            {editing ? (
              <button
                onClick={() => {
                  document.activeElement?.blur();
                  flush(body);
                  if (body.trim()) setEditing(false);
                }}
                className={`${glass} h-11 px-4 rounded-full text-[16px] font-semibold`}
                style={{ color: NOTES_YELLOW }}
                data-note-done
              >
                {t.done}
              </button>
            ) : (
              <button onClick={() => startEditing()} aria-label={t.notesEdit} className={`${glass} w-11 h-11 rounded-full flex items-center justify-center`} style={{ color: NOTES_YELLOW }} data-note-edit>
                <SquarePen size={19} />
              </button>
            )}
          </>
        }
      />
      <div className="flex-1 overflow-y-auto overscroll-contain" style={topPad}>
        <div className="max-w-2xl mx-auto px-safe [--gutter:18px] h-full flex flex-col">
          <div className={`text-center text-[12.5px] pt-1 pb-2 ${muted}`}>
            {stamp}
            {folder && (
              <>
                {' · '}
                <Folder size={11} className="inline -mt-0.5" /> {folder}
              </>
            )}
          </div>
          {editing ? (
            <textarea
              ref={area}
              value={body}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
                  if (apply((v, a) => continueList(v, a))) e.preventDefault();
                }
              }}
              onBlur={() => flush(body)}
              autoFocus={!note}
              placeholder={t.notesPlaceholder}
              aria-label={t.notesApp}
              className="flex-1 min-h-[60dvh] w-full bg-transparent outline-none resize-none text-[17px] leading-[1.45] pb-40"
              data-note-text
            />
          ) : (
            <div
              className="flex-1 min-h-[60dvh] text-[17px] leading-[1.45] pb-24 cursor-text"
              onClick={(e) => !e.target.closest('a,button') && startEditing()}
              style={{ '--note-link': NOTES_YELLOW }}
              data-note-view
            >
              {body.trim() ? (
                <NoteRender
                  body={body}
                  isLight={isLight}
                  accent={NOTES_YELLOW}
                  onToggle={(i) => {
                    const next = toggleCheck(body, i);
                    setBody(next);
                    flush(next);
                  }}
                />
              ) : (
                <span className={muted}>{t.notesPlaceholder}</span>
              )}
            </div>
          )}
        </div>
      </div>
      {editing && (
        <div className="fixed inset-x-0 z-30 flex justify-center px-safe [--gutter:10px] pointer-events-none" style={{ bottom: kb ? kb + 6 : 'calc(var(--safe-bottom) + 10px)' }}>
          <div className={`${glass} pointer-events-auto max-w-full overflow-x-auto no-scrollbar rounded-full p-1 flex gap-0.5`} role="toolbar" aria-label={t.notesFormat} data-note-toolbar>
            {tools.map(([k, label, icon, fn]) => (
              <button
                key={k}
                type="button"
                // Keep the keyboard and the selection: the button never takes the focus.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => apply(fn)}
                aria-label={label}
                title={label}
                className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${isLight ? 'active:bg-slate-900/10' : 'active:bg-white/15'}`}
                data-fmt={k}
              >
                {icon}
              </button>
            ))}
          </div>
        </div>
      )}
      {pickFolder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3" onClick={() => setPickFolder(false)}>
          <div onClick={(e) => e.stopPropagation()} className={`animate-sheet w-full max-w-sm rounded-[14px] p-2 ${isLight ? 'bg-white' : 'bg-[#1c1c1e]'}`} style={{ marginBottom: 'var(--safe-bottom)' }} data-folder-picker>
            <p className="text-[15px] font-semibold text-center py-2">{t.notesMoveToFolder}</p>
            <ul className="max-h-[50dvh] overflow-y-auto">
              {['', ...folders].map((f) => (
                <li key={f || '-'}>
                  <button
                    onClick={() => {
                      setFolder(f);
                      setPickFolder(false);
                      flush(body, f);
                    }}
                    className={`w-full h-11 px-3 rounded-[10px] flex items-center gap-2.5 text-[15.5px] text-left ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`}
                    data-pick-folder={f}
                  >
                    <Folder size={17} style={{ color: NOTES_YELLOW }} className={f ? '' : 'opacity-40'} />
                    <span className="flex-1 truncate">{f || t.notesNoFolder}</span>
                    {folder === f && <Check size={17} style={{ color: NOTES_YELLOW }} />}
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="flex gap-2 p-1 pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget).get('f')?.toString().trim().slice(0, 40);
                if (!f) return;
                onNewFolder?.(f);
                setFolder(f);
                setPickFolder(false);
                flush(body, f);
              }}
            >
              <input name="f" maxLength={40} placeholder={t.notesFolderNew} aria-label={t.notesFolderNew} className={`flex-1 min-w-0 h-10 px-3 rounded-[10px] outline-none text-[15px] ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.1]'}`} data-new-folder-input />
              <button type="submit" className="h-10 px-4 rounded-[10px] text-[15px] font-semibold text-black" style={{ backgroundColor: NOTES_YELLOW }}>
                {t.add}
              </button>
            </form>
          </div>
        </div>
      )}
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3" onClick={() => setConfirmDel(false)}>
          <div onClick={(e) => e.stopPropagation()} className={`animate-sheet w-full max-w-sm rounded-[14px] p-4 space-y-3 ${isLight ? 'bg-white' : 'bg-[#1c1c1e]'}`} style={{ marginBottom: 'var(--safe-bottom)' }}>
            <p className="text-[15px] font-semibold text-center">{t.notesDeleteConfirm}</p>
            <p className={`text-[13px] text-center ${muted}`}>{noteParts(body).title || t.notesUntitled}</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDel(false)} className={`flex-1 h-11 rounded-[10px] text-[15px] ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
                {t.cancel}
              </button>
              <button
                onClick={async () => {
                  clearTimeout(timer.current);
                  await deleteNote({ id: idRef.current }).catch(() => {});
                  onBack();
                }}
                className="flex-1 h-11 rounded-[10px] text-[15px] font-semibold text-white"
                style={{ backgroundColor: 'var(--bad)' }}
              >
                {t.notesDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
