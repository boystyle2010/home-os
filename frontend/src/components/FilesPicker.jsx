import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Folder, Image as ImageIcon, Loader2, X } from 'lucide-react';

// Picks a picture (wallpaper / app icon) or a folder (backups) from OmniDrive Pro, the core
// Files app. Folders come from /api/omnidrive/list and pictures from /api/omnidrive/image:
// both go through the Home OS server with OmniDrive's read-only token.
const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif)$/i;
const THUMB_MAX = 3 * 1024 * 1024; // bigger photos get an icon instead of a thumbnail (mobile data)

const joinPath = (dir, name) => `${dir.replace(/\/$/, '')}/${name}`;

export default function FilesPicker({ mode = 'image', start = '/', onPick, onClose, t, isLight, accent }) {
  const [path, setPath] = useState(start || '/');
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let alive = true;
    setList(null);
    setError('');
    fetch(`/api/omnidrive/list?path=${encodeURIComponent(path)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok) {
          // A folder that is gone (saved backup folder deleted): start over at the top.
          if (r.status === 404 && path !== '/') return setPath('/');
          setError(d.error || t.saveFailed);
          setList([]);
          return;
        }
        setList(d.items || []);
      })
      .catch(() => alive && (setError(t.saveFailed), setList([])));
    return () => {
      alive = false;
    };
  }, [path]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const items = (list || []).filter((it) => it.dir || (mode === 'image' && IMAGE_RE.test(it.name)));
  const crumbs = path.split('/').filter(Boolean);
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const rowBg = isLight ? 'hover:bg-slate-900/[0.04]' : 'hover:bg-white/[0.05]';
  const pick = async (p) => {
    setBusy(p);
    try {
      await onPick(p);
    } finally {
      setBusy('');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={mode === 'folder' ? t.filesPickFolder : t.filesPickImage}
        data-files-picker={mode}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-lg max-h-[86dvh] flex flex-col r-sheet border shadow-2xl ${
          isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'
        }`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
      >
        <div className="flex items-center gap-2 p-4 pb-2">
          <button
            onClick={() => setPath(crumbs.length > 1 ? `/${crumbs.slice(0, -1).join('/')}` : '/')}
            disabled={path === '/'}
            aria-label={t.back}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-30 ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
          >
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold tracking-tight truncate">{mode === 'folder' ? t.filesPickFolder : t.filesPickImage}</h2>
            <p className={`text-[12.5px] truncate ${muted}`} data-files-path>
              {t.filesTitle}
              {crumbs.map((c) => ` / ${c}`)}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label={t.closeApp}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2 min-h-[200px]">
          {!list && (
            <div className={`flex justify-center py-10 ${muted}`}>
              <Loader2 className="animate-spin" size={22} />
            </div>
          )}
          {error && <p className="text-[13px] px-3 py-2" style={{ color: 'var(--bad)' }}>{error}</p>}
          {list && !error && items.length === 0 && (
            <p className={`text-[13.5px] px-3 py-8 text-center ${muted}`}>{mode === 'folder' ? t.filesNoFolders : t.filesNoImages}</p>
          )}
          {items.map((it) => {
            const p = joinPath(path, it.name);
            const thumb = !it.dir && it.size <= THUMB_MAX;
            return (
              <button
                key={it.name}
                onClick={() => (it.dir ? setPath(p) : pick(p))}
                disabled={!!busy}
                data-files-item={it.dir ? 'dir' : 'image'}
                className={`w-full flex items-center gap-3 px-3 py-2 r-tile text-left ${rowBg}`}
              >
                <span className={`w-11 h-11 r-tile shrink-0 overflow-hidden flex items-center justify-center ${isLight ? 'bg-slate-900/[0.05]' : 'bg-white/[0.06]'}`}>
                  {it.dir ? (
                    <Folder size={20} style={{ color: accent }} />
                  ) : thumb ? (
                    <img src={`/api/omnidrive/image?path=${encodeURIComponent(p)}`} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon size={20} className={muted} />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-[15px]">{it.name}</span>
                {busy === p ? <Loader2 size={16} className="animate-spin" /> : it.dir ? <ChevronRight size={16} className={muted} /> : null}
              </button>
            );
          })}
        </div>

        {mode === 'folder' && (
          <div className={`p-4 pt-3 border-t ${isLight ? 'border-slate-900/10' : 'border-white/10'}`}>
            <button
              onClick={() => pick(path)}
              disabled={path === '/' || !!busy}
              data-files-use
              className="hos-btn-primary w-full py-3 r-control font-semibold text-[15px] text-white flex items-center justify-center gap-2 disabled:opacity-40"
              style={{ backgroundColor: accent }}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {path === '/' ? t.filesOpenFolderFirst : t.filesUseFolder}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
