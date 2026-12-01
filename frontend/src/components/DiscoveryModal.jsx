import { useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import AppIcon from './AppIcon';

export default function DiscoveryModal({
  discovered,
  onPin,
  onRefresh,
  onClose,
  settings,
  t,
  isLight,
}) {
  const [tab, setTab] = useState('docker');
  const [form, setForm] = useState({
    name: '',
    groupName: 'Smart Home',
    icon: 'box',
    localUrl: `http://${window.location.hostname}:`,
    tunnelUrl: 'https://',
    openMode: settings.defaultOpenMode || 'proxy',
  });

  const panelBg = isLight
    ? 'bg-white text-slate-900 border-slate-900/10'
    : 'bg-[#151a2a] text-slate-100 border-white/10';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onPin({
      id: `custom-${Date.now()}`,
      ...form,
      tileSize: '1x1',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }} onClick={onClose}>
      <div className="contents" onClick={(e) => e.stopPropagation()}>
      <div className={`animate-sheet border rounded-[28px] shadow-2xl w-full max-w-lg max-h-[85dvh] flex flex-col ${panelBg}`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex gap-2">
            <button
              onClick={() => setTab('docker')}
              className={`px-3.5 py-2 rounded-full text-[13px] font-semibold ${
                tab === 'docker' ? 'text-white' : 'opacity-60'
              }`}
              style={tab === 'docker' ? { backgroundColor: settings.accent } : undefined}
            >
              {t.discoveredTitle} ({discovered.length})
            </button>
            <button
              onClick={() => setTab('custom')}
              className={`px-3.5 py-2 rounded-full text-[13px] font-semibold ${
                tab === 'custom' ? 'text-white' : 'opacity-60'
              }`}
              style={tab === 'custom' ? { backgroundColor: settings.accent } : undefined}
            >
              {t.addCustomApp}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {tab === 'docker' && (
              <button
                onClick={onRefresh}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <RefreshCw size={15} />
              </button>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
            >
              <X size={16} />
            </button>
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
                  className="p-3 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-between gap-3"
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
                        openMode: c.labels?.['homeos.open_mode'] ? c.openMode : settings.defaultOpenMode || c.openMode || 'proxy',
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/8 border border-white/15 outline-none"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  placeholder={t.groupName}
                  value={form.groupName}
                  onChange={(e) => setForm({ ...form, groupName: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-white/8 border border-white/15 outline-none"
                />
                <select
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  className="px-3 py-2.5 rounded-xl bg-slate-800 text-white border border-white/15 outline-none"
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/8 border border-white/15 outline-none"
              />
              <input
                placeholder={t.tunnelUrl}
                value={form.tunnelUrl}
                onChange={(e) => setForm({ ...form, tunnelUrl: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/8 border border-white/15 outline-none"
              />
              <select
                value={form.openMode}
                onChange={(e) => setForm({ ...form, openMode: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-800 text-white border border-white/15 outline-none"
              >
                <option value="proxy">{t.inAppProxy}</option>
                <option value="direct">{t.smartDirect}</option>
              </select>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl font-semibold text-white"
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
