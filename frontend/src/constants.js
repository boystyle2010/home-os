export const LAYOUT_VERSION = 2;

export const DEFAULT_SETTINGS = {
  layoutVersion: LAYOUT_VERSION,
  lang: 'vi',
  themeMode: 'dark', // 'dark' | 'light' | 'amoled'
  accent: '#ec4899',
  fontScale: 1,
  uiStyle: 'rounded', // 'rounded' (22px) | 'soft' (14px) | 'crisp' (4px)
  iconStyle: 'ios', // 'ios' | 'tinted' | 'solid' | 'mono'
  glassBlur: 22,
  glassOpacity: 10,
  wallpaper: 'aurora',
  appIcon: 'aurora',
  clockStyle: 'minimal', // 'minimal' | 'bold' | 'analog' | 'flip' | 'compact'
  use24h: true,
  showSeconds: false,
  dateFormat: 'full', // 'full' | 'dmy' | 'mdy'
  mobileCols: 4,
  desktopCols: 6,
  routeOverride: 'auto', // 'auto' | 'lan' | 'tunnel'
};

export const ACCENT_PRESETS = [
  { name: 'Sky', hex: '#38bdf8' },
  { name: 'Violet', hex: '#8b5cf6' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Amber', hex: '#f59e0b' },
];

export const UI_STYLES = {
  rounded: {
    label: 'Rounded',
    radius: 26,
    navRadius: 9999,
    pillRadius: 9999,
    sampleRadius: 9999,
  },
  soft: {
    label: 'Soft',
    radius: 14,
    navRadius: 18,
    pillRadius: 12,
    sampleRadius: 7,
  },
  crisp: {
    label: 'Crisp',
    radius: 4,
    navRadius: 6,
    pillRadius: 4,
    sampleRadius: 2,
  },
};

// Every wallpaper has a flat "base" colour. The top of the wallpaper is exactly that
// colour (glows start lower down), and the iOS status bar (theme-color), Settings
// and the app viewer use it too, so the opaque status bar blends into the page
// the way it does in AppManager Pro.
const glow = (shape, at, rgba) => `radial-gradient(${shape} at ${at}, ${rgba} 0%, transparent 72%)`;

export const WALLPAPERS = [
  {
    id: 'aurora',
    name: 'Aurora',
    darkBase: '#0a0f1c',
    lightBase: '#eef2f8',
    dark: [
      glow('ellipse 75% 42%', '10% 38%', 'rgba(14,165,233,0.24)'),
      glow('ellipse 70% 42%', '90% 50%', 'rgba(192,38,211,0.20)'),
      glow('ellipse 65% 38%', '50% 88%', 'rgba(79,70,229,0.18)'),
      '#0a0f1c',
    ].join(', '),
    light: [
      glow('ellipse 75% 42%', '10% 38%', 'rgba(56,189,248,0.26)'),
      glow('ellipse 70% 42%', '90% 50%', 'rgba(236,72,153,0.18)'),
      glow('ellipse 65% 38%', '50% 88%', 'rgba(129,140,248,0.18)'),
      '#eef2f8',
    ].join(', '),
  },
  {
    id: 'midnight',
    name: 'Midnight',
    darkBase: '#080b17',
    lightBase: '#eef1fb',
    dark: [
      glow('ellipse 90% 45%', '50% 45%', 'rgba(99,102,241,0.28)'),
      glow('ellipse 60% 35%', '85% 90%', 'rgba(56,189,248,0.12)'),
      '#080b17',
    ].join(', '),
    light: [glow('ellipse 90% 45%', '50% 45%', 'rgba(99,102,241,0.20)'), '#eef1fb'].join(', '),
  },
  {
    id: 'sunset',
    name: 'Sunset',
    darkBase: '#130a15',
    lightBase: '#fdf1f2',
    dark: [
      glow('ellipse 75% 42%', '15% 40%', 'rgba(244,63,94,0.26)'),
      glow('ellipse 70% 40%', '85% 78%', 'rgba(245,158,11,0.18)'),
      '#130a15',
    ].join(', '),
    light: [
      glow('ellipse 75% 42%', '15% 40%', 'rgba(251,113,133,0.26)'),
      glow('ellipse 70% 40%', '85% 78%', 'rgba(251,191,36,0.20)'),
      '#fdf1f2',
    ].join(', '),
  },
  {
    id: 'emerald',
    name: 'Forest',
    darkBase: '#07110f',
    lightBase: '#ecf7f2',
    dark: [
      glow('ellipse 75% 42%', '85% 40%', 'rgba(16,185,129,0.24)'),
      glow('ellipse 65% 38%', '15% 82%', 'rgba(20,184,166,0.14)'),
      '#07110f',
    ].join(', '),
    light: [glow('ellipse 75% 42%', '85% 40%', 'rgba(52,211,153,0.24)'), '#ecf7f2'].join(', '),
  },
];

export function baseColor(settings) {
  if (settings.themeMode === 'amoled') return '#000000';
  const wp = WALLPAPERS.find((w) => w.id === settings.wallpaper) || WALLPAPERS[0];
  return settings.themeMode === 'light' ? wp.lightBase : wp.darkBase;
}

export const PWA_ICONS = [
  { id: 'aurora', name: 'Aurora', src: '/icons/homeos-aurora.svg' },
  { id: 'obsidian', name: 'Obsidian', src: '/icons/homeos-obsidian.svg' },
  { id: 'sunset', name: 'Sunset', src: '/icons/homeos-sunset.svg' },
  { id: 'frost', name: 'Frost', src: '/icons/homeos-frost.svg' },
];

