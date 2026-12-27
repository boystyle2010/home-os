package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/lunar"
)

// eventReminder sends one Calendar reminder; false when reminders are off.
type eventReminder func(userID int64, title, body string) (bool, error)

// allDayAt is the clock time all-day reminders are counted from (like iOS).
const allDayAt = 9 * time.Hour

// watchReminders sends a Bark notification at the reminder time of every
// Calendar event (repeats included), so it reaches the phone with Home OS closed.
// Events of a disabled account (active) stay silent.
func watchReminders(ctx context.Context, conn *sql.DB, active func(int64) bool, remind eventReminder) {
	sent := map[string]int64{} // event id|occurrence date -> fire time (ms)
	tick := time.NewTicker(20 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			checkReminders(conn, active, remind, sent, time.Now())
		}
	}
}

// reminder is one due reminder.
type reminder struct {
	key   string
	at    time.Time // when the reminder fires
	start time.Time // when the occurrence starts
	ev    db.Event
}

// dueReminders lists the reminders that fire in (now-window, now].
func dueReminders(events []db.Event, now time.Time, window time.Duration) []reminder {
	var out []reminder
	for _, e := range events {
		if e.Alert == nil {
			continue
		}
		loc := time.Local
		if e.TZ != "" {
			if l, err := time.LoadLocation(e.TZ); err == nil {
				loc = l
			}
		}
		first, err := time.ParseInLocation("2006-01-02", e.Date, loc)
		if err != nil {
			continue
		}
		local := now.In(loc)
		today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, loc)
		alert := time.Duration(*e.Alert) * time.Minute
		// The occurrence can start up to the longest reminder (7 days) + 1 day ahead.
		for i := -1; i <= 8; i++ {
			day := today.AddDate(0, 0, i)
			if day.Before(first) || !startsOn(e, first, day) {
				continue
			}
			start := day.Add(allDayAt)
			if !e.AllDay {
				var h, m int
				if _, err := fmt.Sscanf(e.Start, "%d:%d", &h, &m); err != nil {
					continue
				}
				start = time.Date(day.Year(), day.Month(), day.Day(), h, m, 0, 0, loc)
			}
			at := start.Add(-alert)
			if at.After(now) || !at.After(now.Add(-window)) {
				continue
			}
			out = append(out, reminder{key: e.ID + "|" + day.Format("2006-01-02"), at: at, start: start, ev: e})
		}
	}
	return out
}

// startsOn reports whether an occurrence of e begins on day (same rules as
// occursOn in frontend/src/pim.js, start day only).
func startsOn(e db.Event, first, day time.Time) bool {
	switch e.Repeat {
	case "daily":
		return true
	case "weekly":
		return day.Weekday() == first.Weekday()
	case "monthly":
		return day.Day() == first.Day()
	case "yearly":
		return day.Day() == first.Day() && day.Month() == first.Month()
	case "lunar-yearly":
		a := lunar.FromSolar(day.Day(), int(day.Month()), day.Year())
		b := lunar.FromSolar(first.Day(), int(first.Month()), first.Year())
		return !a.Leap && a.Day == b.Day && a.Month == b.Month
	default:
		return day.Equal(first)
	}
}

func checkReminders(conn *sql.DB, active func(int64) bool, remind eventReminder, sent map[string]int64, now time.Time) {
	events, err := db.ListAllEvents(conn)
	if err != nil {
		return
	}
	lang := settingsLang(conn)
	for _, r := range dueReminders(events, now, 2*time.Minute) {
		if sent[r.key] == r.at.UnixMilli() || !active(r.ev.UserID) {
			continue
		}
		sent[r.key] = r.at.UnixMilli()
		title, body := reminderText(lang, r, now)
		if ok, err := remind(r.ev.UserID, title, body); err != nil {
			log.Printf("calendar: reminder: %v", err)
		} else if ok {
			log.Printf("calendar: reminder sent for %s", r.key)
		}
	}
	cut := now.Add(-time.Hour).UnixMilli()
	for k, at := range sent {
		if at < cut {
			delete(sent, k)
		}
	}
}

func settingsLang(conn *sql.DB) string {
	if raw, err := db.GetSettingsJSON(conn, 0); err == nil {
		var s struct {
			Lang string `json:"lang"`
		}
		if json.Unmarshal([]byte(raw), &s) == nil && s.Lang == "en" {
			return "en"
		}
	}
	return "vi"
}

// reminderText: title = the event, body = when (+ where).
func reminderText(lang string, r reminder, now time.Time) (string, string) {
	start := r.start
	local := now.In(start.Location())
	days := int(time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, time.UTC).Sub(
		time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)).Hours() / 24)
	var when string
	switch {
	case days == 0 && lang == "en":
		when = "Today"
	case days == 0:
		when = "Hôm nay"
	case days == 1 && lang == "en":
		when = "Tomorrow"
	case days == 1:
		when = "Ngày mai"
	case lang == "en":
		when = start.Format("Mon 01/02")
	default:
		when = start.Format("02/01")
	}
	if r.ev.AllDay {
		if lang == "en" {
			when += " · all day"
		} else {
			when += " · cả ngày"
		}
	} else {
		if lang == "en" {
			when += " at " + start.Format("15:04")
		} else {
			when += " lúc " + start.Format("15:04")
		}
		if r.ev.End != "" && r.ev.EndDate == "" {
			when += "–" + r.ev.End
		}
	}
	if loc := strings.TrimSpace(r.ev.Location); loc != "" {
		when += " · " + loc
	}
	return r.ev.Title, when
}
