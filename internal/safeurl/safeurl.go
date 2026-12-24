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

// NewClient fetches only URLs Validate accepts. Redirects are checked again.
// The proxy environment is ignored so a proxy cannot bypass the check.
func NewClient(timeout time.Duration) *http.Client {
	dialer := &net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}
	base := &http.Transport{
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			if err := Validate(ctx, "http://"+host); err != nil {
				return nil, err
			}
			return dialer.DialContext(ctx, network, net.JoinHostPort(host, port))
		},
		TLSClientConfig:     &tls.Config{InsecureSkipVerify: true},
		TLSHandshakeTimeout: 8 * time.Second,
		IdleConnTimeout:     30 * time.Second,
	}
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
