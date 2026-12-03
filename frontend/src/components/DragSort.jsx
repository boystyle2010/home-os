// Drag-to-reorder for short vertical lists (iOS edit mode: drag the ≡ handle).
// Works with finger, pen and mouse through pointer events; the handle has
// `touch-action: none` so iOS doesn't scroll the page instead of dragging.
import { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

export function useDragSort(ids, onReorder) {
  const [drag, setDrag] = useState(null); // { id, from, to, dy, h }
  const rows = useRef({});
  const ref = (id) => (el) => {
    if (el) rows.current[id] = el;
    else delete rows.current[id];
  };
  const start = (id) => (e) => {
    if (e.button > 0) return;
    const rects = ids.map((i) => rows.current[i]?.getBoundingClientRect());
    const from = ids.indexOf(id);
    if (from < 0 || rects.some((r) => !r)) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const h = rects[from].height;
    let to = from;
    const move = (ev) => {
      const dy = ev.clientY - startY;
      const center = rects[from].top + h / 2 + dy;
      to = rects.filter((r, i) => i !== from && r.top + r.height / 2 < center).length;
      setDrag({ id, from, to, dy, h });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDrag(null);
      if (to !== from) {
        const next = ids.filter((x) => x !== id);
        next.splice(to, 0, id);
        onReorder(next);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    navigator.vibrate?.(8);
    setDrag({ id, from, to: from, dy: 0, h });
  };
  const rowStyle = (id) => {
    if (!drag) return undefined;
    if (id === drag.id) return { transform: `translateY(${drag.dy}px) scale(1.02)`, position: 'relative', zIndex: 10, transition: 'none' };
    const i = ids.indexOf(id);
    let shift = 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -drag.h;
    if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = drag.h;
    return { transform: `translateY(${shift}px)`, transition: 'transform 0.18s ease' };
  };
  return { ref, start, rowStyle, dragging: drag?.id || null };
}

// The ≡ handle. `onPointerDown` comes from useDragSort().start(id).
export function DragHandle({ onPointerDown, label, className = '' }) {
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onClick={(e) => e.preventDefault()}
      aria-label={label}
      data-drag-handle
      className={`w-10 h-10 -mr-2 flex items-center justify-center shrink-0 opacity-60 cursor-grab active:cursor-grabbing ${className}`}
      style={{ touchAction: 'none' }}
    >
      <GripVertical size={22} />
    </button>
  );
}
