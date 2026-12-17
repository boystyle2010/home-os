import { useState } from 'react';
import { Delete, Lock, LogOut } from 'lucide-react';
import AuthForm, { authError } from './AuthForm';

export default function LockScreenClassic({ onUnlock, accent = '#ec4899', iconSrc = '/icons/homeos-grid-aurora.svg', t, mode = 'pin', status }) {
  if (mode !== 'pin') {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-gradient-to-br from-slate-950 via-indigo-950/70 to-slate-950 text-white" style={{ '--lock-accent': accent }}>
        <div className="liquid-glass border border-white/15 bg-white/6 p-7 w-full max-w-sm text-center shadow-2xl">
          <AuthForm t={t} status={status} iconSrc={iconSrc} onSuccess={onUnlock} onFail={() => {}} />
        </div>
      </div>
    );
  }
  return <ClassicPin onUnlock={onUnlock} accent={accent} iconSrc={iconSrc} t={t} status={status} />;
}

function ClassicPin({ onUnlock, accent, iconSrc, t, status }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submitPin = async (value) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: value }),
      });
      if (res.ok) {
        onUnlock();
      } else {
        const body = await res.json().catch(() => ({}));
        setError(authError(t, body));
        setPin('');
        if (body.error === 'pin_locked_out' || body.error === 'signed_out') setTimeout(onUnlock, 1600);
      }
    } catch {
      setError(t.connectionError);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const pressDigit = (d) => {
    if (busy || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError('');
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-6 bg-gradient-to-br from-slate-950 via-indigo-950/70 to-slate-950 text-white">
      <div className="liquid-glass border border-white/15 bg-white/6 p-7 w-full max-w-xs text-center space-y-5 shadow-2xl">
        <img
          src={iconSrc}
          alt="Home OS"
          className="w-16 h-16 mx-auto rounded-2xl shadow-lg"
        />
        <div>
          <h1 className="text-lg font-bold flex items-center justify-center gap-1.5">
            <Lock size={16} />
            Home OS
          </h1>
          <p className="text-xs text-slate-400 mt-1">{status?.user?.username ? t.helloPin.replace('{name}', status.user.username) : t.enterPin}</p>
        </div>

        {/* PIN Dots */}
        <div className="flex justify-center gap-2.5 py-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className="w-3 h-3 rounded-full border border-white/30 transition-all"
              style={{
                backgroundColor: i < pin.length ? accent : 'transparent',
                borderColor: i < pin.length ? accent : undefined,
              }}
            />
          ))}
        </div>

        {error && <div className="text-xs text-rose-400 font-medium">{error}</div>}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              onClick={() => pressDigit(n)}
              className="h-12 rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 text-lg font-semibold transition"
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="h-12 rounded-2xl bg-white/8 hover:bg-white/15 flex items-center justify-center"
          >
            <Delete size={18} />
          </button>
          <button
            onClick={() => pressDigit('0')}
            className="h-12 rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 text-lg font-semibold transition"
          >
            0
          </button>
          <button
            disabled={pin.length < 4 || busy}
            onClick={() => submitPin(pin)}
            className="h-12 rounded-2xl text-xs font-bold text-white disabled:opacity-40"
            style={{ backgroundColor: accent }}
          >
            OK
          </button>
        </div>

        <button
          type="button"
          className="auth-link"
          onClick={async () => {
            try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* reload anyway */ }
            onUnlock();
          }}
        >
          <LogOut size={14} /> {t.usePassword}
        </button>
      </div>
    </div>
  );
}
