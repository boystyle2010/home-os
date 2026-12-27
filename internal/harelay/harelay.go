// Package harelay serves Home Assistant to the Home OS frame on a port of its own.
//
// Home Assistant can't live under /proxy/{id}/ (its frontend routes by location.pathname
// and loads /frontend_latest/…, /auth/…, /api/websocket from the root), and by default it
// forbids framing (X-Frame-Options: SAMEORIGIN). The relay listens on a separate port
// (HOMEOS_HA_PORT, default 8124), forwards every path to Home Assistant's LAN address and
// drops the framing headers, so Home Assistant needs no change.
//
// Nobody gets through without Home OS: the frame first opens /__homeos/enter?t=<ticket>,
// a one-time ticket (60 s, HMAC-SHA256 with a secret only the Home OS server knows) that
// Home OS hands out to signed-in administrators only. The relay then sets its own signed cookie
// (hos_ha), valid as long as the Home OS session it came from, and forwards requests that
// carry it; anything else gets 401 and never reaches
// Home Assistant. Home Assistant's own sign-in still applies behind it.
//
// Behind Cloudflare Access the relay host can stay protected by Access: the frame can't
// sign in to Access (the Access login is on another site, its cookies are third-party in
// a frame), so Home OS first sends the whole window through /__homeos/enter with a
// "back" ticket: Access signs in top-level, the relay sets its cookie and redirects back
// to Home OS, which then opens the frame. /__homeos/ping (CORS, credentials) tells Home
// OS whether a request from the page gets through Access already.
package harelay

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

const (
	CookieName = "hos_ha"
	// PathPrefix is reserved by the relay; Home Assistant has no paths there.
	PathPrefix = "/__homeos/"
	TicketTTL  = 60 * time.Second
	CookieTTL  = 30 * 24 * time.Hour
)

// Config is read on every request, so settings changes apply at once.
type Config struct {
	Enabled bool   // Home Assistant on and opened through the relay
	Target  string // Home Assistant address the server reaches (LAN), e.g. http://192.168.1.20:8123
	// Remember: keep Home Assistant's sign-in on the server (see login.go).
	Remember bool
}

type Relay struct {
	secret []byte
	conf   func() Config
	now    func() time.Time

	mu   sync.Mutex
	used map[string]int64 // ticket nonce → expiry (unix), single use

	transport http.RoundTripper

	store   *LoginStore // remembered Home Assistant sign-in (nil: off)
	loginMu sync.Mutex
	// sessionOKFn reports whether the Home OS session a cookie came from may still use
	// the relay (nil in tests: any).
	sessionOKFn func(userID int64, session string) bool
	recheck     time.Duration // how often an open connection asks again
	kick        chan struct{} // closed (and replaced) to make open connections ask now
}

func New(secret []byte, conf func() Config) *Relay {
	tr := &http.Transport{
		Proxy:                 nil, // Home Assistant is on the LAN: never through an outbound proxy
		MaxIdleConnsPerHost:   16,
		IdleConnTimeout:       90 * time.Second,
		ResponseHeaderTimeout: 60 * time.Second,
	}
	// One lookup, then that IP. A public certificate is checked; a LAN Home
	// Assistant often has a certificate this server does not trust.
	safeurl.PinDNS(tr, false, 6*time.Second)
	return &Relay{
		secret:    secret,
		conf:      conf,
		now:       time.Now,
		used:      map[string]int64{},
		transport: tr,
		recheck:   30 * time.Second,
		kick:      make(chan struct{}),
	}
}

// NewSecret makes a random relay secret (hex).
func NewSecret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

type ticket struct {
	Exp   int64  `json:"exp"`
	Nonce string `json:"n"`
	Back  string `json:"b,omitempty"` // where to go after a top-level (Access) visit
	User  int64  `json:"u"`           // Home OS account the ticket was issued to
	Sess  string `json:"s"`           // and its Home OS session
}

// SetSessionCheck ends a relay session with the Home OS session it came from:
// signed out, locked, password changed, account demoted, disabled or deleted.
func (r *Relay) SetSessionCheck(fn func(userID int64, session string) bool) {
	r.mu.Lock()
	r.sessionOKFn = fn
	r.mu.Unlock()
}

// Recheck makes every open connection check its Home OS session now, not at the next tick.
func (r *Relay) Recheck() {
	r.mu.Lock()
	close(r.kick)
	r.kick = make(chan struct{})
	r.mu.Unlock()
}

func (r *Relay) kicked() <-chan struct{} {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.kick
}

func (r *Relay) mac(s string) string {
	m := hmac.New(sha256.New, r.secret)
	m.Write([]byte(s))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// SignTicket makes a one-time ticket for one Home OS session. back (optional) is a
// Home OS URL built by the server, never taken from the browser as is.
func (r *Relay) SignTicket(userID int64, session, back string) string {
	n := make([]byte, 16)
	_, _ = rand.Read(n)
	payload, _ := json.Marshal(ticket{Exp: r.now().Add(TicketTTL).Unix(), Nonce: hex.EncodeToString(n), Back: back, User: userID, Sess: session})
	body := base64.RawURLEncoding.EncodeToString(payload)
	return "t1." + body + "." + r.mac("t1."+body)
}

var errTicket = errors.New("invalid ticket")

func (r *Relay) verifyTicket(tok string) (*ticket, error) {
	parts := strings.Split(tok, ".")
	if len(parts) != 3 || parts[0] != "t1" || len(tok) > 2048 {
		return nil, errTicket
	}
	if !hmac.Equal([]byte(r.mac("t1."+parts[1])), []byte(parts[2])) {
		return nil, errTicket
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return nil, errTicket
	}
	var t ticket
	if json.Unmarshal(raw, &t) != nil || t.Nonce == "" {
		return nil, errTicket
	}
	now := r.now().Unix()
	if now > t.Exp || t.Exp-now > int64(TicketTTL/time.Second)+5 {
		return nil, errors.New("expired ticket")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for n, exp := range r.used {
		if exp < now {
			delete(r.used, n)
		}
	}
	if _, seen := r.used[t.Nonce]; seen {
		return nil, errors.New("ticket already used")
	}
	r.used[t.Nonce] = t.Exp
	return &t, nil
}

// cookie is c3.<user id>.<session>.<expiry>.<mac>. Older cookies, not bound to a
// Home OS session, are rejected.
func (r *Relay) cookieValue(userID int64, session string, exp time.Time) string {
	s := "c3." + strconv.FormatInt(userID, 10) + "." + session + "." + strconv.FormatInt(exp.Unix(), 10)
	return s + "." + r.mac(s)
}

func (r *Relay) sessionUser(req *http.Request) (int64, bool) {
	c, err := req.Cookie(CookieName)
	if err != nil {
		return 0, false
	}
	parts := strings.Split(c.Value, ".")
	if len(parts) != 5 || parts[0] != "c3" {
		return 0, false
	}
	if !hmac.Equal([]byte(r.mac(strings.Join(parts[:4], "."))), []byte(parts[4])) {
		return 0, false
	}
	uid, err1 := strconv.ParseInt(parts[1], 10, 64)
	exp, err2 := strconv.ParseInt(parts[3], 10, 64)
	if err1 != nil || err2 != nil || uid < 0 || r.now().Unix() >= exp {
		return 0, false
	}
	r.mu.Lock()
	okFn := r.sessionOKFn
	r.mu.Unlock()
	if okFn != nil && !okFn(uid, parts[2]) {
		return 0, false
	}
	return uid, true
}

func (r *Relay) sessionOK(req *http.Request) bool {
	_, ok := r.sessionUser(req)
	return ok
}

func secureRequest(req *http.Request) bool {
	return req.TLS != nil || strings.EqualFold(req.Header.Get("X-Forwarded-Proto"), "https")
}

func (r *Relay) setSession(w http.ResponseWriter, req *http.Request, userID int64, session string) {
	exp := r.now().Add(CookieTTL)
	http.SetCookie(w, &http.Cookie{
		// Until the browser closes, like the PIN unlock: every open from Home OS makes a new one.
		Name: CookieName, Value: r.cookieValue(userID, session, exp), Path: "/",
		HttpOnly: true, Secure: secureRequest(req),
		// Lax: sent in the Home OS frame (same site: same host / parent domain), not cross-site.
		SameSite: http.SameSiteLaxMode,
	})
}

func (r *Relay) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	switch req.URL.Path {
	case PathPrefix + "ping":
		r.ping(w, req)
		return
	case PathPrefix + "enter":
		r.enter(w, req)
		return
	case PathPrefix + "restore.js":
		r.restoreScript(w, req)
		return
	}
	if strings.HasPrefix(req.URL.Path, PathPrefix) {
		http.NotFound(w, req)
		return
	}
	conf := r.conf()
	if !conf.Enabled || conf.Target == "" {
		page(w, http.StatusServiceUnavailable, "Home Assistant through Home OS is turned off", "Turn it on in Home OS → Settings → Home Assistant.")
		return
	}
	kick := r.kicked() // before the check: a lock in between is not missed
	uid, ok := r.sessionUser(req)
	if !ok {
		page(w, http.StatusUnauthorized, "Open Home Assistant from Home OS", "This address only works from the Home Assistant icon in Home OS.")
		return
	}
	target, err := url.Parse(conf.Target)
	if err != nil || target.Host == "" {
		page(w, http.StatusBadGateway, "Home Assistant address is not valid", "Check it in Home OS → Settings → Home Assistant.")
		return
	}
	tr := readTokenRequest(req)
	if tr != nil {
		tr.userID = uid
	}
	rp := &httputil.ReverseProxy{
		// Rewrite (not Director): no X-Forwarded-For is added — Home Assistant answers 400
		// to forwarded requests from a proxy it doesn't trust — and the incoming
		// X-Forwarded-* headers (e.g. from cloudflared) are dropped.
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.Host = target.Host
			stripCookies(pr.Out)
			pr.Out.Header.Del("Cf-Access-Jwt-Assertion")
			if o := pr.Out.Header.Get("Origin"); o != "" {
				pr.Out.Header.Set("Origin", target.Scheme+"://"+target.Host)
			}
			// Answers the relay reads (sign-in, HTML pages): only gzip, which it can unpack.
			if tr != nil || strings.Contains(pr.Out.Header.Get("Accept"), "text/html") {
				pr.Out.Header.Set("Accept-Encoding", "gzip")
			}
		},
		Transport:     r.transport,
		FlushInterval: -1, // event streams, camera streams
		ModifyResponse: func(resp *http.Response) error {
			if tr != nil {
				r.afterToken(tr, resp)
			}
			r.injectRestore(req, resp)
			resp.Header.Del("X-Frame-Options")
			if csp := resp.Header.Values("Content-Security-Policy"); len(csp) > 0 {
				resp.Header.Del("Content-Security-Policy")
				for _, v := range csp {
					if v = dropFrameAncestors(v); v != "" {
						resp.Header.Add("Content-Security-Policy", v)
					}
				}
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			page(w, http.StatusBadGateway, "Can't reach Home Assistant", "Home OS could not connect to "+target.Host+": "+err.Error())
		},
	}
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	go r.watch(ctx, cancel, req, kick)
	rp.ServeHTTP(w, req.WithContext(ctx))
}

// watch cuts a connection that stays open (WebSocket, camera stream) once its Home OS
// session has ended.
func (r *Relay) watch(ctx context.Context, cancel context.CancelFunc, req *http.Request, kick <-chan struct{}) {
	tick := time.NewTicker(r.recheck)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		case <-kick:
			kick = r.kicked()
		}
		if !r.sessionOK(req) {
			cancel()
			return
		}
	}
}

// ping answers whether a request from the Home OS page gets through to the relay (and
// whether this browser has a relay session). It goes through Cloudflare Access like any
// other request: blocked by Access, the browser's fetch fails and Home OS sends the
// window through Access first.
func (r *Relay) ping(w http.ResponseWriter, req *http.Request) {
	if o := req.Header.Get("Origin"); o != "" {
		w.Header().Set("Access-Control-Allow-Origin", o)
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.Header().Set("Vary", "Origin")
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	conf := r.conf()
	_ = json.NewEncoder(w).Encode(map[string]any{"relay": "homeos", "enabled": conf.Enabled && conf.Target != "", "session": r.sessionOK(req)})
}

func (r *Relay) enter(w http.ResponseWriter, req *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer") // the ticket is in the URL
	t, err := r.verifyTicket(req.URL.Query().Get("t"))
	if err != nil {
		// A reloaded frame repeats a used ticket: fine while the session cookie is valid.
		if r.sessionOK(req) {
			http.Redirect(w, req, "/", http.StatusFound)
			return
		}
		page(w, http.StatusForbidden, "Open Home Assistant from Home OS", "This link is not valid any more ("+err.Error()+"). Tap the Home Assistant icon in Home OS again.")
		return
	}
	r.setSession(w, req, t.User, t.Sess)
	if th := req.URL.Query().Get("theme"); th == "dark" || th == "light" {
		http.SetCookie(w, &http.Cookie{
			Name: ThemeCookie, Value: th, Path: "/", MaxAge: int(CookieTTL / time.Second),
			HttpOnly: true, Secure: secureRequest(req), SameSite: http.SameSiteLaxMode,
		})
	}
	if t.Back != "" {
		http.Redirect(w, req, t.Back, http.StatusFound)
		return
	}
	http.Redirect(w, req, "/", http.StatusFound)
}

func stripCookies(r *http.Request) {
	cs := r.Cookies()
	r.Header.Del("Cookie")
	for _, c := range cs {
		if c.Name == CookieName || c.Name == ThemeCookie || c.Name == "CF_Authorization" {
			continue
		}
		r.AddCookie(c)
	}
}

func dropFrameAncestors(csp string) string {
	var keep []string
	for _, part := range strings.Split(csp, ";") {
		p := strings.TrimSpace(part)
		if p == "" || strings.HasPrefix(strings.ToLower(p), "frame-ancestors") {
			continue
		}
		keep = append(keep, p)
	}
	return strings.Join(keep, "; ")
}

func page(w http.ResponseWriter, status int, title, msg string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	fmt.Fprintf(w, `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0f19;color:#e2e8f0;font:15px/1.5 -apple-system,system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">
<div style="max-width:420px"><h1 style="font-size:20px;margin:0 0 8px">%s</h1><p style="color:#94a3b8;margin:0">%s</p></div></body>`,
		html.EscapeString(title), html.EscapeString(title), html.EscapeString(msg))
}
