// Calendar app views besides Month (0.11.0): Day and Week (hour grid with the
// all-day events on top, like iOS), List (upcoming days with events) and search.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { MapPin, Search } from 'lucide-react';
import { addDays, cap, eventColor, eventsOn, localeOf, sameDay, timeLabel } from '../pim';
import { CAL_RED } from './PimWidgets';

const HOUR = 48; // px per hour in the Day / Week grid
export const weekStartOf = (d, lang) => {
  const ws = lang === 'en' ? 0 : 1;
  return addDays(d, -((d.getDay() - ws + 7) % 7));
};
const mins = (hm) => {
  if (!hm) return null;
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + (m || 0);
};

// Timed events of one day placed side by side when they overlap.
function layoutDay(evs) {
  const items = evs
    .filter((e) => !e.allDay && !e.endDate && mins(e.start) != null)
    .map((e) => {
      const s = mins(e.start);
      const end = mins(e.end);
      return { e, s, end: end != null && end > s ? end : Math.min(24 * 60, s + 60) };
    })
    .sort((a, b) => a.s - b.s || b.end - a.end);
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const cols = [];
    for (const it of group) {
      let c = cols.findIndex((last) => last <= it.s);
      if (c < 0) {
        c = cols.length;
        cols.push(0);
      }
      cols[c] = it.end;
      it.col = c;
    }
    for (const it of group) out.push({ ...it, cols: cols.length });
    group = [];
  };
  for (const it of items) {
    if (group.length && it.s >= groupEnd) flush();
    group.push(it);
    groupEnd = Math.max(groupEnd, it.end);
  }
  if (group.length) flush();
  return out;
}
// All-day events and multi-day timed events go into the strip above the hours.
const allDayOf = (evs) => evs.filter((e) => e.allDay || e.endDate || mins(e.start) == null);

export function TimeGrid({ days, events, lang, isLight, use24h, t, onPick, onEdit, onNew, selected }) {
  const scroller = useRef(null);
  const today = new Date();
  const locale = localeOf(lang);
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const line = isLight ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.1)';
  const per = days.map((d) => eventsOn(events, d));
  const strip = per.map(allDayOf);
  const hasStrip = strip.some((s) => s.length);
  const week = days.length > 1;
  // Start at 07:00, or one hour before now when today is shown.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const showsToday = days.some((d) => sameDay(d, today));
    const h = showsToday ? Math.max(0, today.getHours() - 1) : 7;
    el.scrollTop = h * HOUR;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.length, days[0]?.getTime()]);
  const fmtHour = (h) => (use24h ? `${String(h).padStart(2, '0')}:00` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);
  const nowMin = today.getHours() * 60 + today.getMinutes();
  const gutter = use24h ? 44 : 50;

  return (
    <div className="flex flex-col min-h-0 flex-1" data-cal-timegrid={days.length}>
      {week && (
        <div className="flex border-b" style={{ borderColor: line, paddingLeft: gutter }}>
          {days.map((d) => {
            const isToday = sameDay(d, today);
            const isSel = selected && sameDay(d, selected);
            return (
              <button key={d.getTime()} onClick={() => onPick(d)} className="flex-1 min-w-0 flex flex-col items-center py-1.5" aria-label={cap(new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(d))}>
                <span className={`text-[11px] font-semibold uppercase ${muted}`}>{new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(d)}</span>
                <span
                  className="mt-0.5 w-8 h-8 rounded-full grid place-items-center text-[16px] font-semibold tabular-nums"
                  style={isToday ? { backgroundColor: CAL_RED, color: '#fff' } : isSel ? { backgroundColor: isLight ? '#111' : '#fff', color: isLight ? '#fff' : '#000' } : undefined}
                >
                  {d.getDate()}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {hasStrip && (
        <div className="flex border-b py-1" style={{ borderColor: line }} data-cal-allday>
          <div className={`shrink-0 text-[10.5px] font-medium pt-1 pr-1 text-right ${muted}`} style={{ width: gutter }}>
            {t.allDay}
          </div>
          {strip.map((list, i) => (
            <div key={i} className="flex-1 min-w-0 px-[2px] space-y-[2px]">
              {list.slice(0, week ? 3 : 6).map((e) => (
                <button
                  key={e.id}
                  onClick={() => onEdit(e)}
                  className="block w-full truncate rounded-[6px] px-1.5 py-[2px] text-[11px] font-semibold text-left"
                  style={{ backgroundColor: `color-mix(in srgb, ${eventColor(e, CAL_RED)} 30%, transparent)`, color: eventColor(e, CAL_RED) }}
                >
                  {e.title}
                </button>
              ))}
              {list.length > (week ? 3 : 6) && <span className={`block text-[10px] font-semibold ${muted}`}>+{list.length - (week ? 3 : 6)}</span>}
            </div>
          ))}
        </div>
      )}
      <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain" data-cal-hours>
        <div className="relative flex" style={{ height: 24 * HOUR + 8 }}>
          <div className="shrink-0 relative" style={{ width: gutter }}>
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className={`absolute right-1.5 -translate-y-1/2 text-[10.5px] tabular-nums ${muted}`} style={{ top: h * HOUR + 4 }}>
                {h ? fmtHour(h) : ''}
              </span>
            ))}
          </div>
          <div className="relative flex-1 flex">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="absolute inset-x-0 border-t pointer-events-none" style={{ top: h * HOUR + 4, borderColor: line }} />
            ))}
            {days.map((d, di) => {
              const placed = layoutDay(per[di]);
              const isToday = sameDay(d, today);
              return (
                <div
                  key={d.getTime()}
                  className={`relative flex-1 min-w-0 ${week && di ? 'border-l' : ''}`}
                  style={{ borderColor: line }}
                  onDoubleClick={(ev) => {
                    const r = ev.currentTarget.getBoundingClientRect();
                    const h = Math.max(0, Math.min(23, Math.floor((ev.clientY - r.top - 4) / HOUR)));
                    onNew?.(d, h);
                  }}
                >
                  {placed.map(({ e, s, end, col, cols }) => (
                    <button
                      key={e.id}
                      onClick={() => onEdit(e)}
                      className="absolute rounded-[6px] px-1 py-0.5 text-left overflow-hidden border-l-[3px]"
                      style={{
                        top: (s / 60) * HOUR + 5,
                        height: Math.max(18, ((end - s) / 60) * HOUR - 2),
                        left: `calc(${(col / cols) * 100}% + 1px)`,
                        width: `calc(${100 / cols}% - 2px)`,
                        backgroundColor: `color-mix(in srgb, ${eventColor(e, CAL_RED)} 28%, transparent)`,
                        borderColor: eventColor(e, CAL_RED),
                      }}
                      data-cal-block={e.id}
                    >
                      <span className="block text-[11.5px] font-semibold leading-tight truncate">{e.title}</span>
                      {!week && end - s >= 45 && <span className={`block text-[10.5px] leading-tight truncate ${muted}`}>{timeLabel(e, t, use24h)}{e.location ? ` · ${e.location}` : ''}</span>}
                    </button>
                  ))}
                  {isToday && (
                    <span className="absolute inset-x-0 pointer-events-none z-10" style={{ top: (nowMin / 60) * HOUR + 4 }} data-cal-now>
                      <span className="absolute -left-1 -top-[4px] w-2 h-2 rounded-full" style={{ backgroundColor: CAL_RED }} />
                      <span className="block h-[2px]" style={{ backgroundColor: CAL_RED }} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="h-28" />
      </div>
    </div>
  );
}

// Upcoming days that have events, from `from` on (List view), or the search results.
export function AgendaList({ events, from, days = 120, lang, isLight, use24h, t, onEdit, onPick, query = '' }) {
  const locale = localeOf(lang);
  const muted = isLight ? 'text-slate-500' : 'text-[#8e8e93]';
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const out = [];
    const match = (e) => !q || [e.title, e.location, e.notes].some((x) => (x || '').toLowerCase().includes(q));
    const list = (events || []).filter(match);
    if (!list.length) return out;
    if (!q) {
      let total = 0;
      for (let i = 0; i < days && total < 200; i++) {
        const d = addDays(from, i);
        const evs = eventsOn(list, d);
        if (evs.length) {
          out.push({ d, evs });
          total += evs.length;
        }
      }
      return out;
    }
    // Search: the next 3 times of each match (two years ahead); a match with none
    // ahead shows its latest time in the past year.
    const byDay = new Map();
    const add = (d, e) => {
      const k = d.getTime();
      if (!byDay.has(k)) byDay.set(k, { d, evs: [] });
      byDay.get(k).evs.push(e);
    };
    const seen = {};
    for (let i = 0; i < 730; i++) {
      const d = addDays(from, i);
      for (const e of eventsOn(list, d)) {
        if ((seen[e.id] || 0) >= 3) continue;
        seen[e.id] = (seen[e.id] || 0) + 1;
        add(d, e);
      }
      if (list.every((e) => (seen[e.id] || 0) >= 3)) break;
    }
    const past = list.filter((e) => !seen[e.id]);
    for (let i = 1; i <= 365 && past.length; i++) {
      const d = addDays(from, -i);
      for (const e of eventsOn(past, d)) {
        add(d, e);
        past.splice(past.indexOf(e), 1);
      }
    }
    out.push(...[...byDay.values()].sort((x, y) => x.d - y.d));
    return out;
  }, [events, from, days, q]);
  const today = new Date();
  const first = useRef(null);
  // Search: show the first result from today on.
  useEffect(() => {
    if (q && first.current) first.current.scrollIntoView({ block: 'start' });
  }, [q, groups.length]);
  const firstUpcoming = groups.findIndex((g) => g.d >= addDays(today, -1) && (g.d >= today || sameDay(g.d, today)));
  if (!groups.length) {
    return (
      <div className={`px-safe [--gutter:16px] pt-10 text-center text-[15px] ${muted}`} data-cal-empty>
        {q ? (
          <>
            <Search size={28} className="mx-auto mb-2 opacity-60" />
            {t.calSearchNone.replace('{q}', query.trim())}
          </>
        ) : (
          t.calListEmpty
        )}
      </div>
    );
  }
  return (
    <div className="px-safe [--gutter:16px] pb-32" data-cal-list>
      {groups.map((g, gi) => {
        const isToday = sameDay(g.d, today);
        return (
          <section key={g.d.getTime()} ref={gi === (firstUpcoming < 0 ? 0 : firstUpcoming) ? first : undefined} className="pt-4 scroll-mt-2">
            <button onClick={() => onPick(g.d)} className="flex items-baseline gap-2 text-left">
              <span className="text-[15px] font-semibold" style={isToday ? { color: CAL_RED } : undefined}>
                {cap(new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(g.d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) }).format(g.d))}
              </span>
              {isToday && <span className="text-[12.5px] font-semibold" style={{ color: CAL_RED }}>{t.calToday}</span>}
            </button>
            <ul className={`mt-1.5 rounded-[18px] overflow-hidden divide-y backdrop-blur-xl ${isLight ? 'bg-white/70 divide-slate-900/8' : 'bg-white/[0.09] divide-white/[0.08]'}`}>
              {g.evs.map((e) => (
                <li key={e.id}>
                  <button onClick={() => onEdit(e)} className="w-full text-left flex items-stretch gap-3 px-4 py-2.5" data-cal-item={e.id}>
                    <span className="w-[4px] rounded-full shrink-0" style={{ backgroundColor: eventColor(e, CAL_RED) }} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15.5px] font-semibold truncate">{e.title}</span>
                      {e.location && (
                        <span className={`flex items-center gap-1 text-[12.5px] truncate ${muted}`}>
                          <MapPin size={12} className="shrink-0" />
                          {e.location}
                        </span>
                      )}
                    </span>
                    <span className={`text-[13px] text-right shrink-0 tabular-nums ${muted}`}>{timeLabel(e, t, use24h)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
