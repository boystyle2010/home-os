// Shared client-side store for the Calendar and Notes apps / widgets.
// One fetch feeds every widget and the app; saves update all of them at once.
import { useEffect, useState } from 'react';
import { lunarOf } from './lunar';
import { plainText } from './components/NoteRich';

const stores = {
  events: { url: '/api/calendar/events', data: null, at: 0, subs: new Set(), loading: null },
  notes: { url: '/api/notes', data: null, at: 0, subs: new Set(), loading: null },
};

const emit = (s) => s.subs.forEach((fn) => fn(s.data));

export function refresh(kind) {
  const s = stores[kind];
  if (s.loading) return s.loading;
  s.loading = fetch(s.url)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((list) => {
      s.data = Array.isArray(list) ? list : [];
      s.at = Date.now();
      emit(s);
      return s.data;
    })
    .catch(() => s.data)
    .finally(() => {
      s.loading = null;
    });
  return s.loading;
}

export function usePim(kind) {
  const s = stores[kind];
  const [data, setData] = useState(s.data);
  useEffect(() => {
    s.subs.add(setData);
    if (!s.data || Date.now() - s.at > 60 * 1000) refresh(kind);
    const onWake = () => !document.hidden && Date.now() - s.at > 60 * 1000 && refresh(kind);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      s.subs.delete(setData);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [kind]);
  return data;
}

async function send(kind, method, item) {
  const s = stores[kind];
  const url = item.id ? `${s.url}/${encodeURIComponent(item.id)}` : s.url;
  const res = await fetch(url, {
    method,
    headers: method === 'DELETE' ? undefined : { 'Content-Type': 'application/json' },
    body: method === 'DELETE' ? undefined : JSON.stringify(item),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      // not JSON
    }
    throw new Error(msg);
  }
  if (method === 'DELETE') {
    s.data = (s.data || []).filter((x) => x.id !== item.id);
    emit(s);
    return null;
  }
  const saved = await res.json();
  const rest = (s.data || []).filter((x) => x.id !== saved.id);
  s.data = kind === 'notes' ? sortNotes([saved, ...rest]) : [...rest, saved];
  emit(s);
  return saved;
}

export const saveEvent = (e) => send('events', e.id ? 'PUT' : 'POST', e);
export const deleteEvent = (e) => send('events', 'DELETE', e);
export const saveNote = (n) => send('notes', n.id ? 'PUT' : 'POST', n);
export const deleteNote = (n) => send('notes', 'DELETE', n);

export const sortNotes = (list) =>
  [...list].sort((a, b) => (b.pinned === a.pinned ? b.updatedAt - a.updatedAt : b.pinned ? 1 : -1));

// ── Dates ────────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const localeOf = (lang) => (lang === 'en' ? 'en-US' : 'vi-VN');
export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Does an event (or a day of a multi-day event) fall on `day`?
function occursOn(e, day) {
  const start = parseDay(e.date);
  const len = e.endDate ? Math.round((parseDay(e.endDate) - start) / 86400000) : 0;
  if (day < start) return false;
  // Check each day the event spans: the occurrence may have begun up to `len` days earlier.
  for (let back = 0; back <= len; back++) {
    const s = addDays(day, -back);
    if (s < start) break;
    let hit = false;
    switch (e.repeat) {
      case 'daily':
        hit = true;
        break;
      case 'weekly':
        hit = s.getDay() === start.getDay();
        break;
      case 'monthly':
        hit = s.getDate() === start.getDate();
        break;
      case 'yearly':
        hit = s.getDate() === start.getDate() && s.getMonth() === start.getMonth();
        break;
      case 'lunar-yearly': {
        const a = lunarOf(s);
        const b = lunarOf(start);
        hit = !a.leap && a.day === b.day && a.month === b.month;
        break;
      }
      default:
        hit = sameDay(s, start);
    }
    if (hit) return true;
  }
  return false;
}

// Events on one day, all-day first, then by start time.
export function eventsOn(events, day) {
  return (events || [])
    .filter((e) => occursOn(e, day))
    .sort((a, b) => (a.allDay === b.allDay ? (a.start || '').localeCompare(b.start || '') : a.allDay ? -1 : 1));
}

// Upcoming occurrences from now on, for "Up next" lists.
export function upcoming(events, from, days = 30, max = 6) {
  const out = [];
  const now = new Date();
  const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  for (let i = 0; i < days && out.length < max; i++) {
    const day = addDays(from, i);
    for (const e of eventsOn(events, day)) {
      // Today's timed events that already ended are skipped.
      if (i === 0 && !e.allDay && (e.end || e.start) < nowHM) continue;
      out.push({ event: e, day });
      if (out.length >= max) break;
    }
  }
  return out;
}

export const EVENT_COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#af52de', '#ff2d55', '#8e8e93'];
export const eventColor = (e, accent) => e.color || accent || EVENT_COLORS[0];

export function timeLabel(e, t, use24h = true) {
  if (e.allDay) return t.allDay;
  const fmt = (hm) => {
    if (!hm || use24h) return hm;
    const [h, m] = hm.split(':').map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
  };
  return e.end ? `${fmt(e.start)} – ${fmt(e.end)}` : fmt(e.start);
}

// Note title = first non-empty line; preview = the rest.
// Formatting marks (# heading, - [ ] checklist, **bold**…) are left out.
export function noteParts(body) {
  const lines = (body || '').split('\n').map((l) => plainText(l).trim());
  const i = lines.findIndex(Boolean);
  if (i < 0) return { title: '', preview: '' };
  const preview = lines
    .slice(i + 1)
    .filter(Boolean)
    .join(' ');
  return { title: lines[i], preview };
}

export function relTime(ms, lang) {
  const d = new Date(ms);
  const now = new Date();
  const locale = localeOf(lang);
  if (sameDay(d, now)) return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(d);
  if (sameDay(d, addDays(now, -1))) return lang === 'en' ? 'Yesterday' : 'Hôm qua';
  if (now - d < 6 * 86400000) return cap(new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(d));
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: '2-digit' }).format(d);
}
