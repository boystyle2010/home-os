// Package appmanager talks to AppManager Pro's REST API with an API token
// (Authorization: Bearer amp_…). Home OS keeps its read-only Docker socket:
// update checks and container actions are done by AppManager.
package appmanager

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// App is the part of AppManager's /api/apps entry Home OS uses.
type App struct {
	Name          string `json:"name"` // container name
	Title         string `json:"title"`
	Status        string `json:"status"`
	Version       string `json:"version"`
	RemoteVersion string `json:"remoteVersion"`
	HasUpdate     bool   `json:"hasUpdate"`
	CanUpdate     bool   `json:"canUpdate"`
	IsSelf        bool   `json:"isSelf"`
	AutoHold      string `json:"autoHold,omitempty"`
}

// Status is what /api/appmanager/status returns to the browser.
type Status struct {
	Configured  bool   `json:"configured"`
	TokenSet    bool   `json:"tokenSet"`
	URL         string `json:"url"`
	OK          bool   `json:"ok"`
	Error       string `json:"error,omitempty"`
	Version     string `json:"version,omitempty"`
	LastChecked string `json:"lastChecked,omitempty"`
	Updates     int    `json:"updates"`
	Apps        []App  `json:"apps"`
	FetchedAt   int64  `json:"fetchedAt"`
}

type Client struct {
	http *http.Client

	mu     sync.Mutex
	cached *Status
	key    string
	good   *Status // last answer that worked, shown while OmniDrive / AppManager is briefly unreachable

	progress progressTracker
}

func New() *Client {
	return &Client{http: &http.Client{
		Timeout: 15 * time.Second,
		// Never follow redirects (e.g. to /login): an API answer is expected.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

var nameRe = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$`)

// ValidName reports whether s can be an AppManager app (container) name.
func ValidName(s string) bool { return nameRe.MatchString(s) }

// Error is a readable failure for the UI.
type Error struct {
	Status int
	Msg    string
}

func (e *Error) Error() string { return e.Msg }

func (c *Client) do(ctx context.Context, base, token, method, path string, body any, out any) error {
	if base == "" {
		return &Error{http.StatusPreconditionFailed, "AppManager address is not set"}
	}
	if token == "" {
		return &Error{http.StatusPreconditionFailed, "AppManager API token is not set"}
	}
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(base, "/")+path, rd)
	if err != nil {
		return &Error{http.StatusBadGateway, "invalid AppManager address"}
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.http.Do(req)
	if err != nil {
		return &Error{http.StatusBadGateway, "cannot reach AppManager: " + shortErr(err)}
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if res.StatusCode == http.StatusUnauthorized {
		return &Error{http.StatusFailedDependency, "AppManager rejected the API token (wrong, expired or revoked)"}
	}
	if res.StatusCode == http.StatusForbidden {
		return &Error{http.StatusFailedDependency, "the API token is not allowed to do this (needs the Update scope, or an IP limit blocks Home OS)"}
	}
	if res.StatusCode >= 300 && res.StatusCode < 400 {
		return &Error{http.StatusBadGateway, "AppManager redirected the request — check the address (http/https, port)"}
	}
	if res.StatusCode >= 400 {
		var d struct {
			Detail any `json:"detail"`
		}
		msg := fmt.Sprintf("AppManager answered %d", res.StatusCode)
		if json.Unmarshal(data, &d) == nil && d.Detail != nil {
			msg = fmt.Sprint(d.Detail)
		}
		return &Error{http.StatusBadGateway, msg}
	}
	if out != nil {
		if err := json.Unmarshal(data, out); err != nil {
			return &Error{http.StatusBadGateway, "AppManager sent an unexpected answer — is this the AppManager Pro address?"}
		}
	}
	return nil
}

func shortErr(err error) string {
	var ue *url.Error
	if errors.As(err, &ue) {
		err = ue.Err
	}
	s := err.Error()
	if len(s) > 160 {
		s = s[:160]
	}
	return s
}

// Status lists AppManager's apps with update info, cached for maxAge.
func (c *Client) Status(ctx context.Context, base, token string, maxAge time.Duration) Status {
	key := base + "\x00" + token
	c.mu.Lock()
	if c.cached != nil && c.key == key && (c.cached.OK || time.Since(time.UnixMilli(c.cached.FetchedAt)) < errMaxAge) && time.Since(time.UnixMilli(c.cached.FetchedAt)) < maxAge {
		s := *c.cached
		if !s.OK && c.good != nil && time.Since(time.UnixMilli(c.good.FetchedAt)) < staleMaxAge {
			s = *c.good // still in a short outage: the last good answer
		}
		c.mu.Unlock()
		return s
	}
	c.mu.Unlock()

	// Not tied to the browser request: when the page is closed or reloaded mid-way (iPhone
	// locking, switching apps) the answer would be "context canceled" and stay cached.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	defer cancel()

	st := Status{Configured: base != "" && token != "", TokenSet: token != "", URL: base, Apps: []App{}, FetchedAt: time.Now().UnixMilli()}
	if st.Configured {
		var raw struct {
			AppVersion  string `json:"app_version"`
			LastChecked string `json:"last_checked"`
			Apps        []struct {
				Name          string `json:"name"`
				Title         string `json:"title"`
				Status        string `json:"status"`
				Version       string `json:"version"`
				RemoteVersion string `json:"remote_version"`
				HasUpdate     bool   `json:"has_update"`
				CanUpdate     bool   `json:"can_update"`
				IsSelf        bool   `json:"is_self"`
				AutoHold      any    `json:"auto_hold"`
			} `json:"apps"`
		}
		if err := c.do(ctx, base, token, http.MethodGet, "/api/apps", nil, &raw); err != nil {
			st.Error = err.Error()
		} else {
			st.OK = true
			st.Version = raw.AppVersion
			st.LastChecked = raw.LastChecked
			for _, a := range raw.Apps {
				hold := ""
				if m, ok := a.AutoHold.(map[string]any); ok {
					hold, _ = m["code"].(string) // update rule keeps it back (AppManager 0.20+)
				}
				st.Apps = append(st.Apps, App{a.Name, a.Title, a.Status, a.Version, a.RemoteVersion, a.HasUpdate, a.CanUpdate, a.IsSelf, hold})
				if a.HasUpdate {
					st.Updates++
				}
			}
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if st.OK {
		c.good = &st
	} else if st.Configured && c.good != nil && c.key == key && time.Since(time.UnixMilli(c.good.FetchedAt)) < staleMaxAge {
		// A short outage: keep showing the last good answer instead of an error.
		c.cached = &st
		return *c.good
	}
	c.cached, c.key = &st, key
	return st
}

const (
	errMaxAge   = 15 * time.Second // a failed answer is retried after this
	staleMaxAge = time.Hour        // how long the last good answer may stand in for a failed one
)

// Invalidate drops the cached status (after an action or a settings change).
func (c *Client) Invalidate() {
	c.mu.Lock()
	c.cached, c.good = nil, nil
	c.mu.Unlock()
}

// Action runs start / stop / restart, or starts an update job (returns its id).
func (c *Client) Action(ctx context.Context, base, token, name, action string) (map[string]any, error) {
	if !ValidName(name) {
		return nil, &Error{http.StatusBadRequest, "invalid app name"}
	}
	var path string
	switch action {
	case "start", "stop", "restart":
		path = "/api/apps/" + url.PathEscape(name) + "/" + action
	case "update":
		path = "/api/apps/" + url.PathEscape(name) + "/update"
	case "check":
		path = "/api/apps/" + url.PathEscape(name) + "/check"
	default:
		return nil, &Error{http.StatusBadRequest, "invalid action"}
	}
	out := map[string]any{}
	var body any
	if action == "update" {
		body = map[string]string{}
	}
	err := c.do(ctx, base, token, http.MethodPost, path, body, &out)
	c.Invalidate()
	return out, err
}

var jobRe = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

// Job returns the state of an update job started through Action.
func (c *Client) Job(ctx context.Context, base, token, id string) (map[string]any, error) {
	if !jobRe.MatchString(id) {
		return nil, &Error{http.StatusBadRequest, "invalid job id"}
	}
	out := map[string]any{}
	err := c.do(ctx, base, token, http.MethodGet, "/api/jobs/"+id, nil, &out)
	if err == nil {
		status, _ := out["status"].(string)
		if status != "running" {
			c.Invalidate()
		}
		// Stage + percentage for the progress bar (from the log; a newer AppManager may send its own).
		if _, ok := out["progress"]; !ok {
			log, _ := out["log"].(string)
			now := time.Now()
			var since time.Time
			if strings.Contains(log, "Checking the new container") {
				since = c.progress.healthStart(id, now)
			}
			out["progress"] = EstimateProgress(log, status, since, now)
		}
		delete(out, "log") // can be long; the AppManager window shows it
	}
	return out, err
}

// SignTicket makes the one-time sign-in ticket AppManager checks at
// /api/auth/homeos (see app/core/homeos_link.py in AppManager Pro):
// v1.<base64url JSON>.<base64url HMAC-SHA256(code, "v1." + JSON part)>, valid 60 s.
func SignTicket(code, user string, now time.Time) string {
	nonce := make([]byte, 18)
	_, _ = rand.Read(nonce)
	payload, _ := json.Marshal(map[string]any{
		"iss": "homeos", "user": user, "iat": now.Unix(), "exp": now.Add(60 * time.Second).Unix(),
		"nonce": hex.EncodeToString(nonce),
	})
	body := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, []byte(code))
	mac.Write([]byte("v1." + body))
	return "v1." + body + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// SafeNext keeps a path inside AppManager ("/?embed=…"): no other host, no API path.
func SafeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") || strings.Contains(next, "\\") ||
		strings.HasPrefix(next, "/api/") || len(next) > 1024 || strings.ContainsAny(next, "\r\n\t") {
		return "/"
	}
	return next
}
