import { useEffect, useState } from 'react';
import { LayoutGrid, X } from 'lucide-react';

// Home OS navigation. Two styles (Settings → Home screen → Navigation bar):
//  - "collapsed": one floating button that fans the destinations out upwards
//  - "expanded":  an always-visible glass bar
// Either can sit on the left, in the centre or on the right. Positions clear
// the home indicator and, in landscape, the Dynamic Island; on wide screens the
// side positions move into the empty gutter next to the content.
export default function QuickNav({ items, accent, isLight, label, mode = 'expanded', position = 'center', glassClass = '', surfaceStyle = {} }) {
  const [open, setOpen] = useState(false);
  const total = items.reduce((n, it) => n + (it.badge || 0), 0);
  const pos = ['left', 'center', 'right'].includes(position) ? position : 'right';

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => setOpen(false), [mode, position]);

  const glass = isLight
    ? { background: 'rgba(255,255,255,0.86)', borderColor: 'rgba(15,23,42,0.10)', color: '#0f172a' }
    : { background: 'rgba(26,30,46,0.78)', borderColor: 'rgba(255,255,255,0.12)', color: '#f1f5f9' };
  const idle = isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.08)';

  const Badge = ({ n }) =>
    n ? (
      <span
        className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10.5px] font-bold text-white flex items-center justify-center"
        style={{ backgroundColor: accent }}
      >
        {n}
      </span>
    ) : null;

  if (mode === 'expanded') {
    // Same look as the classic Home OS dock: a wide glass bar with four equal
    // tabs, rounded with the UI style's --radius-nav / --radius-pill.
    const justify = pos === 'left' ? 'justify-start' : pos === 'center' ? 'justify-center' : 'justify-end';
    return (
      <nav
        aria-label={label}
        className={`fixed bottom-0 inset-x-0 z-30 flex ${justify} px-safe pointer-events-none`}
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
      >
        <div
          className={`pointer-events-auto ${glassClass} w-full max-w-sm p-1.5 grid grid-cols-4 gap-1`}
          style={{
            ...surfaceStyle,
            background: isLight ? 'rgba(255,255,255,0.82)' : 'rgba(22,26,40,0.72)',
            borderRadius: 'var(--radius-nav)',
          }}
        >
          {items.map((it) => (
            <button
              key={it.key}
              onClick={it.onClick}
              aria-current={it.active ? 'page' : undefined}
              className={`relative h-[54px] [@media(max-height:500px)]:h-11 flex flex-col items-center justify-center gap-1 transition-colors ${
                it.active ? '' : isLight ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-slate-100'
              }`}
              style={{
                borderRadius: 'var(--radius-pill)',
                ...(it.active ? { color: accent, backgroundColor: isLight ? 'rgba(15,23,42,0.05)' : 'rgba(255,255,255,0.08)' } : {}),
              }}
            >
              <span className="relative">
                {it.icon}
                {it.badge ? (
                  <span
                    className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10.5px] font-bold text-white flex items-center justify-center"
                    style={{ backgroundColor: accent }}
                  >
                    {it.badge}
                  </span>
                ) : null}
              </span>
              <span className="text-[11px] font-medium leading-none truncate max-w-full px-1 [@media(max-height:500px)]:hidden">
                {it.label}
              </span>
            </button>
          ))}
        </div>
      </nav>
    );
  }

  const align = pos === 'left' ? 'items-start' : pos === 'center' ? 'items-center' : 'items-end';
  return (
    <>
      {open && (
        <button
          aria-label={label}
          tabIndex={-1}
          className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[2px] cursor-default"
          onClick={() => setOpen(false)}
        />
      )}
      <nav aria-label={label} className={`fixed z-30 flex flex-col gap-2.5 quicknav-pos quicknav-${pos} ${align}`}>
        {open && (
          <ul className={`flex flex-col-reverse gap-2.5 ${align}`} role="menu">
            {items.map((it, i) => (
              <li key={it.key} role="none" className="quicknav-item" style={{ animationDelay: `${i * 35}ms` }}>
                <button
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    it.onClick();
                  }}
                  aria-current={it.active ? 'page' : undefined}
                  className={`flex items-center gap-3 py-1.5 border backdrop-blur-2xl shadow-lg ${
                    pos === 'left' ? 'flex-row-reverse pr-4 pl-1.5' : 'pl-4 pr-1.5'
                  }`}
                  style={{ ...glass, borderRadius: 'var(--radius-nav)' }}
                >
                  <span className="text-[15px] font-medium whitespace-nowrap">{it.label}</span>
                  <span
                    className="relative w-10 h-10 flex items-center justify-center"
                    style={{ borderRadius: 'var(--radius-pill)', ...(it.active ? { backgroundColor: accent, color: '#fff' } : { backgroundColor: idle }) }}
                  >
                    {it.icon}
                    <Badge n={it.badge} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={label}
          className="relative w-14 h-14 border backdrop-blur-2xl flex items-center justify-center shadow-xl transition-transform active:scale-95"
          style={{ borderRadius: 'var(--radius-nav)', ...(open ? { backgroundColor: accent, borderColor: 'transparent', color: '#fff' } : glass) }}
        >
          <span className={`transition-transform duration-200 ${open ? 'rotate-90' : ''}`}>
            {open ? <X size={24} /> : <LayoutGrid size={23} />}
          </span>
          {!open && total > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center border-2"
              style={{ backgroundColor: accent, borderColor: 'var(--base)' }}
            >
              {total}
            </span>
          )}
        </button>
      </nav>
    </>
  );
}

// Small schematic used in Settings to preview the navigation style/position.
export function NavPreview({ mode, position, accent, isLight }) {
  const frame = isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.05)';
  const line = isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.16)';
  const justify = position === 'left' ? 'justify-start' : position === 'center' ? 'justify-center' : 'justify-end';
  return (
    <div className="grid grid-cols-2 gap-3" aria-hidden>
      {[
        ['portrait', 'w-[78px] h-[132px]'],
        ['landscape', 'w-full h-[96px]'],
      ].map(([k, size]) => (
        <div key={k} className="flex items-end justify-center">
          <div className={`${size} rounded-[18px] border-2 p-2 flex flex-col`} style={{ borderColor: line, background: frame }}>
            <div className="flex-1 grid grid-cols-4 gap-1 content-start">
              {Array.from({ length: k === 'portrait' ? 8 : 12 }).map((_, i) => (
                <span key={i} className="aspect-square rounded-[4px]" style={{ background: line }} />
              ))}
            </div>
            <div className={`flex ${justify}`}>
              {mode === 'expanded' ? (
                <span className="h-3 w-12 rounded-full" style={{ background: accent }} />
              ) : (
                <span className="w-4 h-4 rounded-full" style={{ background: accent }} />
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
