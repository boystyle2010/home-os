package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/webpush"
)

// Web Push (Settings → Notifications → This device): Clock timers and Calendar reminders
// reach the browsers / Home Screen web apps of the account they belong to, next to Bark.
// What is sent follows the same switches as Bark (Timers / Calendar events); unlike Bark
// it does not need a device key. iPhone: only for Home OS added to the Home Screen over https.
func registerWebPush(mux *http.ServeMux, authMgr *auth.Manager, conn *sql.DB, push *webpush.Store) {
	mux.HandleFunc("GET /api/webpush", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		key, err := push.PublicKey()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		type dev struct {
			Name     string `json:"name"`
			Added    int64  `json:"added"`
			Endpoint string `json:"endpoint"` // the page compares it with its own subscription
			Timers   bool   `json:"timers"`
			Events   bool   `json:"events"`
		}
		devs := []dev{}
		mine, err := push.Devices(auth.UserID(r))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		for _, d := range mine {
			want := d.Wanted()
			devs = append(devs, dev{d.Name, d.Added, d.Endpoint, want.Timers, want.Events})
		}
		writeJSON(w, http.StatusOK, map[string]any{"publicKey": key, "devices": devs})
	}))
	mux.HandleFunc("POST /api/webpush/subscribe", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var sub webpush.Subscription
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&sub); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if err := push.Add(auth.UserID(r), sub); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}))
	// Rename one of your own devices, or choose what it gets. Fields left out stay as they are.
	mux.HandleFunc("POST /api/webpush/device", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Endpoint string  `json:"endpoint"`
			Name     *string `json:"name"`
			Timers   *bool   `json:"timers"`
			Events   *bool   `json:"events"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ok, err := push.Update(auth.UserID(r), body.Endpoint, webpush.Change{Name: body.Name, Timers: body.Timers, Events: body.Events})
		switch {
		case errors.Is(err, webpush.ErrName):
			writeError(w, http.StatusBadRequest, err.Error())
		case err != nil:
			writeError(w, http.StatusInternalServerError, err.Error())
		case !ok:
			writeError(w, http.StatusNotFound, "this device is not registered")
		default:
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		}
	}))
	// Administrators: how many devices each account has. No names, no endpoints.
	mux.HandleFunc("GET /api/webpush/counts", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		counts, err := push.Counts()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, counts)
	}))
	mux.HandleFunc("POST /api/webpush/unsubscribe", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Endpoint string `json:"endpoint"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ok, err := push.Remove(auth.UserID(r), body.Endpoint)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"removed": ok})
	}))
	// A device that turned notifications on before devices had an account.
	mux.HandleFunc("POST /api/webpush/claim", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Endpoint string `json:"endpoint"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ok, err := push.Claim(auth.UserID(r), body.Endpoint)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"claimed": ok})
	}))
	mux.HandleFunc("POST /api/webpush/test", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Endpoint string `json:"endpoint"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		title, text := "Home OS", "Thông báo thử — thiết bị này đã nhận được thông báo từ Home OS."
		if settingsLang(conn) == "en" {
			text = "Test notification — this device gets notifications from Home OS."
		}
		if err := push.SendTo(ctx, auth.UserID(r), body.Endpoint, webpush.Message{Title: title, Body: text, Tag: "test", URL: "/"}); err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
	}))
}

// withWebPush sends the same text as a Web Push next to Bark (send), when the switch
// for that kind (on) is on: Bark to the household key, Web Push only to the devices of
// the account the timer or event belongs to that want this kind. It counts as sent when either reached a device.
func withWebPush(push *webpush.Store, conf func() serverconf.Notify, on func(serverconf.Notify) bool, kind webpush.Kind, tag, url string,
	send func(title, body string) (bool, error)) func(userID int64, title, body string) (bool, error) {
	return func(userID int64, title, body string) (bool, error) {
		sent, err := send(title, body)
		if !on(conf()) {
			return sent, err
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		n, perr := push.SendUser(ctx, userID, kind, webpush.Message{Title: title, Body: body, Tag: tag, URL: url})
		if perr != nil {
			log.Printf("web push: %v", perr)
		}
		if n > 0 {
			log.Printf("web push: %q sent to %d device(s)", title, n)
		}
		if err == nil && n == 0 {
			err = perr
		}
		return sent || n > 0, err
	}
}
