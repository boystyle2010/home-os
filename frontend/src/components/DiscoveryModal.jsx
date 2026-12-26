import { useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import AppIcon from './AppIcon';
import { webUrlOk } from '../url';

export default function DiscoveryModal({
  discovered,
  onPin,
  onRefresh,
  onClose,
  settings,
  t,
  isLight,
  docked = false,
}) {
  const [tab, setTab] = useState('docker');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    groupName: 'Smart Home',
    icon: 'box',
    localUrl: `http://${window.location.hostname}:`,
    tunnelUrl: 'https://',
    openMode: settings.defaultOpenMode || 'direct',
  });

  const panelBg = isLight
    ? 'bg-white text-slate-900 border-slate-900/10'
    : 'bg-[#151a2a] text-slate-100 border-white/10';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (!webUrlOk(form.localUrl) || !webUrlOk(form.tunnelUrl)) return setError(t.urlInvalid);
    onPin({
      id: `custom-${Date.now()}`,
      ...form,
      tileSize: '1x1',
    });
    onClose();
  };

  const round = `w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`;
  const tabs = [
    ['docker', t.tabContainers, discovered.length],
    ['custom', t.tabManual, null],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3"
      style={{ paddingBottom: docked ? 'var(--dock-space)' : 'calc(var(--safe-bottom) + 12px)' }}
      onClick={onClose}
    >
      <div className="contents" onClick={(e) => e.stopPropagation()}>
      <div
        role="dialog"
        aria-label={t.discoverTitle}
        className={`animate-sheet border r-sheet shadow-2xl w-full max-w-lg flex flex-col ${panelBg}`}
        // Fixed height: switching tabs never resizes the sheet, so nothing jumps.
        style={{ height: docked ? 'min(640px, 85dvh, calc(100dvh - var(--dock-space) - 24px))' : 'min(640px, 85dvh)' }}
      >
        {/* Title row with fixed-size buttons, then a segmented control whose labels
            never wrap — switching tabs doesn't move anything. */}
        <div className={`px-4 pt-4 pb-3 border-b ${isLight ? 'border-slate-900/8' : 'border-white/10'}`}>
          <div className="flex items-center gap-2">
            <h2 className="flex-1 min-w-0 pl-1 text-[19px] font-semibold tracking-tight truncate">{t.discoverTitle}</h2>
            <button
              onClick={onRefresh}
              aria-label={t.refresh}
              title={t.refresh}
              className={`${round} ${tab === 'docker' ? '' : 'invisible'}`}
              tabIndex={tab === 'docker' ? 0 : -1}
            >
              <RefreshCw size={15} />
            </button>
            <button onClick={onClose} aria-label={t.closeApp} className={round}>
              <X size={16} />
            </button>
          </div>
          <div
            role="tablist"
            className={`mt-3 grid grid-cols-2 gap-1 p-1 r-control ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`}
          >
            {tabs.map(([key, label, count]) => {
              const on = tab === key;
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(key)}
                  className={`h-9 r-inner text-[13.5px] font-semibold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors ${
                    on ? (isLight ? 'glass-pill-light' : 'glass-pill') : 'opacity-60'
                  }`}
                >
                  {label}
                  {count != null && (
                    <span
                      className="min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums flex items-center justify-center"
                      style={on ? { backgroundColor: settings.accent, color: '#fff' } : { backgroundColor: isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.1)' }}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5">
          {tab === 'docker' ? (
            discovered.length === 0 ? (
              <div className="py-10 text-center text-xs opacity-60">
                {t.noContainers}
              </div>
            ) : (
              discovered.map((c) => (
                <div
                  key={c.id}
                  className="p-3 r-tile border border-white/10 bg-white/5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AppIcon
                      name={c.icon}
                      style={settings.iconStyle}
                      accent={settings.accent}
                      size="sm"
                      isLight={isLight}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{c.name}</div>
                      <div className="text-[11px] opacity-60 truncate">
                        {c.localUrl || c.image}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onPin({
                        id: c.id,
                        name: c.name,
                        containerId: c.id,
                        groupName: c.groupName,
                        icon: c.icon,
                        localUrl: c.localUrl,
                        tunnelUrl: c.tunnelUrl || '',
                        openMode: c.labels?.['homeos.open_mode'] ? c.openMode : settings.defaultOpenMode || c.openMode || 'direct',
                        tileSize: '1x1',
                      })
                    }
                    className="px-3 py-1.5 rounded-full text-xs font-semibold text-white flex items-center gap-1 shrink-0"
                    style={{ backgroundColor: settings.accent }}
                  >
                    <Plus size={14} />
                    {t.pinToHome}
                  </button>
                </div>
              ))
            )
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3 text-[16px] sm:text-sm">
              <input
                required
                placeholder={t.appName}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2.5 r-control bg-white/8 border border-white/15 outline-none"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  placeholder={t.groupName}
                  value={form.groupName}
                  onChange={(e) => setForm({ ...form, groupName: e.target.value })}
                  className="px-3.5 py-2.5 r-control bg-white/8 border border-white/15 outline-none"
                />
                <select
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  className="px-3 py-2.5 r-control bg-slate-800 text-white border border-white/15 outline-none"
                >
                  <option value="home">Home</option>
                  <option value="shield">Shield</option>
                  <option value="camera">Camera</option>
                  <option value="hard-drive">Drive</option>
                  <option value="globe">Network</option>
                  <option value="play">Media</option>
                  <option value="activity">Monitor</option>
                  <option value="cpu">IoT</option>
                  <option value="box">Docker</option>
                </select>
              </div>
              <input
                placeholder={t.localUrl}
                value={form.localUrl}
                onChange={(e) => setForm({ ...form, localUrl: e.target.value })}
                className="w-full px-3.5 py-2.5 r-control bg-white/8 border border-white/15 outline-none"
              />
              <input
                placeholder={t.tunnelUrl}
                value={form.tunnelUrl}
                onChange={(e) => setForm({ ...form, tunnelUrl: e.target.value })}
                className="w-full px-3.5 py-2.5 r-control bg-white/8 border border-white/15 outline-none"
              />
              <select
                value={form.openMode}
                onChange={(e) => setForm({ ...form, openMode: e.target.value })}
                className="w-full px-3 py-2.5 r-control bg-slate-800 text-white border border-white/15 outline-none"
              >
                <option value="proxy">{t.inAppProxy}</option>
                <option value="direct">{t.smartDirect}</option>
              </select>
              {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
              <button
                type="submit"
                className="w-full py-2.5 r-control font-semibold text-white"
                style={{ backgroundColor: settings.accent }}
              >
                {t.saveApp}
              </button>
            </form>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
