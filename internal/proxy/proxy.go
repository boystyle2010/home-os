package proxy

import (
	"bytes"
	"crypto/tls"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// HomeOSCookie is never forwarded to proxied apps (it would leak the Home OS session).
const HomeOSCookie = "homeos_session"

// shimPath is served by Home OS itself (never forwarded upstream) under /proxy/{id}/.
const shimPath = "/__homeos__/shim.js"

type Handler struct {
	lookupTarget func(appID string) (string, error)
	transport    *http.Transport
}

func NewHandler(lookupTarget func(appID string) (string, error)) *Handler {
	return &Handler{
		lookupTarget: lookupTarget,
		transport: &http.Transport{
			Proxy: nil,
			// Fail fast when an app's address is wrong instead of leaving the
			// viewer on "Opening…" for minutes.
			DialContext:         (&net.Dialer{Timeout: 6 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
			TLSHandshakeTimeout: 8 * time.Second,
			TLSClientConfig:     &tls.Config{InsecureSkipVerify: true},
			MaxIdleConnsPerHost: 16,
		},
	}
}

// AppIDFromReferer returns the app ID when the request was issued by a page
// that lives under /proxy/{id}/ (i.e. from inside an embedded app).
func AppIDFromReferer(r *http.Request) string {
	ref := r.Header.Get("Referer")
	if ref == "" {
		return ""
	}
	u, err := url.Parse(ref)
	if err != nil || !strings.HasPrefix(u.Path, "/proxy/") {
		return ""
	}
	if u.Host != "" && !strings.EqualFold(u.Host, r.Host) {
		return ""
	}
	rest := strings.TrimPrefix(u.Path, "/proxy/")
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) == 0 || parts[0] == "" {
		return ""
	}
	return parts[0]
}

// IsNavigation reports whether the request is a document navigation
// (top-level or iframe) rather than a sub-resource / API call.
func IsNavigation(r *http.Request) bool {
	if mode := r.Header.Get("Sec-Fetch-Mode"); mode != "" {
		return mode == "navigate"
	}
	// Older browsers without Fetch Metadata: best-effort guess.
	return r.Method == http.MethodGet && strings.Contains(r.Header.Get("Accept"), "text/html")
}

// HandleEscaped deals with a request that "escaped" the /proxy/{id}/ prefix
// (e.g. `window.location.href = '/login'` or an absolute asset path created by JS).
//   - Navigations are redirected back under the prefix so the iframe document
//     stays inside /proxy/{id}/ and keeps receiving the runtime shim.
//   - Service worker scripts are refused so an embedded app can never take over
//     Home OS' own origin-wide service worker.
//   - Everything else is forwarded to the app transparently.
func (h *Handler) HandleEscaped(w http.ResponseWriter, r *http.Request, appID string) {
	if r.Header.Get("Service-Worker") == "script" {
		http.Error(w, "service workers are disabled for embedded apps", http.StatusNotFound)
		return
	}
	if IsNavigation(r) {
		dest := "/proxy/" + appID + r.URL.Path
		if r.URL.RawQuery != "" {
			dest += "?" + r.URL.RawQuery
		}
		code := http.StatusFound
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			code = http.StatusTemporaryRedirect // keep method + body (form POST)
		}
		http.Redirect(w, r, dest, code)
		return
	}
	h.forward(w, r, appID, r.URL.Path)
}

func (h *Handler) ServeApp(w http.ResponseWriter, r *http.Request, appID string) {
	prefix := "/proxy/" + appID
	trimmed := strings.TrimPrefix(r.URL.Path, prefix)
	if trimmed == "" {
		trimmed = "/"
	}
	if trimmed == shimPath {
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = io.WriteString(w, buildRuntimeShim(prefix))
		return
	}
	if r.Header.Get("Service-Worker") == "script" {
		http.Error(w, "service workers are disabled for embedded apps", http.StatusNotFound)
		return
	}
	h.forward(w, r, appID, trimmed)
}

var metaReferrerRe = regexp.MustCompile(`(?i)<meta[^>]+name=["']?referrer["']?[^>]*>`)
var headOpenRe = regexp.MustCompile(`(?i)<head(\s[^>]*)?>`)

func (h *Handler) forward(w http.ResponseWriter, r *http.Request, appID, upstreamPath string) {
	rawTarget, err := h.lookupTarget(appID)
	if err != nil || strings.TrimSpace(rawTarget) == "" {
		renderProxyError(w, http.StatusNotFound, "This app has no LAN URL configured.", rawTarget)
		return
	}

	target, err := url.Parse(strings.TrimSpace(rawTarget))
	if err != nil || target.Scheme == "" || target.Host == "" {
		renderProxyError(w, http.StatusBadGateway, "The app URL is invalid.", rawTarget)
		return
	}

	prefix := "/proxy/" + appID
	targetOrigin := target.Scheme + "://" + target.Host
	publicHost := r.Host
	inboundProto := r.Header.Get("X-Forwarded-Proto")
	if inboundProto == "" {
		inboundProto = "http"
		if r.TLS != nil {
			inboundProto = "https"
		}
	}

	rp := &httputil.ReverseProxy{
		Transport:     h.transport,
		FlushInterval: -1, // stream SSE / long-poll responses immediately
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(target)
			pr.Out.URL.Path = joinPath(target.Path, upstreamPath)
			pr.Out.URL.RawPath = ""
			pr.Out.URL.RawQuery = r.URL.RawQuery
			pr.Out.Host = target.Host
			pr.SetXForwarded()
			pr.Out.Header.Set("X-Forwarded-Proto", inboundProto)
			pr.Out.Header.Set("X-Forwarded-Prefix", prefix)

			// Make same-origin checks (CSRF / WebSocket origin) in the app pass.
			if o := pr.In.Header.Get("Origin"); o != "" && sameHost(o, publicHost) {
				pr.Out.Header.Set("Origin", targetOrigin)
			}
			if ref := pr.In.Header.Get("Referer"); ref != "" && sameHost(ref, publicHost) {
				pr.Out.Header.Set("Referer", targetOrigin+stripPrefix(ref, prefix))
			}
			stripHomeCookies(pr.Out)

			// We need plain text to rewrite HTML.
			pr.Out.Header.Del("Accept-Encoding")
		},
		ModifyResponse: func(res *http.Response) error {
			res.Header.Del("X-Frame-Options")
			res.Header.Set("Referrer-Policy", "same-origin")
			for _, k := range []string{"Content-Security-Policy", "Content-Security-Policy-Report-Only"} {
				if csp := res.Header.Get(k); csp != "" {
					res.Header.Set(k, stripFrameAncestors(csp))
				}
			}
			res.Header.Del("Cross-Origin-Opener-Policy")
			res.Header.Del("Strict-Transport-Security")

			if loc := res.Header.Get("Location"); loc != "" {
				res.Header.Set("Location", rewriteLocation(loc, prefix, target.Host, publicHost))
			}
			if cookies := res.Header.Values("Set-Cookie"); len(cookies) > 0 {
				res.Header.Del("Set-Cookie")
				for _, c := range cookies {
					res.Header.Add("Set-Cookie", rewriteSetCookie(c, inboundProto == "https"))
				}
			}

			ct := strings.ToLower(res.Header.Get("Content-Type"))
			if !strings.Contains(ct, "text/html") || res.Header.Get("Content-Encoding") != "" {
				return nil
			}
			const maxHTML = 4 << 20
			if res.ContentLength > maxHTML {
				return nil
			}
			bodyBytes, readErr := io.ReadAll(io.LimitReader(res.Body, maxHTML+1))
			if readErr != nil {
				_ = res.Body.Close()
				return readErr
			}
			if len(bodyBytes) > maxHTML {
				// Too large to rewrite: pass the bytes already read plus the rest.
				res.Body = io.NopCloser(io.MultiReader(bytes.NewReader(bodyBytes), res.Body))
				return nil
			}
			_ = res.Body.Close()
			doc := rewriteHTML(string(bodyBytes), prefix, targetOrigin)
			updated := []byte(doc)
			res.Body = io.NopCloser(bytes.NewReader(updated))
			res.ContentLength = int64(len(updated))
			res.Header.Set("Content-Length", strconv.Itoa(len(updated)))
			res.Header.Del("ETag")
			return nil
		},
		ErrorHandler: func(rw http.ResponseWriter, req *http.Request, proxyErr error) {
			renderProxyError(rw, http.StatusBadGateway, "Home OS could not reach this app: "+proxyErr.Error(), rawTarget)
		},
	}

	rp.ServeHTTP(w, r)
}

func rewriteHTML(doc, prefix, targetOrigin string) string {
	// Absolute links to the upstream origin -> keep them inside the proxy.
	doc = strings.ReplaceAll(doc, targetOrigin+"/", prefix+"/")
	for _, attr := range []string{"src", "href", "action", "poster", "data-src"} {
		for _, q := range []string{`"`, `'`} {
			doc = strings.ReplaceAll(doc, attr+"="+q+"//", attr+"="+q+"\x00//") // protect protocol-relative
			doc = strings.ReplaceAll(doc, attr+"="+q+"/", attr+"="+q+prefix+"/")
			doc = strings.ReplaceAll(doc, attr+"="+q+"\x00//", attr+"="+q+"//")
			// Undo double prefixing when the app already emits prefixed paths.
			doc = strings.ReplaceAll(doc, attr+"="+q+prefix+prefix+"/", attr+"="+q+prefix+"/")
		}
	}
	doc = strings.ReplaceAll(doc, `url=/`, `url=`+prefix+`/`) // <meta http-equiv="refresh">
	doc = metaReferrerRe.ReplaceAllString(doc, "")

	shim := `<script src="` + prefix + shimPath + `"></script>`
	if loc := headOpenRe.FindStringIndex(doc); loc != nil {
		return doc[:loc[1]] + shim + doc[loc[1]:]
	}
	return shim + doc
}

// buildRuntimeShim keeps every request the embedded app makes inside /proxy/{id}/.
func buildRuntimeShim(prefix string) string {
	return fmt.Sprintf(`(function(){
var P=%q;
if(window.__homeosShim)return;window.__homeosShim=P;
function fix(u){
  try{
    if(u==null)return u;
    var s=(typeof u==="string")?u:(u instanceof URL?u.href:null);
    if(s===null)return u;
    if(s.charAt(0)==="/"&&s.charAt(1)!=="/"){return s.indexOf(P+"/")===0||s===P?s:P+s;}
    var x=new URL(s,location.href);
    if(x.origin===location.origin&&x.pathname.indexOf(P+"/")!==0&&x.pathname!==P){x.pathname=P+x.pathname;return typeof u==="string"?x.href:x;}
  }catch(e){}
  return u;
}
var oF=window.fetch;
if(oF){window.fetch=function(i,o){
  try{
    if(typeof i==="string"||i instanceof URL){i=fix(i);}
    else if(i&&i.url){var n=fix(i.url);if(n!==i.url){i=new Request(n,i);}}
  }catch(e){}
  return oF.call(this,i,o);
};}
var oX=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fix(u);return oX.apply(this,arguments);};
function wrapCtor(name,mapUrl){
  var O=window[name];if(!O)return;
  var W=function(u,a){u=mapUrl(u);return a!==undefined?new O(u,a):new O(u);};
  W.prototype=O.prototype;
  for(var k in O){try{W[k]=O[k];}catch(e){}}
  ["CONNECTING","OPEN","CLOSING","CLOSED"].forEach(function(k){if(k in O)W[k]=O[k];});
  window[name]=W;
}
wrapCtor("WebSocket",function(u){
  try{var s=typeof u==="string"?u:String(u);var x=new URL(s,location.href);
    if(x.host===location.host&&x.pathname.indexOf(P+"/")!==0){x.pathname=P+x.pathname;}
    if(x.protocol==="http:")x.protocol="ws:";if(x.protocol==="https:")x.protocol="wss:";
    return x.toString();}catch(e){return u;}
});
wrapCtor("EventSource",fix);
if(navigator.sendBeacon){var oB=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return oB(fix(u),d);};}
var oO=window.open;window.open=function(u){if(arguments.length){arguments[0]=fix(u);}return oO.apply(window,arguments);};
["pushState","replaceState"].forEach(function(f){
  var o=history[f];history[f]=function(s,t,u){if(u!=null){u=fix(u);}return o.call(history,s,t,u);};
});
try{
  if(navigator.serviceWorker){
    var noop=function(){return Promise.reject(new Error("Service workers are disabled inside Home OS"));};
    Object.defineProperty(navigator.serviceWorker,"register",{value:noop,configurable:true});
  }
}catch(e){}
document.addEventListener("click",function(e){
  var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;
  if(!a)return;var h=a.getAttribute("href");
  if(h&&h.charAt(0)==="/"&&h.charAt(1)!=="/"){var n=fix(h);if(n!==h)a.setAttribute("href",n);}
},true);
document.addEventListener("submit",function(e){
  var f=e.target;if(!f||!f.getAttribute)return;var h=f.getAttribute("action");
  if(h&&h.charAt(0)==="/"&&h.charAt(1)!=="/"){var n=fix(h);if(n!==h)f.setAttribute("action",n);}
},true);
})();`, prefix)
}

func rewriteLocation(loc, prefix, upstreamHost, publicHost string) string {
	u, err := url.Parse(loc)
	if err != nil {
		return loc
	}
	if u.Host != "" && !strings.EqualFold(u.Host, upstreamHost) && !strings.EqualFold(u.Host, publicHost) {
		return loc // external redirect (OAuth provider, etc.)
	}
	if !strings.HasPrefix(u.Path, "/") {
		if u.Host == "" {
			return loc // relative redirect: browser resolves it inside the prefix
		}
		u.Path = "/" + u.Path
	}
	if !strings.HasPrefix(u.Path, prefix+"/") && u.Path != prefix {
		u.Path = prefix + u.Path
	}
	u.Scheme, u.Host, u.User = "", "", nil
	return u.String()
}

func rewriteSetCookie(c string, https bool) string {
	parts := strings.Split(c, ";")
	out := parts[:1]
	for _, p := range parts[1:] {
		k := strings.ToLower(strings.TrimSpace(strings.SplitN(p, "=", 2)[0]))
		switch k {
		case "domain":
			continue // the cookie now belongs to the Home OS host
		case "secure":
			if !https {
				continue // would be rejected over plain-HTTP LAN access
			}
		case "samesite":
			if !https && strings.Contains(strings.ToLower(p), "none") {
				p = " SameSite=Lax"
			}
		}
		out = append(out, p)
	}
	return strings.Join(out, ";")
}

func stripHomeCookies(req *http.Request) {
	cookies := req.Cookies()
	if len(cookies) == 0 {
		return
	}
	req.Header.Del("Cookie")
	kept := make([]string, 0, len(cookies))
	for _, c := range cookies {
		if c.Name == HomeOSCookie || strings.HasPrefix(c.Name, "homeos_") {
			continue
		}
		kept = append(kept, c.Name+"="+c.Value)
	}
	if len(kept) > 0 {
		req.Header.Set("Cookie", strings.Join(kept, "; "))
	}
}

func sameHost(rawURL, host string) bool {
	u, err := url.Parse(rawURL)
	return err == nil && strings.EqualFold(u.Host, host)
}

func stripPrefix(rawURL, prefix string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "/"
	}
	p := u.Path
	if strings.HasPrefix(p, prefix) {
		p = strings.TrimPrefix(p, prefix)
	}
	if p == "" {
		p = "/"
	}
	if u.RawQuery != "" {
		p += "?" + u.RawQuery
	}
	return p
}

func renderProxyError(w http.ResponseWriter, status int, msg, target string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>App unavailable</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d12;color:#e7e9ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;padding:24px;box-sizing:border-box;">
<div style="max-width:420px;width:100%%;padding:28px 24px;border-radius:24px;background:#151821;border:1px solid #262a36;text-align:center;">
<div style="width:52px;height:52px;margin:0 auto 14px;border-radius:16px;background:rgba(251,113,133,.12);color:#fb7185;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;">!</div>
<div style="font-size:17px;font-weight:650;margin-bottom:6px;">App unavailable <span style="opacity:.5;font-weight:500">· %d</span></div>
<div style="font-size:14px;color:#a3a9b8;line-height:1.5;word-break:break-word;">%s</div>
<div style="margin-top:14px;padding:8px 10px;border-radius:10px;background:#0b0d12;font-size:12px;font-family:ui-monospace,Menlo,monospace;color:#7d8496;word-break:break-all;">%s</div>
<button onclick="location.reload()" style="margin-top:18px;padding:10px 18px;border:0;border-radius:999px;background:#e7e9ee;color:#0b0d12;font-weight:600;font-size:14px;cursor:pointer;">Try again</button>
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
