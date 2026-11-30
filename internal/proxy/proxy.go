package proxy

import (
	"crypto/tls"
	"net/http"
	"net/http/httputil"
	"net/url"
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

func (h *Handler) ServeApp(w http.ResponseWriter, r *http.Request, appID string) {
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
	trimmedPath := strings.TrimPrefix(r.URL.Path, prefix)
	if trimmedPath == "" {
		trimmedPath = "/"
	}

	rp := &httputil.ReverseProxy{
		Transport: h.transport,
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.URL.Path = joinPath(target.Path, trimmedPath)
			pr.Out.Host = target.Host
			pr.SetXForwarded()
		},
		ModifyResponse: func(res *http.Response) error {
			// Gỡ chặn nhúng iframe bên trong Home OS
			res.Header.Del("X-Frame-Options")
			if csp := res.Header.Get("Content-Security-Policy"); csp != "" {
				res.Header.Set("Content-Security-Policy", stripFrameAncestors(csp))
			}
			// Viết lại Location redirect tương đối nếu container trả về 301/302
			if loc := res.Header.Get("Location"); strings.HasPrefix(loc, "/") && !strings.HasPrefix(loc, prefix) {
				res.Header.Set("Location", prefix+loc)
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
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(strings.ToLower(trimmed), "frame-ancestors") {
			continue
		}
		kept = append(kept, trimmed)
	}
	return strings.Join(kept, "; ")
}
