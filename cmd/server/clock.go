package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
)

// registerClock adds the Clock app API: world clocks, timers, the stopwatch and
// countdowns. GET returns everything plus the server time (clients correct their clock).
func registerClock(mux *http.ServeMux, protect protector, conn *sql.DB) {
	kinds := map[string]string{"cities": "city", "timers": "timer", "countdowns": "countdown"}
	body := func(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64*1024))
		if err != nil {
			writeError(w, http.StatusBadRequest, "request too large")
			return nil, false
		}
		return b, true
	}
	fail := func(w http.ResponseWriter, err error) {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
	}
	kindOf := func(w http.ResponseWriter, r *http.Request) (string, bool) {
		k, ok := kinds[r.PathValue("kind")]
		if !ok {
			writeError(w, http.StatusNotFound, "unknown list")
		}
		return k, ok
	}

	mux.HandleFunc("GET /api/clock", protect(func(w http.ResponseWriter, r *http.Request) {
		st, err := db.GetClock(conn, auth.UserID(r))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, st)
	}))
	mux.HandleFunc("PUT /api/clock/stopwatch", protect(func(w http.ResponseWriter, r *http.Request) {
		b, ok := body(w, r)
		if !ok {
			return
		}
		var s db.Stopwatch
		if err := json.Unmarshal(b, &s); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		saved, err := db.SaveStopwatch(conn, auth.UserID(r), s)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, saved)
	}))
	mux.HandleFunc("PUT /api/clock/{kind}/order", protect(func(w http.ResponseWriter, r *http.Request) {
		kind, ok := kindOf(w, r)
		if !ok {
			return
		}
		var ids []string
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&ids); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if err := db.ReorderClock(conn, auth.UserID(r), kind, ids); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	save := func(id string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			kind, ok := kindOf(w, r)
			if !ok {
				return
			}
			b, ok := body(w, r)
			if !ok {
				return
			}
			item, err := db.DecodeClockItem(kind, b)
			if err != nil {
				fail(w, err)
				return
			}
			if id == "path" {
				id = r.PathValue("id")
			}
			saved, err := db.SaveClockItem(conn, auth.UserID(r), kind, id, item)
			if err != nil {
				fail(w, err)
				return
			}
			status := http.StatusOK
			if id == "" {
				status = http.StatusCreated
			}
			writeJSON(w, status, saved)
		}
	}
	mux.HandleFunc("POST /api/clock/{kind}", protect(func(w http.ResponseWriter, r *http.Request) { save("")(w, r) }))
	mux.HandleFunc("PUT /api/clock/{kind}/{id}", protect(func(w http.ResponseWriter, r *http.Request) { save("path")(w, r) }))
	mux.HandleFunc("DELETE /api/clock/{kind}/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		kind, ok := kindOf(w, r)
		if !ok {
			return
		}
		if err := db.DeleteClockItem(conn, auth.UserID(r), kind, r.PathValue("id")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
}

// timerAlarm sends the Bark alarm for an ended Clock timer; it returns false when
// Bark alerts for timers are off.
type timerAlarm func(userID int64, title, body string) (bool, error)

// watchTimers rings (through Bark) every Clock timer that ends, so the phone sounds
// and vibrates even when Home OS is closed — a web page can't do that by itself on
// iOS. Timers that ended more than two minutes ago (e.g. while the server was down)
// are not announced.
// Timers of a disabled account (active) stay silent.
func watchTimers(ctx context.Context, conn *sql.DB, active func(int64) bool, alarm timerAlarm) {
	fired := map[string]int64{} // account|timer id -> endsAt already announced
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			checkTimers(conn, active, alarm, fired, time.Now().UnixMilli())
		}
	}
}

func checkTimers(conn *sql.DB, active func(int64) bool, alarm timerAlarm, fired map[string]int64, now int64) {
	timers, err := db.AllTimers(conn)
	if err != nil {
		return
	}
	live := map[string]bool{}
	for _, t := range timers {
		key := fmt.Sprintf("%d|%s", t.UserID, t.ID) // two accounts can have the same timer id
		live[key] = true
		if t.EndsAt <= 0 || t.EndsAt > now || fired[key] == t.EndsAt {
			continue
		}
		fired[key] = t.EndsAt
		if now-t.EndsAt > 2*60*1000 || !active(t.UserID) {
			continue
		}
		title, body := timerText(conn, t)
		if sent, err := alarm(t.UserID, title, body); err != nil {
			log.Printf("clock: timer alarm: %v", err)
		} else if sent {
			log.Printf("clock: timer %s ended, Bark alarm sent", t.ID)
		}
	}
	for id := range fired {
		if !live[id] {
			delete(fired, id)
		}
	}
}

// timerText is the alarm text in the language chosen in Home OS settings.
func timerText(conn *sql.DB, t db.ClockTimer) (string, string) {
	lang := settingsLang(conn)
	d := time.Duration(t.DurationMs) * time.Millisecond
	if lang == "en" {
		label := t.Label
		if label == "" {
			label = "Timer"
		}
		return "Time’s up!", fmt.Sprintf("%s (%s) has ended.", label, fmtDuration(d))
	}
	label := t.Label
	if label == "" {
		label = "Hẹn giờ"
	}
	return "Hết giờ!", fmt.Sprintf("%s (%s) đã kết thúc.", label, fmtDuration(d))
}

func fmtDuration(d time.Duration) string {
	h, m, s := int(d.Hours()), int(d.Minutes())%60, int(d.Seconds())%60
	if h > 0 {
		return fmt.Sprintf("%d:%02d:%02d", h, m, s)
	}
	return fmt.Sprintf("%02d:%02d", m, s)
}
