// AppManager Pro as a core Home OS app: status (update info) shared by the
// tiles, the Updates widget and the edit sheet; actions go through Home OS's
// server (/api/appmanager/*), which holds the API token.
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpCircle, Check, Loader2, Play, RefreshCw, RotateCw, Square } from 'lucide-react';

let shared = null;
const subs = new Set();
let inflight = null;

export function loadAppManager(fresh = false) {
  if (inflight && !fresh) return inflight;
  inflight = fetch(`/api/appmanager/status${fresh ? '?fresh=1' : ''}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d) {
        shared = d;
        subs.forEach((fn) => fn(d));
      }
      return d;
    })
    .catch(() => shared)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useAppManager() {
  const [st, setSt] = useState(shared);
  useEffect(() => {
    subs.add(setSt);
    if (!shared) loadAppManager();
    const timer = setInterval(() => !document.hidden && loadAppManager(), 5 * 60 * 1000);
    const wake = () => !document.hidden && loadAppManager();
    document.addEventListener('visibilitychange', wake);
    return () => {
      subs.delete(setSt);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  return st;
}

// AppManager entry for a Home OS app (matched by container name).
export const amAppOf = (st, app) => (st?.ok && app?.container ? st.apps.find((a) => a.name === app.container) : null);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs an action; for "update" waits for AppManager's background job.
export async function runAmAction(name, action) {
  const res = await fetch(`/api/appmanager/apps/${encodeURIComponent(name)}/${action}`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  if (action === 'update' && data.id) {
    const started = Date.now();
    while (Date.now() - started < 20 * 60 * 1000) {
      await sleep(3000);
      const j = await fetch(`/api/appmanager/jobs/${encodeURIComponent(data.id)}`).then((r) => r.json()).catch(() => null);
      if (j && j.status && j.status !== 'running') {
        if (j.status !== 'success') throw new Error((j.result && (j.result.message || j.result.error)) || j.error || 'update failed');
        break;
      }
    }
  }
  loadAppManager(true);
  return data;
}

function useAction() {
  const [busy, setBusy] = useState({}); // name → action | 'ok' | 'error:<msg>'
  const run = useCallback(async (name, action) => {
    setBusy((b) => ({ ...b, [name]: action }));
    try {
      await runAmAction(name, action);
      setBusy((b) => ({ ...b, [name]: 'ok' }));
    } catch (e) {
      setBusy((b) => ({ ...b, [name]: `error:${e.message}` }));
    }
    setTimeout(() => setBusy((b) => ({ ...b, [name]: undefined })), 4000);
  }, []);
  return [busy, run];
}

// Home-screen widget: apps with an update, one-tap update.
export function UpdatesWidget({ size, glassClass, surfaceStyle, t, isLight, accent, onOpenManager, iconFor }) {
  const st = useAppManager();
  const [busy, run] = useAction();
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const list = (st?.apps || []).filter((a) => a.hasUpdate);
  const head = (
    <button onClick={() => onOpenManager({ filter: 'updates' })} className="w-full flex items-center gap-1.5 text-[12.5px] font-semibold opacity-80 text-left">
      <ArrowUpCircle size={14} style={{ color: '#38bdf8' }} aria-hidden />
      <span className="truncate flex-1">{t.widget_updates}</span>
      {st?.ok && <span className="tabular-nums" style={{ color: list.length ? '#38bdf8' : undefined }}>{list.length}</span>}
    </button>
  );
  let body;
  if (!st) body = <Loader2 size={16} className={`mt-3 animate-spin ${muted}`} />;
  else if (!st.configured) body = <p className={`mt-2 text-[12.5px] leading-snug ${muted}`}>{t.amNotConfigured}</p>;
  else if (!st.ok) body = <p className="mt-2 text-[12.5px] leading-snug" style={{ color: 'var(--warn)' }}>{st.error}</p>;
  else if (list.length === 0)
    body = (
      <div className="mt-2.5 flex items-center gap-2 text-[13px]">
        <Check size={16} style={{ color: 'var(--ok)' }} />
        <span className={muted}>{t.amAllUpToDate}</span>
      </div>
    );
  else if (size === 'sm' || size === 'xs')
    body = (
      <div className="mt-1.5">
        <div className="font-display text-[34px] font-semibold leading-none tabular-nums" style={{ color: '#38bdf8' }}>
          {list.length}
        </div>
        <div className={`mt-1 text-[12px] leading-snug line-clamp-2 ${muted}`}>{list.map((a) => a.title || a.name).join(', ')}</div>
      </div>
    );
  else
    body = (
      <ul className="mt-2 space-y-1.5">
        {list.slice(0, size === 'lg' ? 8 : 3).map((a) => {
          const b = busy[a.name];
          const err = typeof b === 'string' && b.startsWith('error:') ? b.slice(6) : '';
          return (
            <li key={a.name} className="flex items-center gap-2.5 min-w-0">
              {iconFor(a)}
              <span className="flex-1 min-w-0 leading-tight">
                <span className="block text-[13.5px] font-semibold truncate">{a.title || a.name}</span>
                <span className={`block text-[11.5px] truncate ${err ? '' : muted}`} style={err ? { color: 'var(--bad)' } : undefined}>
                  {err || (a.autoHold ? t.amHeld : [a.version, a.remoteVersion].filter(Boolean).join(' → ') || t.amNewVersion)}
                </span>
              </span>
              {a.canUpdate && (
                <button
                  onClick={() => run(a.name, 'update')}
                  disabled={!!b && !err}
                  className={`h-8 px-3 rounded-full text-[12.5px] font-semibold flex items-center gap-1 shrink-0 ${isLight ? 'glass-pill-light' : 'glass-pill'}`}
                  style={{ color: b === 'ok' ? 'var(--ok)' : accent }}
                >
                  {b === 'update' ? <Loader2 size={13} className="animate-spin" /> : b === 'ok' ? <Check size={13} /> : null}
                  {b === 'update' ? t.amUpdating : b === 'ok' ? t.amUpdated : t.amUpdate}
                </button>
              )}
            </li>
          );
        })}
        {list.length > (size === 'lg' ? 8 : 3) && <li className={`text-[12px] ${muted}`}>+{list.length - (size === 'lg' ? 8 : 3)}</li>}
      </ul>
    );
  return (
    <section className={`${glassClass} h-full p-3.5`} style={surfaceStyle} aria-label={t.widget_updates} data-widget-updates>
      {head}
      {body}
    </section>
  );
}

// Container actions in the Edit app sheet.
export function AppManagerActions({ app, t, isLight, accent, onOpenManager }) {
  const st = useAppManager();
  const [busy, run] = useAction();
  const am = amAppOf(st, app);
  if (!st?.configured || !app.container) return null;
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  if (!st.ok) return <p className="text-[12.5px]" style={{ color: 'var(--warn)' }}>AppManager: {st.error}</p>;
  if (!am) return null;
  const b = busy[am.name];
  const err = typeof b === 'string' && b.startsWith('error:') ? b.slice(6) : '';
  const running = am.status === 'running';
  const btn = `h-10 r-control flex items-center justify-center gap-1.5 text-[13.5px] font-semibold disabled:opacity-40 ${isLight ? 'glass-pill-light' : 'glass-pill'}`;
  const actions = [
    running ? { id: 'stop', Icon: Square, label: t.amStop } : { id: 'start', Icon: Play, label: t.amStart },
    { id: 'restart', Icon: RotateCw, label: t.amRestart, disabled: !running },
    am.hasUpdate && am.canUpdate ? { id: 'update', Icon: ArrowUpCircle, label: t.amUpdate } : { id: 'check', Icon: RefreshCw, label: t.amCheck },
  ];
  return (
    <div className="space-y-2" data-am-actions>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[13px] ${muted}`}>
          AppManager · {am.version || '—'}
          {am.hasUpdate && <span style={{ color: '#38bdf8' }}> → {am.remoteVersion || t.amNewVersion}</span>}
        </span>
        <button type="button" onClick={() => onOpenManager({ app: am.name })} className="text-[13px] font-medium" style={{ color: accent }}>
          {t.amOpen}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {actions.map((a) => (
          <button key={a.id} type="button" onClick={() => run(am.name, a.id)} disabled={a.disabled || (!!b && !err && b !== 'ok')} className={btn} style={{ color: a.id === 'update' ? '#38bdf8' : a.id === 'stop' ? 'var(--bad)' : accent }}>
            {b === a.id ? <Loader2 size={15} className="animate-spin" /> : <a.Icon size={15} />}
            <span className={isLight ? 'text-slate-800' : 'text-slate-100'}>{a.label}</span>
          </button>
        ))}
      </div>
      {(err || b === 'ok') && (
        <p className="text-[12.5px]" style={{ color: err ? 'var(--bad)' : 'var(--ok)' }}>
          {err || t.amDone}
        </p>
      )}
    </div>
  );
}
