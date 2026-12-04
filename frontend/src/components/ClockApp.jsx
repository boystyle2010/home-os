// The built-in Clock app (iOS Clock style) over the Home OS wallpaper:
// World Clock, Countdowns (in place of Alarms — a web page can't ring an alarm
// while it's closed), Stopwatch and Timers. State lives on the server
// (/api/clock) so every device shows the same timers and stopwatch; times are
// Unix ms and the server time corrects the device clock.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, Globe, Hourglass, Loader2, Minus, Pause, Play, Plus, Search, Timer, Trash2, X } from 'lucide-react';
import { lunarOf } from '../lunar';
import { placeLabel, searchPlaces } from '../weather';
import { AppScreen, GlassButton, TopBar } from './BuiltinApps';
import { DragHandle, useDragSort } from './DragSort';

const T = {
  vi: {
    app: 'Đồng hồ', world: 'Giờ thế giới', countdown: 'Đếm ngày', stopwatch: 'Bấm giờ', timers: 'Hẹn giờ',
    edit: 'Sửa', done: 'Xong', cancel: 'Huỷ', add: 'Thêm', save: 'Lưu', del: 'Xoá', back: 'Trang chủ',
    today: 'Hôm nay', yesterday: 'Hôm qua', tomorrow: 'Ngày mai', hrs: (n) => `${n > 0 ? '+' : ''}${n} giờ`,
    worldEmpty: 'Chưa có thành phố nào. Bấm + để thêm.', searchCity: 'Tìm thành phố', chooseCity: 'Chọn thành phố',
    lap: 'Vòng', reset: 'Đặt lại', start: 'Bắt đầu', stop: 'Dừng', resume: 'Tiếp tục', pause: 'Tạm dừng',
    hours: 'giờ', min: 'phút', sec: 'giây', label: 'Nhãn', timerLabel: 'Hẹn giờ', running: 'Đang chạy', recent: 'Dùng nhanh',
    finished: 'Hết giờ!', dismiss: 'Tắt', timerNote: 'Chuông trong trang chỉ kêu khi Home OS đang mở. Để điện thoại kêu và rung cả khi đã đóng Home OS, bật Bark trong Cài đặt → Thông báo.',
    cdEmpty: 'Đếm ngược tới Tết, sinh nhật, chuyến đi… Bấm + để thêm.', cdNew: 'Đếm ngày mới', title: 'Tiêu đề', date: 'Ngày', time: 'Giờ (tuỳ chọn)',
    yearly: 'Lặp lại mỗi năm', days: (n) => `${n} ngày`, daysLeft: 'còn', daysAgo: 'đã qua', isToday: 'Hôm nay', tet: 'Tết Nguyên Đán', presets: 'Gợi ý',
    newYear: 'Năm mới', color: 'Màu', move: 'Kéo để sắp xếp',
  },
  en: {
    app: 'Clock', world: 'World Clock', countdown: 'Countdowns', stopwatch: 'Stopwatch', timers: 'Timers',
    edit: 'Edit', done: 'Done', cancel: 'Cancel', add: 'Add', save: 'Save', del: 'Delete', back: 'Home',
    today: 'Today', yesterday: 'Yesterday', tomorrow: 'Tomorrow', hrs: (n) => `${n > 0 ? '+' : ''}${n}HRS`,
    worldEmpty: 'No cities yet. Tap + to add one.', searchCity: 'Search for a city', chooseCity: 'Choose a City',
    lap: 'Lap', reset: 'Reset', start: 'Start', stop: 'Stop', resume: 'Resume', pause: 'Pause',
    hours: 'hours', min: 'min', sec: 'sec', label: 'Label', timerLabel: 'Timer', running: 'Running', recent: 'Quick start',
    finished: 'Time’s up!', dismiss: 'Stop', timerNote: 'The in-page sound only plays while Home OS is open. To ring and vibrate the phone even with Home OS closed, turn on Bark in Settings → Notifications.',
    cdEmpty: 'Count down to a holiday, a birthday, a trip… Tap + to add one.', cdNew: 'New Countdown', title: 'Title', date: 'Date', time: 'Time (optional)',
    yearly: 'Repeat every year', days: (n) => `${n} ${n === 1 ? 'day' : 'days'}`, daysLeft: 'left', daysAgo: 'ago', isToday: 'Today', tet: 'Lunar New Year', presets: 'Suggestions',
    newYear: 'New Year', color: 'Colour', move: 'Drag to reorder',
  },
};

const COLORS = ['#ff9f0a', '#ff453a', '#30d158', '#0a84ff', '#bf5af2', '#ff375f', '#64d2ff'];
const ORANGE = '#ff9f0a';

// ── Server state ─────────────────────────────────────────────────────────

const emptyState = { cities: [], timers: [], countdowns: [], stopwatch: { startedAt: 0, elapsedMs: 0, laps: [] } };

async function api(method, path, body) {
  const res = await fetch(`/api/clock${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || `HTTP ${res.status}`);
  return res.status === 204 ? null : res.json();
}

// Clock state from the server, refreshed every 15 s while visible; `skew` = server − device time.
export function useClockState() {
  const [state, setState] = useState(null);
  const [skew, setSkew] = useState(0);
  const pending = useRef(0); // writes in flight: don't let an older read overwrite them
  const load = useCallback(async () => {
    if (pending.current > 0) return;
    const t0 = Date.now();
    try {
      const d = await api('GET', '');
      if (pending.current > 0) return;
      setSkew(Math.round(d.now - (t0 + Date.now()) / 2));
      setState({ ...emptyState, ...d });
    } catch {
      setState((s) => s || emptyState);
    }
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => !document.hidden && load(), 15000);
    const wake = () => !document.hidden && load();
    const changed = () => setTimeout(load, 300);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('homeos:clock-changed', changed);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('homeos:clock-changed', changed);
    };
  }, [load]);
  return { state, setState, skew, reload: load, pending };
}

export function useNow(skew, fast) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    let raf = 0;
    let id = 0;
    if (fast) {
      const tick = () => {
        setNow(Date.now() + skew);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else {
      id = setInterval(() => setNow(Date.now() + skew), 250);
    }
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [skew, fast]);
  return now;
}

// ── Sound (Web Audio; iOS only allows it after a tap, so it is unlocked on the first touch) ──

let audioCtx = null;
// iOS rules: an AudioContext only starts inside a user gesture (touchend / click,
// not always pointerdown), it is "interrupted" again after the app was in the
// background, and the ring/silent switch mutes Web Audio unless the audio session
// is "playback". So: unlock on every gesture until it runs, play a silent buffer
// inside the gesture, and ask for the playback session (Safari 17+).
function unlockAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
  } catch {
    // older Safari
  }
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state !== 'running') audioCtx.resume?.();
    const src = audioCtx.createBufferSource();
    src.buffer = audioCtx.createBuffer(1, 1, 22050);
    src.connect(audioCtx.destination);
    src.start(0);
  } catch {
    // no audio
  }
}
if (typeof window !== 'undefined') {
  const onGesture = () => {
    if (!audioCtx || audioCtx.state !== 'running') unlockAudio();
  };
  ['touchend', 'click', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, onGesture, { capture: true, passive: true }));
}
function chimeOnce() {
  try {
    if (!audioCtx) unlockAudio();
    const ctx = audioCtx;
    if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume?.();
    const t = ctx.currentTime + 0.05;
    [0, 0.22, 0.44, 1.1, 1.32, 1.54].forEach((d, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = i % 3 === 2 ? 1318 : 988;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t + d);
      o.stop(t + d + 0.22);
    });
    navigator.vibrate?.([300, 150, 300]); // Android only: iOS Safari has no vibration API
  } catch {
    // no audio
  }
}
// Ring every 3 s (like the iOS timer) for up to a minute; returns a stop function.
function startRinging() {
  chimeOnce();
  let n = 0;
  const id = setInterval(() => {
    n += 1;
    if (n >= 20) clearInterval(id);
    else if (!document.hidden) chimeOnce();
  }, 3000);
  return () => clearInterval(id);
}

// Whole-app timer alerts: polls the clock state and rings when a running timer ends
// (while Home OS is open). Returns the finished timer (or null) and a dismiss function.
export function useTimerAlerts(enabled = true) {
  const [state, setState] = useState(null);
  const [skew, setSkew] = useState(0);
  const [done, setDone] = useState(null);
  const seen = useRef(new Set());
  const stopRing = useRef(null);
  const load = useCallback(async () => {
    try {
      const t0 = Date.now();
      const d = await api('GET', '');
      setSkew(Math.round(d.now - (t0 + Date.now()) / 2));
      setState(d);
    } catch {
      // offline
    }
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    load();
    const id = setInterval(() => !document.hidden && load(), 60000);
    const wake = () => !document.hidden && load();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('homeos:clock', load);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('homeos:clock', load);
    };
  }, [enabled, load]);
  useEffect(() => {
    const running = (state?.timers || []).filter((t) => t.endsAt > 0);
    if (!running.length) return undefined;
    const now = Date.now() + skew;
    const fire = (t) => {
      const key = `${t.id}:${t.endsAt}`;
      if (seen.current.has(key)) return;
      seen.current.add(key);
      // Only ring for timers that ended in the last 2 minutes (not old ones on reopen).
      if (Date.now() + skew - t.endsAt < 120000) {
        setDone(t);
        stopRing.current?.();
        stopRing.current = startRinging();
      }
    };
    running.filter((t) => t.endsAt <= now).forEach(fire);
    const later = running.filter((t) => t.endsAt > now);
    if (!later.length) return undefined;
    const soonest = later.reduce((a, b) => (a.endsAt < b.endsAt ? a : b));
    const id = setTimeout(() => fire(soonest), Math.max(0, soonest.endsAt - now));
    return () => clearTimeout(id);
  }, [state, skew]);
  useEffect(() => () => stopRing.current?.(), []);
  const dismiss = async () => {
    stopRing.current?.();
    stopRing.current = null;
    const t = done;
    setDone(null);
    if (!t) return;
    await api('PUT', `/timers/${t.id}`, { ...t, endsAt: 0, remainingMs: 0 }).catch(() => {});
    window.dispatchEvent(new Event('homeos:clock'));
  };
  return { done, dismiss };
}

// Space taken at the bottom of the screen by the visible bottom bars (home nav bar,
// the Clock / Weather / Calendar app bars): the alert sits just above the highest one.
function bottomBarSpace() {
  const vh = window.innerHeight;
  let top = vh;
  for (const bar of document.querySelectorAll('[data-bottom-bar]')) {
    for (const el of bar.children) {
      const r = el.getBoundingClientRect();
      if (!r.height || !r.width || r.bottom < vh - 220 || r.top > vh) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      // Skip a bar hidden behind an open app (the home nav bar under the Clock app).
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
      if (hit && !bar.contains(hit) && !hit.closest('[data-timer-alert]')) continue;
      top = Math.min(top, r.top);
    }
  }
  return vh - top;
}

export function TimerAlert({ timer, onDismiss, lang }) {
  const [space, setSpace] = useState(0);
  useEffect(() => {
    if (!timer) return undefined;
    const upd = () => setSpace(bottomBarSpace());
    upd();
    // Apps open / close and bars move while the alert is up: re-measure often (cheap).
    const iv = setInterval(upd, 400);
    window.addEventListener('resize', upd);
    return () => {
      clearInterval(iv);
      window.removeEventListener('resize', upd);
    };
  }, [timer]);
  if (!timer) return null;
  const L = T[lang === 'en' ? 'en' : 'vi'];
  return (
    <div className="fixed inset-x-0 z-[70] flex justify-center px-3 pointer-events-none" style={{ bottom: `max(calc(var(--safe-bottom) + 8px), ${space + 10}px)` }} role="alert" data-timer-alert>
      <div className="pointer-events-auto w-full max-w-md rounded-[26px] bg-[#1c1c1e]/95 backdrop-blur-xl text-white shadow-2xl px-4 py-3 flex items-center gap-3 animate-app-open">
        <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: ORANGE }}>
          <Hourglass size={20} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-semibold">{L.finished}</div>
          <div className="text-[13.5px] text-white/60 truncate">{timer.label || L.timerLabel}</div>
        </div>
        <button onClick={onDismiss} className="h-10 px-4 rounded-full font-semibold text-[15px]" style={{ background: ORANGE, color: '#000' }}>
          {L.dismiss}
        </button>
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');
export function fmtDur(ms, centis = false) {
  const total = Math.max(0, ms);
  const h = Math.floor(total / 3600000);
  const m = Math.floor((total % 3600000) / 60000);
  const s = Math.floor((total % 60000) / 1000);
  if (centis) return `${pad(h * 60 + m)}:${pad(s)}.${pad(Math.floor((total % 1000) / 10))}`;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// Wall-clock parts of `ms` in a time zone.
function zoned(ms, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  return { y: +parts.year, mo: +parts.month, d: +parts.day, h: +parts.hour % 24, mi: +parts.minute };
}

export const dayIndex = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);

// Next date (yyyy-mm-dd) of a yearly countdown, from `today` (a local Date).
export function nextDate(cd, today) {
  if (!cd.yearly) return cd.date;
  const [, m, d] = cd.date.split('-').map(Number);
  const y = today.getFullYear();
  const thisYear = `${y}-${pad(m)}-${pad(d)}`;
  const todayKey = `${y}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  return thisYear >= todayKey ? thisYear : `${y + 1}-${pad(m)}-${pad(d)}`;
}

// Date of the next Lunar New Year (first day of the first lunar month).
function nextTet(from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 0; i < 400; i++) {
    const l = lunarOf(d);
    if (l.day === 1 && l.month === 1 && !l.leap) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    d.setDate(d.getDate() + 1);
  }
  return null;
}

// ── Shared pieces ────────────────────────────────────────────────────────

function LargeTitle({ children, isLight }) {
  return <h1 className={`text-[34px] font-bold leading-tight mb-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>{children}</h1>;
}

function RoundButton({ onClick, label, tone, disabled, children, testid }) {
  const tones = {
    green: { bg: 'rgba(48,209,88,0.22)', fg: '#30d158' },
    red: { bg: 'rgba(255,69,58,0.22)', fg: '#ff453a' },
    orange: { bg: 'rgba(255,159,10,0.22)', fg: ORANGE },
    grey: { bg: 'rgba(120,120,128,0.32)', fg: '#fff' },
  };
  const c = tones[tone] || tones.grey;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testid}
      className="w-[84px] h-[84px] rounded-full flex items-center justify-center text-[17px] font-medium backdrop-blur-md transition-transform active:scale-95 disabled:opacity-40 relative"
      style={{ background: c.bg, color: c.fg }}
    >
      <span className="absolute inset-[3px] rounded-full border-2" style={{ borderColor: 'rgba(0,0,0,0.35)' }} aria-hidden />
      {children || label}
    </button>
  );
}

function Sheet({ title, onClose, onDone, doneLabel, cancelLabel, children, disabled }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="w-full sm:max-w-md max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#1c1c1e] text-white animate-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-center justify-between px-4 h-14 shrink-0">
          <button onClick={onClose} className="h-9 px-3 rounded-full bg-white/10 text-[15px]">
            {cancelLabel}
          </button>
          <div className="font-semibold text-[16px] truncate px-2">{title}</div>
          {onDone ? (
            <button onClick={onDone} disabled={disabled} className="h-9 px-3 rounded-full text-[15px] font-semibold disabled:opacity-40" style={{ background: ORANGE, color: '#000' }}>
              {doneLabel}
            </button>
          ) : (
            <span className="w-16" />
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-5">{children}</div>
      </div>
    </div>
  );
}

// ── World Clock ──────────────────────────────────────────────────────────

function WorldClock({ state, mutate, now, L, lang, use24h, isLight, editing }) {
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const here = zoned(now, localTz);
  const muted = isLight ? 'text-slate-500' : 'text-white/55';
  const line = isLight ? 'border-slate-900/10' : 'border-white/12';
  const sort = useDragSort(
    state.cities.map((c) => c.id),
    (ids) => mutate.reorderCities(ids)
  );
  if (!state.cities.length) return <p className={`pt-10 text-center text-[15px] ${muted}`}>{L.worldEmpty}</p>;
  return (
    <ul className={`border-t ${line}`}>
      {state.cities.map((c) => {
        let z;
        try {
          z = zoned(now, c.tz);
        } catch {
          z = here;
        }
        const dayDiff = dayIndex(z.y, z.mo, z.d) - dayIndex(here.y, here.mo, here.d);
        const minDiff = dayDiff * 1440 + (z.h * 60 + z.mi) - (here.h * 60 + here.mi);
        const hrs = Math.round((minDiff / 60) * 2) / 2;
        const day = dayDiff < 0 ? L.yesterday : dayDiff > 0 ? L.tomorrow : L.today;
        const h12 = z.h % 12 || 12;
        return (
          <li key={c.id} ref={sort.ref(c.id)} style={sort.rowStyle(c.id)} className={`flex items-center gap-3 py-3.5 border-b ${line} ${sort.dragging === c.id ? 'bg-white/10 rounded-xl' : ''}`} data-world-city={c.name}>
            {editing && (
              <button onClick={() => mutate.removeCity(c)} aria-label={L.del} className="w-6 h-6 rounded-full bg-[#ff453a] text-white flex items-center justify-center shrink-0">
                <Minus size={16} strokeWidth={3} />
              </button>
            )}
            <div className="flex-1 min-w-0">
              <div className={`text-[14px] ${muted}`}>
                {day}, {L.hrs(hrs)}
              </div>
              <div className="text-[26px] leading-tight truncate">{c.name}</div>
            </div>
            {editing ? (
              <DragHandle onPointerDown={sort.start(c.id)} label={L.move} />
            ) : (
              <div className="text-[52px] font-extralight tabular-nums leading-none tracking-tight whitespace-nowrap">
                {use24h ? `${pad(z.h)}:${pad(z.mi)}` : `${h12}:${pad(z.mi)}`}
                {!use24h && <span className="text-[20px] font-light ml-1">{z.h >= 12 ? 'PM' : 'AM'}</span>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CityPicker({ onClose, onPick, L, lang }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setList(null);
      return undefined;
    }
    setBusy(true);
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      searchPlaces(s, lang, ctrl.signal)
        .then((r) => setList(r.filter((x) => x.timezone)))
        .catch((e) => e?.name !== 'AbortError' && setList([]))
        .finally(() => setBusy(false));
    }, 300);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q, lang]);
  return (
    <Sheet title={L.chooseCity} onClose={onClose} cancelLabel={L.cancel}>
      <label className="h-10 px-3 rounded-xl bg-white/10 flex items-center gap-2">
        {busy ? <Loader2 size={16} className="animate-spin text-white/60" /> : <Search size={16} className="text-white/60" />}
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={L.searchCity} className="flex-1 bg-transparent outline-none text-[16px]" aria-label={L.searchCity} />
      </label>
      <ul className="mt-2 divide-y divide-white/8">
        {(list || []).map((r) => (
          <li key={r.id || `${r.latitude},${r.longitude}`}>
            <button onClick={() => onPick({ name: r.name, tz: r.timezone })} className="w-full text-left py-3 text-[16px] active:bg-white/5">
              {placeLabel(r)}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ── Countdowns ───────────────────────────────────────────────────────────

function Countdowns({ state, mutate, now, L, lang, isLight, editing, onEdit }) {
  const muted = isLight ? 'text-slate-500' : 'text-white/55';
  const today = new Date(now);
  const fmt = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  const items = state.countdowns
    .map((c) => {
      const date = nextDate(c, today);
      const [y, m, d] = date.split('-').map(Number);
      const [hh, mm] = (c.time || '00:00').split(':').map(Number);
      const target = new Date(y, m - 1, d, hh, mm).getTime();
      const days = dayIndex(y, m, d) - dayIndex(today.getFullYear(), today.getMonth() + 1, today.getDate());
      return { c, date: new Date(y, m - 1, d), target, days };
    })
    .sort((a, b) => (a.days < 0) - (b.days < 0) || Math.abs(a.days) - Math.abs(b.days));
  if (!items.length) return <p className={`pt-10 text-center text-[15px] ${muted}`}>{L.cdEmpty}</p>;
  const card = `rounded-[22px] backdrop-blur-xl ${isLight ? 'bg-white/70' : 'bg-white/[0.09]'}`;
  return (
    <ul className="space-y-2.5">
      {items.map(({ c, date, target, days }) => {
        const left = target - now;
        const soon = c.time && left > 0 && left < 86400000;
        return (
          <li key={c.id} className={`${card} flex items-center gap-3 pl-4 pr-3 py-3.5`} data-countdown={c.title}>
            {editing && (
              <button onClick={() => mutate.removeCountdown(c)} aria-label={L.del} className="w-6 h-6 rounded-full bg-[#ff453a] text-white flex items-center justify-center shrink-0">
                <Minus size={16} strokeWidth={3} />
              </button>
            )}
            <span className="w-1.5 self-stretch rounded-full shrink-0" style={{ background: c.color || ORANGE }} aria-hidden />
            <button className="flex-1 min-w-0 text-left" onClick={() => onEdit(c)}>
              <div className="text-[18px] font-semibold truncate">{c.title}</div>
              <div className={`text-[13.5px] ${muted} truncate`}>
                {fmt.format(date)}
                {c.time ? ` · ${c.time}` : ''}
              </div>
            </button>
            <div className="text-right shrink-0 leading-tight">
              {days === 0 && !soon ? (
                <div className="text-[22px] font-semibold" style={{ color: c.color || ORANGE }}>
                  {L.isToday}
                </div>
              ) : soon ? (
                <div className="text-[26px] font-light tabular-nums" style={{ color: c.color || ORANGE }}>
                  {fmtDur(left)}
                </div>
              ) : (
                <>
                  <div className="text-[34px] font-light tabular-nums leading-none" style={{ color: c.color || ORANGE }}>
                    {Math.abs(days)}
                  </div>
                  <div className={`text-[12.5px] ${muted}`}>
                    {lang === 'en' ? `${Math.abs(days) === 1 ? 'day' : 'days'} ${days < 0 ? L.daysAgo : L.daysLeft}` : days < 0 ? 'ngày trước' : 'ngày nữa'}
                  </div>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CountdownSheet({ initial, onClose, onSave, onDelete, L, lang }) {
  const [c, setC] = useState(() => initial || { title: '', date: '', time: '', yearly: false, color: COLORS[0] });
  const tet = useMemo(() => nextTet(), []);
  const y = new Date().getFullYear();
  const newYear = `${new Date() >= new Date(y, 0, 1) ? y + 1 : y}-01-01`;
  const field = 'w-full h-11 px-3 rounded-xl bg-white/10 outline-none text-[16px] [color-scheme:dark]';
  const valid = c.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(c.date);
  return (
    <Sheet title={initial ? c.title || L.countdown : L.cdNew} onClose={onClose} onDone={() => valid && onSave(c)} disabled={!valid} doneLabel={L.save} cancelLabel={L.cancel}>
      {!initial && (
        <div className="mb-3">
          <div className="text-[13px] text-white/55 mb-1.5">{L.presets}</div>
          <div className="flex flex-wrap gap-2">
            {[
              tet && { title: L.tet, date: tet, color: '#ff453a' },
              { title: L.newYear, date: newYear, color: '#0a84ff', yearly: true },
            ]
              .filter(Boolean)
              .map((p) => (
                <button key={p.title} onClick={() => setC({ ...c, ...p })} className="h-9 px-3 rounded-full bg-white/10 text-[14px]">
                  {p.title}
                </button>
              ))}
          </div>
        </div>
      )}
      <div className="space-y-3">
        <label className="block">
          <span className="block text-[13px] text-white/55 mb-1">{L.title}</span>
          <input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} className={field} maxLength={80} />
        </label>
        <div className="flex gap-3">
          <label className="block flex-1 min-w-0">
            <span className="block text-[13px] text-white/55 mb-1">{L.date}</span>
            <input type="date" value={c.date} onChange={(e) => setC({ ...c, date: e.target.value })} className={field} />
          </label>
          <label className="block w-[38%]">
            <span className="block text-[13px] text-white/55 mb-1">{L.time}</span>
            <input type="time" value={c.time} onChange={(e) => setC({ ...c, time: e.target.value })} className={field} />
          </label>
        </div>
        <button onClick={() => setC({ ...c, yearly: !c.yearly })} className="w-full h-11 px-3 rounded-xl bg-white/10 flex items-center justify-between text-[16px]" role="switch" aria-checked={c.yearly}>
          {L.yearly}
          <span className={`w-12 h-7 rounded-full p-0.5 transition-colors ${c.yearly ? 'bg-[#30d158]' : 'bg-white/20'}`}>
            <span className={`block w-6 h-6 rounded-full bg-white transition-transform ${c.yearly ? 'translate-x-5' : ''}`} />
          </span>
        </button>
        <div>
          <span className="block text-[13px] text-white/55 mb-1.5">{L.color}</span>
          <div className="flex gap-2.5">
            {COLORS.map((col) => (
              <button
                key={col}
                onClick={() => setC({ ...c, color: col })}
                aria-label={col}
                className={`w-8 h-8 rounded-full ${c.color === col ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1c1c1e]' : ''}`}
                style={{ background: col }}
              />
            ))}
          </div>
        </div>
        {initial && (
          <button onClick={onDelete} className="w-full h-11 rounded-xl bg-white/10 text-[#ff453a] text-[16px] flex items-center justify-center gap-2">
            <Trash2 size={16} /> {L.del}
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ── Stopwatch ────────────────────────────────────────────────────────────

function StopwatchView({ state, mutate, now, L }) {
  const sw = state.stopwatch;
  const running = sw.startedAt > 0;
  const total = sw.elapsedMs + (running ? now - sw.startedAt : 0);
  const laps = sw.laps || [];
  const splits = laps.map((t, i) => t - (laps[i - 1] || 0));
  const current = total - (laps[laps.length - 1] || 0);
  const best = splits.length > 1 ? Math.min(...splits) : null;
  const worst = splits.length > 1 ? Math.max(...splits) : null;
  return (
    <div className="flex flex-col items-center">
      <div className="w-full text-center font-extralight tabular-nums tracking-tight leading-none py-14" style={{ fontSize: 'min(21vw, 92px)' }} data-stopwatch>
        {fmtDur(total, true)}
      </div>
      <div className="w-full flex items-center justify-between">
        <RoundButton tone="grey" onClick={() => (running ? mutate.stopwatch({ ...sw, laps: [...laps, total] }) : mutate.stopwatch({ startedAt: 0, elapsedMs: 0, laps: [] }))} disabled={!running && total === 0} testid="sw-left">
          {running || total === 0 ? L.lap : L.reset}
        </RoundButton>
        <RoundButton
          tone={running ? 'red' : 'green'}
          testid="sw-right"
          onClick={() => mutate.stopwatch(running ? { ...sw, startedAt: 0, elapsedMs: total } : { ...sw, startedAt: now })}
        >
          {running ? L.stop : total ? L.resume : L.start}
        </RoundButton>
      </div>
      <ul className="w-full mt-6 border-t border-white/12">
        {(running || total > 0) && (
          <li className="flex justify-between py-3 border-b border-white/12 text-[17px] tabular-nums">
            <span>
              {L.lap} {laps.length + 1}
            </span>
            <span>{fmtDur(current, true)}</span>
          </li>
        )}
        {splits
          .map((s, i) => ({ s, i }))
          .reverse()
          .map(({ s, i }) => (
            <li key={i} className="flex justify-between py-3 border-b border-white/12 text-[17px] tabular-nums" style={{ color: s === best ? '#30d158' : s === worst ? '#ff453a' : undefined }}>
              <span>
                {L.lap} {i + 1}
              </span>
              <span>{fmtDur(s, true)}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

// ── Timers ───────────────────────────────────────────────────────────────

function Wheel({ value, max, onChange, unit }) {
  const ref = useRef(null);
  const ROW = 36;
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = value * ROW;
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const settle = useRef(0);
  return (
    <div className="relative flex-1 min-w-0">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          clearTimeout(settle.current);
          settle.current = setTimeout(() => {
            const v = Math.max(0, Math.min(max, Math.round(el.scrollTop / ROW)));
            if (v !== value) onChange(v);
          }, 80);
        }}
        className="h-[180px] overflow-y-scroll snap-y snap-mandatory no-scrollbar text-center"
        style={{ maskImage: 'linear-gradient(transparent, #000 35%, #000 65%, transparent)', WebkitMaskImage: 'linear-gradient(transparent, #000 35%, #000 65%, transparent)' }}
      >
        <div style={{ height: 72 }} />
        {Array.from({ length: max + 1 }, (_, i) => (
          <div key={i} className={`h-9 snap-center flex items-center justify-center text-[22px] tabular-nums ${i === value ? 'text-white' : 'text-white/40'}`}>
            {i}
          </div>
        ))}
        <div style={{ height: 72 }} />
      </div>
      <span className="absolute top-1/2 -translate-y-1/2 left-[62%] text-[16px] font-medium pointer-events-none">{unit}</span>
    </div>
  );
}

function TimerRing({ pct, children }) {
  const R = 26;
  const C = 2 * Math.PI * R;
  return (
    <div className="relative w-14 h-14 shrink-0">
      <svg viewBox="0 0 60 60" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="30" cy="30" r={R} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="4" />
        <circle cx="30" cy="30" r={R} fill="none" stroke={ORANGE} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

function Timers({ state, mutate, now, L, isLight }) {
  const [h, setH] = useState(0);
  const [m, setM] = useState(15);
  const [s, setS] = useState(0);
  const [label, setLabel] = useState('');
  const dur = (h * 3600 + m * 60 + s) * 1000;
  const muted = isLight ? 'text-slate-500' : 'text-white/55';
  const card = `rounded-[22px] backdrop-blur-xl ${isLight ? 'bg-white/70' : 'bg-white/[0.09]'}`;
  const start = (ms, lab) => mutate.addTimer({ label: lab || '', durationMs: ms, endsAt: now + ms, remainingMs: 0 });
  const left = (t) => (t.endsAt > 0 ? t.endsAt - now : t.remainingMs || t.durationMs);
  const presets = [1, 3, 5, 10, 15, 30].map((x) => x * 60000);
  return (
    <div>
      <div className="relative rounded-[22px] bg-black/35 backdrop-blur-xl px-2">
        <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-9 rounded-xl bg-white/12 pointer-events-none" aria-hidden />
        <div className="relative flex">
          <Wheel value={h} max={23} onChange={setH} unit={L.hours} />
          <Wheel value={m} max={59} onChange={setM} unit={L.min} />
          <Wheel value={s} max={59} onChange={setS} unit={L.sec} />
        </div>
      </div>
      <div className="flex items-center justify-between mt-5">
        <RoundButton tone="grey" onClick={() => (setH(0), setM(0), setS(0))} label={L.cancel} />
        <RoundButton tone="green" disabled={dur < 1000} onClick={() => start(dur, label)} testid="timer-start">
          <Play size={30} className="fill-current" />
        </RoundButton>
      </div>
      <label className={`${card} mt-5 h-12 px-4 flex items-center justify-between gap-3`}>
        <span className="text-[16px]">{L.label}</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={L.timerLabel} maxLength={60} className="flex-1 min-w-0 bg-transparent outline-none text-right text-[16px] placeholder:text-white/40" />
      </label>

      {state.timers.length > 0 && (
        <>
          <h2 className="mt-6 mb-2 text-[20px] font-bold">{L.running}</h2>
          <ul className="space-y-2.5">
            {state.timers.map((t) => {
              const ms = left(t);
              const runningT = t.endsAt > 0;
              const doneT = runningT && ms <= 0;
              return (
                <li key={t.id} className={`${card} flex items-center gap-3 pl-4 pr-3 py-3`} data-timer={t.label || 'timer'}>
                  <div className="flex-1 min-w-0">
                    <div className="text-[40px] font-light tabular-nums leading-none" style={{ color: doneT ? ORANGE : undefined }}>
                      {doneT ? L.finished : fmtDur(ms + (runningT ? 999 : 0))}
                    </div>
                    <div className={`text-[14px] ${muted} truncate mt-1`}>{t.label || fmtDur(t.durationMs)}</div>
                  </div>
                  <TimerRing pct={Math.max(0, Math.min(1, ms / t.durationMs))}>
                    <button
                      aria-label={runningT && !doneT ? L.pause : L.resume}
                      onClick={() => {
                        if (doneT) mutate.saveTimer({ ...t, endsAt: 0, remainingMs: 0 });
                        else if (runningT) mutate.saveTimer({ ...t, endsAt: 0, remainingMs: Math.max(1000, ms) });
                        else mutate.saveTimer({ ...t, endsAt: now + (t.remainingMs || t.durationMs), remainingMs: 0 });
                      }}
                      className="w-10 h-10 rounded-full flex items-center justify-center"
                      style={{ background: 'rgba(255,159,10,0.22)', color: ORANGE }}
                    >
                      {runningT && !doneT ? <Pause size={18} className="fill-current" /> : <Play size={18} className="fill-current" />}
                    </button>
                  </TimerRing>
                  <button onClick={() => mutate.removeTimer(t)} aria-label={L.del} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <X size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h2 className="mt-6 mb-2 text-[20px] font-bold">{L.recent}</h2>
      <div className="grid grid-cols-3 gap-2.5">
        {presets.map((ms) => (
          <button key={ms} onClick={() => start(ms, '')} className={`${card} h-14 flex items-center justify-center gap-2 text-[18px] font-light tabular-nums active:scale-[0.97] transition-transform`}>
            <Play size={14} style={{ color: '#30d158' }} className="fill-current" />
            {fmtDur(ms)}
          </button>
        ))}
      </div>
      <p className={`mt-4 text-[12.5px] ${muted}`}>{L.timerNote}</p>
    </div>
  );
}

// ── App ──────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'world', Icon: Globe },
  { id: 'countdown', Icon: CalendarClock },
  { id: 'stopwatch', Icon: Timer },
  { id: 'timers', Icon: Hourglass },
];

export default function ClockApp({ onClose, lang, isLight, use24h, wallpaper, initialTab }) {
  const L = T[lang === 'en' ? 'en' : 'vi'];
  const [tab, setTab] = useState(() => {
    if (initialTab) return initialTab;
    try {
      return localStorage.getItem('homeos_clock_tab') || 'world';
    } catch {
      return 'world';
    }
  });
  const { state, setState, skew, reload, pending } = useClockState();
  const queue = useRef(Promise.resolve());
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [cdSheet, setCdSheet] = useState(null); // null | 'new' | countdown
  const fast = tab === 'stopwatch' && state?.stopwatch?.startedAt > 0;
  const now = useNow(skew, fast);
  useEffect(() => {
    try {
      localStorage.setItem('homeos_clock_tab', tab);
    } catch {
      // storage unavailable
    }
    setEditing(false);
  }, [tab]);

  // Optimistic updates, then the server answer (or a reload on error).
  // Writes run one after another; the state is re-read when the last one is done.
  const run = (fn) => {
    pending.current += 1;
    queue.current = queue.current
      .then(fn)
      .catch(() => {})
      .finally(() => {
        pending.current -= 1;
        if (pending.current === 0) {
          reload();
          window.dispatchEvent(new Event('homeos:clock'));
          window.dispatchEvent(new Event('homeos:clock-changed'));
        }
      });
  };
  const mutate = {
    addCity: (c) => run(() => api('POST', '/cities', c)),
    removeCity: (c) => {
      setState((s) => ({ ...s, cities: s.cities.filter((x) => x.id !== c.id) }));
      run(() => api('DELETE', `/cities/${c.id}`));
    },
    reorderCities: (ids) => {
      setState((s) => ({ ...s, cities: ids.map((id) => s.cities.find((c) => c.id === id)).filter(Boolean) }));
      run(() => api('PUT', '/cities/order', ids));
    },
    addTimer: (t) => {
      setState((s) => ({ ...s, timers: [...s.timers, { ...t, id: `tmp${Date.now()}` }] }));
      run(() => api('POST', '/timers', t));
    },
    saveTimer: (t) => {
      setState((s) => ({ ...s, timers: s.timers.map((x) => (x.id === t.id ? t : x)) }));
      run(() => api('PUT', `/timers/${t.id}`, t));
    },
    removeTimer: (t) => {
      setState((s) => ({ ...s, timers: s.timers.filter((x) => x.id !== t.id) }));
      run(() => api('DELETE', `/timers/${t.id}`));
    },
    stopwatch: (sw) => {
      setState((s) => ({ ...s, stopwatch: sw }));
      run(() => api('PUT', '/stopwatch', sw));
    },
    saveCountdown: (c) => {
      const body = { title: c.title, date: c.date, time: c.time || '', yearly: !!c.yearly, color: c.color || '' };
      run(() => (c.id ? api('PUT', `/countdowns/${c.id}`, body) : api('POST', '/countdowns', body)));
    },
    removeCountdown: (c) => {
      setState((s) => ({ ...s, countdowns: s.countdowns.filter((x) => x.id !== c.id) }));
      run(() => api('DELETE', `/countdowns/${c.id}`));
    },
  };

  const titles = { world: L.world, countdown: L.countdown, stopwatch: L.stopwatch, timers: L.timers };
  const canEdit = (tab === 'world' && state?.cities.length) || (tab === 'countdown' && state?.countdowns.length);
  const canAdd = tab === 'world' || tab === 'countdown';

  return (
    <AppScreen isLight={false} label={L.app} wallpaper={wallpaper}>
      <div className="contents text-white" data-clock-app>
        <TopBar
          left={
            <GlassButton onClick={onClose} label={L.back} isLight={false}>
              <ChevronLeft size={24} />
            </GlassButton>
          }
          right={
            <>
              {canEdit ? (
                <GlassButton onClick={() => setEditing((v) => !v)} label={editing ? L.done : L.edit} isLight={false} className="px-4 text-[15px]">
                  {editing ? L.done : L.edit}
                </GlassButton>
              ) : null}
              {canAdd && (
                <GlassButton onClick={() => (tab === 'world' ? setPicking(true) : setCdSheet('new'))} label={L.add} isLight={false}>
                  <Plus size={22} />
                </GlassButton>
              )}
            </>
          }
        />
        <div className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain text-white">
          <div className="max-w-xl mx-auto px-safe [--gutter:18px]" style={{ paddingTop: 'calc(var(--bar-top) + 62px)', paddingBottom: 'calc(var(--safe-bottom) + 110px)' }}>
            {tab !== 'stopwatch' && <LargeTitle>{titles[tab]}</LargeTitle>}
            {!state ? (
              <div className="pt-16 flex justify-center">
                <Loader2 className="animate-spin text-white/60" />
              </div>
            ) : tab === 'world' ? (
              <WorldClock state={state} mutate={mutate} now={now} L={L} lang={lang} use24h={use24h} isLight={false} editing={editing} />
            ) : tab === 'countdown' ? (
              <Countdowns state={state} mutate={mutate} now={now} L={L} lang={lang} isLight={false} editing={editing} onEdit={(c) => !editing && setCdSheet(c)} />
            ) : tab === 'stopwatch' ? (
              <StopwatchView state={state} mutate={mutate} now={now} L={L} />
            ) : (
              <Timers state={state} mutate={mutate} now={now} L={L} isLight={false} />
            )}
          </div>
        </div>

        {/* Floating tab bar (iOS 26) */}
        <nav data-bottom-bar className="absolute bottom-0 inset-x-0 z-20 flex justify-center px-safe [--gutter:16px] pointer-events-none" style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}>
          <div className="ios-glass-btn pointer-events-auto w-full max-w-md h-[64px] rounded-full flex items-center p-1" role="tablist">
            {TABS.map(({ id, Icon }) => {
              const on = tab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(id)}
                  data-clock-tab={id}
                  className={`flex-1 h-full rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${on ? 'bg-white/14' : ''}`}
                  style={{ color: on ? ORANGE : 'rgba(255,255,255,0.85)' }}
                >
                  <Icon size={22} />
                  <span className="truncate max-w-full px-1">{titles[id]}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {picking && (
        <CityPicker
          L={L}
          lang={lang}
          onClose={() => setPicking(false)}
          onPick={(c) => {
            setPicking(false);
            mutate.addCity(c);
          }}
        />
      )}
      {cdSheet && (
        <CountdownSheet
          L={L}
          lang={lang}
          initial={cdSheet === 'new' ? null : cdSheet}
          onClose={() => setCdSheet(null)}
          onSave={(c) => {
            setCdSheet(null);
            mutate.saveCountdown(c);
          }}
          onDelete={() => {
            mutate.removeCountdown(cdSheet);
            setCdSheet(null);
          }}
        />
      )}
    </AppScreen>
  );
}
