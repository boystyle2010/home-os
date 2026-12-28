package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/backupfile"
	"github.com/boystyle2010/home-os/internal/config"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/icons"
	"github.com/boystyle2010/home-os/internal/serverconf"
)

// fullBackup is what an encrypted backup holds. Tokens and 2FA secrets are in the
// clear in here, so it only ever leaves the server through backupfile.Seal.
// Not included: sessions, push devices, remembered Home Assistant sign-ins, timers.
type fullBackup struct {
	Version    string                    `json:"version"`
	ExportedAt string                    `json:"exportedAt"`
	Machine    string                    `json:"machine"`
	Data       *db.BackupPayload         `json:"data"`
	Personal   map[int64]json.RawMessage `json:"accountSettings"`
	Accounts   []auth.BackupAccount      `json:"accounts"`
	SSO        *auth.BackupSSO           `json:"sso"`
	Server     *serverconf.Config        `json:"server"`
	Images     []backupImage             `json:"images"`
}

type backupImage struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}

// maxImages keeps a file with pictures below backupfile.MaxFile.
const maxImages = 32 << 20

type backups struct {
	conn    *sql.DB
	auth    *auth.Manager
	conf    *serverconf.Store
	icons   *icons.Store
	applied func(serverconf.Config) // the server settings changed
}

// seal exports everything, encrypted with password.
func (b *backups) seal(ctx context.Context, password string, images bool) ([]byte, error) {
	if !backupfile.GoodPassword(password) {
		return nil, backupfile.ErrPassword
	}
	data, err := db.ExportBackup(b.conn, config.Version)
	if err != nil {
		return nil, err
	}
	accounts, sso, err := b.auth.ExportAccounts()
	if err != nil {
		return nil, err
	}
	personal, err := db.AccountSettings(b.conn)
	if err != nil {
		return nil, err
	}
	server := b.conf.Get()
	f := fullBackup{Version: data.Version, ExportedAt: data.ExportedAt, Machine: b.auth.MachineID(), Data: data,
		Personal: map[int64]json.RawMessage{}, Accounts: accounts, SSO: sso, Server: &server}
	for _, a := range accounts {
		if raw := personal[a.ID]; json.Valid([]byte(raw)) {
			f.Personal[a.ID] = json.RawMessage(raw)
		}
	}
	if images {
		text, err := json.Marshal([]any{data.Settings, data.Apps, f.Personal})
		if err != nil {
			return nil, err
		}
		size := 0
		for _, name := range icons.Refs(string(text)) {
			raw, err := b.icons.Read(name)
			if err != nil || icons.CheckImage(name, raw) != nil {
				continue // already gone or broken here, nothing to save
			}
			if size += len(raw); size > maxImages {
				return nil, backupfile.ErrTooLarge
			}
			f.Images = append(f.Images, backupImage{name, raw})
		}
	}
	plain, err := json.Marshal(f)
	if err != nil {
		return nil, err
	}
	// A file that could not be restored must fail now, not on the day it is needed.
	if _, err := parseFull(plain); err != nil {
		return nil, fmt.Errorf("this backup could not be restored: %w", err)
	}
	return backupfile.Seal(ctx, plain, password)
}

// omniDrive is the file saved into OmniDrive: encrypted when a backup password is
// set, else the plain export. Without pictures, OmniDrive takes 20 MB at most.
func (b *backups) omniDrive(ctx context.Context) ([]byte, error) {
	if pw := b.conf.Get().OmniDriveBackup.Password; pw != "" {
		return b.seal(ctx, pw, false)
	}
	p, err := db.ExportBackup(b.conn, config.Version)
	if err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

// errChanged: something the restore replaces is not what the preview showed.
var errChanged = errors.New("this Home OS changed, look at the backup again")

// stateHash covers everything a restore can replace. What Home OS writes on its own
// (last sign-in, container ids, timers) is left out.
func stateHash(q interface {
	Query(string, ...any) (*sql.Rows, error)
}) (string, error) {
	h := sha256.New()
	for _, query := range []string{
		`SELECT id, username, password_hash, role, disabled, pin_hash, pin_len, pin_auto, totp_secret, totp_pending, totp_enabled, totp_last, backup_codes, oidc_subject, email, cf_blocked FROM users ORDER BY id`,
		`SELECT key, value FROM settings WHERE key IN ('ui_config', 'server_config', 'auth_oidc_config') OR key LIKE 'ui_config:%' ORDER BY key`,
		`SELECT id, name, group_name, icon, local_url, tunnel_url, open_mode, tile_size, sort_order FROM apps ORDER BY id`,
		`SELECT * FROM cal_events ORDER BY id`,
		`SELECT * FROM notes ORDER BY id`,
		`SELECT * FROM clock_items WHERE kind IN ('city', 'countdown') ORDER BY user_id, id`,
	} {
		if err := hashRows(h, q.Query, query); err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func hashRows(h io.Writer, run func(string, ...any) (*sql.Rows, error), query string) error {
	rows, err := run(query)
	if err != nil {
		return err
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return err
	}
	vals, into := make([]any, len(cols)), make([]any, len(cols))
	for i := range vals {
		into[i] = &vals[i]
	}
	fmt.Fprintf(h, "%q", cols)
	for rows.Next() {
		if err := rows.Scan(into...); err != nil {
			return err
		}
		for _, v := range vals {
			fmt.Fprintf(h, "%q,", fmt.Sprint(v))
		}
	}
	return rows.Err()
}

func badFile(format string, args ...any) error {
	return fmt.Errorf("%w: %s", db.ErrBadBackup, fmt.Sprintf(format, args...))
}

func strictJSON(raw []byte, into any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if err := dec.Decode(into); err != nil {
		return badFile("invalid json")
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) { // the file must end here
		return badFile("invalid json")
	}
	return nil
}

// parseFull reads and checks the content of an encrypted backup.
func parseFull(plain []byte) (*fullBackup, error) {
	f := &fullBackup{}
	if err := strictJSON(plain, f); err != nil {
		return nil, err
	}
	if f.Data == nil || len(f.Data.Settings) == 0 || f.Server == nil {
		return nil, badFile("incomplete file")
	}
	// An encrypted backup is complete: an empty list means there was nothing.
	f.Data.Apps, f.Data.Events, f.Data.Notes = orEmpty(f.Data.Apps), orEmpty(f.Data.Events), orEmpty(f.Data.Notes)
	f.Data.Cities, f.Data.Countdowns = orEmpty(f.Data.Cities), orEmpty(f.Data.Countdowns)
	if err := auth.CheckAccounts(f.Accounts, f.SSO); err != nil {
		return nil, badFile("%v", err)
	}
	if err := serverconf.Normalize(f.Server); err != nil {
		return nil, badFile("server settings: %v", err)
	}
	for id, s := range f.Personal {
		var obj map[string]json.RawMessage
		if json.Unmarshal(s, &obj) != nil || obj == nil || !slices.ContainsFunc(f.Accounts, func(a auth.BackupAccount) bool { return a.ID == id }) {
			return nil, badFile("settings of account %d", id)
		}
	}
	for _, img := range f.Images {
		if err := icons.CheckImage(img.Name, img.Data); err != nil {
			return nil, badFile("%v", err)
		}
	}
	return f, checkData(f.Data)
}

// checkData validates a copy: Check rewrites owners, and who gets what is decided later.
func checkData(data *db.BackupPayload) error {
	check := *data
	check.Apps, check.Events, check.Notes = slices.Clone(check.Apps), slices.Clone(check.Events), slices.Clone(check.Notes)
	check.Cities, check.Countdowns = slices.Clone(check.Cities), slices.Clone(check.Countdowns)
	return check.Check(nil)
}

// restorePlan is a backup that was checked completely against this machine.
type restorePlan struct {
	file      *fullBackup
	encrypted bool
	local     []auth.LocalAccount
	accounts  *auth.AccountPlan // nil for a plain file
	state     string            // stateHash when the file was opened
	id        string            // what the administrator looked at: the file and the state
}

// open decrypts and checks a file. Nothing is written.
func (b *backups) open(ctx context.Context, raw []byte, password string) (*restorePlan, error) {
	p := &restorePlan{file: &fullBackup{}, encrypted: backupfile.Encrypted(raw)}
	f := p.file
	if p.encrypted {
		plain, err := backupfile.Open(ctx, raw, password)
		if err != nil {
			return nil, err
		}
		if p.file, err = parseFull(plain); err != nil {
			return nil, err
		}
		f = p.file
	} else {
		f.Data = &db.BackupPayload{}
		if err := strictJSON(raw, f.Data); err != nil {
			return nil, err
		}
		if err := checkData(f.Data); err != nil {
			return nil, err
		}
		f.Version, f.ExportedAt = f.Data.Version, f.Data.ExportedAt
	}
	var err error
	if p.state, err = stateHash(b.conn); err != nil {
		return nil, err
	}
	if p.local, err = b.auth.Accounts(); err != nil {
		return nil, err
	}
	if p.encrypted {
		if p.accounts, err = b.auth.PlanAccounts(p.local, f.Accounts, f.SSO); err != nil {
			return nil, err
		}
	}
	h := sha256.New()
	fmt.Fprintf(h, "%x|%s", sha256.Sum256(raw), p.state)
	p.id = hex.EncodeToString(h.Sum(nil)[:16])
	return p, nil
}

func orEmpty[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}

// owners tells which account here gets the rows of an account of the file, and
// whether that is really the same person.
func (p *restorePlan) owners(withAccounts bool) func(int64) (int64, bool) {
	ids := map[int64]int64{}
	var first int64 // the oldest administrator, who gets what belongs to nobody here
	if withAccounts {
		ids = p.accounts.IDs
		for _, a := range p.file.Accounts {
			if id := ids[a.ID]; a.Role == auth.RoleAdmin && !a.Disabled && (first == 0 || id < first) {
				first = id
			}
		}
	} else {
		for _, l := range p.local {
			if l.Role == auth.RoleAdmin && !l.Disabled && first == 0 {
				first = l.ID
			}
			if !p.encrypted {
				ids[l.ID] = l.ID // a plain file has no names
				continue
			}
			for _, a := range p.file.Accounts {
				if strings.EqualFold(a.Username, l.Username) {
					ids[a.ID] = l.ID
				}
			}
		}
	}
	return func(id int64) (int64, bool) {
		if to, ok := ids[id]; ok {
			return to, true
		}
		return first, false
	}
}

type previewAccount struct {
	Username string `json:"username"`
	Role     string `json:"role"`
	Disabled bool   `json:"disabled"`
	TOTP     bool   `json:"totp"`
	Here     bool   `json:"here"` // an account with this name exists here and is replaced
}

type previewCounts struct {
	Apps   int `json:"apps"`
	Events int `json:"events"`
	Notes  int `json:"notes"`
	Clock  int `json:"clock"`
}

func countsOf(d *db.BackupPayload) previewCounts {
	return previewCounts{len(d.Apps), len(d.Events), len(d.Notes), len(d.Cities) + len(d.Countdowns)}
}

type preview struct {
	Plan        string           `json:"plan"`
	Encrypted   bool             `json:"encrypted"`
	Version     string           `json:"version"`
	ExportedAt  string           `json:"exportedAt"`
	SameMachine bool             `json:"sameMachine"`
	File        previewCounts    `json:"file"`
	Now         previewCounts    `json:"now"`
	AppNames    []string         `json:"appNames"`
	Accounts    []previewAccount `json:"accounts"`
	Removed     []string         `json:"removed"` // accounts here that the file does not have
	SSO         string           `json:"sso"`     // issuer, "" = none
	Images      int              `json:"images"`
	Tokens      int              `json:"tokens"`
	LanIP       string           `json:"lanIp"`
	Moved       int              `json:"moved"`      // rows that go to the first administrator …
	MovedTo     string           `json:"movedTo"`    // … when the accounts are not restored
	Suggested   bool             `json:"suggestAll"` // nothing was set up here yet: restore the accounts and server settings too
}

func (b *backups) preview(p *restorePlan) (*preview, error) {
	now, err := db.ExportBackup(b.conn, "")
	if err != nil {
		return nil, err
	}
	f := p.file
	out := &preview{Plan: p.id, Encrypted: p.encrypted, Version: f.Version, ExportedAt: f.ExportedAt, File: countsOf(f.Data), Now: countsOf(now),
		SameMachine: p.encrypted && f.Machine == b.auth.MachineID(), AppNames: []string{}, Accounts: []previewAccount{}, Removed: []string{}, Images: len(f.Images)}
	for _, a := range f.Data.Apps {
		out.AppNames = append(out.AppNames, a.Name)
	}
	owner := p.owners(false)
	count := func(id int64) {
		if to, same := owner(id); !same {
			out.Moved++
			for _, l := range p.local {
				if l.ID == to {
					out.MovedTo = l.Username
				}
			}
		}
	}
	for _, e := range f.Data.Events {
		count(e.UserID)
	}
	for _, n := range f.Data.Notes {
		count(n.UserID)
	}
	for _, c := range f.Data.Cities {
		count(c.UserID)
	}
	for _, c := range f.Data.Countdowns {
		count(c.UserID)
	}
	if !p.encrypted {
		return out, nil
	}
	for _, a := range f.Accounts {
		out.Accounts = append(out.Accounts, previewAccount{a.Username, a.Role, a.Disabled, a.TOTPSecret != "",
			slices.ContainsFunc(p.local, func(l auth.LocalAccount) bool { return strings.EqualFold(l.Username, a.Username) })})
	}
	for _, l := range p.accounts.Removed {
		out.Removed = append(out.Removed, l.Username)
	}
	if f.SSO != nil {
		out.SSO = f.SSO.Issuer()
	}
	out.Tokens, out.LanIP = f.Server.Secrets(), f.Server.LanIP
	fresh, err := untouched(b.conn)
	out.Suggested = fresh && len(p.local) == 1 && out.Now == previewCounts{}
	return out, err
}

// untouched reports that nobody saved a setting, a timer or a notification device
// here, or set a PIN or 2FA. A saved row counts even when it holds the defaults.
func untouched(conn *sql.DB) (bool, error) {
	var n int
	err := conn.QueryRow(`SELECT (SELECT COUNT(*) FROM clock_items) + (SELECT COUNT(*) FROM users WHERE pin_hash != '' OR totp_enabled = 1) + (SELECT COUNT(*) FROM settings WHERE value != '' AND
		(key IN ('ui_config', 'server_config', 'auth_oidc_config', 'webpush_subs') OR key LIKE 'ui_config:%'))`).Scan(&n)
	return n == 0, err
}

// apply writes the plan in one transaction: all of it, or nothing.
func (b *backups) apply(p *restorePlan, accounts, server bool) error {
	f := p.file
	owner := p.owners(accounts)
	if err := f.Data.Check(func(id int64) int64 { to, _ := owner(id); return to }); err != nil {
		return err
	}
	// Pictures first. Their names carry their hash, so a new one replaces nothing.
	var added []string
	done := false
	defer func() {
		if !done {
			for _, name := range added {
				b.icons.Drop(name)
			}
		}
	}()
	for _, img := range f.Images {
		fresh, err := b.icons.Put(img.Name, img.Data)
		if err != nil {
			return err
		}
		if fresh {
			added = append(added, img.Name)
		}
	}
	write := func(key, value string) error {
		tx, err := b.conn.Begin()
		if err != nil {
			return err
		}
		defer tx.Rollback()
		if now, err := stateHash(tx); err != nil {
			return err
		} else if now != p.state {
			return errChanged
		}
		if accounts {
			if err := b.auth.Restore(tx, p.accounts); err != nil {
				return err
			}
			for _, a := range f.Accounts { // personal settings belong to the account
				if err := db.PutAccountSettings(tx, p.accounts.IDs[a.ID], string(f.Personal[a.ID])); err != nil {
					return err
				}
			}
		}
		if err := f.Data.Apply(tx); err != nil {
			return err
		}
		if key != "" {
			if err := db.PutKV(tx, key, value); err != nil {
				return err
			}
		}
		return tx.Commit()
	}
	var err error
	if server {
		err = b.conf.Replace(*f.Server, write)
	} else {
		err = write("", "")
	}
	if err != nil {
		return err
	}
	done = true
	if server {
		b.applied(b.conf.Get())
	}
	if accounts {
		b.auth.Restored(p.accounts)
	}
	return nil
}

// backupForm reads the fields and the file of a multipart request into memory.
func backupForm(w http.ResponseWriter, r *http.Request) (map[string]string, []byte, error) {
	r.Body = http.MaxBytesReader(w, r.Body, backupfile.MaxFile+1<<20)
	mr, err := r.MultipartReader()
	if err != nil {
		return nil, nil, badFile("no file")
	}
	fields, raw := map[string]string{}, []byte(nil)
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, nil, badFile("unreadable upload")
		}
		if part.FormName() == "file" {
			if raw, err = io.ReadAll(part); err != nil {
				return nil, nil, backupfile.ErrTooLarge
			}
			continue
		}
		v, err := io.ReadAll(io.LimitReader(part, 4<<10))
		if err != nil {
			return nil, nil, badFile("unreadable upload")
		}
		fields[part.FormName()] = string(v)
	}
	if len(raw) == 0 {
		return nil, nil, badFile("no file")
	}
	return fields, raw, nil
}

func backupError(w http.ResponseWriter, err error) {
	code, status := "", http.StatusBadRequest
	switch {
	case errors.Is(err, backupfile.ErrOpen):
		code = "backup_password"
	case errors.Is(err, backupfile.ErrPassword):
		code = "backup_short"
	case errors.Is(err, backupfile.ErrNewer):
		code = "backup_newer"
	case errors.Is(err, backupfile.ErrTooLarge):
		code, status = "backup_large", http.StatusRequestEntityTooLarge
	case errors.Is(err, backupfile.ErrFormat), errors.Is(err, db.ErrBadBackup):
		code = "backup_invalid"
	case errors.Is(err, errChanged):
		code, status = "backup_changed", http.StatusConflict
	default:
		log.Printf("backup: %v", err)
		code, status = "server_error", http.StatusInternalServerError
	}
	writeJSON(w, status, map[string]string{"error": code, "detail": err.Error()})
}

// register adds the encrypted export and the restore in two steps: look at a
// file, then apply exactly what was shown. Administrators only.
func (b *backups) register(mux *http.ServeMux, admin func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("POST /api/backup/encrypted", admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Password string `json:"password"`
			Current  string `json:"current"`
			Images   bool   `json:"images"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
			backupError(w, badFile("invalid json"))
			return
		}
		// The file carries every token and every account, so an unlocked screen is not enough.
		if !b.auth.Confirm(w, r, in.Current) {
			return
		}
		out, err := b.seal(r.Context(), in.Password, in.Images)
		if err != nil {
			backupError(w, err)
			return
		}
		b.auth.LogBackup(r, false, "")
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", `attachment; filename="home-os-backup-encrypted.json"`)
		_, _ = w.Write(out)
	}))

	// read answers the request itself when it returns nil.
	read := func(w http.ResponseWriter, r *http.Request, fields map[string]string, raw []byte) *restorePlan {
		var p *restorePlan
		var err error
		if !b.auth.TryPassword(w, r, func() (wrong, right bool) {
			p, err = b.open(r.Context(), raw, fields["password"])
			return errors.Is(err, backupfile.ErrOpen), p != nil && p.encrypted
		}) {
			return nil
		}
		if err != nil {
			backupError(w, err)
			return nil
		}
		return p
	}
	mux.HandleFunc("POST /api/backup/preview", admin(func(w http.ResponseWriter, r *http.Request) {
		fields, raw, err := backupForm(w, r)
		if err != nil {
			backupError(w, err)
			return
		}
		p := read(w, r, fields, raw)
		if p == nil {
			return
		}
		out, err := b.preview(p)
		if err != nil {
			backupError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	}))
	mux.HandleFunc("POST /api/backup/restore", admin(func(w http.ResponseWriter, r *http.Request) {
		fields, raw, err := backupForm(w, r)
		if err != nil {
			backupError(w, err)
			return
		}
		if !b.auth.Confirm(w, r, fields["current"]) {
			return
		}
		p := read(w, r, fields, raw)
		if p == nil {
			return
		}
		if fields["plan"] != p.id {
			backupError(w, errChanged)
			return
		}
		accounts, server := p.encrypted && fields["accounts"] == "true", p.encrypted && fields["server"] == "true"
		if err := b.apply(p, accounts, server); err != nil {
			backupError(w, err)
			return
		}
		detail := ""
		if accounts {
			detail = "accounts"
		}
		b.auth.LogBackup(r, true, detail)
		writeJSON(w, http.StatusOK, map[string]bool{"signedOut": accounts})
	}))
}
