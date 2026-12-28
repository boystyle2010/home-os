package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/appmanager"
	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/backupfile"
	"github.com/boystyle2010/home-os/internal/icons"
	"github.com/boystyle2010/home-os/internal/omnidrive"
	"github.com/boystyle2010/home-os/internal/serverconf"
)

// registerOmniDrive adds the OmniDrive Pro routes (read-only token held by the server).
func registerOmniDrive(mux *http.ServeMux, protect protector, od *omnidrive.Client, baseURL func(context.Context) string, token func() string) {
	mux.HandleFunc("GET /api/omnidrive/status", protect(func(w http.ResponseWriter, r *http.Request) {
		maxAge := 10 * time.Minute
		fresh := r.URL.Query().Get("fresh") == "1"
		if fresh {
			maxAge = 0
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, od.Status(ctx, baseURL(ctx), token(), maxAge, r.URL.Query().Get("refresh") == "1"))
	}))
	mux.HandleFunc("GET /api/omnidrive/list", protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		out, err := od.List(ctx, baseURL(ctx), token(), r.URL.Query().Get("path"))
		if err != nil {
			var e *omnidrive.Error
			if errors.As(err, &e) {
				writeError(w, e.Status, e.Msg)
				return
			}
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	}))
}

// registerOmniDriveFiles adds the Files ↔ Home OS features: pick a wallpaper / app icon from
// OmniDrive (read-only token) and save Home OS backups into an OmniDrive folder (signed
// one-time ticket, see omniDriveBackup).
func registerOmniDriveFiles(mux *http.ServeMux, protect, admin protector, od *omnidrive.Client, baseURL func(context.Context) string, token func() string, store *icons.Store, bk *omniDriveBackup) {
	fail := func(w http.ResponseWriter, err error) {
		var e *omnidrive.Error
		if errors.As(err, &e) {
			writeError(w, e.Status, e.Msg)
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
	}
	// Thumbnail / preview for the picker.
	mux.HandleFunc("GET /api/omnidrive/image", protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		data, ct, err := od.Image(ctx, baseURL(ctx), token(), r.URL.Query().Get("path"))
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "private, max-age=300")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'")
		_, _ = w.Write(data)
	}))
	// Copies the picture into Home OS like a phone upload: {"path": "/Photos/a.jpg", "kind": "wallpaper" | "icon"}.
	mux.HandleFunc("POST /api/omnidrive/import", admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Path string `json:"path"`
			Kind string `json:"kind"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 8192)).Decode(&in); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		data, _, err := od.Image(ctx, baseURL(ctx), token(), in.Path)
		if err != nil {
			fail(w, err)
			return
		}
		switch in.Kind {
		case "wallpaper":
			ref, err := store.SaveWallpaper(bytes.NewReader(data))
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]string{"image": ref})
		case "icon":
			ref, err := store.SaveUpload(bytes.NewReader(data))
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusOK, map[string]string{"icon": ref})
		default:
			writeError(w, http.StatusBadRequest, "kind must be wallpaper or icon")
		}
	}))
	mux.HandleFunc("GET /api/omnidrive/backup", protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, bk.last())
	}))
	mux.HandleFunc("POST /api/omnidrive/backup", admin(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		res := bk.run(ctx)
		if res.Error != "" {
			writeJSON(w, http.StatusBadGateway, res)
			return
		}
		writeJSON(w, http.StatusOK, res)
	}))
}

// backupResult is the last OmniDrive backup, kept in KV "omnidrive_backup_last".
type backupResult struct {
	At     int64  `json:"at"`             // Unix ms of the attempt
	OK     bool   `json:"ok"`             // the attempt worked
	File   string `json:"file,omitempty"` // OmniDrive path of the saved file
	Kept   int    `json:"kept,omitempty"`
	Error  string `json:"error,omitempty"`
	LastOK int64  `json:"lastOk,omitempty"` // Unix ms of the last good backup
	Sealed bool   `json:"sealed,omitempty"` // the saved file is encrypted
}

type omniDriveBackup struct {
	od       *omnidrive.Client
	base     func(context.Context) string
	conf     func() serverconf.Config
	export   func(context.Context) ([]byte, error)
	loadLast func() string
	saveLast func(string)
	mu       sync.Mutex
}

func (b *omniDriveBackup) last() backupResult {
	var r backupResult
	_ = json.Unmarshal([]byte(b.loadLast()), &r)
	return r
}

// run saves one backup now (one at a time).
func (b *omniDriveBackup) run(ctx context.Context) backupResult {
	b.mu.Lock()
	defer b.mu.Unlock()
	prev := b.last()
	res := backupResult{At: time.Now().UnixMilli(), LastOK: prev.LastOK}
	c := b.conf()
	switch {
	case c.OmniDriveSSOCode == "":
		res.Error = "needs the OmniDrive sign-in code (OmniDrive → Security → Sign-in from Home OS)"
	case c.OmniDriveBackup.Folder == "":
		res.Error = "choose an OmniDrive folder for the backups"
	}
	if res.Error == "" {
		payload, err := b.export(ctx)
		if err != nil {
			res.Error = "could not read the Home OS settings: " + err.Error()
		} else {
			out, err := b.od.Backup(ctx, b.base(ctx), appmanager.SignTicket(c.OmniDriveSSOCode, "homeos", time.Now()), c.OmniDriveBackup.Folder, payload)
			if err != nil {
				res.Error = err.Error()
			} else {
				res.OK, res.File, res.Kept, res.LastOK = true, out.File, out.Kept, res.At
				res.Sealed = backupfile.Encrypted(payload)
			}
		}
	}
	if raw, err := json.Marshal(res); err == nil {
		b.saveLast(string(raw))
	}
	if !res.OK {
		log.Printf("omnidrive backup: %s", res.Error)
	}
	return res
}

// schedule saves a backup once a day while "daily backup" is on (checked every 15 minutes,
// so a server that was off catches up soon after it starts); after a failure it tries again
// an hour later.
func (b *omniDriveBackup) schedule(ctx context.Context) {
	t := time.NewTicker(15 * time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		if !dueBackup(b.conf(), b.last(), time.Now()) {
			continue
		}
		rctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
		b.run(rctx)
		cancel()
	}
}

func dueBackup(c serverconf.Config, last backupResult, now time.Time) bool {
	if !c.OmniDriveBackup.Auto || c.OmniDriveBackup.Folder == "" || c.OmniDriveSSOCode == "" {
		return false
	}
	if !last.OK && last.At > 0 && now.Sub(time.UnixMilli(last.At)) < time.Hour {
		return false
	}
	return last.LastOK == 0 || now.Sub(time.UnixMilli(last.LastOK)) >= 24*time.Hour
}

// registerBackupPassword sets or removes the password that encrypts the OmniDrive
// backups. The account password is asked: whoever knows the backup password can read
// every token in those files.
func registerBackupPassword(mux *http.ServeMux, authMgr *auth.Manager, conf *serverconf.Store) {
	mux.HandleFunc("POST /api/omnidrive/backup/password", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Password string `json:"password"` // "" = off
			Current  string `json:"current"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if in.Password != "" && !backupfile.GoodPassword(in.Password) {
			backupError(w, backupfile.ErrPassword)
			return
		}
		if !authMgr.Confirm(w, r, in.Current) {
			return
		}
		c := conf.Get()
		c.OmniDriveBackup.Password = in.Password
		saved, err := conf.Save(c)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"config": saved.Public()})
	}))
}
