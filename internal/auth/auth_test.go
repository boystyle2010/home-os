package auth

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

func TestHashSecret(t *testing.T) {
	h, err := hashSecret("correct horse")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "pbkdf2_sha512$210000$") || strings.Contains(h, "correct") {
		t.Fatalf("unexpected hash format: %s", h)
	}
	if !checkSecret(h, "correct horse") || checkSecret(h, "wrong") {
		t.Fatal("checkSecret mismatch")
	}
	if checkSecret("", "") || checkSecret(dummyHash, "") || checkSecret("garbage", "x") {
		t.Fatal("empty, dummy or malformed hash must never match")
	}
	h2, _ := hashSecret("correct horse")
	if h == h2 {
		t.Fatal("hashes must be salted")
	}
}

func TestTOTP(t *testing.T) {
	// RFC 6238 test vector (SHA1): secret "12345678901234567890", T=59 → 94287082 (8 digits) → 287082.
	secret := "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
	code, err := totpCode(secret, 59/30)
	if err != nil || code != "287082" {
		t.Fatalf("totpCode = %q, %v", code, err)
	}
	now := time.Unix(59, 0)
	counter, ok := verifyTOTP(secret, "287 082", 0, now)
	if !ok || counter != 1 {
		t.Fatalf("verify failed: %d %v", counter, ok)
	}
	if _, ok := verifyTOTP(secret, "287082", counter, now); ok {
		t.Fatal("a used code must not work twice")
	}
	if _, ok := verifyTOTP(secret, "000000", 0, now); ok {
		t.Fatal("wrong code accepted")
	}
}

func TestBackupCodes(t *testing.T) {
	codes, stored, err := newBackupCodes()
	if err != nil || len(codes) != 10 || backupCount(stored) != 10 {
		t.Fatalf("codes %v err %v", codes, err)
	}
	rest, ok := useBackupCode(stored, strings.ToLower(codes[3]))
	if !ok || backupCount(rest) != 9 {
		t.Fatal("backup code not accepted")
	}
	if _, ok := useBackupCode(rest, codes[3]); ok {
		t.Fatal("backup code reused")
	}
}

func TestLimiter(t *testing.T) {
	l := newLimiter()
	for i := 0; i < 5; i++ {
		if l.wait("k") > 0 {
			t.Fatalf("blocked after %d failures", i)
		}
		l.fail("k")
	}
	l.fail("k")
	if l.wait("k") <= 0 {
		t.Fatal("not blocked after repeated failures")
	}
	l.reset("k")
	if l.wait("k") > 0 {
		t.Fatal("reset did not clear")
	}
}

func TestHoldSerializes(t *testing.T) {
	l := newLimiter()
	var mu sync.Mutex
	in, max := 0, 0
	var wg sync.WaitGroup
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, release := l.Hold("ip:1", "user:a")
			defer release()
			mu.Lock()
			in++
			if in > max {
				max = in
			}
			mu.Unlock()
			time.Sleep(15 * time.Millisecond)
			mu.Lock()
			in--
			mu.Unlock()
		}()
	}
	wg.Wait()
	if max != 1 {
		t.Fatalf("concurrent attempts %d", max)
	}
}

func TestSealer(t *testing.T) {
	dir := t.TempDir()
	s, err := newSealer(dir)
	if err != nil {
		t.Fatal(err)
	}
	sealed, _ := s.seal("top secret")
	if strings.Contains(sealed, "top secret") {
		t.Fatal("not encrypted")
	}
	s2, _ := newSealer(dir) // same key file
	if plain, err := s2.open(sealed); err != nil || plain != "top secret" {
		t.Fatalf("open = %q %v", plain, err)
	}
}

// ---- HTTP flows ----

type client struct {
	t   *testing.T
	srv *httptest.Server
	c   *http.Client
}

func newServer(t *testing.T) (*Manager, *httptest.Server) {
	t.Helper()
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	m, err := NewManager(conn, nil, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	m.Register(mux)
	mux.HandleFunc("GET /api/private", m.Protect(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	mux.HandleFunc("GET /api/admin", m.Admin(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return m, srv
}

func newClient(t *testing.T, srv *httptest.Server) *client {
	jar, _ := cookiejar.New(nil)
	return &client{t: t, srv: srv, c: &http.Client{Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func (c *client) do(method, path string, body any) (int, map[string]any) {
	c.t.Helper()
	var rd *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	} else {
		rd = bytes.NewReader(nil)
	}
	req, _ := http.NewRequest(method, c.srv.URL+path, rd)
	res, err := c.c.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return res.StatusCode, out
}

func (c *client) status() map[string]any {
	_, s := c.do("GET", "/api/auth/status", nil)
	return s
}

func TestAccountFlow(t *testing.T) {
	m, srv := newServer(t)
	admin := newClient(t, srv)

	if s := admin.status(); s["setup"] != true || s["authenticated"] != false {
		t.Fatalf("fresh install status: %v", s)
	}
	if code, _ := admin.do("GET", "/api/private", nil); code != 401 {
		t.Fatalf("private API open before setup: %d", code)
	}
	if code, r := admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "nope"}); code != 400 || r["error"] != "password_mismatch" {
		t.Fatalf("mismatch: %d %v", code, r)
	}
	if code, r := admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"}); code != 200 {
		t.Fatalf("setup: %d %v", code, r)
	}
	if s := admin.status(); s["setup"] != false || s["authenticated"] != true {
		t.Fatalf("after setup: %v", s)
	}
	// A second setup is refused.
	other := newClient(t, srv)
	if code, _ := other.do("POST", "/api/auth/setup", map[string]string{"username": "evil", "password": "longpassword", "confirm": "longpassword"}); code != 409 {
		t.Fatalf("second setup allowed: %d", code)
	}

	// Admin creates a user; the user signs in.
	if code, r := admin.do("POST", "/api/users", map[string]string{"username": "kid", "password": "kidpassword"}); code != 200 || r["role"] != "user" {
		t.Fatalf("create user: %d %v", code, r)
	}
	if code, r := admin.do("POST", "/api/users", map[string]string{"username": "KID", "password": "kidpassword"}); code != 409 {
		t.Fatalf("duplicate (case-insensitive) user: %d %v", code, r)
	}
	kid := newClient(t, srv)
	if code, r := kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "wrongpass"}); code != 401 || r["error"] != "invalid_credentials" {
		t.Fatalf("wrong password: %d %v", code, r)
	}
	if code, r := kid.do("POST", "/api/auth/login", map[string]any{"username": "nobody", "password": "wrongpass"}); code != 401 || r["error"] != "invalid_credentials" {
		t.Fatalf("unknown user: %d %v", code, r)
	}
	if code, _ := kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "kidpassword", "remember": true}); code != 200 {
		t.Fatal("kid sign in failed")
	}
	if code, _ := kid.do("GET", "/api/private", nil); code != 204 {
		t.Fatalf("kid private: %d", code)
	}
	if code, _ := kid.do("GET", "/api/admin", nil); code != 403 {
		t.Fatalf("kid reached admin API: %d", code)
	}
	if code, _ := kid.do("GET", "/api/users", nil); code != 403 {
		t.Fatalf("kid listed users: %d", code)
	}

	// PIN: set, lock, wrong PIN, right PIN.
	if code, r := kid.do("PUT", "/api/account/pin", map[string]string{"password": "bad", "pin": "1234"}); code != 401 || r["error"] != "wrong_password" {
		t.Fatalf("pin with bad password: %d %v", code, r)
	}
	if code, r := kid.do("PUT", "/api/account/pin", map[string]string{"password": "kidpassword", "pin": "1234"}); code != 200 || r["pinEnabled"] != true {
		t.Fatalf("set pin: %d %v", code, r)
	}
	kid.do("POST", "/api/auth/lock", nil)
	if s := kid.status(); s["locked"] != true || s["signedIn"] != true || s["authenticated"] != false {
		t.Fatalf("after lock: %v", s)
	}
	if code, _ := kid.do("GET", "/api/private", nil); code != 401 {
		t.Fatalf("locked session reached API: %d", code)
	}
	if code, r := kid.do("POST", "/api/auth/pin", map[string]string{"pin": "0000"}); code != 401 || r["attemptsLeft"] != float64(4) {
		t.Fatalf("wrong pin: %d %v", code, r)
	}
	if code, _ := kid.do("POST", "/api/auth/pin", map[string]string{"pin": "1234"}); code != 200 {
		t.Fatal("right pin refused")
	}
	if code, _ := kid.do("GET", "/api/private", nil); code != 204 {
		t.Fatal("unlocked session refused")
	}
	// Five wrong PINs sign the device out.
	kid.do("POST", "/api/auth/lock", nil)
	var r map[string]any
	for i := 0; i < maxPinFailures; i++ {
		_, r = kid.do("POST", "/api/auth/pin", map[string]string{"pin": "9999"})
	}
	if r["error"] != "pin_locked_out" || kid.status()["signedIn"] != false {
		t.Fatalf("not signed out after %d wrong PINs: %v", maxPinFailures, r)
	}

	// Change password: other sessions end, the current one stays.
	kid2 := newClient(t, srv)
	kid2.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "kidpassword"})
	kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "kidpassword"})
	if code, r := kid.do("PUT", "/api/account/password", map[string]string{"current": "kidpassword", "new": "newkidpassword", "confirm": "newkidpassword"}); code != 200 {
		t.Fatalf("change password: %d %v", code, r)
	}
	if kid.status()["authenticated"] != true || kid2.status()["signedIn"] != false {
		t.Fatal("password change should keep this session and end the others")
	}

	// Admin resets the kid's password and disables / deletes.
	_, users := admin.do("GET", "/api/users", nil)
	_ = users
	kidUser, _ := m.st.userByName("kid")
	id := "/api/users/" + itoa(kidUser.ID)
	if code, _ := admin.do("PUT", id, map[string]any{"password": "resetpassword"}); code != 200 {
		t.Fatal("admin reset password")
	}
	if kid.status()["signedIn"] != false {
		t.Fatal("password reset should sign the user out")
	}
	if code, _ := kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "resetpassword"}); code != 200 {
		t.Fatal("sign in with reset password")
	}
	admin.do("PUT", id, map[string]any{"disabled": true})
	if kid.status()["signedIn"] != false {
		t.Fatal("disabled user still signed in")
	}
	if code, r := kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "resetpassword"}); code != 403 || r["error"] != "account_disabled" {
		t.Fatalf("disabled sign in: %d %v", code, r)
	}

	// The last administrator cannot be demoted, disabled or deleted.
	bossUser, _ := m.st.userByName("boss")
	bid := "/api/users/" + itoa(bossUser.ID)
	if code, _ := admin.do("PUT", bid, map[string]any{"role": "user"}); code != 409 {
		t.Fatal("last admin demoted")
	}
	if code, _ := admin.do("DELETE", bid, nil); code != 409 {
		t.Fatal("admin deleted self")
	}
	if code, _ := admin.do("DELETE", id, nil); code != 200 {
		t.Fatal("delete user")
	}
	// Admin changes own password.
	if code, _ := admin.do("PUT", "/api/account/password", map[string]string{"current": "longpassword", "new": "evenlongerpassword", "confirm": "evenlongerpassword"}); code != 200 {
		t.Fatal("admin change own password")
	}
}

func TestTOTPLogin(t *testing.T) {
	m, srv := newServer(t)
	c := newClient(t, srv)
	c.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	code, setup := c.do("POST", "/api/account/totp/setup", map[string]string{"password": "longpassword"})
	if code != 200 || !strings.HasPrefix(setup["uri"].(string), "otpauth://totp/") {
		t.Fatalf("totp setup: %d %v", code, setup)
	}
	secret := setup["secret"].(string)
	now := time.Now().Unix() / 30
	cur, _ := totpCode(secret, now)
	code, en := c.do("POST", "/api/account/totp/enable", map[string]string{"code": cur})
	if code != 200 {
		t.Fatalf("enable: %d %v", code, en)
	}
	backups := en["backupCodes"].([]any)
	u, _ := m.st.userByName("boss")
	if !u.TOTPEnabled || strings.Contains(u.totpSecret, secret) {
		t.Fatal("TOTP secret must be stored encrypted")
	}

	d := newClient(t, srv)
	_, r := d.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword"})
	if r["otpRequired"] != true || d.status()["signedIn"] != false {
		t.Fatalf("second step not asked: %v", r)
	}
	if code, _ := d.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword", "otp": "000000"}); code != 401 {
		t.Fatal("bad otp accepted")
	}
	if code, _ := d.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword", "otp": backups[0]}); code != 200 {
		t.Fatal("backup code refused")
	}
	e := newClient(t, srv)
	if code, _ := e.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword", "otp": backups[0]}); code != 401 {
		t.Fatal("backup code reused")
	}
}

func TestLegacyPinMigration(t *testing.T) {
	m, srv := newServer(t)
	_ = db.SetKV(m.conn, legacyPinHashKey, "salt:"+sha256hex("salt:4321"))
	c := newClient(t, srv)
	if s := c.status(); s["setupNeedsPin"] != true {
		t.Fatalf("legacy PIN not reported: %v", s)
	}
	body := map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword", "pin": "1111"}
	if code, _ := c.do("POST", "/api/auth/setup", body); code != 401 {
		t.Fatal("setup without the old PIN")
	}
	body["pin"] = "4321"
	if code, r := c.do("POST", "/api/auth/setup", body); code != 200 {
		t.Fatalf("setup with old PIN: %d %v", code, r)
	}
	u, _ := m.st.userByName("boss")
	if !u.PinEnabled || !checkSecret(u.pinHash, "4321") || m.legacyPinHash() != "" {
		t.Fatal("old PIN not migrated to the admin")
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

func sha256hex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}
