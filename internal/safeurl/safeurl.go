// Package safeurl blocks server-side requests to loopback, link-local and
// cloud-metadata addresses. LAN addresses stay allowed: Home OS talks to apps
// on the home network. A name is resolved before the request, and again on
// every redirect.
package safeurl

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"time"
)

// ErrDenied is returned when a URL must not be fetched by the server.
var ErrDenied = errors.New("that address is not allowed")

// allowLoopback is set only from tests that talk to httptest (127.0.0.1).
var allowLoopback atomic.Bool

// AllowLoopbackForTest lets unit tests reach httptest servers. The server never calls it.
func AllowLoopbackForTest() { allowLoopback.Store(true) }

// Validate reports whether raw is an http(s) URL Home OS may request.
func Validate(ctx context.Context, raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return ErrDenied
	}
	if u.User != nil {
		return ErrDenied
	}
	host := u.Hostname()
	if host == "" || strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".localhost") ||
		strings.EqualFold(host, "metadata.google.internal") {
		return ErrDenied
	}
	// Decimal or octal IPs (http://2130706433/) are not parsed by net.ParseIP
	// but still point at loopback. Reject an all-digit host.
	if host != "" && strings.Trim(host, "0123456789") == "" {
		return ErrDenied
	}
	ips, err := resolve(ctx, host)
	if err != nil || len(ips) == 0 {
		return ErrDenied
	}
	for _, ip := range ips {
		if deniedIP(ip) {
			return ErrDenied
		}
	}
	return nil
}

func resolve(ctx context.Context, host string) ([]net.IP, error) {
	if ip := net.ParseIP(host); ip != nil {
		return []net.IP{ip}, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	return net.DefaultResolver.LookupIP(ctx, "ip", host)
}

func deniedIP(ip net.IP) bool {
	if ip.IsLoopback() {
		return !allowLoopback.Load()
	}
	return ip.IsUnspecified() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
		ip.IsMulticast() || ip.IsInterfaceLocalMulticast()
}

// PinDNS connects to the IP it just resolved, so a second lookup cannot move
// the connection. When ssrf is set, loopback, link-local and metadata addresses
// are refused. TLS certificates are checked, except on private and loopback
// addresses where a home app often uses a certificate this server does not trust.
func PinDNS(tr *http.Transport, ssrf bool, dialTimeout time.Duration) {
	tr.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		c, _, _, err := dialPinned(ctx, network, addr, ssrf, dialTimeout)
		return c, err
	}
	tr.DialTLSContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		raw, host, ip, err := dialPinned(ctx, network, addr, ssrf, dialTimeout)
		if err != nil {
			return nil, err
		}
		name := host
		if net.ParseIP(host) != nil {
			name = host
		}
		cfg := &tls.Config{ServerName: name, MinVersion: tls.VersionTLS12}
		if skipVerify(ip) {
			cfg.InsecureSkipVerify = true
		}
		tc := tls.Client(raw, cfg)
		if err := tc.HandshakeContext(ctx); err != nil {
			raw.Close()
			return nil, err
		}
		return tc, nil
	}
	tr.TLSClientConfig = nil
}

func dialPinned(ctx context.Context, network, addr string, ssrf bool, dialTimeout time.Duration) (net.Conn, string, net.IP, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, "", nil, err
	}
	if ssrf {
		if err := validateHost(host); err != nil {
			return nil, "", nil, err
		}
	}
	ips, err := resolve(ctx, host)
	if err != nil || len(ips) == 0 {
		if ssrf {
			return nil, "", nil, ErrDenied
		}
		if err == nil {
			err = ErrDenied
		}
		return nil, "", nil, err
	}
	if ssrf {
		for _, ip := range ips {
			if deniedIP(ip) {
				return nil, "", nil, ErrDenied
			}
		}
	}
	d := &net.Dialer{Timeout: dialTimeout, KeepAlive: 30 * time.Second}
	var last error
	for _, ip := range ips {
		c, err := d.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return c, host, ip, nil
		}
		last = err
	}
	return nil, "", nil, last
}

func validateHost(host string) error {
	if host == "" || strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".localhost") ||
		strings.EqualFold(host, "metadata.google.internal") {
		return ErrDenied
	}
	if strings.Trim(host, "0123456789") == "" {
		return ErrDenied
	}
	return nil
}

// skipVerify is true only for addresses that are not on the public internet.
// A name that resolves to a public address is checked against its certificate.
func skipVerify(ip net.IP) bool {
	return ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast()
}

// NewClient fetches only URLs Validate accepts. Redirects are checked again.
// The proxy environment is ignored so a proxy cannot bypass the check.
func NewClient(timeout time.Duration) *http.Client {
	base := &http.Transport{
		Proxy:               nil,
		TLSHandshakeTimeout: 8 * time.Second,
		IdleConnTimeout:     30 * time.Second,
	}
	PinDNS(base, true, 5*time.Second)
	return &http.Client{
		Timeout:       timeout,
		Transport:     base,
		CheckRedirect: Guard(context.Background()),
	}
}

// Guard returns a CheckRedirect that refuses a hop onto a denied address.
func Guard(ctx context.Context) func(*http.Request, []*http.Request) error {
	return func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 {
			return http.ErrUseLastResponse
		}
		if err := Validate(ctx, req.URL.String()); err != nil {
			return err
		}
		return nil
	}
}

// Error text for an API response.
func Message(err error) string {
	if errors.Is(err, ErrDenied) {
		return "that address is not allowed"
	}
	return fmt.Sprint(err)
}
