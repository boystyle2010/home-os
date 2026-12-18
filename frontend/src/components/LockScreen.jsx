import { translations } from '../i18n';
import { UI_STYLES } from '../constants';
import LockScreenClassic from './LockScreenClassic';
import LockScreenHologram from './LockScreenHologram';

export const LOCK_STYLES = ['hologram', 'robot', 'classic'];

// The lock screen follows the system language: the language set in Home OS
// (served by /api/auth/status, so it is right even on a new device) → the cached
// UI settings → the browser / device language.
function systemLang(serverLang, cachedLang) {
  for (const l of [serverLang, cachedLang]) if (l === 'vi' || l === 'en') return l;
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  }
  return 'vi';
}

// Picks the lock screen the owner chose in Settings (Hologram, Robot or Classic).
// status (from /api/auth/status) decides what the card asks for: create the first
// account, sign in with a password, or the PIN of a signed-in but locked browser.
export default function LockScreen({ onUnlock, settings, status = {}, iconSrc }) {
  const look = status.look;
  const mode = status.setup ? 'setup' : !status.signedIn ? 'signin' : 'pin';
  const lang = systemLang(look?.lang, settings.lang);
  const t = translations[lang] || translations.vi;
  const style = LOCK_STYLES.includes(look?.lockStyle) ? look.lockStyle
    : LOCK_STYLES.includes(settings.lockStyle) ? settings.lockStyle : 'hologram';
  const accent = look?.accent || settings.accent;
  // Same corners as the app (Settings → Appearance: Rounded / Soft / Crisp).
  const uiStyle = UI_STYLES[look?.uiStyle] ? look.uiStyle : UI_STYLES[settings.uiStyle] ? settings.uiStyle : 'rounded';
  const r = UI_STYLES[uiStyle];
  const vars = {
    '--radius-control': `${r.controlRadius}px`, '--radius-inner': `${r.innerRadius}px`,
    '--radius-sheet': `${r.sheetRadius}px`, '--radius-tile': `${r.tileRadius}px`, '--radius-card': `${r.radius}px`,
  };
  const Screen = style === 'classic' ? LockScreenClassic : LockScreenHologram;
  return (
    <div className={`lock-ui ui-${uiStyle}`} style={vars}>
      <Screen onUnlock={onUnlock} accent={accent} iconSrc={iconSrc} t={t} lang={lang} mascot={style === 'robot'} mode={mode} status={status} />
    </div>
  );
}
