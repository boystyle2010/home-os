import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Activity, ArchiveRestore, Check, Copy, Download, FileQuestion, History, KeyRound, ListChecks, Loader2, Lock, LogIn, LogOut, MonitorSmartphone, Plus, ShieldAlert,
  ShieldCheck, ShieldOff, Trash2, Unlock, UserCog, UserMinus, UserPlus, Zap,
} from 'lucide-react';
import { authError, takeSsoError } from './AuthForm';
import { Section, SettingsRow, SolidIcon } from './SettingsBits';

async function api(method, url, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { error: 'connection' } };
  }
}

// Shared look of the Settings cards, passed down from SettingsView.
export function useUi({ isLight, accent }) {
  return {
    card: isLight ? 'bg-white/70 border-slate-900/[0.06] text-slate-900' : 'bg-white/[0.035] border-white/[0.07] text-slate-100',
    muted: isLight ? 'text-slate-500' : 'text-slate-400',
    field: isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/15',
    sub: isLight ? 'bg-slate-900/[0.03]' : 'bg-white/[0.04]',
    accent,
  };
}

export function Input({ ui, className = '', ...props }) {
  return <input {...props} className={`w-full px-3.5 py-2.5 r-control border outline-none text-[15px] ${ui.field} ${className}`} />;
}

export function Btn({ ui, kind = 'primary', busy, children, className = '', ...props }) {
  const skin = kind === 'primary' ? 'hos-btn-primary' : kind === 'danger' ? 'hos-btn-danger' : 'hos-btn-ghost';
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`${skin} min-h-11 px-5 py-2.5 r-control text-[14.5px] font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-50 ${className}`}
      style={kind === 'primary' ? { '--btn': ui.accent } : undefined}
    >
      {busy && <Loader2 size={15} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Msg({ msg }) {
  if (!msg) return null;
  return (
    <div className={`text-[13px] font-medium ${msg.ok ? 'text-emerald-500' : 'text-rose-500'}`} role="status">
      {msg.text}
      {msg.reauth && (
        <a href="/api/account/reauth" data-reauth className="hos-btn-primary mt-3 w-full h-12 r-control flex items-center justify-center gap-2 text-[15px] font-semibold text-white bg-indigo-500">
          <LogIn size={16} /> {msg.reauth}
        </a>
      )}
    </div>
  );
}

export function CardTitle({ icon, title, subtitle, ui, right }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center text-white" style={{ backgroundColor: ui.accent }}>{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-[15px]">{title}</div>
        {subtitle && <div className={`text-[13px] ${ui.muted}`}>{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

function useAction(t) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const run = useCallback(async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    const { ok, data } = await fn();
    setBusy(false);
    setMsg(ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: authError(t, data), reauth: data.error === 'reauth_required' && t.reauthBtn });
    return ok ? data : null;
  }, [t]);
  return { busy, msg, setMsg, run };
}

function BackupCodes({ codes, t, ui }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`r-control p-3 space-y-2 ${ui.sub}`}>
      <div className="text-[13px] font-semibold">{t.backupCodesTitle}</div>
      <div className={`text-[12px] ${ui.muted}`}>{t.backupCodesHelp}</div>
      <div className="grid grid-cols-2 gap-1.5 font-mono text-[14px] tracking-wider">
        {codes.map((c) => <span key={c}>{c}</span>)}
      </div>
      <button
        type="button"
        className="text-[13px] font-semibold flex items-center gap-1.5"
        style={{ color: ui.accent }}
        onClick={() => { navigator.clipboard?.writeText(codes.join('\n')); setCopied(true); }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.copied : t.copy}
      </button>
    </div>
  );
}

// ---- Your account: Settings → Account & security ----
// The page is a list (like the rest of Settings); password, PIN, 2-step verification,
// sign-in history and activity each open their own page.

// Kept between pages so going Back draws the Security page at once (and the
// scroll position can be restored) while a fresh copy loads.
let accountCache = null;

function useAccount() {
  const [account, setAccount] = useState(accountCache);
  const [noAccount, setNoAccount] = useState(false);
  const load = useCallback(async () => {
    const { ok, data } = await api('GET', '/api/account');
    if (ok) { accountCache = data; setAccount(data); }
    else if (data.error === 'no_account') setNoAccount(true);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { account, noAccount, load };
}

function Loading({ ui }) {
  return <div className={`liquid-glass border p-6 flex justify-center ${ui.card}`}><Loader2 size={18} className="animate-spin" /></div>;
}

// iOS-style switch on the right of a row.
export function Switch({ ui, checked, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="w-[51px] h-[31px] shrink-0 rounded-full p-[2px] transition-colors disabled:opacity-40"
      style={{ backgroundColor: checked ? ui.accent : 'rgba(148,163,184,.38)' }}
    >
      <span className="block w-[27px] h-[27px] rounded-full bg-white shadow-md transition-transform" style={{ transform: checked ? 'translateX(20px)' : 'none' }} />
    </button>
  );
}

function SwitchRow({ ui, icon, iconColor, title, subtitle, checked, disabled, onChange }) {
  return (
    <div className="w-full px-4 py-3.5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3.5 min-w-0">
        <SolidIcon color={iconColor}>{icon}</SolidIcon>
        <div className="min-w-0">
          <div className="text-[16.5px] font-semibold tracking-[-0.005em] truncate">{title}</div>
          {subtitle && <div className="mt-0.5 text-[13.5px] opacity-60 leading-snug">{subtitle}</div>}
        </div>
      </div>
      <Switch ui={ui} checked={checked} disabled={disabled} onChange={onChange} label={title} />
    </div>
  );
}

// A full-width action row (no chevron): sign out other devices, lock now…
function ActionRow({ icon, iconColor, title, subtitle, danger, busy, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="settings-row w-full px-4 py-3.5 flex items-center gap-3.5 text-left disabled:opacity-60">
      <SolidIcon color={iconColor}>{busy ? <Loader2 size={18} className="animate-spin" /> : icon}</SolidIcon>
      <div className="min-w-0">
        <div className={`text-[16.5px] font-semibold tracking-[-0.005em] ${danger ? 'text-rose-500' : ''}`}>{title}</div>
        {subtitle && <div className="mt-0.5 text-[13.5px] opacity-60 leading-snug">{subtitle}</div>}
      </div>
    </button>
  );
}

const rowsBox = (ui, isLight) => `liquid-glass border divide-y overflow-hidden ${ui.card} ${isLight ? 'divide-slate-900/[0.06]' : 'divide-white/[0.06]'}`;

export function SecurityPage({ t, accent, isLight, authStatus, onOpen, onLock, onSignOut, lockStyles, admin, cfInfo, onRefreshAll }) {
  const ui = useUi({ isLight, accent });
  const { account, noAccount, load } = useAccount();
  const [lastLogin, setLastLogin] = useState(null);
  const [confirmOthers, setConfirmOthers] = useState(false);
  const [ssoMsg, setSsoMsg] = useState(null);
  const { busy, msg, setMsg, run } = useAction(t);

  useEffect(() => {
    const code = takeSsoError(); // back from signing in again at the SSO provider
    if (code) setSsoMsg({ ok: false, text: authError(t, { error: code }), reauth: t.reauthBtn });
    api('GET', '/api/account/activity?type=logins&limit=1').then(({ ok, data }) => ok && setLastLogin(data[0] || null));
  }, []);

  if (noAccount) {
    return (
      <div className="space-y-6">
        <div className={`liquid-glass border p-4 text-[14px] ${ui.card}`}>{t.cfNoAccount}</div>
        {cfInfo}
        {lockStyles}
      </div>
    );
  }
  if (!account) return <Loading ui={ui} />;
  const user = account.user;

  const setAuto = async (on) => {
    if (await run(() => api('PUT', '/api/account/pin-auto', { enabled: on }))) { load(); onRefreshAll?.(); }
  };
  const signOutOthers = async () => {
    if (!confirmOthers) { setConfirmOthers(true); setMsg(null); return; }
    setConfirmOthers(false);
    await run(() => api('POST', '/api/account/signout-others'), t.signedOutOthers);
  };

  return (
    <div className="space-y-6">
      <Msg msg={ssoMsg} />
      {/* who you are */}
      <div className={`liquid-glass border p-4 flex items-center gap-4 ${ui.card}`}>
        <span
          className="w-14 h-14 shrink-0 rounded-full grid place-items-center text-[22px] font-bold text-white shadow-lg"
          style={{ background: `linear-gradient(135deg, ${accent}, #a855f7)` }}
        >
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[19px] font-bold truncate">{user.username}</div>
          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
            <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full" style={{ color: accent, backgroundColor: `${accent}1f` }}>
              {user.role === 'admin' ? t.roleAdmin : t.roleUser}
            </span>
            {user.sso && <span className={`text-[11.5px] font-semibold px-2 py-0.5 rounded-full ${ui.sub}`}>SSO</span>}
            {user.email && <span className={`text-[13px] truncate ${ui.muted}`}>{user.email}</span>}
          </div>
        </div>
      </div>

      <Section title={t.secSignIn}>
        <div className={rowsBox(ui, isLight)}>
          <SettingsRow icon={<KeyRound size={18} />} iconColor="#6366f1" title={t.secPassword}
            subtitle={user.hasPassword ? t.secPasswordSub : t.secPasswordNone} onClick={() => onOpen('sec-password')} />
          <SettingsRow icon={<Lock size={18} />} iconColor="#f59e0b" title={t.secPin}
            subtitle={t.secPinSub} value={user.pinEnabled ? t.on : t.off} onClick={() => onOpen('sec-pin')} />
          <SettingsRow icon={<ShieldCheck size={18} />} iconColor="#10b981" title={t.twoStepTitle}
            subtitle={user.totpEnabled ? t.secTotpCodes.replace('{n}', account.backupCodesLeft) : t.secTotpSub}
            value={user.totpEnabled ? t.on : t.off} onClick={() => onOpen('sec-2fa')} />
        </div>
      </Section>

      <Section title={t.secLockScreen}>
        <div className={rowsBox(ui, isLight)}>
          <SwitchRow ui={ui} icon={<Zap size={18} />} iconColor="#ec4899" title={t.pinAutoTitle}
            subtitle={user.pinEnabled ? t.pinAutoHelp : t.pinAutoNeedsPin}
            checked={!!user.pinAuto} disabled={!user.pinEnabled || busy} onChange={setAuto} />
          {user.pinEnabled && (
            <ActionRow icon={<Lock size={18} />} iconColor="#64748b" title={t.lockNow} subtitle={t.lockNowSub} onClick={onLock} />
          )}
        </div>
        {lockStyles && <div className="pt-3">{lockStyles}</div>}
      </Section>

      <Section title={t.secDevices}>
        <div className={rowsBox(ui, isLight)}>
          <SettingsRow icon={<History size={18} />} iconColor="#0ea5e9" title={t.loginHistory}
            subtitle={lastLogin ? `${eventTitle(t, lastLogin)} · ${fmtWhen(lastLogin.at, t)}` : t.loginHistorySub}
            onClick={() => onOpen('sec-logins')} />
          <SettingsRow icon={<Activity size={18} />} iconColor="#8b5cf6" title={t.activityLog} subtitle={t.activityLogSub} onClick={() => onOpen('sec-activity')} />
          <ActionRow icon={<MonitorSmartphone size={18} />} iconColor="#f43f5e" busy={busy && !confirmOthers}
            title={confirmOthers ? t.signOutOthersConfirm : t.signOutOthers} subtitle={t.devicesHelp} danger={confirmOthers} onClick={signOutOthers} />
        </div>
        <Msg msg={msg} />
      </Section>

      {cfInfo}
      {admin}

      <div className={rowsBox(ui, isLight)}>
        <button type="button" onClick={onSignOut} className="settings-row w-full py-3.5 flex items-center justify-center gap-2 text-[16.5px] font-semibold text-rose-500">
          <LogOut size={18} /> {t.signOut}
        </button>
      </div>
    </div>
  );
}

// Kept for older callers: the account page body without the extra sections.
export function AccountPanel(props) {
  return <SecurityPage {...props} onOpen={props.onOpen || (() => {})} />;
}

// Sub-pages: sec-password | sec-pin | sec-2fa | sec-logins | sec-activity
export function SecuritySubPage({ id, t, accent, isLight, authStatus, onRefreshAll }) {
  const ui = useUi({ isLight, accent });
  const { account, load } = useAccount();
  if (id === 'sec-logins' || id === 'sec-activity') {
    return <EventsPage t={t} ui={ui} isLight={isLight} logins={id === 'sec-logins'} isAdmin={authStatus?.user?.role === 'admin'} />;
  }
  if (!account) return <Loading ui={ui} />;
  const user = account.user;
  const refresh = () => { load(); onRefreshAll?.(); };
  if (id === 'sec-password') return <PasswordCard t={t} ui={ui} user={user} />;
  if (id === 'sec-pin') return <PinCard t={t} ui={ui} user={user} isLight={isLight} onChanged={refresh} />;
  if (id === 'sec-2fa') return <TotpCard t={t} ui={ui} user={user} backupLeft={account.backupCodesLeft} onChanged={refresh} />;
  return null;
}

function Field({ ui, label, ...props }) {
  return (
    <label className="block space-y-1.5">
      <span className={`block text-[13px] font-medium px-1 ${ui.muted}`}>{label}</span>
      <Input ui={ui} {...props} />
    </label>
  );
}

function PageIntro({ ui, icon, color, title, text }) {
  return (
    <div className="flex flex-col items-center text-center px-6 pt-2 pb-1">
      <span className="w-14 h-14 rounded-2xl grid place-items-center text-white shadow-lg" style={{ backgroundColor: color }}>{icon}</span>
      <div className="mt-3 text-[19px] font-bold">{title}</div>
      {text && <p className={`mt-1 text-[13.5px] leading-relaxed ${ui.muted}`}>{text}</p>}
    </div>
  );
}

function PasswordCard({ t, ui, user }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const { busy, msg, setMsg, run } = useAction(t);
  const save = async () => {
    if (next !== confirm) { setMsg({ ok: false, text: t.authErr_password_mismatch }); return; }
    if (await run(() => api('PUT', '/api/account/password', { current, new: next, confirm }), t.passwordChanged)) {
      setCurrent(''); setNext(''); setConfirm('');
    }
  };
  return (
    <div className="space-y-4">
      <PageIntro ui={ui} icon={<KeyRound size={26} />} color="#6366f1" title={user.hasPassword ? t.changePassword : t.setPassword} text={t.changePasswordHelp} />
      <div className={`liquid-glass border p-4 space-y-3.5 ${ui.card}`}>
        {user.hasPassword && <Field ui={ui} label={t.currentPassword} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        <Field ui={ui} label={t.newPassword} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <Field ui={ui} label={t.confirmPassword} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <Msg msg={msg} />
      <Btn ui={ui} busy={busy} disabled={next.length < 8} onClick={save} className="w-full h-12">{t.save}</Btn>
    </div>
  );
}

function PinCard({ t, ui, user, isLight, onChanged }) {
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmOff, setConfirmOff] = useState(false);
  const { busy, msg, run } = useAction(t);
  const submit = async (value) => {
    const ok = await run(() => api('PUT', '/api/account/pin', { password, pin: value }), value ? t.pinUpdated : t.pinRemoved);
    if (ok) { setPassword(''); setPin(''); setConfirmOff(false); onChanged(); }
  };
  const setAuto = async (on) => {
    if (await run(() => api('PUT', '/api/account/pin-auto', { enabled: on }))) onChanged();
  };
  return (
    <div className="space-y-4">
      <PageIntro ui={ui} icon={<Lock size={26} />} color="#f59e0b" title={t.pinTitle} text={t.pinHelp} />
      {user.pinEnabled && (
        <div className={rowsBox(ui, isLight)}>
          <SwitchRow ui={ui} icon={<Zap size={18} />} iconColor="#ec4899" title={t.pinAutoTitle} subtitle={t.pinAutoHelp}
            checked={!!user.pinAuto} disabled={busy} onChange={setAuto} />
        </div>
      )}
      <Section title={user.pinEnabled ? t.pinChange : t.pinCreate}>
        <div className={`liquid-glass border p-4 space-y-3.5 ${ui.card}`}>
          {user.hasPassword && <Field ui={ui} label={t.currentPassword} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          <Field ui={ui} label={t.newPinDigits} type="password" inputMode="numeric" autoComplete="off" maxLength={6}
            value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="tracking-[.4em]" />
        </div>
      </Section>
      <Msg msg={msg} />
      <Btn ui={ui} busy={busy} disabled={pin.length < 4} onClick={() => submit(pin)} className="w-full h-12">{user.pinEnabled ? t.pinChange : t.turnOn}</Btn>
      {user.pinEnabled && (
        <Btn ui={ui} kind="danger" busy={busy} onClick={() => (confirmOff ? submit('') : setConfirmOff(true))} className="w-full h-12">
          {confirmOff ? t.pinOffConfirm : t.pinTurnOff}
        </Btn>
      )}
    </div>
  );
}

function TotpCard({ t, ui, user, backupLeft, onChanged }) {
  const [mode, setMode] = useState(null); // setup | verify | disable | regen | codes
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState([]);
  const { busy, msg, setMsg, run } = useAction(t);
  const reset = () => { setMode(null); setPassword(''); setCode(''); setSetup(null); setMsg(null); };

  const start = async () => {
    const data = await run(() => api('POST', '/api/account/totp/setup', { password }));
    if (data) { setSetup(data); setMode('verify'); setPassword(''); }
  };
  const enable = async () => {
    const data = await run(() => api('POST', '/api/account/totp/enable', { code }), t.totpOn);
    if (data) { setCodes(data.backupCodes); setMode('codes'); setCode(''); onChanged(); }
  };
  const disable = async () => {
    if (await run(() => api('POST', '/api/account/totp/disable', { password, code }), t.totpOffDone)) { reset(); onChanged(); }
  };
  const regen = async () => {
    const data = await run(() => api('POST', '/api/account/totp/backup-codes', { password }));
    if (data) { setCodes(data.backupCodes); setMode('codes'); setPassword(''); onChanged(); }
  };
  const pwField = user.hasPassword && (
    <Field ui={ui} label={t.currentPassword} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
  );

  return (
    <div className="space-y-4">
      <PageIntro ui={ui} icon={<ShieldCheck size={26} />} color="#10b981" title={t.twoStepTitle}
        text={user.totpEnabled ? t.totpStatusOn.replace('{n}', backupLeft) : t.totpHelp} />

      {!mode && !user.totpEnabled && <Btn ui={ui} onClick={() => setMode('setup')} className="w-full h-12">{t.turnOn}</Btn>}
      {!mode && user.totpEnabled && (
        <>
          <Btn ui={ui} kind="ghost" onClick={() => setMode('regen')} className="w-full h-12">{t.newBackupCodes}</Btn>
          <Btn ui={ui} kind="danger" onClick={() => setMode('disable')} className="w-full h-12"><ShieldOff size={16} /> {t.totpTurnOff}</Btn>
        </>
      )}

      {(mode === 'setup' || mode === 'regen') && (
        <>
          {pwField && <div className={`liquid-glass border p-4 ${ui.card}`}>{pwField}</div>}
          <Btn ui={ui} busy={busy} onClick={mode === 'setup' ? start : regen} className="w-full h-12">{t.continue}</Btn>
          <Btn ui={ui} kind="ghost" onClick={reset} className="w-full h-12">{t.cancel}</Btn>
        </>
      )}

      {mode === 'verify' && setup && (
        <>
          <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
            <p className={`text-[13.5px] leading-relaxed ${ui.muted}`}>{t.totpScan}</p>
            <div className="flex justify-center">
              <div className="p-3 bg-white rounded-2xl"><QRCodeSVG value={setup.uri} size={176} level="M" title={t.twoStepTitle} /></div>
            </div>
            <div className={`text-center font-mono text-[13px] break-all select-all ${ui.muted}`}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</div>
            <Input ui={ui} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder={t.totpCode} value={code} onChange={(e) => setCode(e.target.value)} className="text-center tracking-[.3em]" />
          </div>
          <Btn ui={ui} busy={busy} disabled={code.replace(/\D/g, '').length < 6} onClick={enable} className="w-full h-12">{t.verify}</Btn>
          <Btn ui={ui} kind="ghost" onClick={reset} className="w-full h-12">{t.cancel}</Btn>
        </>
      )}

      {mode === 'disable' && (
        <>
          <div className={`liquid-glass border p-4 space-y-3.5 ${ui.card}`}>
            {pwField}
            <Field ui={ui} label={t.totpOrBackup} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <Btn ui={ui} kind="danger" busy={busy} onClick={disable} className="w-full h-12">{t.totpTurnOff}</Btn>
          <Btn ui={ui} kind="ghost" onClick={reset} className="w-full h-12">{t.cancel}</Btn>
        </>
      )}

      {mode === 'codes' && (
        <>
          <BackupCodes codes={codes} t={t} ui={ui} />
          <Btn ui={ui} onClick={reset} className="w-full h-12">{t.done}</Btn>
        </>
      )}
      <Msg msg={msg} />
    </div>
  );
}

// ---- Sign-in history and activity ----

const EVENT_ICON = {
  login: LogIn, login_fail: ShieldAlert, pin_unlock: Unlock, pin_lockout: ShieldAlert, logout: LogOut,
  password_change: KeyRound, pin_set: Lock, pin_off: Lock, pin_auto: Zap, totp_on: ShieldCheck, totp_off: ShieldOff,
  backup_codes: ListChecks, signout_others: MonitorSmartphone, user_create: UserPlus, user_update: UserCog, user_delete: UserMinus,
  orphan_delete: Trash2, backup_export: Download, backup_restore: ArchiveRestore,
};

export function eventTitle(t, e) {
  let key = `evt_${e.kind}`;
  if (e.kind === 'login' || e.kind === 'login_fail') key += `_${e.detail || 'password'}`;
  else if (e.kind === 'pin_unlock') key += e.ok ? '' : '_fail';
  else if (e.kind === 'backup_export' && e.detail === 'plain') key += '_plain';
  else if (e.kind === 'pin_auto') key += `_${e.detail}`;
  return t[key] || e.kind;
}

// "iPhone · Safari" from a user agent.
export function deviceName(ua = '') {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /AppleWebKit/.test(ua) ? 'Home Screen app' : '';
  return [os, br].filter(Boolean).join(' · ') || ua.slice(0, 40) || '—';
}

function dayLabel(sec, t) {
  const d = new Date(sec * 1000);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  if (diff === 0) return t.today;
  if (diff === 1) return t.yesterday;
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function fmtWhen(sec, t) {
  return `${dayLabel(sec, t)} ${new Date(sec * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function EventsPage({ t, ui, isLight, logins, isAdmin }) {
  const [scope, setScope] = useState('me');
  const [events, setEvents] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    setEvents(null);
    api('GET', `/api/account/activity?type=${logins ? 'logins' : 'all'}&scope=${scope}`).then(({ ok, data }) => {
      if (ok) setEvents(data);
      else setErr(authError(t, data));
    });
  }, [logins, scope, t]);

  const groups = [];
  for (const e of events || []) {
    const label = dayLabel(e.at, t);
    if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(e);
  }
  const fails = (events || []).filter((e) => !e.ok).length;

  return (
    <div className="space-y-5">
      <p className={`text-[13.5px] leading-relaxed px-5 ${ui.muted}`}>{logins ? t.loginHistoryHelp : t.activityLogHelp}</p>
      {isAdmin && (
        <div className={`grid grid-cols-2 gap-1 p-1 r-control ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'}`} role="radiogroup">
          {[['me', t.evtMine], ['all', t.evtAllUsers]].map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={scope === id} onClick={() => setScope(id)}
              className={`h-10 r-inner text-[14px] transition ${scope === id ? `font-semibold ${isLight ? 'glass-pill-light' : 'glass-pill'}` : 'font-medium opacity-70'}`}
              style={scope === id ? { color: ui.accent } : undefined}>
              {label}
            </button>
          ))}
        </div>
      )}
      {logins && events && fails > 0 && (
        <div className="liquid-glass border border-rose-500/30 p-3.5 flex items-center gap-3 text-[13.5px]" style={{ backgroundColor: 'rgba(244,63,94,.08)' }}>
          <ShieldAlert size={18} className="text-rose-500 shrink-0" />
          <span>{t.evtFailedCount.replace('{n}', fails)}</span>
        </div>
      )}
      {err && <Msg msg={{ ok: false, text: err }} />}
      {!events && !err && <Loading ui={ui} />}
      {events && !events.length && <div className={`liquid-glass border p-6 text-center text-[14px] ${ui.card} ${ui.muted}`}>{t.evtEmpty}</div>}
      {groups.map((g) => (
        <Section key={g.label} title={g.label}>
          <div className={rowsBox(ui, isLight)}>
            {g.items.map((e) => {
              const Icon = EVENT_ICON[e.kind] || Activity;
              const color = !e.ok ? '#f43f5e' : e.kind === 'login' || e.kind === 'pin_unlock' ? '#10b981' : e.kind.startsWith('user_') ? '#6366f1' : '#64748b';
              return (
                <div key={e.id} className="px-4 py-3 flex items-start gap-3.5">
                  <SolidIcon color={color}><Icon size={17} /></SolidIcon>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[15.5px] font-semibold leading-snug">{eventTitle(t, e)}</span>
                      <span className={`text-[13px] tabular-nums shrink-0 ${ui.muted}`}>
                        {new Date(e.at * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className={`mt-0.5 text-[13px] leading-snug ${ui.muted}`}>
                      {(scope === 'all' || !e.userId) && <span className="font-medium">{e.username || '?'} · </span>}
                      {deviceName(e.device)}{e.ip ? ` · ${e.ip}` : ''}
                    </div>
                    {e.detail && e.kind.startsWith('user_') && <div className={`mt-0.5 text-[13px] ${ui.muted}`}>{e.detail}</div>}
                    {e.detail && e.kind === 'orphan_delete' && <div className={`mt-0.5 text-[13px] ${ui.muted}`}>{t.orphanCount.replace('{n}', e.detail)}</div>}
                    {e.current && (
                      <span className="inline-block mt-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ color: ui.accent, backgroundColor: `${ui.accent}1f` }}>
                        {t.evtThisDevice}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}

// ---- Administrators: accounts ----

export function UsersPage({ t, accent, isLight, authStatus }) {
  const ui = useUi({ isLight, accent });
  const [users, setUsers] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ username: '', password: '', role: 'user' });
  const [open, setOpen] = useState(null);
  const [pushDevices, setPushDevices] = useState({}); // account id → devices with Web Push on
  const { busy, msg, setMsg, run } = useAction(t);

  const load = useCallback(async () => {
    api('GET', '/api/webpush/counts').then((r) => r.ok && setPushDevices(r.data));
    const { ok, data } = await api('GET', '/api/users');
    if (ok) setUsers(data);
    else setMsg({ ok: false, text: authError(t, data) });
  }, [t, setMsg]);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (await run(() => api('POST', '/api/users', form), t.userCreated)) {
      setForm({ username: '', password: '', role: 'user' });
      setAdding(false);
      load();
    }
  };

  return (
    <div className="space-y-3">
      {!adding ? (
        <Btn ui={ui} onClick={() => { setAdding(true); setMsg(null); }} className="w-full h-12 text-[15.5px]"><Plus size={16} /> {t.addUser}</Btn>
      ) : (
        <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
          <CardTitle ui={ui} icon={<Plus size={18} />} title={t.addUser} />
          <Input ui={ui} autoComplete="off" autoCapitalize="none" placeholder={t.username} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <Input ui={ui} type="password" autoComplete="new-password" placeholder={t.passwordRule} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <RolePicker t={t} ui={ui} value={form.role} onChange={(role) => setForm({ ...form, role })} />
          <div className="flex gap-2">
            <Btn ui={ui} busy={busy} disabled={form.username.length < 3 || form.password.length < 8} onClick={add} className="flex-1">{t.create}</Btn>
            <Btn ui={ui} kind="ghost" onClick={() => setAdding(false)}>{t.cancel}</Btn>
          </div>
        </div>
      )}
      <Msg msg={msg} />
      {!users && !msg && <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin" /></div>}
      {users?.map((u) => (
        <UserRow
          key={u.id}
          u={u}
          t={t}
          ui={ui}
          isLight={isLight}
          pushDevices={pushDevices[u.id] || 0}
          self={authStatus?.user?.id === u.id}
          open={open === u.id}
          onToggle={() => setOpen(open === u.id ? null : u.id)}
          onChanged={load}
        />
      ))}
      <p className={`text-[13px] leading-relaxed px-5 ${ui.muted}`}>{t.usersHelp}</p>
      <OrphanData t={t} ui={ui} isLight={isLight} />
    </div>
  );
}

const orphanKey = (o) => `${o.userId}|${o.kind}|${o.id}`;

function OrphanText({ o, t, ui }) {
  const day = o.date || (o.saved ? new Date(o.saved * 1000).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-medium leading-snug break-words">{o.title || t[`orphan_${o.kind}`]}</span>
      <span className={`block text-[12.5px] ${ui.muted}`}>{[o.title && t[`orphan_${o.kind}`], day].filter(Boolean).join(' · ')}</span>
    </span>
  );
}

// What deleted accounts left behind (older versions kept it). Nothing is deleted on its
// own and nothing is ticked in advance: look, pick, read the list once more, delete.
function OrphanData({ t, ui, isLight }) {
  const [groups, setGroups] = useState(null); // null: not opened yet
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const { busy, msg, setMsg, run } = useAction(t);
  const line = isLight ? 'divide-slate-900/[0.06]' : 'divide-white/[0.06]';
  const all = groups ? groups.flatMap((g) => g.items) : [];
  const chosen = all.filter((o) => picked.has(orphanKey(o)));
  const count = (n) => t.orphanCount.replace('{n}', n);

  const view = async () => {
    const data = await run(() => api('GET', '/api/orphans'));
    if (data) { setGroups(data.groups); setPicked(new Set()); }
  };
  const toggle = (items, on) => setPicked((old) => {
    const next = new Set(old);
    items.forEach((o) => (on ? next.add(orphanKey(o)) : next.delete(orphanKey(o))));
    return next;
  });
  const remove = async () => {
    const data = await run(() => api('POST', '/api/orphans/delete', { items: chosen.map(({ userId, kind, id }) => ({ userId, kind, id })) }));
    setConfirming(false);
    if (!data) return;
    setGroups(data.groups);
    setPicked(new Set());
    setMsg({ ok: true, text: t.orphanDeleted.replace('{n}', data.deleted) });
  };

  return (
    <div data-orphans className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
      <CardTitle ui={ui} icon={<FileQuestion size={18} />} title={t.orphanTitle} subtitle={t.orphanHelp} />
      {!groups && <Btn ui={ui} kind="ghost" busy={busy} onClick={view} className="w-full">{t.orphanView}</Btn>}
      {groups && !all.length && <p className={`text-[14px] ${ui.muted}`}>{t.orphanNone}</p>}
      {!confirming && groups?.map((g) => {
        const every = g.items.every((o) => picked.has(orphanKey(o)));
        return (
          <div key={g.userId} className={`r-tile overflow-hidden ${ui.sub}`}>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="min-w-0 text-[13.5px] font-semibold truncate">{g.username || t.orphanUnknown} <span className={`font-normal ${ui.muted}`}>#{g.userId} · {count(g.items.length)}</span></span>
              <button type="button" onClick={() => toggle(g.items, !every)} className="shrink-0 min-h-9 text-[13.5px] font-semibold" style={{ color: ui.accent }}>
                {every ? t.orphanNoneSel : t.orphanAllSel}
              </button>
            </div>
            <div className={`max-h-80 overflow-y-auto divide-y ${line}`}>
              {g.items.map((o) => (
                <label key={orphanKey(o)} className="px-3.5 py-2.5 flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 shrink-0" style={{ accentColor: ui.accent }}
                    checked={picked.has(orphanKey(o))} onChange={(e) => toggle([o], e.target.checked)} />
                  <OrphanText o={o} t={t} ui={ui} />
                </label>
              ))}
            </div>
          </div>
        );
      })}
      {!confirming && all.length > 0 && (
        <Btn ui={ui} kind="danger" disabled={!chosen.length} onClick={() => { setMsg(null); setConfirming(true); }} className="w-full">
          <Trash2 size={16} /> {t.orphanDelete.replace('{n}', chosen.length)}
        </Btn>
      )}
      {confirming && (
        <div data-orphan-confirm className="space-y-3">
          <p className="text-[14px] font-semibold text-rose-500">{t.orphanConfirm.replace('{n}', chosen.length)}</p>
          <div className={`max-h-80 overflow-y-auto r-tile divide-y ${line} ${ui.sub}`}>
            {chosen.map((o) => (
              <div key={orphanKey(o)} className="px-3.5 py-2.5 flex items-center gap-3">
                <Trash2 size={16} className="shrink-0 text-rose-500" />
                <OrphanText o={o} t={t} ui={ui} />
                <span className={`shrink-0 text-[12.5px] ${ui.muted}`}>#{o.userId}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Btn ui={ui} kind="ghost" disabled={busy} onClick={() => setConfirming(false)} className="flex-1">{t.cancel}</Btn>
            <Btn ui={ui} kind="danger" busy={busy} onClick={remove} className="flex-1">{t.orphanForever}</Btn>
          </div>
        </div>
      )}
      <Msg msg={msg} />
    </div>
  );
}

function RolePicker({ t, ui, value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {['user', 'admin'].map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          className={`py-2 r-control border text-[14px] font-medium ${ui.field}`}
          style={value === r ? { borderColor: ui.accent, boxShadow: `0 0 0 1px ${ui.accent}` } : undefined}
        >
          {r === 'admin' ? t.roleAdmin : t.roleUser}
        </button>
      ))}
    </div>
  );
}

function fmtDate(sec, t) {
  if (!sec) return t.never;
  return new Date(sec * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// A row with a status on the right and, when it can be undone by an admin, a small
// action pill that needs a second tap (turn off 2-step, remove PIN).
function StatusRow({ ui, icon, iconColor, title, subtitle, value, action, danger = true, busy, onAction }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <div className="w-full px-4 py-3.5 flex items-center gap-3.5">
      <SolidIcon color={iconColor}>{icon}</SolidIcon>
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-semibold tracking-[-0.005em] truncate">{title}</div>
        {subtitle && <div className="mt-0.5 text-[13px] opacity-60 leading-snug">{subtitle}</div>}
      </div>
      {action ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => (armed ? (setArmed(false), onAction()) : setArmed(true))}
          className={`shrink-0 h-9 px-3.5 r-control text-[13.5px] font-semibold whitespace-nowrap transition disabled:opacity-50 ${
            armed ? 'bg-rose-500 text-white' : danger ? 'text-rose-500 bg-rose-500/10' : ui.sub}`}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : armed ? action.confirm : action.label}
        </button>
      ) : (
        value && <span className={`shrink-0 text-[14.5px] ${ui.muted}`}>{value}</span>
      )}
    </div>
  );
}

function UserRow({ u, t, ui, isLight, pushDevices, self, open, onToggle, onChanged }) {
  const [pw, setPw] = useState('');
  const [pwOpen, setPwOpen] = useState(false);
  const { busy, msg, run } = useAction(t);
  const change = async (body, okText) => {
    if (await run(() => api('PUT', `/api/users/${u.id}`, body), okText)) onChanged();
    return true;
  };
  const badges = [
    u.role === 'admin' ? t.roleAdmin : t.roleUser,
    u.disabled && t.disabled,
    u.totpEnabled && '2FA',
    u.pinEnabled && 'PIN',
    u.sso && 'SSO',
    pushDevices > 0 && t.webPushDevices.replace('{n}', pushDevices),
  ].filter(Boolean);
  const segBg = isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]';
  // Plain inset group inside the card (a second glass layer looked heavy).
  const inset = `r-tile overflow-hidden divide-y ${isLight ? 'bg-slate-900/[0.035] divide-slate-900/[0.06]' : 'bg-white/[0.045] divide-white/[0.06]'}`;

  return (
    <div className={`liquid-glass border overflow-hidden ${ui.card}`}>
      <button type="button" onClick={onToggle} className="w-full p-4 flex items-center gap-3 text-left">
        <span className="w-10 h-10 shrink-0 rounded-full grid place-items-center font-bold text-white" style={{ backgroundColor: u.disabled ? '#64748b' : ui.accent }}>
          {u.username.slice(0, 1).toUpperCase()}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-[16px] truncate">{u.username}{self && <span className={`font-normal ${ui.muted}`}> · {t.you}</span>}</span>
          <span className={`block text-[12.5px] truncate ${ui.muted}`}>{badges.join(' · ')}</span>
          <span className={`block text-[12.5px] truncate ${ui.muted}`}>{t.lastLogin}: {fmtDate(u.lastLogin, t)}</span>
        </span>
        <UserCog size={18} className={`shrink-0 transition ${open ? '' : ui.muted}`} style={open ? { color: ui.accent } : undefined} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <div>
            <div className={`text-[12px] font-semibold uppercase tracking-[0.12em] px-1 pb-1.5 ${ui.muted}`}>{t.userRole}</div>
            <div className={`grid grid-cols-2 gap-1 p-1 r-control ${segBg}`} role="radiogroup">
              {[['user', t.roleUser], ['admin', t.roleAdmin]].map(([r, label]) => (
                <button key={r} type="button" role="radio" aria-checked={u.role === r} disabled={busy}
                  onClick={() => r !== u.role && change({ role: r }, t.saved)}
                  className={`h-10 r-inner text-[14px] transition ${u.role === r ? `font-semibold ${isLight ? 'glass-pill-light' : 'glass-pill'}` : 'font-medium opacity-70'}`}
                  style={u.role === r ? { color: ui.accent } : undefined}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={inset}>
            {self ? (
              <>
                <StatusRow ui={ui} icon={<ShieldCheck size={17} />} iconColor="#10b981" title={t.twoStepTitle} value={u.totpEnabled ? t.on : t.off} />
                <StatusRow ui={ui} icon={<Lock size={17} />} iconColor="#f59e0b" title={t.secPin} value={u.pinEnabled ? t.on : t.off} />
              </>
            ) : (
              <>
                <div>
                  <button type="button" onClick={() => setPwOpen(!pwOpen)} className="settings-row w-full px-4 py-3.5 flex items-center gap-3.5 text-left">
                    <SolidIcon color="#6366f1"><KeyRound size={17} /></SolidIcon>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold tracking-[-0.005em] truncate">{t.userNewPw}</span>
                      <span className="block mt-0.5 text-[13px] opacity-60 leading-snug">{t.userNewPwSub}</span>
                    </span>
                  </button>
                  {pwOpen && (
                    <div className="px-4 pb-4 space-y-2.5">
                      <Input ui={ui} type="password" autoComplete="new-password" placeholder={t.resetPasswordPh} value={pw} onChange={(e) => setPw(e.target.value)} />
                      <Btn ui={ui} busy={busy} disabled={pw.length < 8} className="w-full"
                        onClick={() => change({ password: pw }, t.passwordReset).then(() => { setPw(''); setPwOpen(false); })}>
                        {t.userNewPwSave}
                      </Btn>
                    </div>
                  )}
                </div>
                <StatusRow ui={ui} icon={<ShieldCheck size={17} />} iconColor="#10b981" title={t.twoStepTitle} busy={busy}
                  subtitle={u.totpEnabled ? t.userTotpOnSub : t.userTotpOffSub} value={t.off}
                  action={u.totpEnabled && { label: t.pillOff, confirm: t.tapAgain }}
                  onAction={() => change({ resetTotp: true }, t.totpOffDone)} />
                <StatusRow ui={ui} icon={<Lock size={17} />} iconColor="#f59e0b" title={t.secPin} busy={busy}
                  subtitle={u.pinEnabled ? t.userPinOnSub : t.userPinOffSub} value={t.off}
                  action={u.pinEnabled && { label: t.pillRemove, confirm: t.tapAgain }}
                  onAction={() => change({ resetPin: true }, t.pinRemoved)} />
              </>
            )}
          </div>

          {self ? (
            <p className={`text-[12.5px] leading-relaxed px-1 ${ui.muted}`}>{t.userSelfSub}</p>
          ) : (
            <div className={inset}>
              <SwitchRow ui={ui} icon={<UserMinus size={17} />} iconColor="#64748b" title={t.userActive} subtitle={t.userActiveSub}
                checked={!u.disabled} disabled={busy}
                onChange={(on) => change({ disabled: !on }, on ? t.enabledDone : t.disabledDone)} />
              <StatusRow ui={ui} icon={<Trash2 size={17} />} iconColor="#f43f5e" title={t.userDelete} subtitle={t.userDeleteSub} busy={busy}
                action={{ label: t.delete, confirm: t.tapAgain }}
                onAction={async () => { if (await run(() => api('DELETE', `/api/users/${u.id}`))) onChanged(); }} />
            </div>
          )}
          <Msg msg={msg} />
        </div>
      )}
    </div>
  );
}

// ---- Administrators: single sign-on (OpenID Connect) ----

const PROVIDERS = [
  { id: 'authentik', label: 'Authentik', issuer: 'https://auth.example.com/application/o/home-os/' },
  { id: 'keycloak', label: 'Keycloak', issuer: 'https://sso.example.com/realms/home' },
  { id: 'authelia', label: 'Authelia', issuer: 'https://auth.example.com' },
  { id: 'google', label: 'Google', issuer: 'https://accounts.google.com' },
  { id: 'microsoft', label: 'Microsoft', issuer: 'https://login.microsoftonline.com/<tenant>/v2.0' },
  { id: 'generic', label: 'SSO', issuer: 'https://…' },
];

function Toggle({ ui, checked, onChange, label, help }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="mt-0.5 w-10 h-6 shrink-0 rounded-full p-0.5 transition" style={{ backgroundColor: checked ? ui.accent : 'rgba(148,163,184,.35)' }}>
        <span className="block w-5 h-5 rounded-full bg-white shadow transition-transform" style={{ transform: checked ? 'translateX(16px)' : 'none' }} />
      </span>
      <span>
        <span className="block text-[14px] font-medium">{label}</span>
        {help && <span className={`block text-[12px] ${ui.muted}`}>{help}</span>}
      </span>
    </label>
  );
}

export function SSOPage({ t, accent, isLight }) {
  const ui = useUi({ isLight, accent });
  const [cfg, setCfg] = useState(null);
  const [meta, setMeta] = useState({ hasSecret: false, defaultRedirect: '' });
  const [secret, setSecret] = useState('');
  const [groups, setGroups] = useState('');
  const { busy, msg, run } = useAction(t);

  const apply = (data) => {
    setCfg(data.config);
    setGroups((data.config.allowedGroups || []).join(', '));
    setMeta({ hasSecret: data.hasSecret, defaultRedirect: data.defaultRedirect });
    setSecret('');
  };
  useEffect(() => { api('GET', '/api/auth/oidc/config').then(({ ok, data }) => ok && apply(data)); }, []);

  if (!cfg) return <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin" /></div>;
  const set = (patch) => setCfg({ ...cfg, ...patch });
  const preset = PROVIDERS.find((p) => p.id === cfg.provider) || PROVIDERS[PROVIDERS.length - 1];

  const save = async () => {
    const body = {
      ...cfg,
      clientSecret: secret,
      allowedGroups: groups.split(',').map((g) => g.trim()).filter(Boolean),
    };
    const data = await run(() => api('PUT', '/api/auth/oidc/config', body), t.saved);
    if (data) apply(data);
  };

  return (
    <div className="space-y-3">
      <p className={`text-[13px] px-1 ${ui.muted}`}>{t.ssoHelp}</p>
      <div className={`liquid-glass border p-4 space-y-4 ${ui.card}`}>
        <Toggle ui={ui} checked={cfg.enabled} onChange={(v) => set({ enabled: v })} label={t.ssoEnable} help={t.ssoEnableHelp} />
        <div className="grid grid-cols-3 gap-2">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => set({ provider: p.id, label: cfg.label && cfg.label !== preset.label ? cfg.label : p.label })}
              className={`py-2 r-control border text-[13px] font-medium ${ui.field}`}
              style={cfg.provider === p.id ? { borderColor: ui.accent, boxShadow: `0 0 0 1px ${ui.accent}` } : undefined}
            >
              {p.id === 'generic' ? t.ssoOther : p.label}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>{t.ssoButtonLabel}</span>
          <Input ui={ui} value={cfg.label} placeholder={preset.label} onChange={(e) => set({ label: e.target.value })} />
        </label>
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>Issuer URL</span>
          <Input ui={ui} value={cfg.issuer} placeholder={preset.issuer} autoCapitalize="none" spellCheck={false} onChange={(e) => set({ issuer: e.target.value })} />
        </label>
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>Client ID</span>
          <Input ui={ui} value={cfg.clientId} autoCapitalize="none" spellCheck={false} onChange={(e) => set({ clientId: e.target.value })} />
        </label>
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>Client secret</span>
          <Input ui={ui} type="password" autoComplete="off" value={secret} placeholder={meta.hasSecret ? t.secretSaved : t.secretOptional} onChange={(e) => setSecret(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>{t.ssoRedirect}</span>
          <Input ui={ui} value={cfg.redirectUrl} placeholder={meta.defaultRedirect} autoCapitalize="none" spellCheck={false} onChange={(e) => set({ redirectUrl: e.target.value })} />
          <span className={`block text-[12px] ${ui.muted}`}>{t.ssoRedirectHelp.replace('{url}', cfg.redirectUrl || meta.defaultRedirect)}</span>
        </label>
      </div>

      <div className={`liquid-glass border p-4 space-y-4 ${ui.card}`}>
        <Toggle ui={ui} checked={cfg.linkByEmail} onChange={(v) => set({ linkByEmail: v })} label={t.ssoLink} help={t.ssoLinkHelp} />
        <Toggle ui={ui} checked={cfg.autoCreate} onChange={(v) => set({ autoCreate: v })} label={t.ssoAutoCreate} help={t.ssoAutoCreateHelp} />
        {cfg.autoCreate && <RolePicker t={t} ui={ui} value={cfg.defaultRole} onChange={(r) => set({ defaultRole: r })} />}
        <label className="block space-y-1">
          <span className={`text-[12px] ${ui.muted}`}>{t.ssoGroups}</span>
          <Input ui={ui} value={groups} placeholder="home-admins, family" onChange={(e) => setGroups(e.target.value)} />
        </label>
      </div>
      <Msg msg={msg} />
      <Btn ui={ui} busy={busy} onClick={save} className="w-full">{t.save}</Btn>
    </div>
  );
}
