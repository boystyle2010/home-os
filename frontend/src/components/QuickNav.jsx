import { useEffect, useRef, useState } from 'react';
import { LayoutGrid, X } from 'lucide-react';

// Collapsed navigation: one floating button in the bottom-right corner that
// fans the destinations out upwards. On wide screens it sits in the empty
// gutter right of the content; on phones it clears the home indicator and,
// in landscape, the Dynamic Island side.
export default function QuickNav({ items, accent, isLight, label }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const total = items.reduce((n, it) => n + (it.badge || 0), 0);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const glass = isLight
    ? { background: 'rgba(255,255,255,0.86)', borderColor: 'rgba(15,23,42,0.10)', color: '#0f172a' }
    : { background: 'rgba(26,30,46,0.78)', borderColor: 'rgba(255,255,255,0.12)', color: '#f1f5f9' };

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
      <nav
        ref={rootRef}
        aria-label={label}
        className="fixed z-30 flex flex-col items-end gap-2.5 quicknav-pos"
      >
        {open && (
          <ul className="flex flex-col-reverse items-end gap-2.5" role="menu">
            {items.map((it, i) => (
              <li key={it.key} role="none" className="quicknav-item" style={{ animationDelay: `${i * 35}ms` }}>
                <button
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    it.onClick();
                  }}
                  aria-current={it.active ? 'page' : undefined}
                  className="group flex items-center gap-3 pl-4 pr-1.5 py-1.5 rounded-full border backdrop-blur-2xl shadow-lg"
                  style={glass}
                >
                  <span className="text-[15px] font-medium whitespace-nowrap">{it.label}</span>
                  <span
                    className="relative w-10 h-10 rounded-full flex items-center justify-center"
                    style={
                      it.active
                        ? { backgroundColor: accent, color: '#fff' }
                        : { backgroundColor: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.08)' }
                    }
                  >
                    {it.icon}
                    {it.badge ? (
                      <span
                        className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10.5px] font-bold text-white flex items-center justify-center"
                        style={{ backgroundColor: accent }}
                      >
                        {it.badge}
                      </span>
                    ) : null}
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
          className="relative w-14 h-14 rounded-full border backdrop-blur-2xl flex items-center justify-center shadow-xl transition-transform active:scale-95"
          style={open ? { backgroundColor: accent, borderColor: 'transparent', color: '#fff' } : glass}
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
