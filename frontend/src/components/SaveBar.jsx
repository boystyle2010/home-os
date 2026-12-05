import { Check, ChevronUp, Loader2, RotateCcw, TriangleAlert } from 'lucide-react';

// Floating "unsaved changes" capsule for Settings (liquid glass, like the dock).
//   collapsed: [count badge] N unsaved changes / Tap to see details ^   [undo]  [check Save]
//   expanded:  one row per change: label · old (struck) -> new, with an undo for just that row
//   saved:     a green "Changes saved" capsule that fades out
// `describe(key, value, t)` returns [label, text]; colour keys also get a swatch.
export default function SaveBar({
  t, isLight, accent, dirty, changedKeys, settings, draft, describe,
  saveState, showChanges, setShowChanges, onDiscard, onSave, onRevert, docked,
}) {
  const visible = dirty || saveState === 'saved' || saveState === 'error';
  if (!visible) return null;

  const n = changedKeys.length;
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const hex = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : '#38bdf8';
  const tint = (a) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
  const glass = isLight ? 'liquid-glass-light' : 'liquid-glass';
  const surface = isLight ? 'rgba(255,255,255,0.86)' : 'rgba(17,22,38,0.8)';
  const subtle = isLight ? 'bg-slate-900/[0.06] active:bg-slate-900/10' : 'bg-white/[0.08] active:bg-white/15';
  const savedOnly = !dirty && saveState === 'saved';
  const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

  return (
    <div
      className="absolute inset-x-0 bottom-0 px-3 pointer-events-none z-[5]"
      style={{ paddingBottom: docked ? 'calc(var(--dock-space) + 6px)' : 'calc(var(--safe-bottom) + 12px)' }}
    >
      <div
        className={`${glass} savebar pointer-events-auto mx-auto border overflow-hidden ${isLight ? 'border-white/70' : 'border-white/[0.12]'} ${
          savedOnly ? 'max-w-[15rem]' : 'max-w-xl'
        }`}
        style={{
          backgroundColor: surface,
          borderRadius: showChanges && dirty ? 28 : 9999,
          boxShadow: `0 22px 44px -18px ${isLight ? 'rgba(15,23,42,.35)' : 'rgba(0,0,0,.75)'}, 0 0 0 1px ${tint(0.12)}, 0 10px 34px -16px ${tint(0.55)}`,
        }}
        role="region"
        aria-live="polite"
        aria-label={t.unsavedTitle}
      >
        {showChanges && dirty && (
          <div className="px-3 pt-3">
            <div className={`px-1.5 pb-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] ${muted}`}>{t.changesHeader}</div>
            <ul className="space-y-1.5 max-h-56 overflow-y-auto pb-2">
              {changedKeys.map((k) => {
                const [label, before] = describe(k, settings[k], t);
                const [, after] = describe(k, draft[k], t);
                return (
                  <li key={k} className={`flex items-center gap-2 rounded-2xl pl-3 pr-1.5 py-1.5 ${isLight ? 'bg-slate-900/[0.035]' : 'bg-white/[0.045]'}`}>
                    <span className={`flex-1 min-w-0 truncate text-[13.5px] ${muted}`}>{label}</span>
                    <span className="flex items-center gap-1.5 min-w-0 max-w-[62%] text-[13px]">
                      <span className={`flex items-center gap-1.5 min-w-0 rounded-full px-2 py-0.5 line-through ${muted} ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.07]'}`}>
                        {isColor(settings[k]) && <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: settings[k] }} />}
                        <span className="truncate">{before}</span>
                      </span>
                      <ChevronUp size={13} className={`shrink-0 rotate-90 ${muted}`} />
                      <span className="flex items-center gap-1.5 min-w-0 rounded-full px-2 py-0.5 font-semibold" style={{ background: tint(0.16), color: isLight ? undefined : '#fff' }}>
                        {isColor(draft[k]) && <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: draft[k] }} />}
                        <span className="truncate">{after}</span>
                      </span>
                    </span>
                    <button
                      onClick={() => onRevert(k)}
                      className={`w-7 h-7 rounded-full grid place-items-center shrink-0 ${subtle}`}
                      aria-label={`${t.revertOne}: ${label}`}
                      title={t.revertOne}
                    >
                      <RotateCcw size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className={`h-px mx-1 ${isLight ? 'bg-slate-900/[0.08]' : 'bg-white/[0.08]'}`} />
          </div>
        )}

        {savedOnly ? (
          <div className="flex items-center justify-center gap-2 h-12 px-5 text-[14.5px] font-semibold" style={{ color: 'var(--ok)' }}>
            <span className="w-6 h-6 rounded-full grid place-items-center" style={{ background: 'color-mix(in srgb, var(--ok) 20%, transparent)' }}>
              <Check size={15} strokeWidth={3} />
            </span>
            {t.saved}
          </div>
        ) : (
          <div className="flex items-center gap-2 p-1.5 pl-2">
            <button
              onClick={() => dirty && setShowChanges((v) => !v)}
              className="flex-1 min-w-0 flex items-center gap-2.5 text-left rounded-full py-1 pl-1 pr-2"
              aria-expanded={showChanges}
            >
              {saveState === 'error' ? (
                <span className="w-9 h-9 rounded-full grid place-items-center shrink-0" style={{ background: 'color-mix(in srgb, var(--bad) 18%, transparent)', color: 'var(--bad)' }}>
                  <TriangleAlert size={17} />
                </span>
              ) : (
                <span
                  className="w-9 h-9 rounded-full grid place-items-center shrink-0 text-[15px] font-bold tabular-nums"
                  style={{ background: tint(0.18), color: hex, boxShadow: `inset 0 0 0 1px ${tint(0.4)}` }}
                >
                  {n}
                </span>
              )}
              <span className="min-w-0">
                {saveState === 'error' ? (
                  <span className="block text-[13px] font-medium leading-snug" style={{ color: 'var(--bad)' }}>{t.saveFailed}</span>
                ) : (
                  <>
                    <span className="block text-[14.5px] font-semibold truncate">
                      {n === 1 ? t.unsavedCountOne : t.unsavedCount.replace('{n}', n)}
                    </span>
                    <span className={`flex items-center gap-1 text-[12.5px] ${muted}`}>
                      {showChanges ? t.hideChanges : t.viewChanges}
                      <ChevronUp size={13} className={`transition-transform duration-200 ${showChanges ? 'rotate-180' : ''}`} />
                    </span>
                  </>
                )}
              </span>
            </button>
            {dirty && (
              <>
                <button
                  onClick={onDiscard}
                  className={`w-11 h-11 rounded-full grid place-items-center shrink-0 transition ${subtle}`}
                  aria-label={t.discard}
                  title={t.discard}
                >
                  <RotateCcw size={18} />
                </button>
                <button
                  onClick={onSave}
                  disabled={saveState === 'saving'}
                  className="h-11 pl-4 pr-5 rounded-full text-[14.5px] font-semibold text-white flex items-center gap-1.5 shrink-0 transition active:scale-[0.97] disabled:opacity-70"
                  style={{
                    background: `linear-gradient(135deg, ${hex}, ${tint(0.78)})`,
                    boxShadow: `0 8px 20px -8px ${tint(0.8)}, inset 0 1px 0 rgba(255,255,255,.35)`,
                  }}
                >
                  {saveState === 'saving' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={2.8} />}
                  {saveState === 'saving' ? t.saving : t.save}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
