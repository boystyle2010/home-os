package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/webpush"
)

// Web Push (Settings → Notifications → This device): Clock timers and Calendar reminders
// reach every browser / Home Screen web app that turned notifications on, next to Bark.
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
		}
		devs := []dev{}
		for _, d := range push.Devices() {
			devs = append(devs, dev{d.Name, d.Added, d.Endpoint})
		}
		writeJSON(w, http.StatusOK, map[string]any{"publicKey": key, "devices": devs})
	}))
	mux.HandleFunc("POST /api/webpush/subscribe", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var sub webpush.Subscription
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&sub); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if err := push.Add(sub); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}))
	mux.HandleFunc("POST /api/webpush/unsubscribe", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Endpoint string `json:"endpoint"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ok, err := push.Remove(body.Endpoint)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"removed": ok})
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
		if err := push.SendTo(ctx, body.Endpoint, webpush.Message{Title: title, Body: text, Tag: "test", URL: "/"}); err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
	}))
}

// withWebPush sends the same text as a Web Push next to Bark (send), when the switch
// for that kind (on) is on. It counts as sent when either reached a device.
func withWebPush(push *webpush.Store, conf func() serverconf.Notify, on func(serverconf.Notify) bool, tag, url string,
	send func(title, body string) (bool, error)) func(title, body string) (bool, error) {
	return func(title, body string) (bool, error) {
		sent, err := send(title, body)
		if !on(conf()) || len(push.Devices()) == 0 {
			return sent, err
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		n, perr := push.SendAll(ctx, webpush.Message{Title: title, Body: body, Tag: tag, URL: url})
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
