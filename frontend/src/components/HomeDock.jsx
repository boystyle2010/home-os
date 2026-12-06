// iOS-style home-screen chrome: the "Search" pill above the dock that turns
// into page dots while swiping, the Spotlight-style search screen, and the dock
// variant that shows app icons instead of the Home / Recent / Discover / Settings tabs.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Compass, Globe, Layers, LayoutGrid, Minus, Search, Settings, X } from 'lucide-react';
import { noteParts, usePim } from '../pim';
import { SEARCH_ENGINES, searchUrlFor } from '../constants';
import { NotesGlyph } from './PimWidgets';

// "Search" pill ⇄ page dots, in its own space between the last row and the
// dock (like iOS). It steps aside while an icon or widget is underneath it.
export function SearchPill({ pageCount, page, showDots, onSearch, onPage, isLight, t, hidden }) {
  const ref = useRef(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (hidden || showDots) {
      setAway(false);
      return undefined;
    }
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pad = 10; // keep some air around it
      const xs = [r.left + 6, r.left + r.width / 2, r.right - 6];
      const ys = [r.top - pad, r.top + r.height / 2, r.bottom + 2];
      el.style.visibility = 'hidden';
      const covered = ys.some((y) => xs.some((x) => document.elementFromPoint(x, y)?.closest?.('[data-app-id], [data-widget]')));
      el.style.visibility = '';
      setAway(covered);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    schedule();
    const timer = setInterval(schedule, 1200);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, { capture: true });
    };
  }, [hidden, pageCount, showDots]);
  if (hidden) return null;
  const dots = showDots && pageCount > 1;
  return (
    <div className="fixed inset-x-0 z-20 flex justify-center pointer-events-none" style={{ bottom: 'calc(var(--dock-space) + 16px)' }}>
      <div
        ref={ref}
        data-search-pill={dots ? 'dots' : 'search'}
        data-away={away && !dots ? 'true' : 'false'}
        className={`page-pill ${isLight ? 'page-pill-light' : ''} pointer-events-auto h-9 min-w-[100px] px-4 rounded-full flex items-center justify-center gap-2`}
      >
        {dots ? (
          <div className="flex items-center gap-2" role="tablist" aria-label={t.pages}>
            {Array.from({ length: pageCount }).map((_, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === page}
                aria-label={t.pageN.replace('{n}', i + 1)}
                onClick={() => onPage(i)}
                className="w-2 h-2 rounded-full transition-[opacity,transform] duration-200"
                style={{ background: 'currentColor', opacity: i === page ? 1 : 0.4, transform: i === page ? 'scale(1.15)' : 'none' }}
              />
            ))}
          </div>
        ) : (
          <button onClick={onSearch} className="flex items-center gap-1.5 text-[14px] font-medium" aria-label={t.spotlight}>
            <Search size={14} strokeWidth={2.4} />
            {t.searchShort}
          </button>
        )}
      </div>
    </div>
  );
}

// Spotlight: apps, notes and events in one search, recent apps when empty, then the web (Google search, or
// open the typed address). Keyboard: arrows pick a result (the app grid moves by row / column), Enter opens it.
// Web results. On the iPhone Home Screen app a link opens in an in-app browser sheet; when
// iOS hands google.com over to the Google / Safari app, that sheet stays behind as a blank
// white page and is what you find when you come back. So keep a handle on the window and
// close it as soon as Home OS is shown again after you left for the other app.
function isStandalone() {
  return window.navigator.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
}
export function openWeb(url) {
  if (!isStandalone()) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const w = window.open(url, '_blank');
  if (!w) return;
  try {
    w.opener = null;
  } catch {
    // ignore
  }
  const opened = Date.now();
  let left = false;
  const stop = () => {
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pageshow', onVis);
    clearTimeout(timer);
  };
  function onVis() {
    if (document.hidden) {
      left = true;
      return;
    }
    if (!left || Date.now() - opened < 800) return;
    stop();
    try {
      if (!w.closed) w.close();
    } catch {
      // ignore
    }
  }
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pageshow', onVis);
  const timer = setTimeout(stop, 10 * 60 * 1000);
}

export function Spotlight({ apps, recentIds, renderIcon, appLabel, onLaunch, onOpenNote, onOpenCalendar, onClose, isLight, t, lang, engine = SEARCH_ENGINES[0] }) {
  const [q, setQ] = useState('');
  const input = useRef(null);
  const notes = usePim('notes');
  const events = usePim('events');
  // Keep the search field just above the iOS keyboard (the keyboard shrinks the
  // visual viewport, not the layout viewport fixed elements are placed in).
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const fit = () => setKb(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  useEffect(() => {
    input.current?.focus();
    const id = setTimeout(() => input.current?.focus(), 60);
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('sheet-open');
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('sheet-open');
    };
  }, [onClose]);
  const s = q.trim().toLowerCase();
  const fold = (x) => (x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const sf = fold(s);
  const appHits = useMemo(() => {
    if (!sf) {
      const recent = recentIds.map((id) => apps.find((a) => a.id === id)).filter(Boolean);
      return [...recent, ...apps.filter((a) => !recent.includes(a))].slice(0, 8);
    }
    return apps.filter((a) => fold(appLabel(a)).includes(sf) || fold(a.groupName).includes(sf)).slice(0, 12);
  }, [sf, apps, recentIds]);
  const noteHits = sf ? (notes || []).filter((n) => fold(n.body).includes(sf)).slice(0, 4) : [];
  const eventHits = sf ? (events || []).filter((e) => fold(`${e.title} ${e.location}`).includes(sf)).slice(0, 4) : [];
  const qt = q.trim();
  // A typed address (example.com, http://192.168.1.5:8080/x) can be opened as it is.
  const urlLike = !!qt && !/\s/.test(qt) && /^(https?:\/\/)?(localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9-]+\.)+[a-z]{2,})(:\d{1,5})?([/?#]\S*)?$/i.test(qt);
  const webHits = qt
    ? [
        ...(urlLike ? [{ id: 'url', url: /^https?:\/\//i.test(qt) ? qt : `https://${qt}`, label: qt.replace(/^https?:\/\//i, '') }] : []),
        { id: 'web', url: searchUrlFor(engine, qt), label: t.spotlightWebSearch.replace('{q}', qt).replace('{engine}', engine.name) },
      ]
    : [];
  // One list for the keyboard, in screen order: apps, notes, events, web.
  const items = [
    ...appHits.map((a) => ({ kind: 'app', a })),
    ...noteHits.map((n) => ({ kind: 'note', n })),
    ...eventHits.map((e) => ({ kind: 'event', e })),
    ...webHits.map((w) => ({ kind: 'web', w })),
  ];
  const [sel, setSel] = useState(-1);
  useEffect(() => setSel(qt ? 0 : -1), [qt]);
  useEffect(() => {
    if (sel >= 0) document.querySelector(`[data-sp-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  const openItem = (it) => {
    if (!it) return;
    if (it.kind === 'app') onLaunch(it.a);
    else if (it.kind === 'note') onOpenNote(it.n.id);
    else if (it.kind === 'event') onOpenCalendar();
    else openWeb(it.w.url);
  };
  const nApps = appHits.length;
  const onKey = (e) => {
    const k = e.key;
    if (k === 'Enter') {
      e.preventDefault();
      openItem(items[sel >= 0 ? sel : 0]);
      return;
    }
    if (!items.length) return;
    const inApps = sel >= 0 && sel < nApps;
    let next = sel;
    if (k === 'ArrowDown') next = sel < 0 ? 0 : inApps ? (sel + 4 < nApps ? sel + 4 : nApps < items.length ? nApps : sel) : Math.min(items.length - 1, sel + 1);
    else if (k === 'ArrowUp') next = inApps ? (sel - 4 >= 0 ? sel - 4 : sel) : sel - 1 >= 0 ? sel - 1 : 0;
    else if (inApps && k === 'ArrowRight') next = Math.min(nApps - 1, sel + 1);
    else if (inApps && k === 'ArrowLeft') next = Math.max(0, sel - 1);
    else return;
    e.preventDefault();
    setSel(next);
  };
  const ring = isLight ? 'ring-2 ring-slate-900/25 bg-slate-900/[0.05]' : 'ring-2 ring-white/45 bg-white/[0.08]';
  const selCls = (i) => (i === sel ? ring : '');
  const muted = isLight ? 'text-slate-500' : 'text-white/60';
  const card = `rounded-[22px] p-3 ${isLight ? 'bg-white/55' : 'bg-white/[0.08]'} backdrop-blur-xl border ${isLight ? 'border-white/70' : 'border-white/10'}`;
  const fmtDay = (d) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', { weekday: 'short', day: 'numeric', month: 'numeric' }).format(new Date(y, m - 1, dd));
  };

  return (
    // iOS-style: results stack up from the bottom, the search field sits at the
    // bottom (above the keyboard), the whole sheet slides up.
    <div className="fixed inset-0 z-50 flex flex-col" role="dialog" aria-label={t.spotlight} onClick={onClose}>
      <div className="absolute inset-0 backdrop-blur-2xl animate-fade" style={{ background: isLight ? 'rgba(240,244,250,0.55)' : 'rgba(8,10,18,0.55)' }} />
      <div
        className={`relative flex-1 min-h-0 overflow-y-auto overscroll-contain px-safe animate-spotlight-up ${isLight ? 'text-slate-900' : 'text-white'}`}
        style={{ paddingTop: 'calc(var(--bar-top) + 8px)' }}
        // Tapping empty space (outside the result cards) closes Search.
        onClick={(e) => {
          e.stopPropagation();
          if (!e.target.closest('section, button, a, input, label')) onClose();
        }}
        data-spotlight
      >
        <div className="max-w-xl mx-auto min-h-full flex flex-col justify-end space-y-4 pb-3">
          {appHits.length > 0 && (
            <section className={card}>
              <div className={`px-1 pb-2 text-[13px] font-semibold ${muted}`}>{sf ? t.spotlightApps : t.spotlightSuggested}</div>
              <div className="grid grid-cols-4 gap-y-4">
                {appHits.map((a, i) => (
                  <button key={a.id} data-sp-idx={i} onClick={() => onLaunch(a)} className={`flex flex-col items-center gap-1.5 min-w-0 rounded-[18px] py-1.5 ${selCls(i)}`}>
                    {renderIcon(a, 'xl')}
                    <span className="text-[12.5px] font-medium truncate max-w-full px-1">{appLabel(a)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {noteHits.length > 0 && (
            <section className={card}>
              <div className={`px-1 pb-1 text-[13px] font-semibold ${muted}`}>{t.notesApp}</div>
              {noteHits.map((n, j) => {
                const { title, preview } = noteParts(n.body);
                const i = nApps + j;
                return (
                  <button key={n.id} data-sp-idx={i} onClick={() => onOpenNote(n.id)} className={`w-full flex items-center gap-3 px-1.5 py-2 rounded-[14px] text-left min-w-0 ${selCls(i)}`}>
                    <span className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: '#ffd60a', color: '#5b4500' }}>
                      <NotesGlyph size={18} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold truncate">{title || t.notesUntitled}</span>
                      <span className={`block text-[13px] truncate ${muted}`}>{preview}</span>
                    </span>
                  </button>
                );
              })}
            </section>
          )}

          {eventHits.length > 0 && (
            <section className={card}>
              <div className={`px-1 pb-1 text-[13px] font-semibold ${muted}`}>{t.calendarApp}</div>
              {eventHits.map((e, j) => (
                <button key={e.id} data-sp-idx={nApps + noteHits.length + j} onClick={onOpenCalendar} className={`w-full flex items-center gap-3 px-1.5 py-2 rounded-[14px] text-left min-w-0 ${selCls(nApps + noteHits.length + j)}`}>
                  <span className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 bg-white text-[#ff3b30]">
                    <CalendarDays size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold truncate">{e.title}</span>
                    <span className={`block text-[13px] truncate ${muted}`}>
                      {fmtDay(e.date)}
                      {e.location ? ` · ${e.location}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </section>
          )}

          {sf && appHits.length + noteHits.length + eventHits.length === 0 && (
            <p className={`text-center text-[15px] pt-8 ${muted}`}>{t.noResults.replace('{q}', q.trim())}</p>
          )}

          {webHits.length > 0 && (
            <section className={card}>
              <div className={`px-1 pb-1 text-[13px] font-semibold ${muted}`}>{t.spotlightWeb}</div>
              {webHits.map((w, j) => {
                const i = items.length - webHits.length + j;
                return (
                  <button key={w.id} data-sp-idx={i} onClick={() => openItem({ kind: 'web', w })} className={`w-full flex items-center gap-3 px-1.5 py-2 rounded-[14px] text-left min-w-0 ${selCls(i)}`}>
                    <span className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-900/[0.07] text-slate-700' : 'bg-white/[0.12] text-white'}`}>
                      {w.id === 'url' ? <Globe size={18} /> : <Search size={18} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold truncate">{w.label}</span>
                      <span className={`block text-[13px] truncate ${muted}`}>{w.id === 'url' ? t.spotlightOpenUrl : engine.name}</span>
                    </span>
                  </button>
                );
              })}
            </section>
          )}
        </div>
      </div>
      <div
        className={`relative px-safe pt-2 animate-spotlight-up ${isLight ? 'text-slate-900' : 'text-white'}`}
        style={{ paddingBottom: kb ? kb + 8 : 'calc(var(--safe-bottom) + 14px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-w-xl mx-auto flex items-center gap-2.5">
          <label className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} flex-1 h-12 px-4 rounded-full flex items-center gap-2.5`}>
            <Search size={18} className={muted} />
            <input
              ref={input}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.spotlightPlaceholder}
              aria-label={t.spotlightPlaceholder}
              enterKeyHint="search"
              onKeyDown={onKey}
              className="flex-1 bg-transparent outline-none text-[17px] min-w-0"
            />
            {q && (
              <button onClick={() => setQ('')} aria-label={t.clear} className={muted}>
                <X size={17} />
              </button>
            )}
          </label>
          <button onClick={onClose} aria-label={t.cancel} className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} w-12 h-12 rounded-full flex items-center justify-center shrink-0`}>
            <X size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}

// Dock with app icons (Settings → Home screen → Navigation bar → App icons).
export function AppDock({ apps, renderIcon, appLabel, badgeOf, onLaunch, isLight, surfaceStyle, glassClass, label, onLongPress, editMode, dropping, onDragStart, onRemove, t }) {
  const press = useRef(null);
  // Edit mode: icons jiggle, drag to reorder / out of the dock to take them off, − removes;
  // an icon dragged from the home screen onto the dock is added where it is dropped.
  return (
    <nav data-bottom-bar aria-label={label} className="fixed bottom-0 inset-x-0 z-30 flex justify-center px-safe pointer-events-none" style={{ paddingBottom: 'var(--nav-bottom)' }}>
      <div
        data-app-dock
        className={`pointer-events-auto ${glassClass} w-full max-w-sm px-3 py-2.5 flex items-center justify-around gap-2 transition-shadow ${dropping ? 'ring-2 ring-sky-400/70' : ''}`}
        style={{ ...surfaceStyle, backgroundColor: isLight ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.08)', borderRadius: 'calc(var(--radius-nav) * 1)', minHeight: 72 }}
      >
        {apps.map((a) => (
          <div key={a.id} className={`relative ${editMode && dropping !== a.id ? 'animate-jiggle' : ''}`} data-dock-id={a.id}>
            <button
              onClick={() => {
                if (editMode) return;
                if (press.current === 'fired') press.current = null;
                else onLaunch(a);
              }}
              onPointerDown={(e) => {
                if (editMode) {
                  onDragStart?.(e, a);
                  return;
                }
                clearTimeout(press.current);
                press.current = setTimeout(() => {
                  press.current = 'fired';
                  onLongPress?.();
                }, 550);
              }}
              onPointerUp={() => press.current !== 'fired' && clearTimeout(press.current)}
              onPointerLeave={() => press.current !== 'fired' && clearTimeout(press.current)}
              aria-label={appLabel(a)}
              className={`relative block active:scale-[0.92] transition-transform ${dropping === a.id ? 'opacity-40' : ''} ${editMode ? 'touch-none' : ''}`}
            >
              {renderIcon(a, 'xl')}
              {!editMode && badgeOf(a)}
            </button>
            {editMode && apps.length > 1 && dropping !== a.id && (
              <button
                data-no-drag
                onClick={() => onRemove?.(a)}
                aria-label={`${t?.removeFromDock || 'Remove from the dock'}: ${appLabel(a)}`}
                className="absolute -top-2 -left-2 z-10 w-[22px] h-[22px] rounded-full bg-slate-600/95 text-white flex items-center justify-center shadow-md ring-1 ring-white/25 backdrop-blur"
                data-dock-remove={a.id}
              >
                <Minus size={12} strokeWidth={3.2} />
              </button>
            )}
          </div>
        ))}
      </div>
    </nav>
  );
}

// Header menu used when the dock shows app icons: Recent, Discover, Settings.
export function NavMenu({ items, isLight, chip, t }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !e.target.closest?.('[data-nav-menu]') && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const icons = { running: Layers, discover: Compass, settings: Settings };
  const badge = items.reduce((n, it) => n + (it.badge || 0), 0);
  return (
    <div className="relative" data-nav-menu>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t.navigation}
        title={t.navigation}
        className={`relative w-9 h-9 rounded-full border flex items-center justify-center backdrop-blur-xl transition ${chip}`}
      >
        <LayoutGrid size={16} />
        {badge > 0 && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-sky-400 ring-2 ring-[var(--base)]" />}
      </button>
      {open && (
        <ul
          role="menu"
          className={`absolute right-0 top-11 z-40 min-w-[200px] p-1.5 rounded-[16px] border shadow-2xl backdrop-blur-2xl animate-sheet ${
            isLight ? 'bg-white/90 border-slate-900/10 text-slate-900' : 'bg-[#1c2131]/92 border-white/10 text-slate-100'
          }`}
        >
          {items.map((it) => {
            const Icon = icons[it.key] || LayoutGrid;
            return (
              <li key={it.key} role="none">
                <button
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    it.onClick();
                  }}
                  className={`w-full h-11 px-3 rounded-[12px] flex items-center gap-3 text-[15px] ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'}`}
                >
                  <Icon size={18} className="opacity-80" />
                  <span className="flex-1 text-left">{it.label}</span>
                  {it.badge ? <span className="text-[12px] font-bold px-1.5 rounded-full bg-sky-500 text-white">{it.badge}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
