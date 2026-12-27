import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Cloud,
  ExternalLink,
  Home,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { DEFAULT_SETTINGS, LAYOUT_VERSION, UI_STYLES, WALLPAPERS, WIDGET_SPAN, WIDGET_TYPES, appIconUrl, baseColor, photoWallpaper, touchIconUrl, widgetsOf, searchEngineOf } from './constants';
import { translations } from './i18n';
import AppIcon from './components/AppIcon';
import ClockWidget from './components/ClockWidget';
import WeatherWidget from './components/WeatherWidget';
import WeatherApp from './components/WeatherApp';
import ClockApp, { TimerAlert, useTimerAlerts } from './components/ClockApp';
import ProBadge from './components/ProBadge';
import DiscoveryModal from './components/DiscoveryModal';
import EditAppSheet from './components/EditAppSheet';
import { FolderSheet, FolderTile } from './components/Folder';
import LockScreen from './components/LockScreen';
import SettingsView from './components/SettingsView';
import SystemBento from './components/SystemBento';
import QuickNav from './components/QuickNav';
import HistorySheet from './components/HistorySheet';
import { StatusWidget, WidgetFrame, WidgetGallery, WolWidget } from './components/Widgets';
import { BookmarksEditor, BookmarksWidget, ContainersWidget, NetworkWidget, OverviewWidget, UptimeWidget } from './components/MoreWidgets';
import { BuiltinAppIcon, CalendarWidget, NotePicker, NotesWidget } from './components/PimWidgets';
import { CalendarApp, NotesApp } from './components/BuiltinApps';
import { AppDock, NavMenu, SearchPill, Spotlight } from './components/HomeDock';
import {
  AppUpdateBar,
  AppUpdateSheet,
  UpdatesWidget,
  amAppOf,
  getAppManagerStatus,
  loadAppManager as loadAppManagerNow,
  stageLabel,
  startAppUpdate,
  subscribeUpdates,
  updateErrorText,
  updateStateOf,
  useAppManager,
  useAppUpdate,
} from './components/AppManagerUI';
import { StorageWidget } from './components/OmniDriveUI';
import HomeAssistantViewer from './components/HomeAssistantUI';
import { ClockToolsWidget } from './components/ClockWidgets';
import { webUrl } from './url';

function useMediaQuery(query) {
  const get = () => typeof window !== 'undefined' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

const RECENT_MAX = 8;
const MAX_PAGES = 6;
const DOCK_MAX = 5; // app icons in the dock
const WIDGET_EDGE = 26; // px from the screen edge where a lifted widget turns the page

// v1: older saved layouts used 2 wide cards per row; the home screen is now an icon grid.
// v2 → v3: the glass got blurrier (iOS Control Center style); the old default
// blur of 22 px moves to the new default, a value someone picked is kept.
function migrateSettings(saved) {
  const version = saved?.layoutVersion || 1;
  if (!saved || version >= LAYOUT_VERSION) return saved;
  const next = { ...saved, layoutVersion: LAYOUT_VERSION };
  if (version < 2) {
    next.mobileCols = Math.max(4, saved.mobileCols || 4);
    next.desktopCols = Math.max(6, saved.desktopCols || 6);
  }
  if (saved.glassBlur == null || saved.glassBlur === 22) next.glassBlur = DEFAULT_SETTINGS.glassBlur;
  // v4: embedded proxy is no longer the default for ordinary apps (open in a tab).
  if (version < 4 && (!next.defaultOpenMode || next.defaultOpenMode === 'proxy')) next.defaultOpenMode = 'direct';
  return next;
}

// OmniDrive Pro's page colour (its status bar area while open in Home OS).
const FILES_BG = '#0b162c';

// Apps opened in a Home OS frame (same origin through /proxy/): hide the page's own scrollbars, like
// Home OS hides its own. iOS draws the framed page's scroll indicator fixed at the right edge, and
// only a ::-webkit-scrollbar rule that also matches the root element hides it (WebKit bug 203178);
// a rule written for descendants only (html.x ::-webkit-scrollbar) leaves the page's own one.
const FRAME_NO_SCROLLBAR =
  'html,body{scrollbar-width:none!important}' +
  '::-webkit-scrollbar{display:none!important;width:0!important;height:0!important;background:transparent!important}';
function hideFrameScrollbars(frame) {
  try {
    const doc = frame && frame.contentDocument;
    if (!doc || !doc.documentElement || doc.getElementById('homeos-no-scrollbar')) return;
    const st = doc.createElement('style');
    st.id = 'homeos-no-scrollbar';
    st.textContent = FRAME_NO_SCROLLBAR;
    (doc.head || doc.documentElement).appendChild(st);
  } catch {
    // another origin (a direct link): nothing to do
  }
}

// Where a lifted widget goes, from the finger position and the widgets' boxes on its page.
// Rows are found from the boxes (2 columns on phones, 4 on wide screens). A widget as wide
// as the grid (Large) moves past a whole row at once: dragged up into a row it goes before
// that row, down into a row it goes after it, so the two small widgets of a row move
// together (before, only the one under the finger moved and the other was left behind).
// A finger over an empty cell picks the nearest widget of that row.
function widgetDropOrder(st, x, y) {
  const meEl = document.querySelector(`[data-widget-id="${CSS.escape(st.id)}"]`);
  const block = meEl?.closest('[data-widgets-block]');
  if (!block) return null;
  const items = [...block.querySelectorAll('[data-widget-id]')].map((el) => ({ id: el.getAttribute('data-widget-id'), r: el.getBoundingClientRect() }));
  const inside = (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const me = items.find((it) => it.id === st.id);
  if (!me || inside(me.r)) return null;
  const rows = [];
  for (const it of items) {
    if (it.id === st.id) continue;
    let row = rows.find((rw) => Math.abs(rw.top - it.r.top) < 6);
    if (!row) rows.push((row = { top: it.r.top, bottom: it.r.bottom, items: [] }));
    row.items.push(it);
    row.bottom = Math.max(row.bottom, it.r.bottom);
  }
  const row = rows.find((rw) => y >= rw.top && y <= rw.bottom);
  if (!row) return null;
  row.items.sort((a, b) => a.r.left - b.r.left);
  const wide = me.r.width > block.getBoundingClientRect().width * 0.75;
  const up = row.top < me.r.top;
  let target;
  let after;
  if (wide) {
    target = up ? row.items[0] : row.items[row.items.length - 1];
    after = !up;
  } else {
    const hit = row.items.find((it) => inside(it.r));
    if (hit) {
      // Same as before: take the place of the widget under the finger.
      target = hit;
      after = st.list.findIndex((it) => it.id === hit.id) > st.list.findIndex((it) => it.id === st.id);
    } else {
      const cx = (r) => (r.left + r.right) / 2;
      target = row.items.reduce((a, b) => (Math.abs(cx(a.r) - x) <= Math.abs(cx(b.r) - x) ? a : b));
      after = x > cx(target.r);
    }
  }
  const moving = st.list.find((it) => it.id === st.id);
  const tw = st.list.find((it) => it.id === target.id);
  if (!moving || !tw || (moving.page || 0) !== (tw.page || 0)) return null;
  const next = st.list.filter((it) => it.id !== st.id);
  const at = next.findIndex((it) => it.id === target.id) + (after ? 1 : 0);
  next.splice(at, 0, moving);
  return next.map((it) => it.id).join() === st.list.map((it) => it.id).join() ? null : next;
}

// The look of the last session (saved on this device), used until /api/settings answers:
// without it the first frame used the dark default, painted the base colour over the light
// splash screen and stored "dark" for the next start, so a light Home OS flashed dark first.
const LOOK_KEYS = ['lang', 'lockStyle', 'themeMode', 'accent', 'fontScale', 'uiStyle', 'iconStyle', 'glassBlur', 'glassOpacity',
  'splash', 'wallpaper', 'customWallpaper', 'wallpaperDim', 'motionEnabled', 'navStyle', 'navPosition'];
const LOOK_CACHE = 'homeos_look';
function initialSettings() {
  try {
    const look = JSON.parse(localStorage.getItem(LOOK_CACHE) || 'null');
    if (look && typeof look === 'object') {
      const out = { ...DEFAULT_SETTINGS };
      for (const k of LOOK_KEYS) if (k in look) out[k] = look[k];
      return out;
    }
    const theme = localStorage.getItem('homeos_theme'); // older versions stored only the theme
    if (theme === 'light' || theme === 'amoled' || theme === 'dark') return { ...DEFAULT_SETTINGS, themeMode: theme };
  } catch {
    // storage unavailable (private mode)
  }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [savedSettings, setSettings] = useState(initialSettings);
  // While Settings is open, the whole UI previews the unsaved draft.
  const [draftSettings, setDraftSettings] = useState(null);
  const settings = draftSettings || savedSettings;
  const savedSettingsRef = useRef(savedSettings);
  savedSettingsRef.current = savedSettings;
  const [apps, setApps] = useState([]);
  const [appsLoaded, setAppsLoaded] = useState(false);
  const [discovered, setDiscovered] = useState([]);
  const [network, setNetwork] = useState({ mode: 'lan' });
  const [health, setHealth] = useState(null);
  const [metrics, setMetrics] = useState(null);
  // Until /api/auth/status answers, nothing is drawn: otherwise (splash screen off) the home screen
  // flashed before the sign-in screen. The last answer is remembered so the page colour is right meanwhile.
  const [authStatus, setAuthStatus] = useState(() => {
    let locked = false;
    try { locked = localStorage.getItem('homeos_locked') === '1'; } catch { /* private mode */ }
    return { pinEnabled: false, authenticated: !locked };
  });
  const [authKnown, setAuthKnown] = useState(false);
  const isAdmin = authStatus?.user?.role === 'admin';
  const rememberAuth = (status) => {
    try {
      if (status?.pinEnabled) localStorage.setItem('homeos_pin_on', '1');
      else localStorage.removeItem('homeos_pin_on');
      // sessionStorage dies when iOS kills the home-screen app, so the next open
      // can tell a fresh launch from a reload and ask for the PIN again.
      if (status?.authenticated) sessionStorage.setItem('homeos_alive', '1');
      else sessionStorage.removeItem('homeos_alive');
    } catch { /* private mode */ }
  };
  const lockSession = () => {
    try { sessionStorage.removeItem('homeos_alive'); } catch { /* private mode */ }
    fetch('/api/auth/lock', { method: 'POST', keepalive: true, credentials: 'same-origin' }).catch(() => {});
  };
  // Only the first load of this page may clear a leftover unlock. Later loads
  // (right after the PIN) must not lock the session that was just opened.
  const coldLocked = useRef(false);
  useEffect(() => {
    if (!authKnown) return;
    try { localStorage.setItem('homeos_locked', authStatus.authenticated ? '0' : '1'); } catch { /* private mode */ }
  }, [authKnown, authStatus.authenticated]);
  // A PIN stays locked until it is entered. Leaving Home OS (or the system
  // closing it) drops the unlock; Cloudflare Access still only skips the password.
  useEffect(() => {
    if (!authStatus.authenticated || !authStatus.pinEnabled) return undefined;
    const leave = (e) => {
      if (e.type !== 'pagehide' && e.type !== 'freeze' && document.visibilityState === 'visible') return;
      lockSession();
      setAuthStatus((s) => (s && s.authenticated ? { ...s, authenticated: false, locked: true, signedIn: true, pinEnabled: true } : s));
    };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', leave);
    document.addEventListener('freeze', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('freeze', leave);
    };
  }, [authStatus.authenticated, authStatus.pinEnabled]);
  // Coming back from the app switcher: if the unlock was dropped, show the PIN
  // even when iOS restores the page from memory still looking signed in.
  useEffect(() => {
    const back = () => {
      let pinOn = false;
      let alive = false;
      try {
        pinOn = localStorage.getItem('homeos_pin_on') === '1';
        alive = sessionStorage.getItem('homeos_alive') === '1';
      } catch { /* private mode */ }
      if (!pinOn || alive) return;
      setAuthStatus((s) => ({ ...s, authenticated: false, locked: true, signedIn: s.signedIn !== false, pinEnabled: true }));
    };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const [search, setSearch] = useState('');
  const [editMode, setEditMode] = useState(false);
  // Edit mode: only the widget the user tapped shows its toolbar (size / style / page / move)
  const [selWidget, setSelWidget] = useState(null);
  useEffect(() => { if (!editMode) setSelWidget(null); }, [editMode]);
  const [showGallery, setShowGallery] = useState(false);
  // App whose update sheet is open (tap on the blue update dot).
  const [updateFor, setUpdateFor] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [showSwitcher, setShowSwitcher] = useState(false);
  // Leaving Settings from the dock goes through Settings' own close (it asks
  // about unsaved changes); the destination runs once Settings has closed.
  const [settingsCloseSignal, setSettingsCloseSignal] = useState(0);
  const pendingNav = useRef(null);
  const [editingApp, setEditingApp] = useState(null);
  const [openFolder, setOpenFolder] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showSpotlight, setShowSpotlight] = useState(false);
  // Built-in apps (Calendar, Notes): { kind, noteId?, newNote? }
  const [builtin, setBuiltin] = useState(null);
  // Lock the page behind any open sheet so swipes inside it never scroll the home screen.
  const sheetOpen = !!(editingApp || showDiscovery || showSwitcher || showSettings || showHistory || openFolder || showGallery || builtin);
  useEffect(() => {
    document.documentElement.classList.toggle('sheet-open', sheetOpen);
  }, [sheetOpen]);

  const [openApps, setOpenApps] = useState([]);
  // Recently opened app ids (newest first), kept across reloads and iOS closing the PWA.
  const [recentIds, setRecentIds] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem('homeos_recent') || '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, RECENT_MAX) : [];
    } catch {
      return [];
    }
  });
  const rememberRecent = (id) =>
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, RECENT_MAX);
      try {
        localStorage.setItem('homeos_recent', JSON.stringify(next));
      } catch {
        // storage unavailable
      }
      return next;
    });
  const clearRecent = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem('homeos_recent');
    } catch {
      // storage unavailable
    }
  };
  const [activeAppId, setActiveAppId] = useState(null);
  // An app open full screen (AppManager, Files, Home Assistant, any proxied app): lock the home screen
  // behind it. A swipe the framed page cannot use (a short page, or its top / bottom) otherwise
  // scrolls Home OS underneath, and iOS shows that scroll indicator over the app.
  useEffect(() => {
    document.documentElement.classList.toggle('app-open', !!activeAppId);
  }, [activeAppId]);
  const openAppsRef = useRef(openApps);
  openAppsRef.current = openApps;
  const [iframeKeys, setIframeKeys] = useState({});
  const [loadingApps, setLoadingApps] = useState({});

  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const longPress = useRef(null);

  const t = translations[settings.lang] || translations.vi;
  const isLight = settings.themeMode === 'light';
  const glassClass = isLight ? 'liquid-glass-light border' : 'liquid-glass border';
  const effectiveMode =
    settings.routeOverride === 'auto' ? network?.mode || 'lan' : settings.routeOverride;

  useEffect(() => {
    const root = document.documentElement;
    const styleCfg = UI_STYLES[settings.uiStyle] || UI_STYLES.rounded;
    root.style.setProperty('--accent', settings.accent);
    root.style.setProperty('--radius-card', `${styleCfg.radius}px`);
    root.style.setProperty('--radius-nav', `${styleCfg.navRadius}px`);
    root.style.setProperty('--radius-pill', `${styleCfg.pillRadius}px`);
    root.style.setProperty('--radius-control', `${styleCfg.controlRadius}px`);
    root.style.setProperty('--radius-inner', `${styleCfg.innerRadius}px`);
    root.style.setProperty('--radius-sheet', `${styleCfg.sheetRadius}px`);
    root.style.setProperty('--radius-tile', `${styleCfg.tileRadius}px`);
    root.style.setProperty('--glass-blur', `${settings.glassBlur}px`);
    root.style.setProperty('--glass-opacity', `${settings.glassOpacity / 100}`);
    root.style.setProperty('--font-scale', `${settings.fontScale}`);
    root.lang = settings.lang === 'en' ? 'en' : 'vi';
    root.style.colorScheme = isLight ? 'light' : 'dark';
    root.classList.toggle('no-motion', settings.motionEnabled === false);
    root.classList.toggle('dock-on', settings.navStyle !== 'collapsed');

    const bg = baseColor(settings);
    root.style.setProperty('--base', bg);
    // The Hologram / Robot lock screens are dark: while one is shown, the page behind it and the
    // status-bar colour (theme-color) follow it instead of a light theme's background.
    const lockDark = !authStatus.authenticated && settings.lockStyle !== 'classic';
    const pageBg = lockDark ? '#060a1a' : bg;
    document.body.style.background = pageBg;
    document.documentElement.style.background = pageBg;
    try {
      localStorage.setItem('homeos_theme', settings.themeMode);
      localStorage.setItem('homeos_base', bg);
      // read by index.html before the app loads (splash screen on / off)
      localStorage.setItem('homeos_splash', settings.splash === false ? '0' : '1');
      localStorage.setItem('homeos_zoom', settings.pwaZoom === true ? '1' : '0');
      localStorage.setItem(LOOK_CACHE, JSON.stringify(Object.fromEntries(LOOK_KEYS.map((k) => [k, savedSettings[k]]))));
    } catch {
      // storage unavailable (private mode)
    }
    window.HOS_ZOOM?.(settings.pwaZoom === true); // home-screen app zoom on / off, at once
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', pageBg);
    // "Add to Home Screen" on iOS uses this PNG; follow the chosen Home OS icon.
    const touch = document.querySelector('link[rel="apple-touch-icon"]');
    if (touch) {
      touch.setAttribute('href', touchIconUrl(settings));
    }
  }, [settings, isLight, authStatus.authenticated]);

  const loadAll = async () => {
    try {
      // Cold open after the app was closed: the unlock cookie can survive on iOS
      // even though the page did not. A PIN, when one is on, has to be entered again.
      let pinOn = false;
      let alive = false;
      try {
        pinOn = localStorage.getItem('homeos_pin_on') === '1';
        alive = sessionStorage.getItem('homeos_alive') === '1';
      } catch { /* private mode */ }
      if (!coldLocked.current && pinOn && !alive) {
        coldLocked.current = true;
        await fetch('/api/auth/lock', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      } else {
        coldLocked.current = true;
      }
      const authRes = await fetch('/api/auth/status');
      if (authRes.ok) {
        const status = await authRes.json();
        setAuthStatus(status);
        rememberAuth(status);
        setAuthKnown(true);
        if (!status.authenticated) return;
      }
      setAuthKnown(true);

      const [hRes, nRes, aRes, sRes, dRes, mRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/network'),
        fetch('/api/apps'),
        fetch('/api/settings'),
        fetch('/api/docker/discovered'),
        fetch('/api/system'),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      fetch('/api/server/config')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setAppManagerUrl(d.config?.appManagerUrl || ''))
        .catch(() => {});
      if (nRes.ok) setNetwork(await nRes.json());
      if (aRes.ok) setApps(await aRes.json());
      if (dRes.ok) setDiscovered(await dRes.json());
      if (mRes.ok) setMetrics(await mRes.json());
      if (sRes.ok) {
        const saved = await sRes.json();
        if (saved && Object.keys(saved).length > 0) {
          const migrated = migrateSettings(saved);
          setSettings((prev) => ({ ...prev, ...migrated }));
          if (migrated !== saved) {
            fetch('/api/settings', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...DEFAULT_SETTINGS, ...migrated }),
            }).catch(() => {});
          }
        }
      }
    } catch {
      setAuthKnown(true);
      // Temporary network errors: keep the last known state.
    } finally {
      setAppsLoaded(true);
      window.HOS_BOOT_DONE?.(); // index.html: close the splash screen
    }
  };

  const [appHealthMap, setAppHealth] = useState({});
  // Messages from AppManager embedded in its seamless view (same origin via /proxy/).
  const [embedReady, setEmbedReady] = useState({});
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || !e.data || typeof e.data !== 'object') return;
      const frame = [...document.querySelectorAll('[data-core-viewer] iframe')].find((f) => f.contentWindow === e.source);
      if (!frame) return;
      // AppManager, Ubuntu Update and Backup Manager say when their own "‹ Home OS" button is showing.
      const core = frame.closest('[data-core-viewer]')?.getAttribute('data-core-viewer');
      const id = core === 'apps' || core === 'system' || core === 'backup' ? frame.getAttribute('data-app-frame') : null;
      if (e.data.type === 'homeos:ready' && id) setEmbedReady((r) => ({ ...r, [id]: true }));
      if (e.data.type === 'homeos:close') setActiveAppId(null);
      if (e.data.type === 'homeos:changed') loadAppManagerNow();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  const [appManagerUrl, setAppManagerUrl] = useState('');
  const loadHealth = () =>
    fetch('/api/apps/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setAppHealth(d))
      .catch(() => {});

  useEffect(() => {
    loadAll();
    loadHealth();
    let tick = 0;
    const timer = setInterval(() => {
      if (document.hidden) return;
      tick += 1;
      fetch('/api/system')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setMetrics(d))
        .catch(() => {});
      if (tick % 6 === 0) loadHealth(); // every 30 s
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (showSwitcher) setShowSwitcher(false);
      else if (editMode) setEditMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSwitcher, editMode]);

  const saveSettings = (next) => {
    setSettings(next);
    fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    }).catch(() => {});
  };

  // Used by the Settings screen: persists and reports whether it worked.
  const commitSettings = async (next) => {
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!res.ok) return false;
      setSettings(next);
      return true;
    } catch {
      return false;
    }
  };

  const pinApp = async (app) => {
    await fetch('/api/apps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...app, sortOrder: apps.length }),
    });
    loadAll();
  };

  const removeApp = async (id) => {
    await fetch(`/api/apps/${id}`, { method: 'DELETE' });
    setOpenApps((prev) => prev.filter((a) => a.id !== id));
    if (activeAppId === id) setActiveAppId(null);
    loadAll();
  };

  const persistOrder = (list) =>
    fetch('/api/apps/reorder', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: list.map((a) => a.id) }),
    }).catch(() => {});

  const resolveDirectURL = (app) => {
    const tunnel = webUrl(app.tunnelUrl);
    if (effectiveMode === 'tunnel' && tunnel) return tunnel;
    return webUrl(app.localUrl) || tunnel;
  };

  const saveApp = async (app) => {
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(app),
      });
      if (!res.ok) return false;
      // Reopen with the new address if the app was running.
      setOpenApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, ...app } : a)));
      setIframeKeys((k) => ({ ...k, [app.id]: (k[app.id] || 0) + 1 }));
      loadAll();
      return true;
    } catch {
      return false;
    }
  };

  // Dock destinations are exclusive: opening one closes the others, and the dock
  // stays on top of the sheet it opened with that tab highlighted.
  const dockTab = showSettings ? 'settings' : showDiscovery ? 'discover' : showSwitcher ? 'running' : 'home';
  // Navigation bar content: the four tabs (default) or app icons like the iOS dock.
  const appsDock = settings.navContent === 'apps' && settings.navStyle !== 'collapsed';
  // App ids in the dock (the first four apps until some are chosen).
  const dockIds = (Array.isArray(settings.dockApps) && settings.dockApps.length ? settings.dockApps.filter((id) => apps.some((a) => a.id === id)) : apps.slice(0, 4).map((a) => a.id)).slice(0, DOCK_MAX);
  const dockRaised = settings.navStyle !== 'collapsed' && !appsDock && dockTab !== 'home';
  const navTo = (key) => {
    const apply = () => {
      setShowSwitcher(key === 'running');
      setShowDiscovery(key === 'discover');
      if (key === 'settings') {
        setSettingsPage('root');
        setShowSettings(true);
      }
      if (key === 'home') setActiveAppId(null);
    };
    if (showSettings && key !== 'settings') {
      pendingNav.current = apply;
      setSettingsCloseSignal((n) => n + 1);
      return;
    }
    apply();
  };

  // ── Update from an app's own About page (OmniDrive, AppManager inside Home OS) ──
  // The framed app asks with postMessage; Home OS finds the frame's container, asks AppManager
  // to update it (AppManager does the backup / update / health check / rollback) and sends the
  // progress back, so the app can show "Updating… 45 %" in its About page.
  //   app → Home OS: { type: 'homeos:update-info' } | { type: 'homeos:update' }
  //   Home OS → app: { type: 'homeos:update-info', available, hasUpdate, version, remoteVersion, configured }
  //                  { type: 'homeos:update-progress', phase: running|done|failed, percent, stage, label, error }
  const appsForBridge = useRef(apps);
  appsForBridge.current = apps;
  const tForBridge = useRef(t);
  tForBridge.current = t;
  useEffect(() => {
    const watchers = new Map(); // window → container name
    const progressMsg = (name) => {
      const { state, progress } = updateStateOf(name);
      const tt = tForBridge.current;
      const phase = state === 'update' ? 'running' : state === 'ok' ? 'done' : state?.startsWith?.('error:') ? 'failed' : 'idle';
      const error = phase === 'failed' ? updateErrorText(tt, state.slice(6)) : '';
      return {
        type: 'homeos:update-progress',
        phase,
        percent: phase === 'done' ? 100 : progress?.percent ?? 0,
        stage: phase === 'done' ? 'done' : progress?.stage || 'start',
        label: phase === 'done' ? tt.amUpdateDone : phase === 'failed' ? tt.amUpdateFailed : stageLabel(tt, progress),
        note: phase === 'running' ? tt.amSafeNote : '',
        error,
      };
    };
    const post = (win, msg) => {
      try {
        win.postMessage(msg, window.location.origin);
      } catch {
        // frame gone
      }
    };
    const onMsg = async (e) => {
      if (e.origin !== window.location.origin || !e.data || typeof e.data !== 'object') return;
      const { type } = e.data;
      if (type !== 'homeos:update-info' && type !== 'homeos:update') return;
      const frame = [...document.querySelectorAll('iframe[data-app-frame]')].find((f) => f.contentWindow === e.source);
      if (!frame) return;
      const app = appsForBridge.current.find((a) => a.id === frame.dataset.appFrame);
      const st = getAppManagerStatus() || (await loadAppManagerNow());
      const am = amAppOf(st, app);
      if (type === 'homeos:update-info') {
        post(e.source, {
          type: 'homeos:update-info',
          configured: !!st?.configured,
          available: !!am?.canUpdate,
          hasUpdate: !!am?.hasUpdate,
          version: am?.version || '',
          remoteVersion: am?.remoteVersion || '',
        });
        if (am) {
          watchers.set(e.source, am.name);
          if (updateStateOf(am.name).state) post(e.source, progressMsg(am.name));
        }
        return;
      }
      if (!am?.canUpdate) {
        post(e.source, { type: 'homeos:update-progress', phase: 'failed', percent: 0, stage: 'failed', label: tForBridge.current.amUpdateFailed, error: tForBridge.current.amUpdateNeedsManager });
        return;
      }
      watchers.set(e.source, am.name);
      startAppUpdate(am.name);
      post(e.source, progressMsg(am.name));
    };
    window.addEventListener('message', onMsg);
    const unsub = subscribeUpdates(() => {
      for (const [win, name] of watchers) {
        if (win.closed) watchers.delete(win);
        else if (updateStateOf(name).state) post(win, progressMsg(name));
      }
    });
    return () => {
      window.removeEventListener('message', onMsg);
      unsub();
    };
  }, []);

  // Settings opened straight on one page (e.g. Home Assistant from its how-to screen).
  const [settingsPage, setSettingsPage] = useState('root');
  const openSettingsPage = (pg) => {
    setSettingsPage(pg);
    setShowSettings(true);
  };

  const launchApp = (app, force = false) => {
    if (editMode && !force) {
      setEditingApp(app);
      return;
    }
    rememberRecent(app.id);
    if (app.openMode === 'builtin') {
      setBuiltin({ kind: app.id.slice(4) }); // hos-calendar / hos-notes / hos-weather
      setShowSwitcher(false);
      return;
    }
    if (app.openMode === 'direct') {
      const url = resolveDirectURL(app);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!openApps.some((a) => a.id === app.id)) {
      setOpenApps((prev) => [...prev, app]);
      setLoadingApps((prev) => ({ ...prev, [app.id]: true }));
    }
    setActiveAppId(app.id);
    setShowSwitcher(false);
  };

  // ?open=<app id>: open one app on load (Home Assistant comes back here after the window
  // went through Cloudflare Access). Waits for the apps, network mode and settings.
  const openParamDone = useRef(false);
  useEffect(() => {
    if (!appsLoaded || openParamDone.current) return;
    openParamDone.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('open');
    if (!id) return;
    params.delete('open');
    const q = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
    const app = apps.find((a) => a.id === id);
    if (app) launchApp(app, true);
  }, [appsLoaded]);

  // Web Push notifications (sw-push.js): tapping one opens the Clock (timer) or the Calendar (reminder),
  // through ?show= when Home OS starts, or a message from the service worker when it is already open.
  useEffect(() => {
    const show = (k) => {
      if (k === 'clock') setBuiltin({ kind: 'clock', tab: 'timers' });
      else if (k === 'security') openSettingsPage('security'); // signed in again at the SSO provider
      else if (k === 'calendar' || k === 'weather' || k === 'notes') setBuiltin({ kind: k });
    };
    const params = new URLSearchParams(window.location.search);
    const k = params.get('show');
    if (k) {
      params.delete('show');
      const q = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
      show(k);
    }
    const onMsg = (e) => e.data && e.data.type === 'homeos:show' && show(e.data.show);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    // Notifications turned on here before devices had an account: this device is now this account's.
    if (navigator.serviceWorker && window.Notification?.permission === 'granted') {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager?.getSubscription())
        .then((sub) => sub && fetch('/api/webpush/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }))
        .catch(() => {});
    }
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);

  const closeRunningApp = (id) => {
    setOpenApps((prev) => prev.filter((a) => a.id !== id));
    if (activeAppId === id) setActiveAppId(null);
  };

  const reloadApp = (id) => {
    setLoadingApps((prev) => ({ ...prev, [id]: true }));
    setIframeKeys((k) => ({ ...k, [id]: (k[id] || 0) + 1 }));
  };

  const startLongPress = () => {
    clearTimeout(longPress.current);
    longPress.current = setTimeout(() => {
      longPress.current = 'fired';
      setEditMode(true);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 550);
  };
  const cancelLongPress = () => {
    if (longPress.current !== 'fired') clearTimeout(longPress.current);
  };

  // ── Drag to reorder (edit mode) ─────────────────────────────────────────
  // A press that moves more than a few pixels lifts the icon; the grid reflows
  // live under the finger and the new order is saved on release. A press that
  // doesn't move is a tap and opens the edit sheet.
  const [drag, setDrag] = useState(null); // { id, x, y, offX, offY, w }
  const dragStart = useRef(null);
  const suppressClick = useRef(false);
  const appsRef = useRef(apps);
  appsRef.current = apps;

  // Dragging over the app dock (navigation bar with app icons): where the icon would go.
  const [dockHover, setDockHover] = useState(null); // { id, index } while over the dock
  const dockHoverRef = useRef(null);
  const dockIdsRef = useRef([]);
  dockIdsRef.current = dockIds;
  const dockIndexAt = (x, y, id) => {
    const el = document.querySelector('[data-app-dock]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (x < r.left - 8 || x > r.right + 8 || y < r.top - 16 || y > r.bottom + 16) return null;
    const centers = [...el.querySelectorAll('[data-dock-id]')]
      .filter((b) => b.getAttribute('data-dock-id') !== id)
      .map((b) => {
        const br = b.getBoundingClientRect();
        return br.left + br.width / 2;
      });
    return centers.filter((c) => c < x).length;
  };
  // New dock order with `id` at `index` (at most 5: a full dock drops its last icon).
  const dockWith = (ids, id, index) => {
    const rest = ids.filter((x) => x !== id);
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
    return rest.slice(0, DOCK_MAX);
  };

  const onTilePointerDown = (e, app, fromDock = false) => {
    if (!isAdmin || !editMode || search || e.button > 0) return;
    if (e.target.closest('[data-no-drag]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragStart.current = {
      fromDock,
      id: app.id,
      sx: e.clientX,
      sy: e.clientY,
      offX: e.clientX - rect.left,
      offY: e.clientY - rect.top,
      w: rect.width,
      moved: false,
    };
  };

  useEffect(() => {
    if (!editMode) return undefined;
    const move = (e) => {
      const st = dragStart.current;
      if (!st) return;
      if (!st.moved) {
        if (Math.hypot(e.clientX - st.sx, e.clientY - st.sy) < 8) return;
        st.moved = true;
        if (navigator.vibrate) navigator.vibrate(8);
      }
      e.preventDefault();
      setDrag({ id: st.id, x: e.clientX, y: e.clientY, offX: st.offX, offY: st.offY, w: st.w });
      const di = dockIndexAt(e.clientX, e.clientY, st.id);
      const hover = di == null ? null : { id: st.id, index: di };
      if (JSON.stringify(hover) !== JSON.stringify(dockHoverRef.current)) {
        dockHoverRef.current = hover;
        setDockHover(hover);
      }
      // Held at the left / right screen edge: the icon moves to the page next to it.
      const edge = hover || st.fromDock ? 0 : e.clientX < WIDGET_EDGE ? -1 : e.clientX > window.innerWidth - WIDGET_EDGE ? 1 : 0;
      if (edge !== (st.edgeDir || 0)) {
        clearTimeout(st.edgeTimer);
        st.edgeDir = edge;
        const flip = () => {
          if (dragStart.current !== st || !st.edgeDir) return;
          const cur = savedSettingsRef.current;
          const pages = Math.max(1, Math.min(MAX_PAGES, cur.pageCount || 1));
          const from = Math.min(Math.max(0, (cur.appPage || {})[st.id] || 0), pages - 1);
          const to = from + st.edgeDir;
          if (to >= 0 && to < MAX_PAGES) {
            saveSettings({ ...cur, ...(to >= pages ? { pageCount: to + 1 } : {}), appPage: { ...(cur.appPage || {}), [st.id]: to } });
            if (navigator.vibrate) navigator.vibrate(10);
            setTimeout(() => goPage(to), 30);
          }
          st.edgeTimer = setTimeout(flip, 1000);
        };
        if (edge) st.edgeTimer = setTimeout(flip, 550);
      }
      if (hover || st.fromDock) return; // over the dock / an icon of the dock: the grid stays as it is
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-app-id]');
      const overId = over?.getAttribute('data-app-id');
      if (!overId || overId === st.id) return;
      setApps((prev) => {
        const from = prev.findIndex((a) => a.id === st.id);
        const to = prev.findIndex((a) => a.id === overId);
        if (from < 0 || to < 0) return prev;
        const next = [...prev];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        return next;
      });
    };
    const up = () => {
      const st = dragStart.current;
      dragStart.current = null;
      if (st) clearTimeout(st.edgeTimer);
      const hover = dockHoverRef.current;
      dockHoverRef.current = null;
      setDockHover(null);
      if (st?.moved) {
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 50);
        setDrag(null);
        const ids = dockIdsRef.current;
        let dock = null;
        if (hover) dock = dockWith(ids, st.id, hover.index); // dropped on the dock: add / move there
        else if (st.fromDock) dock = ids.filter((x) => x !== st.id); // dragged out of the dock: remove
        if (dock && dock.join() !== ids.join()) saveSettings({ ...savedSettingsRef.current, dockApps: dock, navContent: 'apps' });
        if (!st.fromDock) persistOrder(appsRef.current);
      }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [editMode]);

  // ── Home-screen pages ──────────────────────────────────────────────────
  const pageCount = Math.max(1, Math.min(MAX_PAGES, settings.pageCount || 1));
  const appPage = settings.appPage || {};
  const pageOf = (a) => Math.min(Math.max(0, appPage[a.id] || 0), pageCount - 1);
  const pagerRef = useRef(null);

  const [page, setPage] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const swipeTimer = useRef(null);
  const onPagerScroll = (e) => {
    const el = e.currentTarget;
    const p = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    if (p !== page) setPage(p);
    setSwiping(true);
    clearTimeout(swipeTimer.current);
    swipeTimer.current = setTimeout(() => setSwiping(false), 900);
  };
  const goPage = (p) => {
    const el = pagerRef.current;
    if (el) el.scrollTo({ left: p * el.clientWidth, behavior: 'smooth' });
  };
  const addPage = () => {
    saveSettings({ ...savedSettingsRef.current, pageCount: pageCount + 1 });
    setTimeout(() => goPage(pageCount), 50);
  };
  const removePage = (p) => {
    const cur = savedSettingsRef.current;
    const ap = {};
    for (const [id, n] of Object.entries(cur.appPage || {})) ap[id] = n > p ? n - 1 : n;
    const ws = widgetsOf(cur).map((w) => ((w.page || 0) > p ? { ...w, page: w.page - 1 } : w));
    saveSettings({ ...cur, pageCount: Math.max(1, pageCount - 1), appPage: ap, widgets: ws });
    goPage(Math.max(0, p - 1));
  };
  const moveAppToPage = (id, p) => {
    const cur = savedSettingsRef.current;
    if (p >= pageCount) {
      saveSettings({ ...cur, pageCount: p + 1, appPage: { ...(cur.appPage || {}), [id]: p } });
    } else {
      saveSettings({ ...cur, appPage: { ...(cur.appPage || {}), [id]: p } });
    }
  };

  const cols = isDesktop ? settings.desktopCols : settings.mobileCols;

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => a.name.toLowerCase().includes(q) || (a.groupName || '').toLowerCase().includes(q)
    );
  }, [apps, search]);

  const currentWallpaper = useMemo(() => {
    if (settings.wallpaper === 'custom' && settings.customWallpaper) {
      return photoWallpaper(settings, baseColor(settings));
    }
    if (settings.themeMode === 'amoled') return '#000000';
    const wp = WALLPAPERS.find((w) => w.id === settings.wallpaper) || WALLPAPERS[0];
    return isLight ? wp.light : wp.dark;
  }, [settings.wallpaper, settings.themeMode, settings.customWallpaper, settings.wallpaperDim, isLight]);

  const homeIconSize = settings.iconSize === 's' ? 'home-s' : settings.iconSize === 'l' ? 'home-l' : 'xl';

  // Folders: apps sharing a group (2+) collapse into one folder tile. Off while
  // searching or editing so every icon stays reachable and draggable.
  const foldersActive = settings.groupFolders === true && !editMode && !search.trim();
  const folders = useMemo(() => {
    const byGroup = new Map();
    for (const a of apps) {
      const g = (a.groupName || '').trim();
      if (!g) continue;
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(a);
    }
    return new Map([...byGroup].filter(([, list]) => list.length > 1));
  }, [apps]);
  const problemOf = (a) => {
    if (a.state === 'exited' || a.state === 'dead') return { text: t.stopped, warn: false };
    if (appHealthMap[a.id]?.status === 'down') return { text: t.notResponding, warn: true };
    return null;
  };
  // Home-screen widgets: edited in place (edit mode) and saved right away.
  const widgets = widgetsOf(settings);
  // ── Drag widgets in edit mode (any direction); the order is saved on release ──
  const [notePick, setNotePick] = useState(null); // id of the Notes widget being configured
  const [bookmarkEdit, setBookmarkEdit] = useState(null); // id of the Bookmarks widget being edited
  const [wDrag, setWDrag] = useState(null); // { id, x, y, offX, offY, w, h, list }
  const wDragRef = useRef(null);
  // Finger drags use touch events on the widget itself: iOS keeps sending them to the
  // element the touch started on even after React moves that element in the grid (the
  // pointer-event version lost the finger after the first swap on the iPhone), and
  // touchmove.preventDefault() stops the page from scrolling while a widget is lifted.
  const widgetDragMove = (x, y) => {
    const st = wDragRef.current;
    if (!st) return false;
    if (!st.moved) {
      if (Math.hypot(x - st.sx, y - st.sy) < 6) return false;
      st.moved = true;
      if (navigator.vibrate) navigator.vibrate(8);
    }
    // Held at the left / right edge of the screen: go to the page next to it (like iOS),
    // again every second while the finger stays there.
    const edge = x < WIDGET_EDGE ? -1 : x > window.innerWidth - WIDGET_EDGE ? 1 : 0;
    if (edge !== (st.edgeDir || 0)) {
      clearTimeout(st.edgeTimer);
      st.edgeDir = edge;
      const flip = () => {
        if (wDragRef.current !== st || !st.edgeDir) return;
        widgetToPage(st, st.edgeDir);
        st.edgeTimer = setTimeout(flip, 1000);
      };
      if (edge) st.edgeTimer = setTimeout(flip, 550);
    }
    st.x = x;
    st.y = y;
    const next = widgetDropOrder(st, x, y);
    if (next) st.list = next;
    setWDrag({ id: st.id, x, y, offX: st.offX, offY: st.offY, w: st.w, h: st.h, list: st.list, pages: st.pages });
    return true;
  };
  // The lifted widget moves to the page left / right of its own (a new last page when
  // dragged past the last one, up to MAX_PAGES); it goes after that page's widgets.
  const widgetToPage = (st, dir) => {
    const moving = st.list.find((it) => it.id === st.id);
    if (!moving) return;
    const from = Math.min(moving.page || 0, st.pages - 1);
    const to = from + dir;
    if (to < 0 || to >= MAX_PAGES) return;
    if (to >= st.pages) st.pages = to + 1;
    const rest = st.list.filter((it) => it.id !== st.id);
    let at = rest.length;
    for (let i = rest.length - 1; i >= 0; i--) {
      if (Math.min(rest[i].page || 0, st.pages - 1) <= to) {
        at = i + 1;
        break;
      }
      at = i;
    }
    rest.splice(at, 0, { ...moving, page: to });
    st.list = rest;
    if (navigator.vibrate) navigator.vibrate(10);
    setWDrag({ id: st.id, x: st.x, y: st.y, offX: st.offX, offY: st.offY, w: st.w, h: st.h, list: st.list, pages: st.pages });
    setTimeout(() => goPage(to), 30);
  };
  const widgetDragEnd = () => {
    const st = wDragRef.current;
    wDragRef.current = null;
    if (st) clearTimeout(st.edgeTimer);
    // A tap (no drag) on a widget shows / hides its toolbar
    if (st && !st.moved) setSelWidget((cur) => (cur === st.id ? null : st.id));
    if (st?.moved) {
      setWDrag(null);
      const key = (l) => l.map((x) => `${x.id}@${x.page || 0}`).join();
      if (key(st.list) !== key(st.orig) || st.pages !== st.pages0) {
        saveSettings({ ...savedSettingsRef.current, widgets: st.list, ...(st.pages > st.pages0 ? { pageCount: st.pages } : {}) });
      }
    }
  };
  const startWidgetDrag = (e, w) => {
    const touch = e.type === 'touchstart';
    if (!touch && (e.pointerType === 'touch' || e.button > 0)) return; // touch: handled by touchstart
    if (touch && e.touches.length !== 1) return;
    const p = touch ? e.touches[0] : e;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    wDragRef.current = {
      id: w.id, sx: p.clientX, sy: p.clientY, offX: p.clientX - rect.left, offY: p.clientY - rect.top,
      w: rect.width, h: rect.height, moved: false, list: widgets, orig: widgets, pages: pageCount, pages0: pageCount, touch,
    };
    if (!touch) return;
    const tm = (ev) => {
      const tp = ev.touches[0];
      if (!tp) return;
      ev.preventDefault();
      widgetDragMove(tp.clientX, tp.clientY);
    };
    const te = () => {
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', te);
      el.removeEventListener('touchcancel', te);
      widgetDragEnd();
    };
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    el.addEventListener('touchcancel', te);
  };
  useEffect(() => {
    if (!editMode) return undefined;
    const move = (e) => {
      const st = wDragRef.current;
      if (!st || st.touch) return;
      if (widgetDragMove(e.clientX, e.clientY)) e.preventDefault();
    };
    const up = () => {
      if (wDragRef.current && !wDragRef.current.touch) widgetDragEnd();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [editMode]);
  const dragging = !!wDrag;
  useEffect(() => {
    document.documentElement.classList.toggle('widget-drag', dragging);
  }, [dragging]);
  const liveWidgets = wDrag ? wDrag.list : widgets;
  // A widget dragged past the last page opens a new page (saved on release).
  const livePages = Math.max(pageCount, wDrag?.pages || 0);
  const pageWidgetsOf = (p) => liveWidgets.filter((w) => Math.min(w.page || 0, livePages - 1) === p);
  const pageIdxs = search.trim() ? [0] : Array.from({ length: livePages }, (_, i) => i);
  const setWidgets = (next) => saveSettings({ ...savedSettings, widgets: next });
  // Move a widget among the widgets of its own page.
  const moveWidget = (id, dir) => {
    const i = widgets.findIndex((w) => w.id === id);
    if (i < 0) return;
    const pg = widgets[i].page || 0;
    let j = i + dir;
    while (j >= 0 && j < widgets.length && (widgets[j].page || 0) !== pg) j += dir;
    if (j < 0 || j >= widgets.length) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j], next[i]];
    setWidgets(next);
  };
  const addWidget = (type, extra = {}) => {
    const def = WIDGET_TYPES[type];
    const id = def.single ? type : `${type}-${Date.now().toString(36)}`;
    setWidgets([...widgets, { id, type, size: def.size, page: page < pageCount ? page : 0, ...extra }]);
    setShowGallery(false);
  };
  // Calendar / Notes as icons in the app grid (built-in apps).
  const addBuiltinIcon = async (kind) => {
    const id = `hos-${kind}`;
    if (!apps.some((a) => a.id === id)) {
      await fetch('/api/apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, name: builtinName(kind), icon: `builtin:${kind}`, openMode: 'builtin', groupName: 'Home OS', sortOrder: apps.length }),
      }).catch(() => {});
      loadAll();
    }
    setShowGallery(false);
  };
  const amStatus = useAppManager();
  const timerAlerts = useTimerAlerts(true);
  const managerApp = apps.find((a) => a.core === 'apps');
  // Opens AppManager full screen, optionally on one app (?app=) or the update list.
  const [managerQuery, setManagerQuery] = useState('');
  const openAppManager = (opts = {}) => {
    if (!managerApp) {
      if (appManagerUrl) window.open(appManagerUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const q = new URLSearchParams();
    if (opts.app) q.set('app', opts.app);
    if (opts.filter) q.set('filter', opts.filter);
    setManagerQuery(q.toString());
    setEditingApp(null);
    if (openApps.some((a) => a.id === managerApp.id)) {
      setIframeKeys((k) => ({ ...k, [managerApp.id]: (k[managerApp.id] || 0) + 1 }));
      setLoadingApps((prev) => ({ ...prev, [managerApp.id]: true }));
    }
    launchApp(managerApp, true);
  };
  // OmniDrive Pro (core "Files" app), optionally opened on one folder ("/media/Movies/").
  const filesApp = apps.find((a) => a.core === 'files');
  const [filesPath, setFilesPath] = useState('');
  const openFiles = (path = '') => {
    if (!filesApp) return;
    setFilesPath(path);
    setEditingApp(null);
    if (openApps.some((a) => a.id === filesApp.id)) {
      setIframeKeys((k) => ({ ...k, [filesApp.id]: (k[filesApp.id] || 0) + 1 }));
      setLoadingApps((prev) => ({ ...prev, [filesApp.id]: true }));
    }
    launchApp(filesApp, true);
  };
  const renderAppIcon = (app, size) =>
    app.openMode === 'builtin' ? (
      <BuiltinAppIcon kind={app.id.slice(4)} size={size} lang={settings.lang} isLight={isLight} />
    ) : (
      <AppIcon name={app.icon} style={settings.iconStyle} accent={settings.accent} isLight={isLight} size={size} />
    );
  const builtinName = (kind) => (kind === 'notes' ? t.notesApp : kind === 'weather' ? t.weatherApp : kind === 'clock' ? t.clockApp : t.calendarApp);
  const appLabel = (app) => (app.openMode === 'builtin' && app.id.startsWith('hos-') ? builtinName(app.id.slice(4)) : app.name);
  // A GPS position found on one address (e.g. Cloudflare, HTTPS) is shared
  // through the settings, so the LAN address (http, no GPS) shows the same place.
  const shareWeatherFix = (fix) => {
    const cur = savedSettingsRef.current;
    const old = cur.weatherFix;
    const moved = !old || Math.abs(old.lat - fix.lat) > 0.02 || Math.abs(old.lon - fix.lon) > 0.02 || (fix.name && fix.name !== old.name);
    if (moved || Date.now() - (old.at || 0) > 24 * 3600 * 1000) saveSettings({ ...cur, weatherFix: fix });
  };
  const problems = apps.map((a) => ({ app: a, ...(problemOf(a) || {}) })).filter((p) => p.text);

  // Home OS app (name / icon) of a container in the stats.
  const appOfContainer = (c) => apps.find((a) => (a.container && a.container === c.rawName) || (a.containerId && a.containerId === c.id));
  const renderWidget = (w) => {
    // Settings → Widget background: glass (default) or solid black/white like iOS, with a glass rim.
    const solid = settings.widgetBg === 'solid';
    const common = {
      size: w.size,
      glassClass: solid ? `widget-solid ${isLight ? 'widget-solid-light' : ''}` : glassClass,
      surfaceStyle: solid ? undefined : surfaceStyle,
      t,
      isLight,
    };
    switch (w.type) {
      case 'clock':
        return (
          <div className={`h-full flex flex-col ${w.size === 'sm' || w.size === 'xs' ? '' : 'justify-end'}`}>
            <ClockWidget
              settings={settings}
              isLight={isLight}
              size={w.size}
              wide={isDesktop}
              glassClass={common.glassClass}
              surfaceStyle={common.surfaceStyle}
              onFix={shareWeatherFix}
              ready={appsLoaded}
              t={t}
              showWeather={w.variant !== 'plain'}
            />
          </div>
        );
      case 'system':
        return (
          <div className={`@container h-full flex flex-col ${w.size === 'sm' || w.size === 'xs' ? '' : 'justify-end'}`}>
            <SystemBento
              metrics={metrics}
              runningCount={apps.filter((a) => a.state !== 'exited').length}
              isLight={isLight}
              glassClass={common.glassClass}
              surfaceStyle={common.surfaceStyle}
              t={t}
              fluid
              size={w.size}
              onOpen={() => setShowHistory(true)}
            />
          </div>
        );
      case 'search':
        return (
          <div className="h-full flex items-end" data-size={w.size}>
            <label
              className={`${glassClass} flex-1 h-11 px-3.5 flex items-center gap-2.5 transition focus-within:ring-2`}
              style={{ ...surfaceStyle, borderRadius: 'var(--radius-control)', '--tw-ring-color': settings.accent }}
            >
              <Search size={17} className={muted} aria-hidden />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className={`w-full bg-transparent outline-none text-[15px] ${isLight ? 'placeholder:text-slate-400' : 'placeholder:text-slate-500'}`}
              />
              {search && (
                <button onClick={() => setSearch('')} aria-label={t.clear} className={muted}>
                  <X size={16} />
                </button>
              )}
            </label>
          </div>
        );
      case 'status':
        return <StatusWidget {...common} total={apps.length} problems={problems} onOpenApp={launchApp} />;
      case 'calendar':
        return (
          <CalendarWidget
            {...common}
            variant={w.variant || 'date'}
            lang={settings.lang}
            accent={settings.accent}
            use24h={settings.use24h}
            showLunar={settings.calLunar !== false}
            onOpen={editMode ? undefined : () => setBuiltin({ kind: 'calendar' })}
          />
        );
      case 'weather':
        return <WeatherWidget size={w.size} variant={w.variant || 'hourly'} settings={settings} t={t} onFix={shareWeatherFix} ready={appsLoaded} onOpen={editMode ? undefined : () => setBuiltin({ kind: 'weather' })} />;
      case 'updates':
        return (
          <UpdatesWidget
            {...common}
            accent={settings.accent}
            onOpenManager={openAppManager}
            iconFor={(a) => {
              const app = apps.find((x) => x.container === a.name);
              return app ? renderAppIcon(app, 'xs') : <AppIcon name="box" style={settings.iconStyle} accent={settings.accent} isLight={isLight} size="xs" />;
            }}
          />
        );
      case 'timer':
        return (
          <ClockToolsWidget
            {...common}
            size={w.size}
            variant={w.variant || 'timer'}
            onOpen={editMode ? undefined : () => setBuiltin({ kind: 'clock', tab: { timer: 'timers', stopwatch: 'stopwatch', countdown: 'countdown' }[w.variant || 'timer'] })}
          />
        );
      case 'storage':
        return <StorageWidget {...common} lang={settings.lang} onOpen={editMode ? undefined : openFiles} />;
      case 'wol':
        return <WolWidget {...common} accent={settings.accent} />;
      case 'containers':
        return <ContainersWidget {...common} variant={w.variant || 'cpu'} iconFor={(c) => renderAppIcon(appOfContainer(c) || { id: c.id, name: c.name, icon: 'box' }, 'xs')} nameFor={(c) => appOfContainer(c)?.name} />;
      case 'network':
        return <NetworkWidget {...common} />;
      case 'overview':
        return <OverviewWidget {...common} metrics={metrics} runningCount={apps.filter((a) => a.state === 'running').length} onOpen={editMode ? undefined : () => setShowHistory(true)} />;
      case 'uptime':
        return <UptimeWidget {...common} nameFor={(c) => appOfContainer(c)?.name} />;
      case 'bookmarks':
        return <BookmarksWidget {...common} widget={w} editMode={editMode} onEdit={() => setBookmarkEdit(w.id)} />;
      case 'notes':
        return (
          <NotesWidget
            {...common}
            widget={w}
            lang={settings.lang}
            onOpen={(opts) => !editMode && setBuiltin({ kind: 'notes', ...opts })}
            onPatch={(patch) => setWidgets(widgetsOf(savedSettingsRef.current).map((x) => (x.id === w.id ? { ...x, ...patch } : x)))}
          />
        );
      default:
        return null;
    }
  };

  const showLabels = settings.showLabels !== false;
  const navLane =
    settings.navStyle === 'collapsed' && settings.navPosition !== 'center'
      ? settings.navPosition === 'left'
        ? 'nav-lane-left'
        : 'nav-lane-right'
      : '';

  const surfaceStyle = {
    // Tint only (backgroundColor), so the glass sheen from .liquid-glass shows through.
    backgroundColor: isLight
      ? `rgba(255,255,255,${Math.min(0.55, 0.2 + settings.glassOpacity / 100)})`
      : `rgba(255,255,255,${Math.max(0.035, settings.glassOpacity / 100 - 0.02)})`,
    borderColor: isLight ? 'rgba(255, 255, 255, 0.7)' : 'rgba(255, 255, 255, 0.1)',
  };

  if (!authKnown) return null;
  if (!authStatus.authenticated) {
    return <LockScreen onUnlock={loadAll} settings={settings} status={authStatus} iconSrc={appIconUrl(settings)} />;
  }

  const openIds = new Set(openApps.map((a) => a.id));
  const textMain = isLight ? 'text-slate-900' : 'text-slate-50';
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const chip = isLight
    ? 'bg-white/70 border-slate-900/10 hover:bg-white'
    : 'bg-white/[0.06] border-white/10 hover:bg-white/10';

  return (
    <div className={`relative min-h-dvh flex flex-col ${textMain}`}>
      <div className="wallpaper" style={{ background: currentWallpaper }} aria-hidden />

      {/* TOP BAR — transparent over the wallpaper; becomes glass (covering the
          status bar / Dynamic Island area) once the page scrolls. */}
      <header
        className={`sticky top-0 z-30 px-safe [--gutter:16px] border-b transition-[background-color,border-color,backdrop-filter] duration-200 ${
          scrolled
            ? `backdrop-blur-2xl backdrop-saturate-150 ${isLight ? 'bg-[color-mix(in_srgb,var(--base)_82%,transparent)] border-slate-900/8' : 'bg-[color-mix(in_srgb,var(--base)_80%,transparent)] border-white/[0.07]'}`
            : 'border-transparent'
        }`}
        style={{ paddingTop: 'var(--bar-top)', paddingBottom: 10 }}
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={appIconUrl(settings)} alt="" className="w-8 h-8 rounded-[9px] shadow-md" />
            <span className="font-semibold text-[17px] tracking-tight truncate">Home OS</span>
            <ProBadge accent={settings.accent} isLight={isLight} />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                saveSettings({
                  ...settings,
                  routeOverride:
                    settings.routeOverride === 'auto' ? 'lan' : settings.routeOverride === 'lan' ? 'tunnel' : 'auto',
                })
              }
              className={`h-9 pl-2.5 pr-3 rounded-full text-[13px] font-semibold border flex items-center gap-1.5 backdrop-blur-xl transition ${chip}`}
              title={`${t.routingMode}: ${settings.routeOverride === 'auto' ? t.autoMode : t.manual}`}
            >
              {effectiveMode === 'lan' ? (
                <Wifi size={15} style={{ color: 'var(--ok)' }} />
              ) : (
                <Cloud size={15} className="text-sky-400" />
              )}
              <span className={appsDock ? 'hidden min-[400px]:inline' : ''}>{effectiveMode === 'lan' ? t.lanMode : t.tunnelMode}</span>
              {settings.routeOverride !== 'auto' && (
                <span className={`text-[11px] font-medium ${muted}`}>{t.manual}</span>
              )}
            </button>

            {appsDock && (
              <NavMenu
                chip={chip}
                isLight={isLight}
                t={t}
                items={[
                  { key: 'running', label: t.running, badge: openApps.length || null, onClick: () => navTo('running') },
                  { key: 'discover', label: t.discover, badge: discovered.length || null, onClick: () => navTo('discover') },
                  { key: 'settings', label: t.settings, onClick: () => navTo('settings') },
                ]}
              />
            )}
            {editMode ? (
              <button
                onClick={() => setEditMode(false)}
                className="h-9 px-4 rounded-full text-[13px] font-semibold text-white shadow-md"
                style={{ backgroundColor: settings.accent }}
              >
                {t.done}
              </button>
            ) : (
              <button
                onClick={() => setEditMode(true)}
                className={`w-9 h-9 rounded-full border flex items-center justify-center backdrop-blur-xl transition ${chip}`}
                title={t.editLayout}
                aria-label={t.editLayout}
              >
                <Pencil size={16} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* HOME SCREEN */}
      <main className={`relative z-10 flex-1 max-w-5xl w-full mx-auto px-safe ${navLane} pt-3`} style={{ paddingBottom: 'calc(var(--dock-space) + 92px)' }}>
        {/* PAGES — swipe sideways between home-screen pages (scroll snap) */}
        <div
          ref={pagerRef}
          className="home-pager"
          onScroll={onPagerScroll}
          data-pager
        >
          {pageIdxs.map((p) => {
            const pageWidgets = search.trim() ? (p === 0 ? widgets : []) : pageWidgetsOf(p);
            const pageApps = search.trim() ? (p === 0 ? filteredApps : []) : filteredApps.filter((a) => pageOf(a) === p);
            return (
              <section
                key={p}
                className="home-page"
                data-page={p}
                aria-label={t.pageN.replace('{n}', p + 1)}
              >
              {/* WIDGETS — 2 columns on phones, 4 on wide screens */}
              {(pageWidgets.length > 0 || editMode) && (
                <div data-widgets-block className={`grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-5 md:gap-x-6 items-start ${editMode ? 'gap-y-6' : ''}`}>
                  {pageWidgets.map((w, i) => (
                    <WidgetFrame
                      key={w.id}
                      widget={w}
                      label={t[`widget_${w.type}`]}
                      span={WIDGET_SPAN[w.size]}
                      editMode={editMode}
                      selected={selWidget === w.id}
                      first={i === 0}
                      last={i === pageWidgets.length - 1}
                      onRemove={() => { setSelWidget(null); setWidgets(widgets.filter((x) => x.id !== w.id)); }}
                      onMove={(dir) => moveWidget(w.id, dir)}
                      onDragStart={(e) => startWidgetDrag(e, w)}
                      lifted={wDrag?.id === w.id}
                      pageLabel={pageCount > 1 ? t.pageN.replace('{n}', (w.page || 0) + 1) : ''}
                      onPage={pageCount > 1 ? () => setWidgets(widgets.map((x) => (x.id === w.id ? { ...x, page: ((x.page || 0) + 1) % pageCount } : x))) : undefined}
                      onResize={(size) => setWidgets(widgets.map((x) => (x.id === w.id ? { ...x, size } : x)))}
                      onVariant={(variant) => setWidgets(widgets.map((x) => (x.id === w.id ? { ...x, variant } : x)))}
                      onConfigure={w.type === 'notes' ? () => setNotePick(w.id) : w.type === 'bookmarks' ? () => setBookmarkEdit(w.id) : undefined}
                      configureLabel={w.type === 'bookmarks' ? t.bookmarksEdit : undefined}
                      t={t}
                      isLight={isLight}
                    >
                      {renderWidget(w)}
                    </WidgetFrame>
                  ))}
                  {editMode && (
                    <button
                      onClick={() => setShowGallery(true)}
                      className={`col-span-2 md:col-span-4 h-12 flex items-center justify-center gap-2 text-[14px] font-semibold border-2 border-dashed transition ${
                        isLight ? 'border-slate-900/15 hover:bg-white/40' : 'border-white/20 hover:bg-white/5'
                      }`}
                      style={{ borderRadius: 'var(--radius-control)', color: settings.accent }}
                    >
                      <Plus size={17} />
                      {t.addWidget}
                    </button>
                  )}
                </div>
              )}

              {editMode && p === 0 && (
                <p className={`mt-4 text-[13px] ${muted}`}>{t.editHint}</p>
              )}

              {/* APP GRID */}
              {!appsLoaded || (p > 0 && pageApps.length === 0 && !editMode) ? null : apps.length === 0 ? (
                <div className={`${glassClass} mt-6 px-6 py-10 text-center`} style={surfaceStyle}>
                  <div className="text-[17px] font-semibold">{t.noAppsTitle}</div>
                  <p className={`mt-1.5 text-[14px] max-w-xs mx-auto ${muted}`}>{t.noAppsDesc}</p>
                  <button
                    onClick={() => setShowDiscovery(true)}
                    className="mt-5 h-10 px-5 rounded-full text-[14px] font-semibold text-white"
                    style={{ backgroundColor: settings.accent }}
                  >
                    {t.addApps}
                  </button>
                </div>
              ) : pageApps.length === 0 && search.trim() ? (
                <p className={`mt-8 text-center text-[14px] ${muted}`}>{t.noResults.replace('{q}', search.trim())}</p>
              ) : (
                <div
                  // No gap above the icons on a page without widgets: they start where widgets would.
                  className={`${pageWidgets.length > 0 || editMode ? 'mt-6' : 'mt-0'} grid gap-x-3 gap-y-6`}
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                >
                  {pageApps.map((app, index) => {
                    if (foldersActive && folders.has((app.groupName || '').trim())) {
                      const g = app.groupName.trim();
                      const list = folders.get(g);
                      if (list[0].id !== app.id) return null;
                      return (
                        <FolderTile
                          key={`folder-${g}`}
                          name={g}
                          apps={list}
                          settings={settings}
                          isLight={isLight}
                          size={homeIconSize}
                          showLabel={showLabels}
                          alert={list.some((a) => problemOf(a))}
                          onOpen={() => setOpenFolder(g)}
                          t={t}
                        />
                      );
                    }
                    const stopped = app.state === 'exited' || app.state === 'dead';
                    const appHealth = appHealthMap[app.id];
                    const down = !stopped && appHealth?.status === 'down';
                    const problem = stopped ? t.stopped : down ? t.notResponding : '';
                    const isOpen = openIds.has(app.id);
                    const wide = app.tileSize === '2x1' && cols >= 2;
                    const host = hostOf(app.localUrl || app.tunnelUrl);
                    const lifted = drag?.id === app.id;
                    const am = amAppOf(amStatus, app);
                    const updateBadge = !problem && am?.hasUpdate && (
                      <UpdateDot
                        title={`${t.amUpdateAvailable}${am.remoteVersion ? `: ${am.remoteVersion}` : ''}`}
                        isLight={isLight}
                        name={am.name}
                        onClick={editMode ? undefined : () => setUpdateFor(app.id)}
                      />
                    );

                    // AppManager is a core app: it can't be removed from the home screen.
                    const removeBadge = editMode && isAdmin && !app.core && (
                      <button
                        data-no-drag
                        onClick={(e) => {
                          e.stopPropagation();
                          removeApp(app.id);
                        }}
                        aria-label={`${t.remove} ${appLabel(app)}`}
                        className="absolute -top-2 -left-2 z-10 w-[22px] h-[22px] rounded-full bg-slate-600/95 text-white flex items-center justify-center shadow-md ring-1 ring-white/25 backdrop-blur"
                      >
                        <X size={12} strokeWidth={3.2} />
                      </button>
                    );

                    return (
                      <div
                        key={app.id}
                        data-app-id={app.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (suppressClick.current) return;
                          if (longPress.current === 'fired') {
                            longPress.current = null;
                            return;
                          }
                          launchApp(app);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            launchApp(app);
                          }
                        }}
                        onPointerDown={(e) => {
                          if (editMode) onTilePointerDown(e, app);
                          else startLongPress();
                        }}
                        onPointerUp={cancelLongPress}
                        onPointerLeave={cancelLongPress}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setEditMode(true);
                        }}
                        aria-label={`${appLabel(app)}${problem ? ` (${problem})` : ''}`}
                        className={`relative select-none outline-none transition-[opacity,transform] duration-150 ${
                          wide ? 'col-span-2' : ''
                        } ${editMode && !lifted ? 'animate-jiggle' : ''} ${lifted ? 'opacity-25' : ''} ${
                          editMode ? 'cursor-grab' : 'cursor-pointer active:scale-[0.92]'
                        }`}
                        style={editMode ? { touchAction: 'none', WebkitTouchCallout: 'none' } : { WebkitTouchCallout: 'none' }}
                      >
                        {wide ? (
                          <div className={`${glassClass} relative h-full flex items-center gap-3 p-3 text-left`} style={surfaceStyle}>
                            {removeBadge}
                            <span className="relative shrink-0">
                              {renderAppIcon(app, homeIconSize)}
                              {problem && <StoppedDot isLight={isLight} title={problem} warn={down} />}
                              {updateBadge}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] font-semibold truncate">{appLabel(app)}</span>
                              <span className={`block text-[13px] truncate ${muted}`}>
                                {problem ||
                                  (appHealth?.status === 'up' && appHealth.latencyMs != null
                                    ? `${host} · ${appHealth.latencyMs} ms`
                                    : host || app.groupName)}
                              </span>
                              <span className={`block text-[12px] truncate ${muted} opacity-80`}>{app.groupName}</span>
                            </span>
                            {isOpen && (
                              <span className="absolute bottom-2 right-3 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: settings.accent }} aria-hidden />
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-1.5">
                            <span className="relative">
                              {renderAppIcon(app, homeIconSize)}
                              {removeBadge}
                              {problem && <StoppedDot isLight={isLight} title={problem} warn={down} />}
                              {updateBadge}
                            </span>
                            {showLabels && (
                              <span
                                className={`text-[12.5px] leading-[1.2] font-medium text-center -mx-1.5 w-[calc(100%+12px)] line-clamp-2 break-words ${
                                  stopped ? muted : ''
                                }`}
                                style={!isLight ? { textShadow: '0 1px 6px rgba(0,0,0,0.45)' } : undefined}
                              >
                                {appLabel(app)}
                              </span>
                            )}
                            {isOpen && (
                              <span className="w-1 h-1 rounded-full -mt-0.5" style={{ backgroundColor: settings.accent }} aria-hidden />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {editMode && (
                    <button
                      onClick={() => setShowDiscovery(true)}
                      className="flex flex-col items-center gap-1.5"
                      aria-label={t.addApps}
                    >
                      <span
                        className={`w-[60px] h-[60px] sm:w-16 sm:h-16 ios-squircle border-2 border-dashed flex items-center justify-center ${
                          isLight ? 'border-slate-400/60 text-slate-500' : 'border-white/25 text-slate-300'
                        }`}
                        style={{ boxShadow: 'none' }}
                      >
                        <Plus size={24} />
                      </span>
                      <span className={`text-[12.5px] font-medium ${muted}`}>{t.addApps}</span>
                    </button>
                  )}
                </div>
              )}
                {editMode && p > 0 && pageWidgets.length === 0 && pageApps.length === 0 && (
                  <button
                    onClick={() => removePage(p)}
                    className="mt-6 w-full h-12 flex items-center justify-center gap-2 text-[14px] font-semibold border-2 border-dashed"
                    style={{ borderRadius: 'var(--radius-control)', color: 'var(--bad)', borderColor: 'color-mix(in srgb, var(--bad) 40%, transparent)' }}
                  >
                    <Trash2 size={16} />
                    {t.removePage}
                  </button>
                )}
              </section>
            );
          })}
          {editMode && !search.trim() && livePages < MAX_PAGES && (
            <section className="home-page" data-page="new">
              <button
                onClick={addPage}
                className={`w-full min-h-[240px] flex flex-col items-center justify-center gap-2 text-[15px] font-semibold border-2 border-dashed ${isLight ? 'border-slate-900/15' : 'border-white/20'}`}
                style={{ borderRadius: 'var(--radius-card)', color: settings.accent }}
              >
                <Plus size={26} />
                {t.addPage}
                <span className={`text-[12.5px] font-normal max-w-[16rem] text-center ${muted}`}>{t.addPageHelp}</span>
              </button>
            </section>
          )}
        </div>
      </main>

      {/* Widget being dragged follows the finger */}
      {wDrag &&
        (() => {
          const w = widgets.find((x) => x.id === wDrag.id);
          if (!w) return null;
          return (
            <div
              className="fixed z-50 pointer-events-none"
              style={{ left: wDrag.x - wDrag.offX, top: wDrag.y - wDrag.offY, width: wDrag.w, height: wDrag.h - 20, transform: 'scale(1.04)', filter: 'drop-shadow(0 18px 28px rgba(0,0,0,0.45))' }}
              aria-hidden
            >
              {renderWidget(w)}
            </div>
          );
        })()}

      {/* Icon being dragged follows the finger */}
      {drag &&
        (() => {
          const app = apps.find((a) => a.id === drag.id);
          if (!app) return null;
          const wide = app.tileSize === '2x1' && cols >= 2;
          return (
            <div
              className="fixed z-50 pointer-events-none"
              style={{
                left: drag.x - drag.offX,
                top: drag.y - drag.offY,
                width: drag.w,
                transform: 'scale(1.08)',
                filter: 'drop-shadow(0 18px 28px rgba(0,0,0,0.45))',
              }}
              aria-hidden
            >
              {wide ? (
                <div className={`${glassClass} flex items-center gap-3 p-3`} style={surfaceStyle}>
                  {renderAppIcon(app, homeIconSize)}
                  <span className="text-[15px] font-semibold truncate">{appLabel(app)}</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  {renderAppIcon(app, homeIconSize)}
                  <span className="text-[12.5px] font-medium text-center line-clamp-2">{appLabel(app)}</span>
                </div>
              )}
            </div>
          );
        })()}

      {/* SEARCH pill above the dock: turns into page dots while swiping */}
      <SearchPill
        pageCount={pageCount}
        page={page}
        showDots={swiping || editMode}
        onSearch={() => setShowSpotlight(true)}
        onPage={goPage}
        isLight={isLight}
        t={t}
        // In edit mode only the page dots show (no Search), like iOS — the jiggling icons
        // made the auto-hide flicker.
        hidden={sheetOpen || showSpotlight || !!activeAppId || search.trim() !== '' || (editMode && pageCount < 2)}
      />
      {showSpotlight && (
        <Spotlight
          engine={searchEngineOf(settings)}
          apps={apps}
          recentIds={recentIds}
          renderIcon={renderAppIcon}
          appLabel={appLabel}
          lang={settings.lang}
          isLight={isLight}
          t={t}
          onClose={() => setShowSpotlight(false)}
          onLaunch={(a) => {
            setShowSpotlight(false);
            launchApp(a, true);
          }}
          onOpenNote={(id) => {
            setShowSpotlight(false);
            setBuiltin({ kind: 'notes', noteId: id });
          }}
          onOpenCalendar={() => {
            setShowSpotlight(false);
            setBuiltin({ kind: 'calendar' });
          }}
        />
      )}

      {appsDock ? (
        !sheetOpen && (
          <AppDock
            apps={(dockHover ? dockWith(dockIds, dockHover.id, dockHover.index) : drag && dragStart.current?.fromDock ? dockIds.filter((x) => x !== drag.id) : dockIds)
              .map((id) => apps.find((x) => x.id === id))
              .filter(Boolean)}
            editMode={editMode}
            dropping={dockHover?.id}
            onDragStart={(e, a) => onTilePointerDown(e, a, true)}
            onRemove={(a) => saveSettings({ ...savedSettingsRef.current, dockApps: dockIds.filter((x) => x !== a.id), navContent: 'apps' })}
            t={t}
            renderIcon={renderAppIcon}
            appLabel={appLabel}
            badgeOf={(a) => {
              const pr = problemOf(a);
              if (pr) return <StoppedDot isLight={isLight} title={pr.text} warn={pr.warn} />;
              const am = amAppOf(amStatus, a);
              return am?.hasUpdate ? <UpdateDot title={t.amUpdateAvailable} isLight={isLight} name={am.name} onClick={editMode ? undefined : () => setUpdateFor(a.id)} /> : null;
            }}
            onLaunch={(a) => launchApp(a, true)}
            onLongPress={() => setEditMode(true)}
            isLight={isLight}
            glassClass={glassClass}
            surfaceStyle={surfaceStyle}
            label={t.navigation}
          />
        )
      ) : (
        // NAVIGATION — the tab bar, or one floating button (collapsed)
        <QuickNav
          label={t.navigation}
          mode={settings.navStyle === 'collapsed' ? 'collapsed' : 'expanded'}
          position={settings.navPosition || 'center'}
          glassClass={glassClass}
          surfaceStyle={surfaceStyle}
          accent={settings.accent}
          isLight={isLight}
          raised={dockRaised}
          items={[
            { key: 'home', icon: <Home size={19} />, label: t.home, active: dockTab === 'home', onClick: () => navTo('home') },
            { key: 'running', icon: <Layers size={19} />, label: t.running, badge: openApps.length || null, active: dockTab === 'running', onClick: () => navTo('running') },
            { key: 'discover', icon: <Plus size={20} />, label: t.discover, badge: discovered.length || null, active: dockTab === 'discover', onClick: () => navTo('discover') },
            { key: 'settings', icon: <Settings size={19} />, label: t.settings, active: dockTab === 'settings', onClick: () => navTo('settings') },
          ]}
        />
      )}

      {/* RUNNING APPS SHEET */}
      {showSwitcher && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setShowSwitcher(false)}
        >
          <div
            role="dialog"
            aria-label={t.running}
            onClick={(e) => e.stopPropagation()}
            className={`animate-sheet w-full max-w-md r-sheet border p-2 shadow-2xl ${
              isLight ? 'bg-white/95 border-slate-900/10' : 'bg-[#151a2a]/95 border-white/10'
            }`}
            style={{ marginBottom: 'var(--dock-space)' }}
          >
            {(() => {
              const runningIds = new Set(openApps.map((a) => a.id));
              const recent = recentIds
                .filter((id) => !runningIds.has(id))
                .map((id) => apps.find((a) => a.id === id))
                .filter(Boolean);
              const row = (app, running) => (
                <li key={app.id} className="flex items-center gap-1 r-tile pr-1">
                  <button
                    onClick={() => (running ? (setActiveAppId(app.id), setShowSwitcher(false)) : launchApp(app))}
                    className={`flex items-center gap-3 flex-1 min-w-0 text-left p-2 r-tile ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/5'}`}
                  >
                    {renderAppIcon(app, 'sm')}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium truncate">{appLabel(app)}</span>
                      <span className={`block text-[12.5px] truncate ${muted}`}>
                        {running ? hostOf(app.localUrl) : app.openMode === 'direct' ? t.recentOpensTab : hostOf(app.localUrl)}
                      </span>
                    </span>
                    {running && (
                      <span className="shrink-0 text-[11px] font-semibold px-2 h-5 rounded-full flex items-center" style={{ color: settings.accent, backgroundColor: `color-mix(in srgb, ${settings.accent} 15%, transparent)` }}>
                        {t.runningBadge}
                      </span>
                    )}
                  </button>
                  {running && (
                    <button
                      onClick={() => closeRunningApp(app.id)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center ${muted}`}
                      aria-label={`${t.closeApp} ${app.name}`}
                    >
                      <X size={17} />
                    </button>
                  )}
                </li>
              );
              const heading = (text, action) => (
                <div className="flex items-center justify-between px-3 pt-3 pb-1">
                  <span className={`text-[12px] font-semibold uppercase tracking-wide ${muted}`}>{text}</span>
                  {action}
                </div>
              );
              return (
                <>
                  <div className="flex items-center justify-between px-3 pt-2 pb-1">
                    <span className="font-semibold text-[16px]">{t.running}</span>
                    <button
                      onClick={() => setShowSwitcher(false)}
                      className={`w-8 h-8 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
                      aria-label={t.closeApp}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="max-h-[60dvh] overflow-y-auto">
                    {openApps.length > 0 && (
                      <>
                        {heading(
                          t.runningNow,
                          openApps.length > 1 && (
                            <button
                              onClick={() => {
                                setOpenApps([]);
                                setActiveAppId(null);
                              }}
                              className="text-[13px] font-medium"
                              style={{ color: 'var(--bad)' }}
                            >
                              {t.closeAll}
                            </button>
                          )
                        )}
                        <ul className="py-1">{openApps.map((app) => row(app, true))}</ul>
                      </>
                    )}
                    {recent.length > 0 && (
                      <>
                        {heading(
                          t.recentApps,
                          <button onClick={clearRecent} className="text-[13px] font-medium" style={{ color: settings.accent }}>
                            {t.clearRecent}
                          </button>
                        )}
                        <ul className="py-1">{recent.map((app) => row(app, false))}</ul>
                      </>
                    )}
                    {openApps.length === 0 && recent.length === 0 && (
                      <div className={`px-3 py-8 text-center text-[14px] ${muted}`}>{t.noRecentApps}</div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* IN-APP VIEWER */}
      {openApps.map((app) => {
        const isVisible = app.id === activeAppId;
        const loading = loadingApps[app.id];
        // Core apps open seamlessly: no Home OS bar.
        // AppManager: its own header shows "‹ Home OS" (embed mode), follows the Home OS
        // theme and accent, and pads the status bar itself (iOS gives the frame the same
        // safe area), so Home OS adds no top padding (it would count twice).
        // OmniDrive: its page has no safe-area padding, so Home OS keeps the status bar
        // area in OmniDrive's own colour. newer OmniDrive versions show a round back button in its
        // header (replacing its logo); for older versions Home OS adds a floating one.
        if (app.core === 'ha') {
          return (
            <HomeAssistantViewer
              key={app.id}
              app={app}
              visible={isVisible}
              frameKey={iframeKeys[app.id] || 0}
              loading={loading}
              onLoaded={() => setLoadingApps((prev) => ({ ...prev, [app.id]: false }))}
              onClose={() => setActiveAppId(null)}
              onSettings={() => {
                setActiveAppId(null);
                openSettingsPage('homeassistant');
              }}
              icon={renderAppIcon(app, 'xl')}
              t={t}
              mode={effectiveMode}
              isLight={isLight}
            />
          );
        }
        if (app.core === 'apps' || app.core === 'files' || app.core === 'system' || app.core === 'backup') {
          // Ubuntu Update and Backup Manager behave like AppManager: embed mode, own header + safe area.
          const isManager = app.core === 'apps' || app.core === 'system' || app.core === 'backup';
          const q = new URLSearchParams({ embed: 'homeos', theme: isLight ? 'light' : 'dark', accent: settings.accent, lang: settings.lang });
          const ssoSrc = app.core === 'system'
            ? `/api/ubuntuupdate/sso?${new URLSearchParams({ app: app.id, next: `/?${q.toString()}` })}`
            : app.core === 'backup'
            ? `/api/backupmanager/sso?${new URLSearchParams({ app: app.id, next: `/?${q.toString()}` })}`
            : isManager
            ? `/api/appmanager/sso?${new URLSearchParams({ app: app.id, next: `/?${q.toString()}${managerQuery ? `&${managerQuery}` : ''}` })}`
            : `/api/omnidrive/sso?${new URLSearchParams({ app: app.id, next: filesPath ? filesPath.split('/').map(encodeURIComponent).join('/') : '/' })}`;
          // A one-time sign-in ticket is an administrator action. Other accounts open the
          // app through the proxy and sign in to it themselves.
          const src = isAdmin ? ssoSrc : `/proxy/${app.id}/`;
          const showBack = !embedReady[app.id] && (!isManager || !loading);
          return (
            <div
              key={app.id}
              data-core-viewer={app.core}
              className={`fixed inset-0 z-40 flex-col ${isVisible ? 'flex animate-app-open' : 'hidden'}`}
              style={{ background: isManager ? 'var(--base)' : FILES_BG, paddingTop: isManager ? 0 : 'var(--safe-top)' }}
              aria-hidden={!isVisible}
            >
              <div className="relative flex-1">
                <iframe
                  key={iframeKeys[app.id] || 0}
                  data-app-frame={app.id}
                  src={src}
                  title={appLabel(app)}
                  onLoad={(e) => {
                    hideFrameScrollbars(e.currentTarget);
                    setLoadingApps((prev) => ({ ...prev, [app.id]: false }));
                    // Newer OmniDrive Pro versions draw its own round "back to Home OS" button in its header
                    // when it runs inside Home OS (html.in-homeos, same origin through the proxy);
                    // its login page and older versions don't, so keep ours for those.
                    if (!isManager) {
                      let own = false;
                      try {
                        own = !!e.currentTarget.contentDocument?.documentElement.classList.contains('in-homeos');
                      } catch {
                        own = false;
                      }
                      setEmbedReady((r) => ({ ...r, [app.id]: own }));
                    }
                  }}
                  allow="clipboard-read; clipboard-write; fullscreen; autoplay"
                  className="absolute inset-0 w-full h-full border-0"
                  style={{ background: isManager ? 'var(--base)' : FILES_BG }}
                />
                {loading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--base)]">
                    <div className="animate-soft-pulse">{renderAppIcon(app, 'xl')}</div>
                    <div className="text-[14px] text-slate-400">{t.loadingApp.replace('{name}', appLabel(app))}</div>
                  </div>
                )}
                {amStatus?.configured && (
                  <AppUpdateBar app={app} t={t} accent={settings.accent} isLight={isLight} position="bottom" onlyActive={isManager} onUpdated={() => reloadApp(app.id)} />
                )}
                {/* OmniDrive, or an older AppManager without embed mode: a way back home. */}
                {showBack && (
                  <button
                    onClick={() => setActiveAppId(null)}
                    aria-label={t.backHome}
                    data-core-back
                    className="absolute left-3 z-10 w-11 h-11 rounded-full border border-white/20 bg-slate-900/70 backdrop-blur-xl flex items-center justify-center text-white shadow-lg shadow-black/40"
                    style={{ bottom: 'calc(var(--nav-bottom) + 4px)' }}
                  >
                    <Home size={19} />
                  </button>
                )}
              </div>
            </div>
          );
        }
        return (
          <div
            key={app.id}
            className={`fixed inset-0 z-40 flex-col bg-[var(--base)] text-slate-100 ${isVisible ? 'flex animate-app-open' : 'hidden'}`}
            aria-hidden={!isVisible}
          >
            <div
              className="flex items-center gap-2 px-safe [--gutter:8px] pb-2 bg-[var(--base)] border-b border-white/[0.08]"
              style={{ paddingTop: 'calc(var(--bar-top) - 4px)' }}
            >
              <button
                onClick={() => setActiveAppId(null)}
                className="h-9 pl-1.5 pr-3 rounded-full flex items-center gap-0.5 text-[15px] font-medium hover:bg-white/5"
                style={{ color: settings.accent }}
              >
                <ChevronLeft size={22} />
                {t.backHome}
              </button>
              <div className="flex-1 min-w-0 text-center leading-tight">
                <div className="text-[15px] font-semibold truncate">{app.name}</div>
                <div className="text-[11.5px] text-slate-400 truncate">{hostOf(resolveDirectURL(app))}</div>
              </div>
              <div className="flex items-center">
                <ViewerBtn onClick={() => reloadApp(app.id)} label={t.reload}>
                  <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
                </ViewerBtn>
                <ViewerBtn href={resolveDirectURL(app)} label={t.openExternal}>
                  <ExternalLink size={17} />
                </ViewerBtn>
                <ViewerBtn onClick={() => closeRunningApp(app.id)} label={t.closeApp}>
                  <X size={19} />
                </ViewerBtn>
              </div>
            </div>
            <div className="relative flex-1">
              {amStatus?.configured && <AppUpdateBar app={app} t={t} accent={settings.accent} isLight={false} onUpdated={() => reloadApp(app.id)} />}
              <iframe
                key={iframeKeys[app.id] || 0}
                data-app-frame={app.id}
                src={`/proxy/${app.id}/`}
                title={app.name}
                onLoad={(e) => {
                  hideFrameScrollbars(e.currentTarget);
                  setLoadingApps((prev) => ({ ...prev, [app.id]: false }));
                }}
                allow="clipboard-read; clipboard-write; fullscreen; autoplay"
                className="absolute inset-0 w-full h-full border-0 bg-[var(--base)]"
              />
              {loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--base)]">
                  <div className="animate-soft-pulse">
                    <AppIcon name={app.icon} style={settings.iconStyle} accent={settings.accent} size="xl" />
                  </div>
                  <div className="text-[14px] text-slate-400">{t.loadingApp.replace('{name}', app.name)}</div>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {showSettings && (
        <SettingsView
          initialPage={settingsPage}
          apps={apps}
          renderAppIcon={renderAppIcon}
          appLabel={appLabel}
          settings={savedSettings}
          onSave={commitSettings}
          onDraftChange={setDraftSettings}
          onClose={() => {
            setDraftSettings(null);
            setShowSettings(false);
            setSettingsPage('root');
            const go = pendingNav.current;
            pendingNav.current = null;
            go?.();
          }}
          closeSignal={settingsCloseSignal}
          onEditWidgets={() => {
            setDraftSettings(null);
            setShowSettings(false);
            setEditMode(true);
            window.scrollTo({ top: 0 });
          }}
          onCancelClose={() => {
            pendingNav.current = null;
          }}
          docked={dockRaised}
          health={health}
          network={network}
          authStatus={authStatus}
          onRefreshAll={loadAll}
          onLock={async () => {
            await fetch('/api/auth/lock', { method: 'POST' });
            setDraftSettings(null);
            setShowSettings(false);
            loadAll();
          }}
          onSignOut={async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            setDraftSettings(null);
            setShowSettings(false);
            loadAll();
          }}
        />
      )}

      {updateFor && apps.find((a) => a.id === updateFor) && (
        <AppUpdateSheet
          app={apps.find((a) => a.id === updateFor)}
          icon={renderAppIcon(apps.find((a) => a.id === updateFor), 'md')}
          label={appLabel(apps.find((a) => a.id === updateFor))}
          t={t}
          accent={settings.accent}
          isLight={isLight}
          onClose={() => setUpdateFor(null)}
          onOpenManager={(o) => {
            setUpdateFor(null);
            openAppManager(o);
          }}
        />
      )}
      {showGallery && (
        <WidgetGallery
          widgets={widgets}
          onAdd={addWidget}
          onAddIcon={addBuiltinIcon}
          iconsAdded={{ calendar: apps.some((a) => a.id === 'hos-calendar'), notes: apps.some((a) => a.id === 'hos-notes'), weather: apps.some((a) => a.id === 'hos-weather'), clock: apps.some((a) => a.id === 'hos-clock') }}
          renderIcon={(kind) => <BuiltinAppIcon kind={kind} size="md" lang={settings.lang} isLight={isLight} />}
          onClose={() => setShowGallery(false)}
          t={t}
          isLight={isLight}
          accent={settings.accent}
        />
      )}

      {builtin?.kind === 'calendar' && (
        <CalendarApp
          wallpaper={currentWallpaper}
          onClose={() => setBuiltin(null)}
          t={t}
          lang={settings.lang}
          isLight={isLight}
          accent={settings.accent}
          use24h={settings.use24h}
          showLunar={settings.calLunar !== false}
          onToggleLunar={() => saveSettings({ ...savedSettingsRef.current, calLunar: settings.calLunar === false })}
        />
      )}
      {bookmarkEdit && widgets.find((x) => x.id === bookmarkEdit) && (
        <BookmarksEditor
          widget={widgets.find((x) => x.id === bookmarkEdit)}
          onSave={(patch) => {
            setWidgets(widgetsOf(savedSettingsRef.current).map((x) => (x.id === bookmarkEdit ? { ...x, ...patch } : x)));
            setBookmarkEdit(null);
          }}
          onClose={() => setBookmarkEdit(null)}
          t={t}
          isLight={isLight}
          accent={settings.accent}
        />
      )}
      {notePick && widgets.find((x) => x.id === notePick) && (
        <NotePicker
          widget={widgets.find((x) => x.id === notePick)}
          t={t}
          lang={settings.lang}
          isLight={isLight}
          onClose={() => setNotePick(null)}
          onPick={(noteId) => setWidgets(widgets.map((x) => (x.id === notePick ? { ...x, noteId, text: undefined } : x)))}
        />
      )}
      {builtin?.kind === 'clock' && <ClockApp initialTab={builtin.tab} wallpaper={currentWallpaper} onClose={() => setBuiltin(null)} lang={settings.lang} use24h={!!settings.use24h} />}
      <TimerAlert timer={timerAlerts.done} onDismiss={timerAlerts.dismiss} lang={settings.lang} />
      {builtin?.kind === 'weather' && <WeatherApp settings={settings} onSettings={saveSettings} onClose={() => setBuiltin(null)} onFix={shareWeatherFix} />}
      {builtin?.kind === 'notes' && <NotesApp wallpaper={currentWallpaper} onClose={() => setBuiltin(null)} t={t} lang={settings.lang} isLight={isLight} initial={builtin} />}

      {showHistory && (
        <HistorySheet onClose={() => setShowHistory(false)} accent={settings.accent} isLight={isLight} t={t} lang={settings.lang} />
      )}

      {openFolder && folders.get(openFolder) && (
        <FolderSheet
          name={openFolder}
          apps={folders.get(openFolder)}
          settings={settings}
          isLight={isLight}
          t={t}
          onClose={() => setOpenFolder(null)}
          onLaunch={(a) => {
            setOpenFolder(null);
            launchApp(a);
          }}
          renderBadge={(a) => {
            const pr = problemOf(a);
            return pr ? <StoppedDot isLight={isLight} title={pr.text} warn={pr.warn} /> : null;
          }}
        />
      )}

      {editingApp && (
        <EditAppSheet
          app={editingApp}
          health={appHealthMap[editingApp.id]}
          appManagerUrl={appManagerUrl}
          onOpenManager={openAppManager}
          onSave={saveApp}
          onRemove={editingApp.core ? null : () => removeApp(editingApp.id)}
          page={pageOf(editingApp)}
          pageCount={pageCount}
          onMovePage={(p) => {
            moveAppToPage(editingApp.id, p);
            setEditingApp(null);
            setTimeout(() => goPage(p), 80);
          }}
          onClose={() => setEditingApp(null)}
          settings={settings}
          t={t}
          isLight={isLight}
        />
      )}

      {showDiscovery && (
        <DiscoveryModal
          discovered={discovered}
          onPin={pinApp}
          onRefresh={loadAll}
          onClose={() => setShowDiscovery(false)}
          docked={dockRaised}
          settings={settings}
          t={t}
          isLight={isLight}
        />
      )}
    </div>
  );
}

function StoppedDot({ isLight, title, warn }) {
  return (
    <span
      className="absolute -top-1 -right-1 w-4 h-4 rounded-full border-2"
      style={{ backgroundColor: warn ? 'var(--warn)' : 'var(--bad)', borderColor: isLight ? '#fff' : 'var(--base)' }}
      title={title}
      role="img"
      aria-label={title}
    />
  );
}

// Blue "update available" dot on an icon. Tapping it opens the update sheet (update without
// opening AppManager); while an update runs it spins.
function UpdateDot({ title, isLight, name, onClick }) {
  const u = useAppUpdate(name);
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`absolute -top-1.5 -right-1.5 z-10 w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center text-white ${
        onClick ? "before:content-[''] before:absolute before:-inset-2.5" : ''
      }`}
      style={{ backgroundColor: u.error ? 'var(--bad)' : '#0a84ff', borderColor: isLight ? '#fff' : 'var(--base)' }}
      title={title}
      role={onClick ? undefined : 'img'}
      aria-label={title}
      data-update-badge
      data-no-drag
      onPointerDown={onClick ? (e) => e.stopPropagation() : undefined}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              e.preventDefault();
              onClick();
            }
          : undefined
      }
    >
      {u.busy ? (
        <svg width="10" height="10" viewBox="0 0 10 10" className="animate-spin" aria-hidden>
          <path d="M5 1.2A3.8 3.8 0 1 1 1.2 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      ) : (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M5 8.5V1.8M2 4.6 5 1.6l3 3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </Tag>
  );
}

function ViewerBtn({ onClick, href, label, children }) {
  const cls = 'w-10 h-10 rounded-full flex items-center justify-center text-slate-300 hover:bg-white/5 hover:text-white';
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls} title={label} aria-label={label}>
        {children}
      </a>
    );
  }
  return (
    <button onClick={onClick} className={cls} title={label} aria-label={label}>
      {children}
    </button>
  );
}

