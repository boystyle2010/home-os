import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check, Copy, KeyRound, Loader2, Lock, LogOut, MonitorSmartphone, Plus, ShieldCheck, ShieldOff, Trash2, UserCog, UserRound,
} from 'lucide-react';
import { authError } from './AuthForm';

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
function useUi({ isLight, accent }) {
  return {
    card: isLight ? 'bg-white border-slate-900/8 text-slate-900' : 'bg-white/[0.05] border-white/[0.07] text-slate-100',
    muted: isLight ? 'text-slate-500' : 'text-slate-400',
    field: isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/15',
    sub: isLight ? 'bg-slate-900/[0.03]' : 'bg-white/[0.04]',
    accent,
  };
}

function Input({ ui, className = '', ...props }) {
  return <input {...props} className={`w-full px-3.5 py-2.5 r-control border outline-none text-[15px] ${ui.field} ${className}`} />;
}

function Btn({ ui, kind = 'primary', busy, children, className = '', ...props }) {
  const style = kind === 'primary' ? { backgroundColor: ui.accent, color: '#fff' }
    : kind === 'danger' ? { color: 'var(--bad)', borderColor: 'color-mix(in srgb, var(--bad) 40%, transparent)' }
      : undefined;
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`px-4 py-2.5 r-control text-[14px] font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-50 ${kind !== 'primary' ? 'border border-current/15' : ''} ${className}`}
      style={style}
    >
      {busy && <Loader2 size={15} className="animate-spin" />}
      {children}
    </button>
  );
}

function Msg({ msg }) {
  if (!msg) return null;
  return <div className={`text-[13px] font-medium ${msg.ok ? 'text-emerald-500' : 'text-rose-500'}`} role="status">{msg.text}</div>;
}

function CardTitle({ icon, title, subtitle, ui, right }) {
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
    setMsg(ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: authError(t, data) });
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

// ---- Your account: password, PIN, 2-step verification, sessions ----

export function AccountPanel({ t, accent, isLight, authStatus, onRefreshAll, onLock, onSignOut }) {
  const ui = useUi({ isLight, accent });
  const [account, setAccount] = useState(null);
  const [noAccount, setNoAccount] = useState(false);

  const load = useCallback(async () => {
    const { ok, data } = await api('GET', '/api/account');
    if (ok) setAccount(data);
    else if (data.error === 'no_account') setNoAccount(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (noAccount) {
    return <div className={`liquid-glass border p-4 text-[14px] ${ui.card}`}>{t.cfNoAccount}</div>;
  }
  if (!account) {
    return <div className={`liquid-glass border p-4 flex justify-center ${ui.card}`}><Loader2 size={18} className="animate-spin" /></div>;
  }
  const user = account.user;
  const refresh = () => { load(); onRefreshAll?.(); };

  return (
    <div className="space-y-3">
      <div className={`liquid-glass border p-4 ${ui.card}`}>
        <CardTitle
          ui={ui}
          icon={<UserRound size={18} />}
          title={user.username}
          subtitle={`${user.role === 'admin' ? t.roleAdmin : t.roleUser}${user.sso ? ' · SSO' : ''}${user.email ? ` · ${user.email}` : ''}`}
          right={<Btn ui={ui} kind="ghost" onClick={onSignOut}><LogOut size={15} /> {t.signOut}</Btn>}
        />
      </div>
      <PasswordCard t={t} ui={ui} user={user} />
      <PinCard t={t} ui={ui} user={user} onChanged={refresh} />
      <TotpCard t={t} ui={ui} user={user} backupLeft={account.backupCodesLeft} onChanged={refresh} />
      <SessionsCard t={t} ui={ui} pinEnabled={authStatus?.pinEnabled} onLock={onLock} />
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
    <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
      <CardTitle ui={ui} icon={<KeyRound size={18} />} title={user.hasPassword ? t.changePassword : t.setPassword} subtitle={t.changePasswordHelp} />
      {user.hasPassword && <Input ui={ui} type="password" autoComplete="current-password" placeholder={t.currentPassword} value={current} onChange={(e) => setCurrent(e.target.value)} />}
      <Input ui={ui} type="password" autoComplete="new-password" placeholder={t.newPassword} value={next} onChange={(e) => setNext(e.target.value)} />
      <Input ui={ui} type="password" autoComplete="new-password" placeholder={t.confirmPassword} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <Msg msg={msg} />
      <Btn ui={ui} busy={busy} disabled={next.length < 8} onClick={save} className="w-full">{t.save}</Btn>
    </div>
  );
}

function PinCard({ t, ui, user, onChanged }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const { busy, msg, run } = useAction(t);
  const submit = async (value) => {
    const ok = await run(() => api('PUT', '/api/account/pin', { password, pin: value }), value ? t.pinUpdated : t.pinRemoved);
    if (ok) { setPassword(''); setPin(''); setOpen(false); onChanged(); }
  };
  return (
    <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
      <CardTitle
        ui={ui}
        icon={<Lock size={18} />}
        title={t.pinTitle}
        subtitle={user.pinEnabled ? t.pinStatusOn : t.pinStatusOff}
        right={!open && <Btn ui={ui} kind="ghost" onClick={() => setOpen(true)}>{user.pinEnabled ? t.change : t.turnOn}</Btn>}
      />
      <p className={`text-[13px] ${ui.muted}`}>{t.pinHelp}</p>
      {open && (
        <>
          {user.hasPassword && <Input ui={ui} type="password" autoComplete="current-password" placeholder={t.currentPassword} value={password} onChange={(e) => setPassword(e.target.value)} />}
          <Input ui={ui} type="password" inputMode="numeric" autoComplete="off" maxLength={6} placeholder={t.newPinDigits} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          <div className="flex gap-2">
            <Btn ui={ui} busy={busy} disabled={pin.length < 4} onClick={() => submit(pin)} className="flex-1">{t.save}</Btn>
            {user.pinEnabled && <Btn ui={ui} kind="danger" busy={busy} onClick={() => submit('')}>{t.turnOff}</Btn>}
            <Btn ui={ui} kind="ghost" onClick={() => setOpen(false)}>{t.cancel}</Btn>
          </div>
        </>
      )}
      <Msg msg={msg} />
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

  return (
    <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
      <CardTitle
        ui={ui}
        icon={<ShieldCheck size={18} />}
        title={t.twoStepTitle}
        subtitle={user.totpEnabled ? t.totpStatusOn.replace('{n}', backupLeft) : t.totpStatusOff}
        right={!mode && !user.totpEnabled && <Btn ui={ui} kind="ghost" onClick={() => setMode('setup')}>{t.turnOn}</Btn>}
      />
      {!mode && user.totpEnabled && (
        <div className="flex gap-2 flex-wrap">
          <Btn ui={ui} kind="ghost" onClick={() => setMode('regen')}>{t.newBackupCodes}</Btn>
          <Btn ui={ui} kind="danger" onClick={() => setMode('disable')}><ShieldOff size={15} /> {t.turnOff}</Btn>
        </div>
      )}
      {!mode && !user.totpEnabled && <p className={`text-[13px] ${ui.muted}`}>{t.totpHelp}</p>}

      {(mode === 'setup' || mode === 'regen') && (
        <>
          {user.hasPassword && <Input ui={ui} type="password" autoComplete="current-password" placeholder={t.currentPassword} value={password} onChange={(e) => setPassword(e.target.value)} />}
          <div className="flex gap-2">
            <Btn ui={ui} busy={busy} onClick={mode === 'setup' ? start : regen} className="flex-1">{t.continue}</Btn>
            <Btn ui={ui} kind="ghost" onClick={reset}>{t.cancel}</Btn>
          </div>
        </>
      )}

      {mode === 'verify' && setup && (
        <>
          <p className={`text-[13px] ${ui.muted}`}>{t.totpScan}</p>
          <div className="flex justify-center">
            <div className="p-3 bg-white rounded-2xl"><QRCodeSVG value={setup.uri} size={176} level="M" title={t.twoStepTitle} /></div>
          </div>
          <div className={`text-center font-mono text-[13px] break-all select-all ${ui.muted}`}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</div>
          <Input ui={ui} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder={t.totpCode} value={code} onChange={(e) => setCode(e.target.value)} className="text-center tracking-[.3em]" />
          <div className="flex gap-2">
            <Btn ui={ui} busy={busy} disabled={code.replace(/\D/g, '').length < 6} onClick={enable} className="flex-1">{t.verify}</Btn>
            <Btn ui={ui} kind="ghost" onClick={reset}>{t.cancel}</Btn>
          </div>
        </>
      )}

      {mode === 'disable' && (
        <>
          {user.hasPassword && <Input ui={ui} type="password" autoComplete="current-password" placeholder={t.currentPassword} value={password} onChange={(e) => setPassword(e.target.value)} />}
          <Input ui={ui} autoComplete="one-time-code" placeholder={t.totpOrBackup} value={code} onChange={(e) => setCode(e.target.value)} />
          <div className="flex gap-2">
            <Btn ui={ui} kind="danger" busy={busy} onClick={disable} className="flex-1">{t.turnOff}</Btn>
            <Btn ui={ui} kind="ghost" onClick={reset}>{t.cancel}</Btn>
          </div>
        </>
      )}

      {mode === 'codes' && (
        <>
          <BackupCodes codes={codes} t={t} ui={ui} />
          <Btn ui={ui} onClick={reset} className="w-full">{t.done}</Btn>
        </>
      )}
      <Msg msg={msg} />
    </div>
  );
}

function SessionsCard({ t, ui, pinEnabled, onLock }) {
  const { busy, msg, run } = useAction(t);
  return (
    <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`}>
      <CardTitle ui={ui} icon={<MonitorSmartphone size={18} />} title={t.devices} subtitle={t.devicesHelp} />
      <div className="flex gap-2 flex-wrap">
        <Btn ui={ui} kind="ghost" busy={busy} onClick={() => run(() => api('POST', '/api/account/signout-others'), t.signedOutOthers)}>
          {t.signOutOthers}
        </Btn>
        {pinEnabled && <Btn ui={ui} kind="danger" onClick={onLock}><Lock size={15} /> {t.lockNow}</Btn>}
      </div>
      <Msg msg={msg} />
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
  const { busy, msg, setMsg, run } = useAction(t);

  const load = useCallback(async () => {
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
      <p className={`text-[13px] px-1 ${ui.muted}`}>{t.usersHelp}</p>
      {!adding ? (
        <Btn ui={ui} onClick={() => { setAdding(true); setMsg(null); }} className="w-full"><Plus size={16} /> {t.addUser}</Btn>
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
          self={authStatus?.user?.id === u.id}
          open={open === u.id}
          onToggle={() => setOpen(open === u.id ? null : u.id)}
          onChanged={load}
        />
      ))}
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

function UserRow({ u, t, ui, self, open, onToggle, onChanged }) {
  const [pw, setPw] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, msg, run } = useAction(t);
  const change = async (body, okText) => {
    if (await run(() => api('PUT', `/api/users/${u.id}`, body), okText)) onChanged();
  };
  const badges = [
    u.role === 'admin' ? t.roleAdmin : t.roleUser,
    u.disabled && t.disabled,
    u.totpEnabled && '2FA',
    u.pinEnabled && 'PIN',
    u.sso && 'SSO',
  ].filter(Boolean);

  return (
    <div className={`liquid-glass border ${ui.card}`}>
      <button type="button" onClick={onToggle} className="w-full p-4 flex items-center gap-3 text-left">
        <span className="w-9 h-9 shrink-0 rounded-full grid place-items-center font-bold text-white" style={{ backgroundColor: u.disabled ? '#64748b' : ui.accent }}>
          {u.username.slice(0, 1).toUpperCase()}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-[15px] truncate">{u.username}{self && <span className={`font-normal ${ui.muted}`}> · {t.you}</span>}</span>
          <span className={`block text-[12px] ${ui.muted}`}>{badges.join(' · ')} · {t.lastLogin}: {fmtDate(u.lastLogin, t)}</span>
        </span>
        <UserCog size={18} className={ui.muted} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <RolePicker t={t} ui={ui} value={u.role} onChange={(role) => role !== u.role && change({ role }, t.saved)} />
          <div className="flex gap-2">
            <Input ui={ui} type="password" autoComplete="new-password" placeholder={t.resetPasswordPh} value={pw} onChange={(e) => setPw(e.target.value)} />
            <Btn ui={ui} busy={busy} disabled={pw.length < 8} onClick={() => change({ password: pw }, t.passwordReset).then(() => setPw(''))}>{t.reset}</Btn>
          </div>
          <div className="flex gap-2 flex-wrap">
            {!self && (
              <Btn ui={ui} kind="ghost" onClick={() => change({ disabled: !u.disabled }, u.disabled ? t.enabledDone : t.disabledDone)}>
                {u.disabled ? t.enable : t.disable}
              </Btn>
            )}
            {u.totpEnabled && <Btn ui={ui} kind="ghost" onClick={() => change({ resetTotp: true }, t.totpOffDone)}>{t.reset2fa}</Btn>}
            {u.pinEnabled && <Btn ui={ui} kind="ghost" onClick={() => change({ resetPin: true }, t.pinRemoved)}>{t.resetPin}</Btn>}
            {!self && (
              confirmDelete ? (
                <Btn ui={ui} kind="danger" busy={busy} onClick={async () => { if (await run(() => api('DELETE', `/api/users/${u.id}`))) onChanged(); }}>
                  <Trash2 size={15} /> {t.confirmDeleteUser}
                </Btn>
              ) : (
                <Btn ui={ui} kind="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> {t.delete}</Btn>
              )
            )}
          </div>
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
