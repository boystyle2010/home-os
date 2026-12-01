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

export default function App() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [apps, setApps] = useState([]);
  const [discovered, setDiscovered] = useState([]);
  const [network, setNetwork] = useState({ mode: 'lan' });
  const [health, setHealth] = useState(null);
  const [authStatus, setAuthStatus] = useState({ pinEnabled: false, authenticated: true });

  const [search, setSearch] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [showSwitcher, setShowSwitcher] = useState(false);

  // Đa nhiệm: danh sách app đang mở trong Proxy & app đang hiển thị
  const [openApps, setOpenApps] = useState([]);
  const [activeAppId, setActiveAppId] = useState(null);
  const [iframeKeys, setIframeKeys] = useState({});

  const t = translations[settings.lang] || translations.vi;
  const isLight = settings.themeMode === 'light';
  const effectiveMode =
    settings.routeOverride === 'auto' ? network?.mode || 'lan' : settings.routeOverride;

  // Đồng bộ CSS Variables & theme-color iOS PWA
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', settings.accent);
    root.style.setProperty('--radius-card', `${UI_STYLES[settings.uiStyle]?.radius ?? 22}px`);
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

      const [hRes, nRes, aRes, sRes, dRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/network'),
        fetch('/api/apps'),
        fetch('/api/settings'),
        fetch('/api/docker/discovered'),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (nRes.ok) setNetwork(await nRes.json());
      if (aRes.ok) setApps(await aRes.json());
      if (dRes.ok) setDiscovered(await dRes.json());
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
      (a) =>
        a.name.toLowerCase().includes(q) || a.groupName.toLowerCase().includes(q)
    );
  }, [apps, search]);

  const currentWallpaper = useMemo(() => {
    if (settings.themeMode === 'amoled') return '#000000';
    const wp = WALLPAPERS.find((w) => w.id === settings.wallpaper) || WALLPAPERS[0];
    return isLight ? wp.light : wp.dark;
  }, [settings.wallpaper, settings.themeMode, isLight]);

  const surfaceStyle = {
    backgroundColor: isLight
      ? `rgba(255, 255, 255, ${Math.min(0.85, (settings.glassOpacity + 55) / 100)})`
      : `rgba(255, 255, 255, ${settings.glassOpacity / 100})`,
    borderColor: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.12)',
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
        className="sticky top-0 z-30 border-b backdrop-blur-xl px-4 pb-3"
        style={{
          paddingTop: 'calc(var(--safe-top) + 10px)',
          ...surfaceStyle,
        }}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src={`/icons/homeos-${settings.appIcon}.svg`}
              alt="Home OS"
              className="w-8 h-8 rounded-xl shadow"
            />
            <span className="font-bold tracking-tight text-base">Home OS</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Smart Network Pill */}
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
              className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold border flex items-center gap-1.5"
              style={surfaceStyle}
            >
              {effectiveMode === 'lan' ? (
                <Wifi size={13} className="text-emerald-400" />
              ) : (
                <Cloud size={13} className="text-sky-400" />
              )}
              <span>
                {effectiveMode === 'lan' ? t.lanMode : t.tunnelMode}
                {settings.routeOverride !== 'auto' ? ' • Fix' : ''}
              </span>
            </button>

            <button
              onClick={() => setEditMode((v) => !v)}
              className="px-2.5 py-1.5 rounded-full text-xs font-medium border flex items-center gap-1"
              style={
                editMode
                  ? { backgroundColor: settings.accent, color: '#fff', borderColor: 'transparent' }
                  : surfaceStyle
              }
            >
              <Edit3 size={13} />
              <span className="hidden sm:inline">{editMode ? t.done : t.editLayout}</span>
            </button>

            <button
              onClick={() => setShowDiscovery(true)}
              className="relative w-8 h-8 rounded-full border flex items-center justify-center"
              style={surfaceStyle}
            >
              <Plus size={16} />
              {discovered.length > 0 && (
                <span
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[10px] font-bold text-white flex items-center justify-center"
                  style={{ backgroundColor: settings.accent }}
                >
                  {discovered.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setShowSettings(true)}
              className="w-8 h-8 rounded-full border flex items-center justify-center"
              style={surfaceStyle}
            >
              <Settings size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* DASHBOARD CONTENT */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 pb-28 space-y-5">
        {/* Search + Clock Bento */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 flex flex-col justify-between gap-3">
            <div
              className="liquid-glass border px-3.5 py-2.5 flex items-center gap-2.5"
              style={surfaceStyle}
            >
              <Search size={16} className="opacity-55" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full bg-transparent outline-none text-sm placeholder:opacity-50"
              />
              {search && (
                <button onClick={() => setSearch('')}>
                  <X size={15} className="opacity-55" />
                </button>
              )}
            </div>
          </div>
          <ClockWidget
            settings={settings}
            isLight={isLight}
            surfaceClass="border"
          />
        </div>

        {/* APP GRID */}
        {filteredApps.length === 0 ? (
          <div
            className="liquid-glass border p-10 text-center space-y-3"
            style={surfaceStyle}
          >
            <div className="text-base font-semibold">{t.noAppsTitle}</div>
            <p className="text-xs opacity-60 max-w-sm mx-auto">{t.noAppsDesc}</p>
            <button
              onClick={() => setShowDiscovery(true)}
              className="px-4 py-2 rounded-full text-xs font-semibold text-white"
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
                className={`liquid-glass border p-3.5 relative cursor-pointer transition-transform active:scale-95 ${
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
                    <div className="text-[11px] opacity-60 flex items-center gap-1.5 mt-0.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          app.state === 'exited' ? 'bg-rose-500' : 'bg-emerald-400'
                        }`}
                      />
                      <span className="truncate">{app.groupName}</span>
                    </div>
                  </div>
                </div>

                {/* Edit Mode Controls */}
                {editMode && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-1"
                  >
                    <div className="flex gap-1">
                      <button
                        onClick={() => moveApp(idx, -1)}
                        className="p-1.5 rounded-lg bg-white/10"
                      >
                        <ArrowLeft size={13} />
                      </button>
                      <button
                        onClick={() => moveApp(idx, 1)}
                        className="p-1.5 rounded-lg bg-white/10"
                      >
                        <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => toggleTileSize(app)}
                        className="p-1.5 rounded-lg bg-white/10"
                        title="1x1 / 2x1"
                      >
                        <Maximize2 size={13} />
                      </button>
                      <button
                        onClick={() => removeApp(app.id)}
                        className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* BOTTOM FLOATING DOCK */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 flex justify-center px-4 pointer-events-none"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
      >
        <div
          className="pointer-events-auto liquid-glass border px-3 py-2 flex items-center gap-2 shadow-2xl"
          style={surfaceStyle}
        >
          <DockBtn
            icon={<Home size={18} />}
            label={t.home}
            active={!activeAppId && !showSwitcher}
            accent={settings.accent}
            onClick={() => {
              setActiveAppId(null);
              setShowSwitcher(false);
            }}
          />
          <DockBtn
            icon={<Layers size={18} />}
            label={`${t.running} (${openApps.length})`}
            active={showSwitcher}
            accent={settings.accent}
            onClick={() => setShowSwitcher((v) => !v)}
          />
          <DockBtn
            icon={<Plus size={18} />}
            label={t.discover}
            accent={settings.accent}
            onClick={() => setShowDiscovery(true)}
          />
          <DockBtn
            icon={<Settings size={18} />}
            label={t.settings}
            accent={settings.accent}
            onClick={() => setShowSettings(true)}
          />
        </div>
      </nav>

      {/* MULTITASKING SWITCHER */}
      {showSwitcher && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xl flex items-end sm:items-center justify-center p-4">
          <div
            className="liquid-glass border w-full max-w-md p-4 space-y-3"
            style={surfaceStyle}
          >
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
                <div
                  key={app.id}
                  className="p-2.5 rounded-2xl bg-white/8 flex items-center justify-between"
                >
                  <button
                    onClick={() => {
                      setActiveAppId(app.id);
                      setShowSwitcher(false);
                    }}
                    className="flex items-center gap-3 flex-1 text-left"
                  >
                    <AppIcon
                      name={app.icon}
                      style={settings.iconStyle}
                      accent={settings.accent}
                      size="sm"
                      isLight={isLight}
                    />
                    <span className="text-sm font-medium">{app.name}</span>
                  </button>
                  <button
                    onClick={() => closeRunningApp(app.id)}
                    className="p-2 text-rose-400"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* IN-APP PROXY VIEWPORT (Giữ trạng thái app chạy nền) */}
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
              className="flex items-center justify-between px-3 pb-2 bg-slate-900/95 border-b border-white/10 text-white"
              style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}
            >
              <button
                onClick={() => setActiveAppId(null)}
                className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium flex items-center gap-1.5"
              >
                <Home size={14} />
                {t.backHome}
              </button>
              <span className="text-xs font-semibold truncate px-2">{app.name}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    setIframeKeys((k) => ({ ...k, [app.id]: (k[app.id] || 0) + 1 }))
                  }
                  className="p-1.5 rounded-full bg-white/10"
                  title={t.reload}
                >
                  <RefreshCw size={14} />
                </button>
                <a
                  href={resolveDirectURL(app)}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1.5 rounded-full bg-white/10"
                  title={t.openExternal}
                >
                  <ExternalLink size={14} />
                </a>
                <button
                  onClick={() => closeRunningApp(app.id)}
                  className="p-1.5 rounded-full bg-rose-500/25 text-rose-300"
                  title={t.closeApp}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            <iframe
              key={iframeKeys[app.id] || 0}
              src={`/proxy/${app.id}/`}
              title={app.name}
              className="flex-1 w-full border-0 bg-white"
            />
          </div>
        );
      })}

      {/* SETTINGS & DISCOVERY MODALS */}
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
      className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition ${
        active ? 'text-white shadow' : 'opacity-75 hover:opacity-100'
      }`}
      style={active ? { backgroundColor: accent } : undefined}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
