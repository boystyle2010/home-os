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

export const WALLPAPERS = [
  {
    id: 'aurora',
    name: 'Aurora',
    dark: 'radial-gradient(circle at 15% 15%, rgba(14,165,233,0.28), transparent 45%), radial-gradient(circle at 85% 20%, rgba(217,70,239,0.24), transparent 45%), linear-gradient(160deg, #070b14 0%, #0f172a 55%, #090d16 100%)',
    light: 'radial-gradient(circle at 15% 15%, rgba(56,189,248,0.28), transparent 50%), radial-gradient(circle at 85% 20%, rgba(236,72,153,0.22), transparent 50%), linear-gradient(160deg, #f8fafc 0%, #e2e8f0 100%)',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    dark: 'radial-gradient(circle at 50% 0%, rgba(99,102,241,0.3), transparent 55%), linear-gradient(180deg, #060913 0%, #0b1120 100%)',
    light: 'radial-gradient(circle at 50% 0%, rgba(99,102,241,0.2), transparent 55%), linear-gradient(180deg, #f1f5f9 0%, #e0e7ff 100%)',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    dark: 'radial-gradient(circle at 20% 20%, rgba(244,63,94,0.28), transparent 48%), radial-gradient(circle at 80% 75%, rgba(245,158,11,0.2), transparent 50%), linear-gradient(155deg, #120914 0%, #1c1020 100%)',
    light: 'radial-gradient(circle at 20% 20%, rgba(251,113,133,0.28), transparent 50%), linear-gradient(155deg, #fff1f2 0%, #fef3c7 100%)',
  },
  {
    id: 'emerald',
    name: 'Forest',
    dark: 'radial-gradient(circle at 80% 15%, rgba(16,185,129,0.26), transparent 45%), linear-gradient(160deg, #061210 0%, #0a1917 100%)',
    light: 'radial-gradient(circle at 80% 15%, rgba(52,211,153,0.25), transparent 50%), linear-gradient(160deg, #ecfdf5 0%, #e2e8f0 100%)',
  },
];

export const PWA_ICONS = [
  { id: 'aurora', name: 'Aurora', src: '/icons/homeos-aurora.svg' },
  { id: 'obsidian', name: 'Obsidian', src: '/icons/homeos-obsidian.svg' },
  { id: 'sunset', name: 'Sunset', src: '/icons/homeos-sunset.svg' },
  { id: 'frost', name: 'Frost', src: '/icons/homeos-frost.svg' },
];

