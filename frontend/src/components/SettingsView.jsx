import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Globe,
  Info,
  LayoutGrid,
  Lock,
  Moon,
  Palette,
  ShieldCheck,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { ACCENT_PRESETS, PWA_ICONS, UI_STYLES, WALLPAPERS } from '../constants';
import AppIcon from './AppIcon';
import ClockWidget from './ClockWidget';

export default function SettingsView({
  settings,
  onChange,
  onClose,
  t,
  health,
  network,
  isLight,
  authStatus,
  onLock,
  onRefreshAll,
}) {
  const [page, setPage] = useState('root');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const cardBg = isLight
    ? 'bg-white border-slate-900/8 text-slate-900'
    : 'bg-white/[0.05] border-white/[0.07] text-slate-100';

  const rowDivider = isLight ? 'divide-slate-900/8' : 'divide-white/8';

  const update = (patch) => onChange({ ...settings, ...patch });

  return (
    <div className={`fixed inset-0 z-50 flex flex-col animate-sheet ${isLight ? 'bg-[#f2f4f9] text-slate-900' : 'bg-[#0d1120] text-slate-100'}`}>
      {/* Header chuẩn iOS */}
      <div
        className={`flex items-center justify-between px-4 pb-3 border-b ${isLight ? 'border-slate-900/8' : 'border-white/[0.07]'}`}
        style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}
      >
        <div className="w-10">
          {page !== 'root' && (
            <button
              onClick={() => setPage('root')}
              className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
            >
              <ChevronLeft size={20} />
            </button>
          )}
        </div>
        <h2 className="text-[17px] font-semibold tracking-tight">
          {page === 'root' && t.settings}
          {page === 'appearance' && t.appearance}
          {page === 'clock' && t.clockDate}
          {page === 'layout' && t.layout}
          {page === 'network' && t.routingMode}
          {page === 'security' && t.securityPin}
          {page === 'backup' && t.backupRestore}
          {page === 'about' && t.about}
        </h2>
        <button
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
        >
          <X size={18} />
        </button>
      </div>

      {/* Nội dung cuộn */}
      <div className="flex-1 overflow-y-auto px-4 py-5 max-w-xl w-full mx-auto space-y-6 pb-12">
        {page === 'root' && (
          <>
            {/* Bật nhanh Dark / Light / AMOLED */}
            <div className={`liquid-glass border p-4 flex items-center justify-between ${cardBg}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-400 flex items-center justify-center">
                  <Moon size={19} />
                </div>
                <div>
                  <div className="font-medium text-sm">{t.darkMode}</div>
                  <div className="text-xs opacity-60">{t.darkModeDesc}</div>
                </div>
              </div>
              <button
                onClick={() =>
                  update({
                    themeMode:
                      settings.themeMode === 'dark'
                        ? 'amoled'
                        : settings.themeMode === 'amoled'
                        ? 'light'
                        : 'dark',
                  })
                }
                className="px-3 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wide text-white"
                style={{ backgroundColor: settings.accent }}
              >
                {settings.themeMode}
              </button>
            </div>

            {/* Nhóm PERSONALIZATION */}
            <div className="space-y-2">
              <div className="text-[13px] font-medium opacity-55 px-2">
                {t.personalization}
              </div>
              <div className={`liquid-glass border divide-y ${cardBg} ${rowDivider}`}>
                <SettingsRow
                  icon={<Palette size={18} />}
                  iconColor="#ec4899"
                  title={t.appearance}
                  subtitle={`${settings.iconStyle.toUpperCase()} • ${settings.uiStyle} • ${settings.glassBlur}px`}
                  onClick={() => setPage('appearance')}
                />
                <SettingsRow
                  icon={<Clock size={18} />}
                  iconColor="#38bdf8"
                  title={t.clockDate}
                  subtitle={`${settings.clockStyle} • ${settings.use24h ? '24h' : '12h'}`}
                  onClick={() => setPage('clock')}
                />
                <SettingsRow
                  icon={<LayoutGrid size={18} />}
                  iconColor="#8b5cf6"
                  title={t.layout}
                  subtitle={`Mobile ${settings.mobileCols} • Desktop ${settings.desktopCols}`}
                  onClick={() => setPage('layout')}
                />
                <SettingsRow
                  icon={<Globe size={18} />}
                  iconColor="#10b981"
                  title={t.language}
                  subtitle={settings.lang === 'vi' ? 'Tiếng Việt' : 'English'}
                  onClick={() =>
                    update({ lang: settings.lang === 'vi' ? 'en' : 'vi' })
                  }
                />
              </div>
            </div>

            {/* Nhóm NETWORK */}
            <div className="space-y-2">
              <div className="text-[13px] font-medium opacity-55 px-2">
                {t.networkRouting}
              </div>
              <div className={`liquid-glass border ${cardBg}`}>
                <SettingsRow
                  icon={<Wifi size={18} />}
                  iconColor="#f59e0b"
                  title={t.routingMode}
                  subtitle={`${settings.routeOverride.toUpperCase()} (Detected: ${network?.mode?.toUpperCase() || '...'})`}
                  onClick={() => setPage('network')}
                />
              </div>
            </div>

            {/* Nhóm SECURITY & BACKUP */}
            <div className="space-y-2">
              <div className="text-[13px] font-medium opacity-55 px-2">
                {t.securityBackup}
              </div>
              <div className={`liquid-glass border divide-y ${cardBg} ${rowDivider}`}>
                <SettingsRow
                  icon={<ShieldCheck size={18} />}
                  iconColor="#ef4444"
                  title={t.securityPin}
                  subtitle={authStatus?.pinEnabled ? t.pinStatusOn : t.pinStatusOff}
                  onClick={() => {
                    setStatusMsg('');
                    setPage('security');
                  }}
                />
                <SettingsRow
                  icon={<Download size={18} />}
                  iconColor="#06b6d4"
                  title={t.backupRestore}
                  subtitle="JSON Export / Import"
                  onClick={() => {
                    setStatusMsg('');
                    setPage('backup');
                  }}
                />
              </div>
            </div>

            {/* Nhóm OTHER */}
            <div className="space-y-2">
              <div className="text-[13px] font-medium opacity-55 px-2">
                {t.other}
              </div>
              <div className={`liquid-glass border ${cardBg}`}>
                <SettingsRow
                  icon={<Info size={18} />}
                  iconColor="#64748b"
                  title={t.about}
                  subtitle={`Home OS ${health?.version || 'dev'}`}
                  onClick={() => setPage('about')}
                />
              </div>
            </div>
          </>
        )}

        {/* SUBPAGE: APPEARANCE */}
        {page === 'appearance' && (
          <div className="space-y-5">
            {/* Live Preview Card */}
            <div className={`liquid-glass border p-4 flex items-center justify-between ${cardBg}`}>
              <div className="flex items-center gap-3">
                <AppIcon
                  name="home"
                  style={settings.iconStyle}
                  accent={settings.accent}
                  isLight={isLight}
                />
                <div>
                  <div className="font-semibold text-sm">Home Assistant</div>
                  <div className="text-xs opacity-60">Smart Home • Live Preview</div>
                </div>
              </div>
              <span
                className="px-3 py-1 rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: settings.accent }}
              >
                LAN
              </span>
            </div>

            {/* Theme Color + Hex */}
            <Section title={t.themeColor}>
              <div className={`liquid-glass border p-4 flex items-center justify-between gap-2 ${cardBg}`}>
                <div className="flex items-center gap-3">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c.hex}
                      onClick={() => update({ accent: c.hex })}
                      className={`w-8 h-8 rounded-full transition-transform ${
                        settings.accent.toLowerCase() === c.hex
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900'
                          : ''
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
                <input
                  type="color"
                  value={settings.accent}
                  onChange={(e) => update({ accent: e.target.value })}
                  className="w-9 h-9 rounded-lg bg-transparent cursor-pointer border-0"
                />
              </div>
            </Section>

            {/* Text Size */}
            <Section title={t.textSize}>
              <div className={`liquid-glass border p-2 grid grid-cols-4 gap-2 ${cardBg}`}>
                {[
                  { label: 'Aa', scale: 0.9, cls: 'text-xs' },
                  { label: 'Aa', scale: 1, cls: 'text-sm' },
                  { label: 'Aa', scale: 1.1, cls: 'text-base' },
                  { label: 'Aa', scale: 1.2, cls: 'text-lg' },
                ].map((item) => (
                  <button
                    key={item.scale}
                    onClick={() => update({ fontScale: item.scale })}
                    className={`py-2 rounded-xl font-medium transition ${item.cls} ${
                      settings.fontScale === item.scale
                        ? 'text-white shadow'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                    style={
                      settings.fontScale === item.scale
                        ? { backgroundColor: settings.accent }
                        : undefined
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </Section>

                        {/* UI Style (Rounded / Soft / Crisp) */}
            <Section title={t.uiStyle}>
              <div className="grid grid-cols-3 gap-2.5">
                {Object.entries(UI_STYLES).map(([key, cfg]) => (
                  <button
                    key={key}
                    onClick={() => update({ uiStyle: key })}
                    className={`p-3 border flex flex-col items-center gap-2 transition ${cardBg}`}
                    style={{
                      borderRadius: `${Math.min(cfg.radius, 22)}px`,
                      borderColor: settings.uiStyle === key ? settings.accent : undefined,
                    }}
                  >
                    <div
                      className="w-12 h-6"
                      style={{
                        borderRadius: `${cfg.sampleRadius}px`,
                        backgroundColor: settings.accent,
                      }}
                    />
                    <span className="text-xs font-medium">{cfg.label}</span>
                  </button>
                ))}
              </div>
            </Section>

            {/* Icon Style (4 kiểu gồm iOS Native) */}
            <Section title={t.iconStyle}>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { id: 'ios', label: 'iOS Native' },
                  { id: 'tinted', label: 'Tinted' },
                  { id: 'solid', label: 'Solid' },
                  { id: 'mono', label: 'Mono' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => update({ iconStyle: st.id })}
                    className={`liquid-glass border p-3 flex flex-col items-center gap-2 ${cardBg}`}
                    style={{
                      borderColor: settings.iconStyle === st.id ? settings.accent : undefined,
                    }}
                  >
                    <AppIcon
                      name="home"
                      style={st.id}
                      accent={settings.accent}
                      size="sm"
                      isLight={isLight}
                    />
                    <span className="text-xs font-medium">{st.label}</span>
                  </button>
                ))}
              </div>
            </Section>

            {/* Liquid Glass Sliders */}
            <Section title={t.glassEffect}>
              <div className={`liquid-glass border p-4 space-y-4 ${cardBg}`}>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span>{t.blurLevel}</span>
                    <span className="opacity-65">{settings.glassBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="36"
                    value={settings.glassBlur}
                    onChange={(e) => update({ glassBlur: Number(e.target.value) })}
                    className="w-full accent-pink-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span>{t.opacityLevel}</span>
                    <span className="opacity-65">{settings.glassOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min="4"
                    max="30"
                    value={settings.glassOpacity}
                    onChange={(e) => update({ glassOpacity: Number(e.target.value) })}
                    className="w-full accent-pink-500"
                  />
                </div>
              </div>
            </Section>

            {/* Wallpaper */}
            <Section title={t.wallpaper}>
              <div className="grid grid-cols-4 gap-2.5">
                {WALLPAPERS.map((wp) => (
                  <button
                    key={wp.id}
                    onClick={() => update({ wallpaper: wp.id })}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <div
                      className="w-full h-12 rounded-xl border-2"
                      style={{
                        background: isLight ? wp.light : wp.dark,
                        borderColor:
                          settings.wallpaper === wp.id ? settings.accent : 'rgba(255,255,255,0.15)',
                      }}
                    />
                    <span className="text-[11px] opacity-80">{wp.name}</span>
                  </button>
                ))}
              </div>
            </Section>

            {/* Home OS App Icon */}
            <Section title={t.appIcon}>
              <div className="grid grid-cols-4 gap-2.5">
                {PWA_ICONS.map((ic) => (
                  <button
                    key={ic.id}
                    onClick={() => update({ appIcon: ic.id })}
                    className={`liquid-glass border p-2.5 flex flex-col items-center gap-1.5 ${cardBg}`}
                    style={{
                      borderColor: settings.appIcon === ic.id ? settings.accent : undefined,
                    }}
                  >
                    <img src={ic.src} alt={ic.name} className="w-11 h-11 rounded-xl" />
                    <span className="text-[11px]">{ic.name}</span>
                  </button>
                ))}
              </div>
            </Section>
          </div>
        )}

        {/* SUBPAGE: CLOCK & DATE */}
        {page === 'clock' && (
          <div className="space-y-5">
            <ClockWidget settings={settings} isLight={isLight} surfaceClass={`border ${cardBg}`} />

            <Section title={t.clockStyle}>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'minimal', label: 'Minimal iOS' },
                  { id: 'bold', label: 'Bold Glass' },
                  { id: 'analog', label: 'Analog Glass' },
                  { id: 'flip', label: 'Flip Clock' },
                  { id: 'compact', label: 'Compact Header' },
                ].map((c) => (
                  <button
                    key={c.id}
                    onClick={() => update({ clockStyle: c.id })}
                    className={`liquid-glass border py-3 px-2 text-xs font-medium ${cardBg}`}
                    style={{
                      borderColor: settings.clockStyle === c.id ? settings.accent : undefined,
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </Section>

            <div className={`liquid-glass border divide-y ${cardBg} ${rowDivider}`}>
              <ToggleRow
                label={t.timeFormat}
                checked={settings.use24h}
                accent={settings.accent}
                onToggle={() => update({ use24h: !settings.use24h })}
              />
              <ToggleRow
                label={t.showSeconds}
                checked={settings.showSeconds}
                accent={settings.accent}
                onToggle={() => update({ showSeconds: !settings.showSeconds })}
              />
            </div>

            <Section title={t.dateFormat}>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'full', label: 'Full Text' },
                  { id: 'dmy', label: 'DD/MM/YYYY' },
                  { id: 'mdy', label: 'MM/DD/YYYY' },
                ].map((df) => (
                  <button
                    key={df.id}
                    onClick={() => update({ dateFormat: df.id })}
                    className={`liquid-glass border py-2.5 text-xs font-medium ${cardBg}`}
                    style={{
                      borderColor: settings.dateFormat === df.id ? settings.accent : undefined,
                    }}
                  >
                    {df.label}
                  </button>
                ))}
              </div>
            </Section>
          </div>
        )}

        {/* SUBPAGE: LAYOUT */}
        {page === 'layout' && (
          <div className="space-y-5">
            <Section title={t.mobileCols}>
              <div className="grid grid-cols-3 gap-2.5">
                {[3, 4, 5].map((n) => (
                  <button
                    key={n}
                    onClick={() => update({ mobileCols: n })}
                    className={`liquid-glass border py-3 text-sm font-semibold ${cardBg}`}
                    style={{
                      borderColor: settings.mobileCols === n ? settings.accent : undefined,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </Section>
            <Section title={t.desktopCols}>
              <div className="grid grid-cols-3 gap-2.5">
                {[5, 6, 8].map((n) => (
                  <button
                    key={n}
                    onClick={() => update({ desktopCols: n })}
                    className={`liquid-glass border py-3 text-sm font-semibold ${cardBg}`}
                    style={{
                      borderColor: settings.desktopCols === n ? settings.accent : undefined,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </Section>
          </div>
        )}

        {/* SUBPAGE: NETWORK */}
        {page === 'network' && (
          <div className="space-y-4">
            <div className={`liquid-glass border p-4 text-xs font-mono space-y-1.5 ${cardBg}`}>
              <div>Detected Mode: <span className="font-bold uppercase">{network?.mode || 'unknown'}</span></div>
              <div>Via Cloudflare: {network?.viaCloudflare ? 'Yes' : 'No'}</div>
              <div>Client IP: {network?.clientIp || '-'}</div>
              <div>Server WAN IP: {network?.serverWanIp || '-'}</div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { id: 'auto', label: t.autoMode },
                { id: 'lan', label: t.lanMode },
                { id: 'tunnel', label: t.tunnelMode },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => update({ routeOverride: m.id })}
                  className={`liquid-glass border py-3 text-xs font-semibold ${cardBg}`}
                  style={{
                    borderColor: settings.routeOverride === m.id ? settings.accent : undefined,
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SUBPAGE: SECURITY (PIN + CLOUDFLARE SSO) */}
        {page === 'security' && (
          <div className="space-y-4">
            <div className={`liquid-glass border p-4 text-xs space-y-1.5 ${cardBg}`}>
              <div className="font-semibold">
                {authStatus?.ssoEmail ? t.ssoActive : t.ssoInactive}
              </div>
              {authStatus?.ssoEmail && (
                <div className="font-mono opacity-75">{authStatus.ssoEmail}</div>
              )}
            </div>

            <div className={`liquid-glass border p-4 space-y-3 text-xs ${cardBg}`}>
              {authStatus?.pinEnabled && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={t.currentPin}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-white/8 border border-white/15 outline-none text-[16px]"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={t.newPin}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="w-full px-3.5 py-3 rounded-xl bg-white/8 border border-white/15 outline-none text-[16px]"
              />
              <button
                onClick={async () => {
                  const res = await fetch('/api/auth/pin', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ currentPin, newPin }),
                  });
                  if (res.ok) {
                    setCurrentPin('');
                    setNewPin('');
                    setStatusMsg('OK');
                    onRefreshAll();
                  } else {
                    setStatusMsg(t.wrongPin);
                  }
                }}
                className="w-full py-2.5 rounded-xl font-semibold text-white"
                style={{ backgroundColor: settings.accent }}
              >
                {t.savePin}
              </button>
              {statusMsg && <div className="text-center font-medium opacity-80">{statusMsg}</div>}
            </div>

            {authStatus?.pinEnabled && (
              <button
                onClick={onLock}
                className="w-full py-3 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Lock size={14} />
                {t.lockNow}
              </button>
            )}
          </div>
        )}

        {/* SUBPAGE: BACKUP & RESTORE */}
        {page === 'backup' && (
          <div className="space-y-4">
            <a
              href="/api/backup/export"
              download="home-os-backup.json"
              className="w-full py-3.5 rounded-2xl font-semibold text-xs text-white flex items-center justify-center gap-2"
              style={{ backgroundColor: settings.accent }}
            >
              <Download size={15} />
              {t.exportJson}
            </a>

            <label
              className={`liquid-glass border p-4 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer ${cardBg}`}
            >
              <Upload size={15} />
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
                  });
                  if (res.ok) {
                    setStatusMsg(t.backupSuccess);
                    onRefreshAll();
                  } else {
                    setStatusMsg('Invalid backup file');
                  }
                }}
              />
            </label>
            {statusMsg && <div className="text-center text-xs text-emerald-400">{statusMsg}</div>}
          </div>
        )}

        {/* SUBPAGE: ABOUT */}
        {page === 'about' && (
          <div className={`liquid-glass border p-6 text-center space-y-3 ${cardBg}`}>
            <img
              src={`/icons/homeos-${settings.appIcon}.svg`}
              alt="Home OS"
              className="w-20 h-20 mx-auto rounded-2xl shadow-lg"
            />
            <h3 className="text-xl font-bold">Home OS</h3>
            <p className="text-xs opacity-65 max-w-xs mx-auto">
              Liquid Glass Docker Home OS with Auto-Discovery & Smart LAN/Cloudflare Routing.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <span className="px-3 py-1 rounded-full text-xs font-mono bg-white/10">
                {health?.version || 'dev'}
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-mono bg-emerald-500/20 text-emerald-400">
                Docker: {health?.dockerAvailable ? 'Connected' : 'Offline'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="space-y-2">
      <div className="text-[13px] font-medium opacity-55 px-1">{title}</div>
      {children}
    </div>
  );
}

function SettingsRow({ icon, iconColor, title, subtitle, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-white/5 transition"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
          style={{
            backgroundColor: `${iconColor}20`,
            borderColor: `${iconColor}45`,
            color: iconColor,
          }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{title}</div>
          {subtitle && <div className="text-xs opacity-55 truncate">{subtitle}</div>}
        </div>
      </div>
      <ChevronRight size={17} className="opacity-45 shrink-0" />
    </button>
  );
}

function ToggleRow({ label, checked, accent, onToggle }) {
  return (
    <div className="px-4 py-3.5 flex items-center justify-between">
      <span className="text-sm font-medium">{label}</span>
      <button
        onClick={onToggle}
        className="w-11 h-6 rounded-full p-0.5 transition-colors"
        style={{ backgroundColor: checked ? accent : 'rgba(148,163,184,0.35)' }}
      >
        <div
          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
