// The built-in Calendar and Notes apps (full screen, Apple-style), opened from
// their home-screen icons and widgets. Data: /api/calendar/events, /api/notes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, MapPin, Pin, PinOff, Plus, Search, SquarePen, Trash2, X } from 'lucide-react';
import { lunarOf, lunarYearName } from '../lunar';
import {
  EVENT_COLORS,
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

function AppScreen({ isLight, children, label }) {
  useEffect(() => {
    document.documentElement.classList.add('sheet-open');
    return () => document.documentElement.classList.remove('sheet-open');
  }, []);
  return (
    <div
      role="dialog"
      aria-label={label}
      className={`fixed inset-0 z-40 flex flex-col animate-app-open ${isLight ? 'text-slate-900' : 'text-slate-50'}`}
      style={{ background: isLight ? '#f2f2f7' : '#000' }}
    >
      {children}
    </div>
  );
}

function TopBar({ left, right, children, isLight }) {
  return (
    <div
      className={`shrink-0 flex items-center gap-2 px-safe [--gutter:8px] pb-1.5 ${isLight ? 'bg-[#f2f2f7]/90' : 'bg-black/85'} backdrop-blur-xl`}
      style={{ paddingTop: 'calc(var(--bar-top) - 4px)' }}
    >
      <div className="flex-1 min-w-0 flex items-center">{left}</div>
      {children}
      <div className="flex-1 min-w-0 flex items-center justify-end gap-1">{right}</div>
    </div>
  );
}

const textBtn = 'h-10 px-2 rounded-full flex items-center gap-0.5 text-[16.5px] font-normal';
const iconBtn = 'w-10 h-10 rounded-full flex items-center justify-center';

// ── Calendar ─────────────────────────────────────────────────────────────

export function CalendarApp({ onClose, t, lang, isLight, accent, use24h, showLunar, onToggleLunar }) {
  const events = usePim('events');
  const today = new Date();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(today);
  const [editing, setEditing] = useState(null);
  const locale = localeOf(lang);
  const cells = monthCells(month.getFullYear(), month.getMonth(), lang);
  const heads = weekdayHeads(lang, 'narrow');
  const dayEvents = eventsOn(events, selected);
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const sep = isLight ? 'border-slate-900/10' : 'border-white/[0.12]';

  const go = (n) => {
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

  const lunarSel = lunarOf(selected);
  return (
    <AppScreen isLight={isLight} label={t.calendarApp}>
      <TopBar
        isLight={isLight}
        left={
          <button onClick={onClose} className={textBtn} style={{ color: CAL_RED }}>
            <ChevronLeft size={24} />
            {t.home}
          </button>
        }
        right={
          <>
            <button onClick={onToggleLunar} aria-pressed={showLunar} title={t.calShowLunar} className={`h-8 px-2.5 rounded-full text-[13px] font-semibold border ${showLunar ? '' : 'opacity-50'}`} style={{ color: CAL_RED, borderColor: `${CAL_RED}66` }}>
              {t.calLunarShort}
            </button>
            <button onClick={() => setEditing({ date: dayKey(selected), allDay: true, repeat: 'none', title: '' })} aria-label={t.calNewEvent} className={iconBtn} style={{ color: CAL_RED }}>
              <Plus size={24} />
            </button>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-2xl mx-auto px-safe">
          <div className="flex items-end justify-between pt-1 pb-2">
            <div>
              <h1 className="text-[32px] font-bold tracking-tight leading-none">{cap(new Intl.DateTimeFormat(locale, { month: 'long' }).format(month))}</h1>
              <div className={`mt-1 text-[14px] font-medium ${muted}`}>
                {month.getFullYear()}
                {showLunar && ` · ${lunarYearName(lunarOf(new Date(month.getFullYear(), month.getMonth(), 15)).year)}`}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => go(-1)} aria-label={t.calPrevMonth} className={iconBtn} style={{ color: CAL_RED }}>
                <ChevronLeft size={22} />
              </button>
              <button onClick={goToday} className="h-8 px-3 rounded-full text-[14px] font-semibold" style={{ color: CAL_RED, backgroundColor: `${CAL_RED}1f` }}>
                {t.calToday}
              </button>
              <button onClick={() => go(1)} aria-label={t.calNextMonth} className={iconBtn} style={{ color: CAL_RED }}>
                <ChevronRight size={22} />
              </button>
            </div>
          </div>
          <div className={`grid grid-cols-7 text-center text-[11.5px] font-semibold pb-1 border-b ${sep} ${muted}`}>
            {heads.map((h, i) => (
              <div key={i}>{h}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 touch-pan-y select-none" onPointerDown={onDown} onPointerUp={onUp} data-cal-grid>
            {cells.map((d, i) => {
              if (!d) return <div key={i} className={`border-b ${sep}`} />;
              const isToday = sameDay(d, today);
              const isSel = sameDay(d, selected);
              const evs = eventsOn(events, d);
              const l = showLunar ? lunarOf(d) : null;
              const weekend = d.getDay() === 0 || d.getDay() === 6;
              return (
                <button key={i} onClick={() => setSelected(d)} className={`h-[64px] flex flex-col items-center pt-1 border-b ${sep}`} aria-label={cap(new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(d))} aria-pressed={isSel}>
                  <span
                    className={`w-[30px] h-[30px] rounded-full flex items-center justify-center text-[17px] tabular-nums ${isSel || isToday ? 'font-semibold' : ''} ${weekend && !isSel && !isToday ? muted : ''}`}
                    style={isSel ? { backgroundColor: isToday ? CAL_RED : isLight ? '#111' : '#fff', color: isToday ? '#fff' : isLight ? '#fff' : '#000' } : isToday ? { color: CAL_RED } : undefined}
                  >
                    {d.getDate()}
                  </span>
                  {l && (
                    <span className={`text-[9.5px] leading-none mt-0.5 ${l.day === 1 ? 'font-bold' : muted}`} style={l.day === 1 ? { color: CAL_RED } : undefined}>
                      {l.day === 1 ? `${l.day}/${l.month}${l.leap ? 'n' : ''}` : l.day}
                    </span>
                  )}
                  <span className="flex gap-[3px] mt-[3px] h-[5px]">
                    {evs.slice(0, 3).map((e) => (
                      <span key={e.id} className="w-[5px] h-[5px] rounded-full" style={{ backgroundColor: eventColor(e, CAL_RED) }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 pb-10">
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
              <div className={`mt-4 flex items-center gap-2 text-[14px] ${muted}`}>
                <Loader2 size={16} className="animate-spin" />
              </div>
            ) : dayEvents.length === 0 ? (
              <p className={`mt-3 text-[15px] ${muted}`}>{t.calNoEventsDay}</p>
            ) : (
              <ul className={`mt-2 rounded-[14px] overflow-hidden divide-y ${isLight ? 'bg-white divide-slate-900/8' : 'bg-[#1c1c1e] divide-white/[0.08]'}`}>
                {dayEvents.map((e) => (
                  <li key={e.id}>
                    <button onClick={() => setEditing(e)} className="w-full text-left flex items-stretch gap-3 px-3.5 py-2.5">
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
  const group = `rounded-[12px] overflow-hidden divide-y ${isLight ? 'bg-white divide-slate-900/8' : 'bg-[#1c1c1e] divide-white/[0.08]'}`;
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
      await saveEvent(body);
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose}>
      <div
        role="dialog"
        aria-label={event.id ? t.calEditEvent : t.calNewEvent}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[14px] sm:rounded-[14px] ${isLight ? 'bg-[#f2f2f7]' : 'bg-[#0d0d0f]'}`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-2 pt-2 pb-1 backdrop-blur-xl" style={{ background: isLight ? 'rgba(242,242,247,.9)' : 'rgba(13,13,15,.9)' }}>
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
              {!f.allDay && <input type="time" value={f.start} onChange={(e) => set('start', e.target.value)} aria-label={t.calStartTime} className={`${pill} w-[6.5rem]`} />}
            </Row>
            <Row label={t.calEnds} isLight={isLight}>
              <input type="date" value={f.endDate || f.date} min={f.date} onChange={(e) => set('endDate', e.target.value)} aria-label={t.calEnds} className={`${pill} w-[9.5rem]`} />
              {!f.allDay && <input type="time" value={f.end} onChange={(e) => set('end', e.target.value)} aria-label={t.calEndTime} className={`${pill} w-[6.5rem]`} />}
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

export function NotesApp({ onClose, t, lang, isLight, initial }) {
  const notes = usePim('notes');
  const [openId, setOpenId] = useState(initial?.noteId || (initial?.newNote ? 'new' : null));
  const [q, setQ] = useState('');
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = notes || [];
    return s ? list.filter((n) => n.body.toLowerCase().includes(s)) : list;
  }, [notes, q]);
  const pinned = filtered.filter((n) => n.pinned);
  const others = filtered.filter((n) => !n.pinned);
  const group = `rounded-[12px] overflow-hidden divide-y ${isLight ? 'bg-white divide-slate-900/8' : 'bg-[#1c1c1e] divide-white/[0.08]'}`;

  if (openId) {
    const note = openId === 'new' ? null : (notes || []).find((n) => n.id === openId);
    if (openId !== 'new' && notes && !note) {
      // Deleted elsewhere: back to the list.
      setTimeout(() => setOpenId(null));
    }
    return (
      <AppScreen isLight={isLight} label={t.notesApp}>
        <NoteEditor key="editor" note={note} onBack={() => setOpenId(null)} onCreated={(n) => setOpenId(n.id)} t={t} lang={lang} isLight={isLight} />
      </AppScreen>
    );
  }

  const section = (title, list) =>
    list.length > 0 && (
      <div>
        <div className="text-[19px] font-bold px-1 mb-1.5">{title}</div>
        <ul className={group}>
          {list.map((n) => {
            const { title: nt, preview } = noteParts(n.body);
            return (
              <li key={n.id}>
                <button onClick={() => setOpenId(n.id)} className="w-full text-left px-4 py-2.5 min-w-0 block" data-note={n.id}>
                  <span className="block text-[16px] font-semibold truncate">{nt || t.notesUntitled}</span>
                  <span className={`block text-[14px] truncate ${muted}`}>
                    <span className={isLight ? 'text-slate-700' : 'text-slate-200'}>{relTime(n.updatedAt, lang)}</span>
                    {'  '}
                    {preview || t.notesNoText}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );

  return (
    <AppScreen isLight={isLight} label={t.notesApp}>
      <TopBar
        isLight={isLight}
        left={
          <button onClick={onClose} className={textBtn} style={{ color: NOTES_YELLOW }}>
            <ChevronLeft size={24} />
            {t.home}
          </button>
        }
      />
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-2xl mx-auto px-safe pb-28 space-y-5">
          <h1 className="text-[34px] font-bold tracking-tight leading-tight">{t.notesApp}</h1>
          <label className={`flex items-center gap-2 h-10 px-3 rounded-[10px] ${isLight ? 'bg-slate-900/[0.06]' : 'bg-[#1c1c1e]'}`}>
            <Search size={17} className={muted} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.notesSearch} aria-label={t.notesSearch} className="flex-1 bg-transparent outline-none text-[16px]" />
            {q && (
              <button onClick={() => setQ('')} aria-label={t.clear} className={muted}>
                <X size={16} />
              </button>
            )}
          </label>
          {notes == null ? (
            <Loader2 size={18} className={`animate-spin ${muted}`} />
          ) : filtered.length === 0 ? (
            <p className={`text-center text-[15px] pt-10 ${muted}`}>{q ? t.noResults.replace('{q}', q.trim()) : t.notesEmpty}</p>
          ) : (
            <>
              {section(t.notesPinned, pinned)}
              {section(pinned.length ? t.notesOthers : t.notesAll, others)}
            </>
          )}
        </div>
      </div>
      <div
        className={`absolute bottom-0 inset-x-0 flex items-center justify-between px-safe pt-2 ${isLight ? 'bg-[#f2f2f7]/90' : 'bg-black/85'} backdrop-blur-xl border-t ${isLight ? 'border-slate-900/10' : 'border-white/10'}`}
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)' }}
      >
        <span className="w-10" />
        <span className={`text-[12px] ${muted}`}>{t.notesCount.replace('{n}', (notes || []).length)}</span>
        <button onClick={() => setOpenId('new')} aria-label={t.notesNew} className={iconBtn} style={{ color: NOTES_YELLOW }}>
          <SquarePen size={23} />
        </button>
      </div>
    </AppScreen>
  );
}

function NoteEditor({ note, onBack, onCreated, t, lang, isLight }) {
  const [body, setBody] = useState(note?.body || '');
  const [state, setState] = useState(''); // '' | saving | error
  const [confirmDel, setConfirmDel] = useState(false);
  const saved = useRef(note?.body || '');
  const idRef = useRef(note?.id || null);
  const timer = useRef(null);
  const creating = useRef(null);
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';

  const flush = async (text) => {
    clearTimeout(timer.current);
    if (text === saved.current) return;
    if (!idRef.current && !text.trim()) return;
    setState('saving');
    try {
      if (!idRef.current) {
        // Only one create, even when typing fast.
        creating.current = creating.current || saveNote({ body: text });
        const n = await creating.current;
        idRef.current = n.id;
        saved.current = n.body;
        if (n.body !== text) {
          const u = await saveNote({ ...n, body: text });
          saved.current = u.body;
        }
        onCreated?.(n);
      } else {
        const u = await saveNote({ id: idRef.current, body: text, pinned: note?.pinned || false, color: note?.color || '' });
        saved.current = u.body;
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

  const when = note ? new Date(note.updatedAt) : new Date();
  const stamp = new Intl.DateTimeFormat(localeOf(lang), { dateStyle: 'long', timeStyle: 'short' }).format(when);
  return (
    <>
      <TopBar
        isLight={isLight}
        left={
          <button onClick={back} className={textBtn} style={{ color: NOTES_YELLOW }}>
            <ChevronLeft size={24} />
            {t.notesApp}
          </button>
        }
        right={
          <>
            {state === 'saving' && <Loader2 size={16} className={`animate-spin ${muted}`} aria-label={t.saving} />}
            {state === 'error' && <span className="text-[12.5px]" style={{ color: 'var(--bad)' }}>{t.saveFailed}</span>}
            {note && (
              <button
                onClick={() => saveNote({ ...note, body: saved.current, pinned: !note.pinned }).catch(() => setState('error'))}
                aria-label={note.pinned ? t.notesUnpin : t.notesPin}
                aria-pressed={note.pinned}
                className={iconBtn}
                style={{ color: NOTES_YELLOW }}
              >
                {note.pinned ? <PinOff size={20} /> : <Pin size={20} />}
              </button>
            )}
            {note && (
              <button onClick={() => setConfirmDel(true)} aria-label={t.notesDelete} className={iconBtn} style={{ color: NOTES_YELLOW }}>
                <Trash2 size={20} />
              </button>
            )}
            <button onClick={() => document.activeElement?.blur()} className={`${textBtn} font-semibold`} style={{ color: NOTES_YELLOW }}>
              {t.done}
            </button>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-2xl mx-auto px-safe h-full flex flex-col">
          <div className={`text-center text-[12.5px] pt-1 pb-2 ${muted}`}>{stamp}</div>
          <textarea
            value={body}
            onChange={(e) => change(e.target.value)}
            onBlur={() => flush(body)}
            autoFocus={!note}
            placeholder={t.notesPlaceholder}
            aria-label={t.notesApp}
            className="flex-1 min-h-[60dvh] w-full bg-transparent outline-none resize-none text-[17px] leading-[1.45] pb-24"
          />
        </div>
      </div>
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

