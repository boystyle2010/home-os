package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"database/sql"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/backupfile"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/icons"
	"github.com/boystyle2010/home-os/internal/omnidrive"
	"github.com/boystyle2010/home-os/internal/serverconf"
)

// The slowest key a file may have is for people, the tests take the fastest.
func TestMain(m *testing.M) {
	backupfile.Iterations = 100_000
	os.Exit(m.Run())
}

// home is a whole Home OS (accounts, settings, pictures) in one data folder.
type home struct {
	t       *testing.T
	dir     string
	conn    *sql.DB
	auth    *auth.Manager
	conf    *serverconf.Store
	icons   *icons.Store
	b       *backups
	srv     *httptest.Server
	applied int
}

// boot starts Home OS on dir the way main does. It fails when the folder cannot start.
func boot(t *testing.T, dir string) *home {
	t.Helper()
	h := &home{t: t, dir: dir}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	var err error
	h.conn, err = db.Init(dir)
	must(err)
	h.auth, err = auth.NewManager(h.conn, nil, dir)
	must(err)
	h.conf, err = serverconf.Load(h.conn)
	must(err)
	must(h.conf.UseBox(h.auth))
	h.icons, err = icons.NewStore(dir, "")
	must(err)
	mux := http.NewServeMux()
	h.auth.Register(mux)
	registerBackup(mux, h.auth.Admin, h.conn, h.auth)
	registerBackupPassword(mux, h.auth, h.conf)
	h.b = &backups{conn: h.conn, auth: h.auth, conf: h.conf, icons: h.icons, applied: func(serverconf.Config) { h.applied++ }}
	h.b.register(mux, h.auth.Admin)
	h.srv = httptest.NewServer(mux)
	t.Cleanup(h.stop)
	return h
}

func (h *home) stop() { h.srv.Close(); h.conn.Close() }

func (h *home) restart() *home { h.stop(); return boot(h.t, h.dir) }

type person struct {
	h *home
	c *http.Client
}

func (h *home) person() *person {
	jar, _ := cookiejar.New(nil)
	return &person{h, &http.Client{Jar: jar}}
}

func (p *person) send(method, path, ctype string, body io.Reader) (int, []byte) {
	p.h.t.Helper()
	req, _ := http.NewRequest(method, p.h.srv.URL+path, body)
	req.Header.Set("Content-Type", ctype)
	resp, err := p.c.Do(req)
	if err != nil {
		p.h.t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, raw
}

func (p *person) call(method, path string, body any) (int, map[string]any) {
	p.h.t.Helper()
	b, _ := json.Marshal(body)
	code, raw := p.send(method, path, "application/json", bytes.NewReader(b))
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return code, out
}

func (p *person) ok(method, path string, body any) map[string]any {
	p.h.t.Helper()
	code, out := p.call(method, path, body)
	if code != 200 && code != 201 {
		p.h.t.Fatalf("%s %s: %d %v", method, path, code, out)
	}
	return out
}

func (p *person) upload(path string, file []byte, fields map[string]string) (int, map[string]any) {
	p.h.t.Helper()
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	for k, v := range fields {
		_ = w.WriteField(k, v)
	}
	part, _ := w.CreateFormFile("file", "backup.json")
	_, _ = part.Write(file)
	w.Close()
	code, raw := p.send("POST", path, w.FormDataContentType(), &b)
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return code, out
}

func (p *person) login(name, password, otp string) (int, map[string]any) {
	return p.call("POST", "/api/auth/login", map[string]any{"username": name, "password": password, "otp": otp})
}

func otpAt(t *testing.T, secret string, at time.Time) string {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(secret)
	if err != nil {
		t.Fatal(err)
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, at.Unix()/30)
	sum := mac.Sum(nil)
	o := sum[len(sum)-1] & 15
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(sum[o:])&0x7fffffff)%1_000_000)
}

// state is everything a refused restore must leave alone.
func (h *home) state() string {
	h.t.Helper()
	var b strings.Builder
	for _, q := range []string{
		`SELECT id||'|'||username||'|'||password_hash||'|'||role||'|'||disabled||'|'||pin_hash||'|'||totp_secret||'|'||totp_enabled||'|'||backup_codes||'|'||oidc_subject||'|'||email FROM users ORDER BY id`,
		`SELECT id FROM sessions ORDER BY id`, `SELECT key||'='||value FROM settings ORDER BY key`, `SELECT id||name FROM apps ORDER BY id`,
		`SELECT id||title||user_id FROM cal_events ORDER BY id`, `SELECT id||body||user_id FROM notes ORDER BY id`, `SELECT user_id||kind||id||data FROM clock_items ORDER BY 1`,
	} {
		rows, err := h.conn.Query(q)
		if err != nil {
			h.t.Fatal(err)
		}
		for rows.Next() {
			var s string
			if err := rows.Scan(&s); err != nil {
				h.t.Fatal(err)
			}
			b.WriteString(s + "\n")
		}
		rows.Close()
	}
	files, _ := filepath.Glob(filepath.Join(h.icons.Dir(), "*-*"))
	fmt.Fprintf(&b, "%v %+v", files, h.conf.Get())
	return b.String()
}

func picture(t *testing.T, n int) []byte {
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, n, n))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

const (
	bossPw = "boss password"
	kidPw  = "kid password 1"
	filePw = "file password"
)

type oldMachine struct {
	*home
	boss   *person
	secret string   // 2FA of kid
	codes  []string // backup codes of kid
	photo  string   // name of the wallpaper
}

// household is a machine in use: two accounts, one with 2FA and a PIN, tokens, SSO,
// personal settings and a wallpaper.
func household(t *testing.T) *oldMachine {
	h := boot(t, t.TempDir())
	o := &oldMachine{home: h, boss: h.person()}
	o.boss.ok("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": bossPw, "confirm": bossPw})
	o.boss.ok("POST", "/api/users", map[string]string{"username": "gone", "password": kidPw, "role": "user"})
	o.boss.ok("DELETE", "/api/users/2", nil) // so that ids differ from a new machine
	o.boss.ok("POST", "/api/users", map[string]string{"username": "kid", "password": kidPw, "role": "user"})
	kid := h.person()
	if code, out := kid.login("kid", kidPw, ""); code != 200 {
		t.Fatal(code, out)
	}
	o.secret = kid.ok("POST", "/api/account/totp/setup", map[string]string{"password": kidPw})["secret"].(string)
	for _, c := range kid.ok("POST", "/api/account/totp/enable", map[string]string{"code": otpAt(t, o.secret, time.Now().Add(-30*time.Second))})["backupCodes"].([]any) {
		o.codes = append(o.codes, c.(string))
	}
	kid.ok("PUT", "/api/account/pin", map[string]string{"password": kidPw, "pin": "4711"})
	ref, err := h.icons.SaveWallpaper(bytes.NewReader(picture(t, 8)))
	if err != nil {
		t.Fatal(err)
	}
	o.photo = strings.TrimPrefix(ref, "img:")
	secret, err := h.auth.Seal("sso-client-secret")
	if err != nil {
		t.Fatal(err)
	}
	for _, err := range []error{
		db.SaveSettingsJSON(h.conn, 0, `{"theme":"dark"}`),
		db.SaveSettingsJSON(h.conn, 3, `{"theme":"kid","customWallpaper":"`+ref+`"}`),
		db.SetKV(h.conn, "auth_oidc_config", `{"enabled":true,"label":"Login","issuer":"https://sso.example.com","clientId":"home","clientSecret":"`+secret+`"}`),
	} {
		if err != nil {
			t.Fatal(err)
		}
	}
	for id, text := range map[int64]string{1: "bossnote", 3: "kidnote"} {
		if _, err := db.SaveNote(h.conn, id, db.Note{Body: text}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.SaveEvent(h.conn, 3, db.Event{Title: "kidevent", Date: "2026-12-30", AllDay: true}); err != nil {
		t.Fatal(err)
	}
	c := h.conf.Get()
	c.LanIP, c.AppManagerToken, c.OmniDriveSSOCode = "192.168.1.10", "amp_plaintoken", "hos_plaincode_1234567890"
	if _, err := h.conf.Save(c); err != nil {
		t.Fatal(err)
	}
	return o
}

func (o *oldMachine) export(images bool) []byte {
	o.t.Helper()
	b, _ := json.Marshal(map[string]any{"password": filePw, "current": bossPw, "images": images})
	code, raw := o.boss.send("POST", "/api/backup/encrypted", "application/json", bytes.NewReader(b))
	if code != 200 {
		o.t.Fatalf("export: %d %s", code, raw)
	}
	return raw
}

// empty is a new machine where only the first administrator exists.
func empty(t *testing.T, name string) (*home, *person) {
	h := boot(t, t.TempDir())
	p := h.person()
	p.ok("POST", "/api/auth/setup", map[string]string{"username": name, "password": "new password", "confirm": "new password"})
	return h, p
}

func TestEncryptedBackupHidesEverything(t *testing.T) {
	o := household(t)
	raw := o.export(true)
	if !json.Valid(raw) {
		t.Fatal("OmniDrive only takes JSON")
	}
	for _, s := range []string{"bossnote", "kidnote", "kidevent", "boss", "kid", "amp_", "hos_", "sso", "pbkdf2$", o.secret, "192.168", "dark"} {
		if bytes.Contains(raw, []byte(s)) {
			t.Errorf("%q is readable in the file", s)
		}
	}
	// The plain file still has no accounts and no secrets.
	_, plain := o.boss.send("POST", "/api/backup/export", "application/json", strings.NewReader(`{"current":"`+bossPw+`"}`))
	for _, s := range []string{"amp_", "hos_", o.secret, "accounts", "sso"} {
		if bytes.Contains(plain, []byte(s)) {
			t.Errorf("%q is in the plain file", s)
		}
	}
	if !bytes.Contains(plain, []byte("kidnote")) {
		t.Fatal("the plain export lost the notes")
	}
}

func TestEncryptedExportNeedsThePassword(t *testing.T) {
	o := household(t)
	for name, c := range map[string]struct {
		who     *person
		current string
		pw      string
		code    int
	}{
		"nobody":              {o.person(), bossPw, filePw, 401},
		"wrong password":      {o.boss, "nope", filePw, 401},
		"short file password": {o.boss, bossPw, "short", 400},
	} {
		if code, out := c.who.call("POST", "/api/backup/encrypted", map[string]any{"password": c.pw, "current": c.current}); code != c.code {
			t.Errorf("%s: %d %v", name, code, out)
		}
	}
	kid := o.person()
	if code, out := kid.login("kid", kidPw, otpAt(t, o.secret, time.Now())); code != 200 {
		t.Fatal(code, out)
	}
	for _, path := range []string{"encrypted", "preview", "restore"} {
		if code, _ := kid.call("POST", "/api/backup/"+path, map[string]any{"password": filePw, "current": kidPw}); code != 403 && code != 401 {
			t.Errorf("%s is open to everybody: %d", path, code)
		}
	}
}

// The check that matters: a new, empty data folder with another auth.key.
func TestRestoreOnEmptyMachine(t *testing.T) {
	o := household(t)
	file := o.export(true)
	h, me := empty(t, "someone")
	if h.auth.MachineID() == o.auth.MachineID() {
		t.Fatal("two machines with one id")
	}
	code, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
	if code != 200 {
		t.Fatal(code, pv)
	}
	if pv["encrypted"] != true || pv["sameMachine"] != false || pv["suggestAll"] != true || pv["images"] != 1.0 || pv["tokens"] != 2.0 ||
		pv["sso"] != "https://sso.example.com" || fmt.Sprint(pv["removed"]) != "[someone]" || len(pv["accounts"].([]any)) != 2 || pv["exportedAt"] == "" {
		t.Fatalf("preview: %v", pv)
	}
	if raw, _ := json.Marshal(pv); bytes.Contains(raw, []byte("amp_")) || bytes.Contains(raw, []byte("note\"")) || bytes.Contains(raw, []byte("pbkdf2$")) {
		t.Fatalf("the preview shows secrets: %s", raw)
	}
	code, out := me.upload("/api/backup/restore", file, map[string]string{"password": filePw, "current": "new password", "plan": pv["plan"].(string), "accounts": "true", "server": "true"})
	if code != 200 || out["signedOut"] != true {
		t.Fatal(code, out)
	}
	if h.applied != 1 {
		t.Fatal("the running server did not take the settings over")
	}
	h = h.restart()

	if code, _ := h.person().login("someone", "new password", ""); code != 401 {
		t.Fatalf("the old administrator of the new machine is still there: %d", code)
	}
	if code, out := h.person().login("boss", bossPw, ""); code != 200 {
		t.Fatal(code, out)
	}
	if _, out := h.person().login("kid", kidPw, ""); out["otpRequired"] != true {
		t.Fatalf("2FA is off after the restore: %v", out)
	}
	kid := h.person()
	if code, out := kid.login("kid", kidPw, otpAt(t, o.secret, time.Now())); code != 200 {
		t.Fatal("TOTP:", code, out)
	}
	if code, out := kid.call("POST", "/api/auth/pin", map[string]string{"pin": "4711"}); code != 200 {
		t.Fatal("PIN:", code, out)
	}
	if code, out := h.person().login("kid", kidPw, o.codes[0]); code != 200 {
		t.Fatal("backup code:", code, out)
	}
	if code, _ := h.person().login("kid", kidPw, o.codes[0]); code != 401 {
		t.Fatal("a backup code works twice")
	}
	if c := h.conf.Get(); c.AppManagerToken != "amp_plaintoken" || c.OmniDriveSSOCode != "hos_plaincode_1234567890" || c.LanIP != "192.168.1.10" {
		t.Fatalf("server settings: %+v", c)
	}
	_, sso, err := h.auth.ExportAccounts()
	if err != nil || sso == nil || sso.ClientSecret != "sso-client-secret" || !sso.Enabled {
		t.Fatalf("SSO: %+v %v", sso, err)
	}
	// Every row is with its person, under the ids of this machine.
	var boss, kidID int64
	_ = h.conn.QueryRow(`SELECT id FROM users WHERE username = 'boss'`).Scan(&boss)
	_ = h.conn.QueryRow(`SELECT id FROM users WHERE username = 'kid'`).Scan(&kidID)
	if boss <= 1 || kidID <= 1 {
		t.Fatalf("an id of a removed account was given to another person: %d %d", boss, kidID)
	}
	d, err := db.ExportBackup(h.conn, "")
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range d.Notes {
		if want := map[string]int64{"bossnote": boss, "kidnote": kidID}[n.Body]; n.UserID != want {
			t.Errorf("%s belongs to %d, not %d", n.Body, n.UserID, want)
		}
	}
	if len(d.Notes) != 2 || len(d.Events) != 1 || d.Events[0].UserID != kidID {
		t.Fatalf("data: %+v %+v", d.Notes, d.Events)
	}
	own, _ := db.AccountSettings(h.conn)
	if !strings.Contains(own[kidID], o.photo) || len(own) != 1 {
		t.Fatalf("personal settings: %v", own)
	}
	if raw, err := h.icons.Read(o.photo); err != nil || !bytes.Equal(raw, picture(t, 8)) {
		t.Fatalf("wallpaper: %v", err)
	}
	// Nothing readable reached the database file.
	for _, name := range []string{"homeos.db", "homeos.db-wal"} {
		raw, _ := os.ReadFile(filepath.Join(h.dir, name))
		for _, s := range []string{"amp_plaintoken", "hos_plaincode", "sso-client-secret", o.secret} {
			if bytes.Contains(raw, []byte(s)) {
				t.Errorf("%s holds %q in the clear", name, s)
			}
		}
	}
}

// Without "accounts" and "server" only the data comes back, matched by name.
func TestRestoreDataOnly(t *testing.T) {
	o := household(t)
	file := o.export(false)
	h, me := empty(t, "someone")
	me.ok("POST", "/api/users", map[string]string{"username": "KID", "password": kidPw, "role": "user"})
	if err := db.SaveSettingsJSON(h.conn, 2, `{"theme":"mine"}`); err != nil {
		t.Fatal(err)
	}
	_, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
	if pv["moved"] != 1.0 || pv["movedTo"] != "someone" || pv["images"] != 0.0 {
		t.Fatalf("preview: %v", pv)
	}
	code, out := me.upload("/api/backup/restore", file, map[string]string{"password": filePw, "current": "new password", "plan": pv["plan"].(string)})
	if code != 200 || out["signedOut"] != false {
		t.Fatal(code, out)
	}
	me.ok("GET", "/api/account", nil) // still signed in
	if c := h.conf.Get(); c.AppManagerToken != "" || h.applied != 0 {
		t.Fatal("the server settings changed")
	}
	if list, _ := h.auth.Accounts(); len(list) != 2 || list[1].Username != "KID" {
		t.Fatalf("accounts changed: %v", list)
	}
	d, _ := db.ExportBackup(h.conn, "")
	for _, n := range d.Notes {
		if want := map[string]int64{"bossnote": 1, "kidnote": 2}[n.Body]; n.UserID != want {
			t.Errorf("%s belongs to %d", n.Body, n.UserID)
		}
	}
	if own, _ := db.AccountSettings(h.conn); len(own) != 1 || own[2] != `{"theme":"mine"}` {
		t.Fatalf("personal settings changed without the accounts switch: %v", own)
	}
}

// Restoring over a machine in use: accounts of the same name keep their id, the rest go.
func TestRestoreOverMachineInUse(t *testing.T) {
	o := household(t)
	file := o.export(false)
	o.boss.ok("POST", "/api/users", map[string]string{"username": "guest", "password": kidPw, "role": "user"})
	o.boss.ok("PUT", "/api/users/3", map[string]any{"disabled": true})
	guest := o.person()
	if code, _ := guest.login("guest", kidPw, ""); code != 200 {
		t.Fatal(code)
	}
	if _, err := db.SaveNote(o.conn, 4, db.Note{Body: "guestnote"}); err != nil {
		t.Fatal(err)
	}
	var gone []int64
	o.auth.OnUserDeleted(func(id int64) { gone = append(gone, id) })
	_, pv := o.boss.upload("/api/backup/preview", file, map[string]string{"password": filePw})
	if pv["sameMachine"] != true || pv["suggestAll"] != false || fmt.Sprint(pv["removed"]) != "[guest]" {
		t.Fatalf("preview: %v", pv)
	}
	if code, out := o.boss.upload("/api/backup/restore", file, map[string]string{"password": filePw, "current": bossPw, "plan": pv["plan"].(string), "accounts": "true", "server": "true"}); code != 200 {
		t.Fatal(code, out)
	}
	list, _ := o.auth.Accounts()
	if len(list) != 2 || list[0].ID != 1 || list[1].ID != 3 || list[1].Disabled || fmt.Sprint(gone) != "[4]" {
		t.Fatalf("accounts %v, cleaned %v", list, gone)
	}
	if strings.Contains(o.state(), "guest") {
		t.Fatal("something of the removed account is left")
	}
	if code, _ := guest.call("GET", "/api/account", nil); code != 401 {
		t.Fatalf("a session of before still works: %d", code)
	}
	if code, _ := o.boss.call("GET", "/api/account", nil); code != 401 {
		t.Fatalf("a session of before still works: %d", code)
	}
}

// Whatever is refused changes nothing, and Home OS starts again afterwards.
func TestRefusedRestoreChangesNothing(t *testing.T) {
	log.SetOutput(io.Discard)
	defer log.SetOutput(os.Stderr)
	o := household(t)
	file := o.export(true)
	h, me := empty(t, "someone")
	if _, err := db.SaveNote(h.conn, 1, db.Note{Body: "mine"}); err != nil {
		t.Fatal(err)
	}
	before := h.state()
	same := func(name string) {
		t.Helper()
		if after := h.state(); after != before {
			t.Fatalf("%s changed something:\n%s\n---\n%s", name, before, after)
		}
	}
	_, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
	same("a preview")
	good := func() map[string]string {
		return map[string]string{"password": filePw, "current": "new password", "plan": pv["plan"].(string), "accounts": "true", "server": "true"}
	}

	var env map[string]any
	_ = json.Unmarshal(file, &env)
	damaged := bytes.Clone(file)
	i := bytes.Index(damaged, []byte(`"data":"`)) + 500
	if damaged[i] == 'A' {
		damaged[i] = 'B'
	} else {
		damaged[i] = 'A'
	}
	reseal := func(edit func(f *fullBackup)) []byte {
		plain, err := backupfile.Open(context.Background(), file, filePw)
		if err != nil {
			t.Fatal(err)
		}
		var f fullBackup
		if err := json.Unmarshal(plain, &f); err != nil {
			t.Fatal(err)
		}
		edit(&f)
		plain, _ = json.Marshal(f)
		raw, err := backupfile.Seal(context.Background(), plain, filePw)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	env["formatVersion"] = 3
	newer, _ := json.Marshal(env)
	for _, c := range []struct {
		name, code string
		file       []byte
		edit       func(map[string]string)
	}{
		{"wrong file password", "backup_password", file, func(f map[string]string) { f["password"] = "wrong password" }},
		{"no file password", "backup_password", file, func(f map[string]string) { f["password"] = "" }},
		{"one damaged byte", "backup_password", damaged, nil},
		{"half a file", "backup_invalid", file[:len(file)/2], nil},
		{"newer format", "backup_newer", newer, nil},
		{"wrong own password", "wrong_password", file, func(f map[string]string) { f["current"] = "nope" }},
		{"another file than the previewed one", "backup_changed", reseal(func(f *fullBackup) {}), nil},
		{"no preview", "backup_changed", file, func(f map[string]string) { f["plan"] = "" }},
		{"no administrator", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts[0].Role = "user" }), nil},
		{"disabled administrator", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts[0].Disabled = true }), nil},
		{"no accounts", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts = nil }), nil},
		{"repeated name", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts[1].Username = "BOSS" }), nil},
		{"bad 2FA secret", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts[1].TOTPSecret = "!!" }), nil},
		{"bad hash", "backup_invalid", reseal(func(f *fullBackup) { f.Accounts[0].PasswordHash = "x" }), nil},
		{"bad server address", "backup_invalid", reseal(func(f *fullBackup) { f.Server.AppManagerURL = "javascript:1" }), nil},
		{"bad app address", "backup_invalid", reseal(func(f *fullBackup) { f.Data.Apps = []db.App{{ID: "x", Name: "x", LocalURL: "javascript:1"}} }), nil},
		{"bad picture", "backup_invalid", reseal(func(f *fullBackup) { f.Images[0].Data = []byte("<svg>") }), nil},
		{"picture outside its folder", "backup_invalid", reseal(func(f *fullBackup) { f.Images[0].Name = "../homeos.db" }), nil},
		{"no server settings", "backup_invalid", reseal(func(f *fullBackup) { f.Server = nil }), nil},
		{"junk", "backup_invalid", []byte("<html>"), nil},
		{"empty object", "backup_invalid", []byte("{}"), nil},
	} {
		fields := good()
		if c.edit != nil {
			c.edit(fields)
		}
		code, out := me.upload("/api/backup/restore", c.file, fields)
		if code < 400 || out["error"] != c.code {
			t.Errorf("%s: %d %v", c.name, code, out)
		}
		same(c.name)
		// Attempts are limited; that is tested on its own.
		if c.code == "backup_password" || c.code == "wrong_password" {
			me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
		}
	}

	// A write that fails half way: the last table, the settings row, and the accounts.
	for _, at := range []string{"INSERT ON clock_items", "INSERT ON notes", "INSERT ON apps", "INSERT ON users WHEN NEW.username = 'kid'", "INSERT ON settings WHEN NEW.key = 'server_config'", "DELETE ON sessions"} {
		f := reseal(func(f *fullBackup) {
			f.Data.Apps = []db.App{{ID: "x", Name: "x"}}
			f.Data.Cities = []db.ClockCity{{ID: "ck_1", Name: "Hue", TZ: "UTC", UserID: 1}}
		})
		if _, err := h.conn.Exec(`CREATE TRIGGER boom BEFORE ` + strings.Replace(at, " WHEN", " FOR EACH ROW WHEN", 1) + ` BEGIN SELECT RAISE(ABORT, 'disk full'); END`); err != nil {
			t.Fatal(at, err)
		}
		_, now := me.upload("/api/backup/preview", f, map[string]string{"password": filePw})
		fields := good()
		fields["plan"] = now["plan"].(string)
		code, out := me.upload("/api/backup/restore", f, fields)
		if _, err := h.conn.Exec(`DROP TRIGGER boom`); err != nil {
			t.Fatal(err)
		}
		if code != 500 {
			t.Fatalf("%s: %d %v", at, code, out)
		}
		same("a failure at " + at)
	}
	if h.applied != 0 {
		t.Fatal("the running server took refused settings over")
	}
	h = h.restart()
	if after := h.state(); after != before {
		t.Fatal("changed by the restart")
	}
	if code, out := h.person().login("someone", "new password", ""); code != 200 {
		t.Fatal(code, out)
	}
}

// Whatever changes between the preview and the restore is not overwritten silently,
// also when the restore is already running.
func TestRestoreAfterChanges(t *testing.T) {
	o := household(t)
	file := o.export(false)
	h, me := empty(t, "someone")
	if _, err := db.SaveNote(h.conn, 1, db.Note{Body: "first"}); err != nil {
		t.Fatal(err)
	}
	conf := func(edit func(*serverconf.Config)) error {
		c := h.conf.Get()
		edit(&c)
		_, err := h.conf.Save(c)
		return err
	}
	set := func(column string, v any) func() error {
		return func() error {
			_, err := h.conn.Exec(`UPDATE users SET `+column+` = ? WHERE username = 'new'`, v)
			return err
		}
	}
	for _, c := range []struct {
		name string
		do   func() error
	}{
		{"a new note", func() error { _, err := db.SaveNote(h.conn, 1, db.Note{Body: "second"}); return err }},
		{"an edited note", func() error {
			_, err := h.conn.Exec(`UPDATE notes SET body = 'edited' WHERE body = 'second'`)
			return err
		}},
		{"an event", func() error {
			_, err := db.SaveEvent(h.conn, 1, db.Event{Title: "x", Date: "2026-12-30", AllDay: true})
			return err
		}},
		{"an app", func() error { return db.UpsertApp(h.conn, db.App{ID: "a", Name: "A"}) }},
		{"a token", func() error { return conf(func(c *serverconf.Config) { c.AppManagerToken = "amp_other" }) }},
		{"the look", func() error { return db.SaveSettingsJSON(h.conn, 0, `{"theme":"light"}`) }},
		{"an account", func() error {
			me.ok("POST", "/api/users", map[string]string{"username": "new", "password": kidPw, "role": "user"})
			return nil
		}},
		{"a started 2FA setup", set("totp_pending", "x")},
		{"a used 2FA code", set("totp_last", 5)},
		{"a used backup code", set("backup_codes", "[]")},
		{"a Cloudflare block", set("cf_blocked", 1)},
		{"a disabled account", set("disabled", 1)},
	} {
		_, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
		running, err := h.b.open(context.Background(), file, filePw)
		if err != nil {
			t.Fatal(err)
		}
		if err := c.do(); err != nil {
			t.Fatal(c.name, err)
		}
		before := h.state()
		code, out := me.upload("/api/backup/restore", file, map[string]string{"password": filePw, "current": "new password", "plan": pv["plan"].(string), "accounts": "true", "server": "true"})
		if code != 409 || out["error"] != "backup_changed" {
			t.Fatalf("%s: %d %v", c.name, code, out)
		}
		if err := h.b.apply(running, true, true); !errors.Is(err, errChanged) {
			t.Fatalf("%s: applied over it: %v", c.name, err)
		}
		if h.state() != before {
			t.Fatalf("%s: something was written", c.name)
		}
	}
	if err := set("disabled", 0)(); err != nil {
		t.Fatal(err)
	}
	if err := set("cf_blocked", 0)(); err != nil {
		t.Fatal(err)
	}
	// What Home OS writes on its own does not get in the way.
	_, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw})
	if _, err := h.conn.Exec(`UPDATE apps SET container_id = 'recreated'`); err != nil {
		t.Fatal(err)
	}
	if code, _ := h.person().login("new", kidPw, ""); code != 200 {
		t.Fatal(code)
	}
	if code, out := me.upload("/api/backup/restore", file, map[string]string{"password": filePw, "current": "new password", "plan": pv["plan"].(string)}); code != 200 {
		t.Fatal(code, out)
	}
}

// The switches are only on by themselves where nothing was set up yet.
func TestSuggestOnlyOnEmptyMachine(t *testing.T) {
	change := func(h *home, edit func(*serverconf.Config)) error {
		c := h.conf.Get()
		edit(&c)
		_, err := h.conf.Save(c)
		return err
	}
	file := household(t).export(false)
	for name, do := range map[string]func(h *home, me *person) error{
		"": func(_ *home, me *person) error { // a PIN that was taken away again leaves nothing to lose
			me.ok("PUT", "/api/account/pin", map[string]string{"pin": "4711", "password": "new password"})
			me.ok("PUT", "/api/account/pin", map[string]string{"pin": "", "password": "new password"})
			return nil
		},
		"PIN": func(_ *home, me *person) error {
			me.ok("PUT", "/api/account/pin", map[string]string{"pin": "4711", "password": "new password"})
			return nil
		},
		"2FA": func(_ *home, me *person) error {
			_, out := me.call("POST", "/api/account/totp/setup", map[string]string{"password": "new password"})
			me.ok("POST", "/api/account/totp/enable", map[string]string{"code": otpAt(t, out["secret"].(string), time.Now())})
			return nil
		},
		"app":  func(h *home, _ *person) error { return db.UpsertApp(h.conn, db.App{ID: "a", Name: "A"}) },
		"note": func(h *home, _ *person) error { _, err := db.SaveNote(h.conn, 1, db.Note{Body: "x"}); return err },
		"sso":  func(h *home, _ *person) error { return db.SetKV(h.conn, "auth_oidc_config", `{}`) },
		"token": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.AppManagerToken = "amp_x" })
		},
		"AppManager address": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.AppManagerURL = "http://192.168.1.10:8900" })
		},
		"OmniDrive address": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.OmniDriveURL = "http://192.168.1.10:8080" })
		},
		"backup folder": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.OmniDriveBackup.Folder = "/b" })
		},
		"Bark": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.Notify.BarkServer = "https://bark.example.com" })
		},
		"LAN IP": func(h *home, _ *person) error {
			return change(h, func(c *serverconf.Config) { c.LanIP = "192.168.1.10" })
		},
		"shared look":   func(h *home, _ *person) error { return db.SaveSettingsJSON(h.conn, 0, `{"theme":"dark"}`) },
		"personal look": func(h *home, _ *person) error { return db.SaveSettingsJSON(h.conn, 1, `{"theme":"dark"}`) },
		"timer": func(h *home, _ *person) error {
			item, _ := db.DecodeClockItem("timer", []byte(`{"durationMs":60000}`))
			_, err := db.SaveClockItem(h.conn, 1, "timer", "", item)
			return err
		},
		"notification device": func(h *home, _ *person) error { return db.SetKV(h.conn, "webpush_subs", "v1:x") },
		"account": func(_ *home, me *person) error {
			me.ok("POST", "/api/users", map[string]string{"username": "new", "password": kidPw, "role": "user"})
			return nil
		},
	} {
		h, me := empty(t, "someone")
		if err := do(h, me); err != nil {
			t.Fatal(name, err)
		}
		if _, pv := me.upload("/api/backup/preview", file, map[string]string{"password": filePw}); pv["suggestAll"] != (name == "") {
			t.Errorf("%q: suggestAll = %v", name, pv["suggestAll"])
		}
	}
}

func TestFilePasswordAttemptsAreLimited(t *testing.T) {
	o := household(t)
	file := o.export(false)
	last := 0
	for range 8 {
		last, _ = o.boss.upload("/api/backup/preview", file, map[string]string{"password": "wrong password"})
	}
	if last != 429 {
		t.Fatalf("no limit: %d", last)
	}
	if code, _ := o.boss.upload("/api/backup/preview", file, map[string]string{"password": filePw}); code != 429 {
		t.Fatalf("the limit is open for the right password: %d", code)
	}
}

// Files of older versions have a preview too, and never touch accounts or settings.
func TestRestorePlainFile(t *testing.T) {
	h, me := empty(t, "someone")
	code, pv := me.upload("/api/backup/preview", []byte(otherMachine), nil)
	if code != 200 || pv["encrypted"] != false || pv["moved"] != 3.0 || fmt.Sprint(pv["appNames"]) != "[New]" || len(pv["accounts"].([]any)) != 0 {
		t.Fatal(code, pv)
	}
	code, out := me.upload("/api/backup/restore", []byte(otherMachine), map[string]string{"current": "new password", "plan": pv["plan"].(string), "accounts": "true", "server": "true"})
	if code != 200 || out["signedOut"] != false {
		t.Fatal(code, out)
	}
	if list, _ := h.auth.Accounts(); len(list) != 1 {
		t.Fatal(list)
	}
	d, _ := db.ExportBackup(h.conn, "")
	if len(d.Notes) != 1 || d.Notes[0].UserID != 1 || len(d.Apps) != 1 {
		t.Fatalf("%+v", d)
	}
	h.restart()
}

// A password that looks like a sealed value must not end up in the clear, or stop
// the next start.
func TestBackupPasswordLooksSealed(t *testing.T) {
	o := household(t)
	const pw = "v1:my-password"
	o.boss.ok("POST", "/api/omnidrive/backup/password", map[string]string{"password": pw, "current": bossPw})
	if kv, _ := db.GetKV(o.conn, "server_config"); strings.Contains(kv, pw) {
		t.Fatal("stored in the clear")
	}
	if got := o.restart().conf.Get().OmniDriveBackup.Password; got != pw {
		t.Fatalf("after a restart: %q", got)
	}
}

func TestOmniDriveBackupPassword(t *testing.T) {
	o := household(t)
	var got []byte
	od := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got, _ = io.ReadAll(r.Body)
		_, _ = w.Write([]byte(`{"ok":true,"file":"/b/home-os-backup.json","kept":1}`))
	}))
	defer od.Close()
	c := o.conf.Get()
	c.OmniDriveBackup.Folder = "/b"
	if _, err := o.conf.Save(c); err != nil {
		t.Fatal(err)
	}
	last := ""
	job := &omniDriveBackup{od: omnidrive.New(), base: func(context.Context) string { return od.URL }, conf: o.conf.Get, export: o.b.omniDrive,
		loadLast: func() string { return last }, saveLast: func(v string) { last = v }}
	if res := job.run(context.Background()); !res.OK || res.Sealed || !bytes.Contains(got, []byte("kidnote")) || bytes.Contains(got, []byte("amp_")) {
		t.Fatalf("plain: %+v", res)
	}
	if code, _ := o.boss.call("POST", "/api/omnidrive/backup/password", map[string]string{"password": filePw, "current": "nope"}); code != 401 {
		t.Fatal(code)
	}
	if code, _ := o.boss.call("POST", "/api/omnidrive/backup/password", map[string]string{"password": "short", "current": bossPw}); code != 400 {
		t.Fatal(code)
	}
	out := o.boss.ok("POST", "/api/omnidrive/backup/password", map[string]string{"password": filePw, "current": bossPw})
	if raw, _ := json.Marshal(out); bytes.Contains(raw, []byte(filePw)) || !bytes.Contains(raw, []byte(`"passwordSet":true`)) {
		t.Fatalf("answer: %s", raw)
	}
	if kv, _ := db.GetKV(o.conn, "server_config"); strings.Contains(kv, filePw) {
		t.Fatal("the password is stored in the clear")
	}
	o.home = o.restart() // it survives a restart
	job.conf, job.export = o.conf.Get, o.b.omniDrive
	if res := job.run(context.Background()); !res.OK || !res.Sealed || bytes.Contains(got, []byte("kidnote")) {
		t.Fatalf("encrypted: %+v", res)
	}
	if _, err := o.b.open(context.Background(), got, filePw); err != nil {
		t.Fatal(err)
	}
}
