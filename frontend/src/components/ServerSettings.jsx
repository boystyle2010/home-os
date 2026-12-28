import { useEffect, useState } from 'react';
import { BellRing, Check, Loader2, Pencil, Plus, Power, Send, Trash2 } from 'lucide-react';
import { loadAppManager } from './AppManagerUI';
import { fmtBytes, loadOmniDrive } from './OmniDriveUI';
import { Switch } from './AccountSettings';
import { DrivePassword } from './BackupSettings';
import FilesPicker from './FilesPicker';
import { HaSteps, checkHomeAssistant, haLogins, haMixedContent, haRelayLanDefault } from './HomeAssistantUI';

// Server-side settings (stored by the backend, saved immediately — not part of
// the UI draft / Save bar): LAN IP, notifications, Wake-on-LAN, AppManager.
export function useServerConfig() {
  const [conf, setConf] = useState(null);
  const [envLanIp, setEnvLanIp] = useState('');
  useEffect(() => {
    fetch('/api/server/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setConf(d.config);
          setEnvLanIp(d.envLanIp || '');
        }
      })
      .catch(() => {});
  }, []);
  const save = async (next) => {
    try {
      const res = await fetch('/api/server/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const d = await res.json();
      if (!res.ok) return { ok: false, error: d.error };
      setConf(d.config);
      return { ok: true };
    } catch {
      return { ok: false, error: null };
    }
  };
  return { conf, setConf, envLanIp, save };
}

const ipLike = /^\d{1,3}(\.\d{1,3}){3}$/;

function useStyles(isLight) {
  return {
    card: `liquid-glass border p-4 space-y-3 ${
      isLight ? 'bg-white border-slate-900/8 text-slate-900' : 'bg-white/[0.05] border-white/[0.07] text-slate-100'
    }`,
    field: `w-full px-3.5 py-3 r-control border outline-none text-[16px] ${
      isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/15'
    }`,
    muted: isLight ? 'text-slate-500' : 'text-slate-400',
    ghost: 'hos-btn-ghost h-10 px-4 r-control text-[14px] font-medium flex items-center gap-1.5 disabled:opacity-50',
  };
}

function SaveRow({ onSave, state, accent, t, extra }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={onSave}
        disabled={state.busy}
        className="hos-btn-primary h-11 px-6 r-control text-[15px] font-semibold text-white disabled:opacity-60 flex items-center gap-1.5"
        style={{ backgroundColor: accent }}
      >
        {state.busy && <Loader2 size={16} className="animate-spin" />}
        {t.save}
      </button>
      {extra}
      {state.msg && (
        <span
          className="text-[13px] font-medium flex items-center gap-1"
          style={{ color: state.ok ? 'var(--ok)' : 'var(--bad)' }}
        >
          {state.ok && <Check size={14} strokeWidth={3} />}
          {state.msg}
        </span>
      )}
    </div>
  );
}

function useSaver(server, t) {
  const [state, setState] = useState({ busy: false, msg: '', ok: false });
  const run = async (next, after) => {
    setState({ busy: true, msg: '', ok: false });
    const r = await server.save(next);
    setState({ busy: false, ok: r.ok, msg: r.ok ? t.savedShort : r.error || t.saveFailed });
    if (r.ok && after) after();
  };
  return [state, run];
}

export function LanIpCard({ server, accent, isLight, t, onSaved }) {
  const s = useStyles(isLight);
  const [value, setValue] = useState('');
  const [state, run] = useSaver(server, t);
  useEffect(() => {
    if (server.conf) setValue(server.conf.lanIp || '');
  }, [server.conf]);
  if (!server.conf) return null;
  const host = window.location.hostname;
  return (
    <div className={s.card}>
      <div>
        <div className="text-[15px] font-medium">{t.lanIpTitle}</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.lanIpHelp}</p>
      </div>
      <input
        className={s.field}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={server.envLanIp || host}
        inputMode="decimal"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={t.lanIpTitle}
      />
      <p className={`text-[12.5px] ${s.muted}`}>
        {server.envLanIp ? t.lanIpEnv.replace('{ip}', server.envLanIp) : t.lanIpNoEnv}
      </p>
      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() => run({ ...server.conf, lanIp: value }, onSaved)}
        extra={
          ipLike.test(host) && host !== value ? (
            <button className={s.ghost} onClick={() => setValue(host)}>
              {t.lanIpUseCurrent.replace('{ip}', host)}
            </button>
          ) : null
        }
      />
    </div>
  );
}

export function AppManagerCard({ server, accent, isLight, t }) {
  const s = useStyles(isLight);
  const [value, setValue] = useState('');
  const [token, setToken] = useState('');
  const [ssoCode, setSsoCode] = useState('');
  const [state, run] = useSaver(server, t);
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const d = await loadAppManager(true);
    setStatus(d);
    setChecking(false);
  };
  useEffect(() => {
    if (server.conf) setValue(server.conf.appManagerUrl || '');
  }, [server.conf]);
  useEffect(() => {
    if (server.conf?.appManagerTokenSet) check();
  }, [server.conf?.appManagerTokenSet]);
  if (!server.conf) return null;
  const tokenSet = server.conf.appManagerTokenSet;
  return (
    <div className={s.card} data-am-card>
      <div>
        <div className="text-[15px] font-medium">AppManager Pro</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.appManagerHelp}</p>
      </div>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.amAddress}</span>
        <input
          className={s.field}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={status?.url || `http://${window.location.hostname}:8098`}
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={t.amAddress}
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.amAddressHelp}</span>
      </label>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.amToken}</span>
        <input
          className={s.field}
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={tokenSet ? t.amTokenSaved : 'amp_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.amToken}
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.amTokenHelp}</span>
      </label>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.amSsoCode}</span>
        <input
          className={s.field}
          type="password"
          value={ssoCode}
          onChange={(e) => setSsoCode(e.target.value)}
          placeholder={server.conf.appManagerSsoCodeSet ? t.amSsoCodeSaved : 'hos_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.amSsoCode}
          data-am-sso
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.amSsoCodeHelp}</span>
      </label>
      {status && (status.configured || tokenSet) && (
        <p className="text-[13px] leading-snug" style={{ color: status.ok ? 'var(--ok)' : 'var(--warn)' }} data-am-status>
          {status.ok ? t.amConnected.replace('{v}', status.version || '?').replace('{n}', status.apps.length).replace('{u}', status.updates) : status.error}
        </p>
      )}
      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() =>
          run({ ...server.conf, appManagerUrl: value, appManagerToken: token, appManagerSsoCode: ssoCode }, () => {
            setToken('');
            setSsoCode('');
            check();
          })
        }
        extra={
          <>
            {tokenSet && (
              <button className={s.ghost} onClick={check} disabled={checking}>
                {checking && <Loader2 size={14} className="animate-spin" />}
                {t.amTest}
              </button>
            )}
            {tokenSet && (
              <button
                className={s.ghost}
                style={{ color: 'var(--bad)' }}
                onClick={() => run({ ...server.conf, appManagerUrl: value, clearAppManagerToken: true }, () => setStatus(null))}
              >
                {t.amRemoveToken}
              </button>
            )}
            {server.conf.appManagerSsoCodeSet && (
              <button className={s.ghost} style={{ color: 'var(--bad)' }} onClick={() => run({ ...server.conf, appManagerUrl: value, clearAppManagerSsoCode: true })}>
                {t.amRemoveSso}
              </button>
            )}
          </>
        }
      />
    </div>
  );
}

export function OmniDriveCard({ server, accent, isLight, t }) {
  const s = useStyles(isLight);
  const [value, setValue] = useState('');
  const [token, setToken] = useState('');
  const [ssoCode, setSsoCode] = useState('');
  const [state, run] = useSaver(server, t);
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const d = await loadOmniDrive(true);
    setStatus(d);
    setChecking(false);
  };
  useEffect(() => {
    if (server.conf) setValue(server.conf.omniDriveUrl || '');
  }, [server.conf]);
  useEffect(() => {
    if (server.conf?.omniDriveTokenSet) check();
  }, [server.conf?.omniDriveTokenSet]);
  if (!server.conf) return null;
  const tokenSet = server.conf.omniDriveTokenSet;
  return (
    <div className={s.card} data-od-card>
      <div>
        <div className="text-[15px] font-medium">OmniDrive Pro</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.omniDriveHelp}</p>
      </div>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.amAddress}</span>
        <input
          className={s.field}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={status?.url || `http://${window.location.hostname}:8090`}
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={t.amAddress}
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.odAddressHelp}</span>
      </label>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.amToken}</span>
        <input
          className={s.field}
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={tokenSet ? t.amTokenSaved : 'odp_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.amToken}
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.odTokenHelp}</span>
      </label>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.odSsoCode}</span>
        <input
          className={s.field}
          type="password"
          value={ssoCode}
          onChange={(e) => setSsoCode(e.target.value)}
          placeholder={server.conf.omniDriveSsoCodeSet ? t.amSsoCodeSaved : 'hos_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.odSsoCode}
          data-od-sso
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.odSsoCodeHelp}</span>
      </label>
      {status && (status.configured || tokenSet) && (
        <p className="text-[13px] leading-snug" style={{ color: status.ok ? 'var(--ok)' : 'var(--warn)' }} data-od-status>
          {status.ok ? t.odConnected.replace('{v}', status.version || '?').replace('{used}', fmtBytes(status.used, t.langCode)).replace('{total}', fmtBytes(status.total, t.langCode)) : status.error}
        </p>
      )}
      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() =>
          run({ ...server.conf, omniDriveUrl: value, omniDriveToken: token, omniDriveSsoCode: ssoCode }, () => {
            setToken('');
            setSsoCode('');
            check();
          })
        }
        extra={
          <>
            {tokenSet && (
              <button className={s.ghost} onClick={check} disabled={checking}>
                {checking && <Loader2 size={14} className="animate-spin" />}
                {t.amTest}
              </button>
            )}
            {tokenSet && (
              <button
                className={s.ghost}
                style={{ color: 'var(--bad)' }}
                onClick={() => run({ ...server.conf, omniDriveUrl: value, clearOmniDriveToken: true }, () => setStatus(null))}
              >
                {t.amRemoveToken}
              </button>
            )}
            {server.conf.omniDriveSsoCodeSet && (
              <button className={s.ghost} style={{ color: 'var(--bad)' }} onClick={() => run({ ...server.conf, omniDriveUrl: value, clearOmniDriveSsoCode: true })}>
                {t.amRemoveSso}
              </button>
            )}
          </>
        }
      />
    </div>
  );
}

// Ubuntu Update (core "system" app): only the "Sign-in from Home OS" code; Home OS finds
// the container itself (name / image or label homeos.core: system) and opens it through
// the proxy with a one-time signed ticket.
export function UbuntuUpdateCard({ server, accent, isLight, t }) {
  const s = useStyles(isLight);
  const [ssoCode, setSsoCode] = useState('');
  const [state, run] = useSaver(server, t);
  if (!server.conf) return null;
  const set = server.conf.ubuntuUpdateSsoCodeSet;
  return (
    <div className={s.card} data-uu-card>
      <div>
        <div className="text-[15px] font-medium">Ubuntu Update</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.uuHelp}</p>
      </div>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.uuSsoCode}</span>
        <input
          className={s.field}
          type="password"
          value={ssoCode}
          onChange={(e) => setSsoCode(e.target.value)}
          placeholder={set ? t.amSsoCodeSaved : 'hos_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.uuSsoCode}
          data-uu-sso
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.uuSsoCodeHelp}</span>
      </label>
      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() => run({ ...server.conf, ubuntuUpdateSsoCode: ssoCode }, () => setSsoCode(''))}
        extra={
          set && (
            <button className={s.ghost} style={{ color: 'var(--bad)' }} onClick={() => run({ ...server.conf, clearUbuntuUpdateSsoCode: true })}>
              {t.amRemoveSso}
            </button>
          )
        }
      />
    </div>
  );
}

// Backup Manager Pro (core "backup" app): only the "Sign-in from Home OS" code; Home OS finds
// the container itself (name / image or label homeos.core: backup) and opens it through
// the proxy with a one-time signed ticket.
export function BackupManagerCard({ server, accent, isLight, t }) {
  const s = useStyles(isLight);
  const [ssoCode, setSsoCode] = useState('');
  const [state, run] = useSaver(server, t);
  if (!server.conf) return null;
  const set = server.conf.backupManagerSsoCodeSet;
  return (
    <div className={s.card} data-bm-card>
      <div>
        <div className="text-[15px] font-medium">Backup Manager Pro</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.bmHelp}</p>
      </div>
      <label className="block">
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.bmSsoCode}</span>
        <input
          className={s.field}
          type="password"
          value={ssoCode}
          onChange={(e) => setSsoCode(e.target.value)}
          placeholder={set ? t.amSsoCodeSaved : 'hos_…'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={t.bmSsoCode}
          data-bm-sso
        />
        <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{t.bmSsoCodeHelp}</span>
      </label>
      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() => run({ ...server.conf, backupManagerSsoCode: ssoCode }, () => setSsoCode(''))}
        extra={
          set && (
            <button className={s.ghost} style={{ color: 'var(--bad)' }} onClick={() => run({ ...server.conf, clearBackupManagerSsoCode: true })}>
              {t.amRemoveSso}
            </button>
          )
        }
      />
    </div>
  );
}

// Home OS settings backups saved into an OmniDrive folder (signed with the sign-in code; the
// read-only API token can never write). Folder and the daily switch save at once.
export function OmniDriveBackupCard({ server, accent, isLight, t, Toggle }) {
  const s = useStyles(isLight);
  const [state, run] = useSaver(server, t);
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    fetch('/api/omnidrive/backup')
      .then((r) => (r.ok ? r.json() : null))
      .then(setLast)
      .catch(() => {});
  }, []);
  if (!server.conf) return null;
  const bk = server.conf.omniDriveBackup || { folder: '', auto: false };
  const ready = server.conf.omniDriveSsoCodeSet && server.conf.omniDriveTokenSet;
  const save = (next) => run({ ...server.conf, omniDriveBackup: { ...bk, ...next } });
  const backupNow = async () => {
    setBusy(true);
    const r = await fetch('/api/omnidrive/backup', { method: 'POST' }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    setLast(d || { error: t.saveFailed });
    setBusy(false);
  };
  const when = (ms) => new Date(ms).toLocaleString(t.langCode === 'vi' ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <div className={s.card} data-od-backup>
      <div>
        <div className="text-[15px] font-medium">{t.odBackupTitle}</div>
        <p className={`text-[13px] mt-0.5 ${s.muted}`}>{t.odBackupHelp}</p>
      </div>
      <div>
        <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.odBackupFolder}</span>
        <div className="flex items-center gap-2">
          <div className={`${s.field} truncate`} data-od-backup-folder>
            {bk.folder || <span className={s.muted}>{t.odBackupNone}</span>}
          </div>
          <button className={`${s.ghost} shrink-0`} onClick={() => setPicking(true)} disabled={!server.conf.omniDriveTokenSet}>
            {t.odBackupChoose}
          </button>
        </div>
      </div>
      {Toggle && bk.folder && (
        <Toggle label={t.odBackupAuto} checked={!!bk.auto} onToggle={() => save({ auto: !bk.auto })} />
      )}
      <DrivePassword server={server} t={t} accent={accent} isLight={isLight} />
      {last && (last.at || last.error) ? (
        <p className="text-[13px] leading-snug" style={{ color: last.ok ? 'var(--ok)' : 'var(--warn)' }} data-od-backup-status>
          {last.ok
            ? `${t.odBackupDone.replace('{file}', last.file)} · ${when(last.at)}`
            : `${t.odBackupFailed.replace('{error}', last.error)}${last.lastOk ? ` · ${t.odBackupLast.replace('{time}', when(last.lastOk))}` : ''}`}
        </p>
      ) : null}
      {state.msg && !state.ok && (
        <p className="text-[13px]" style={{ color: 'var(--bad)' }}>
          {state.msg}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="hos-btn-primary h-10 px-4 r-control text-[14px] font-semibold text-white flex items-center gap-1.5 disabled:opacity-40"
          style={{ backgroundColor: accent }}
          onClick={backupNow}
          disabled={busy || !bk.folder || !ready}
          data-od-backup-now
        >
          {busy && <Loader2 size={14} className="animate-spin" />}
          {t.odBackupNow}
        </button>
      </div>
      {picking && (
        <FilesPicker
          mode="folder"
          start={bk.folder || '/'}
          onPick={(folder) => {
            setPicking(false);
            return save({ folder });
          }}
          onClose={() => setPicking(false)}
          t={t}
          isLight={isLight}
          accent={accent}
        />
      )}
    </div>
  );
}

// Web Push on this device: Clock timers and Calendar reminders shown by the browser / Home Screen
// web app itself (no Bark needed). The server keeps the devices; this page turns this one on or off.
const b64ToBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const swReady = () =>
  Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('no service worker')), 8000))]);
function deviceName() {
  const ua = navigator.userAgent;
  const dev = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const standalone = window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches;
  return [dev, standalone ? 'Home Screen' : br].filter(Boolean).join(' · ') || 'Browser';
}

// help: an account that is not an administrator does not see the household switches.
export function WebPushCard({ accent, isLight, t, help = t.webPushHelp }) {
  const s = useStyles(isLight);
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches;
  const [st, setSt] = useState({ loading: true, on: false, devices: [], key: '', endpoint: '' });
  const [edit, setEdit] = useState(null); // { endpoint, name } while a device is renamed
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({ text: '', ok: false });

  const load = async () => {
    try {
      const res = await fetch('/api/webpush');
      const d = await res.json();
      let endpoint = '';
      if (supported && window.isSecureContext) {
        const reg = await swReady().catch(() => null);
        const sub = reg && (await reg.pushManager.getSubscription());
        endpoint = sub ? sub.endpoint : '';
      }
      const devices = d.devices || [];
      setSt({ loading: false, on: !!endpoint && devices.some((x) => x.endpoint === endpoint), devices, key: d.publicKey, endpoint });
    } catch {
      setSt((p) => ({ ...p, loading: false }));
    }
  };
  useEffect(() => {
    load();
  }, []);

  const post = (path, body) =>
    fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || t.saveFailed);
      return d;
    });

  const enable = async () => {
    setBusy('on');
    setMsg({ text: '', ok: false });
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error(t.webPushDenied);
      const reg = await swReady();
      let sub = await reg.pushManager.getSubscription();
      const key = b64ToBytes(st.key);
      const same = sub?.options?.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).every((v, i) => v === key[i]);
      if (sub && !same) {
        await sub.unsubscribe();
        sub = null;
      }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const j = sub.toJSON();
      await post('/api/webpush/subscribe', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, name: deviceName() });
      setMsg({ text: t.webPushOnDone, ok: true });
    } catch (e) {
      setMsg({ text: e.message || t.saveFailed, ok: false });
    }
    setBusy('');
    load();
  };
  const disable = async () => {
    setBusy('off');
    try {
      await post('/api/webpush/unsubscribe', { endpoint: st.endpoint });
      const reg = await swReady().catch(() => null);
      const sub = reg && (await reg.pushManager.getSubscription());
      if (sub) await sub.unsubscribe();
      setMsg({ text: '', ok: false });
    } catch (e) {
      setMsg({ text: e.message, ok: false });
    }
    setBusy('');
    load();
  };
  const test = async () => {
    setBusy('test');
    try {
      await post('/api/webpush/test', { endpoint: st.endpoint });
      setMsg({ text: t.webPushSent, ok: true });
    } catch (e) {
      setMsg({ text: e.message, ok: false });
    }
    setBusy('');
  };

  // One change of one of this account's devices; the list is read again either way.
  const change = async (endpoint, patch) => {
    setBusy('change');
    setMsg({ text: '', ok: false });
    setSt((p) => ({ ...p, devices: p.devices.map((d) => (d.endpoint === endpoint ? { ...d, ...patch } : d)) }));
    try {
      await post('/api/webpush/device', { endpoint, ...patch });
    } catch (e) {
      setMsg({ text: e.message, ok: false });
    }
    setBusy('');
    load();
  };
  const rename = (e) => {
    e.preventDefault();
    const name = edit.name.trim();
    const { endpoint } = edit;
    setEdit(null);
    if (name) change(endpoint, { name });
  };
  const mine = st.on ? st.devices.find((d) => d.endpoint === st.endpoint) : null;
  const inset = `r-tile overflow-hidden divide-y ${isLight ? 'bg-slate-900/[0.035] divide-slate-900/[0.06]' : 'bg-white/[0.045] divide-white/[0.06]'}`;

  let note = '';
  if (!window.isSecureContext) note = t.webPushHttps;
  else if (ios && !standalone) note = t.webPushIos;
  else if (!supported) note = t.webPushUnsupported;
  else if (Notification.permission === 'denied') note = t.webPushDenied;

  return (
    <div className={s.card} data-webpush>
      <div className="flex items-center gap-3">
        <span className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 text-white" style={{ backgroundColor: accent }}>
          <BellRing size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium">{t.webPushTitle}</div>
          <div className={`text-[12.5px] ${s.muted}`}>
            {st.loading ? '…' : st.on ? t.webPushOn : t.off}
            {st.devices.length > 0 ? ` · ${t.webPushDevices.replace('{n}', st.devices.length)}` : ''}
          </div>
        </div>
      </div>
      <p className={`text-[13px] ${s.muted}`}>{help}</p>
      {note && !st.on && <p className="text-[13px] font-medium" style={{ color: 'var(--warn, #f59e0b)' }}>{note}</p>}
      {mine && (
        <div className={inset} data-webpush-kinds>
          {[['timers', t.webPushTimers], ['events', t.webPushEvents]].map(([k, label]) => (
            <div key={k} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-[15px] font-medium">{label}</span>
              <Switch ui={{ accent }} checked={mine[k]} disabled={!!busy} label={label} onChange={(on) => change(st.endpoint, { [k]: on })} />
            </div>
          ))}
        </div>
      )}
      {st.devices.length > 0 && (
        <div className={inset} data-webpush-devices>
          {st.devices.map((d) =>
            edit?.endpoint === d.endpoint ? (
              <form key={d.endpoint} onSubmit={rename} className="p-2.5 flex items-center gap-2">
                <input className={s.field} value={edit.name} maxLength={40} autoFocus aria-label={t.webPushRename}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEdit(null)} />
                <button type="submit" className={s.ghost} disabled={!edit.name.trim()} aria-label={t.save}><Check size={16} /></button>
              </form>
            ) : (
              <div key={d.endpoint} className="pl-3.5 pr-1 py-1 flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium truncate">{d.name || t.webPushUnnamed}</span>
                  <span className={`block text-[12.5px] ${s.muted}`}>
                    {[d.endpoint === st.endpoint && t.webPushThis, [d.timers && t.webPushTimers, d.events && t.webPushEvents].filter(Boolean).join(', ') || t.webPushNothing].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <button type="button" disabled={!!busy} aria-label={`${t.webPushRename}: ${d.name}`} onClick={() => setEdit({ endpoint: d.endpoint, name: d.name })}
                  className={`w-11 h-11 shrink-0 grid place-items-center ${s.muted}`}>
                  <Pencil size={16} />
                </button>
              </div>
            ),
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {st.on ? (
          <>
            <button className={s.ghost} onClick={test} disabled={!!busy} data-webpush-test>
              {busy === 'test' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {t.notifyTest}
            </button>
            <button className={s.ghost} onClick={disable} disabled={!!busy}>
              {busy === 'off' && <Loader2 size={15} className="animate-spin" />}
              {t.webPushDisable}
            </button>
          </>
        ) : (
          <button
            className="hos-btn-primary h-10 px-4 r-control text-[14px] font-semibold text-white flex items-center gap-1.5 disabled:opacity-40"
            style={{ backgroundColor: accent }}
            onClick={enable}
            disabled={!!busy || st.loading || !!note || !st.key}
            data-webpush-on
          >
            {busy === 'on' && <Loader2 size={15} className="animate-spin" />}
            {t.webPushEnable}
          </button>
        )}
      </div>
      {msg.text && (
        <p className="text-[13px] font-medium" style={{ color: msg.ok ? 'var(--ok)' : 'var(--bad)' }}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

export function NotificationsPage({ server, accent, isLight, t, Toggle }) {
  const s = useStyles(isLight);
  const [n, setN] = useState(null);
  const [state, run] = useSaver(server, t);
  const [test, setTest] = useState({ busy: false, msg: '', ok: false });
  useEffect(() => {
    if (server.conf) setN(server.conf.notify);
  }, [server.conf]);
  if (!n) return null;
  const set = (patch) => setN((p) => ({ ...p, ...patch }));

  const sendTest = async () => {
    setTest({ busy: true, msg: '', ok: false });
    try {
      const res = await fetch('/api/notify/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(n),
      });
      const d = await res.json().catch(() => ({}));
      setTest({ busy: false, ok: res.ok, msg: res.ok ? t.notifyTestSent : d.error || t.saveFailed });
    } catch {
      setTest({ busy: false, ok: false, msg: t.saveFailed });
    }
  };

  return (
    <>
      <WebPushCard accent={accent} isLight={isLight} t={t} />
      <div className={s.card}>
        <Toggle label={t.notifyEnable} checked={n.enabled} onToggle={() => set({ enabled: !n.enabled })} />
        <p className={`text-[13px] ${s.muted}`}>{t.notifyHelp}</p>
        <label className="block">
          <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.barkServer}</span>
          <input
            className={s.field}
            value={n.barkServer}
            onChange={(e) => set({ barkServer: e.target.value })}
            placeholder="https://api.day.app"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label className="block">
          <span className={`block text-[13px] mb-1 ${s.muted}`}>{t.barkKey}</span>
          <input
            type="password"
            className={s.field}
            value={n.deviceKey || ''}
            onChange={(e) => set({ deviceKey: e.target.value })}
            placeholder={n.deviceKeySet ? t.secretSaved : 'xxxxxxxxxxxxxxxxxxxxxx'}
            autoComplete="new-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
      </div>

      <div className={s.card}>
        <div className="text-[15px] font-medium">{t.notifyWhen}</div>
        <Toggle label={t.notifyContainerDown} checked={n.containerDown} onToggle={() => set({ containerDown: !n.containerDown })} />
        <Toggle label={t.notifyAppDown} checked={n.appDown} onToggle={() => set({ appDown: !n.appDown })} />
        <Toggle label={t.notifyTimers} checked={n.timers !== false} onToggle={() => set({ timers: n.timers === false })} />
        <Toggle label={t.notifyEvents} checked={n.events !== false} onToggle={() => set({ events: n.events === false })} />
        <Threshold
          label={t.notifyDisk}
          value={n.diskPercent}
          unit="%"
          min={50}
          max={99}
          onChange={(v) => set({ diskPercent: v })}
          accent={accent}
          s={s}
          t={t}
        />
        <Threshold
          label={t.notifyTemp}
          value={n.tempC}
          unit="°C"
          min={50}
          max={100}
          onChange={(v) => set({ tempC: v })}
          accent={accent}
          s={s}
          t={t}
        />
      </div>

      <SaveRow
        state={state}
        accent={accent}
        t={t}
        onSave={() => run({ ...server.conf, notify: n })}
        extra={
          <button className={s.ghost} onClick={sendTest} disabled={test.busy || !(n.deviceKey || n.deviceKeySet)}>
            {test.busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {t.notifyTest}
          </button>
        }
      />
      {test.msg && (
        <p className="text-[13px] font-medium" style={{ color: test.ok ? 'var(--ok)' : 'var(--bad)' }}>
          {test.msg}
        </p>
      )}
    </>
  );
}

function Threshold({ label, value, unit, min, max, onChange, accent, s, t }) {
  const on = value > 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-[15px]">
        <span>{label}</span>
        <button
          onClick={() => onChange(on ? 0 : Math.round((min + max) / 2))}
          className={`text-[13px] font-medium ${on ? '' : s.muted}`}
          style={on ? { color: accent } : undefined}
        >
          {on ? `≥ ${value}${unit}` : t.off}
        </button>
      </div>
      {on && (
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full mt-2"
          style={{ accentColor: accent }}
          aria-label={label}
        />
      )}
    </div>
  );
}

export function WakeOnLanPage({ server, accent, isLight, t }) {
  const s = useStyles(isLight);
  const [form, setForm] = useState({ name: '', mac: '', broadcast: '' });
  const [state, run] = useSaver(server, t);
  const [waking, setWaking] = useState({});
  if (!server.conf) return null;
  const devices = server.conf.wakeDevices || [];

  const wake = async (d) => {
    setWaking((w) => ({ ...w, [d.id]: 'busy' }));
    try {
      const res = await fetch(`/api/wol/${encodeURIComponent(d.id)}`, { method: 'POST' });
      setWaking((w) => ({ ...w, [d.id]: res.ok ? 'sent' : 'error' }));
    } catch {
      setWaking((w) => ({ ...w, [d.id]: 'error' }));
    }
    setTimeout(() => setWaking((w) => ({ ...w, [d.id]: undefined })), 3000);
  };

  return (
    <>
      <p className={`text-[13px] px-1 ${s.muted}`}>{t.wolHelp}</p>
      {devices.length > 0 && (
        <div className={`${s.card} !space-y-0 !p-0 divide-y ${isLight ? 'divide-slate-900/8' : 'divide-white/8'}`}>
          {devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium truncate">{d.name}</div>
                <div className={`text-[12.5px] truncate font-[ui-monospace,Menlo,monospace] ${s.muted}`}>
                  {d.mac.toUpperCase()}
                  {d.broadcast ? ` · ${d.broadcast}` : ''}
                </div>
              </div>
              <button
                onClick={() => wake(d)}
                disabled={waking[d.id] === 'busy'}
                className="h-9 px-3.5 rounded-full text-[13px] font-semibold text-white flex items-center gap-1.5 disabled:opacity-60"
                style={{ backgroundColor: waking[d.id] === 'error' ? 'var(--bad)' : waking[d.id] === 'sent' ? 'var(--ok)' : accent }}
              >
                {waking[d.id] === 'busy' ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
                {waking[d.id] === 'sent' ? t.wolSent : waking[d.id] === 'error' ? t.wolFailed : t.wolWake}
              </button>
              <button
                onClick={() => run({ ...server.conf, wakeDevices: devices.filter((x) => x.id !== d.id) })}
                aria-label={`${t.remove} ${d.name}`}
                className={`w-9 h-9 rounded-full flex items-center justify-center ${s.muted}`}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className={s.card}>
        <div className="text-[15px] font-medium">{t.wolAdd}</div>
        <input className={s.field} placeholder={t.wolName} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input
          className={s.field}
          placeholder="AA:BB:CC:DD:EE:FF"
          value={form.mac}
          onChange={(e) => setForm({ ...form, mac: e.target.value })}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-label="MAC"
        />
        <input
          className={s.field}
          placeholder={t.wolBroadcast}
          value={form.broadcast}
          onChange={(e) => setForm({ ...form, broadcast: e.target.value })}
          inputMode="decimal"
          aria-label={t.wolBroadcast}
        />
        <SaveRow
          state={state}
          accent={accent}
          t={t}
          onSave={() =>
            run({ ...server.conf, wakeDevices: [...devices, { ...form }] }, () => setForm({ name: '', mac: '', broadcast: '' }))
          }
          extra={
            <span className={`text-[12.5px] ${s.muted} flex items-center gap-1`}>
              <Plus size={13} />
              {t.wolAddHint}
            </span>
          }
        />
      </div>
    </>
  );
}

// "Remembered sign-ins": one row per address Home Assistant was signed in on, with Forget.
function HaRememberedLogins({ t, s, isLight }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    haLogins().then(setList);
  }, []);
  if (!list) return null;
  const forget = async (addr) => {
    setBusy(addr === true ? '*' : addr);
    const next = await haLogins(addr);
    if (next) setList(next);
    setBusy('');
  };
  const when = (sec) => new Date(sec * 1000).toLocaleString(t.haDateLocale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className={`rounded-2xl px-3 py-2.5 ${isLight ? 'bg-slate-900/[0.04]' : 'bg-white/[0.05]'}`} data-ha-logins>
      <div className="flex items-center gap-2">
        <div className="text-[13px] font-medium flex-1">{t.haLogins}</div>
        {list.length > 1 && (
          <button className="text-[13px] font-medium" style={{ color: 'var(--danger, #ef4444)' }} disabled={!!busy} onClick={() => forget(true)} data-ha-forget-all>
            {t.haForgetAll}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className={`text-[12.5px] mt-1 ${s.muted}`}>{t.haLoginsNone}</p>
      ) : (
        list.map((l) => (
          <div key={l.address} className="flex items-center gap-2 mt-2">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] truncate">{l.address.replace(/\/$/, '')}</div>
              <div className={`text-[12px] ${s.muted}`}>{t.haLoginSaved.replace('{when}', when(l.saved))}</div>
            </div>
            <button
              className={`h-8 px-3 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.08]'}`}
              style={{ color: 'var(--danger, #ef4444)' }}
              disabled={!!busy}
              onClick={() => forget(l.address)}
              data-ha-forget={l.address}
            >
              {busy === l.address ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              {t.haForget}
            </button>
          </div>
        ))
      )}
    </div>
  );
}

export function HomeAssistantCard({ server, accent, isLight, t, Toggle, onSaved }) {
  const s = useStyles(isLight);
  const [f, setF] = useState(null);
  const [state, run] = useSaver(server, t);
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const check = async (url) => {
    if (!url) return;
    setChecking(true);
    setStatus(await checkHomeAssistant(url));
    setChecking(false);
  };
  useEffect(() => {
    if (!server.conf) return;
    const ha = server.conf.homeAssistant || {};
    setF({ enabled: !!ha.enabled, mode: ha.mode === 'direct' ? 'direct' : 'relay', url: ha.url || '', relayLan: ha.relayLan || '', relayPublic: ha.relayPublic || '', relayAccess: ha.relayAccess !== false, relayRemember: ha.relayRemember !== false });
    if (ha.url) check(ha.url);
  }, [server.conf]);
  if (!server.conf || !f) return null;
  const set = (patch) => setF((p) => ({ ...p, ...patch }));
  // after saving, reload the home screen's apps so the Home Assistant icon appears / goes away at once
  const save = (next) =>
    run({ ...server.conf, homeAssistant: { ...next, enabled: next.enabled && !!next.url.trim() } }, () => {
      check(next.url);
      if (onSaved) onSaved();
    });
  const relay = f.mode === 'relay';
  const mixed = !relay && haMixedContent(f.url);
  let statusLine = null;
  if (status) {
    if (!status.reachable) statusLine = { ok: false, text: status.error || t.saveFailed };
    else if (!status.homeAssistant) statusLine = { ok: false, text: status.error || t.haNotHa };
    else if (relay) statusLine = { ok: true, text: t.haOkRelay };
    else if (status.frameBlocked) statusLine = { ok: false, text: t.haFrameBlocked };
    else statusLine = { ok: true, text: t.haOk };
  }
  const field = (key, label, help, placeholder, data) => (
    <label className="block">
      <span className={`block text-[13px] mb-1 ${s.muted}`}>{label}</span>
      <input
        className={s.field}
        value={f[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        placeholder={placeholder}
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        {...{ [data]: true }}
      />
      {help && <span className={`block text-[12.5px] mt-1 ${s.muted}`}>{help}</span>}
    </label>
  );
  const seg = (id, label) => (
    <button
      key={id}
      onClick={() => set({ mode: id })}
      role="radio"
      aria-checked={f.mode === id}
      data-ha-mode={id}
      className={`flex-1 h-9 rounded-full text-[13.5px] font-medium transition ${f.mode === id ? 'text-white shadow' : s.muted}`}
      style={f.mode === id ? { backgroundColor: accent } : undefined}
    >
      {label}
    </button>
  );
  const lanDefault = haRelayLanDefault(server.conf.lanIp || server.envLanIp);
  return (
    <div className="space-y-4" data-ha-card>
      <div className={s.card}>
        <Toggle
          label={t.haShowApp}
          checked={f.enabled}
          onToggle={() => {
            const next = { ...f, enabled: !f.enabled };
            setF(next);
            if (!next.enabled || next.url.trim()) save(next); // turned on once an address is saved
          }}
        />
        <p className={`text-[13px] ${s.muted}`}>{t.haHelp}</p>
      </div>
      <div className={s.card}>
        <div className="text-[13px] font-medium">{t.haHowOpen}</div>
        <div className={`flex gap-1 p-1 rounded-full ${isLight ? 'bg-slate-900/[0.05]' : 'bg-white/[0.06]'}`} role="radiogroup" aria-label={t.haHowOpen}>
          {seg('relay', t.haModeRelay)}
          {seg('direct', t.haModeDirect)}
        </div>
        <p className={`text-[12.5px] ${s.muted}`}>{relay ? t.haModeRelayHelp : t.haModeDirectHelp}</p>
        {field('url', relay ? t.haUrlRelay : t.amAddress, relay ? t.haUrlRelayHelp : t.haAddressHelp, 'http://192.168.1.20:8123', 'data-ha-url')}
        {relay && field('relayLan', t.haRelayLan, t.haRelayLanHelp, lanDefault, 'data-ha-relay-lan')}
        {relay && field('relayPublic', t.haRelayPublic, t.haRelayPublicHelp, 'https://hos-ha.example.com', 'data-ha-relay-public')}
        {relay && (
          <>
            <Toggle label={t.haRelayAccess} checked={f.relayAccess} onToggle={() => set({ relayAccess: !f.relayAccess })} />
            <p className={`text-[12.5px] ${f.relayAccess ? s.muted : ''}`} style={f.relayAccess ? undefined : { color: 'var(--warn)' }}>
              {f.relayAccess ? t.haRelayAccessHelp : t.haRelayNoAccess}
            </p>
            <Toggle label={t.haRelayRemember} checked={f.relayRemember} onToggle={() => set({ relayRemember: !f.relayRemember })} />
            <p className={`text-[12.5px] ${s.muted}`} data-ha-remember-help>
              {f.relayRemember ? t.haRelayRememberHelp : t.haRelayRememberOff}
            </p>
            {f.relayRemember && server.conf.homeAssistant?.relayRemember !== false && <HaRememberedLogins t={t} s={s} isLight={isLight} />}
          </>
        )}
        {mixed && (
          <p className="text-[13px] leading-snug" style={{ color: 'var(--warn)' }} data-ha-mixed>
            {t.haMixed}
          </p>
        )}
        {statusLine && (
          <p className="text-[13px] leading-snug" style={{ color: statusLine.ok ? 'var(--ok)' : 'var(--warn)' }} data-ha-status>
            {statusLine.text}
          </p>
        )}
        <SaveRow
          state={state}
          accent={accent}
          t={t}
          onSave={() => save(f)}
          extra={
            <button className={s.ghost} onClick={() => check(f.url.trim())} disabled={checking || !f.url.trim()}>
              {checking && <Loader2 size={14} className="animate-spin" />}
              {t.amTest}
            </button>
          }
        />
      </div>
      <div className={s.card}>
        <div className="text-[15px] font-medium">{relay ? t.haRelayStepsTitle : t.haStepTitle}</div>
        {relay ? (
          <ol className="space-y-2 text-[14px] leading-snug" data-ha-relay-steps>
            {[t.haRelayStep1, t.haRelayStep2, t.haRelayStep3, t.haRelayStep4].map((step, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="w-6 h-6 shrink-0 rounded-full bg-sky-500/20 text-sky-400 text-[13px] font-semibold flex items-center justify-center">{i + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        ) : (
          <HaSteps t={t} isLight={isLight} muted={s.muted} />
        )}
      </div>
    </div>
  );
}
