package proxy

import (
	"bytes"
	"crypto/tls"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
)

type Handler struct {
	lookupTarget func(appID string) (string, error)
	transport    *http.Transport
}

func NewHandler(lookupTarget func(appID string) (string, error)) *Handler {
	return &Handler{
		lookupTarget: lookupTarget,
		transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		},
	}
}

// AppIDFromReferer tách appID khi iframe gọi tài nguyên gốc (/assets/..., /api/...)
func AppIDFromReferer(r *http.Request) string {
	ref := r.Header.Get("Referer")
	if ref == "" {
		return ""
	}
	u, err := url.Parse(ref)
	if err != nil {
		return ""
	}
	if !strings.HasPrefix(u.Path, "/proxy/") {
		return ""
	}
	rest := strings.TrimPrefix(u.Path, "/proxy/")
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) == 0 || parts[0] == "" {
		return ""
	}
	return parts[0]
}

// ServeApp xử lý tuyến /proxy/{id}/...
func (h *Handler) ServeApp(w http.ResponseWriter, r *http.Request, appID string) {
	prefix := "/proxy/" + appID
	trimmed := strings.TrimPrefix(r.URL.Path, prefix)
	if trimmed == "" {
		trimmed = "/"
	}
	h.forward(w, r, appID, trimmed, true)
}

// ServeRawPath chuyển tiếp nguyên bản đường dẫn gốc (/assets/..., /api/...) từ iframe về đúng container
func (h *Handler) ServeRawPath(w http.ResponseWriter, r *http.Request, appID string) {
	h.forward(w, r, appID, r.URL.Path, false)
}

func (h *Handler) forward(w http.ResponseWriter, r *http.Request, appID, upstreamPath string, rewriteHTML bool) {
	rawTarget, err := h.lookupTarget(appID)
	if err != nil || strings.TrimSpace(rawTarget) == "" {
		http.Error(w, "app target not found", http.StatusNotFound)
		return
	}

	target, err := url.Parse(rawTarget)
	if err != nil || target.Scheme == "" || target.Host == "" {
		http.Error(w, "invalid target url", http.StatusBadGateway)
		return
	}

	prefix := "/proxy/" + appID

	rp := &httputil.ReverseProxy{
		Transport: h.transport,
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.URL.Path = joinPath(target.Path, upstreamPath)
			pr.Out.Host = target.Host
			pr.SetXForwarded()
			// Tắt nén để có thể viết lại đường dẫn HTML an toàn
			if rewriteHTML {
				pr.Out.Header.Del("Accept-Encoding")
			}
		},
		ModifyResponse: func(res *http.Response) error {
			res.Header.Del("X-Frame-Options")
			if csp := res.Header.Get("Content-Security-Policy"); csp != "" {
				res.Header.Set("Content-Security-Policy", stripFrameAncestors(csp))
			}
			if loc := res.Header.Get("Location"); strings.HasPrefix(loc, "/") && !strings.HasPrefix(loc, prefix) {
				res.Header.Set("Location", prefix+loc)
			}

			// Viết lại đường dẫn gốc trong HTML để SPA tải đúng tài nguyên
			ct := strings.ToLower(res.Header.Get("Content-Type"))
			if rewriteHTML && strings.Contains(ct, "text/html") {
				bodyBytes, readErr := io.ReadAll(res.Body)
				if readErr == nil {
					_ = res.Body.Close()
					html := string(bodyBytes)
					html = strings.ReplaceAll(html, `src="/`, `src="`+prefix+`/`)
					html = strings.ReplaceAll(html, `href="/`, `href="`+prefix+`/`)
					html = strings.ReplaceAll(html, `src='/`, `src='`+prefix+`/`)
					html = strings.ReplaceAll(html, `href='/`, `href='`+prefix+`/`)
					updated := []byte(html)
					res.Body = io.NopCloser(bytes.NewReader(updated))
					res.ContentLength = int64(len(updated))
					res.Header.Set("Content-Length", strconv.Itoa(len(updated)))
					res.Header.Del("Content-Encoding")
				}
			}
			return nil
		},
		ErrorHandler: func(rw http.ResponseWriter, req *http.Request, proxyErr error) {
			http.Error(rw, "upstream container unreachable: "+proxyErr.Error(), http.StatusBadGateway)
		},
	}

	rp.ServeHTTP(w, r)
}

func joinPath(base, sub string) string {
	bSlash := strings.HasSuffix(base, "/")
	sSlash := strings.HasPrefix(sub, "/")
	switch {
	case bSlash && sSlash:
		return base + sub[1:]
	case !bSlash && !sSlash:
		return base + "/" + sub
	default:
		return base + sub
	}
}

func stripFrameAncestors(csp string) string {
	directives := strings.Split(csp, ";")
	kept := make([]string, 0, len(directives))
	for _, d := range directives {
		trimmed := strings.TrimSpace(d)
		if trimmed == "" || strings.HasPrefix(strings.ToLower(trimmed), "frame-ancestors") {
			continue
		}
		kept = append(kept, trimmed)
	}
	return strings.Join(kept, "; ")
}
