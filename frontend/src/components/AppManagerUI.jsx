// AppManager Pro as a core Home OS app: status (update info) shared by the
// tiles, the Updates widget and the edit sheet; actions go through Home OS's
// server (/api/appmanager/*), which holds the API token.
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpCircle, Check, Loader2, Play, RefreshCw, RotateCw, Square, X } from 'lucide-react';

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

export const getAppManagerStatus = () => shared;

// Waits for an AppManager update job. AppManager does the safe part (backup of the image,
// compose file and config, pull, recreate, health check, automatic rollback); Home OS only
// starts the job and follows it. onProgress({ stage, percent }) gets the progress bar values.
// The app being updated may be Home OS or AppManager itself: while one of them restarts the
// requests fail or the job is gone (AppManager keeps jobs in memory), so the result is then
// read from AppManager's app list (new version = done, same version = rolled back).
async function followUpdate(name, jobId, onProgress) {
  const before = (shared?.apps || []).find((a) => a.name === name);
  const started = Date.now();
  let pct = 3;
  let stage = 'start';
  const report = (st, p) => {
    stage = st || stage;
    if (p != null) pct = Math.max(pct, Math.min(99, p));
    onProgress?.({ stage, percent: pct });
  };
  const settledByStatus = async () => {
    const st = await loadAppManager(true).catch(() => null);
    if (!st?.ok) return null;
    const a = st.apps.find((x) => x.name === name);
    if (!a) return null;
    if (!a.hasUpdate || (before && a.version && a.version !== before.version)) return { ok: true };
    return { ok: false, error: 'rolledBack' };
  };
  let gone = 0;
  let selfWait = false;
  while (Date.now() - started < 25 * 60 * 1000) {
    await sleep(2500);
    if (selfWait) {
      // AppManager restarts itself through its helper container.
      report('self', pct + 2);
      if (Date.now() - started > 15 * 1000) {
        const r = await settledByStatus();
        if (r && (r.ok || Date.now() - started > 4 * 60 * 1000)) return r;
      }
      continue;
    }
    let res = null;
    let j = null;
    try {
      res = await fetch(`/api/appmanager/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' });
      j = await res.json().catch(() => null);
    } catch {
      res = null;
    }
    if (!res || res.status >= 500 || (res.ok && !j)) {
      // Home OS or AppManager is restarting (it may be the app being updated).
      report('restart', pct + 1);
      continue;
    }
    if (res.status === 404 || (j && /not found/i.test(j.error || ''))) {
      gone += 1;
      report('restart', pct + 1);
      if (gone >= 2) {
        const r = await settledByStatus();
        if (r) return r;
      }
      continue;
    }
    if (!res.ok) return { ok: false, error: j?.error || `HTTP ${res.status}` };
    gone = 0;
    if (j.progress) report(j.progress.stage, j.progress.percent);
    if (j.status === 'running') continue;
    if (j.status === 'success') {
      if (j.result?.self_update) {
        selfWait = true;
        report('self', 55);
        continue;
      }
      return { ok: true };
    }
    const msg = (j.result && (j.result.error || j.result.message)) || j.error || '';
    return { ok: false, error: msg || 'failed', rolledBack: /rolled back/i.test(msg) || j.progress?.stage === 'rollback' };
  }
  return { ok: false, error: 'timeout' };
}

// Runs an action; for "update" waits for AppManager's background job.
export async function runAmAction(name, action, onProgress) {
  const res = await fetch(`/api/appmanager/apps/${encodeURIComponent(name)}/${action}`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  if (action === 'update' && data.id) {
    const r = await followUpdate(name, data.id, onProgress);
    loadAppManager(true);
    if (!r.ok) {
      const e = new Error(r.error);
      e.rolledBack = r.rolledBack || r.error === 'rolledBack';
      throw e;
    }
    return data;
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

// ── Update an app right where it is (no need to open AppManager) ──────────────
// One update per container at a time, shared by the in-app bar and the home-screen sheet,
// so the progress survives closing the sheet or leaving the app.
const upd = { state: {}, progress: {}, subs: new Set() };
const notify = () => upd.subs.forEach((fn) => fn({ ...upd }));
function setUpd(name, v) {
  upd.state = { ...upd.state, [name]: v };
  if (v === undefined || v === 'update') upd.progress = { ...upd.progress, [name]: v === 'update' ? { stage: 'start', percent: 3 } : undefined };
  if (v === 'ok') upd.progress = { ...upd.progress, [name]: { stage: 'done', percent: 100 } };
  notify();
}
export function subscribeUpdates(fn) {
  upd.subs.add(fn);
  return () => upd.subs.delete(fn);
}
export const updateStateOf = (name) => ({ state: upd.state[name], progress: upd.progress[name] });
export function startAppUpdate(name) {
  const cur = upd.state[name];
  if (cur === 'update') return;
  setUpd(name, 'update');
  runAmAction(name, 'update', (p) => {
    upd.progress = { ...upd.progress, [name]: p };
    notify();
  })
    .then(() => setUpd(name, 'ok'))
    .catch((e) => setUpd(name, `error:${e.rolledBack ? 'rolledBack' : e.message}`));
}
export function useAppUpdate(name) {
  const [st, setSt] = useState(upd);
  useEffect(() => subscribeUpdates(setSt), []);
  const v = name ? st.state[name] : undefined;
  return {
    state: v,
    busy: v === 'update',
    ok: v === 'ok',
    error: typeof v === 'string' && v.startsWith('error:') ? v.slice(6) || 'error' : '',
    progress: name ? st.progress[name] : undefined,
    clear: () => setUpd(name, undefined),
  };
}

// Human text for a stage / an error of an update.
export const stageLabel = (t, p) => t[`amStage_${p?.stage || 'start'}`] || t.amUpdating;
export const updateErrorText = (t, err) =>
  err === 'rolledBack' ? t.amRolledBack : err === 'timeout' ? t.amUpdateTimeout : /rolled back/i.test(err) ? `${t.amRolledBack} (${err})` : err;

export function UpdateProgress({ progress, color = '#38bdf8', className = '' }) {
  const pct = progress?.percent;
  return (
    <span className={`block h-[5px] rounded-full overflow-hidden ${className}`} style={{ backgroundColor: 'color-mix(in srgb, currentColor 14%, transparent)' }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} data-update-progress={pct ?? ''}>
      <span className="block h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.max(4, pct ?? 4)}%`, backgroundColor: progress?.stage === 'rollback' ? 'var(--warn)' : color }} />
    </span>
  );
}
const versionLine = (am, t) => [am.version, am.remoteVersion].filter(Boolean).join(' → ') || t.amNewVersion;

// Floating bar inside an opened app: "New version 1.2 → 1.3 · Update · ×".
export function AppUpdateBar({ app, t, accent, isLight, onUpdated, position = 'top', onlyActive = false }) {
  const st = useAppManager();
  const am = amAppOf(st, app);
  const name = am?.name || app?.container;
  const u = useAppUpdate(name);
  const key = am ? `${am.name}@${am.remoteVersion || am.remoteDigest || ''}` : '';
  const [dismissed, setDismissed] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('homeos_upd_dismiss') || '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!u.ok) return undefined;
    onUpdated?.();
    const tm = setTimeout(() => u.clear(), 4000);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [u.ok]);
  const show = u.state || (!onlyActive && am?.hasUpdate && am.canUpdate && !dismissed.includes(key));
  if (!show || !name) return null;
  const dismiss = () => {
    if (u.state) {
      u.clear();
      return;
    }
    const next = [...dismissed, key].slice(-30);
    setDismissed(next);
    try {
      sessionStorage.setItem('homeos_upd_dismiss', JSON.stringify(next));
    } catch {
      // ignore
    }
  };
  const glass = isLight ? 'bg-white/85 text-slate-900 border-slate-900/10' : 'bg-slate-900/80 text-slate-100 border-white/15';
  return (
    <div
      className={`absolute left-1/2 -translate-x-1/2 z-20 w-[min(440px,calc(100%-20px))] flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-full border backdrop-blur-xl shadow-lg shadow-black/30 animate-sheet ${glass}`}
      style={position === 'top' ? { top: 10 } : { bottom: 'calc(var(--nav-bottom, 16px) + 60px)' }}
      role="status"
      data-app-update-bar
    >
      {u.busy ? (
        <Loader2 size={18} className="shrink-0 animate-spin" style={{ color: '#38bdf8' }} />
      ) : u.ok ? (
        <Check size={18} className="shrink-0" style={{ color: 'var(--ok)' }} />
      ) : (
        <ArrowUpCircle size={18} className="shrink-0" style={{ color: u.error ? 'var(--bad)' : '#38bdf8' }} />
      )}
      <span className="flex-1 min-w-0 leading-tight">
        <span className="block text-[13px] font-semibold truncate">
          {u.busy ? t.amUpdating : u.ok ? t.amUpdated : u.error ? t.amUpdateFailed : t.amUpdateAvailable}
        </span>
        <span className="block text-[11.5px] opacity-65 truncate" style={u.error ? { color: 'var(--bad)', opacity: 1 } : undefined}>
          {u.error ? updateErrorText(t, u.error) : u.busy ? `${stageLabel(t, u.progress)} · ${u.progress?.percent ?? 0}%` : am ? versionLine(am, t) : ''}
        </span>
        {u.busy && <UpdateProgress progress={u.progress} className="mt-1" />}
      </span>
      {!u.busy && !u.ok && (
        <button
          type="button"
          onClick={() => startAppUpdate(name)}
          className="h-8 px-3.5 rounded-full text-[13px] font-semibold text-white shrink-0"
          style={{ backgroundColor: accent }}
          data-app-update-go
        >
          {u.error ? t.amRetry : t.amUpdate}
        </button>
      )}
      {!u.busy && (
        <button type="button" onClick={dismiss} aria-label={t.closeApp} className="w-8 h-8 rounded-full flex items-center justify-center opacity-60 shrink-0">
          <X size={16} />
        </button>
      )}
    </div>
  );
}

// Sheet opened from the blue update dot on a home-screen icon.
export function AppUpdateSheet({ app, icon, label, t, accent, isLight, onClose, onOpenManager }) {
  const st = useAppManager();
  const am = amAppOf(st, app);
  const name = am?.name || app?.container;
  const u = useAppUpdate(name);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const muted = isLight ? 'text-slate-500' : 'text-slate-400';
  const pill = isLight ? 'glass-pill-light' : 'glass-pill';
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`${t.amUpdate} ${label}`}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet w-full max-w-sm r-sheet border p-5 shadow-2xl ${isLight ? 'bg-white text-slate-900 border-slate-900/10' : 'bg-[#151a2a] text-slate-100 border-white/10'}`}
        style={{ marginBottom: 'var(--safe-bottom)' }}
        data-app-update-sheet
      >
        <div className="flex items-center gap-3.5">
          <span className="shrink-0">{icon}</span>
          <div className="flex-1 min-w-0">
            <div className="text-[17px] font-semibold truncate">{label}</div>
            <div className={`text-[13px] tabular-nums truncate ${muted}`}>{am ? versionLine(am, t) : '—'}</div>
          </div>
          <button onClick={onClose} aria-label={t.closeApp} className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isLight ? 'bg-slate-900/5' : 'bg-white/10'}`}>
            <X size={16} />
          </button>
        </div>
        {am?.autoHold && !u.state && <p className={`mt-3 text-[12.5px] leading-snug ${muted}`}>{t.amHeldManual}</p>}
        {(u.state || !am?.hasUpdate) && (
          <div className="mt-3" data-update-status>
            <p className="text-[13px] flex items-center gap-2" style={{ color: u.error ? 'var(--bad)' : u.ok || !am?.hasUpdate ? 'var(--ok)' : undefined }}>
              {u.busy ? <Loader2 size={15} className="animate-spin shrink-0" /> : u.error ? null : <Check size={15} className="shrink-0" />}
              <span className="flex-1">{u.busy ? stageLabel(t, u.progress) : u.error ? updateErrorText(t, u.error) : u.ok ? t.amUpdated : t.amAllUpToDate}</span>
              {u.busy && <span className="tabular-nums opacity-70">{u.progress?.percent ?? 0}%</span>}
            </p>
            {u.busy && (
              <>
                <UpdateProgress progress={u.progress} className="mt-2" />
                <p className={`mt-2 text-[12px] leading-snug ${muted}`}>{t.amSafeNote}</p>
              </>
            )}
          </div>
        )}
        <div className="mt-4 grid gap-2">
          {am?.hasUpdate && am.canUpdate && !u.ok && (
            <button
              type="button"
              disabled={u.busy}
              onClick={() => startAppUpdate(name)}
              className="hos-btn-primary h-11 rounded-full text-[15px] font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-60"
              style={{ backgroundColor: accent }}
              data-app-update-go
            >
              {u.busy ? <Loader2 size={17} className="animate-spin" /> : <ArrowUpCircle size={17} />}
              {u.busy ? t.amUpdating : u.error ? t.amRetry : t.amUpdate}
            </button>
          )}
          {am && (
            <button type="button" onClick={() => onOpenManager({ app: am.name })} className={`h-11 rounded-full text-[14px] font-semibold ${pill}`} style={{ color: accent }}>
              {t.amOpen}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
