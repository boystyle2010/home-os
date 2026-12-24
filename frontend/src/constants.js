export const LAYOUT_VERSION = 4;

export const DEFAULT_SETTINGS = {
  layoutVersion: LAYOUT_VERSION,
  lang: 'vi',
  lockStyle: 'hologram', // 'hologram' | 'robot' | 'classic' — the PIN lock screen
  themeMode: 'dark', // 'dark' | 'light' | 'amoled'
  accent: '#ec4899',
  fontScale: 1,
  uiStyle: 'rounded', // 'rounded' (22px) | 'soft' (14px) | 'crisp' (4px)
  iconStyle: 'ios', // 'ios' | 'tinted' | 'solid' | 'mono'
  glassBlur: 40,
  glassOpacity: 10,
  pwaZoom: false, // home-screen app may pinch-zoom (index.html window.HOS_ZOOM; mirrored to localStorage homeos_zoom)
  splash: true, // splash screen at app start (index.html; mirrored to localStorage homeos_splash)
  wallpaper: 'aurora',
  appIcon: 'aurora', // colour
  appIconShape: 'grid', // 'grid' | 'glow' | 'server'
  clockStyle: 'minimal', // 'minimal' | 'bold' | 'analog' | 'flip' | 'compact'
  use24h: true,
  showSeconds: false,
  dateFormat: 'full', // 'full' | 'dmy' | 'mdy'
  mobileCols: 4,
  desktopCols: 6,
  routeOverride: 'auto', // 'auto' | 'lan' | 'tunnel'
  weatherEnabled: true,
  weatherUnit: 'c', // 'c' | 'f'
  weatherCity: null, // { name, lat, lon } — null = device location
  iconSize: 'm', // 's' | 'm' | 'l'
  showLabels: true,
  groupFolders: false, // collapse apps of the same group into folders
  showClock: true,
  showHealth: true,
  showSearch: true,
  motionEnabled: true,
  navStyle: 'expanded', // 'expanded' (classic dock, default) | 'collapsed' (floating button)
  navPosition: 'center', // 'left' | 'center' | 'right'
  defaultOpenMode: 'direct', // for newly added apps; core apps stay embedded
  customWallpaper: null, // 'img:wp-….jpg' when wallpaper === 'custom'
  wallpaperDim: 30, // % darkening (or lightening in light theme) of a photo wallpaper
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
    radius: 32,
    controlRadius: 9999,
    innerRadius: 9999,
    sheetRadius: 34,
    tileRadius: 22,
    navRadius: 9999,
    pillRadius: 9999,
    sampleRadius: 9999,
  },
  soft: {
    label: 'Soft',
    radius: 14,
    controlRadius: 12,
    innerRadius: 9,
    sheetRadius: 20,
    tileRadius: 12,
    navRadius: 18,
    pillRadius: 12,
    sampleRadius: 7,
  },
  crisp: {
    label: 'Crisp',
    radius: 4,
    controlRadius: 4,
    innerRadius: 3,
    sheetRadius: 6,
    tileRadius: 4,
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
  const wp = WALLPAPERS.find((w) => w.id === settings.wallpaper) || WALLPAPERS[0]; // 'custom' → Aurora base
  return settings.themeMode === 'light' ? wp.lightBase : wp.darkBase;
}

// Home OS app icon = shape × colour (Settings → Appearance → Home OS icon).
export const APP_ICON_SHAPES = ['grid', 'glow', 'server'];
export const APP_ICON_COLORS = [
  { id: 'aurora', name: 'Aurora' },
  { id: 'obsidian', name: 'Obsidian' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'frost', name: 'Frost' },
];
const iconColor = (c) => (APP_ICON_COLORS.some((x) => x.id === c) ? c : 'aurora');
const iconShape = (s) => (APP_ICON_SHAPES.includes(s) ? s : 'grid');
export const appIconUrl = (settings, shape, color) =>
  `/icons/homeos-${iconShape(shape ?? settings.appIconShape)}-${iconColor(color ?? settings.appIcon)}.svg`;
export const touchIconUrl = (settings) =>
  `/icons/apple-touch-icon-${iconShape(settings.appIconShape)}-${iconColor(settings.appIcon)}.png`;


// Background for the photo wallpaper: the photo, dimmed, with its top edge fading
// into the base colour so the opaque iOS status bar still blends in.
export function photoWallpaper(settings, base) {
  const src = `/api/icons/file/${encodeURIComponent(settings.customWallpaper.slice(4))}`;
  const dim = Math.max(0, Math.min(80, settings.wallpaperDim ?? 30)) / 100;
  const veil = settings.themeMode === 'light' ? `rgba(255,255,255,${dim})` : `rgba(0,0,0,${dim})`;
  return [
    `linear-gradient(to bottom, ${base} 0%, transparent 16%)`,
    `linear-gradient(${veil}, ${veil})`,
    `url("${src}") center / cover no-repeat`,
    base,
  ].join(', ');
}

// Home-screen widgets (Settings key `widgets`: ordered [{ id, type, size, ...data }]).
// Sizes: sm = half width on phones / a quarter on wide screens, md = full width on
// phones / half on wide screens, lg = full width everywhere.
export const WIDGET_TYPES = {
  // S = small tile, M = full width (phones), L = full width with more detail.
  // Clock: S = small tile, M = the classic clock with the weather beside it (L from 0.7.0 = M).
  clock: { sizes: ['xs', 'sm', 'md'], size: 'md', single: true, legacy: { lg: 'md' }, variants: ['weather', 'plain'], variantSize: ['xs', 'sm', 'md'] },
  // Apple-style weather card: S = now, M = + next hours, L = + next days.
  weather: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'md', single: false, variants: ['hourly', 'week'], variantSize: 'md' },
  system: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'md', single: true },
  // Search: S = half width, L = full width (M and L looked the same on phones).
  search: { sizes: ['sm', 'lg'], size: 'lg', single: true, legacy: { md: 'lg' } },
  status: { sizes: ['xs', 'sm', 'md'], size: 'sm', single: true },
  // Calendar: S shows the date or the month (variant), M = today + month, L = month + up next.
  calendar: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'sm', single: false, variants: ['date', 'month'], variantSize: 'sm' },
  wol: { sizes: ['sm', 'md', 'lg'], size: 'md', single: true },
  notes: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'sm', single: false, freeHeight: true },
  updates: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'md', single: true, freeHeight: true },
  storage: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'md', single: true },
  timer: { sizes: ['xs', 'sm', 'md'], size: 'sm', single: false, variants: ['timer', 'stopwatch', 'countdown'], variantSize: ['xs', 'sm', 'md'] },
  // 0.11.0: CPU / RAM per container (sorted by CPU or by RAM), network, uptime, bookmarks.
  containers: { sizes: ['xs', 'sm', 'md', 'lg'], size: 'md', single: false, variants: ['cpu', 'mem'], variantSize: ['xs', 'sm', 'md', 'lg'], freeHeight: true },
  network: { sizes: ['xs', 'sm', 'md'], size: 'sm', single: true },
  uptime: { sizes: ['xs', 'sm', 'md'], size: 'sm', single: true },
  bookmarks: { sizes: ['sm', 'md', 'lg'], size: 'md', single: false, freeHeight: true },
  // Server overview: CPU / RAM / disk rings, network, uptime.
  overview: { sizes: ['sm', 'md', 'lg'], size: 'md', single: true },
};

// The widget list, built from the older show-clock / health / search switches
// when it was never edited.
export function widgetsOf(settings) {
  if (Array.isArray(settings.widgets)) {
    return settings.widgets.filter((w) => w && WIDGET_TYPES[w.type]).map((w) => ({
      ...w,
      size: WIDGET_TYPES[w.type].sizes.includes(w.size)
        ? w.size
        : WIDGET_TYPES[w.type].legacy?.[w.size] || WIDGET_TYPES[w.type].size,
    }));
  }
  const list = [];
  if (settings.showClock !== false) list.push({ id: 'clock', type: 'clock', size: 'md' });
  if (settings.showHealth !== false) list.push({ id: 'system', type: 'system', size: 'md' });
  if (settings.showSearch !== false) list.push({ id: 'search', type: 'search', size: 'lg' });
  return list;
}

export const WIDGET_SPAN = {
  xs: 'col-span-1', // half width, compact height
  sm: 'col-span-1',
  md: 'col-span-2',
  lg: 'col-span-2 md:col-span-4',
};

// Spotlight web search (Settings → Home screen → Search engine). `%s` = the words searched.
export const SEARCH_ENGINES = [
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  { id: 'brave', name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  { id: 'ecosia', name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  { id: 'startpage', name: 'Startpage', url: 'https://www.startpage.com/do/search?query=%s' },
];
// A custom engine must be an http(s) address with %s where the words go.
export const validSearchUrl = (u) => /^https?:\/\/[^\s]+$/i.test(u || '') && (u || '').includes('%s');
export function searchEngineOf(settings) {
  if (settings?.searchEngine === 'custom' && validSearchUrl(settings.searchUrl)) {
    let name = 'Web';
    try {
      name = new URL(settings.searchUrl.replace('%s', 'x')).hostname.replace(/^www\./, '');
    } catch {
      // keep "Web"
    }
    return { id: 'custom', name, url: settings.searchUrl };
  }
  return SEARCH_ENGINES.find((e) => e.id === settings?.searchEngine) || SEARCH_ENGINES[0];
}
export const searchUrlFor = (engine, q) => engine.url.split('%s').join(encodeURIComponent(q));
