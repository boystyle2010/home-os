package network

import (
	"context"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type Status struct {
	Mode          string `json:"mode"` // "lan" | "tunnel"
	ViaCloudflare bool   `json:"viaCloudflare"`
	ClientIP      string `json:"clientIp"`
	ServerWANIP   string `json:"serverWanIp,omitempty"`
	Host          string `json:"host"`
	DetectedAt    string `json:"detectedAt"`
}

type Detector struct {
	mu          sync.RWMutex
	wanIP       string
	lastFetched time.Time
	cacheTTL    time.Duration
	httpClient  *http.Client
}

func NewDetector() *Detector {
	return &Detector{
		cacheTTL: 15 * time.Minute,
		httpClient: &http.Client{
			Timeout: 4 * time.Second,
		},
	}
}

func (d *Detector) Detect(r *http.Request) Status {
	cfIP := strings.TrimSpace(r.Header.Get("CF-Connecting-IP"))
	host := r.Host
	now := time.Now().UTC().Format(time.RFC3339)

	// Trường hợp 1: Truy cập qua Cloudflare Tunnel
	if cfIP != "" {
		wanIP := d.getWANIP(r.Context())
		mode := "tunnel"
		if wanIP != "" && cfIP == wanIP {
			// Mở PWA bằng domain Cloudflare nhưng đang ngồi trong Wi-Fi nhà
			mode = "lan"
		}
		return Status{
			Mode:          mode,
			ViaCloudflare: true,
			ClientIP:      cfIP,
			ServerWANIP:   wanIP,
			Host:          host,
			DetectedAt:    now,
		}
	}

	// Trường hợp 2: Truy cập trực tiếp (Split-DNS hoặc IP nội bộ)
	clientIP := extractClientIP(r)
	mode := "tunnel"
	if isPrivateOrLocalHost(host) || isPrivateIP(clientIP) {
		mode = "lan"
	}

	return Status{
		Mode:          mode,
		ViaCloudflare: false,
		ClientIP:      clientIP,
		Host:          host,
		DetectedAt:    now,
	}
}

func (d *Detector) getWANIP(ctx context.Context) string {
	d.mu.RLock()
	if d.wanIP != "" && time.Since(d.lastFetched) < d.cacheTTL {
		ip := d.wanIP
		d.mu.RUnlock()
		return ip
	}
	d.mu.RUnlock()

	ip := d.fetchCloudflareTrace(ctx)
	if ip == "" {
		ip = d.fetchPlainIP(ctx, "https://api.ipify.org")
	}

	if ip != "" {
		d.mu.Lock()
		d.wanIP = ip
		d.lastFetched = time.Now()
		d.mu.Unlock()
	}
	return ip
}

func (d *Detector) fetchCloudflareTrace(ctx context.Context) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://1.1.1.1/cdn-cgi/trace", nil)
	if err != nil {
		return ""
	}
	resp, err := d.httpClient.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2048))
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(body), "\n") {
		if strings.HasPrefix(line, "ip=") {
			return strings.TrimSpace(strings.TrimPrefix(line, "ip="))
		}
	}
	return ""
}

func (d *Detector) fetchPlainIP(ctx context.Context, endpoint string) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return ""
	}
	resp, err := d.httpClient.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 128))
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(body))
}

func extractClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func isPrivateIP(raw string) bool {
	ip := net.ParseIP(strings.TrimSpace(raw))
	if ip == nil {
		return false
	}
	return ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast()
}

func isPrivateOrLocalHost(host string) bool {
	h := host
	if parsedHost, _, err := net.SplitHostPort(host); err == nil {
		h = parsedHost
	}
	h = strings.ToLower(strings.TrimSpace(h))
	if h == "localhost" || strings.HasSuffix(h, ".local") || strings.HasSuffix(h, ".lan") {
		return true
	}
	return isPrivateIP(h)
}
