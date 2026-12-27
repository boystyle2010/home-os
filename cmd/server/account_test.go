package main

import (
	"database/sql"
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

// A disabled account gets no timer alarm and no calendar reminder; the others do,
// also when two accounts have a timer with the same id.
func TestDisabledAccountIsSilent(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	now := time.Now()
	alert := 0
	for _, id := range []int64{1, 2, 3} {
		saveTimer(t, conn, id, now.Add(-time.Second).UnixMilli())
		if _, err := db.SaveEvent(conn, id, db.Event{Title: "Dentist", Date: now.Format("2006-01-02"), Start: now.Format("15:04"), Alert: &alert}); err != nil {
			t.Fatal(err)
		}
	}
	active := func(id int64) bool { return id != 2 }
	for name, run := range map[string]func(send func(int64, string, string) (bool, error)){
		"timers": func(send func(int64, string, string) (bool, error)) {
			checkTimers(conn, active, send, map[string]int64{}, now.UnixMilli())
		},
		"reminders": func(send func(int64, string, string) (bool, error)) {
			checkReminders(conn, active, send, map[string]int64{}, now)
		},
	} {
		got := map[int64]int{}
		run(func(id int64, _, _ string) (bool, error) { got[id]++; return true, nil })
		if got[1] != 1 || got[2] != 0 || got[3] != 1 {
			t.Errorf("%s sent: %v", name, got)
		}
	}
}

func saveTimer(t *testing.T, conn *sql.DB, user, endsAt int64) {
	t.Helper()
	item, err := db.DecodeClockItem("timer", []byte(`{"durationMs":60000}`))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.SaveClockItem(conn, user, "timer", "", item); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(`UPDATE clock_items SET id = 'same', data = json_set(data, '$.endsAt', ?) WHERE user_id = ?`, endsAt, user); err != nil {
		t.Fatal(err)
	}
}
