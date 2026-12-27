import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, LogIn, ShieldCheck, UserPlus } from 'lucide-react';

// Error codes from /api/auth/* → a sentence in the current language.
export function authError(t, body) {
  const code = body?.error || 'generic';
  if (code === 'too_many_attempts') return (t.authErr_too_many_attempts || '').replace('{s}', body?.retryAfter ?? 30);
  if (code === 'wrong_pin' && body?.attemptsLeft != null) return t.wrongPinLeft.replace('{n}', body.attemptsLeft);
  return t[`authErr_${code}`] || t.authErr_generic;
}

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  return { ok: res.ok, data };
}

// Read (once) an SSO error the server put in the address after a failed redirect.
export function takeSsoError() {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const code = params.get('sso_error');
  if (!code) return '';
  params.delete('sso_error');
  const q = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
  return code;
}

function Field({ label, children }) {
  return (
    <label className="auth-field">
      <span className="auth-label">{label}</span>
      {children}
    </label>
  );
}

function PasswordInput({ value, onChange, t, autoComplete, autoFocus, inputRef }) {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-pw">
      <input
        ref={inputRef}
        className="auth-input"
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required
        minLength={8}
        maxLength={256}
      />
      <button type="button" className="auth-eye" onClick={() => setShow((s) => !s)} aria-label={show ? t.hidePassword : t.showPassword} tabIndex={-1}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

// The sign-in / create-account form shown inside the lock screen card.
// status: /api/auth/status. onSuccess: signed in. onFail: wrong input (shake). onType: any keystroke.
export default function AuthForm({ t, status, iconSrc, onSuccess, onFail, onType = () => {} }) {
  const setup = !!status?.setup;
  const oidc = status?.oidc;
  const [tab, setTab] = useState(setup ? 'create' : 'signin');
  const [step, setStep] = useState('form'); // form | otp
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [oldPin, setOldPin] = useState('');
  const [remember, setRemember] = useState(true);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => {
    const code = takeSsoError();
    return code ? authError(t, { error: code }) : '';
  });
  const otpRef = useRef(null);

  useEffect(() => { setTab(setup ? 'create' : 'signin'); }, [setup]);
  useEffect(() => { if (step === 'otp') otpRef.current?.focus(); }, [step]);

  const failWith = (data) => {
    setError(authError(t, data));
    onFail();
  };

  const signIn = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await post('/api/auth/login', { username, password, remember, otp: step === 'otp' ? otp : '' });
      if (ok && data.otpRequired) {
        setStep('otp');
      } else if (ok) {
        onSuccess();
        return;
      } else {
        if (step === 'otp') setOtp('');
        else if (data.error === 'invalid_credentials') setPassword('');
        failWith(data);
      }
    } catch {
      failWith({ error: 'connection' });
    }
    setBusy(false);
  };

  const create = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      failWith({ error: 'password_mismatch' });
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await post('/api/auth/setup', { username, password, confirm, pin: oldPin });
      if (ok) {
        onSuccess();
        return;
      }
      failWith(data);
    } catch {
      failWith({ error: 'connection' });
    }
    setBusy(false);
  };

  const ssoHref = `/api/auth/oidc/login?remember=${remember ? 1 : 0}`;
  const typed = (fn) => (v) => { fn(v); setError(''); onType(); };

  const header = (
    <div className="auth-head">
      <img src={iconSrc} alt="Home OS" className="w-12 h-12 mx-auto rounded-xl shadow-lg" />
      <h1 className="mt-2.5 text-lg font-bold">Home OS</h1>
    </div>
  );

  if (step === 'otp') {
    return (
      <form className="auth-form" onSubmit={signIn}>
        {header}
        <div className="auth-otp-badge"><ShieldCheck size={22} /></div>
        <p className="text-sm font-semibold">{t.twoStepTitle}</p>
        <p className="auth-muted">{t.twoStepHelp}</p>
        <input
          ref={otpRef}
          className="auth-input auth-otp"
          value={otp}
          onChange={(e) => typed(setOtp)(e.target.value.slice(0, 12))}
          inputMode="text"
          autoComplete="one-time-code"
          placeholder="123 456"
          aria-label={t.twoStepTitle}
          required
        />
        <div className="auth-error" role="alert">{error}</div>
        <button type="submit" className="auth-submit" disabled={busy || otp.trim().length < 6}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} {t.verify}
        </button>
        <button type="button" className="auth-link" onClick={() => { setStep('form'); setOtp(''); setError(''); }}>
          <ArrowLeft size={14} /> {t.back}
        </button>
      </form>
    );
  }

  return (
    <form className="auth-form" onSubmit={tab === 'signin' ? signIn : create}>
      {header}
      <div className="auth-tabs" role="tablist">
        {[['signin', t.signIn, LogIn], ['create', t.createAccount, UserPlus]].map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`auth-tab ${tab === id ? 'is-on' : ''}`}
            onClick={() => { setTab(id); setError(''); }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'signin' && setup && (
        <div className="auth-note">
          <p>{t.noAccountYet}</p>
          <button type="button" className="auth-submit mt-3" onClick={() => setTab('create')}>
            <UserPlus size={16} /> {t.createAdmin}
          </button>
        </div>
      )}

      {tab === 'create' && !setup && (
        <div className="auth-note">
          <p>{t.accountsByAdmin}</p>
          <button type="button" className="auth-link mt-2" onClick={() => setTab('signin')}>
            <LogIn size={14} /> {t.haveAccount}
          </button>
        </div>
      )}

      {((tab === 'signin' && !setup) || (tab === 'create' && setup)) && (
        <>
          {tab === 'create' && <p className="auth-muted -mt-1">{t.firstAccountIsAdmin}</p>}
          <Field label={t.username}>
            <input
              className="auth-input"
              value={username}
              onChange={(e) => typed(setUsername)(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9._@\-]{3,32}"
              title={t.usernameRule}
            />
          </Field>
          <Field label={t.password}>
            <PasswordInput t={t} value={password} onChange={typed(setPassword)} autoComplete={tab === 'create' ? 'new-password' : 'current-password'} />
          </Field>
          {tab === 'create' && (
            <>
              <Field label={t.confirmPassword}>
                <PasswordInput t={t} value={confirm} onChange={typed(setConfirm)} autoComplete="new-password" />
              </Field>
              {status?.setupNeedsPin && (
                <Field label={t.oldPin}>
                  <input
                    className="auth-input"
                    type="password"
                    inputMode="numeric"
                    value={oldPin}
                    onChange={(e) => typed(setOldPin)(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoComplete="off"
                    required
                  />
                </Field>
              )}
              <p className="auth-muted text-left">{t.passwordRule}</p>
            </>
          )}
          {tab === 'signin' && (
            <label className="auth-check">
              <span>{t.remember30}</span>
              <input
                type="checkbox"
                role="switch"
                className="auth-switch"
                checked={remember}
                aria-checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
            </label>
          )}
          <div className="auth-error" role="alert">{error}</div>
          <button type="submit" className="auth-submit" disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : tab === 'signin' ? <LogIn size={16} /> : <UserPlus size={16} />}
            {tab === 'signin' ? t.signIn : t.createAccount}
          </button>
          {tab === 'signin' && oidc?.enabled && (
            <>
              <div className="auth-or"><span>{t.or}</span></div>
              <a className="auth-sso" href={ssoHref}>
                <KeyRound size={16} /> {t.signInWith.replace('{name}', oidc.label)}
              </a>
            </>
          )}
        </>
      )}
      {error && !((tab === 'signin' && !setup) || (tab === 'create' && setup)) && <div className="auth-error" role="alert">{error}</div>}
    </form>
  );
}
