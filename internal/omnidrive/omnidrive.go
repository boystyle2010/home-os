// Package omnidrive talks to OmniDrive Pro's read-only API (/__wpro_api/v1/*)
// with an API token (Authorization: Bearer odp_…). Home OS uses it for the
// Storage widget and folder lists of the core Files app. The token can never
// change files, use WebDAV or the terminal (OmniDrive only accepts it on v1).
package omnidrive

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type Folder struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
}

// Status is what /api/omnidrive/status returns to the browser.
type Status struct {
	Configured bool     `json:"configured"`
	TokenSet   bool     `json:"tokenSet"`
	URL        string   `json:"url"`
	OK         bool     `json:"ok"`
	Error      string   `json:"error,omitempty"`
	Version    string   `json:"version,omitempty"`
	User       string   `json:"user,omitempty"`
	Total      int64    `json:"total"`
	Used       int64    `json:"used"`
	Free       int64    `json:"free"`
	Folders    []Folder `json:"folders"`
	Updated    int64    `json:"updated,omitempty"` // when OmniDrive measured the folders (Unix s)
	FetchedAt  int64    `json:"fetchedAt"`
}

type Entry struct {
	Name  string `json:"name"`
	Dir   bool   `json:"dir"`
	Size  int64  `json:"size"`
	MTime int64  `json:"mtime"`
}

type Listing struct {
	Path  string  `json:"path"`
	Items []Entry `json:"items"`
	Total int     `json:"total"`
}

// Error is a readable failure for the UI.
type Error struct {
	Status int
	Msg    string
}

func (e *Error) Error() string { return e.Msg }

type Client struct {
	http *http.Client

	mu     sync.Mutex
	cached *Status
	key    string
	good   *Status // last answer that worked, shown while OmniDrive / AppManager is briefly unreachable
}

func New() *Client {
	return &Client{http: &http.Client{
		Timeout: 30 * time.Second, // folder sizes (du) can take a while the first time
		// Never follow redirects (e.g. to the login page): an API answer is expected.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// ValidToken reports whether s looks like an OmniDrive API token.
func ValidToken(s string) bool {
	return strings.HasPrefix(s, "odp_") && len(s) <= 100 && !strings.ContainsAny(s, " \r\n\t")
}

func (c *Client) get(ctx context.Context, base, token, path string, out any) error {
	if base == "" {
		return &Error{http.StatusPreconditionFailed, "OmniDrive address is not set"}
	}
	if token == "" {
		return &Error{http.StatusPreconditionFailed, "OmniDrive API token is not set"}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(base, "/")+path, nil)
	if err != nil {
		return &Error{http.StatusBadGateway, "invalid OmniDrive address"}
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	res, err := c.http.Do(req)
	if err != nil {
		return &Error{http.StatusBadGateway, "cannot reach OmniDrive: " + shortErr(err)}
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	switch {
	case res.StatusCode == http.StatusUnauthorized:
		// 424, not 401: the browser must not treat it as its own Home OS login expiring.
		return &Error{http.StatusFailedDependency, "OmniDrive rejected the API token (wrong or deleted) — or this OmniDrive is older than the token API"}
	case res.StatusCode == http.StatusForbidden:
		return &Error{http.StatusForbidden, "no access to this folder"}
	case res.StatusCode == http.StatusNotFound:
		return &Error{http.StatusNotFound, "folder not found"}
	case res.StatusCode == http.StatusTooManyRequests:
		return &Error{http.StatusTooManyRequests, "OmniDrive is limiting requests, try again shortly"}
	case res.StatusCode >= 300 && res.StatusCode < 400:
		return &Error{http.StatusBadGateway, "OmniDrive redirected the request — check the address (http/https, port) or update OmniDrive Pro"}
	case res.StatusCode >= 400:
		var d struct {
			Error string `json:"error"`
		}
		msg := fmt.Sprintf("OmniDrive answered %d", res.StatusCode)
		if json.Unmarshal(data, &d) == nil && d.Error != "" {
			msg = d.Error
		}
		return &Error{http.StatusBadGateway, msg}
	}
	if err := json.Unmarshal(data, out); err != nil {
		return &Error{http.StatusBadGateway, "OmniDrive sent an unexpected answer — is this the OmniDrive Pro address?"}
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

// Status returns disk use and folder sizes, cached for maxAge.
func (c *Client) Status(ctx context.Context, base, token string, maxAge time.Duration, refresh bool) Status {
	key := base + "\x00" + token
	c.mu.Lock()
	if c.cached != nil && c.key == key && (c.cached.OK || time.Since(time.UnixMilli(c.cached.FetchedAt)) < errMaxAge) && !refresh && time.Since(time.UnixMilli(c.cached.FetchedAt)) < maxAge {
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
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 45*time.Second)
	defer cancel()

	st := Status{Configured: base != "" && token != "", TokenSet: token != "", URL: base, Folders: []Folder{}, FetchedAt: time.Now().UnixMilli()}
	if st.Configured {
		var info struct {
			Version string `json:"version"`
			User    string `json:"user"`
		}
		var disk struct {
			Total   int64    `json:"total"`
			Used    int64    `json:"used"`
			Free    int64    `json:"free"`
			Folders []Folder `json:"folders"`
			Updated int64    `json:"updated"`
		}
		path := "/__wpro_api/v1/storage"
		if refresh {
			path += "?refresh=1"
		}
		if err := c.get(ctx, base, token, "/__wpro_api/v1/info", &info); err != nil {
			st.Error = err.Error()
		} else if err := c.get(ctx, base, token, path, &disk); err != nil {
			st.Error = err.Error()
		} else {
			st.OK = true
			st.Version, st.User = info.Version, info.User
			st.Total, st.Used, st.Free, st.Updated = disk.Total, disk.Used, disk.Free, disk.Updated
			if disk.Folders != nil {
				st.Folders = disk.Folders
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

// List returns the entries of one folder (path like "/media/Movies").
func (c *Client) List(ctx context.Context, base, token, path string) (*Listing, error) {
	if path == "" {
		path = "/"
	}
	if !strings.HasPrefix(path, "/") || len(path) > 1024 {
		return nil, &Error{http.StatusBadRequest, "invalid path"}
	}
	var out Listing
	if err := c.get(ctx, base, token, "/__wpro_api/v1/list?path="+url.QueryEscape(path), &out); err != nil {
		return nil, err
	}
	if out.Items == nil {
		out.Items = []Entry{}
	}
	return &out, nil
}

// Invalidate drops the cached status (after a settings change).
func (c *Client) Invalidate() {
	c.mu.Lock()
	c.cached, c.good = nil, nil
	c.mu.Unlock()
}

// SafeNext keeps a path inside OmniDrive ("/media/Movies/"): no other host, no API path.
func SafeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") || strings.Contains(next, "\\") ||
		strings.HasPrefix(next, "/__wpro_api") || len(next) > 2048 || strings.ContainsAny(next, "\r\n\t") {
		return "/"
	}
	return next
}

// Image downloads one picture from OmniDrive (read-only token; OmniDrive only serves
// JPEG / PNG / WebP / GIF / AVIF up to 15 MB on this route). Used by the wallpaper
// and icon pickers.
func (c *Client) Image(ctx context.Context, base, token, path string) ([]byte, string, error) {
	if base == "" || token == "" {
		return nil, "", &Error{http.StatusPreconditionFailed, "OmniDrive is not connected (address and API token)"}
	}
	if !strings.HasPrefix(path, "/") || len(path) > 2048 {
		return nil, "", &Error{http.StatusBadRequest, "invalid path"}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(base, "/")+"/__wpro_api/v1/image?path="+url.QueryEscape(path), nil)
	if err != nil {
		return nil, "", &Error{http.StatusBadGateway, "invalid OmniDrive address"}
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := c.http.Do(req)
	if err != nil {
		return nil, "", &Error{http.StatusBadGateway, "cannot reach OmniDrive: " + shortErr(err)}
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	if err != nil {
		return nil, "", &Error{http.StatusBadGateway, "OmniDrive stopped sending the picture"}
	}
	if res.StatusCode != http.StatusOK {
		return nil, "", answerError(res.StatusCode, data, "OmniDrive could not send this picture — update OmniDrive Pro if it is older than 1.1.13")
	}
	ct := res.Header.Get("Content-Type")
	if !strings.HasPrefix(ct, "image/") || strings.Contains(ct, "svg") {
		return nil, "", &Error{http.StatusBadGateway, "OmniDrive did not send a picture"}
	}
	return data, ct, nil
}

// BackupResult is OmniDrive's answer to a Home OS backup upload.
type BackupResult struct {
	File    string `json:"file"`
	Kept    int    `json:"kept"`
	Removed int    `json:"removed"`
}

// Backup saves a Home OS settings backup into an OmniDrive folder. Writing is never done
// with the read-only token: the request carries a one-time ticket signed with the
// "Sign-in from Home OS" code (header X-HomeOS-Ticket), which OmniDrive checks.
func (c *Client) Backup(ctx context.Context, base, ticket, folder string, payload []byte) (*BackupResult, error) {
	if base == "" {
		return nil, &Error{http.StatusPreconditionFailed, "OmniDrive address is not set"}
	}
	if !strings.HasPrefix(folder, "/") || len(folder) > 2048 {
		return nil, &Error{http.StatusBadRequest, "choose an OmniDrive folder for the backups"}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/__wpro_api/v1/homeos_backup?folder="+url.QueryEscape(folder), bytes.NewReader(payload))
	if err != nil {
		return nil, &Error{http.StatusBadGateway, "invalid OmniDrive address"}
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-WPro-CSRF", "1")
	req.Header.Set("X-HomeOS-Ticket", ticket)
	res, err := c.http.Do(req)
	if err != nil {
		return nil, &Error{http.StatusBadGateway, "cannot reach OmniDrive: " + shortErr(err)}
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode != http.StatusOK {
		return nil, answerError(res.StatusCode, data, "OmniDrive refused the backup — update OmniDrive Pro if it is older than 1.1.13")
	}
	var out BackupResult
	if err := json.Unmarshal(data, &out); err != nil || out.File == "" {
		return nil, &Error{http.StatusBadGateway, "OmniDrive sent an unexpected answer"}
	}
	return &out, nil
}

// answerError turns an OmniDrive error answer into a readable error (never a 401 for the browser).
func answerError(code int, data []byte, fallback string) error {
	var d struct {
		Error string `json:"error"`
	}
	msg := fallback
	if json.Unmarshal(data, &d) == nil && d.Error != "" && d.Error != "Unknown endpoint" {
		msg = d.Error
	}
	switch code {
	case http.StatusUnauthorized:
		if msg == fallback {
			msg = "OmniDrive rejected the API token"
		}
		return &Error{http.StatusFailedDependency, msg}
	case http.StatusForbidden:
		return &Error{http.StatusForbidden, msg}
	case http.StatusNotFound:
		return &Error{http.StatusNotFound, msg}
	case http.StatusTooManyRequests:
		return &Error{http.StatusTooManyRequests, "OmniDrive is limiting requests, try again shortly"}
	}
	return &Error{http.StatusBadGateway, msg}
}
