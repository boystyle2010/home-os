import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Home, RotateCw, Settings } from 'lucide-react';

// Ask the Home OS server about a Home Assistant address (reachable, Home Assistant, framing).
export async function checkHomeAssistant(url = '') {
  try {
    const res = await fetch(`/api/homeassistant/check${url ? `?url=${encodeURIComponent(url)}` : ''}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return { error: d.error || `HTTP ${res.status}` };
    return d;
  } catch {
    return { error: null };
  }
}

// Remembered Home Assistant sign-ins kept by the relay (no tokens, only address + time).
export async function haLogins(forget) {
  try {
    const res = forget
      ? await fetch('/api/homeassistant/logins/forget', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: forget === true ? '' : forget }),
        })
      : await fetch('/api/homeassistant/logins', { cache: 'no-store' });
    const d = await res.json().catch(() => ({}));
    return res.ok ? d.logins || [] : null;
  } catch {
    return null;
  }
}

// A page served over https can't show an http:// Home Assistant in a frame (mixed content).
export const haMixedContent = (url) => window.location.protocol === 'https:' && /^http:\/\//i.test(url || '');

const HA_YAML = 'http:\n  use_x_frame_options: false';

// How to let Home OS show Home Assistant. Since Home Assistant 2026.12 the HTTP settings live
// in its UI (YAML is imported only once); a saved change must be confirmed after the restart
// or Home Assistant reverts it after 5 minutes (checked with Home Assistant 2026.12.0).
export function HaSteps({ t, isLight = false, muted = 'text-slate-400', dark = false }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(HA_YAML);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const box = dark || !isLight ? 'bg-black/30 border-white/10' : 'bg-slate-900/[0.04] border-slate-900/10';
  return (
    <div className="space-y-3 text-left" data-ha-steps>
      <ol className="space-y-2 text-[14px] leading-snug">
        {[t.haStep1, t.haStep2, t.haStep3].map((step, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="w-6 h-6 shrink-0 rounded-full bg-sky-500/20 text-sky-400 text-[13px] font-semibold flex items-center justify-center">{i + 1}</span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      <p className={`text-[13px] ${muted}`}>{t.haStepOld}</p>
      <div className="flex items-start gap-2">
        <pre className={`flex-1 text-[13px] leading-snug px-3.5 py-3 rounded-2xl border overflow-x-auto font-mono ${box}`} data-ha-yaml>
          {HA_YAML}
        </pre>
        <button onClick={copy} aria-label={t.haCopy} title={t.haCopy} className={`w-11 h-11 shrink-0 rounded-full border flex items-center justify-center ${box}`}>
          {copied ? <Check size={16} strokeWidth={3} /> : <Copy size={16} />}
        </button>
      </div>
      <p className={`text-[12.5px] ${muted}`}>{t.haStepNote}</p>
    </div>
  );
}

// The relay goes through Cloudflare when Home OS is away from home, and also when Home OS itself is
// open on https (its Cloudflare name, even at home): an http:// LAN relay would be blocked there.
export function haUsesPublicRelay(ha, mode) {
  return mode === 'tunnel' || (window.location.protocol === 'https:' && !!ha.relayPublic);
}

// Where the phone reaches the relay. LAN default: the server's LAN IP (Settings / HOMEOS_LAN_IP)
// + the relay port — never the Cloudflare name, which doesn't serve port 8124.
export function haRelayLanDefault(lanIp, port = '8124') {
  return `http://${lanIp || window.location.hostname}:${port}`;
}

export function haRelayBase(ha, mode, port = '8124', lanIp = '') {
  if (haUsesPublicRelay(ha, mode) && ha.relayPublic) return ha.relayPublic;
  return ha.relayLan || haRelayLanDefault(lanIp, port);
}

const BOUNCE_KEY = 'homeos_ha_bounce';

async function getTicket(back = false) {
  const res = await fetch(`/api/homeassistant/ticket${back ? '?back=1' : ''}`, { cache: 'no-store' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
  return d;
}

// Does a request from this page get through to the relay (Cloudflare Access included)?
async function pingRelay(base) {
  try {
    const res = await fetch(`${base}/__homeos/ping`, { credentials: 'include', cache: 'no-store' });
    const d = await res.json();
    return res.ok && d.relay === 'homeos' ? d : null;
  } catch {
    return null; // blocked by Access (redirect to its login), not reachable, or no relay
  }
}

// Decide what the Home Assistant viewer shows. Relay mode: one-time ticket → the frame opens
// <relay>/__homeos/enter?t=…; behind Cloudflare Access the window first goes through Access
// top-level (the Access sign-in can't run inside a frame), then comes back with ?open=.
function useHaFrame(app, mode, tries, isLight) {
  const [st, setSt] = useState({ phase: 'checking' });
  useEffect(() => {
    let alive = true;
    const set = (v) => alive && setSt(v);
    (async () => {
      set({ phase: 'checking' });
      let ha = {};
      let lanIp = '';
      try {
        const r = await fetch('/api/server/config', { cache: 'no-store' });
        const d = await r.json();
        ha = d.config?.homeAssistant || {};
        lanIp = d.config?.lanIp || d.envLanIp || '';
      } catch {
        ha = {};
      }
      if (ha.mode === 'direct') {
        const url = ha.url || app.localUrl;
        if (haMixedContent(url)) return set({ phase: 'mixed', url });
        const check = await checkHomeAssistant(url);
        if (check.homeAssistant && check.frameBlocked) return set({ phase: 'blocked', url });
        return set({ phase: 'frame', src: url, url });
      }
      // Relay
      let tk;
      try {
        tk = await getTicket();
      } catch (e) {
        return set({ phase: 'error', title: 'haRelayOff', detail: e.message });
      }
      if (mode === 'tunnel' && !ha.relayPublic) return set({ phase: 'error', title: 'haNoPublic' });
      const pub = haUsesPublicRelay(ha, mode);
      const base = haRelayBase(ha, mode, tk.port, lanIp);
      if (haMixedContent(base)) return set({ phase: 'error', title: ha.relayPublic ? 'haRelayMixed' : 'haNoPublic', detail: base });
      const behindAccess = pub && ha.relayAccess !== false;
      const ping = await pingRelay(base);
      if (!ping) {
        if (!behindAccess) return set({ phase: 'error', title: 'haRelayUnreachable', detail: base });
        // Through Cloudflare Access first (top-level), once per try: coming back without a
        // working session means Access' cookie isn't sent from the frame (SameSite).
        const last = Number(sessionStorage.getItem(BOUNCE_KEY) || 0);
        if (Date.now() - last < 120000) {
          sessionStorage.removeItem(BOUNCE_KEY);
          return set({ phase: 'error', title: 'haAccessLoop', detail: base });
        }
        try {
          const back = await getTicket(true);
          sessionStorage.setItem(BOUNCE_KEY, String(Date.now()));
          set({ phase: 'access', base });
          window.location.href = `${base}${back.enter}?t=${encodeURIComponent(back.ticket)}`;
        } catch (e) {
          set({ phase: 'error', title: 'haRelayOff', detail: e.message });
        }
        return undefined;
      }
      sessionStorage.removeItem(BOUNCE_KEY);
      if (!ping.enabled) return set({ phase: 'error', title: 'haRelayOff' });
      // theme: Home OS's light / dark for Home Assistant's first paint (relay cookie)
      const theme = isLight ? 'light' : 'dark';
      return set({ phase: 'frame', src: `${base}${tk.enter}?theme=${theme}&t=${encodeURIComponent(tk.ticket)}`, url: base });
    })();
    return () => {
      alive = false;
    };
  }, [app.id, app.localUrl, mode, tries, isLight]);
  return st;
}

// Home Assistant as a core app: full screen inside Home OS, no Home OS bar; Home Assistant
// pads the status bar itself like in its own PWA. Through the Home OS relay by default (no
// change in Home Assistant), or directly on its own address (Home Assistant must allow
// framing: its default X-Frame-Options: SAMEORIGIN gets a how-to instead of a blank page).
export default function HomeAssistantViewer({ app, visible, frameKey, loading, onLoaded, onClose, onSettings, icon, t, mode, isLight = false }) {
  const [tries, setTries] = useState(0);
  const st = useHaFrame(app, mode, tries, isLight);
  const busy = st.phase === 'checking' || st.phase === 'access' || (st.phase === 'frame' && loading);
  const btn = 'h-11 px-4 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium flex items-center gap-1.5';
  return (
    <div
      data-core-viewer="ha"
      data-ha-phase={st.phase}
      className={`fixed inset-0 z-40 flex-col ${visible ? 'flex animate-app-open' : 'hidden'}`}
      style={{ background: 'var(--base)' }}
      aria-hidden={!visible}
    >
      <div className="relative flex-1">
        {st.phase === 'frame' && (
          <iframe
            key={`${frameKey}-${tries}`}
            src={st.src}
            title="Home Assistant"
            onLoad={onLoaded}
            allow="clipboard-read; clipboard-write; fullscreen; autoplay; geolocation; microphone; camera"
            className="absolute inset-0 w-full h-full border-0"
            style={{ background: 'var(--base)' }}
          />
        )}
        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--base)]">
            <div className="animate-soft-pulse">{icon}</div>
            <div className="text-[14px] text-slate-400">{st.phase === 'access' ? t.haAccessGoing : t.loadingApp.replace('{name}', 'Home Assistant')}</div>
          </div>
        )}
        {(st.phase === 'blocked' || st.phase === 'mixed' || st.phase === 'error') && (
          <div className="absolute inset-0 overflow-y-auto bg-[var(--base)]" data-ha-blocked>
            <div className="max-w-md mx-auto px-6 flex flex-col items-center text-center gap-4" style={{ paddingTop: 'calc(var(--safe-top) + 56px)', paddingBottom: 'calc(var(--safe-bottom) + 96px)' }}>
              {icon}
              <h2 className="text-[20px] font-semibold">
                {st.phase === 'mixed' ? t.haMixedTitle : st.phase === 'blocked' ? t.haBlockedTitle : t[`${st.title}Title`] || t.haRelayOffTitle}
              </h2>
              <p className="text-[14px] text-slate-400 leading-relaxed">
                {st.phase === 'mixed' ? t.haMixed : st.phase === 'blocked' ? t.haBlockedHelp : t[st.title]}
              </p>
              {st.phase === 'error' && st.detail && <p className="text-[12.5px] text-slate-500 break-all" data-ha-detail>{st.detail}</p>}
              {st.phase === 'blocked' && <HaSteps t={t} dark />}
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button onClick={() => setTries((n) => n + 1)} className={btn}>
                  <RotateCw size={15} />
                  {t.haTryAgain}
                </button>
                {st.phase === 'blocked' && st.url && (
                  <a href={st.url} target="_blank" rel="noreferrer" className={btn}>
                    <ExternalLink size={15} />
                    {t.haOpenTab}
                  </a>
                )}
                <button onClick={onSettings} className={btn}>
                  <Settings size={15} />
                  {t.settings}
                </button>
              </div>
            </div>
          </div>
        )}
        <button
          onClick={onClose}
          aria-label={t.backHome}
          data-core-back
          className={`ios-glass-btn ${isLight ? 'ios-glass-light' : ''} absolute right-3 z-10 w-12 h-12 rounded-full flex items-center justify-center transition-transform active:scale-95`}
          style={{ bottom: 'calc(var(--nav-bottom) + 4px)' }}
        >
          <Home size={19} />
        </button>
      </div>
    </div>
  );
}
