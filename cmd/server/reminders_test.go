package main

import (
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

func ip(n int) *int { return &n }

func TestDueReminders(t *testing.T) {
	hcm, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	at := func(y int, m time.Month, d, h, min int) time.Time { return time.Date(y, m, d, h, min, 0, 0, hcm) }
	events := []db.Event{
		{ID: "meet", Title: "Họp", Date: "2026-12-03", Start: "10:00", Alert: ip(15), TZ: "Asia/Ho_Chi_Minh"},
		{ID: "bday", Title: "Sinh nhật", Date: "2020-12-04", AllDay: true, Repeat: "yearly", Alert: ip(1440), TZ: "Asia/Ho_Chi_Minh"},
		{ID: "gio", Title: "Giỗ", Date: "2025-12-14", AllDay: true, Repeat: "lunar-yearly", Alert: ip(0), TZ: "Asia/Ho_Chi_Minh"}, // 25/10 âm
		{ID: "none", Title: "No alert", Date: "2026-12-03", Start: "09:45"},
		{ID: "gym", Title: "Gym", Date: "2026-11-02", Start: "09:50", Repeat: "weekly", Alert: ip(5), TZ: "Asia/Ho_Chi_Minh"}, // Mondays
	}
	keys := func(now time.Time) map[string]bool {
		out := map[string]bool{}
		for _, r := range dueReminders(events, now, 2*time.Minute) {
			out[r.key] = true
		}
		return out
	}
	// 09:45 Thu 3 Dec 2026: the meeting (10:00 - 15 min).
	if k := keys(at(2026, 12, 3, 9, 45)); !k["meet|2026-12-03"] || len(k) != 1 {
		t.Fatalf("09:45 %v", k)
	}
	// 09:00: birthday tomorrow (all-day, 1 day before at 09:00) and the lunar 25/10 anniversary today.
	if k := keys(at(2026, 12, 3, 9, 0)); !k["bday|2026-12-04"] || !k["gio|2026-12-03"] || len(k) != 2 {
		t.Fatalf("09:00 %v", k)
	}
	// Window: 3 minutes late is too late.
	if k := keys(at(2026, 12, 3, 9, 48)); len(k) != 0 {
		t.Fatalf("09:48 %v", k)
	}
	// Weekly on Monday 7 Dec 09:45.
	if k := keys(at(2026, 12, 7, 9, 45)); !k["gym|2026-12-07"] {
		t.Fatalf("monday %v", k)
	}
	// Server in UTC: same instant, still due.
	if k := keys(at(2026, 12, 3, 9, 45).UTC()); !k["meet|2026-12-03"] {
		t.Fatalf("utc %v", k)
	}
	r := dueReminders(events, at(2026, 12, 3, 9, 0), 2*time.Minute)
	for _, x := range r {
		title, body := reminderText("vi", x, at(2026, 12, 3, 9, 0))
		t.Logf("%s: %s", title, body)
		if x.ev.ID == "bday" && body != "Ngày mai · cả ngày" {
			t.Fatalf("body %q", body)
		}
	}
	_, body := reminderText("vi", dueReminders(events, at(2026, 12, 3, 9, 45), 2*time.Minute)[0], at(2026, 12, 3, 9, 45))
	if body != "Hôm nay lúc 10:00" {
		t.Fatalf("body %q", body)
	}
}
