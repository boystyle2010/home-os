// Package icons provides real app icons: the dashboard-icons catalogue
// (https://github.com/homarr-labs/dashboard-icons, Apache-2.0) fetched through a
// CDN and cached on disk, favicons fetched from the app itself, and uploads.
//
// Icon references stored on apps:
//
//	"home", "shield", …   built-in glyph
//	"di:<slug>"           dashboard-icons PNG, served from /api/icons/di/<slug>.png
//	"img:<file>"          cached favicon / upload, served from /api/icons/file/<file>
package icons

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

const (
	DefaultCDN     = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons"
	maxIconBytes   = 1 << 20
	catalogMaxAge  = 7 * 24 * time.Hour
	catalogRetry   = 10 * time.Minute
	fetchTimeout   = 8 * time.Second
	cacheForClient = "public, max-age=604800"
)

var (
	slugRe = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,80}$`)
	fileRe = regexp.MustCompile(`^(up|fav|wp)-[a-f0-9]{16}\.(png|jpg|webp|gif|ico)$`)
	linkRe = regexp.MustCompile(`(?is)<link\b[^>]*>`)
	relRe  = regexp.MustCompile(`(?i)\brel\s*=\s*["']?([^"'>]+)`)
	hrefRe = regexp.MustCompile(`(?i)\bhref\s*=\s*["']?([^"'\s>]+)`)
)

type Store struct {
	dir    string
	cdn    string
	client *http.Client

	mu          sync.RWMutex
	slugs       map[string]bool
	sorted      []string
	loadedAt    time.Time
	lastAttempt time.Time
}

func NewStore(dataDir, cdn string) (*Store, error) {
	if cdn == "" {
		cdn = DefaultCDN
	}
	dir := filepath.Join(dataDir, "icons")
	if err := os.MkdirAll(filepath.Join(dir, "di"), 0o755); err != nil {
		return nil, err
	}
	s := &Store{
		dir:    dir,
		cdn:    strings.TrimSuffix(cdn, "/"),
		client: safeurl.NewClient(fetchTimeout),
	}
	s.loadCatalogFromDisk()
	return s, nil
}

// ── Catalogue ──────────────────────────────────────────────────────────────

func (s *Store) loadCatalogFromDisk() {
	raw, err := os.ReadFile(filepath.Join(s.dir, "tree.json"))
	if err != nil {
		return
	}
	info, _ := os.Stat(filepath.Join(s.dir, "tree.json"))
	if err := s.setCatalog(raw); err == nil && info != nil {
		s.mu.Lock()
		s.loadedAt = info.ModTime()
		s.mu.Unlock()
	}
}

func (s *Store) setCatalog(raw []byte) error {
	var tree struct {
		PNG []string `json:"png"`
	}
	if err := json.Unmarshal(raw, &tree); err != nil {
		return err
	}
	if len(tree.PNG) == 0 {
		return errors.New("empty icon catalogue")
	}
	slugs := make(map[string]bool, len(tree.PNG))
	sorted := make([]string, 0, len(tree.PNG))
	for _, f := range tree.PNG {
		slug := strings.TrimSuffix(f, ".png")
		if slug == f || !slugRe.MatchString(slug) {
			continue
		}
		slugs[slug] = true
		sorted = append(sorted, slug)
	}
	sort.Strings(sorted)
	s.mu.Lock()
	s.slugs, s.sorted, s.loadedAt = slugs, sorted, time.Now()
	s.mu.Unlock()
	return nil
}

// EnsureCatalog downloads the catalogue when missing or stale (rate limited).
func (s *Store) EnsureCatalog(ctx context.Context) error {
	s.mu.Lock()
	fresh := len(s.slugs) > 0 && time.Since(s.loadedAt) < catalogMaxAge
	recent := time.Since(s.lastAttempt) < catalogRetry
	if fresh || recent {
		has := len(s.slugs) > 0
		s.mu.Unlock()
		if has {
			return nil
		}
		return errors.New("icon catalogue unavailable")
	}
	s.lastAttempt = time.Now()
	s.mu.Unlock()

	raw, _, err := s.get(ctx, s.cdn+"/tree.json", 8<<20)
	if err != nil {
		return err
	}
	if err := s.setCatalog(raw); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(s.dir, "tree.json"), raw, 0o644)
}

func (s *Store) Has(slug string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.slugs[slug]
}

// Search returns catalogue slugs matching q: exact, then prefix, then substring.
func (s *Store) Search(q string, limit int) []string {
	q = strings.ToLower(strings.TrimSpace(q))
	s.mu.RLock()
	defer s.mu.RUnlock()
	if q == "" {
		return []string{}
	}
	var exact, prefix, sub []string
	for _, slug := range s.sorted {
		switch {
		case slug == q:
			exact = append(exact, slug)
		case strings.HasPrefix(slug, q):
			prefix = append(prefix, slug)
		case strings.Contains(slug, q) || strings.Contains(strings.ReplaceAll(slug, "-", ""), strings.ReplaceAll(q, " ", "")):
			sub = append(sub, slug)
		}
	}
	out := append(append(exact, prefix...), sub...)
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

// Guess maps container / image / app names to a catalogue slug, e.g.
// "ghcr.io/home-assistant/home-assistant:stable" → "home-assistant".
func (s *Store) Guess(candidates ...string) string {
	for _, c := range candidates {
		for _, slug := range slugVariants(c) {
			if s.Has(slug) {
				return slug
			}
		}
	}
	return ""
}

func slugVariants(raw string) []string {
	v := strings.ToLower(strings.TrimSpace(raw))
	if v == "" {
		return nil
	}
	if i := strings.LastIndex(v, "@"); i > 0 {
		v = v[:i]
	}
	if i := strings.LastIndex(v, ":"); i > strings.LastIndex(v, "/") {
		v = v[:i] // drop tag
	}
	if i := strings.LastIndex(v, "/"); i >= 0 {
		v = v[i+1:]
	}
	v = strings.NewReplacer(" ", "-", "_", "-").Replace(v)
	out := []string{v}
	for _, suf := range []string{"-server", "-app", "-web", "-docker", "-pro", "-community", "-ce", "-oss"} {
		if strings.HasSuffix(v, suf) {
			out = append(out, strings.TrimSuffix(v, suf))
		}
	}
	out = append(out, strings.ReplaceAll(v, "-", ""))
	return out
}

// ── Serving & caching ──────────────────────────────────────────────────────

// ServeDashboardIcon serves /api/icons/di/<slug>.png, downloading it once.
func (s *Store) ServeDashboardIcon(w http.ResponseWriter, r *http.Request, file string) {
	slug := strings.TrimSuffix(file, ".png")
	if slug == file || !slugRe.MatchString(slug) {
		http.NotFound(w, r)
		return
	}
	path := filepath.Join(s.dir, "di", slug+".png")
	if _, err := os.Stat(path); err != nil {
		data, ctype, err := s.get(r.Context(), s.cdn+"/png/"+slug+".png", maxIconBytes)
		if err != nil || !strings.HasPrefix(ctype, "image/") {
			http.Error(w, "icon unavailable", http.StatusBadGateway)
			return
		}
		if err := os.WriteFile(path, data, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}
	w.Header().Set("Cache-Control", cacheForClient)
	w.Header().Set("Content-Type", "image/png")
	http.ServeFile(w, r, path)
}

// ServeFile serves a cached favicon or upload.
func (s *Store) ServeFile(w http.ResponseWriter, r *http.Request, name string) {
	if !fileRe.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", cacheForClient)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, filepath.Join(s.dir, name))
}

// SaveUpload stores an uploaded image (PNG, JPEG, WebP, GIF or ICO; no SVG).
func (s *Store) SaveUpload(body io.Reader) (string, error) {
	data, err := io.ReadAll(io.LimitReader(body, maxIconBytes+1))
	if err != nil {
		return "", err
	}
	if len(data) > maxIconBytes {
		return "", errors.New("image is larger than 1 MB")
	}
	return s.saveImage("up", data)
}

// SaveWallpaper stores a wallpaper photo (JPEG, PNG or WebP, up to 8 MB).
func (s *Store) SaveWallpaper(body io.Reader) (string, error) {
	const limit = 8 << 20
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	if err != nil {
		return "", err
	}
	if len(data) > limit {
		return "", errors.New("image is larger than 8 MB")
	}
	switch imageExt(data) {
	case "jpg", "png", "webp":
	default:
		return "", errors.New("use a JPEG, PNG or WebP photo")
	}
	return s.saveImage("wp", data)
}

// FetchFavicon finds the best icon of the web app at appURL and caches it.
func (s *Store) FetchFavicon(ctx context.Context, appURL string) (string, error) {
	base, err := url.Parse(strings.TrimSpace(appURL))
	if err != nil || (base.Scheme != "http" && base.Scheme != "https") || base.Host == "" {
		return "", errors.New("the app has no valid http(s) address")
	}
	if err := safeurl.Validate(ctx, base.String()); err != nil {
		return "", errors.New(safeurl.Message(err))
	}
	candidates := []string{}
	if html, ctype, err := s.get(ctx, base.String(), 2<<20); err == nil && strings.Contains(ctype, "html") {
		candidates = append(candidates, iconLinks(base, string(html))...)
	}
	candidates = append(candidates,
		base.ResolveReference(&url.URL{Path: "/apple-touch-icon.png"}).String(),
		base.ResolveReference(&url.URL{Path: "/favicon.ico"}).String(),
	)
	for _, c := range candidates {
		if safeurl.Validate(ctx, c) != nil {
			continue
		}
		data, _, err := s.get(ctx, c, maxIconBytes)
		if err != nil {
			continue
		}
		if ref, err := s.saveImage("fav", data); err == nil {
			return ref, nil
		}
	}
	return "", errors.New("no usable icon found on this app")
}

// iconLinks returns <link rel=…icon…> hrefs, apple-touch-icon first.
func iconLinks(base *url.URL, html string) []string {
	var apple, other []string
	for _, tag := range linkRe.FindAllString(html, -1) {
		rel := relRe.FindStringSubmatch(tag)
		href := hrefRe.FindStringSubmatch(tag)
		if rel == nil || href == nil || !strings.Contains(strings.ToLower(rel[1]), "icon") {
			continue
		}
		ref, err := url.Parse(strings.TrimSpace(href[1]))
		if err != nil || strings.HasSuffix(strings.ToLower(ref.Path), ".svg") {
			continue
		}
		abs := base.ResolveReference(ref).String()
		if strings.Contains(strings.ToLower(rel[1]), "apple") {
			apple = append(apple, abs)
		} else {
			other = append(other, abs)
		}
	}
	return append(apple, other...)
}

func (s *Store) saveImage(prefix string, data []byte) (string, error) {
	ext := imageExt(data)
	if ext == "" {
		return "", errors.New("unsupported image type (use PNG, JPEG, WebP, GIF or ICO)")
	}
	sum := sha256.Sum256(data)
	name := fmt.Sprintf("%s-%s.%s", prefix, hex.EncodeToString(sum[:8]), ext)
	if err := os.WriteFile(filepath.Join(s.dir, name), data, 0o644); err != nil {
		return "", err
	}
	return "img:" + name, nil
}

func imageExt(data []byte) string {
	if len(data) >= 4 && bytes.Equal(data[:4], []byte{0, 0, 1, 0}) {
		return "ico"
	}
	switch http.DetectContentType(data) {
	case "image/png":
		return "png"
	case "image/jpeg":
		return "jpg"
	case "image/webp":
		return "webp"
	case "image/gif":
		return "gif"
	case "image/x-icon", "image/vnd.microsoft.icon":
		return "ico"
	}
	return ""
}

func (s *Store) get(ctx context.Context, rawURL string, limit int64) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("User-Agent", "HomeOS-icons")
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("%s: status %d", rawURL, resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, "", err
	}
	if int64(len(data)) > limit {
		return nil, "", errors.New("response too large")
	}
	ctype := resp.Header.Get("Content-Type")
	if ctype == "" {
		ctype = http.DetectContentType(data)
	}
	return data, ctype, nil
}

// ── Backup ─────────────────────────────────────────────────────────────────

var refRe = regexp.MustCompile(`img:((?:up|fav|wp)-[a-f0-9]{16}\.(?:png|jpg|webp|gif|ico))`)

// Refs lists the stored pictures that text mentions, each once.
func Refs(text string) []string {
	seen := map[string]bool{}
	var out []string
	for _, m := range refRe.FindAllStringSubmatch(text, -1) {
		if !seen[m[1]] {
			seen[m[1]] = true
			out = append(out, m[1])
		}
	}
	return out
}

// Read returns a stored picture.
func (s *Store) Read(name string) ([]byte, error) {
	if !fileRe.MatchString(name) {
		return nil, os.ErrNotExist
	}
	return os.ReadFile(filepath.Join(s.dir, name))
}

// CheckImage verifies that data really is the picture name stands for: the name
// carries its hash and its type.
func CheckImage(name string, data []byte) error {
	sum := sha256.Sum256(data)
	prefix, _, _ := strings.Cut(name, "-")
	if !fileRe.MatchString(name) || name != fmt.Sprintf("%s-%s.%s", prefix, hex.EncodeToString(sum[:8]), imageExt(data)) {
		return fmt.Errorf("picture %.40q is damaged", name)
	}
	return nil
}

// Put stores a picture that CheckImage accepted; false when it was already there.
func (s *Store) Put(name string, data []byte) (bool, error) {
	if err := CheckImage(name, data); err != nil {
		return false, err
	}
	if old, err := s.Read(name); err == nil && bytes.Equal(old, data) {
		return false, nil
	}
	path := filepath.Join(s.dir, name)
	if err := os.WriteFile(path+".tmp", data, 0o644); err != nil {
		_ = os.Remove(path + ".tmp")
		return false, err
	}
	return true, os.Rename(path+".tmp", path)
}

// Drop removes a picture that Put just added.
func (s *Store) Drop(name string) {
	if fileRe.MatchString(name) {
		_ = os.Remove(filepath.Join(s.dir, name))
	}
}

// Dir is where the pictures are.
func (s *Store) Dir() string { return s.dir }
