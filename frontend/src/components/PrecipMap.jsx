// Precipitation map for the Weather app: rain radar from RainViewer (free, no key)
// over Esri's dark gray canvas (no API key; CARTO raster tiles now refuse to
// draw without one). No map library: a small slippy-map made of 256 px Web
// Mercator tiles (drag to move, + / − to zoom), the radar frames of the last
// ~2 hours (and the nowcast when the service offers it) play as an animation
// with a time slider.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, CloudRain, Crosshair, Minus, Pause, Play, Plus } from 'lucide-react';

const TILE = 256;
const MIN_Z = 3;
const MAX_Z = 7; // RainViewer's free radar tiles stop at zoom 7
const MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';
// Esri World Dark Gray: row is y, column is x. No key.
const BASE = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
const LABELS = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`;
const MAP_CREDIT = 'RainViewer · © Esri · © OpenStreetMap';

const T = {
  vi: {
    title: 'Bản đồ mưa', open: 'Mở bản đồ mưa', close: 'Đóng bản đồ', play: 'Phát', pause: 'Dừng', zoomIn: 'Phóng to', zoomOut: 'Thu nhỏ',
    center: 'Về vị trí đang xem', now: 'Bây giờ', forecast: 'Dự báo', loading: 'Đang tải radar…', failed: 'Chưa tải được radar mưa.',
    light: 'Nhẹ', heavy: 'To', ago: (m) => `${m} phút trước`, ahead: (m) => `${m} phút tới`,
  },
  en: {
    title: 'Precipitation Map', open: 'Open the precipitation map', close: 'Close map', play: 'Play', pause: 'Pause', zoomIn: 'Zoom in', zoomOut: 'Zoom out',
    center: 'Back to this place', now: 'Now', forecast: 'Forecast', loading: 'Loading radar…', failed: 'Could not load the rain radar.',
    light: 'Light', heavy: 'Heavy', ago: (m) => `${m} min ago`, ahead: (m) => `in ${m} min`,
  },
};

// Radar frames, shared by the card and the full-screen map (refreshed every 5 minutes).
let mapsCache = null;
async function loadFrames() {
  if (mapsCache && Date.now() - mapsCache.at < 5 * 60 * 1000) return mapsCache.data;
  const r = await fetch(MAPS_URL, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  const host = d.host || 'https://tilecache.rainviewer.com';
  const past = (d.radar?.past || []).map((f) => ({ ...f, kind: 'past' }));
  const now = (d.radar?.nowcast || []).map((f) => ({ ...f, kind: 'nowcast' }));
  const frames = [...past, ...now].filter((f) => f && f.path && f.time);
  const data = { host, frames, nowIndex: Math.max(0, past.length - 1) };
  mapsCache = { at: Date.now(), data };
  return data;
}

export function useRadar() {
  const [state, setState] = useState(() => (mapsCache ? { data: mapsCache.data } : { loading: true }));
  useEffect(() => {
    let alive = true;
    loadFrames()
      .then((data) => alive && setState({ data }))
      .catch(() => alive && setState({ error: true }));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

// Web Mercator: degrees ↔ world pixels at zoom z.
const world = (z) => TILE * 2 ** z;
const toPx = (lat, lon, z) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * world(z), y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world(z) };
};
const toLatLon = (x, y, z) => {
  const n = Math.PI - (2 * Math.PI * y) / world(z);
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lon: (x / world(z)) * 360 - 180 };
};

const radarUrl = (host, frame, z, x, y) => `${host}${frame.path}/${TILE}/${z}/${x}/${y}/2/1_1.png`;

// The map itself: base tiles + every radar frame as its own layer (only the
// current one visible), so the animation never waits for a download.
function TileMap({ center, z, size, radar, frame, marker, layers = 'current' }) {
  const c = toPx(center.lat, center.lon, z);
  const left = c.x - size.w / 2;
  const top = c.y - size.h / 2;
  const n = 2 ** z;
  const tiles = [];
  if (size.w && size.h) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
        tiles.push({ tx, ty, x: ((tx % n) + n) % n, px: tx * TILE - left, py: ty * TILE - top });
      }
    }
  }
  const frames = radar?.frames || [];
  const shown = layers === 'all' ? frames.map((f, i) => i) : frame != null && frames[frame] ? [frame] : [];
  const m = marker ? toPx(marker.lat, marker.lon, z) : null;
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#1b1f27]" data-radar-map={z}>
      {tiles.map((t) => (
        <img
          key={`b${z}/${t.tx}/${t.ty}`}
          src={BASE(z, t.x, t.ty)}
          alt=""
          draggable={false}
          className="absolute select-none pointer-events-none"
          style={{ left: t.px, top: t.py, width: TILE, height: TILE }}
        />
      ))}
      {tiles.map((t) => (
        <img
          key={`l${z}/${t.tx}/${t.ty}`}
          src={LABELS(z, t.x, t.ty)}
          alt=""
          draggable={false}
          className="absolute select-none pointer-events-none"
          style={{ left: t.px, top: t.py, width: TILE, height: TILE }}
        />
      ))}
      {shown.map((i) => (
        <div key={frames[i].path} className="absolute inset-0 pointer-events-none" style={{ opacity: i === frame ? 0.8 : 0 }} data-radar-frame={i === frame ? frames[i].time : undefined}>
          {tiles.map((t) => (
            <img
              key={`r${z}/${t.tx}/${t.ty}`}
              src={radarUrl(radar.host, frames[i], z, t.x, t.ty)}
              alt=""
              draggable={false}
              className="absolute select-none"
              style={{ left: t.px, top: t.py, width: TILE, height: TILE }}
            />
          ))}
        </div>
      ))}
      {m && (
        <span
          className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-sky-400 ring-[3px] ring-white shadow-[0_0_0_6px_rgba(56,189,248,0.25)] pointer-events-none"
          style={{ left: m.x - left, top: m.y - top }}
          data-radar-marker
        />
      )}
    </div>
  );
}

function useSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

const fmtTime = (t, lang) => new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(t * 1000));

function Legend({ L }) {
  return (
    <div className="flex items-center gap-2 text-[11.5px] font-semibold text-white/75">
      <span>{L.light}</span>
      <span className="h-[5px] w-20 rounded-full" style={{ background: 'linear-gradient(90deg,#88ddee,#0099cc,#0077aa,#ffee00,#ff4400,#c10000)' }} />
      <span>{L.heavy}</span>
    </div>
  );
}

// Card in the Weather app: the latest radar frame around the place, tap = full screen.
export function PrecipCard({ lat, lon, lang, Card }) {
  const L = T[lang === 'en' ? 'en' : 'vi'];
  const radar = useRadar();
  const box = useRef(null);
  const size = useSize(box);
  const [open, setOpen] = useState(false);
  const data = radar.data;
  return (
    <>
      <Card icon={CloudRain} title={L.title} right={data?.frames?.length ? <span className="normal-case tracking-normal font-medium">{fmtTime(data.frames[data.nowIndex].time, lang)}</span> : null}>
        <button
          ref={box}
          type="button"
          onClick={() => setOpen(true)}
          aria-label={L.open}
          className="relative block w-full h-56 rounded-[16px] overflow-hidden active:opacity-85"
          data-precip-card
        >
          {lat != null && <TileMap center={{ lat, lon }} z={6} size={size} radar={data} frame={data?.nowIndex} marker={{ lat, lon }} />}
          {(radar.loading || radar.error) && (
            <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-2.5 py-1 text-[12px] font-medium text-white/85">{radar.error ? L.failed : L.loading}</span>
          )}
        </button>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Legend L={L} />
          <span className="text-[10.5px] text-white/50">{MAP_CREDIT}</span>
        </div>
      </Card>
      {open && <PrecipMap lat={lat} lon={lon} lang={lang} onClose={() => setOpen(false)} />}
    </>
  );
}

// Full-screen map with the animation.
export default function PrecipMap({ lat, lon, lang, onClose }) {
  const L = T[lang === 'en' ? 'en' : 'vi'];
  const radar = useRadar();
  const data = radar.data;
  const box = useRef(null);
  const size = useSize(box);
  const [z, setZ] = useState(6);
  const [center, setCenter] = useState({ lat, lon });
  const [frame, setFrame] = useState(null);
  const [playing, setPlaying] = useState(false);
  const drag = useRef(null);
  const frames = useMemo(() => data?.frames || [], [data]);

  useEffect(() => {
    if (data && frame == null) setFrame(data.nowIndex);
  }, [data, frame]);
  useEffect(() => {
    if (!playing || frames.length < 2) return undefined;
    const id = setInterval(() => setFrame((f) => ((f ?? 0) + 1) % frames.length), 650);
    return () => clearInterval(id);
  }, [playing, frames.length]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onPointerDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const c = toPx(center.lat, center.lon, z);
    drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const x = d.cx - (e.clientX - d.x);
    const y = Math.max(0, Math.min(world(z), d.cy - (e.clientY - d.y)));
    setCenter(toLatLon(x, y, z));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const zoom = (by) => setZ((v) => Math.max(MIN_Z, Math.min(MAX_Z, v + by)));
  const cur = frame != null ? frames[frame] : null;
  const label = (() => {
    if (!cur || !data) return '';
    const mins = Math.round((cur.time - frames[data.nowIndex].time) / 60);
    if (mins === 0) return L.now;
    return mins < 0 ? L.ago(-mins) : L.ahead(mins);
  })();

  // Portal: the Weather pages move with a transform while swiping; the map's own
  // touches must not reach the page swipe (React events bubble through portals).
  const stop = (e) => e.stopPropagation();
  return createPortal(
    <div
      className="fixed inset-0 z-[60] bg-black text-white animate-app-open"
      role="dialog"
      aria-label={L.title}
      data-precip-map
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      onTouchCancel={stop}
    >
      <div
        ref={box}
        className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => zoom(1)}
      >
        <TileMap center={center} z={z} size={size} radar={data} frame={frame} marker={{ lat, lon }} layers="all" />
      </div>

      <div className="absolute top-0 inset-x-0 z-10 flex items-start justify-between px-safe [--gutter:16px] pointer-events-none" style={{ paddingTop: 'calc(var(--bar-top) + 8px)' }}>
        <button type="button" onClick={onClose} aria-label={L.close} className="wx-glass pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center" data-precip-close>
          <ChevronLeft size={24} />
        </button>
        <div className="flex flex-col gap-2 pointer-events-auto">
          <button type="button" onClick={() => zoom(1)} disabled={z >= MAX_Z} aria-label={L.zoomIn} className="wx-glass w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-40" data-precip-zoom-in>
            <Plus size={20} />
          </button>
          <button type="button" onClick={() => zoom(-1)} disabled={z <= MIN_Z} aria-label={L.zoomOut} className="wx-glass w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-40" data-precip-zoom-out>
            <Minus size={20} />
          </button>
          <button type="button" onClick={() => setCenter({ lat, lon })} aria-label={L.center} className="wx-glass w-11 h-11 rounded-full flex items-center justify-center">
            <Crosshair size={19} />
          </button>
        </div>
      </div>

      <div className="absolute bottom-0 inset-x-0 z-10 px-safe [--gutter:14px]" style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}>
        <div className="wx-glass rounded-[22px] px-4 py-3 max-w-xl mx-auto">
          {radar.error ? (
            <p className="text-[14px] text-center py-1">{L.failed}</p>
          ) : !frames.length ? (
            <p className="text-[14px] text-center py-1">{L.loading}</p>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? L.pause : L.play} className="w-10 h-10 shrink-0 rounded-full bg-white/20 flex items-center justify-center" data-precip-play>
                  {playing ? <Pause size={18} className="fill-current" /> : <Play size={18} className="fill-current ml-0.5" />}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between text-[14px] font-semibold tabular-nums">
                    <span data-precip-time>{cur ? fmtTime(cur.time, lang) : ''}</span>
                    <span className={`text-[12.5px] ${cur?.kind === 'nowcast' ? 'text-sky-300' : 'text-white/70'}`}>{cur?.kind === 'nowcast' ? `${L.forecast} · ${label}` : label}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={frames.length - 1}
                    value={frame ?? 0}
                    onChange={(e) => {
                      setPlaying(false);
                      setFrame(Number(e.target.value));
                    }}
                    className="w-full accent-white"
                    aria-label={L.title}
                    data-precip-slider
                  />
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Legend L={L} />
                <span className="text-[10.5px] text-white/55">{MAP_CREDIT}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  ,
    document.body
  );
}
