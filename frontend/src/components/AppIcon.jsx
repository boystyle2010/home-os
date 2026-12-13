import { useState } from 'react';
import {
  Activity,
  Box,
  Camera,
  Cpu,
  Globe,
  HardDrive,
  Home,
  Play,
  Server,
  Shield,
} from 'lucide-react';

const ICON_MAP = {
  home: { Icon: Home, grad: 'from-sky-400 to-blue-600', color: '#38bdf8', from: '#38bdf8', to: '#2563eb' },
  shield: { Icon: Shield, grad: 'from-emerald-400 to-teal-600', color: '#10b981', from: '#34d399', to: '#0d9488' },
  camera: { Icon: Camera, grad: 'from-indigo-400 to-purple-600', color: '#818cf8', from: '#818cf8', to: '#9333ea' },
  'hard-drive': { Icon: HardDrive, grad: 'from-amber-400 to-orange-600', color: '#f59e0b', from: '#fbbf24', to: '#ea580c' },
  globe: { Icon: Globe, grad: 'from-cyan-400 to-blue-600', color: '#06b6d4', from: '#22d3ee', to: '#2563eb' },
  play: { Icon: Play, grad: 'from-rose-400 to-pink-600', color: '#f43f5e', from: '#fb7185', to: '#db2777' },
  activity: { Icon: Activity, grad: 'from-violet-400 to-fuchsia-600', color: '#a855f7', from: '#a78bfa', to: '#c026d3' },
  cpu: { Icon: Cpu, grad: 'from-orange-400 to-red-600', color: '#fb923c', from: '#fb923c', to: '#dc2626' },
  server: { Icon: Server, grad: 'from-slate-400 to-slate-700', color: '#94a3b8', from: '#94a3b8', to: '#334155' },
  box: { Icon: Box, grad: 'from-pink-400 to-rose-600', color: '#ec4899', from: '#f472b6', to: '#e11d48' },
};

// Home OS's own full-bleed icons ("hos:<id>", public/icons/apps): the Home OS
// family apps and a few common smart-home apps.
export const HOS_ICONS = [
  { id: 'hos:omnidrive', label: 'OmniDrive Pro' },
  { id: 'hos:appmanager', label: 'AppManager Pro' },
  { id: 'hos:ubuntu-update', label: 'Ubuntu Update' },
  { id: 'hos:backup-manager', label: 'CasaOS Backup Manager' },
  { id: 'hos:home-assistant', label: 'Home Assistant' },
  { id: 'hos:zwave-js-ui', label: 'Z-Wave JS UI' },
];

// Real logos: "di:<slug>" (dashboard-icons, cached by Home OS) or "img:<file>"
// (favicon / upload). Everything else is a built-in glyph name.
export const HOS_ICON_REV = '080b';

export function iconSrc(name) {
  if (typeof name !== 'string') return null;
  // ?v= changes whenever the icon set is redrawn (assets/gen-app-icons.py), so
  // browsers and the home-screen app never keep showing an old drawing.
  if (name.startsWith('hos:')) return `/icons/apps/${encodeURIComponent(name.slice(4))}.webp?v=${HOS_ICON_REV}`;
  if (name.startsWith('di:')) return `/api/icons/di/${encodeURIComponent(name.slice(3))}.png`;
  if (name.startsWith('img:')) return `/api/icons/file/${encodeURIComponent(name.slice(4))}`;
  return null;
}

export const GLYPHS = Object.keys(ICON_MAP);

export default function AppIcon({
  name = 'box',
  style = 'ios',
  accent = '#ec4899',
  size = 'md',
  isLight = false,
}) {
  const [broken, setBroken] = useState(null);
  const src = iconSrc(name);
  const entry = ICON_MAP[name] || ICON_MAP.box;
  const Icon = entry.Icon;

  const boxSize = {
    xs: 'w-8 h-8',
    sm: 'w-10 h-10',
    md: 'w-12 h-12',
    lg: 'w-14 h-14',
    xl: 'w-[60px] h-[60px] sm:w-16 sm:h-16',
    'home-s': 'w-[50px] h-[50px] sm:w-[54px] sm:h-[54px]',
    'home-l': 'w-[70px] h-[70px] sm:w-[76px] sm:h-[76px]',
    fill: 'w-full h-full',
  }[size] || 'w-12 h-12';
  const glyphSize = { xs: 15, sm: 18, md: 22, lg: 26, xl: 27, 'home-s': 23, 'home-l': 31, fill: 9 }[size] || 22;

  // 0a. Home OS's own icons fill the whole squircle (they bring their own background).
  if (src && name.startsWith('hos:') && broken !== src) {
    return (
      // Opaque, full-bleed like an iOS app icon: no glass tile, no frame.
      <div className={`${boxSize} ios-squircle hos-solid relative flex shrink-0 overflow-hidden`}>
        <img
          src={src}
          alt=""
          draggable={false}
          onError={() => setBroken(src)}
          className="w-full h-full"
          style={style === 'mono' ? { filter: 'grayscale(1) contrast(1.1)' } : undefined}
        />
      </div>
    );
  }

  // 0b. Real logo on a neutral tile (falls back to the glyph if it can't load)
  if (src && broken !== src) {
    const tile =
      style === 'tinted'
        ? { backgroundColor: `${accent}26`, borderColor: `${accent}55` }
        : style === 'solid'
        ? { backgroundColor: accent, borderColor: 'transparent' }
        : null; // default: frosted glass tile (.glass-tile)
    const glass = tile ? 'border' : isLight ? 'glass-tile-light' : 'glass-tile';
    return (
      <div className={`${boxSize} ios-squircle ${glass} flex items-center justify-center shrink-0 overflow-hidden`} style={tile || undefined}>
        <img
          src={src}
          alt=""
          draggable={false}
          loading="lazy"
          onError={() => setBroken(src)}
          className="w-[72%] h-[72%] object-contain"
          style={style === 'mono' ? { filter: 'grayscale(1) contrast(1.1)' } : undefined}
        />
      </div>
    );
  }

  // 1. iOS Native Squircle (Gradient chiều sâu + viền sáng chuẩn Apple)
  if (style === 'ios') {
    return (
      // Solid, vivid gradient with a soft top light and a bold white glyph
      // (like iOS app icons) — opaque so it stays crisp on any wallpaper.
      <div
        className={`${boxSize} ios-squircle hos-solid relative flex items-center justify-center text-white shrink-0 overflow-hidden`}
        style={{
          background: `radial-gradient(120% 90% at 30% 0%, rgba(255,255,255,0.32), rgba(255,255,255,0) 60%), linear-gradient(150deg, ${entry.from}, ${entry.to})`,
        }}
      >
        <Icon size={Math.round(glyphSize * 1.12)} strokeWidth={2.4} className="relative drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]" />
      </div>
    );
  }

  // 2. Tinted (Kính tối viền màu sắc nét)
  if (style === 'tinted') {
    return (
      <div
        className={`${boxSize} ios-squircle flex items-center justify-center shrink-0 border`}
        style={{
          backgroundColor: `${entry.color}20`,
          borderColor: `${entry.color}55`,
          color: entry.color,
        }}
      >
        <Icon size={glyphSize} strokeWidth={2} />
      </div>
    );
  }

  // 3. Solid (Đồng bộ màu nhấn Accent)
  if (style === 'solid') {
    return (
      <div
        className={`${boxSize} ios-squircle flex items-center justify-center text-white shrink-0 shadow-md`}
        style={{ backgroundColor: accent }}
      >
        <Icon size={glyphSize} strokeWidth={2} />
      </div>
    );
  }

  // 4. Mono (Đơn sắc tối giản)
  return (
    <div
      className={`${boxSize} ios-squircle flex items-center justify-center shrink-0 border ${
        isLight
          ? 'bg-slate-900/5 border-slate-900/15 text-slate-800'
          : 'bg-white/8 border-white/15 text-slate-200'
      }`}
    >
      <Icon size={glyphSize} strokeWidth={1.9} />
    </div>
  );
}
