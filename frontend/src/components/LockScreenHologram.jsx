import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Delete, Lock, LogOut } from 'lucide-react';
import RobotMascot from './RobotMascot';
import AuthForm, { authError } from './AuthForm';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
const LETTERS = { 2: 'ABC', 3: 'DEF', 4: 'GHI', 5: 'JKL', 6: 'MNO', 7: 'PQRS', 8: 'TUV', 9: 'WXYZ' };
const INTRO_MS = 1500; // spark → hologram → glass; keypad is usable before it ends
const ROBOT_LEAD_MS = 1700; // Robot style: the robot climbs out of its hole before the spark
const RISE_MS = 2550; // then waves once
const WAVE_MS = 1300;
const PLACE_MS = 1000; // Robot style: it climbs out holding the server box, then sets it down by its foot
const DROP_AT_MS = 380; // …letting go of it this far into the set-down
const SIT_AT_MS = 1300; // Hologram style: the little robot drops onto the card (index.css --sit-at)
const SIT_DROP_MS = 850;
const UNLOCK_MS = 750;

// Deterministic jagged "lightning" paths around the card (viewBox 0..100).
function makeBolts() {
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bolts = [];
  const starts = [
    [14, 22, -1, -0.2], [14, 58, -1, 0.3], [86, 30, 1, -0.3], [86, 70, 1, 0.2],
    [36, 9, -0.2, -1], [70, 9, 0.3, -1], [30, 91, -0.3, 1], [66, 91, 0.2, 1],
  ];
  for (const [x, y, dx, dy] of starts) {
    const len = 9 + r() * 7;
    let d = `M${x} ${y}`;
    for (let i = 1; i <= 6; i++) {
      const k = i / 6;
      const o = (r() - 0.5) * 3.2;
      d += ` L${(x + dx * len * k - dy * o).toFixed(1)} ${(y + dy * len * k + dx * o).toFixed(1)}`;
    }
    bolts.push(d);
  }
  return bolts;
}
const BOLTS = makeBolts();

// Background stars and glass light panels, as in the promo video (fixed, so they do not jump between renders).
const STARS = (() => {
  let seed = 42;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 46 }, () => ({
    left: `${(r() * 100).toFixed(1)}%`, top: `${(r() * 88).toFixed(1)}%`, size: (2 + r() * 3.6).toFixed(1),
    dur: (5 + r() * 7).toFixed(1), delay: (-r() * 12).toFixed(1),
  }));
})();
const RAYS = [[8, '#7dd3fc', -0.4], [21, '#c4b5fd', -2.1], [33, '#f9a8d4', -3.3], [62, '#7dd3fc', -1.2], [77, '#c4b5fd', -3.9], [91, '#f9a8d4', -2.7]];
const PANELS = [[4, 22, 12, 42], [19, 27, 9, 34], [74, 24, 11, 38], [87, 29, 8, 31]];

// The splash screen (index.html) covers the page at app start. The entrance
// waits until it starts to open (html.hos-splash-out), so it is not played unseen.
const splashCovering = () => {
  const c = typeof document !== 'undefined' ? document.documentElement.classList : null;
  return !!c && c.contains('hos-splash-on') && !c.contains('hos-splash-out');
};
function useSplashGone() {
  const [gone, setGone] = useState(() => !splashCovering());
  useEffect(() => {
    if (gone) return undefined;
    const mo = new MutationObserver(() => { if (!splashCovering()) { setGone(true); mo.disconnect(); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const fallback = setTimeout(() => setGone(true), 8000); // the splash removes itself by 7 s
    return () => { mo.disconnect(); clearTimeout(fallback); };
  }, [gone]);
  return gone;
}

// The animated background never changes after it is drawn: memoised so key presses do not re-render it.
const LockBackground = memo(function LockBackground() {
  return (
    <div className="lock-bg" aria-hidden="true">
      <span className="lock-blob lock-blob-1" />
      <span className="lock-blob lock-blob-2" />
      <span className="lock-blob lock-blob-3" />
      <span className="lock-arc" />
      <span className="lock-arc lock-arc-2" />
      <span className="lock-hex" />
      <span className="lock-orbit" />
      <span className="lock-orbit lock-orbit-2" />
      {PANELS.map(([l, tp, w, h], i) => (
        <span key={i} className="lock-panel" style={{ left: `${l}%`, top: `${tp}%`, width: `${w}%`, height: `${h}%` }} />
      ))}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => <span key={i} className={`lock-streak lock-streak-${i}`} />)}
      <span className="lock-ground" />
      <span className="lock-floor"><i /></span>
      <span className="lock-pulse" />
      <span className="lock-horizon" />
      {RAYS.map(([l, c, d], i) => (
        <span key={i} className="lock-ray" style={{ left: `${l}%`, '--c': c, animationDelay: `${d}s` }} />
      ))}
      <span className="lock-sweep" />
      {STARS.map((p, i) => (
        <span key={i} className="lock-star" style={{ left: p.left, top: p.top, width: `${p.size}px`, height: `${p.size}px`, animationDuration: `${p.dur}s`, animationDelay: `${p.delay}s` }} />
      ))}
    </div>
  );
});

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function LockScreenHologram({ onUnlock, accent = '#ec4899', iconSrc = '/icons/homeos-grid-aurora.svg', t, lang = 'vi', mascot = false, mode = 'pin', status }) {
  const pinMode = mode === 'pin';
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('intro'); // intro | ready | success
  const [shaking, setShaking] = useState(false);
  const [activeKey, setActiveKey] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [poking, setPoking] = useState(false);
  const [entrance, setEntrance] = useState('rise'); // rise | place (Robot style) | wave | done
  const [boxDown, setBoxDown] = useState(false);
  const [react, setReact] = useState(null); // Robot style: face shown for a moment after a tap
  const reactN = useRef(0);
  const reactTimer = useRef(null);
  const [sad, setSad] = useState(false);
  // Hologram style's little robot: null (seated) | down | play-spin | play-dance | play-flip | up
  const [trick, setTrick] = useState(null);
  const [standing, setStanding] = useState(false); // legs: standing only while it is off its seat
  const trickRef = useRef(null);
  trickRef.current = trick;
  const trickTimers = useRef([]);
  const tiltRef = useRef(null);
  const sitterRef = useRef(null);
  const lastActive = useRef(Date.now());
  const pokeTimer = useRef(null);
  const reduced = useMemo(prefersReducedMotion, []);
  const started = useSplashGone();
  const pinRef = useRef(pin);
  pinRef.current = pin;

  useEffect(() => {
    if (!started) return undefined;
    const id = setTimeout(() => setPhase((p) => (p === 'intro' ? 'ready' : p)), reduced ? 0 : INTRO_MS + (mascot ? ROBOT_LEAD_MS : 0));
    return () => clearTimeout(id);
  }, [reduced, mascot, started]);

  useEffect(() => {
    if (reduced) { setEntrance('done'); setBoxDown(true); return undefined; }
    if (!started) return undefined;
    // Robot style: climbs out of its hole carrying the server box and sets it down.
    // Hologram style: drops onto the card. Then waves once.
    const timers = [];
    let arrived = SIT_AT_MS + SIT_DROP_MS;
    if (mascot) {
      timers.push(setTimeout(() => setEntrance('place'), RISE_MS));
      timers.push(setTimeout(() => setBoxDown(true), RISE_MS + DROP_AT_MS));
      arrived = RISE_MS + PLACE_MS;
    }
    timers.push(setTimeout(() => setEntrance('wave'), arrived));
    timers.push(setTimeout(() => setEntrance('done'), arrived + WAVE_MS));
    return () => timers.forEach(clearTimeout);
  }, [mascot, reduced, started]);

  // Paint the page behind the lock screen in its own dark colour, so the iOS status bar and
  // the home-indicator strip match it instead of the (possibly light) Home OS background.
  useEffect(() => {
    const html = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = { html: html.style.background, body: document.body.style.background, meta: meta?.getAttribute('content') };
    html.style.background = '#060a1a';
    document.body.style.background = '#060a1a';
    meta?.setAttribute('content', '#060a1a');
    return () => {
      html.style.background = prev.html;
      document.body.style.background = prev.body;
      if (meta && prev.meta) meta.setAttribute('content', prev.meta);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);

  const flashKey = (k) => {
    setActiveKey(k);
    setTimeout(() => setActiveKey((cur) => (cur === k ? null : cur)), 160);
  };

  const succeed = useCallback(() => {
    setPhase('success');
    setTimeout(onUnlock, reduced ? 0 : UNLOCK_MS);
  }, [onUnlock, reduced]);

  const fail = useCallback(() => {
    setShaking(true);
    setTimeout(() => setShaking(false), 500);
    setSad(true);
    setTimeout(() => setSad(false), 1300);
  }, []);

  // Jump down below the card, do a trick, jump back up (Hologram style).
  const startTrick = useCallback(() => {
    if (mascot || reduced || trickRef.current) return;
    const tilt = tiltRef.current;
    const box = sitterRef.current;
    if (!tilt || !box) return;
    const card = tilt.getBoundingClientRect();
    const w = box.getBoundingClientRect().width;
    const s = w / 300;
    const room = window.innerHeight - card.bottom; // floor space under the card
    // It stands fully under the card: its head (y 24) just below the card's bottom edge, its feet (y 546)
    // on the floor. Seated, y 418 is on the card's top edge. Shrinks a little if the floor is short.
    const tall = 522 * s;
    const GAP = 28; // space between the card's bottom edge and its head, so it never covers a field
    const sc = Math.min(1, Math.max(0.55, (room - GAP - 14) / tall));
    const canGoDown = room > 0.55 * tall + GAP + 14;
    const feet = card.height + GAP + tall * sc; // feet below the card's top edge
    box.style.setProperty('--sc', sc.toFixed(3));
    box.style.setProperty('--dx', canGoDown ? `${Math.round(Math.min(26, card.width * 0.08))}px` : '0px');
    box.style.setProperty('--dy', canGoDown ? `${Math.round(feet - 128 * s)}px` : '0px');
    const kinds = ['spin', 'dance', 'flip'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const playMs = kind === 'spin' ? 2000 : kind === 'dance' ? 2300 : 1400;
    const steps = canGoDown
      ? [['down', 0], [`play-${kind}`, 800], ['up', 800 + playMs], [null, 800 + playMs + 800]]
      : [[`play-${kind}`, 0], [null, playMs]];
    // The legs change pose in the air (after the crouch, and just before landing back), never on the seat.
    const legs = canGoDown ? [[true, 260], [false, 800 + playMs + 640]] : [[true, 0], [false, playMs]];
    trickTimers.current.forEach(clearTimeout);
    trickTimers.current = [
      ...steps.map(([st, at]) => setTimeout(() => setTrick(st), at)),
      ...legs.map(([on, at]) => setTimeout(() => setStanding(on), at)),
    ];
  }, [mascot, reduced]);

  // Now and then, when nobody is typing, it goes down to play by itself.
  useEffect(() => {
    if (mascot || reduced || !started) return undefined;
    let id;
    const plan = () => {
      id = setTimeout(() => {
        if (document.visibilityState === 'visible' && Date.now() - lastActive.current > 8000) startTrick();
        plan();
      }, 25000 + Math.random() * 15000);
    };
    plan();
    return () => { clearTimeout(id); trickTimers.current.forEach(clearTimeout); };
  }, [mascot, reduced, started, startTrick]);

  // Tap the robot: a different expression each time.
  const tapRobot = useCallback(() => {
    if (entrance !== 'done' || phase === 'success') return;
    const kinds = ['love', 'giggle', 'surprise', 'wink', 'dizzy'];
    const k = kinds[reactN.current++ % kinds.length];
    setReact(null);
    clearTimeout(reactTimer.current);
    requestAnimationFrame(() => setReact(k));
    reactTimer.current = setTimeout(() => setReact(null), 1800);
  }, [entrance, phase]);
  useEffect(() => () => clearTimeout(reactTimer.current), []);

  const poke = useCallback(() => {
    lastActive.current = Date.now();
    setPoking(true);
    clearTimeout(pokeTimer.current);
    // Held while typing (not flipped on every key): each pose change redraws the robot.
    pokeTimer.current = setTimeout(() => setPoking(false), 900);
  }, []);

  const submitPin = useCallback(async (value) => {
    if (busy || value.length < 4) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: value }),
      });
      if (res.ok) {
        succeed();
        return;
      }
      const body = await res.json().catch(() => ({}));
      setError(authError(t, body));
      // Too many wrong PINs (or the session ended): back to the password form.
      if (body.error === 'pin_locked_out' || body.error === 'signed_out') setTimeout(onUnlock, 1600);
    } catch {
      setError(t.connectionError);
    }
    setPin('');
    fail();
    setBusy(false);
  }, [busy, onUnlock, succeed, fail, t]);

  const usePassword = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* offline: reload anyway */ }
    onUnlock();
  };

  // "Unlock when the PIN is complete" (Settings): the server sends the PIN's length.
  const autoLen = status?.user?.pinAuto ? status.user.pinLength || 0 : 0;
  const pressDigit = useCallback((d) => {
    if (busy || pinRef.current.length >= 6) return;
    const next = pinRef.current + d;
    pinRef.current = next;
    setPin(next);
    setError('');
    if (autoLen && next.length === autoLen) submitPin(next);
  }, [busy, autoLen, submitPin]);

  const pressKey = useCallback((k) => {
    if (k !== 'ok') poke();
    if (k === 'del') { pinRef.current = pinRef.current.slice(0, -1); setPin(pinRef.current); }
    else if (k === 'ok') submitPin(pinRef.current);
    else pressDigit(k);
  }, [pressDigit, submitPin, poke]);

  // Physical keyboard (desktop): digits, Backspace, Enter, Escape.
  useEffect(() => {
    if (!pinMode) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      let k = null;
      if (/^[0-9]$/.test(e.key)) k = e.key;
      else if (e.key === 'Backspace') k = 'del';
      else if (e.key === 'Enter') k = 'ok';
      else if (e.key === 'Escape') { setPin(''); setError(''); return; }
      if (!k) return;
      e.preventDefault();
      flashKey(k);
      pressKey(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pressKey, pinMode]);

  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const time = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const success = phase === 'success';
  const mood = success ? 'happy' : sad ? 'sad' : poking ? 'poke' : entrance === 'rise' ? (mascot ? 'carry' : 'rise') : entrance === 'place' ? 'place' : entrance === 'wave' ? 'wave' : 'watch';
  const boltLead = mascot ? ROBOT_LEAD_MS : 0;

  return (
    <div
      className={`lock-root ${reduced ? 'lock-reduced' : ''} ${success ? 'is-success' : ''} ${started ? '' : 'lock-waiting'} ${mascot ? `with-robot ${pinMode ? 'robot-pin' : 'robot-form'}` : ''}`}
      style={{ '--lock-accent': accent }}
    >
      {/* Background: aurora, neon arc, light streaks, reflective grid floor */}
      <LockBackground />

      <div className="lock-layout">
        {/* Desktop-only side: big clock + brand */}
        <section className="lock-side">
          <div className="lock-time">{time}</div>
          <div className="lock-date">{date}</div>
          <div className="lock-brand">
            <img src={iconSrc} alt="" className="w-9 h-9 rounded-[10px]" />
            <span>Home OS</span>
          </div>
          <p className="lock-hint">{pinMode ? t.keyboardHint : t.signInHint}</p>
        </section>

        {/* The hologram card */}
        <section className="lock-stage">
          {mascot && (
            // Three stacked layers: the hole behind, the robot, the hole's front rim. The robot climbs out by
            // moving its own HTML layer (clipped at the hole), so iPhone does not redraw the SVG every frame.
            <div className="lock-bot">
              <RobotMascot parts="back" className="lock-bot-layer" />
              <div className={`lock-bot-clip ${entrance === 'rise' && !reduced ? 'is-rising' : ''}`}>
                <div className="lock-bot-rise">
                  <RobotMascot
                    parts="robot"
                    mood={mood}
                    box={boxDown ? 'floor' : 'hand'}
                    react={!success && !sad ? react : null}
                    onClick={tapRobot}
                    className="lock-robot"
                  />
                </div>
              </div>
              <RobotMascot parts="front" className="lock-bot-layer" />
            </div>
          )}
          <div className="lock-cardcol">
          <span className="lock-spark" aria-hidden="true" />
          <span className="lock-ring" aria-hidden="true" />
          <svg className="lock-bolts" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {BOLTS.map((d, i) => (
              <path key={i} d={d} style={{ animationDelay: `${boltLead + 300 + (i % 4) * 90}ms` }} />
            ))}
          </svg>

          <div className="lock-float">
          <div ref={tiltRef} className={`lock-tilt ${shaking ? 'lock-shake' : ''}`}>
            {!mascot && (
              <div
                ref={sitterRef}
                className={`lock-sitter-wrap ${trick && !success ? `trick-${trick}` : entrance !== 'done' ? 'sit-enter' : ''}`}
                style={{ '--sit-at': `${SIT_AT_MS}ms` }}
                onClick={() => { if (entrance === 'done') startTrick(); }}
                aria-hidden="true"
              >
                <RobotMascot
                  mini
                  sit={!standing || success}
                  mood={success ? 'happy' : trick === 'play-dance' ? 'wave' : trick ? 'happy' : mood}
                  className="lock-sitter"
                />
              </div>
            )}
            <div className={`lock-card ${error ? 'has-error' : ''}`}>
              <span className="lock-sheen" aria-hidden="true" />
              <span className="lock-lit" aria-hidden="true" />
              <div className="lock-holo" aria-hidden="true">
                <i className="lock-corner tl" /><i className="lock-corner tr" />
                <i className="lock-corner bl" /><i className="lock-corner br" />
                <span className="lock-scan" />
              </div>

              <div className="lock-content">
                {pinMode ? (
                  <>
                <img src={iconSrc} alt="Home OS" className="w-16 h-16 mx-auto rounded-2xl shadow-lg" />
                    <h1 className="mt-4 text-lg font-bold flex items-center justify-center gap-1.5">
                      <Lock size={16} />
                      Home OS
                    </h1>
                    <p className="text-xs text-slate-300/80 mt-1">{status?.user?.username ? t.helloPin.replace('{name}', status.user.username) : t.enterPin}</p>

                    <div className="lock-dots" aria-label={`${pin.length}/${autoLen || 6}`}>
                      {Array.from({ length: autoLen || Math.max(4, Math.min(6, pin.length + (pin.length < 6 ? 1 : 0))) }, (_, i) => (
                        <span key={i} className={`lock-dot ${i < pin.length ? 'on' : ''}`} />
                      ))}
                    </div>

                    <div className="lock-pin-error" role="alert">{error}</div>

                    <div className={`lock-pad ${autoLen ? 'is-auto' : ''}`}>
                      {KEYS.map((k) => {
                        if (autoLen && k === 'ok') return <span key={k} aria-hidden="true" />;
                        const okKey = k === 'ok';
                        const disabled = okKey && (pin.length < 4 || busy);
                        return (
                          <button
                            key={k}
                            type="button"
                            // pointerdown: the digit shows the moment the finger lands (no wait for the click)
                            onPointerDown={(e) => { if (e.button === 0 && !disabled) { e.preventDefault(); pressKey(k); } }}
                            onClick={(e) => { if (e.detail === 0) pressKey(k); }}
                            disabled={disabled}
                            aria-label={k === 'del' ? t.deleteDigit : okKey ? 'OK' : k}
                            className={`lock-key ${okKey ? 'lock-key-ok' : ''} ${k === 'del' ? 'lock-key-del' : ''} ${activeKey === k ? 'is-active' : ''}`}
                          >
                            {k === 'del' ? <Delete size={22} strokeWidth={1.8} /> : okKey ? 'OK' : (
                              <>
                                <span className="lock-key-num">{k}</span>
                                <span className="lock-key-abc">{LETTERS[k] || (k === '0' ? '+' : '')}</span>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <button type="button" className="auth-link mt-3" onClick={usePassword}>
                      <LogOut size={14} /> {t.usePassword}
                    </button>
                  </>
                ) : (
                  <AuthForm t={t} status={status} iconSrc={iconSrc} onSuccess={succeed} onFail={fail} onType={poke} />
                )}
              </div>

              <div className="lock-success" aria-hidden={!success}>
                <span className="lock-check"><Check size={40} strokeWidth={3} /></span>
                <div className="mt-4 text-lg font-bold">{t.unlocked}</div>
                <div className="text-xs text-slate-300/80 mt-1">{t.welcomeHome}</div>
              </div>
            </div>
          </div>
          </div>

          <span className="lock-projector" aria-hidden="true">
            <span className="lp-beam">
              <span className="lp-shafts" />
              <span className="lp-pulse" /><span className="lp-pulse" />
              {[[34, 0], [46, 1.1], [58, 2.2], [41, 1.7], [53, 0.6], [64, 2.7]].map(([l, d]) => (
                <span key={d} className="lp-dust" style={{ left: `${l}%`, animationDelay: `${d}s` }} />
              ))}
            </span>
          </span>
          </div>
        </section>
      </div>
    </div>
  );
}
