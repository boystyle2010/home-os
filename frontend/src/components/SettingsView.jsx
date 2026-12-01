import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Globe,
  Info,
  LayoutGrid,
  Lock,
  Palette,
  RotateCcw,
  ShieldCheck,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { ACCENT_PRESETS, PWA_ICONS, UI_STYLES, WALLPAPERS } from '../constants';
import { translations } from '../i18n';
import AppIcon from './AppIcon';
import ClockWidget from './ClockWidget';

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
  appearance: ['accent', 'fontScale', 'uiStyle', 'iconStyle', 'glassBlur', 'glassOpacity', 'wallpaper', 'appIcon'],
  clock: ['clockStyle', 'use24h', 'showSeconds', 'dateFormat'],
  layout: ['mobileCols', 'desktopCols'],
  language: ['lang'],
  network: ['routeOverride'],
};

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
      return [t.themeColor, value.toUpperCase()];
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
      return [t.wallpaper, WALLPAPERS.find((w) => w.id === value)?.name || value];
    case 'appIcon':
      return [t.appIcon, PWA_ICONS.find((i) => i.id === value)?.name || value];
    case 'clockStyle':
      return [t.clockStyle, named(CLOCK_STYLES, value)];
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
  onRefreshAll,
}) {
  const [draft, setDraft] = useState(settings);
  const [page, setPage] = useState('root');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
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

  const cardBg = isLight
    ? 'bg-white border-slate-900/8 text-slate-900'
    : 'bg-white/[0.05] border-white/[0.07] text-slate-100';
  const rowDivider = isLight ? 'divide-slate-900/8' : 'divide-white/8';
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const field = isLight
    ? 'bg-slate-900/[0.04] border-slate-900/10'
    : 'bg-white/[0.06] border-white/15';

  const titles = {
    root: t.settings,
    appearance: t.appearance,
    clock: t.clockDate,
    layout: t.layout,
    language: t.language,
    network: t.routingMode,
    security: t.securityPin,
    backup: t.backupRestore,
    about: t.about,
  };

  const selectedStyle = (active) =>
    active ? { borderColor: accent, boxShadow: `0 0 0 1px ${accent}` } : undefined;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col animate-sheet ${
        isLight ? 'bg-[#f2f4f9] text-slate-900' : 'bg-[#0d1120] text-slate-100'
      }`}
      role="dialog"
      aria-label={t.settings}
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 px-3 pb-3 border-b ${
          isLight ? 'border-slate-900/8' : 'border-white/[0.07]'
        }`}
        style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}
      >
        <div className="w-24">
          {page !== 'root' && (
            <button
              onClick={() => setPage('root')}
              className="h-9 pl-1 pr-2 rounded-full flex items-center text-[15px] font-medium"
              style={{ color: accent }}
            >
              <ChevronLeft size={22} />
              {t.settings}
            </button>
          )}
        </div>
        <h2 className="text-[17px] font-semibold tracking-tight truncate">{titles[page]}</h2>
        <div className="w-24 flex justify-end">
          <button
            onClick={requestClose}
            aria-label={t.closeSettings}
            className={`w-9 h-9 rounded-full flex items-center justify-center ${
              isLight ? 'bg-slate-900/5 hover:bg-slate-900/10' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="px-4 py-5 max-w-xl w-full mx-auto space-y-6 pb-40">
          {page === 'root' && (
            <>
              <Section title={t.themeLabel} changed={isChanged('themeMode')} t={t} accent={accent}>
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
              </Section>

              <Section title={t.personalization} t={t}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <SettingsRow
                    icon={<Palette size={18} />}
                    iconColor="#ec4899"
                    title={t.appearance}
                    subtitle={`${ICON_STYLES.find((s) => s.id === draft.iconStyle)?.label} · ${UI_STYLES[draft.uiStyle]?.label} · ${WALLPAPERS.find((w) => w.id === draft.wallpaper)?.name}`}
                    changed={pageChanged('appearance')}
                    accent={accent}
                    onClick={() => setPage('appearance')}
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

              <Section title={t.networkRouting} t={t}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <SettingsRow
                    icon={<Wifi size={18} />}
                    iconColor="#f59e0b"
                    title={t.routingMode}
                    subtitle={`${describe('routeOverride', draft.routeOverride, t)[1]} · ${t.detected}: ${
                      network?.mode === 'tunnel' ? t.tunnelMode : t.lanMode
                    }`}
                    changed={pageChanged('network')}
                    accent={accent}
                    onClick={() => setPage('network')}
                  />
                </div>
              </Section>

              <Section title={t.securityBackup} t={t}>
                <div className={`liquid-glass border divide-y overflow-hidden ${cardBg} ${rowDivider}`}>
                  <SettingsRow
                    icon={<ShieldCheck size={18} />}
                    iconColor="#ef4444"
                    title={t.securityPin}
                    subtitle={authStatus?.pinEnabled ? t.pinStatusOn : t.pinStatusOff}
                    accent={accent}
                    onClick={() => {
                      setStatusMsg('');
                      setPage('security');
                    }}
                  />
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
                </div>
              </Section>

              <Section title={t.other} t={t}>
                <div className={`liquid-glass border overflow-hidden ${cardBg}`}>
                  <SettingsRow
                    icon={<Info size={18} />}
                    iconColor="#64748b"
                    title={t.about}
                    subtitle={`Home OS ${health?.version || 'dev'}`}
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
                <div
                  className="mt-3 h-14 border"
                  style={{
                    background: isLight
                      ? WALLPAPERS.find((w) => w.id === draft.wallpaper)?.light
                      : WALLPAPERS.find((w) => w.id === draft.wallpaper)?.dark,
                    borderRadius: Math.min(UI_STYLES[draft.uiStyle]?.radius ?? 22, 22),
                    borderColor: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <div
                    className="m-2.5 h-9 border"
                    style={{
                      backdropFilter: `blur(${draft.glassBlur}px)`,
                      WebkitBackdropFilter: `blur(${draft.glassBlur}px)`,
                      background: `rgba(255,255,255,${draft.glassOpacity / 100})`,
                      borderColor: 'rgba(255,255,255,0.15)',
                      borderRadius: Math.min(UI_STYLES[draft.uiStyle]?.radius ?? 22, 16),
                    }}
                  />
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
                            boxShadow: active ? `0 0 0 2px ${isLight ? '#fff' : '#0d1120'}, 0 0 0 4px ${c.hex}` : undefined,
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
                    max={36}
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

              <Section title={t.wallpaper} changed={isChanged('wallpaper')} t={t} accent={accent}>
                <div className="grid grid-cols-4 gap-2.5">
                  {WALLPAPERS.map((wp) => (
                    <button
                      key={wp.id}
                      onClick={() => update({ wallpaper: wp.id })}
                      aria-pressed={draft.wallpaper === wp.id}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <div
                        className="w-full h-14 rounded-xl border"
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
              </Section>

              <Section title={t.appIcon} changed={isChanged('appIcon')} t={t} accent={accent}>
                <div className="grid grid-cols-4 gap-2.5">
                  {PWA_ICONS.map((ic) => (
                    <button
                      key={ic.id}
                      onClick={() => update({ appIcon: ic.id })}
                      aria-pressed={draft.appIcon === ic.id}
                      className={`liquid-glass border p-2.5 flex flex-col items-center gap-1.5 ${cardBg}`}
                      style={selectedStyle(draft.appIcon === ic.id)}
                    >
                      <img src={ic.src} alt="" className="w-11 h-11 rounded-xl" />
                      <span className="text-[12px]">{ic.name}</span>
                    </button>
                  ))}
                </div>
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
            </>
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
            </>
          )}

          {page === 'security' && (
            <div className="space-y-4">
              <p className={`text-[13px] px-1 ${muted}`}>{t.securityNote}</p>
              <div className={`liquid-glass border p-4 text-[14px] ${cardBg}`}>
                <div className="font-medium">{authStatus?.ssoEmail ? t.ssoActive : t.ssoInactive}</div>
                {authStatus?.ssoEmail && <div className={`mt-0.5 ${muted}`}>{authStatus.ssoEmail}</div>}
              </div>

              <div className={`liquid-glass border p-4 space-y-3 ${cardBg}`}>
                {authStatus?.pinEnabled && (
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder={t.currentPin}
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    className={`w-full px-3.5 py-3 rounded-xl border outline-none text-[16px] ${field}`}
                  />
                )}
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={t.newPin}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className={`w-full px-3.5 py-3 rounded-xl border outline-none text-[16px] ${field}`}
                />
                <button
                  onClick={async () => {
                    const res = await fetch('/api/auth/pin', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ currentPin, newPin }),
                    }).catch(() => null);
                    if (res?.ok) {
                      setCurrentPin('');
                      setNewPin('');
                      setStatusMsg(newPin ? t.pinUpdated : t.pinRemoved);
                      onRefreshAll();
                    } else {
                      setStatusMsg(t.wrongPin);
                    }
                  }}
                  className="w-full py-3 rounded-xl font-semibold text-white text-[15px]"
                  style={{ backgroundColor: accent }}
                >
                  {t.savePin}
                </button>
                {statusMsg && <div className="text-center text-[14px] font-medium opacity-80">{statusMsg}</div>}
              </div>

              {authStatus?.pinEnabled && (
                <button
                  onClick={onLock}
                  className="w-full py-3 rounded-2xl border text-[14px] font-semibold flex items-center justify-center gap-2"
                  style={{ color: 'var(--bad)', borderColor: 'color-mix(in srgb, var(--bad) 40%, transparent)' }}
                >
                  <Lock size={15} />
                  {t.lockNow}
                </button>
              )}
            </div>
          )}

          {page === 'backup' && (
            <div className="space-y-4">
              <a
                href="/api/backup/export"
                download="home-os-backup.json"
                className="w-full py-3.5 rounded-2xl font-semibold text-[15px] text-white flex items-center justify-center gap-2"
                style={{ backgroundColor: accent }}
              >
                <Download size={16} />
                {t.exportJson}
              </a>
              <label
                className={`liquid-glass border p-4 flex items-center justify-center gap-2 text-[15px] font-semibold cursor-pointer ${cardBg}`}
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

          {page === 'about' && (
            <div className={`liquid-glass border p-6 text-center space-y-3 ${cardBg}`}>
              <img src={`/icons/homeos-${draft.appIcon}.svg`} alt="" className="w-20 h-20 mx-auto rounded-2xl shadow-lg" />
              <h3 className="text-xl font-bold">Home OS</h3>
              <p className={`text-[14px] max-w-xs mx-auto ${muted}`}>{t.aboutDesc}</p>
              <div className="flex justify-center gap-2 pt-1 text-[13px]">
                <span className={`px-3 py-1 rounded-full ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
                  {health?.version || 'dev'}
                </span>
                <span
                  className="px-3 py-1 rounded-full"
                  style={{
                    color: health?.dockerAvailable ? 'var(--ok)' : 'var(--bad)',
                    background: health?.dockerAvailable ? 'rgba(61,220,151,0.12)' : 'rgba(255,107,107,0.12)',
                  }}
                >
                  Docker: {health?.dockerAvailable ? t.connected : t.offline}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SAVE BAR */}
      {(dirty || saveState === 'saved' || saveState === 'error') && (
        <div
          className="absolute inset-x-0 bottom-0 px-3 pointer-events-none"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
        >
          <div
            className={`pointer-events-auto animate-sheet max-w-xl mx-auto rounded-[24px] border shadow-2xl ${
              isLight ? 'bg-white border-slate-900/10' : 'bg-[#1a1f31] border-white/10'
            }`}
            role="region"
            aria-live="polite"
            aria-label={t.unsavedTitle}
          >
            {showChanges && dirty && (
              <ul className={`px-4 pt-3 pb-1 space-y-1.5 max-h-48 overflow-y-auto text-[13.5px] border-b ${isLight ? 'border-slate-900/8' : 'border-white/8'}`}>
                {changedKeys.map((k) => {
                  const [label, before] = describe(k, settings[k], t);
                  const [, after] = describe(k, draft[k], t);
                  return (
                    <li key={k} className="flex items-center justify-between gap-3">
                      <span className={`truncate ${muted}`}>{label}</span>
                      <span className="flex items-center gap-1.5 shrink-0 font-medium">
                        {k === 'accent' && <span className="w-3 h-3 rounded-full" style={{ background: settings[k] }} />}
                        <span className={`line-through ${muted}`}>{before}</span>
                        <ChevronRight size={14} className={muted} />
                        {k === 'accent' && <span className="w-3 h-3 rounded-full" style={{ background: draft[k] }} />}
                        <span>{after}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex items-center gap-2 p-2 pl-4">
              <button
                onClick={() => dirty && setShowChanges((v) => !v)}
                className="flex-1 min-w-0 text-left"
                aria-expanded={showChanges}
              >
                {saveState === 'error' ? (
                  <span className="block text-[14px] font-medium" style={{ color: 'var(--bad)' }}>
                    {t.saveFailed}
                  </span>
                ) : saveState === 'saved' && !dirty ? (
                  <span className="flex items-center gap-1.5 text-[14px] font-medium" style={{ color: 'var(--ok)' }}>
                    <Check size={16} strokeWidth={3} />
                    {t.saved}
                  </span>
                ) : (
                  <>
                    <span className="block text-[14px] font-semibold">
                      {changedKeys.length === 1 ? t.unsavedCountOne : t.unsavedCount.replace('{n}', changedKeys.length)}
                    </span>
                    <span className={`block text-[12.5px] ${muted}`}>
                      {showChanges ? t.hideChanges : t.viewChanges}
                    </span>
                  </>
                )}
              </button>
              {dirty && (
                <>
                  <button
                    onClick={discard}
                    className={`h-10 px-3.5 rounded-full text-[14px] font-medium flex items-center gap-1.5 ${
                      isLight ? 'bg-slate-900/5' : 'bg-white/10'
                    }`}
                  >
                    <RotateCcw size={15} />
                    {t.discard}
                  </button>
                  <button
                    onClick={save}
                    disabled={saveState === 'saving'}
                    className="h-10 px-5 rounded-full text-[14px] font-semibold text-white disabled:opacity-60"
                    style={{ backgroundColor: accent }}
                  >
                    {saveState === 'saving' ? t.saving : t.save}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LEAVE WITH UNSAVED CHANGES */}
      {confirmClose && (
        <div className="absolute inset-0 z-10 bg-black/50 flex items-end sm:items-center justify-center p-3">
          <div
            role="alertdialog"
            aria-label={t.unsavedTitle}
            className={`animate-sheet w-full max-w-sm rounded-[24px] border p-5 shadow-2xl ${
              isLight ? 'bg-white border-slate-900/10' : 'bg-[#1a1f31] border-white/10'
            }`}
            style={{ marginBottom: 'calc(var(--safe-bottom) + 8px)' }}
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
                className="h-11 rounded-full text-[15px] font-semibold text-white"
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
                onClick={() => setConfirmClose(false)}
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

function Section({ title, children, changed, t, accent }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <span className="text-[13px] font-medium opacity-60">{title}</span>
        {changed && <ChangedTag t={t} accent={accent} />}
      </div>
      {children}
    </div>
  );
}

function ChangedTag({ t, accent }) {
  return (
    <span
      className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md"
      style={{ color: accent, backgroundColor: `${accent}1f` }}
    >
      {t?.changed}
    </span>
  );
}

function PreviewCard({ t, cardBg, children }) {
  return (
    <div className="space-y-2">
      <div className="text-[13px] font-medium opacity-60 px-1">{t.preview}</div>
      <div className={`liquid-glass border p-4 ${cardBg}`}>{children}</div>
    </div>
  );
}

function Segmented({ value, onChange, options, accent, isLight }) {
  return (
    <div
      className={`grid gap-1 p-1 rounded-2xl ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`}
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
            className={`h-10 rounded-xl text-[14px] font-medium transition ${
              active ? 'text-white shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={active ? { backgroundColor: accent } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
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
      className={`grid gap-1.5 p-3 rounded-2xl ${isLight ? 'bg-slate-900/[0.04]' : 'bg-white/[0.04]'}`}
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

function InfoRow({ label, value, muted }) {
  return (
    <div className="px-4 py-3 flex items-center justify-between gap-3">
      <span className={muted}>{label}</span>
      <span className="font-medium tabular-nums truncate">{value}</span>
    </div>
  );
}

function SettingsRow({ icon, iconColor, title, subtitle, onClick, changed, accent }) {
  return (
    <button
      onClick={onClick}
      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/5 transition"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
          style={{ backgroundColor: iconColor }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-medium truncate">{title}</div>
          {subtitle && <div className="text-[13px] opacity-55 truncate">{subtitle}</div>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {changed && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} aria-label="changed" />}
        <ChevronRight size={17} className="opacity-45" />
      </div>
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
