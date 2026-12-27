package harelay

// Keeping the Home Assistant sign-in.
//
// Home Assistant's frontend keeps its tokens in the browser (localStorage "hassTokens").
// In the Home OS frame that storage belongs to another site's frame, and Safari / home
// screen apps may drop it when the app is closed: Home Assistant then asks for the password
// every time. The relay remembers the refresh token Home Assistant hands out at sign-in
// (the answer to POST /auth/token, grant_type=authorization_code) on the Home OS server,
// and when the frame's storage is empty it gives it back to the page before Home
// Assistant's own scripts start (/__homeos/restore.js, added to Home Assistant's HTML).
// Home Assistant then gets a fresh access token with it as usual.
//
// Only requests with a relay session (Home OS ticket) can read it. Signing out in Home
// Assistant (token revoked) or a refresh token Home Assistant refuses forgets it, and so
// does turning the relay's "remember" off in Home OS.

import (
	"bytes"
	"compress/gzip"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
)

// LoginStore keeps the remembered sign-ins (JSON) on the Home OS server.
// With a 32-byte Key the JSON is sealed with AES-256-GCM ("v1:" + base64(nonce|data)),
// so the Home Assistant refresh tokens are not readable from the database alone.
// Plain JSON saved by older versions is sealed by SealStored. Without a key nothing is
// remembered: a token is never written as plain text.
type LoginStore struct {
	Load func() string
	Save func(string) error
	Key  []byte
}

const sealPrefix = "v1:"

func (s *LoginStore) aead() cipher.AEAD {
	if len(s.Key) != 32 {
		return nil
	}
	b, err := aes.NewCipher(s.Key)
	if err != nil {
		return nil
	}
	g, err := cipher.NewGCM(b)
	if err != nil {
		return nil
	}
	return g
}

// open returns the stored JSON ("" when empty or not readable with this key).
func (s *LoginStore) open(raw string) string {
	if !strings.HasPrefix(raw, sealPrefix) {
		return raw
	}
	g := s.aead()
	data, err := base64.StdEncoding.DecodeString(raw[len(sealPrefix):])
	if g == nil || err != nil || len(data) < g.NonceSize() {
		return ""
	}
	plain, err := g.Open(nil, data[:g.NonceSize()], data[g.NonceSize():], []byte("ha_relay_logins"))
	if err != nil {
		return ""
	}
	return string(plain)
}

func (s *LoginStore) seal(plain string) (string, error) {
	g := s.aead()
	if g == nil {
		return "", errors.New("no key to seal the sign-ins")
	}
	nonce := make([]byte, g.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	out := g.Seal(nonce, nonce, []byte(plain), []byte("ha_relay_logins"))
	return sealPrefix + base64.StdEncoding.EncodeToString(out), nil
}

// SealStored seals sign-ins an older version left as plain text; true when it changed
// something. Without a key they are forgotten: Home Assistant asks to sign in again.
func (s *LoginStore) SealStored() (bool, error) {
	raw := s.Load()
	if raw == "" || strings.HasPrefix(raw, sealPrefix) {
		return false, nil
	}
	sealed, err := s.seal(raw)
	if err != nil {
		log.Printf("ha relay: %v, the remembered Home Assistant sign-ins are forgotten", err)
		sealed = ""
	}
	return true, s.Save(sealed)
}

// LoginInfo describes one remembered sign-in, without its token.
type LoginInfo struct {
	Address string `json:"address"`
	Saved   int64  `json:"saved"`
}

// savedLogin is one Home Assistant sign-in, per relay address (Home Assistant binds a
// refresh token to the client_id, i.e. the address the page was opened on).
type savedLogin struct {
	RefreshToken string `json:"refresh_token"`
	Saved        int64  `json:"saved"`
}

const maxFormBody = 64 << 10

var errEncoding = errors.New("unsupported content encoding")

// SetLoginStore turns on remembering the Home Assistant sign-in.
func (r *Relay) SetLoginStore(s *LoginStore) {
	r.mu.Lock()
	r.store = s
	r.mu.Unlock()
}

func (r *Relay) loginStore() *LoginStore {
	r.mu.Lock()
	s := r.store
	r.mu.Unlock()
	return s
}

// loadAll returns the remembered sign-ins, keyed by Home OS user id, then by
// the address the page was opened on. A flat map from older versions is user "0"
// until AdoptLegacy moves it to the first administrator. nil when remembering is off.
func (r *Relay) loadAll() (*LoginStore, map[string]map[string]savedLogin) {
	s := r.loginStore()
	if s == nil || !r.conf().Remember {
		return nil, nil
	}
	return s, parseLogins(s.open(s.Load()))
}

func parseLogins(raw string) map[string]map[string]savedLogin {
	out := map[string]map[string]savedLogin{}
	if strings.TrimSpace(raw) == "" {
		return out
	}
	var probe map[string]json.RawMessage
	if json.Unmarshal([]byte(raw), &probe) != nil {
		return out
	}
	legacy := map[string]savedLogin{}
	for k, v := range probe {
		var one savedLogin
		if json.Unmarshal(v, &one) == nil && one.RefreshToken != "" {
			legacy[k] = one
			continue
		}
		var inner map[string]savedLogin
		if json.Unmarshal(v, &inner) != nil {
			continue
		}
		cleaned := map[string]savedLogin{}
		for ak, av := range inner {
			if av.RefreshToken != "" {
				cleaned[ak] = av
			}
		}
		if len(cleaned) > 0 {
			out[k] = cleaned
		}
	}
	if len(legacy) > 0 {
		if out["0"] == nil {
			out["0"] = map[string]savedLogin{}
		}
		for k, v := range legacy {
			out["0"][k] = v
		}
	}
	return out
}

func (r *Relay) saveAll(s *LoginStore, db map[string]map[string]savedLogin) {
	if len(db) == 0 {
		_ = s.Save("")
		return
	}
	b, _ := json.Marshal(db)
	sealed, err := s.seal(string(b))
	if err != nil {
		log.Printf("ha relay: %v, this Home Assistant sign-in is not remembered", err)
		if strings.HasPrefix(s.Load(), sealPrefix) {
			return // readable again when the key file is back
		}
		sealed = ""
	}
	_ = s.Save(sealed)
}

// LoginOwners lists every remembered sign-in by account, whatever the "remember" setting.
func (r *Relay) LoginOwners() map[int64][]LoginInfo {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	out := map[int64][]LoginInfo{}
	s := r.loginStore()
	if s == nil {
		return out
	}
	for key, m := range parseLogins(s.open(s.Load())) {
		id, err := strconv.ParseInt(key, 10, 64)
		if err != nil {
			continue
		}
		for addr, l := range m {
			out[id] = append(out[id], LoginInfo{Address: addr, Saved: l.Saved})
		}
	}
	return out
}

// ForgetUserLogin drops one sign-in of an account, whatever the "remember" setting.
func (r *Relay) ForgetUserLogin(userID int64, address string) bool {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	s := r.loginStore()
	if s == nil {
		return false
	}
	db, key := parseLogins(s.open(s.Load())), strconv.FormatInt(userID, 10)
	if _, ok := db[key][address]; !ok {
		return false
	}
	delete(db[key], address)
	if len(db[key]) == 0 {
		delete(db, key)
	}
	r.saveAll(s, db)
	return true
}

// ForgetUser drops every sign-in of a deleted account, whatever the "remember" setting.
func (r *Relay) ForgetUser(userID int64) {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	s := r.loginStore()
	if s == nil {
		return
	}
	db, key := parseLogins(s.open(s.Load())), strconv.FormatInt(userID, 10)
	if _, ok := db[key]; ok {
		delete(db, key)
		r.saveAll(s, db)
	}
}

func (r *Relay) bucket(userID int64) (*LoginStore, map[string]savedLogin) {
	s, db := r.loadAll()
	if s == nil {
		return nil, nil
	}
	return s, db[strconv.FormatInt(userID, 10)]
}

func (r *Relay) updateLogins(userID int64, fn func(map[string]savedLogin) bool) {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	s, db := r.loadAll()
	if s == nil {
		return
	}
	key := strconv.FormatInt(userID, 10)
	m := db[key]
	if m == nil {
		m = map[string]savedLogin{}
	}
	if !fn(m) {
		return
	}
	if len(m) == 0 {
		delete(db, key)
	} else {
		db[key] = m
	}
	r.saveAll(s, db)
}

// AdoptLegacy gives sign-ins saved before they were bound to an account (user 0)
// to the first administrator.
func (r *Relay) AdoptLegacy(adminID int64) {
	if adminID <= 0 {
		return
	}
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	s := r.loginStore()
	if s == nil {
		return
	}
	db := parseLogins(s.open(s.Load()))
	src := db["0"]
	if len(src) == 0 {
		return
	}
	key := strconv.FormatInt(adminID, 10)
	if db[key] == nil {
		db[key] = map[string]savedLogin{}
	}
	for k, v := range src {
		if _, exists := db[key][k]; !exists {
			db[key][k] = v
		}
	}
	delete(db, "0")
	r.saveAll(s, db)
}

// ForgetLogins drops every remembered Home Assistant sign-in.
// It works whatever the "remember" setting (turning it off calls this).
func (r *Relay) ForgetLogins() {
	r.loginMu.Lock()
	defer r.loginMu.Unlock()
	s := r.loginStore()
	if s != nil && s.Load() != "" {
		_ = s.Save("")
	}
}

// ForgetLogin drops one account's sign-in for one address; false when there was none.
func (r *Relay) ForgetLogin(userID int64, address string) bool {
	found := false
	r.updateLogins(userID, func(m map[string]savedLogin) bool {
		if _, ok := m[address]; ok {
			delete(m, address)
			found = true
		}
		return found
	})
	return found
}

// Logins lists one account's remembered sign-ins (address = Home Assistant client_id), newest first.
func (r *Relay) Logins(userID int64) []LoginInfo {
	_, m := r.bucket(userID)
	out := make([]LoginInfo, 0, len(m))
	for k, v := range m {
		out = append(out, LoginInfo{Address: k, Saved: v.Saved})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Saved > out[j].Saved })
	return out
}

// HasLogin tells whether this account has a remembered Home Assistant sign-in.
func (r *Relay) HasLogin(userID int64) bool {
	_, m := r.bucket(userID)
	return len(m) > 0
}

// tokenRequest is what the relay needs from a POST /auth/token form.
type tokenRequest struct {
	grant, clientID, action, token, refresh string
	userID                                  int64
}

// readTokenRequest reads the form of POST /auth/token and puts the body back.
func readTokenRequest(req *http.Request) *tokenRequest {
	if req.Method != http.MethodPost || req.URL.Path != "/auth/token" || req.Body == nil {
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(req.Body, maxFormBody+1))
	req.Body.Close()
	req.Body = io.NopCloser(bytes.NewReader(body))
	if err != nil || len(body) > maxFormBody {
		return nil
	}
	// Home Assistant's frontend posts FormData (multipart); other clients a plain form.
	tmp, err := http.NewRequest(http.MethodPost, "/auth/token", bytes.NewReader(body))
	if err != nil {
		return nil
	}
	tmp.Header.Set("Content-Type", req.Header.Get("Content-Type"))
	if strings.HasPrefix(strings.ToLower(tmp.Header.Get("Content-Type")), "multipart/") {
		err = tmp.ParseMultipartForm(maxFormBody)
	} else {
		err = tmp.ParseForm()
	}
	if err != nil {
		return nil
	}
	f := tmp.Form
	return &tokenRequest{grant: f.Get("grant_type"), clientID: f.Get("client_id"), action: f.Get("action"), token: f.Get("token"), refresh: f.Get("refresh_token")}
}

// afterToken learns from Home Assistant's answer to POST /auth/token.
func (r *Relay) afterToken(tr *tokenRequest, resp *http.Response) {
	switch {
	case tr.action == "revoke" && tr.token != "":
		// Signed out in Home Assistant.
		r.updateLogins(tr.userID, func(m map[string]savedLogin) bool {
			changed := false
			for k, v := range m {
				if v.RefreshToken == tr.token {
					delete(m, k)
					changed = true
				}
			}
			return changed
		})
	case tr.grant == "authorization_code" && tr.clientID != "" && resp.StatusCode == http.StatusOK:
		body, err := readBody(resp)
		if err != nil {
			return
		}
		var tok struct {
			RefreshToken string `json:"refresh_token"`
		}
		if json.Unmarshal(body, &tok) != nil || tok.RefreshToken == "" {
			return
		}
		r.updateLogins(tr.userID, func(m map[string]savedLogin) bool {
			m[tr.clientID] = savedLogin{RefreshToken: tok.RefreshToken, Saved: r.now().Unix()}
			return true
		})
	case tr.grant == "refresh_token" && tr.refresh != "" && resp.StatusCode >= 400 && resp.StatusCode < 500:
		// Home Assistant refused a refresh token (revoked / expired): forget the one
		// remembered for this address so the page shows Home Assistant's sign-in.
		r.updateLogins(tr.userID, func(m map[string]savedLogin) bool {
			if v, ok := m[tr.clientID]; !ok || v.RefreshToken != tr.refresh {
				return false
			}
			delete(m, tr.clientID)
			return true
		})
	}
}

// readBody reads a response body (gunzipping it if needed) and puts it back unencoded.
func readBody(resp *http.Response) ([]byte, error) {
	var rd io.Reader = resp.Body
	enc := resp.Header.Get("Content-Encoding")
	gz := strings.EqualFold(enc, "gzip")
	if enc != "" && !gz && !strings.EqualFold(enc, "identity") {
		return nil, errEncoding
	}
	if gz {
		z, err := gzip.NewReader(resp.Body)
		if err != nil {
			return nil, err
		}
		rd = z
	}
	body, err := io.ReadAll(io.LimitReader(rd, 8<<20))
	resp.Body.Close()
	resp.Body = io.NopCloser(bytes.NewReader(body))
	if gz {
		resp.Header.Del("Content-Encoding")
	}
	resp.ContentLength = int64(len(body))
	resp.Header.Set("Content-Length", strconv.Itoa(len(body)))
	return body, err
}

// ThemeCookie keeps Home OS's light / dark (sent with the ticket) for Home Assistant's
// first paint: its launch screen and background follow the phone's setting otherwise.
const ThemeCookie = "hos_ha_theme"

func themeOf(req *http.Request) string {
	if c, err := req.Cookie(ThemeCookie); err == nil && (c.Value == "dark" || c.Value == "light") {
		return c.Value
	}
	return ""
}

// themeStyle paints Home Assistant's page and launch screen in Home OS's light / dark until
// Home Assistant's own theme sets --primary-background-color.
var themeStyle = map[string]string{
	"dark":  `<style>html{background-color:var(--primary-background-color,#111)!important;color:var(--primary-text-color,#e1e1e1)}body #ha-launch-screen{background-color:var(--primary-background-color,#111)!important;color:#e1e1e1}</style>`,
	"light": `<style>html{background-color:var(--primary-background-color,#fafafa)!important;color:var(--primary-text-color,#212121)}body #ha-launch-screen{background-color:var(--primary-background-color,#fafafa)!important;color:#212121}</style>`,
}

const restoreTag = `<script src="` + PathPrefix + `restore.js"></script>`

// noScrollbarStyle hides the scrollbars of Home Assistant's page inside Home OS (iOS draws the
// framed page's scrollbar fixed at the right edge; Home OS hides its own the same way). It only
// reaches the page and Home Assistant's light DOM, not scrollers inside its shadow roots.
const noScrollbarStyle = `<style>html,body{scrollbar-width:none}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0}</style>`

// injectRestore adds the restore script at the top of Home Assistant's HTML pages, so it
// runs before Home Assistant's own scripts read the tokens.
func (r *Relay) injectRestore(req *http.Request, resp *http.Response) {
	if req.Method != http.MethodGet || resp.StatusCode != http.StatusOK ||
		!strings.HasPrefix(strings.ToLower(resp.Header.Get("Content-Type")), "text/html") {
		return
	}
	theme := themeOf(req)
	uid, hasSession := r.sessionUser(req)
	if theme == "" && (!hasSession || !r.HasLogin(uid)) {
		return
	}
	body, err := readBody(resp)
	if err != nil {
		return
	}
	i := bytes.Index(bytes.ToLower(body), []byte("<head>"))
	if i < 0 {
		return
	}
	i += len("<head>")
	tag := themeStyle[theme] + noScrollbarStyle + restoreTag
	out := make([]byte, 0, len(body)+len(tag))
	out = append(append(append(out, body[:i]...), tag...), body[i:]...)
	resp.Body = io.NopCloser(bytes.NewReader(out))
	resp.ContentLength = int64(len(out))
	resp.Header.Set("Content-Length", strconv.Itoa(len(out)))
	resp.Header.Del("ETag")
}

// restoreScript gives the remembered sign-in back to the page when its storage has none.
// window.__tokenCache is where Home Assistant's frontend looks first, so it works even
// when the frame's storage can't be written.
func (r *Relay) restoreScript(w http.ResponseWriter, req *http.Request) {
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	tokens := map[string]string{}
	if uid, ok := r.sessionUser(req); ok {
		_, m := r.bucket(uid)
		for k, v := range m {
			tokens[k] = v.RefreshToken
		}
	}
	b, _ := json.Marshal(tokens)
	th, _ := json.Marshal(themeOf(req))
	// Home OS's light / dark for a Home Assistant without a theme saved in this frame
	// (its storage dropped): otherwise it starts light or dark like the phone and switches
	// a second later, when its own setting arrives.
	_, _ = w.Write([]byte(`(function(){try{var th=` + string(th) + `;if(th&&localStorage.getItem("selectedTheme")===null)localStorage.setItem("selectedTheme",JSON.stringify({theme:"default",dark:th==="dark"}))}catch(e){}})();`))
	// "</" can't appear in JSON output from encoding/json (< is escaped), so this is safe
	// even if the script were inlined.
	_, _ = w.Write([]byte(`(function(){try{var all=` + string(b) + `;var o=location.origin,t=all[o+"/"];if(!t)return;var has=null;try{has=localStorage.getItem("hassTokens")}catch(e){}if(has){try{if(JSON.parse(has).hassUrl===o)return}catch(e){}}var d={access_token:"",token_type:"Bearer",expires_in:0,expires:0,refresh_token:t,hassUrl:o,clientId:o+"/"};window.__tokenCache={tokens:d,writeEnabled:true};try{localStorage.setItem("hassTokens",JSON.stringify(d))}catch(e){}}catch(e){}})();`))
}

// LoadKeyFile reads the 32-byte key that seals the remembered sign-ins, creating it
// (mode 0600) when missing. It lives next to the database, not in it. nil = no usable key,
// so no sign-in is remembered; a file that is there is never replaced.
func LoadKeyFile(path string) []byte {
	if b, err := os.ReadFile(path); !errors.Is(err, os.ErrNotExist) {
		if err != nil {
			log.Printf("ha relay key: %v, Home Assistant sign-ins are not remembered", err)
			return nil
		}
		if k, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(b))); err == nil && len(k) == 32 {
			return k
		}
		log.Printf("ha relay key %s: not a valid key, Home Assistant sign-ins are not remembered. Delete the file to make a new key", path)
		return nil
	}
	k := make([]byte, 32)
	if _, err := rand.Read(k); err != nil {
		return nil
	}
	if err := os.WriteFile(path, []byte(base64.StdEncoding.EncodeToString(k)+"\n"), 0o600); err != nil {
		log.Printf("ha relay key: %v", err)
		return nil
	}
	return k
}
