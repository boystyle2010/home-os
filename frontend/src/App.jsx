import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cloud,
  Edit3,
  ExternalLink,
  Home,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { DEFAULT_SETTINGS, UI_STYLES, WALLPAPERS } from './constants';
import { translations } from './i18n';
import AppIcon from './components/AppIcon';
import ClockWidget from './components/ClockWidget';
import DiscoveryModal from './components/DiscoveryModal';
import LockScreen from './components/LockScreen';
import SettingsView from './components/SettingsView';
import SystemBento from './components/SystemBento';

export default function App() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [apps, setApps] = useState([]);
  const [discovered, setDiscovered] = useState([]);
  const [network, setNetwork] = useState({ mode: 'lan' });
  const [health, setHealth] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [authStatus, setAuthStatus] = useState({ pinEnabled: false, authenticated: true });

  const [search, setSearch] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [showSwitcher, setShowSwitcher] = useState(false);

  const [openApps, setOpenApps] = useState([]);
  const [activeAppId, setActiveAppId] = useState(null);
  const [iframeKeys, setIframeKeys] = useState({});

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
    root.style.setProperty('--glass-blur', `${settings.glassBlur}px`);
    root.style.setProperty('--glass-opacity', `${settings.glassOpacity / 100}`);
    root.style.setProperty('--font-scale', `${settings.fontScale}`);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        settings.themeMode === 'light'
          ? '#f8fafc'
          : settings.themeMode === 'amoled'
          ? '#000000'
          : '#070b14'
      );
    }
  }, [settings]);

  const loadAll = async () => {
    try {
      const authRes = await fetch('/api/auth/status');
      if (authRes.ok) {
        const status = await authRes.json();
        setAuthStatus(status);
        if (!status.authenticated) return;
      }

      const [hRes, nRes, aRes, sRes, dRes, mRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/network'),
        fetch('/api/apps'),
        fetch('/api/settings'),
        fetch('/api/docker/discovered'),
        fetch('/api/system'),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (nRes.ok) setNetwork(await nRes.json());
      if (aRes.ok) setApps(await aRes.json());
      if (dRes.ok) setDiscovered(await dRes.json());
      if (mRes.ok) setMetrics(await mRes.json());
      if (sRes.ok) {
        const saved = await sRes.json();
        if (saved && Object.keys(saved).length > 0) {
          setSettings((prev) => ({ ...prev, ...saved }));
        }
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(() => {
      fetch('/api/system')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setMetrics(d))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const saveSettings = (next) => {
    setSettings(next);
    fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    }).catch(() => {});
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

  const toggleTileSize = async (app) => {
    const nextSize = app.tileSize === '2x1' ? '1x1' : '2x1';
    await fetch(`/api/apps/${app.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...app, tileSize: nextSize }),
    });
    loadAll();
  };

  const moveApp = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= apps.length) return;
    const next = [...apps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setApps(next);
    await fetch('/api/apps/reorder', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: next.map((a) => a.id) }),
    });
  };

  const resolveDirectURL = (app) => {
    if (effectiveMode === 'tunnel' && app.tunnelUrl) return app.tunnelUrl;
    return app.localUrl || app.tunnelUrl;
  };

  const launchApp = (app) => {
    if (editMode) return;
    if (app.openMode === 'direct') {
      const url = resolveDirectURL(app);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    setOpenApps((prev) => (prev.some((a) => a.id === app.id) ? prev : [...prev, app]));
    setActiveAppId(app.id);
    setShowSwitcher(false);
  };

  const closeRunningApp = (id) => {
    setOpenApps((prev) => prev.filter((a) => a.id !== id));
    if (activeAppId === id) setActiveAppId(null);
  };

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.groupName.toLowerCase().includes(q)
    );
  }, [apps, search]);

  const currentWallpaper = useMemo(() => {
    if (settings.themeMode === 'amoled') return '#000000';
    const wp = WALLPAPERS.find((w) => w.id === settings.wallpaper) || WALLPAPERS[0];
    return isLight ? wp.light : wp.dark;
  }, [settings.wallpaper, settings.themeMode, isLight]);

  const surfaceStyle = {
    background: isLight
      ? `linear-gradient(145deg, rgba(255,255,255,${Math.min(0.88, (settings.glassOpacity + 65) / 100)}), rgba(255,255,255,${Math.min(0.75, (settings.glassOpacity + 50) / 100)}))`
      : `linear-gradient(145deg, rgba(255,255,255,${(settings.glassOpacity + 4) / 100}), rgba(255,255,255,${Math.max(0.03, (settings.glassOpacity - 4) / 100)}))`,
    borderColor: isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.16)',
  };

  if (!authStatus.authenticated) {
    return (
      <LockScreen
        onUnlock={loadAll}
        accent={settings.accent}
        appIcon={settings.appIcon}
        t={t}
      />
    );
  }

  return (
    <div
      className={`min-h-dvh flex flex-col transition-colors duration-300 ${
        isLight ? 'text-slate-900' : 'text-slate-100'
      }`}
      style={{ background: currentWallpaper }}
    >
      {/* TOP NAVIGATION BAR */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-2xl px-4 pb-3"
        style={{
          paddingTop: 'calc(var(--safe-top) + 12px)',
          ...surfaceStyle,
        }}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src={`/icons/homeos-${settings.appIcon}.svg`}
              alt="Home OS"
              className="w-9 h-9 rounded-xl shadow-md"
            />
            <span className="font-bold tracking-tight text-lg">Home OS</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                saveSettings({
                  ...settings,
                  routeOverride:
                    settings.routeOverride === 'auto'
                      ? 'lan'
                      : settings.routeOverride === 'lan'
                      ? 'tunnel'
                      : 'auto',
                })
              }
              className="h-10 px-3.5 rounded-full text-xs font-semibold border flex items-center gap-1.5"
              style={surfaceStyle}
            >
              {effectiveMode === 'lan' ? (
                <Wifi size={15} className="text-emerald-400" />
              ) : (
                <Cloud size={15} className="text-sky-400" />
              )}
              <span>
                {effectiveMode === 'lan' ? t.lanMode : t.tunnelMode}
                {settings.routeOverride !== 'auto' ? ' • Fix' : ''}
              </span>
            </button>

            <button
              onClick={() => setEditMode((v) => !v)}
              className="h-10 px-3 sm:px-3.5 rounded-full text-xs font-semibold border flex items-center justify-center gap-1.5"
              style={
                editMode
                  ? { backgroundColor: settings.accent, color: '#fff', borderColor: 'transparent' }
                  : surfaceStyle
              }
              title={t.editLayout}
            >
              <Edit3 size={17} />
              <span className="hidden sm:inline">{editMode ? t.done : t.editLayout}</span>
            </button>

            <button
              onClick={() => setShowDiscovery(true)}
              className="relative w-10 h-10 rounded-full border flex items-center justify-center"
              style={surfaceStyle}
            >
              <Plus size={19} />
              {discovered.length > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center shadow"
                  style={{ backgroundColor: settings.accent }}
                >
                  {discovered.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setShowSettings(true)}
              className="w-10 h-10 rounded-full border flex items-center justify-center"
              style={surfaceStyle}
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* DASHBOARD CONTENT */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 pb-32 space-y-4">
        {/* Search Bar */}
        <div
          className={`${glassClass} px-4 py-3 flex items-center gap-2.5`}
          style={surfaceStyle}
        >
          <Search size={18} className="opacity-55" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full bg-transparent outline-none text-sm placeholder:opacity-50"
          />
          {search && (
            <button onClick={() => setSearch('')}>
              <X size={16} className="opacity-55" />
            </button>
          )}
        </div>

        {/* BENTO WIDGETS: Clock + Weather & Live System CPU/RAM/SSD */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ClockWidget
            settings={settings}
            isLight={isLight}
            surfaceStyle={surfaceStyle}
          />
          <SystemBento
            metrics={metrics}
            runningCount={apps.filter((a) => a.state !== 'exited').length}
            isLight={isLight}
            surfaceStyle={surfaceStyle}
            accent={settings.accent}
          />
        </div>

        {/* APP GRID */}
        {filteredApps.length === 0 ? (
          <div className={`${glassClass} p-10 text-center space-y-3`} style={surfaceStyle}>
            <div className="text-base font-semibold">{t.noAppsTitle}</div>
            <p className="text-xs opacity-60 max-w-sm mx-auto">{t.noAppsDesc}</p>
            <button
              onClick={() => setShowDiscovery(true)}
              className="px-4 py-2.5 rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: settings.accent }}
            >
              + {t.discoveredTitle}
            </button>
          </div>
        ) : (
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${
                typeof window !== 'undefined' && window.innerWidth >= 768
                  ? settings.desktopCols
                  : settings.mobileCols
              }, minmax(0, 1fr))`,
            }}
          >
            {filteredApps.map((app, idx) => (
              <div
                key={app.id}
                onClick={() => launchApp(app)}
                className={`${glassClass} p-3.5 relative cursor-pointer transition-transform active:scale-95 ${
                  app.tileSize === '2x1' ? 'col-span-2' : 'col-span-1'
                } ${editMode ? 'animate-jiggle' : 'hover:scale-[1.01]'}`}
                style={surfaceStyle}
              >
                <div className="flex items-center gap-3">
                  <AppIcon
                    name={app.icon}
                    style={settings.iconStyle}
                    accent={settings.accent}
                    isLight={isLight}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{app.name}</div>
                    <div className="text-[11px] opacity-65 flex items-center gap-1.5 mt-0.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          app.state === 'exited' ? 'bg-rose-500' : 'bg-emerald-400'
                        }`}
                      />
                      <span className="truncate">{app.groupName}</span>
                    </div>
                  </div>
                </div>

                {editMode && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-1"
                  >
                    <div className="flex gap-1.5">
                      <button onClick={() => moveApp(idx, -1)} className="p-2 rounded-xl bg-white/10">
                        <ArrowLeft size={14} />
                      </button>
                      <button onClick={() => moveApp(idx, 1)} className="p-2 rounded-xl bg-white/10">
                        <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <button onClick={() => toggleTileSize(app)} className="p-2 rounded-xl bg-white/10" title="1x1 / 2x1">
                        <Maximize2 size={14} />
                      </button>
                      <button onClick={() => removeApp(app.id)} className="p-2 rounded-xl bg-rose-500/20 text-rose-400">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* BOTTOM FLOATING NAVIGATION BAR */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 flex justify-center px-4 pointer-events-none"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}
      >
        <div
          className={`pointer-events-auto ${glassClass} w-full max-w-md px-2.5 py-2 grid grid-cols-4 gap-1.5 shadow-2xl`}
          style={{ ...surfaceStyle, borderRadius: 'var(--radius-nav)' }}
        >
          <DockBtn
            icon={<Home size={21} />}
            label={t.home}
            active={!activeAppId && !showSwitcher}
            accent={settings.accent}
            onClick={() => {
              setActiveAppId(null);
              setShowSwitcher(false);
            }}
          />
          <DockBtn
            icon={<Layers size={21} />}
            label={openApps.length > 0 ? `${t.running} (${openApps.length})` : t.running}
            active={showSwitcher}
            accent={settings.accent}
            onClick={() => setShowSwitcher((v) => !v)}
          />
          <DockBtn
            icon={<Plus size={21} />}
            label={t.discover}
            accent={settings.accent}
            onClick={() => setShowDiscovery(true)}
          />
          <DockBtn
            icon={<Settings size={21} />}
            label={t.settings}
            accent={settings.accent}
            onClick={() => setShowSettings(true)}
          />
        </div>
      </nav>

      {/* MULTITASKING SWITCHER */}
      {showSwitcher && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xl flex items-end sm:items-center justify-center p-4">
          <div className={`${glassClass} w-full max-w-md p-4 space-y-3`} style={surfaceStyle}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">{t.running}</span>
              <button onClick={() => setShowSwitcher(false)}>
                <X size={18} />
              </button>
            </div>
            {openApps.length === 0 ? (
              <div className="py-6 text-center text-xs opacity-60">{t.noRunningApps}</div>
            ) : (
              openApps.map((app) => (
                <div key={app.id} className="p-2.5 rounded-2xl bg-white/8 flex items-center justify-between">
                  <button
                    onClick={() => {
                      setActiveAppId(app.id);
                      setShowSwitcher(false);
                    }}
                    className="flex items-center gap-3 flex-1 text-left"
                  >
                    <AppIcon name={app.icon} style={settings.iconStyle} accent={settings.accent} size="sm" isLight={isLight} />
                    <span className="text-sm font-medium">{app.name}</span>
                  </button>
                  <button onClick={() => closeRunningApp(app.id)} className="p-2 text-rose-400">
                    <X size={16} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* IN-APP PROXY VIEWPORT */}
      {openApps.map((app) => {
        const isVisible = app.id === activeAppId;
        return (
          <div
            key={app.id}
            className={`fixed inset-0 z-40 flex flex-col bg-slate-950 ${
              isVisible ? 'flex' : 'hidden'
            }`}
          >
            <div
              className="flex items-center justify-between px-3 pb-2.5 bg-slate-900/95 border-b border-white/10 text-white"
              style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}
            >
              <button
                onClick={() => setActiveAppId(null)}
                className="px-3.5 py-2 rounded-full bg-white/12 text-xs font-semibold flex items-center gap-1.5"
              >
                <Home size={15} />
                {t.backHome}
              </button>
              <span className="text-sm font-semibold truncate px-2">{app.name}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setIframeKeys((k) => ({ ...k, [app.id]: (k[app.id] || 0) + 1 }))}
                  className="w-9 h-9 rounded-full bg-white/12 flex items-center justify-center"
                  title={t.reload}
                >
                  <RefreshCw size={15} />
                </button>
                <a
                  href={resolveDirectURL(app)}
                  target="_blank"
                  rel="noreferrer"
                  className="w-9 h-9 rounded-full bg-white/12 flex items-center justify-center"
                  title={t.openExternal}
                >
                  <ExternalLink size={15} />
                </a>
                <button
                  onClick={() => closeRunningApp(app.id)}
                  className="w-9 h-9 rounded-full bg-rose-500/25 text-rose-300 flex items-center justify-center"
                  title={t.closeApp}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <iframe
              key={iframeKeys[app.id] || 0}
              src={`/proxy/${app.id}/`}
              title={app.name}
              className="flex-1 w-full border-0 bg-slate-950"
            />
          </div>
        );
      })}

      {showSettings && (
        <SettingsView
          settings={settings}
          onChange={saveSettings}
          onClose={() => setShowSettings(false)}
          t={t}
          health={health}
          network={network}
          isLight={isLight}
          authStatus={authStatus}
          onRefreshAll={loadAll}
          onLock={async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            setShowSettings(false);
            loadAll();
          }}
        />
      )}

      {showDiscovery && (
        <DiscoveryModal
          discovered={discovered}
          onPin={pinApp}
          onRefresh={loadAll}
          onClose={() => setShowDiscovery(false)}
          settings={settings}
          t={t}
          isLight={isLight}
        />
      )}
    </div>
  );
}

function DockBtn({ icon, label, active, accent, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all ${
        active ? 'text-white shadow-md' : 'opacity-70 hover:opacity-100'
      }`}
      style={{
        borderRadius: 'var(--radius-pill)',
        ...(active ? { backgroundColor: accent } : {}),
      }}
    >
      {icon}
      <span className="text-[10px] font-semibold leading-none truncate max-w-full">{label}</span>
    </button>
  );
}
