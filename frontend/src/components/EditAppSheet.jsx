import { useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import AppIcon from './AppIcon';
import IconPicker from './IconPicker';
import { AppManagerActions } from './AppManagerUI';
import { BuiltinAppIcon } from './PimWidgets';


export default function EditAppSheet({ app, health, appManagerUrl, onOpenManager, onSave, onRemove, onClose, settings, t, isLight, page = 0, pageCount = 1, onMovePage }) {
  const builtin = app.openMode === 'builtin';
  const [form, setForm] = useState({
    name: app.name || '',
    groupName: app.groupName || '',
    icon: app.icon || 'box',
    localUrl: app.localUrl || '',
    tunnelUrl: app.tunnelUrl || '',
    openMode: app.openMode || 'proxy',
    tileSize: app.tileSize === '2x1' ? '2x1' : '1x1',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const field = `w-full px-3.5 py-3 r-control border outline-none text-[16px] ${
    isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/12'
  }`;
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';

  const validUrl = (u) => !u || /^https?:\/\/[^\s/]+/i.test(u.trim());

  const submit = async (e) => {
    e.preventDefault();
    if (!builtin && !form.name.trim()) return setError(t.nameRequired);
    if (!validUrl(form.localUrl) || !validUrl(form.tunnelUrl)) return setError(t.urlInvalid);
    setSaving(true);
    const ok = await onSave({ ...app, ...form, localUrl: form.localUrl.trim(), tunnelUrl: form.tunnelUrl.trim() });
    setSaving(false);
    if (ok) onClose();
    else setError(t.saveFailed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t.editApp}
        className={`animate-sheet w-full max-w-md max-h-[88dvh] overflow-y-auto r-sheet border shadow-2xl p-5 space-y-3 ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {builtin ? (
              <BuiltinAppIcon kind={app.id.slice(4)} size="sm" lang={settings.lang} isLight={isLight} />
            ) : (
              <AppIcon name={form.icon} style={settings.iconStyle} accent={settings.accent} isLight={isLight} size="sm" />
            )}
            <div className="text-[17px] font-semibold truncate">{t.editApp}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeApp}
            className={`w-9 h-9 rounded-full flex items-center justify-center ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
          >
            <X size={17} />
          </button>
        </div>

        {(health || (appManagerUrl && app.containerId)) && (
          <div className={`flex items-center justify-between gap-3 r-control px-3.5 py-2.5 ${isLight ? 'bg-slate-900/[0.04]' : 'bg-white/[0.05]'}`}>
            <span className="flex items-center gap-2 text-[14px] min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    app.state === 'exited' ? 'var(--bad)' : health?.status === 'down' ? 'var(--warn)' : health?.status === 'up' ? 'var(--ok)' : 'rgba(148,163,184,.6)',
                }}
              />
              <span className="truncate">
                {app.state === 'exited'
                  ? t.stopped
                  : health?.status === 'up'
                  ? t.respondsIn.replace('{ms}', health.latencyMs)
                  : health?.status === 'down'
                  ? `${t.notResponding}${health.error ? ` · ${health.error}` : ''}`
                  : t.notChecked}
              </span>
            </span>
            {appManagerUrl && app.containerId && !app.container && (
              <a
                href={appManagerUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-[13px] font-medium flex items-center gap-1"
                style={{ color: settings.accent }}
              >
                AppManager
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        )}

        {!builtin && app.core !== 'apps' && app.core !== 'ha' && (
          <AppManagerActions app={app} t={t} isLight={isLight} accent={settings.accent} onOpenManager={(o) => (onClose(), onOpenManager?.(o))} />
        )}
        {app.core === 'apps' && <p className={`text-[13px] leading-snug ${muted}`}>{t.amCoreHint}</p>}
        {app.core === 'files' && <p className={`text-[13px] leading-snug ${muted}`}>{t.odCoreHint}</p>}
        {app.core === 'ha' && <p className={`text-[13px] leading-snug ${muted}`} data-ha-core-hint>{t.haCoreHint}</p>}
        {app.core === 'system' && <p className={`text-[13px] leading-snug ${muted}`} data-uu-core-hint>{t.uuCoreHint}</p>}
        {app.core === 'backup' && <p className={`text-[13px] leading-snug ${muted}`} data-bm-core-hint>{t.bmCoreHint}</p>}
        {!builtin && app.core !== 'ha' && (
        <>

        <label className="block">
          <span className={`block text-[13px] mb-1 ${muted}`}>{t.appName}</span>
          <input
            className={`${field} ${app.core ? 'opacity-60' : ''}`}
            value={form.name}
            onChange={set('name')}
            readOnly={!!app.core}
            aria-readonly={!!app.core}
            data-core-name={app.core || undefined}
          />
          {app.core && <span className={`block text-[12px] mt-1 ${muted}`}>{t.coreNameFixed}</span>}
        </label>
        <label className="block">
          <span className={`block text-[13px] mb-1 ${muted}`}>{t.localUrl}</span>
          <input
            className={field}
            value={form.localUrl}
            onChange={set('localUrl')}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={`http://${window.location.hostname}:8080`}
          />
          <span className={`block text-[12.5px] mt-1 ${muted}`}>{t.localUrlHelp}</span>
        </label>
        <label className="block">
          <span className={`block text-[13px] mb-1 ${muted}`}>{t.tunnelUrl}</span>
          <input
            className={field}
            value={form.tunnelUrl}
            onChange={set('tunnelUrl')}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://app.example.com"
          />
        </label>
        <label className="block">
          <span className={`block text-[13px] mb-1 ${muted}`}>{t.groupName}</span>
          <input className={field} value={form.groupName} onChange={set('groupName')} />
        </label>
        <Choice
          label={t.openMode}
          value={form.openMode}
          options={[
            { id: 'proxy', label: t.openInside },
            { id: 'direct', label: t.openNewTab },
          ]}
          onChange={(v) => setForm((f) => ({ ...f, openMode: v }))}
          accent={settings.accent}
          isLight={isLight}
          muted={muted}
        />
        </>
        )}
        {onMovePage && (
          <Choice
            label={t.homePage}
            value={String(page)}
            options={[...Array.from({ length: pageCount }, (_, i) => ({ id: String(i), label: String(i + 1) })), ...(pageCount < 6 ? [{ id: String(pageCount), label: `+ ${t.newPageShort}` }] : [])]}
            onChange={(v) => onMovePage(Number(v))}
            accent={settings.accent}
            isLight={isLight}
            muted={muted}
          />
        )}
        <Choice
          label={t.tileSize}
          value={form.tileSize}
          options={[
            { id: '1x1', label: t.makeSmall },
            { id: '2x1', label: t.makeWide },
          ]}
          onChange={(v) => setForm((f) => ({ ...f, tileSize: v }))}
          accent={settings.accent}
          isLight={isLight}
          muted={muted}
        />
        {!builtin && (
        <IconPicker
          value={form.icon}
          onChange={(icon) => setForm((f) => ({ ...f, icon }))}
          appName={app.name}
          appUrl={form.localUrl}
          settings={settings}
          isLight={isLight}
          t={t}
        />
        )}

        {error && (
          <div className="text-[14px] font-medium" style={{ color: 'var(--bad)' }}>
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={saving}
          className="w-full h-12 r-control font-semibold text-[16px] text-white disabled:opacity-60"
          style={{ backgroundColor: settings.accent }}
        >
          {saving ? t.saving : t.saveApp}
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={() => {
              onRemove();
              onClose();
            }}
            className="w-full h-11 r-control font-medium text-[15px]"
            style={{ color: 'var(--bad)' }}
          >
            {t.removeFromHome}
          </button>
        )}
      </form>
    </div>
  );
}

function Choice({ label, value, options, onChange, accent, isLight, muted }) {
  return (
    <div>
      <span className={`block text-[13px] mb-1.5 ${muted}`}>{label}</span>
      <div
        className={`grid gap-1 p-1 r-control ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((o) => (
          <button
            type="button"
            key={o.id}
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`h-10 r-inner text-[14px] truncate px-2 transition ${
              value === o.id ? `font-semibold ${isLight ? 'glass-pill-light' : 'glass-pill'}` : 'font-medium opacity-70'
            }`}
            style={value === o.id ? { color: accent } : undefined}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
