import { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, Download, FileText, FolderLock, Loader2, Upload } from 'lucide-react';
import { authError } from './AuthForm';
import { Btn, CardTitle, Input, Msg, Switch, useUi } from './AccountSettings';

const MIN = 8;

async function send(url, init) {
  try {
    const res = await fetch(url, { method: 'POST', ...init });
    if (res.ok && res.headers.get('Content-Disposition')) return { ok: true, blob: await res.blob() };
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: 'connection' } };
  }
}
const postJson = (url, body) => send(url, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const problem = (t, data) => ({
  ok: false,
  text: data.error === 'backup_invalid' && data.detail ? `${t.authErr_backup_invalid} (${data.detail.replace(/^invalid backup: /, '')})` : authError(t, data),
  reauth: data.error === 'reauth_required' && t.reauthBtn,
});

const stamp = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function PasswordInput({ ui, label, value, onChange, ...rest }) {
  return (
    <label className="block">
      <span className={`block text-[13px] mb-1 ${ui.muted}`}>{label}</span>
      <Input ui={ui} type="password" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

function SwitchLine({ ui, title, help, checked, onChange, id }) {
  return (
    <div className="flex items-center justify-between gap-3" data-switch={id}>
      <div className="min-w-0">
        <div className="text-[15px] font-medium leading-snug">{title}</div>
        {help && <div className={`text-[13px] leading-snug ${ui.muted}`}>{help}</div>}
      </div>
      <Switch ui={ui} checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

// The finished file: downloads by itself, the button is for browsers that wait for a tap.
function SaveLink({ t, file }) {
  const link = useRef(null);
  useEffect(() => {
    if (!file) return undefined;
    link.current?.click();
    return () => URL.revokeObjectURL(file.url);
  }, [file]);
  if (!file) return null;
  return (
    <a ref={link} href={file.url} download={file.name} data-backup-file className="hos-btn-ghost w-full min-h-11 r-control flex items-center justify-center gap-2 text-[14.5px] font-semibold">
      <Download size={16} /> {t.bkSave}
    </a>
  );
}

function ExportCard({ t, ui, hasPassword }) {
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [current, setCurrent] = useState('');
  const [images, setImages] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [file, setFile] = useState(null); // {url, name}
  const make = async (e) => {
    e.preventDefault();
    if (pw !== again) { setMsg({ ok: false, text: t.authErr_password_mismatch }); return; }
    setBusy(true); setMsg(null); setFile(null);
    const { ok, data, blob } = await postJson('/api/backup/encrypted', { password: pw, current, images });
    setBusy(false);
    if (!ok) { setMsg(problem(t, data)); return; }
    setPw(''); setAgain(''); setCurrent('');
    setFile({ url: URL.createObjectURL(blob), name: `home-os-backup-${stamp()}-encrypted.json` });
  };

  return (
    <form onSubmit={make} className={`liquid-glass border p-4 space-y-3 ${ui.card}`} data-backup-export>
      <CardTitle ui={ui} icon={<FolderLock size={18} />} title={t.bkSealTitle} subtitle={t.bkSealHelp} />
      <PasswordInput ui={ui} label={t.bkFilePw} value={pw} onChange={setPw} autoComplete="new-password" maxLength={256} name="file-password" />
      <PasswordInput ui={ui} label={t.bkFilePwAgain} value={again} onChange={setAgain} autoComplete="new-password" maxLength={256} name="file-password-again" />
      <p className="text-[13px] leading-snug" style={{ color: 'var(--warn)' }}>{t.bkPwLost}</p>
      <SwitchLine ui={ui} id="images" title={t.bkImages} help={t.bkImagesHelp} checked={images} onChange={setImages} />
      {hasPassword && <PasswordInput ui={ui} label={t.bkYourPw} value={current} onChange={setCurrent} autoComplete="current-password" name="current" />}
      <Btn ui={ui} type="submit" busy={busy} disabled={pw.length < MIN || !again || (hasPassword && !current)} className="w-full">
        {busy ? t.bkMaking : t.bkMake}
      </Btn>
      <Msg msg={msg} />
      <SaveLink t={t} file={file} />
      {file && <p className={`text-[13px] leading-snug ${ui.muted}`}>{t.bkSaved}</p>}
    </form>
  );
}

function PlainCard({ t, ui, hasPassword }) {
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [file, setFile] = useState(null);
  const make = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null); setFile(null);
    const { ok, data, blob } = await postJson('/api/backup/export', { current });
    setBusy(false);
    if (!ok) { setMsg(problem(t, data)); return; }
    setCurrent('');
    setFile({ url: URL.createObjectURL(blob), name: `home-os-backup-${stamp()}.json` });
  };
  return (
    <form onSubmit={make} className={`liquid-glass border p-4 space-y-3 ${ui.card}`} data-backup-plain>
      <CardTitle ui={ui} icon={<FileText size={18} />} title={t.bkPlainTitle} subtitle={t.bkPlainHelp} />
      {hasPassword && <PasswordInput ui={ui} label={t.bkYourPw} value={current} onChange={setCurrent} autoComplete="current-password" name="current" />}
      <Btn ui={ui} kind="ghost" type="submit" busy={busy} disabled={hasPassword && !current} className="w-full">{t.exportJson}</Btn>
      <Msg msg={msg} />
      <SaveLink t={t} file={file} />
    </form>
  );
}

function Fact({ ui, name, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-[14px]">
      <span className={`shrink-0 ${ui.muted}`}>{name}</span>
      <span className="text-right font-medium min-w-0 break-words">{children}</span>
    </div>
  );
}

function RestoreCard({ t, ui, hasPassword }) {
  const [file, setFile] = useState(null);
  const [sealed, setSealed] = useState(false);
  const [pw, setPw] = useState('');
  const [current, setCurrent] = useState('');
  const [pv, setPv] = useState(null);
  const [accounts, setAccounts] = useState(false);
  const [server, setServer] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const input = useRef(null);

  const look = async (f, password) => {
    const form = new FormData();
    form.append('password', password);
    form.append('file', f);
    setBusy(true); setMsg(null);
    const { ok, data } = await send('/api/backup/preview', { body: form });
    setBusy(false);
    if (!ok) { setMsg(problem(t, data)); return; }
    setPv(data); setAccounts(data.suggestAll); setServer(data.suggestAll); setSure(false);
  };
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(f); setPv(null); setPw(''); setMsg(null); setSure(false);
    const isSealed = /"format"\s*:\s*"home-os-backup"/.test(await f.slice(0, 400).text().catch(() => ''));
    setSealed(isSealed);
    if (!isSealed) look(f, '');
  };
  const cancel = () => { setFile(null); setPv(null); setPw(''); setCurrent(''); setMsg(null); setSure(false); };
  const restore = async (e) => {
    e.preventDefault();
    if (!sure) { setSure(true); return; }
    const form = new FormData();
    Object.entries({ password: pw, current, plan: pv.plan, accounts: pv.encrypted && accounts, server: pv.encrypted && server }).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    setBusy(true); setMsg(null); setSure(false);
    const { ok, data } = await send('/api/backup/restore', { body: form });
    if (!ok) {
      setBusy(false);
      if (data.error === 'backup_changed') await look(file, pw); // show what is here now
      setMsg(problem(t, data));
      return;
    }
    setMsg({ ok: true, text: data.signedOut ? t.bkDoneOut : t.bkDone });
    setTimeout(() => window.location.reload(), 1800); // every page still shows what was here before
  };

  const n = (x) => [[x.apps, t.bkApps], [x.events, t.bkEvents], [x.notes, t.bkNotes], [x.clock, t.bkClock]]
    .filter(([c]) => c > 0).map(([c, name]) => `${c}\u00a0${name.replace(/ /g, '\u00a0')}`).join(', ') || t.bkNothing;
  const when = pv?.exportedAt && !Number.isNaN(Date.parse(pv.exportedAt)) ? new Date(pv.exportedAt).toLocaleString(t.langCode === 'vi' ? 'vi-VN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  return (
    <div className={`liquid-glass border p-4 space-y-3 ${ui.card}`} data-backup-restore>
      <CardTitle ui={ui} icon={<ArchiveRestore size={18} />} title={t.bkRestoreTitle} subtitle={t.bkRestoreHelp} />
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={pick} data-backup-input />
      <Btn ui={ui} kind="ghost" onClick={() => input.current?.click()} disabled={busy} className="w-full">
        <Upload size={16} className="shrink-0" /> <span className="truncate min-w-0">{file ? file.name : t.bkChoose}</span>
      </Btn>

      {file && sealed && !pv && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); look(file, pw); }}>
          <PasswordInput ui={ui} label={t.bkFilePw} value={pw} onChange={setPw} autoComplete="off" name="open-password" />
          <Btn ui={ui} type="submit" busy={busy} disabled={!pw} className="w-full">{busy ? t.bkOpening : t.bkOpen}</Btn>
        </form>
      )}
      {file && !sealed && !pv && busy && <Loader2 size={18} className="animate-spin mx-auto" />}

      {pv && (
        <form className="space-y-3" onSubmit={restore} data-backup-preview>
          <div className={`rounded-2xl p-3 space-y-2 ${ui.sub}`}>
            <Fact ui={ui} name={t.bkFrom}>{when}{pv.version ? ` · ${pv.version}` : ''}</Fact>
            {pv.encrypted && <Fact ui={ui} name={t.bkMachine}>{pv.sameMachine ? t.bkSame : t.bkOther}{pv.lanIp ? ` · ${pv.lanIp}` : ''}</Fact>}
            <Fact ui={ui} name={t.bkInFile}>{n(pv.file)}</Fact>
            <Fact ui={ui} name={t.bkHere}>{n(pv.now)}</Fact>
            {pv.appNames.length > 0 && <Fact ui={ui} name={t.bkAppList}>{pv.appNames.slice(0, 12).join(', ')}{pv.appNames.length > 12 ? ` +${pv.appNames.length - 12}` : ''}</Fact>}
            {pv.images > 0 && <Fact ui={ui} name={t.bkImages}>{pv.images}</Fact>}
          </div>
          {!pv.encrypted && <p className="text-[13px] leading-snug" style={{ color: 'var(--warn)' }}>{t.bkPlainWarn}</p>}
          <p className="text-[13.5px] leading-snug">{t.bkReplaces}</p>

          {pv.encrypted && (
            <>
              <SwitchLine ui={ui} id="accounts" title={t.bkAccounts} help={pv.sso ? t.bkAccountsSso.replace('{url}', pv.sso) : t.bkAccountsHelp} checked={accounts} onChange={(v) => { setAccounts(v); setSure(false); }} />
              {accounts && (
                <div className={`rounded-2xl p-3 space-y-1.5 text-[14px] ${ui.sub}`} data-backup-accounts>
                  {pv.accounts.map((a) => (
                    <div key={a.username} className="flex items-baseline justify-between gap-3">
                      <span className="font-medium min-w-0 truncate">{a.username}{a.role === 'admin' ? ` · ${t.bkAdmin}` : ''}</span>
                      <span className={`text-[13px] shrink-0 ${ui.muted}`}>{a.here ? t.bkReplaced : t.bkAdded}{a.totp ? ' · 2FA' : ''}</span>
                    </div>
                  ))}
                  {pv.removed.map((name) => (
                    <div key={`-${name}`} className="flex items-baseline justify-between gap-3" style={{ color: 'var(--bad)' }}>
                      <span className="font-medium min-w-0 truncate">{name}</span>
                      <span className="text-[13px] shrink-0">{t.bkRemoved}</span>
                    </div>
                  ))}
                  <p className="pt-1 text-[13px] leading-snug" style={{ color: 'var(--warn)' }}>{t.bkSignOut}</p>
                </div>
              )}
              <SwitchLine ui={ui} id="server" title={t.bkServer} help={t.bkServerHelp.replace('{n}', pv.tokens)} checked={server} onChange={(v) => { setServer(v); setSure(false); }} />
            </>
          )}
          {!(pv.encrypted && accounts) && pv.moved > 0 && (
            <p className={`text-[13px] leading-snug ${ui.muted}`} data-backup-moved>{t.bkMoved.replace('{n}', pv.moved).replace('{name}', pv.movedTo)}</p>
          )}
          {hasPassword && <PasswordInput ui={ui} label={t.bkYourPw} value={current} onChange={setCurrent} autoComplete="current-password" name="current" />}
          <div className="flex gap-2">
            <Btn ui={ui} kind="ghost" onClick={cancel} disabled={busy}>{t.cancel}</Btn>
            <Btn ui={ui} kind="danger" type="submit" busy={busy} disabled={hasPassword && !current} className="flex-1" data-backup-apply>
              {sure ? t.bkSure : t.bkRestore}
            </Btn>
          </div>
        </form>
      )}
      <Msg msg={msg} />
    </div>
  );
}

export function BackupPage({ t, accent, isLight, authStatus }) {
  const ui = useUi({ isLight, accent });
  const hasPassword = authStatus?.user?.hasPassword !== false;
  return (
    <div className="space-y-6" data-backup-page>
      <ExportCard t={t} ui={ui} hasPassword={hasPassword} />
      <RestoreCard t={t} ui={ui} hasPassword={hasPassword} />
      <PlainCard t={t} ui={ui} hasPassword={hasPassword} />
    </div>
  );
}

// The password that encrypts the daily OmniDrive backups (inside OmniDriveBackupCard).
export function DrivePassword({ server, t, accent, isLight }) {
  const ui = useUi({ isLight, accent });
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [hasPassword, setHasPassword] = useState(true);
  useEffect(() => {
    if (open) fetch('/api/account').then((r) => r.json()).then((d) => setHasPassword(d.user?.hasPassword !== false)).catch(() => {});
  }, [open]);
  const set = !!server.conf.omniDriveBackup?.passwordSet;
  const save = async (password) => {
    setBusy(true); setMsg(null);
    const { ok, data } = await postJson('/api/omnidrive/backup/password', { password, current });
    setBusy(false);
    if (!ok) { setMsg(problem(t, data)); return; }
    server.setConf(data.config);
    setPw(''); setAgain(''); setCurrent(''); setOpen(false);
  };
  return (
    <div className="space-y-2" data-od-backup-password>
      <p className="text-[13px] leading-snug" style={{ color: set ? 'var(--ok)' : 'var(--warn)' }}>{set ? t.odBackupSealed : t.odBackupPlain}</p>
      {!open && <Btn ui={ui} kind="ghost" onClick={() => setOpen(true)}>{set ? t.odBackupPwChange : t.odBackupPwSet}</Btn>}
      {open && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (pw === again) save(pw); else setMsg({ ok: false, text: t.authErr_password_mismatch }); }}>
          <PasswordInput ui={ui} label={t.bkFilePw} value={pw} onChange={setPw} autoComplete="new-password" maxLength={256} name="drive-password" />
          <PasswordInput ui={ui} label={t.bkFilePwAgain} value={again} onChange={setAgain} autoComplete="new-password" maxLength={256} name="drive-password-again" />
          <p className="text-[13px] leading-snug" style={{ color: 'var(--warn)' }}>{t.bkPwLost}</p>
          {hasPassword && <PasswordInput ui={ui} label={t.bkYourPw} value={current} onChange={setCurrent} autoComplete="current-password" name="current" />}
          <div className="flex flex-wrap gap-2">
            <Btn ui={ui} kind="ghost" onClick={() => { setOpen(false); setMsg(null); setPw(''); setAgain(''); setCurrent(''); }}>{t.cancel}</Btn>
            {set && <Btn ui={ui} kind="danger" busy={busy} disabled={hasPassword && !current} onClick={() => save('')}>{t.odBackupPwOff}</Btn>}
            <Btn ui={ui} type="submit" busy={busy} disabled={pw.length < MIN || !again || (hasPassword && !current)} className="flex-1">{t.odBackupPwSave}</Btn>
          </div>
        </form>
      )}
      <Msg msg={msg} />
    </div>
  );
}
