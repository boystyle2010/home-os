import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Home, Loader2, RotateCw, Settings } from 'lucide-react';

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

// Home Assistant as a core app: full screen inside Home OS, no Home OS bar. Home Assistant
// opens on its own address (its frontend routes by location.pathname, so it can't live under
// /proxy/{id}/); it pads the status bar itself like in its own PWA. Before the frame is shown
// the server checks the address, so a Home Assistant that forbids framing (its default
// X-Frame-Options: SAMEORIGIN) gets a short how-to instead of a blank page.
export default function HomeAssistantViewer({ app, visible, frameKey, loading, onLoaded, onClose, onSettings, icon, t }) {
  const [check, setCheck] = useState(null); // null = checking
  const [tries, setTries] = useState(0);
  const url = app.localUrl;
  useEffect(() => {
    let alive = true;
    setCheck(null);
    checkHomeAssistant(url).then((d) => alive && setCheck(d));
    return () => {
      alive = false;
    };
  }, [url, tries]);
  const mixed = haMixedContent(url);
  // Unreachable from the server does not mean unreachable from the phone (a web address
  // through a tunnel, split DNS): only a clear "framing forbidden" or mixed content stops us.
  const blocked = mixed || (check && check.homeAssistant && check.frameBlocked);
  const ready = check !== null && !blocked;
  return (
    <div
      data-core-viewer="ha"
      className={`fixed inset-0 z-40 flex-col ${visible ? 'flex animate-app-open' : 'hidden'}`}
      style={{ background: 'var(--base)' }}
      aria-hidden={!visible}
    >
      <div className="relative flex-1">
        {ready && (
          <iframe
            key={frameKey}
            src={url}
            title="Home Assistant"
            onLoad={onLoaded}
            allow="clipboard-read; clipboard-write; fullscreen; autoplay; geolocation; microphone; camera"
            className="absolute inset-0 w-full h-full border-0"
            style={{ background: 'var(--base)' }}
          />
        )}
        {(check === null || (ready && loading)) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[var(--base)]">
            <div className="animate-soft-pulse">{icon}</div>
            <div className="text-[14px] text-slate-400">{t.loadingApp.replace('{name}', 'Home Assistant')}</div>
          </div>
        )}
        {blocked && (
          <div className="absolute inset-0 overflow-y-auto bg-[var(--base)]" data-ha-blocked>
            <div className="max-w-md mx-auto px-6 flex flex-col items-center text-center gap-4" style={{ paddingTop: 'calc(var(--safe-top) + 56px)', paddingBottom: 'calc(var(--safe-bottom) + 96px)' }}>
              {icon}
              <h2 className="text-[20px] font-semibold">{mixed ? t.haMixedTitle : t.haBlockedTitle}</h2>
              <p className="text-[14px] text-slate-400 leading-relaxed">{mixed ? t.haMixed : t.haBlockedHelp}</p>
              {!mixed && <HaSteps t={t} dark />}
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button onClick={() => setTries((n) => n + 1)} className="h-11 px-4 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium flex items-center gap-1.5">
                  {check === null ? <Loader2 size={15} className="animate-spin" /> : <RotateCw size={15} />}
                  {t.haTryAgain}
                </button>
                <a href={url} target="_blank" rel="noreferrer" className="h-11 px-4 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium flex items-center gap-1.5">
                  <ExternalLink size={15} />
                  {t.haOpenTab}
                </a>
                <button onClick={onSettings} className="h-11 px-4 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium flex items-center gap-1.5">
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
          className="absolute left-3 z-10 w-11 h-11 rounded-full border border-white/20 bg-slate-900/70 backdrop-blur-xl flex items-center justify-center text-white shadow-lg shadow-black/40"
          style={{ bottom: 'calc(var(--nav-bottom) + 4px)' }}
        >
          <Home size={19} />
        </button>
      </div>
    </div>
  );
}
