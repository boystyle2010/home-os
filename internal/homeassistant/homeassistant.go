// Package homeassistant checks a Home Assistant server that Home OS opens as a core app.
//
// Home OS shows Home Assistant in a frame pointing at Home Assistant's own address (its
// frontend reads location.pathname for routing, so it can't live under /proxy/{id}/).
// That only works when Home Assistant lets other sites frame it: by default it sends
// X-Frame-Options: SAMEORIGIN. Home Assistant 2026.12+ turns it off in Settings → System →
// Network → HTTP server → More options → "Send X-Frame-Options" (then Confirm after the
// restart, or it reverts after 5 minutes); older versions with `http: use_x_frame_options:
// false` in configuration.yaml (since 2026.12 YAML is only imported once).
package homeassistant

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Result of a check, sent to the browser.
type Result struct {
	URL string `json:"url"`
	// Reachable: the server answered. HomeAssistant: it answered like Home Assistant
	// (its public /manifest.json names it). /api/ without a token is not used: Home
	// Assistant logs that as a failed login and may ban the Home OS address for it.
	Reachable     bool `json:"reachable"`
	HomeAssistant bool `json:"homeAssistant"`
	// FrameBlocked: Home Assistant (or a proxy in front of it) forbids framing by
	// other sites (X-Frame-Options / CSP frame-ancestors).
	FrameBlocked bool   `json:"frameBlocked"`
	FrameHeader  string `json:"frameHeader,omitempty"`
	Error        string `json:"error,omitempty"`
	CheckedAt    int64  `json:"checkedAt"`
}

var client = &http.Client{
	Timeout: 8 * time.Second,
	// Home servers often use self-signed certificates; the check only reads headers.
	Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, Proxy: http.ProxyFromEnvironment},
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

// ValidURL reports whether raw is an http(s) address with a host.
func ValidURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

// Check asks Home Assistant at base whether it is there and whether it may be framed.
func Check(ctx context.Context, base string) Result {
	base = strings.TrimRight(strings.TrimSpace(base), "/")
	res := Result{URL: base, CheckedAt: time.Now().UnixMilli()}
	if !ValidURL(base) {
		res.Error = "the address must start with http:// or https://"
		return res
	}
	get := func(path string) (*http.Response, []byte, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+path, nil)
		if err != nil {
			return nil, nil, err
		}
		req.Header.Set("User-Agent", "HomeOS")
		resp, err := client.Do(req)
		if err != nil {
			return nil, nil, err
		}
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		resp.Body.Close()
		return resp, body, nil
	}
	mf, body, err := get("/manifest.json")
	if err != nil {
		res.Error = fmt.Sprintf("can't reach %s: %v", base, shortErr(err))
		return res
	}
	res.Reachable = true
	var manifest struct {
		Name string `json:"name"`
	}
	res.HomeAssistant = mf.StatusCode == http.StatusOK && json.Unmarshal(body, &manifest) == nil &&
		strings.Contains(strings.ToLower(manifest.Name), "home assistant")
	// The page the frame opens: "/" redirects to /onboarding.html or /auth/authorize first,
	// all served by the same aiohttp app with the same headers.
	page, _, err := get("/")
	if err != nil {
		res.Error = fmt.Sprintf("can't reach %s: %v", base, shortErr(err))
		return res
	}
	res.FrameBlocked, res.FrameHeader = frameBlocked(page.Header)
	if !res.HomeAssistant {
		res.Error = fmt.Sprintf("%s answered, but not like Home Assistant (HTTP %d on /manifest.json)", base, mf.StatusCode)
	}
	return res
}

// frameBlocked reads the headers that stop another site from framing the page.
func frameBlocked(h http.Header) (bool, string) {
	if v := strings.TrimSpace(h.Get("X-Frame-Options")); v != "" {
		if lv := strings.ToLower(v); lv == "deny" || lv == "sameorigin" {
			return true, "X-Frame-Options: " + v
		}
	}
	for _, csp := range h.Values("Content-Security-Policy") {
		for _, part := range strings.Split(csp, ";") {
			f := strings.Fields(strings.TrimSpace(part))
			if len(f) == 0 || strings.ToLower(f[0]) != "frame-ancestors" {
				continue
			}
			for _, src := range f[1:] {
				if src == "*" || strings.HasPrefix(src, "http") {
					return false, ""
				}
			}
			return true, "Content-Security-Policy: " + strings.TrimSpace(part)
		}
	}
	return false, ""
}

func shortErr(err error) string {
	s := err.Error()
	if i := strings.LastIndex(s, ": "); i >= 0 && len(s) > 120 {
		s = s[i+2:]
	}
	return s
}
