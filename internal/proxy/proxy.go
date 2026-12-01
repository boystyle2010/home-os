package proxy

import (
	"bytes"
	"crypto/tls"
	"fmt"
	"html"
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

func AppIDFromReferer(r *http.Request) string {
	ref := r.Header.Get("Referer")
	if ref == "" {
		return ""
	}
	u, err := url.Parse(ref)
	if err != nil || !strings.HasPrefix(u.Path, "/proxy/") {
		return ""
	}
	rest := strings.TrimPrefix(u.Path, "/proxy/")
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) == 0 || parts[0] == "" {
		return ""
	}
	return parts[0]
}

func (h *Handler) ServeApp(w http.ResponseWriter, r *http.Request, appID string) {
	prefix := "/proxy/" + appID
	trimmed := strings.TrimPrefix(r.URL.Path, prefix)
	if trimmed == "" {
		trimmed = "/"
	}
	h.forward(w, r, appID, trimmed, true)
}

func (h *Handler) ServeRawPath(w http.ResponseWriter, r *http.Request, appID string) {
	h.forward(w, r, appID, r.URL.Path, false)
}

func (h *Handler) forward(w http.ResponseWriter, r *http.Request, appID, upstreamPath string, rewriteHTML bool) {
	rawTarget, err := h.lookupTarget(appID)
	if err != nil || strings.TrimSpace(rawTarget) == "" {
		renderProxyError(w, http.StatusNotFound, "App target URL not configured", rawTarget)
		return
	}

	target, err := url.Parse(rawTarget)
	if err != nil || target.Scheme == "" || target.Host == "" {
		renderProxyError(w, http.StatusBadGateway, "Invalid target URL", rawTarget)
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
			if rewriteHTML {
				pr.Out.Header.Del("Accept-Encoding")
			}
		},
		ModifyResponse: func(res *http.Response) error {
			res.Header.Del("X-Frame-Options")
			res.Header.Del("Referrer-Policy")
			res.Header.Set("Referrer-Policy", "same-origin")
			if csp := res.Header.Get("Content-Security-Policy"); csp != "" {
				res.Header.Set("Content-Security-Policy", stripFrameAncestors(csp))
			}
			if loc := res.Header.Get("Location"); strings.HasPrefix(loc, "/") && !strings.HasPrefix(loc, prefix) {
				res.Header.Set("Location", prefix+loc)
			}

			ct := strings.ToLower(res.Header.Get("Content-Type"))
			if rewriteHTML && strings.Contains(ct, "text/html") {
				bodyBytes, readErr := io.ReadAll(res.Body)
				if readErr == nil {
					_ = res.Body.Close()
					doc := string(bodyBytes)
					doc = strings.ReplaceAll(doc, `src="/`, `src="`+prefix+`/`)
					doc = strings.ReplaceAll(doc, `href="/`, `href="`+prefix+`/`)
					doc = strings.ReplaceAll(doc, `src='/`, `src='`+prefix+`/`)
					doc = strings.ReplaceAll(doc, `href='/`, `href='`+prefix+`/`)

					shim := buildRuntimeShim(prefix)
					if idx := strings.Index(strings.ToLower(doc), "<head>"); idx != -1 {
						doc = doc[:idx+6] + shim + doc[idx+6:]
					} else {
						doc = shim + doc
					}

					updated := []byte(doc)
					res.Body = io.NopCloser(bytes.NewReader(updated))
					res.ContentLength = int64(len(updated))
					res.Header.Set("Content-Length", strconv.Itoa(len(updated)))
					res.Header.Del("Content-Encoding")
				}
			}
			return nil
		},
		ErrorHandler: func(rw http.ResponseWriter, req *http.Request, proxyErr error) {
			renderProxyError(rw, http.StatusBadGateway, "Container unreachable: "+proxyErr.Error(), rawTarget)
		},
	}

	rp.ServeHTTP(w, r)
}

func buildRuntimeShim(prefix string) string {
	return fmt.Sprintf(
		`<script>(function(){var p=%q;function fix(u){if(typeof u==="string"&&u.startsWith("/")&&!u.startsWith(p+"/")&&!u.startsWith("//")){return p+u;}return u;}var oF=window.fetch;window.fetch=function(i,o){if(typeof i==="string"){i=fix(i);}return oF.call(this,i,o);};var oX=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fix(u);return oX.apply(this,arguments);};var oW=window.WebSocket;window.WebSocket=function(u,pr){if(typeof u==="string"){try{var x=new URL(u,location.href);if(x.origin===location.origin&&!x.pathname.startsWith(p+"/")){x.pathname=p+x.pathname;u=x.toString();}}catch(e){}}return pr!==undefined?new oW(u,pr):new oW(u);};})();</script>`,
		prefix,
	)
}

func renderProxyError(w http.ResponseWriter, status int, msg, target string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, `<!doctype html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070b14;color:#f8fafc;font-family:-apple-system,system-ui,sans-serif;padding:24px;text-align:center;">
	<div style="max-width:420px;padding:24px;border-radius:20px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);">
		<div style="font-size:16px;font-weight:700;margin-bottom:8px;color:#fb7185;">Proxy Error (%d)</div>
		<div style="font-size:13px;color:#cbd5e1;line-height:1.5;word-break:break-word;">%s</div>
		<div style="margin-top:12px;font-size:11px;font-family:monospace;color:#94a3b8;word-break:break-all;">Target: %s</div>
	</div></body></html>`, status, html.EscapeString(msg), html.EscapeString(target))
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
