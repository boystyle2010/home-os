import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  Bug,
  Power,
  ArrowUpCircle,
  Check,
  Code2,
  ExternalLink,
  FileText,
  Package,
  HardDrive,
  HousePlug,
  RefreshCw,
  Eraser,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Globe,
  Info,
  LayoutGrid,
  Link2,
  LayoutDashboard,
  PanelBottom,
  Image as ImageIcon,
  Lock,
  Palette,
  RotateCcw,
  ShieldCheck,
  LogOut,
  Users,
  KeyRound,
  Upload,
  Wifi,
  X,
  Terminal,
  ArchiveRestore,
  Sparkles,
  Heart,
  ZoomIn,
  PlayCircle,
  Sun,
  Moon,
  Copy,
} from 'lucide-react';
import { fmtDuration } from './MoreWidgets';
import SaveBar from './SaveBar';
import { ACCENT_PRESETS, APP_ICON_COLORS, APP_ICON_SHAPES, SEARCH_ENGINES, UI_STYLES, WALLPAPERS, appIconUrl, validSearchUrl } from '../constants';
import { translations } from '../i18n';
import { clearAppCache } from '../appCache';
import { UpdateProgress, startAppUpdate, stageLabel, updateErrorText, useAppManager, useAppUpdate } from './AppManagerUI';
import AppIcon from './AppIcon';
import { NavPreview } from './QuickNav';
import FilesPicker from './FilesPicker';
import { useOmniDrive } from './OmniDriveUI';
import { AppManagerCard, HomeAssistantCard, OmniDriveBackupCard, OmniDriveCard, LanIpCard, NotificationsPage, WebPushCard, UbuntuUpdateCard, BackupManagerCard, WakeOnLanPage, useServerConfig } from './ServerSettings';
import ClockWidget from './ClockWidget';
import ProBadge from './ProBadge';
import WeatherSettings from './WeatherSettings';
import { SSOPage, SecurityPage, SecuritySubPage, UsersPage } from './AccountSettings';
import { ChangedTag, Section, SettingsRow, SolidIcon } from './SettingsBits';

const CLOCK_STYLES = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'bold', label: 'Bold' },
  { id: 'analog', label: 'Analog' },
  { id: 'flip', label: 'Flip' },
  { id: 'compact', label: 'Compact' },
];
const ICON_STYLES = [
  { id: 'ios', label: 'iOS' },
  { id: 'tinted', label: 'Tinted' },
  { id: 'solid', label: 'Solid' },
  { id: 'mono', label: 'Mono' },
];
const FONT_SCALES = [0.9, 1, 1.1, 1.2];
const LANGUAGES = [
  { id: 'vi', name: 'Tiếng Việt', native: 'Vietnamese' },
  { id: 'en', name: 'English', native: 'Tiếng Anh' },
];

// Which settings keys live on which sub-page (used for "changed" markers).
const PAGE_KEYS = {
  appearance: ['accent', 'fontScale', 'uiStyle', 'iconStyle', 'glassBlur', 'glassOpacity', 'splash', 'pwaZoom'],
  wallpaper: ['wallpaper', 'appIcon', 'appIconShape', 'customWallpaper', 'wallpaperDim'],
  widgets: ['widgetBg'],
  navbar: ['navStyle', 'navPosition', 'navContent', 'dockApps'],
  clock: ['clockStyle', 'use24h', 'showSeconds', 'dateFormat', 'weatherEnabled', 'weatherUnit', 'weatherCity', 'clockWeather'],
  layout: ['mobileCols', 'desktopCols', 'iconSize', 'showLabels', 'groupFolders', 'showClock', 'showHealth', 'showSearch', 'motionEnabled', 'defaultOpenMode', 'searchEngine', 'searchUrl'],
  language: ['lang'],
  network: ['routeOverride'],
  security: ['lockStyle'],
};

// Sub-pages reached from another sub-page: the back button returns there.
const PARENT_PAGE = { users: 'security', sso: 'security', 'sec-password': 'security', 'sec-pin': 'security', 'sec-2fa': 'security', 'sec-logins': 'security', 'sec-activity': 'security', appmanager: 'apps', omnidrive: 'apps', homeassistant: 'apps', ubuntuupdate: 'apps', backupmanager: 'apps' };

// Human-readable label + value for the "unsaved changes" list.
function describe(key, value, t) {
  const onOff = (v) => (v ? t.on : t.off);
  const named = (list, id) => list.find((x) => x.id === id)?.label || id;
  switch (key) {
    case 'lang':
      return [t.language, LANGUAGES.find((l) => l.id === value)?.name || value];
    case 'themeMode':
      return [t.themeLabel, t[`theme_${value}`] || value];
    case 'accent':
      return [t.themeColor, ACCENT_PRESETS.find((c) => c.hex === String(value).toLowerCase())?.name || String(value).toUpperCase()];
    case 'fontScale':
      return [t.textSize, `${Math.round(value * 100)}%`];
    case 'uiStyle':
      return [t.uiStyle, UI_STYLES[value]?.label || value];
    case 'iconStyle':
      return [t.iconStyle, named(ICON_STYLES, value)];
    case 'glassBlur':
      return [t.blurLevel, `${value}px`];
    case 'glassOpacity':
      return [t.opacityLevel, `${value}%`];
    case 'wallpaper':
      return [t.wallpaper, value === 'custom' ? t.photoWallpaper : WALLPAPERS.find((w) => w.id === value)?.name || value];
    case 'appIcon':
      return [t.appIconColor, APP_ICON_COLORS.find((i) => i.id === value)?.name || value];
    case 'appIconShape':
      return [t.appIconShape, t[`iconShape_${value}`] || value];
    case 'clockStyle':
      return [t.clockStyle, named(CLOCK_STYLES, value)];
    case 'lockStyle':
      return [t.lockStyle, t[`lockStyle_${value}`] || value];
    case 'use24h':
      return [t.timeFormat, onOff(value)];
    case 'showSeconds':
      return [t.showSeconds, onOff(value)];
    case 'dateFormat':
      return [t.dateFormat, value === 'full' ? t.fullDate : value === 'dmy' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'];
    case 'mobileCols':
      return [t.mobileCols, String(value)];
    case 'desktopCols':
      return [t.desktopCols, String(value)];
    case 'iconSize':
      return [t.iconSizeLabel, value === 's' ? t.sizeS : value === 'l' ? t.sizeL : t.sizeM];
    case 'showLabels':
      return [t.showLabelsLabel, onOff(value !== false)];
    case 'showClock':
      return [t.showClockLabel, onOff(value !== false)];
    case 'showHealth':
      return [t.showHealthLabel, onOff(value !== false)];
    case 'showSearch':
      return [t.showSearchLabel, onOff(value !== false)];
    case 'navStyle':
      return [t.navStyleLabel, value === 'collapsed' ? t.navCollapsed : t.navExpanded];
    case 'widgetBg':
      return [t.widgetBgLabel, value === 'solid' ? t.widgetBgSolid : t.widgetBgGlass];
    case 'clockWeather':
      return [t.clockWeatherLabel, onOff(value !== false)];
    case 'navContent':
      return [t.navContentLabel, value === 'apps' ? t.navContentApps : t.navContentTabs];
    case 'dockApps':
      return [t.dockAppsLabel, String(Array.isArray(value) ? value.length : 0)];
    case 'navPosition':
      return [t.navPositionLabel, value === 'left' ? t.posLeft : value === 'center' ? t.posCenter : t.posRight];
    case 'groupFolders':
      return [t.groupFoldersLabel, onOff(value === true)];
    case 'motionEnabled':
      return [t.motionLabel, onOff(value !== false)];
    case 'splash':
      return [t.splashLabel, onOff(value !== false)];
    case 'pwaZoom':
      return [t.pwaZoomLabel, onOff(value === true)];
    case 'searchEngine':
      return [t.searchEngineLabel, value === 'custom' ? t.searchEngineCustom : SEARCH_ENGINES.find((e) => e.id === value)?.name || 'Google'];
    case 'searchUrl':
      return [t.searchEngineUrl, value || '—'];
    case 'defaultOpenMode':
      return [t.defaultOpenModeLabel, value === 'direct' ? t.openNewTab : t.openInside];
    case 'customWallpaper':
      return [t.photoWallpaper, value ? t.on : t.off];
    case 'wallpaperDim':
      return [t.wallpaperDimLabel, `${value}%`];
    case 'weatherEnabled':
      return [t.weatherShow, onOff(value !== false)];
    case 'weatherUnit':
      return [t.weatherUnit, value === 'f' ? '°F' : '°C'];
    case 'weatherCity':
      return [t.weatherLocation, value ? value.name.split(',')[0] : t.weatherAuto];
    case 'routeOverride':
      return [t.routingMode, value === 'auto' ? t.autoMode : value === 'lan' ? t.lanMode : t.tunnelMode];
    default:
      return [key, String(value)];
  }
}

export default function SettingsView({
  settings,
  onSave,
  onDraftChange,
  onClose,
  health,
  network,
  authStatus,
  onLock,
  onSignOut,
  onRefreshAll,
  closeSignal = 0,
  onEditWidgets,
  onCancelClose,
  docked = false,
  apps = [],
  renderAppIcon,
  appLabel = (a) => a.name,
  initialPage = 'root',
}) {
  const [draft, setDraft] = useState(settings);
  const server = useServerConfig();
  const [page, setPage] = useState(initialPage);
  const scrollRef = useRef(null);
  // The scroll container is shared between pages: a page opened forward starts at
  // the top, going Back returns to where the parent page was left. Content can
  // arrive a moment later (account data), so the restore retries for ~1 s.
  const scrollMemo = useRef({});
  const prevPage = useRef(page);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const from = prevPage.current;
    prevPage.current = page;
    if (!el || from === page) return undefined;
    const back = (PARENT_PAGE[from] || 'root') === page;
    const target = back ? scrollMemo.current[page] || 0 : 0;
    if (!back) delete scrollMemo.current[page];
    el.scrollTop = target;
    if (!target) return undefined;
    let raf = 0;
    const until = performance.now() + 1200;
    const tick = () => {
      if (el.scrollTop >= target - 1 || performance.now() > until) return;
      el.scrollTop = target;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [page]);
  const rememberScroll = () => {
    if (scrollRef.current) scrollMemo.current[page] = scrollRef.current.scrollTop;
  };
  const [statusMsg, setStatusMsg] = useState('');
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [confirmClose, setConfirmClose] = useState(false);
  const [showChanges, setShowChanges] = useState(false);

  // The settings screen previews the draft: language, theme and accent follow it.
  const t = translations[draft.lang] || translations.vi;
  const isLight = draft.themeMode === 'light';
  const accent = draft.accent;

  const changedKeys = useMemo(
    () =>
      Object.keys(draft).filter(
        (k) => k !== 'layoutVersion' && JSON.stringify(draft[k]) !== JSON.stringify(settings[k])
      ),
    [draft, settings]
  );
  const dirty = changedKeys.length > 0;
  const isChanged = (k) => changedKeys.includes(k);
  const pageChanged = (p) => (PAGE_KEYS[p] || []).some(isChanged);

  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft]);

  useEffect(() => {
    if (saveState !== 'saved') return undefined;
    const timer = setTimeout(() => setSaveState('idle'), 1800);
    return () => clearTimeout(timer);
  }, [saveState]);

  useEffect(() => {
    if (!dirty) setShowChanges(false);
  }, [dirty]);

  const update = (patch) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    if (saveState === 'error') setSaveState('idle');
  };

  const discard = () => setDraft(settings);

  const save = async () => {
    setSaveState('saving');
    const ok = await onSave(draft);
    setSaveState(ok ? 'saved' : 'error');
    return ok;
  };

  const requestClose = () => {
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  // The dock asked to leave Settings (another tab was tapped).
  // Only signals sent after Settings opened count (the counter outlives it).
  const openedSignal = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== openedSignal.current) requestClose();
  }, [closeSignal]);

  const cardBg = isLight
    ? 'bg-white/70 border-slate-900/[0.06] text-slate-900'
    : 'bg-white/[0.035] border-white/[0.07] text-slate-100';
  const rowDivider = isLight ? 'divide-slate-900/[0.06]' : 'divide-white/[0.06]';
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const isAdmin = authStatus?.user?.role === 'admin';
  const field = isLight
    ? 'bg-slate-900/[0.04] border-slate-900/10'
    : 'bg-white/[0.06] border-white/15';

  // Linked apps (AppManager, OmniDrive, Home Assistant, Ubuntu Update, Backup Manager…) share one row on the
  // main page; the summary names the ones already connected.
  const linked = [
    server.conf?.appManagerTokenSet && 'AppManager',
    server.conf?.omniDriveTokenSet && 'OmniDrive',
    server.conf?.homeAssistant?.enabled && 'Home Assistant',
    server.conf?.ubuntuUpdateSsoCodeSet && 'Ubuntu Update',
    server.conf?.backupManagerSsoCodeSet && 'Backup Manager',
  ].filter(Boolean);
  const linkedSummary = linked.length ? linked.join(' · ') : t.linkedAppsNone;

  const titles = {
    root: t.settings,
    appearance: t.appearance,
    clock: t.clockDate,
    layout: t.layout,
    widgets: t.widgetsPage,
    navbar: t.navBar,
    wallpaper: t.wallpaperIcons,
    apps: t.linkedApps,
    appmanager: 'AppManager Pro',
    omnidrive: 'OmniDrive Pro',
    homeassistant: 'Home Assistant',
    ubuntuupdate: 'Ubuntu Update',
    backupmanager: 'Backup Manager Pro',
    language: t.language,
    network: t.networkTitle,
    notify: t.notifications,
    wol: 'Wake-on-LAN',
    security: t.securityPin,
    users: t.usersPage,
    sso: t.ssoPage,
    'sec-password': t.secPassword,
    'sec-pin': t.secPin,
    'sec-2fa': t.twoStepTitle,
    'sec-logins': t.loginHistory,
    'sec-activity': t.activityLog,
    backup: t.backupRestore,
    about: t.about,
  };

  const selectedStyle = (active) =>
    active ? { borderColor: accent, boxShadow: `0 0 0 1px ${accent}` } : undefined;

  return (
    <div
      className={`settings-ui ${isLight ? 'is-light' : 'is-dark'} fixed inset-0 z-50 flex flex-col animate-sheet ${
        isLight ? 'bg-[var(--base)] text-slate-900' : 'bg-[var(--base)] text-slate-100'
      }`}
      style={{
        '--btn': accent,
        '--glow-a': `${accent}${isLight ? '30' : '24'}`,
        '--glow-b': isLight ? 'rgba(167,139,250,.22)' : 'rgba(139,92,246,.14)',
      }}
      role="dialog"
      aria-label={t.settings}
    >
      {page === 'root' && <div aria-hidden className="settings-glow" />}
      {/* Header — large left-aligned title on the main page (like AppManager Pro),
          round back / close buttons with a centred title on sub-pages. */}
      {page === 'root' ? (
        <div className="relative px-4 pb-2" style={{ paddingTop: 'calc(var(--bar-top) + 6px)' }}>
          <div className="max-w-xl mx-auto flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[36px] leading-[1.1] font-bold tracking-tight">{t.settings}</h2>
              <p className={`mt-2 text-[15.5px] ${muted}`}>{t.settingsSubtitle}</p>
            </div>
            <RoundButton onClick={requestClose} label={t.closeSettings} isLight={isLight}>
              <X size={18} strokeWidth={2.3} />
            </RoundButton>
          </div>
        </div>
      ) : (
        <div
          className={`px-4 pb-3 border-b ${isLight ? 'border-slate-900/8' : 'border-white/[0.07]'}`}
          style={{ paddingTop: 'var(--bar-top)' }}
        >
          <div className="max-w-xl mx-auto grid grid-cols-[40px_1fr_40px] items-center gap-2">
            <RoundButton onClick={() => setPage(PARENT_PAGE[page] || 'root')} label={t.back} isLight={isLight}>
              <ChevronLeft size={20} strokeWidth={2.3} />
            </RoundButton>
            <h2 className="text-center text-[19px] font-semibold tracking-tight truncate">{titles[page]}</h2>
            <RoundButton onClick={requestClose} label={t.closeSettings} isLight={isLight}>
              <X size={18} strokeWidth={2.3} />
            </RoundButton>
          </div>
        </div>
      )}

      {/* Content */}
      <div ref={scrollRef} onScroll={rememberScroll} className="relative flex-1 overflow-y-auto">
        <div className={`px-4 py-5 max-w-xl w-full mx-auto space-y-6 ${docked ? 'pb-60' : 'pb-40'}`}>
          {page === 'root' && (
            <>
              <button
                onClick={() => setPage('about')}
                className={`settings-row liquid-glass border w-full flex items-center gap-4 px-4 py-4 text-left ${cardBg}`}
              >
                <img src={appIconUrl(draft)} alt="" className="w-[60px] h-[60px] rounded-[22.5%] shadow-md shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[19px] font-bold tracking-tight">
                    Home OS
                    <ProBadge accent={accent} isLight={isLight} />
                  </span>
                  <span className={`block mt-0.5 text-[14px] truncate ${muted}`}>
                    {t.settingsHeroSub} · {/^v?\d/.test(health?.version || '') ? `v${health.version.replace(/^v/, '')}` : health?.version || 'dev'}
                  </span>
                </span>
                <ChevronRight size={19} className="opacity-40 shrink-0" />
              </button>

              <Section title={t.personalization} t={t}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <div className="flex items-center gap-3.5 px-4 pt-3.5 pb-3">
                    <SolidIcon color={isLight ? '#f59e0b' : '#6366f1'}>
                      {isLight ? <Sun size={18} /> : <Moon size={18} />}
                    </SolidIcon>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[16.5px] font-semibold">
                        {t.themeLabel}
                        {isChanged('themeMode') && <ChangedTag t={t} accent={accent} />}
                      </div>
                      <div className={`text-[14px] truncate ${muted}`}>{t.themeRowSub}</div>
                    </div>
                  </div>
                  <div className="px-4 pb-4">
                <Segmented
                  value={draft.themeMode}
                  onChange={(v) => update({ themeMode: v })}
                  options={[
                    { id: 'dark', label: t.theme_dark },
                    { id: 'light', label: t.theme_light },
                    { id: 'amoled', label: t.theme_amoled },
                  ]}
                  accent={accent}
                  isLight={isLight}
                />
                  </div>
                </div>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <SettingsRow
                    icon={<Palette size={18} />}
                    iconColor="#ec4899"
                    title={t.appearance}
                    subtitle={`${ICON_STYLES.find((s) => s.id === draft.iconStyle)?.label} · ${UI_STYLES[draft.uiStyle]?.label}`}
                    changed={pageChanged('appearance')}
                    accent={accent}
                    onClick={() => setPage('appearance')}
                  />
                  <SettingsRow
                    icon={<ImageIcon size={18} />}
                    iconColor="#06b6d4"
                    title={t.wallpaperIcons}
                    subtitle={draft.wallpaper === 'custom' ? t.photoWallpaper : WALLPAPERS.find((w) => w.id === draft.wallpaper)?.name}
                    changed={pageChanged('wallpaper')}
                    accent={accent}
                    onClick={() => setPage('wallpaper')}
                  />
                  <SettingsRow
                    icon={<Clock size={18} />}
                    iconColor="#38bdf8"
                    title={t.clockDate}
                    subtitle={`${CLOCK_STYLES.find((c) => c.id === draft.clockStyle)?.label} · ${draft.use24h ? '24h' : '12h'}`}
                    changed={pageChanged('clock')}
                    accent={accent}
                    onClick={() => setPage('clock')}
                  />
                  <SettingsRow
                    icon={<LayoutGrid size={18} />}
                    iconColor="#8b5cf6"
                    title={t.layout}
                    subtitle={t.colsSummary.replace('{m}', draft.mobileCols).replace('{d}', draft.desktopCols)}
                    changed={pageChanged('layout')}
                    accent={accent}
                    onClick={() => setPage('layout')}
                  />
                  <SettingsRow
                    icon={<LayoutDashboard size={18} />}
                    iconColor="#f472b6"
                    title={t.widgetsPage}
                    subtitle={draft.widgetBg === 'solid' ? t.widgetBgSolid : t.widgetBgGlass}
                    changed={pageChanged('widgets')}
                    accent={accent}
                    onClick={() => setPage('widgets')}
                  />
                  <SettingsRow
                    icon={<PanelBottom size={18} />}
                    iconColor="#64748b"
                    title={t.navBar}
                    subtitle={`${draft.navStyle === 'collapsed' ? t.navCollapsed : draft.navContent === 'apps' ? t.navContentApps : t.navExpanded}`}
                    changed={pageChanged('navbar')}
                    accent={accent}
                    onClick={() => setPage('navbar')}
                  />
                  <SettingsRow
                    icon={<Globe size={18} />}
                    iconColor="#10b981"
                    title={t.language}
                    subtitle={LANGUAGES.find((l) => l.id === draft.lang)?.name}
                    changed={pageChanged('language')}
                    accent={accent}
                    onClick={() => setPage('language')}
                  />
                </div>
              </Section>

              <Section title={t.serverSection} t={t}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <SettingsRow
                    icon={<Wifi size={18} />}
                    iconColor="#f59e0b"
                    title={t.networkTitle}
                    subtitle={`${describe('routeOverride', draft.routeOverride, t)[1]} · LAN ${health?.lanIp || '—'}`}
                    changed={pageChanged('network')}
                    accent={accent}
                    onClick={() => setPage('network')}
                  />
                  <SettingsRow
                    icon={<Bell size={18} />}
                    iconColor="#ef4444"
                    title={t.notifications}
                    subtitle={!isAdmin ? t.webPushTitle : server.conf?.notify?.enabled ? t.notifyOnSummary : t.notifyOffSummary}
                    accent={accent}
                    onClick={() => setPage('notify')}
                  />
                  {isAdmin && (
                    <SettingsRow
                      icon={<Power size={18} />}
                      iconColor="#22c55e"
                      title="Wake-on-LAN"
                      subtitle={t.wolSummary.replace('{n}', server.conf?.wakeDevices?.length || 0)}
                      accent={accent}
                      onClick={() => setPage('wol')}
                    />
                  )}
                  {isAdmin && (
                    <SettingsRow
                      icon={<Link2 size={18} />}
                      iconColor="#8b5cf6"
                      title={t.linkedApps}
                      subtitle={linkedSummary}
                      accent={accent}
                      onClick={() => setPage('apps')}
                    />
                  )}
                </div>
              </Section>

              <Section title={t.securityBackup} t={t}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <SettingsRow
                    icon={<ShieldCheck size={18} />}
                    iconColor="#ef4444"
                    title={t.securityPin}
                    subtitle={authStatus?.user ? `${authStatus.user.username} · ${authStatus.user.role === 'admin' ? t.roleAdmin : t.roleUser}` : authStatus?.pinEnabled ? t.pinStatusOn : t.pinStatusOff}
                    accent={accent}
                    onClick={() => {
                      setStatusMsg('');
                      setPage('security');
                    }}
                  />
                  {authStatus?.user && (
                    <SettingsRow
                      icon={<LogOut size={18} />}
                      iconColor="#64748b"
                      title={t.signOut}
                      subtitle={authStatus.user.username}
                      accent={accent}
                      onClick={onSignOut}
                    />
                  )}
                  {isAdmin && (
                    <SettingsRow
                      icon={<Download size={18} />}
                      iconColor="#06b6d4"
                      title={t.backupRestore}
                      subtitle={t.backupSubtitle}
                      accent={accent}
                      onClick={() => {
                        setStatusMsg('');
                        setPage('backup');
                      }}
                    />
                  )}
                </div>
              </Section>

              <Section t={t}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <SettingsRow
                    icon={<Info size={18} />}
                    iconColor="#64748b"
                    title={t.about}
                    value={/^v?\d/.test(health?.version || '') ? `v${health.version.replace(/^v/, '')}` : health?.version || 'dev'}
                    accent={accent}
                    onClick={() => setPage('about')}
                  />
                </div>
              </Section>
            </>
          )}

          {page === 'appearance' && (
            <>
              <PreviewCard t={t} cardBg={cardBg}>
                <div className="flex items-center gap-3">
                  <AppIcon name="home" style={draft.iconStyle} accent={accent} isLight={isLight} />
                  <div className="min-w-0 flex-1" style={{ fontSize: `${draft.fontScale}em` }}>
                    <div className="font-semibold text-[15px]">Home Assistant</div>
                    <div className={`text-[13px] ${muted}`}>Smart Home</div>
                  </div>
                  <span
                    className="px-3 py-1 text-[12px] font-semibold text-white"
                    style={{ backgroundColor: accent, borderRadius: UI_STYLES[draft.uiStyle]?.pillRadius }}
                  >
                    LAN
                  </span>
                </div>
                {/* Glass sample: coloured shapes behind a glass pill, so blur and opacity show in
                    light mode too (white glass over a pale wallpaper alone looks empty). */}
                <div
                  data-glass-preview
                  className="mt-3 h-[72px] border relative overflow-hidden"
                  style={{
                    background: isLight
                      ? WALLPAPERS.find((w) => w.id === draft.wallpaper)?.light
                      : WALLPAPERS.find((w) => w.id === draft.wallpaper)?.dark,
                    borderRadius: Math.min(UI_STYLES[draft.uiStyle]?.radius ?? 22, 22),
                    borderColor: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <GlassBlobs accent={accent} />
                  <div
                    className={`absolute inset-x-2.5 top-[14px] h-11 border overflow-hidden ${isLight ? 'liquid-glass-light' : 'liquid-glass'}`}
                    style={{
                      backdropFilter: 'none',
                      WebkitBackdropFilter: 'none',
                      borderColor: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.15)',
                      borderRadius: Math.min(UI_STYLES[draft.uiStyle]?.radius ?? 22, 16),
                    }}
                  >
                    {/* The shapes again, blurred, at the same place: a nested backdrop-filter is not drawn by
                        every browser, this always is. */}
                    <div
                      aria-hidden
                      className="absolute -left-2.5 -top-[14px] h-[72px] w-[calc(100%+20px)]"
                      style={{ background: isLight ? WALLPAPERS.find((w) => w.id === draft.wallpaper)?.light : WALLPAPERS.find((w) => w.id === draft.wallpaper)?.dark }}
                    />
                    <div aria-hidden className="absolute -left-2.5 -top-[14px] h-[72px] w-[calc(100%+20px)]" style={{ filter: `blur(${draft.glassBlur / 2}px) saturate(180%)` }}>
                      <GlassBlobs accent={accent} />
                    </div>
                    <div
                      className={`absolute inset-0 flex items-center justify-center text-[13px] font-semibold ${isLight ? 'text-slate-700' : 'text-white/90'}`}
                      style={{
                        backgroundColor: isLight
                          ? `rgba(255,255,255,${Math.min(0.55, 0.2 + draft.glassOpacity / 100)})` // same as the home screen
                          : `rgba(255,255,255,${Math.max(0.035, draft.glassOpacity / 100 - 0.02)})`,
                      }}
                    >
                      {draft.glassBlur}px · {draft.glassOpacity}%
                    </div>
                  </div>
                </div>
              </PreviewCard>

              <Section title={t.themeColor} changed={isChanged('accent')} t={t} accent={accent}>
                <div className={`liquid-glass border p-4 flex items-center justify-between gap-2 ${cardBg}`}>
                  <div className="flex items-center gap-3">
                    {ACCENT_PRESETS.map((c) => {
                      const active = accent.toLowerCase() === c.hex;
                      return (
                        <button
                          key={c.hex}
                          onClick={() => update({ accent: c.hex })}
                          aria-label={c.name}
                          aria-pressed={active}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-white"
                          style={{
                            backgroundColor: c.hex,
                            boxShadow: active ? `0 0 0 2px var(--base), 0 0 0 4px ${c.hex}` : undefined,
                          }}
                        >
                          {active && <Check size={16} strokeWidth={3} />}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <span className={`text-[12px] font-medium tabular-nums ${muted}`}>{accent.toUpperCase()}</span>
                    <input
                      type="color"
                      value={accent}
                      onChange={(e) => update({ accent: e.target.value })}
                      className="w-9 h-9 rounded-lg bg-transparent cursor-pointer border-0"
                      aria-label={t.customColor}
                    />
                  </label>
                </div>
              </Section>

              <Section title={t.textSize} changed={isChanged('fontScale')} t={t} accent={accent}>
                <Segmented
                  value={draft.fontScale}
                  onChange={(v) => update({ fontScale: v })}
                  options={FONT_SCALES.map((s, i) => ({
                    id: s,
                    label: <span style={{ fontSize: 12 + i * 2 }}>Aa</span>,
                  }))}
                  accent={accent}
                  isLight={isLight}
                />
              </Section>

              <Section title={t.uiStyle} changed={isChanged('uiStyle')} t={t} accent={accent}>
                <div className="grid grid-cols-3 gap-2.5">
                  {Object.entries(UI_STYLES).map(([key, cfg]) => (
                    <button
                      key={key}
                      onClick={() => update({ uiStyle: key })}
                      aria-pressed={draft.uiStyle === key}
                      className={`p-3 border flex flex-col items-center gap-2 transition ${cardBg}`}
                      style={{ borderRadius: `${Math.min(cfg.radius, 22)}px`, ...selectedStyle(draft.uiStyle === key) }}
                    >
                      <div className="w-12 h-6" style={{ borderRadius: `${cfg.sampleRadius}px`, backgroundColor: accent }} />
                      <span className="text-[13px] font-medium">{cfg.label}</span>
                    </button>
                  ))}
                </div>
              </Section>

              <Section title={t.iconStyle} changed={isChanged('iconStyle')} t={t} accent={accent}>
                <div className="grid grid-cols-4 gap-2.5">
                  {ICON_STYLES.map((st) => (
                    <button
                      key={st.id}
                      onClick={() => update({ iconStyle: st.id })}
                      aria-pressed={draft.iconStyle === st.id}
                      className={`liquid-glass border p-3 flex flex-col items-center gap-2 ${cardBg}`}
                      style={selectedStyle(draft.iconStyle === st.id)}
                    >
                      <AppIcon name="home" style={st.id} accent={accent} size="sm" isLight={isLight} />
                      <span className="text-[12px] font-medium">{st.label}</span>
                    </button>
                  ))}
                </div>
              </Section>

              <Section
                title={t.glassEffect}
                changed={isChanged('glassBlur') || isChanged('glassOpacity')}
                t={t}
                accent={accent}
              >
                <div className={`liquid-glass border p-4 space-y-4 ${cardBg}`}>
                  <Slider
                    label={t.blurLevel}
                    value={draft.glassBlur}
                    unit="px"
                    min={0}
                    max={64}
                    accent={accent}
                    onChange={(v) => update({ glassBlur: v })}
                    muted={muted}
                  />
                  <Slider
                    label={t.opacityLevel}
                    value={draft.glassOpacity}
                    unit="%"
                    min={4}
                    max={30}
                    accent={accent}
                    onChange={(v) => update({ glassOpacity: v })}
                    muted={muted}
                  />
                </div>
              </Section>

              {/* App start: splash screen (index.html) — same rows as OmniDrive / AppManager / Backup Manager */}
              <Section title={t.appStart} changed={isChanged('splash')} t={t} accent={accent}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`} data-splash-settings>
                  <div className="px-4 py-3.5 flex items-center gap-3.5">
                    <IconTile color="#0ea5e9" isLight={isLight}><Sparkles size={22} /></IconTile>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-semibold">{t.splashLabel}</span>
                      <span className={`block text-[13.5px] ${muted}`}>{t.splashSub}</span>
                    </span>
                    <Switch checked={draft.splash !== false} accent={accent} label={t.splashLabel} onToggle={() => update({ splash: draft.splash === false })} />
                  </div>
                  <button type="button" data-splash-preview onClick={() => window.HOS_SPLASH_PREVIEW?.()}
                    className="w-full px-4 py-3.5 flex items-center gap-3.5 text-left">
                    <IconTile color="#8b5cf6" isLight={isLight}><PlayCircle size={22} /></IconTile>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-semibold">{t.splashPreview}</span>
                      <span className={`block text-[13.5px] ${muted}`}>{t.splashPreviewSub}</span>
                    </span>
                    <ChevronRight size={18} className={muted} />
                  </button>
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.splashHelp}</p>
              </Section>

              {/* Home-screen app (PWA): pinch / double-tap zoom, blocked by default */}
              <Section title={t.pwaSection} changed={isChanged('pwaZoom')} t={t} accent={accent}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <div className="px-4 py-3.5 flex items-center gap-3.5">
                    <IconTile color="#14b8a6" isLight={isLight}><ZoomIn size={22} /></IconTile>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-semibold">{t.pwaZoomLabel}</span>
                      <span className={`block text-[13.5px] ${muted}`}>{t.pwaZoomSub}</span>
                    </span>
                    <Switch checked={draft.pwaZoom === true} accent={accent} label={t.pwaZoomLabel} onToggle={() => update({ pwaZoom: draft.pwaZoom !== true })} />
                  </div>
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.pwaZoomHelp}</p>
              </Section>
            </>
          )}

          {page === 'clock' && (
            <>
              <PreviewCard t={t} cardBg={cardBg}>
                <ClockWidget settings={draft} isLight={isLight} />
              </PreviewCard>

              <Section title={t.clockStyle} changed={isChanged('clockStyle')} t={t} accent={accent}>
                <div className="grid grid-cols-3 gap-2.5">
                  {CLOCK_STYLES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => update({ clockStyle: c.id })}
                      aria-pressed={draft.clockStyle === c.id}
                      className={`liquid-glass border py-3 px-2 text-[13px] font-medium ${cardBg}`}
                      style={selectedStyle(draft.clockStyle === c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </Section>

              <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                <ToggleRow
                  label={t.timeFormat}
                  checked={draft.use24h}
                  changed={isChanged('use24h')}
                  accent={accent}
                  onToggle={() => update({ use24h: !draft.use24h })}
                />
                <ToggleRow
                  label={t.showSeconds}
                  checked={draft.showSeconds}
                  changed={isChanged('showSeconds')}
                  accent={accent}
                  onToggle={() => update({ showSeconds: !draft.showSeconds })}
                />
              </div>

              <Section title={t.dateFormat} changed={isChanged('dateFormat')} t={t} accent={accent}>
                <Segmented
                  value={draft.dateFormat}
                  onChange={(v) => update({ dateFormat: v })}
                  options={[
                    { id: 'full', label: t.fullDate },
                    { id: 'dmy', label: 'DD/MM/YYYY' },
                    { id: 'mdy', label: 'MM/DD/YYYY' },
                  ]}
                  accent={accent}
                  isLight={isLight}
                />
              </Section>

              <Section
                title={t.weather}
                changed={isChanged('weatherEnabled') || isChanged('weatherUnit') || isChanged('weatherCity')}
                t={t}
                accent={accent}
              >
                <WeatherSettings
                  draft={draft}
                  update={update}
                  t={t}
                  isLight={isLight}
                  accent={accent}
                  cardBg={cardBg}
                  muted={muted}
                  Segmented={Segmented}
                  Toggle={(p) => <InlineToggle {...p} accent={accent} />}
                />
              </Section>
            </>
          )}

          {page === 'layout' && (
            <>
              <Section title={t.mobileCols} changed={isChanged('mobileCols')} t={t} accent={accent}>
                <Segmented
                  value={draft.mobileCols}
                  onChange={(v) => update({ mobileCols: v })}
                  options={[3, 4, 5].map((n) => ({ id: n, label: String(n) }))}
                  accent={accent}
                  isLight={isLight}
                />
                <GridPreview cols={draft.mobileCols} accent={accent} isLight={isLight} />
              </Section>
              <Section title={t.desktopCols} changed={isChanged('desktopCols')} t={t} accent={accent}>
                <Segmented
                  value={draft.desktopCols}
                  onChange={(v) => update({ desktopCols: v })}
                  options={[5, 6, 8].map((n) => ({ id: n, label: String(n) }))}
                  accent={accent}
                  isLight={isLight}
                />
                <GridPreview cols={draft.desktopCols} accent={accent} isLight={isLight} />
              </Section>

              <Section title={t.iconSizeLabel} changed={isChanged('iconSize')} t={t} accent={accent}>
                <Segmented
                  value={draft.iconSize || 'm'}
                  onChange={(v) => update({ iconSize: v })}
                  options={[
                    { id: 's', label: t.sizeS },
                    { id: 'm', label: t.sizeM },
                    { id: 'l', label: t.sizeL },
                  ]}
                  accent={accent}
                  isLight={isLight}
                />
              </Section>

              <Section title={t.appNames} t={t} accent={accent} changed={isChanged('showLabels')}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <ToggleRow label={t.showLabelsLabel} checked={draft.showLabels !== false} changed={isChanged('showLabels')} accent={accent}
                    onToggle={() => update({ showLabels: draft.showLabels === false })} />
                </div>
              </Section>

              <Section title={t.folders} t={t} accent={accent} changed={isChanged('groupFolders')}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <ToggleRow label={t.groupFoldersLabel} checked={draft.groupFolders === true} changed={isChanged('groupFolders')} accent={accent}
                    onToggle={() => update({ groupFolders: draft.groupFolders !== true })} />
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.groupFoldersHelp}</p>
              </Section>

              <Section title={t.behaviour} t={t} accent={accent} changed={isChanged('motionEnabled') || isChanged('defaultOpenMode')}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <ToggleRow label={t.motionLabel} checked={draft.motionEnabled !== false} changed={isChanged('motionEnabled')} accent={accent}
                    onToggle={() => update({ motionEnabled: draft.motionEnabled === false })} />
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.motionHelp}</p>
                <span className={`block text-[13px] px-1 pt-2 ${muted}`}>{t.defaultOpenModeLabel}</span>
                <Segmented
                  value={draft.defaultOpenMode || 'direct'}
                  onChange={(v) => update({ defaultOpenMode: v })}
                  options={[
                    { id: 'proxy', label: t.openInside },
                    { id: 'direct', label: t.openNewTab },
                  ]}
                  accent={accent}
                  isLight={isLight}
                />
              </Section>

              <Section title={t.searchEngineLabel} t={t} accent={accent} changed={isChanged('searchEngine') || isChanged('searchUrl')}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`} role="radiogroup" aria-label={t.searchEngineLabel} data-search-engines>
                  {[...SEARCH_ENGINES, { id: 'custom', name: t.searchEngineCustom }].map((e) => {
                    const on = (draft.searchEngine || 'google') === e.id;
                    return (
                      <button
                        key={e.id}
                        role="radio"
                        aria-checked={on}
                        onClick={() => update({ searchEngine: e.id })}
                        className="w-full flex items-center gap-3 px-4 min-h-[48px] text-left text-[15.5px]"
                        data-engine={e.id}
                      >
                        <span className="flex-1">{e.name}</span>
                        {on && <Check size={18} style={{ color: accent }} />}
                      </button>
                    );
                  })}
                </div>
                {draft.searchEngine === 'custom' && (
                  <>
                    <input
                      type="url"
                      inputMode="url"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="https://search.example.com/?q=%s"
                      value={draft.searchUrl || ''}
                      onChange={(e) => update({ searchUrl: e.target.value.trim() })}
                      aria-label={t.searchEngineUrl}
                      className={`w-full px-3.5 py-3 r-control border outline-none text-[16px] ${field}`}
                      data-search-url
                    />
                    <p className={`text-[13px] px-1 ${draft.searchUrl && !validSearchUrl(draft.searchUrl) ? 'text-rose-400' : muted}`}>{t.searchEngineUrlHelp}</p>
                  </>
                )}
                <p className={`text-[13px] px-1 ${muted}`}>{t.searchEngineHelp}</p>
              </Section>
            </>
          )}

          {page === 'widgets' && (
            <>
              <Section title={t.homeWidgets} t={t} accent={accent}
>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  {onEditWidgets && (
                    <button
                      onClick={() => {
                        if (dirty) setConfirmClose(true);
                        else onEditWidgets();
                      }}
                      className="w-full px-4 py-3.5 flex items-center gap-3 text-left"
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-medium">{t.editWidgets}</span>
                        <span className={`block text-[13px] ${muted}`}>{t.editWidgetsHint}</span>
                      </span>
                      <ChevronRight size={18} className={muted} />
                    </button>
                  )}
                </div>
              </Section>

              <Section title={t.widgetBgLabel} t={t} accent={accent} changed={isChanged('widgetBg')}>
                <div className={`liquid-glass border p-4 ${cardBg}`}>
                  <Segmented
                    value={draft.widgetBg === 'solid' ? 'solid' : 'glass'}
                    onChange={(v) => update({ widgetBg: v })}
                    options={[
                      { id: 'glass', label: t.widgetBgGlass },
                      { id: 'solid', label: t.widgetBgSolid },
                    ]}
                    accent={accent}
                    isLight={isLight}
                  />
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.widgetBgHelp}</p>
              </Section>

            </>
          )}

          {page === 'navbar' && (
            <>
              <Section title={t.navBar} t={t} accent={accent} changed={isChanged('navStyle') || isChanged('navPosition') || isChanged('navContent') || isChanged('dockApps')}>
                <div className={`liquid-glass border p-4 space-y-4 ${cardBg}`}>
                  <NavPreview mode={draft.navStyle || 'expanded'} position={draft.navPosition || 'center'} accent={accent} isLight={isLight} />
                  <div>
                    <span className={`block text-[13px] mb-1.5 ${muted}`}>{t.navStyleLabel}</span>
                    <Segmented
                      value={draft.navStyle || 'expanded'}
                      onChange={(v) => update({ navStyle: v })}
                      options={[
                        { id: 'expanded', label: t.navExpanded },
                        { id: 'collapsed', label: t.navCollapsed },
                      ]}
                      accent={accent}
                      isLight={isLight}
                    />
                  </div>
                  {(draft.navStyle || 'expanded') === 'expanded' && (
                    <div>
                      <span className={`block text-[13px] mb-1.5 ${muted}`}>{t.navContentLabel}</span>
                      <Segmented
                        value={draft.navContent === 'apps' ? 'apps' : 'tabs'}
                        onChange={(v) => update({ navContent: v })}
                        options={[
                          { id: 'tabs', label: t.navContentTabs },
                          { id: 'apps', label: t.navContentApps },
                        ]}
                        accent={accent}
                        isLight={isLight}
                      />
                    </div>
                  )}
                  {(draft.navStyle || 'expanded') === 'expanded' && draft.navContent === 'apps' && (() => {
                    const chosen = Array.isArray(draft.dockApps) && draft.dockApps.length ? draft.dockApps.filter((id) => apps.some((a) => a.id === id)) : apps.slice(0, 4).map((a) => a.id);
                    const toggle = (id) =>
                      update({ dockApps: chosen.includes(id) ? chosen.filter((x) => x !== id) : chosen.length >= 5 ? chosen : [...chosen, id] });
                    return (
                      <div data-dock-picker>
                        <span className={`block text-[13px] mb-1.5 ${muted}`}>{t.dockAppsLabel.replace('{n}', chosen.length)}</span>
                        <div className={`flex items-center justify-around gap-2 p-2.5 mb-2 r-tile ${isLight ? 'bg-slate-900/[0.05]' : 'bg-white/[0.06]'}`}>
                          {chosen.length === 0 && <span className={`text-[13px] ${muted}`}>{t.dockAppsEmpty}</span>}
                          {chosen.map((id) => {
                            const a = apps.find((x) => x.id === id);
                            return a ? (
                              <button key={id} onClick={() => toggle(id)} aria-label={`${t.remove} ${appLabel(a)}`} className="relative">
                                {renderAppIcon?.(a, 'md')}
                                <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-slate-600/95 text-white flex items-center justify-center text-[13px] font-bold ring-1 ring-white/25">−</span>
                              </button>
                            ) : null;
                          })}
                        </div>
                        <div className="max-h-[260px] overflow-y-auto overscroll-contain space-y-1 pr-1">
                          {apps.map((a) => {
                            const on = chosen.includes(a.id);
                            return (
                              <button
                                key={a.id}
                                onClick={() => toggle(a.id)}
                                disabled={!on && chosen.length >= 5}
                                aria-pressed={on}
                                className={`w-full flex items-center gap-3 p-1.5 r-tile text-left disabled:opacity-40 ${isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/5'}`}
                              >
                                {renderAppIcon?.(a, 'xs')}
                                <span className="flex-1 min-w-0 truncate text-[14.5px]">{appLabel(a)}</span>
                                <span
                                  className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                                  style={on ? { backgroundColor: accent, borderColor: accent, color: '#fff' } : { borderColor: isLight ? 'rgba(15,23,42,.25)' : 'rgba(255,255,255,.3)' }}
                                >
                                  {on && <Check size={12} strokeWidth={3.4} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <p className={`mt-2 text-[12.5px] ${muted}`}>{t.dockAppsHelp}</p>
                      </div>
                    );
                  })()}
                  <div>
                    <span className={`block text-[13px] mb-1.5 ${muted}`}>{t.navPositionLabel}</span>
                    <Segmented
                      value={draft.navPosition || 'center'}
                      onChange={(v) => update({ navPosition: v })}
                      options={[
                        { id: 'left', label: t.posLeft },
                        { id: 'center', label: t.posCenter },
                        { id: 'right', label: t.posRight },
                      ]}
                      accent={accent}
                      isLight={isLight}
                    />
                  </div>
                </div>
                <p className={`text-[13px] px-1 ${muted}`}>{t.navHelp}</p>
              </Section>

            </>
          )}

          {page === 'wallpaper' && (
            <>
              <Section title={t.wallpaper} changed={isChanged('wallpaper') || isChanged('customWallpaper') || isChanged('wallpaperDim')} t={t} accent={accent}>
                <div className="grid grid-cols-4 gap-2.5">
                  {WALLPAPERS.map((wp) => (
                    <button
                      key={wp.id}
                      onClick={() => update({ wallpaper: wp.id })}
                      aria-pressed={draft.wallpaper === wp.id}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <div
                        className="w-full h-14 r-tile border"
                        style={{
                          background: isLight ? wp.light : wp.dark,
                          borderColor: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)',
                          ...selectedStyle(draft.wallpaper === wp.id),
                        }}
                      />
                      <span className="text-[12px] opacity-80">{wp.name}</span>
                    </button>
                  ))}
                </div>
                <PhotoWallpaper draft={draft} update={update} t={t} isLight={isLight} accent={accent} muted={muted} cardBg={cardBg} selectedStyle={selectedStyle} />
              </Section>

              <Section title={t.appIcon} changed={isChanged('appIcon') || isChanged('appIconShape')} t={t} accent={accent}>
                <div className={`liquid-glass border p-4 space-y-4 ${cardBg}`}>
                  <div className="flex items-center gap-4">
                    <img src={appIconUrl(draft)} alt="" className="w-[68px] h-[68px] rounded-[22.5%] shadow-lg shrink-0" />
                    <div className="grid grid-cols-4 gap-2.5 flex-1 min-w-0 max-w-[196px]" role="radiogroup" aria-label={t.appIconColor}>
                      {APP_ICON_COLORS.map((c) => (
                        <button
                          key={c.id}
                          role="radio"
                          aria-checked={draft.appIcon === c.id}
                          aria-label={c.name}
                          title={c.name}
                          onClick={() => update({ appIcon: c.id })}
                          className="w-full max-w-10 aspect-square rounded-[24%] overflow-hidden"
                          style={draft.appIcon === c.id ? { boxShadow: `0 0 0 2px var(--base), 0 0 0 4px ${accent}` } : undefined}
                        >
                          <img src={appIconUrl(draft, undefined, c.id)} alt="" className="w-full h-full" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <Segmented
                    value={APP_ICON_SHAPES.includes(draft.appIconShape) ? draft.appIconShape : 'grid'}
                    onChange={(v) => update({ appIconShape: v })}
                    options={APP_ICON_SHAPES.map((id) => ({ id, label: t[`iconShape_${id}`] }))}
                    accent={accent}
                    isLight={isLight}
                  />
                </div>
              </Section>
            </>
          )}

          {page === 'apps' && (
            <>
              <p className={`px-1 text-[13px] leading-snug ${muted}`}>{t.linkedAppsHelp}</p>
              <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`} data-linked-list>
                  <SettingsRow
                    icon={<Package size={18} />}
                    iconColor="#ec4899"
                    title="AppManager Pro"
                    subtitle={server.conf?.appManagerTokenSet ? t.amTokenOn : t.amTokenOff}
                    accent={accent}
                    onClick={() => setPage('appmanager')}
                  />
                  <SettingsRow
                    icon={<HardDrive size={18} />}
                    iconColor="#0ea5e9"
                    title="OmniDrive Pro"
                    subtitle={server.conf?.omniDriveTokenSet ? t.odTokenOn : t.odTokenOff}
                    accent={accent}
                    onClick={() => setPage('omnidrive')}
                  />
                  <SettingsRow
                    icon={<HousePlug size={18} />}
                    iconColor="#18bcf2"
                    title="Home Assistant"
                    subtitle={server.conf?.homeAssistant?.enabled ? t.haOn : t.haOff}
                    accent={accent}
                    onClick={() => setPage('homeassistant')}
                  />
                  <SettingsRow
                    icon={<Terminal size={18} />}
                    iconColor="#f97316"
                    title="Ubuntu Update"
                    subtitle={server.conf?.ubuntuUpdateSsoCodeSet ? t.uuSsoOn : t.uuSsoOff}
                    accent={accent}
                    onClick={() => setPage('ubuntuupdate')}
                  />
                  <SettingsRow
                    icon={<ArchiveRestore size={18} />}
                    iconColor="#10b981"
                    title="Backup Manager Pro"
                    subtitle={server.conf?.backupManagerSsoCodeSet ? t.bmSsoOn : t.bmSsoOff}
                    accent={accent}
                    onClick={() => setPage('backupmanager')}
                  />
              </div>
            </>
          )}
          {page === 'ubuntuupdate' && <UbuntuUpdateCard server={server} accent={accent} isLight={isLight} t={t} />}
          {page === 'backupmanager' && <BackupManagerCard server={server} accent={accent} isLight={isLight} t={t} />}
          {page === 'appmanager' && <AppManagerCard server={server} accent={accent} isLight={isLight} t={t} />}
          {page === 'omnidrive' && <OmniDriveCard server={server} accent={accent} isLight={isLight} t={t} />}
          {page === 'omnidrive' && (
            <OmniDriveBackupCard server={server} accent={accent} isLight={isLight} t={t} Toggle={(p) => <InlineToggle {...p} accent={accent} />} />
          )}
          {page === 'homeassistant' && (
            <HomeAssistantCard server={server} accent={accent} isLight={isLight} t={t} onSaved={onRefreshAll} Toggle={(p) => <InlineToggle {...p} accent={accent} />} />
          )}

          {page === 'language' && (
            <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`} role="radiogroup" aria-label={t.language}>
              {LANGUAGES.map((l) => {
                const active = draft.lang === l.id;
                return (
                  <button
                    key={l.id}
                    role="radio"
                    aria-checked={active}
                    onClick={() => update({ lang: l.id })}
                    className={`w-full px-4 py-3.5 flex items-center justify-between text-left ${
                      isLight ? 'hover:bg-slate-900/[0.03]' : 'hover:bg-white/5'
                    }`}
                  >
                    <span>
                      <span className="block text-[15px] font-medium">{l.name}</span>
                      <span className={`block text-[13px] ${muted}`}>{l.native}</span>
                    </span>
                    {active && <Check size={20} strokeWidth={2.5} style={{ color: accent }} />}
                  </button>
                );
              })}
            </div>
          )}

          {page === 'network' && (
            <>
              <Section title={t.routingMode} changed={isChanged('routeOverride')} t={t} accent={accent}>
                <Segmented
                  value={draft.routeOverride}
                  onChange={(v) => update({ routeOverride: v })}
                  options={[
                    { id: 'auto', label: t.autoMode },
                    { id: 'lan', label: t.lanMode },
                    { id: 'tunnel', label: t.tunnelMode },
                  ]}
                  accent={accent}
                  isLight={isLight}
                />
                <p className={`text-[13px] px-1 ${muted}`}>{t.routingHelp}</p>
              </Section>
              <div className={`liquid-glass border divide-y overflow-hidden text-[14px] ${cardBg} ${rowDivider}`}>
                <InfoRow label={t.detected} value={network?.mode === 'tunnel' ? t.tunnelMode : t.lanMode} muted={muted} />
                <InfoRow label={t.viaCloudflare} value={network?.viaCloudflare ? t.yes : t.no} muted={muted} />
                <InfoRow label={t.clientIp} value={network?.clientIp || '—'} muted={muted} />
                <InfoRow label={t.serverWanIp} value={network?.serverWanIp || '—'} muted={muted} />
              </div>
              <LanIpCard server={server} accent={accent} isLight={isLight} t={t} onSaved={onRefreshAll} />
            </>
          )}

          {page === 'notify' && !isAdmin && <WebPushCard accent={accent} isLight={isLight} t={t} help={t.webPushHelpUser} />}
          {page === 'notify' && isAdmin && (
            <NotificationsPage server={server} accent={accent} isLight={isLight} t={t} Toggle={(p) => <InlineToggle {...p} accent={accent} />} />
          )}

          {page === 'wol' && <WakeOnLanPage server={server} accent={accent} isLight={isLight} t={t} />}

          {page === 'security' && (
            <SecurityPage
              t={t}
              accent={accent}
              isLight={isLight}
              authStatus={authStatus}
              onOpen={setPage}
              onLock={onLock}
              onSignOut={onSignOut}
              onRefreshAll={onRefreshAll}
              lockStyles={(
              <Section title={t.lockStyle} changed={isChanged('lockStyle')} t={t} accent={accent}>
                <div className="grid grid-cols-3 gap-2.5">
                  {['hologram', 'robot', 'classic'].map((id) => (
                    <button
                      key={id}
                      onClick={() => update({ lockStyle: id })}
                      aria-pressed={(draft.lockStyle || 'hologram') === id}
                      className={`liquid-glass border p-2.5 text-left ${cardBg}`}
                      style={selectedStyle((draft.lockStyle || 'hologram') === id)}
                    >
                      <span className={`lock-thumb lock-thumb-${id}`} style={{ '--lock-accent': accent }} aria-hidden="true">
                        <span className="lock-thumb-card">
                          <span className="lock-thumb-logo" />
                          <span className="lock-thumb-dots" />
                          <span className="lock-thumb-pad" />
                        </span>
                        {id === 'robot' && <span className="lock-thumb-bot" />}
                      </span>
                      <span className="block mt-2 text-[14px] font-semibold">{t[`lockStyle_${id}`]}</span>
                      <span className={`block text-[12px] leading-snug ${muted}`}>{t[`lockStyleDesc_${id}`]}</span>
                    </button>
                  ))}
                </div>
              </Section>
              )}
              cfInfo={(
                <Section title={t.cfTitle}>
                  <div className={`liquid-glass border p-4 flex items-start gap-3.5 ${cardBg}`}>
                    <SolidIcon color={authStatus?.ssoEmail ? '#f38020' : '#94a3b8'}><Cloud size={18} /></SolidIcon>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15.5px] font-semibold">
                        {authStatus?.ssoEmail ? t.ssoActive : authStatus?.ssoTeam ? t.ssoInactive : t.ssoOff}
                      </div>
                      {authStatus?.ssoEmail && <div className={`text-[13.5px] truncate ${muted}`}>{authStatus.ssoEmail}</div>}
                      <p className={`mt-1.5 text-[12.5px] leading-relaxed ${muted}`}>
                        {authStatus?.ssoTeam ? t.ssoTrusts.replace('{team}', authStatus.ssoTeam) : t.ssoOffHelp}
                      </p>
                    </div>
                  </div>
                </Section>
              )}
              admin={isAdmin && (
<Section title={t.administration} t={t}>
                  <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                    <SettingsRow icon={<Users size={18} />} iconColor="#6366f1" title={t.usersPage} subtitle={t.usersSubtitle} accent={accent} onClick={() => setPage('users')} />
                    <SettingsRow icon={<KeyRound size={18} />} iconColor="#0ea5e9" title={t.ssoPage} subtitle={t.ssoSubtitle} accent={accent} onClick={() => setPage('sso')} />
                  </div>
                </Section>
              )}
            />
          )}
          {page.startsWith('sec-') && (
            <SecuritySubPage id={page} t={t} accent={accent} isLight={isLight} authStatus={authStatus} onRefreshAll={onRefreshAll} />
          )}

          {page === 'users' && <UsersPage t={t} accent={accent} isLight={isLight} authStatus={authStatus} />}
          {page === 'sso' && <SSOPage t={t} accent={accent} isLight={isLight} />}

          {page === 'backup' && (
            <div className={`liquid-glass border p-4 space-y-3 ${cardBg}`}>
              <p className={`text-[14px] leading-relaxed ${muted}`}>{t.backupSubtitle}</p>
              <a
                href="/api/backup/export"
                download="home-os-backup.json"
                className="hos-btn-primary w-full h-12 r-control font-semibold text-[15.5px] text-white flex items-center justify-center gap-2"
                style={{ backgroundColor: accent }}
              >
                <Download size={16} />
                {t.exportJson}
              </a>
              <label
                className="hos-btn-ghost w-full h-12 r-control flex items-center justify-center gap-2 text-[15.5px] font-semibold cursor-pointer"
              >
                <Upload size={16} />
                <span>{t.importJson}</span>
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const res = await fetch('/api/backup/import', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: text,
                    }).catch(() => null);
                    if (res?.ok) {
                      setStatusMsg(t.backupSuccess);
                      onRefreshAll();
                    } else {
                      setStatusMsg(t.invalidBackup);
                    }
                  }}
                />
              </label>
              {statusMsg && <div className="text-center text-[14px] font-medium opacity-80">{statusMsg}</div>}
            </div>
          )}

          {page === 'about' && <AboutPage t={t} lang={draft.lang} authStatus={authStatus} health={health} isLight={isLight} accent={accent} iconSrc={appIconUrl(draft)} network={network} cardBg={cardBg} rowDivider={rowDivider} muted={muted} />}
        </div>
      </div>

      {/* SAVE BAR */}
      <SaveBar
        t={t}
        isLight={isLight}
        accent={accent}
        dirty={dirty}
        changedKeys={changedKeys}
        settings={settings}
        draft={draft}
        describe={describe}
        saveState={saveState}
        showChanges={showChanges}
        setShowChanges={setShowChanges}
        onDiscard={discard}
        onSave={save}
        onRevert={(k) => update({ [k]: settings[k] })}
        docked={docked}
      />

      {/* LEAVE WITH UNSAVED CHANGES */}
      {confirmClose && (
        <div className="absolute inset-0 z-10 bg-black/50 flex items-end sm:items-center justify-center p-3">
          <div
            role="alertdialog"
            aria-label={t.unsavedTitle}
            className={`animate-sheet w-full max-w-sm r-sheet border p-5 shadow-2xl ${
              isLight ? 'bg-white border-slate-900/10' : 'bg-[#1a1f31] border-white/10'
            }`}
            style={{ marginBottom: docked ? 'var(--dock-space)' : 'calc(var(--safe-bottom) + 8px)' }}
          >
            <div className="text-[17px] font-semibold">{t.unsavedTitle}</div>
            <p className={`mt-1 text-[14px] ${muted}`}>
              {t.unsavedDesc.replace('{n}', changedKeys.length)}
            </p>
            <div className="mt-4 grid gap-2">
              <button
                onClick={async () => {
                  if (await save()) onClose();
                  else setConfirmClose(false);
                }}
                className="hos-btn-primary h-11 rounded-full text-[15px] font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                {t.saveAndClose}
              </button>
              <button
                onClick={() => {
                  discard();
                  onDraftChange?.(settings);
                  onClose();
                }}
                className="h-11 rounded-full text-[15px] font-medium"
                style={{ color: 'var(--bad)' }}
              >
                {t.discardAndClose}
              </button>
              <button
                onClick={() => {
                  setConfirmClose(false);
                  onCancelClose?.();
                }}
                className={`h-11 rounded-full text-[15px] font-medium ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
              >
                {t.keepEditing}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const REPO = 'boystyle2010/home-os';

function RoundButton({ onClick, label, isLight, children }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="hos-round-btn w-10 h-10 shrink-0 rounded-full flex items-center justify-center"
    >
      {children}
    </button>
  );
}

const newerThan = (a, b) => {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
};

function AboutPage({ t, lang, authStatus, health, isLight, accent, iconSrc, network, cardBg, rowDivider, muted }) {
  const [latest, setLatest] = useState(null); // { tag, url } | 'error' | null
  const [checking, setChecking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const version = health?.version || 'dev';
  const isRelease = /^v?\d+\.\d+\.\d+/.test(version);

  const check = () => {
    setChecking(true);
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setLatest({ tag: d.tag_name, url: d.html_url }))
      .catch(() => setLatest('error'))
      .finally(() => setChecking(false));
  };
  useEffect(check, []);

  // Release notes of the running version (the CHANGELOG section the release was cut from).
  const [notes, setNotes] = useState(null); // { body, url } | 'error' | null
  useEffect(() => {
    if (!isRelease) return;
    fetch(`https://api.github.com/repos/${REPO}/releases/tags/v${version.replace(/^v/, '')}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setNotes({ body: d.body || '', url: d.html_url }))
      .catch(() => setNotes('error'));
  }, [version]);

  // Host facts for the Software / Server sections.
  const [sys, setSys] = useState(null);
  useEffect(() => {
    fetch('/api/system/about')
      .then((r) => (r.ok ? r.json() : null))
      .then(setSys)
      .catch(() => {});
  }, []);
  const [copied, setCopied] = useState(false);

  // Update Home OS through AppManager: AppManager backs up, updates, checks and rolls back;
  // Home OS only starts the job and shows its progress.
  const [selfName, setSelfName] = useState('');
  useEffect(() => {
    fetch('/api/system/self')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.container && setSelfName(d.container))
      .catch(() => {});
  }, []);
  const amSt = useAppManager();
  const am = selfName && amSt?.ok ? amSt.apps.find((a) => a.name === selfName) : null;
  const u = useAppUpdate(selfName);
  useEffect(() => {
    if (!u.ok) return undefined;
    const tm = setTimeout(() => clearAppCache(), 1800);
    return () => clearTimeout(tm);
  }, [u.ok]);

  const ghUpdate = isRelease && latest && latest !== 'error' && newerThan(latest.tag, version);
  const hasUpdate = ghUpdate || !!am?.hasUpdate;
  const canAmUpdate = !!am?.canUpdate;
  const newTag = ghUpdate ? latest.tag.replace(/^v/, '') : am?.remoteVersion?.replace(/^v/, '') || '';
  const standalone =
    typeof window !== 'undefined' &&
    (window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  const statusBar =
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content') || '—';
  const safeTopPx = (() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:var(--safe-top);visibility:hidden';
    document.body.appendChild(probe);
    const h = probe.getBoundingClientRect().height;
    probe.remove();
    return `${Math.round(h)}px`;
  })();
  const build = health?.commit && health.commit !== 'none' ? health.commit.slice(0, 7) : '';

  // Warn when the server builds app URLs from an address that is not the one
  // the browser uses to reach Home OS (typical after changing networks).
  const browserHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const ipLike = /^\d{1,3}(\.\d{1,3}){3}$/;
  const lanMismatch =
    health?.lanIp &&
    network?.mode !== 'tunnel' &&
    ipLike.test(browserHost) &&
    browserHost !== health.lanIp;
  const lanUnset = health && health.lanIpConfigured === false;

  const mono = 'font-[ui-monospace,SFMono-Regular,Menlo,monospace]';
  const links = [
    { icon: <Code2 size={20} />, color: isLight ? '#0f172a' : '#e2e8f0', title: t.sourceCode, sub: `github.com/${REPO}`, href: `https://github.com/${REPO}` },
    { icon: <FileText size={20} />, color: '#f5b546', title: t.releasesChangelog, sub: 'Releases · CHANGELOG.md', href: `https://github.com/${REPO}/releases` },
    { icon: <Package size={20} />, color: '#818cf8', title: t.ghcrImage, sub: `ghcr.io/${REPO}`, href: `https://github.com/${REPO}/pkgs/container/home-os` },
    { icon: <Bug size={20} />, color: '#fb7185', title: t.reportBug, sub: 'github.com/…/issues', href: `https://github.com/${REPO}/issues` },
  ];

  const fmtDate = (iso) => {
    const d = iso && iso !== 'unknown' ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime())
      ? d.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', { dateStyle: 'medium', timeStyle: 'short' })
      : '—';
  };
  const versionLabel = isRelease ? `v${version.replace(/^v/, '')}` : version;
  const software = [
    [t.aboutVersion, versionLabel],
    [t.aboutBuild, build || '—', true],
    [t.aboutBuiltAt, fmtDate(health?.builtAt)],
    [t.aboutImage, `ghcr.io/${REPO}`, true],
    [t.aboutRuntime, sys?.goVersion ? `Go ${sys.goVersion}` : '—'],
  ];
  const serverRows = [
    [t.aboutHost, sys?.hostname || '—', true],
    [t.aboutPlatform, sys ? `${sys.os} / ${sys.arch}` : '—'],
    [t.aboutKernel, sys?.kernel || '—', true],
    [t.aboutCpus, sys?.cpus ? t.aboutCpuCores.replace('{n}', sys.cpus) : '—'],
    ['Docker', health?.dockerAvailable ? t.connected : t.offline],
    [t.serverLanIp, health?.lanIp || '—', true],
    [t.aboutUptimeHost, sys ? fmtDuration(sys.hostSeconds, t, true) : '—'],
    [t.aboutUptimeApp, sys ? fmtDuration(sys.homeOsSeconds, t, true) : '—'],
  ];
  const deviceRows = [
    authStatus?.user && [t.aboutSignedInAs, `${authStatus.user.username} · ${authStatus.user.role === 'admin' ? t.roleAdmin : t.roleUser}`],
    [t.openedVia, browserHost || '—', true],
    [t.aboutMode, standalone ? 'PWA' : 'Browser'],
    [t.aboutScreen, `${window.innerWidth}×${window.innerHeight} · ×${window.devicePixelRatio || 1}`],
    ['Safe area', `${safeTopPx} · bar ${statusBar}`, true],
    [t.aboutLanguage, lang === 'en' ? 'English' : 'Tiếng Việt'],
  ].filter(Boolean);

  // Headings and bullets from the release notes. The matrix style leads with
  // the component list; What's New shows the "What's Changed" section.
  const noteBlocks = (() => {
    if (!notes || notes === 'error') return [];
    const clean = (x) => x.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    const lines = notes.body.split('\n');
    const hasChanges = lines.some((raw) => /what'?s changed/i.test(raw));
    const out = [];
    let keep = !hasChanges;
    for (const raw of lines) {
      const line = raw.trim();
      if (/^#{2,4}\s/.test(line)) {
        const h = clean(line.replace(/^#+\s*/, ''));
        if (hasChanges) {
          if (/what'?s changed/i.test(h)) {
            keep = true;
            out.push({ h });
          } else keep = false;
        } else if (/component|package integrity|version matrix/i.test(h)) {
          keep = false;
        } else {
          keep = true;
          out.push({ h });
        }
        continue;
      }
      if (!keep) continue;
      if (/^[-*]\s/.test(line)) out.push({ li: clean(line.slice(2)) });
    }
    return out;
  })();
  const noteItems = noteBlocks.filter((b) => b.li).length;
  const shownNotes = (() => {
    const res = [];
    let n = 0;
    for (const b of noteBlocks) {
      if (b.li && n >= 8) break;
      if (b.li) n += 1;
      res.push(b);
    }
    while (res.length && res[res.length - 1].h) res.pop();
    return res;
  })();

  const copyInfo = async () => {
    const lines = [
      `Home OS ${versionLabel}`,
      ...[...software, ...serverRows, ...deviceRows].map(([k, v]) => `${k}: ${v}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked (http) */
    }
  };

  const pillBtn = 'hos-btn-ghost inline-flex h-11 px-5 rounded-full items-center gap-2 text-[15px] font-medium';
  const rows = (list) => (
    <div className={`liquid-glass border divide-y overflow-hidden text-[15px] ${cardBg} ${rowDivider}`}>
      {list.map(([k, v, isMono]) => (
        <InfoRow key={k} label={k} value={v} muted={muted} mono={isMono ? mono : ''} />
      ))}
    </div>
  );

  return (
    <>
      <div className={`liquid-glass border px-5 py-7 text-center ${cardBg}`}>
        <img src={iconSrc} alt="" className="w-[88px] h-[88px] mx-auto rounded-[22.5%] shadow-lg" />
        <h3 className="mt-4 text-[26px] font-bold tracking-tight inline-flex items-center gap-2">
          Home OS
          <ProBadge accent={accent} isLight={isLight} size="lg" />
        </h3>
        <p className={`mt-1.5 text-[15px] leading-relaxed max-w-sm mx-auto ${muted}`}>{t.aboutDesc}</p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span
            className={`px-3 py-1 rounded-lg border text-[14px] ${mono}`}
            style={{ color: accent, borderColor: `${accent}55`, backgroundColor: `${accent}14` }}
          >
            {versionLabel}
          </span>
          {hasUpdate && newTag && (
            <span className={`px-3 py-1 rounded-lg border text-[14px] text-amber-500 border-amber-400/50 bg-amber-400/10 ${mono}`}>
              → v{newTag}
            </span>
          )}
        </div>
        <p className={`mt-4 text-[13px] ${muted}`}>{t.aboutMadeWith}</p>
      </div>

      <Section title={t.aboutUpdateTitle} t={t}>
        <div className={`liquid-glass border px-4 py-4 ${cardBg}`}>
          <div className="flex items-center gap-3.5">
            <SolidIcon color={hasUpdate ? '#f59e0b' : '#22c55e'}>
              {hasUpdate ? <ArrowUpCircle size={18} /> : <Check size={18} />}
            </SolidIcon>
            <div className="min-w-0 flex-1">
              <div className="text-[16.5px] font-semibold">
                {hasUpdate && newTag ? `Home OS v${newTag}` : latest === 'error' ? t.checkFailed : latest ? t.upToDate : t.checking}
              </div>
              <div className={`text-[14px] ${muted}`}>
                {hasUpdate && !canAmUpdate ? t.amUpdateNeedsManager : `${t.aboutVersion} ${versionLabel}`}
              </div>
            </div>
          </div>

          {u.state && (
            <div className="mt-4" data-self-update>
              <div className="flex items-center gap-2 text-[14px] font-semibold" style={{ color: u.error ? 'var(--bad)' : u.ok ? 'var(--ok)' : undefined }}>
                {u.busy ? <Loader2 size={16} className="animate-spin shrink-0" /> : u.ok ? <Check size={16} className="shrink-0" /> : null}
                <span className="flex-1">{u.busy ? stageLabel(t, u.progress) : u.ok ? t.amUpdateDone : t.amUpdateFailed}</span>
                {u.busy && <span className="tabular-nums opacity-70">{u.progress?.percent ?? 0}%</span>}
              </div>
              {u.busy && <UpdateProgress progress={u.progress} color={accent} className="mt-2" />}
              <p className={`mt-2 text-[12.5px] leading-snug ${u.error ? '' : muted}`} style={u.error ? { color: 'var(--bad)' } : undefined}>
                {u.busy ? t.amSafeNote : u.ok ? t.amReloading : updateErrorText(t, u.error)}
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {hasUpdate && canAmUpdate && !u.busy && !u.ok ? (
              <button
                onClick={() => startAppUpdate(selfName)}
                className="inline-flex h-11 px-6 rounded-full items-center gap-2 font-semibold text-[15px] text-white shadow-lg"
                style={{ background: 'linear-gradient(180deg,#f0a640,#d9771f)', boxShadow: '0 10px 24px -10px rgba(217,119,31,.7)' }}
                data-self-update-go
              >
                <ArrowUpCircle size={18} />
                {u.error ? t.amRetry : t.amUpdate}
              </button>
            ) : u.busy || u.ok ? null : hasUpdate ? (
              <a
                href={latest?.url || `https://github.com/${REPO}/releases`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 px-6 rounded-full items-center font-semibold text-[15px] text-white shadow-lg"
                style={{ background: 'linear-gradient(180deg,#f0a640,#d9771f)', boxShadow: '0 10px 24px -10px rgba(217,119,31,.7)' }}
              >
                {t.viewUpdate}
              </a>
            ) : (
              <button onClick={check} disabled={checking} className={pillBtn}>
                <RefreshCw size={16} className={checking ? 'animate-spin' : ''} />
                {checking
                  ? t.checking
                  : latest && !isRelease && latest !== 'error'
                  ? t.latestRelease.replace('{v}', latest.tag.replace(/^v/, ''))
                  : t.checkUpdates}
              </button>
            )}
            <button
              onClick={async () => {
                setClearing(true);
                await clearAppCache();
              }}
              disabled={clearing}
              className={pillBtn}
              title={t.clearCacheHint}
            >
              {clearing ? <Loader2 size={16} className="animate-spin" /> : <Eraser size={16} />}
              {clearing ? t.clearingCache : t.clearCache}
            </button>
          </div>
          <p className={`mt-2.5 text-[12.5px] ${muted}`}>{t.clearCacheHint}</p>
        </div>
      </Section>

      {isRelease && (
        <Section title={t.aboutWhatsNew.replace('{v}', versionLabel)} t={t}>
          <div className={`liquid-glass border px-4 py-4 text-[14.5px] leading-relaxed ${cardBg}`} data-release-notes>
            {notes === null ? (
              <div className={`flex items-center gap-2 ${muted}`}>
                <Loader2 size={16} className="animate-spin" /> {t.checking}
              </div>
            ) : notes === 'error' || !shownNotes.length ? (
              <p className={muted}>{t.aboutNotesEmpty}</p>
            ) : (
              <div className="space-y-1.5">
                {shownNotes.map((b, i) =>
                  b.h ? (
                    <div key={i} className={`pt-1.5 first:pt-0 text-[12px] font-semibold uppercase tracking-[0.14em] ${muted}`}>{b.h}</div>
                  ) : (
                    <div key={i} className="flex gap-2.5">
                      <span className="mt-[9px] w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: accent }} />
                      <span className="min-w-0 line-clamp-3">{b.li}</span>
                    </div>
                  )
                )}
              </div>
            )}
            <a
              href={notes && notes !== 'error' ? notes.url : `https://github.com/${REPO}/releases`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-[14.5px] font-semibold"
              style={{ color: accent }}
            >
              {t.aboutAllNotes}
              {noteItems > 8 && <span className="opacity-70">(+{noteItems - 8})</span>}
              <ExternalLink size={14} />
            </a>
          </div>
        </Section>
      )}

      <Section title={t.aboutSoftware} t={t}>{rows(software)}</Section>
      <Section title={t.aboutServer} t={t}>{rows(serverRows)}</Section>
      {(lanMismatch || lanUnset) && (
        <div
          className="r-tile border px-4 py-3 text-[14px] leading-relaxed"
          style={{ borderColor: 'rgba(245,181,70,.45)', background: 'rgba(245,181,70,.1)' }}
        >
          <div className="font-semibold text-amber-500">{t.lanWarnTitle}</div>
          <p className="mt-1 opacity-85">
            {(lanUnset ? t.lanUnsetDesc : t.lanMismatchDesc)
              .replace('{server}', health?.lanIp || '')
              .replace('{browser}', browserHost)}
          </p>
        </div>
      )}
      <Section title={t.aboutThisDevice} t={t}>{rows(deviceRows)}</Section>
      <div className="flex justify-center">
        <button onClick={copyInfo} className={pillBtn} data-copy-info>
          {copied ? <Check size={16} style={{ color: 'var(--ok)' }} /> : <Copy size={16} />}
          {copied ? t.aboutCopied : t.aboutCopy}
        </button>
      </div>

      <Section title={t.aboutLinks} t={t}>
        <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
          {links.map((l) => (
            <a
              key={l.title}
              href={l.href}
              target="_blank"
              rel="noreferrer"
              className="settings-row flex items-center gap-3.5 px-4 py-3.5"
            >
              <span style={{ color: l.color }} className="shrink-0">{l.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16.5px] font-semibold">{l.title}</span>
                <span className={`block text-[13px] truncate ${muted} ${mono}`}>{l.sub}</span>
              </span>
              <ExternalLink size={18} className="opacity-40 shrink-0" />
            </a>
          ))}
        </div>
      </Section>
      {/* Copyright: same wording as the rest of the family (OmniDrive Pro, Backup Manager Pro, AppManager Pro) */}
      <Section title={t.aboutCopyright} t={t}>
        <div className={`liquid-glass border p-5 space-y-2.5 text-[14px] leading-relaxed ${cardBg} ${muted}`}>
          <p>
            Copyright © {Math.max(2026, new Date().getFullYear())}{' '}
            <a href="https://github.com/boystyle2010" target="_blank" rel="noreferrer" className="font-semibold" style={{ color: accent }}>boystyle2010</a>
            {' '}(Minh Hua). {t.aboutRights}
          </p>
          <p>{t.aboutLegalText}</p>
          <p>{t.aboutOssText}</p>
        </div>
      </Section>
      <p className={`text-center text-[13px] leading-relaxed px-4 ${muted}`}>
        {t.aboutLoveBy} <Heart size={14} className="inline -mt-0.5 text-rose-500 fill-current" /> {t.aboutCredit}
      </p>
    </>
  );
}



function PreviewCard({ t, cardBg, children }) {
  return (
    <div className="space-y-2">
      <div className="text-[12.5px] font-semibold uppercase tracking-[0.16em] opacity-55 px-5">{t.preview}</div>
      <div className={`liquid-glass border p-4 ${cardBg}`}>{children}</div>
    </div>
  );
}

function Segmented({ value, onChange, options, accent, isLight }) {
  return (
    <div
      className={`grid gap-1 p-1 r-control ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="radiogroup"
    >
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={String(o.id)}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className={`h-10 r-inner text-[14px] transition ${
              active ? `font-semibold ${isLight ? 'glass-pill-light' : 'glass-pill'}` : 'font-medium opacity-70 hover:opacity-100'
            }`}
            style={active ? { color: accent } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Coloured shapes behind the glass sample in the Appearance preview.
function GlassBlobs({ accent }) {
  return (
    <>
      <span aria-hidden className="absolute w-12 h-12 rounded-full" style={{ left: '8%', top: 10, backgroundColor: accent }} />
      <span aria-hidden className="absolute w-10 h-10 rounded-full" style={{ left: '38%', top: 30, backgroundColor: '#ec4899' }} />
      <span aria-hidden className="absolute w-14 h-14 rounded-full" style={{ right: '10%', top: 4, backgroundColor: '#f59e0b' }} />
    </>
  );
}

function Slider({ label, value, unit, min, max, onChange, accent, muted }) {
  return (
    <label className="block">
      <span className="flex justify-between text-[14px] mb-2">
        <span>{label}</span>
        <span className={`tabular-nums ${muted}`}>
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
        style={{ accentColor: accent }}
      />
    </label>
  );
}

function GridPreview({ cols, accent, isLight }) {
  return (
    <div
      className={`grid gap-1.5 p-3 r-tile ${isLight ? 'bg-slate-900/[0.04]' : 'bg-white/[0.04]'}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {Array.from({ length: cols * 2 }).map((_, i) => (
        <div
          key={i}
          className="aspect-square rounded-[23%]"
          style={{ backgroundColor: i === 0 ? accent : isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)' }}
        />
      ))}
    </div>
  );
}

function InfoRow({ label, value, muted, mono = '' }) {
  return (
    <div className="px-4 py-3 flex items-center justify-between gap-4">
      <span className={`shrink-0 ${muted}`}>{label}</span>
      <span className={`font-medium tabular-nums truncate text-right ${mono}`}>{value}</span>
    </div>
  );
}



// Tinted rounded icon (OmniDrive Settings rows): light tint, coloured outline glyph.
function IconTile({ color, isLight, children }) {
  return (
    <span
      className="w-11 h-11 rounded-[13px] grid place-items-center shrink-0 border"
      style={{ color, backgroundColor: `${color}${isLight === false ? '24' : '17'}`, borderColor: `${color}${isLight === false ? '50' : '3d'}` }}
    >
      {children}
    </span>
  );
}

function Switch({ checked, accent, onToggle, label }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="w-[51px] h-[31px] rounded-full p-0.5 transition-colors shrink-0"
      style={{ backgroundColor: checked ? accent : 'rgba(148,163,184,0.35)' }}
    >
      <div className={`w-[27px] h-[27px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

function ToggleRow({ label, checked, accent, onToggle, changed }) {
  return (
    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
      <span className="text-[15px] font-medium flex items-center gap-2">
        {label}
        {changed && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />}
      </span>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className="w-[51px] h-[31px] rounded-full p-0.5 transition-colors shrink-0"
        style={{ backgroundColor: checked ? accent : 'rgba(148,163,184,0.35)' }}
      >
        <div
          className={`w-[27px] h-[27px] rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

function InlineToggle({ label, checked, onToggle, accent }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[15px]">{label}</span>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className="w-[51px] h-[31px] rounded-full p-0.5 transition-colors shrink-0"
        style={{ backgroundColor: checked ? accent : 'rgba(148,163,184,0.35)' }}
      >
        <div className={`w-[27px] h-[27px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
    </div>
  );
}

function PhotoWallpaper({ draft, update, t, isLight, accent, muted, selectedStyle }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const od = useOmniDrive();
  const active = draft.wallpaper === 'custom' && draft.customWallpaper;
  const src = draft.customWallpaper ? `/api/icons/file/${encodeURIComponent(draft.customWallpaper.slice(4))}` : null;

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/wallpaper', { method: 'POST', body: file });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      update({ wallpaper: 'custom', customWallpaper: d.image });
    } catch (e) {
      setError(e.message || t.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  // A photo from OmniDrive (core Files app), copied into Home OS like an upload.
  const fromFiles = async (path) => {
    setError('');
    try {
      const res = await fetch('/api/omnidrive/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, kind: 'wallpaper' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error);
      update({ wallpaper: 'custom', customWallpaper: d.image });
    } catch (e) {
      setError(e.message || t.fromFilesFailed);
    } finally {
      setPicking(false);
    }
  };

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center gap-3">
        <button
          onClick={() => (draft.customWallpaper ? update({ wallpaper: 'custom' }) : null)}
          aria-pressed={!!active}
          className="w-[72px] h-14 r-tile border shrink-0 bg-cover bg-center"
          style={{
            // one shorthand only: React clears background-image when a removed "background" is unset
            background: src ? `center / cover no-repeat url("${src}")` : isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.06)',
            borderColor: isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.12)',
            ...selectedStyle(!!active),
          }}
          aria-label={t.photoWallpaper}
        />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium">{t.photoWallpaper}</div>
          <label className="text-[14px] font-medium cursor-pointer" style={{ color: accent }}>
            {busy ? t.saving : draft.customWallpaper ? t.photoChange : t.photoChoose}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          {od?.ok && (
            <button type="button" onClick={() => setPicking(true)} className="ml-4 text-[14px] font-medium" style={{ color: accent }} data-wallpaper-from-files>
              {t.fromFiles}
            </button>
          )}
          {picking && <FilesPicker mode="image" onPick={fromFiles} onClose={() => setPicking(false)} t={t} isLight={isLight} accent={accent} />}
        </div>
      </div>
      {error && <p className="text-[13px]" style={{ color: 'var(--bad)' }}>{error}</p>}
      {active && (
        <label className="block">
          <span className="flex justify-between text-[14px] mb-2">
            <span>{t.wallpaperDimLabel}</span>
            <span className={`tabular-nums ${muted}`}>{draft.wallpaperDim ?? 30}%</span>
          </span>
          <input type="range" min={0} max={80} value={draft.wallpaperDim ?? 30}
            onChange={(e) => update({ wallpaperDim: Number(e.target.value) })} className="w-full" style={{ accentColor: accent }} />
        </label>
      )}
    </div>
  );
}
