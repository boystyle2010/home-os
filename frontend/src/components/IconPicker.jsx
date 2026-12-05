import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Globe2, Loader2, Search, Upload } from 'lucide-react';
import AppIcon, { GLYPHS, HOS_ICONS } from './AppIcon';
import FilesPicker from './FilesPicker';
import { useOmniDrive } from './OmniDriveUI';

// Icon chooser: dashboard-icons library search, the app's own favicon, an
// uploaded image, or one of the built-in glyphs.
export default function IconPicker({ value, onChange, appName, appUrl, settings, isLight, t }) {
  const [query, setQuery] = useState(appName || '');
  const [picking, setPicking] = useState(false);
  const od = useOmniDrive();
  const [results, setResults] = useState([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [broken, setBroken] = useState(() => new Set());
  const fileRef = useRef(null);

  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const field = isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/12';
  const chip = `h-10 px-3.5 r-control border text-[14px] font-medium flex items-center gap-1.5 disabled:opacity-50 ${
    isLight ? 'bg-white border-slate-900/10' : 'bg-white/[0.06] border-white/12'
  }`;

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return undefined;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/icons/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => {
          setAvailable(d.available !== false);
          setResults(d.results || []);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const fromApp = async () => {
    setBusy('fav');
    setError('');
    try {
      const res = await fetch('/api/icons/favicon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: appUrl }),
      });
      const d = await res.json();
      if (res.ok) onChange(d.icon);
      else setError(t.iconFromAppFailed);
    } catch {
      setError(t.iconFromAppFailed);
    } finally {
      setBusy('');
    }
  };

  const upload = async (file) => {
    if (!file) return;
    setBusy('up');
    setError('');
    try {
      const res = await fetch('/api/icons/upload', { method: 'POST', body: file });
      const d = await res.json();
      if (res.ok) onChange(d.icon);
      else setError(t.iconUploadFailed);
    } catch {
      setError(t.iconUploadFailed);
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // A picture from OmniDrive (core Files app), copied into Home OS like an upload.
  const fromFiles = async (path) => {
    setError('');
    try {
      const res = await fetch('/api/omnidrive/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, kind: 'icon' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error);
      onChange(d.icon);
      setPicking(false);
    } catch (e) {
      setError(e.message || t.fromFilesFailed);
      setPicking(false);
    }
  };

  const Option = ({ icon, label }) => (
    <button
      type="button"
      onClick={() => onChange(icon)}
      aria-pressed={value === icon}
      aria-label={label}
      title={label}
      className="flex items-center justify-center p-1.5 r-tile border"
      style={{
        borderColor: value === icon ? settings.accent : 'transparent',
        boxShadow: value === icon ? `0 0 0 1px ${settings.accent}` : undefined,
      }}
    >
      <AppIcon name={icon} style={settings.iconStyle} accent={settings.accent} isLight={isLight} size="sm" />
    </button>
  );

  return (
    <div className="space-y-2.5">
      <span className={`block text-[13px] ${muted}`}>{t.icon}</span>

      {/* Home OS's own icons */}
      <div>
        <span className={`block text-[12px] font-semibold uppercase tracking-wide mb-1 ${muted}`}>Home OS</span>
        <div className="grid grid-cols-5 gap-2">
          {HOS_ICONS.map((h) => (
            <Option key={h.id} icon={h.id} label={h.label} />
          ))}
        </div>
      </div>

      <label className={`h-11 px-3.5 r-control border flex items-center gap-2 focus-within:ring-2 ${field}`}
        style={{ '--tw-ring-color': settings.accent }}>
        {loading ? <Loader2 size={16} className={`animate-spin ${muted}`} /> : <Search size={16} className={muted} />}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.iconSearch}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="flex-1 bg-transparent outline-none text-[16px]"
        />
      </label>

      {!available ? (
        <p className={`text-[13px] ${muted}`}>{t.iconLibraryOffline}</p>
      ) : results.length > 0 ? (
        <div className="grid grid-cols-5 gap-2 max-h-[136px] overflow-y-auto no-scrollbar">
          {results
            .filter((slug) => !broken.has(slug))
            .map((slug) => (
              <button
                type="button"
                key={slug}
                onClick={() => onChange(`di:${slug}`)}
                aria-pressed={value === `di:${slug}`}
                aria-label={slug}
                title={slug}
                className="flex items-center justify-center p-1.5 r-tile border"
                style={{
                  borderColor: value === `di:${slug}` ? settings.accent : 'transparent',
                  boxShadow: value === `di:${slug}` ? `0 0 0 1px ${settings.accent}` : undefined,
                }}
              >
                <span
                  className={`w-10 h-10 ios-squircle border flex items-center justify-center ${
                    isLight ? 'bg-white border-slate-900/10' : 'bg-[#232838] border-white/10'
                  }`}
                >
                  <img
                    src={`/api/icons/di/${encodeURIComponent(slug)}.png`}
                    alt=""
                    loading="lazy"
                    className="w-7 h-7 object-contain"
                    onError={() => setBroken((b) => new Set(b).add(slug))}
                  />
                </span>
              </button>
            ))}
        </div>
      ) : query.trim() && !loading ? (
        <p className={`text-[13px] ${muted}`}>{t.iconNoMatch}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={fromApp} disabled={!appUrl || !!busy} className={chip}>
          {busy === 'fav' ? <Loader2 size={15} className="animate-spin" /> : <Globe2 size={15} />}
          {t.iconFromApp}
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className={chip}>
          {busy === 'up' ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
          {t.iconUpload}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon"
          className="hidden"
          onChange={(e) => upload(e.target.files?.[0])}
        />
        {od?.ok && (
          <button type="button" onClick={() => setPicking(true)} disabled={!!busy} className={chip} data-icon-from-files>
            <FolderOpen size={15} />
            {t.fromFiles}
          </button>
        )}
      </div>
      {picking && (
        <FilesPicker mode="image" onPick={fromFiles} onClose={() => setPicking(false)} t={t} isLight={isLight} accent={settings.accent} />
      )}
      {error && (
        <p className="text-[13px]" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      )}

      <div className="grid grid-cols-5 gap-2 pt-1">
        {GLYPHS.map((g) => (
          <Option key={g} icon={g} label={g} />
        ))}
      </div>
    </div>
  );
}
