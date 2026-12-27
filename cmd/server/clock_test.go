package main

import (
	"testing"

	"github.com/boystyle2010/home-os/internal/db"
)

func everyone(int64) bool { return true }

func TestCheckTimersRingsOnce(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	add := func(raw string) string {
		item, err := db.DecodeClockItem("timer", []byte(raw))
		if err != nil {
			t.Fatal(err)
		}
		saved, err := db.SaveClockItem(conn, 1, "timer", "", item)
		if err != nil {
			t.Fatal(err)
		}
		return saved.(*db.ClockTimer).ID
	}
	const now = int64(1_800_000_000_000)
	add(`{"label":"Tea","durationMs":180000,"endsAt":1799999999000}`) // ended 1 s ago
	add(`{"durationMs":60000,"endsAt":1800000030000}`)                // still running
	add(`{"durationMs":60000,"endsAt":1799990000000}`)                // ended 10 min ago
	add(`{"durationMs":60000,"remainingMs":30000}`)                   // paused

	var got []string
	alarm := func(_ int64, title, body string) (bool, error) {
		got = append(got, title+" "+body)
		return true, nil
	}
	fired := map[string]int64{}
	checkTimers(conn, everyone, alarm, fired, now)
	if len(got) != 1 || got[0] != "Hết giờ! Tea (03:00) đã kết thúc." {
		t.Fatalf("alarms = %q", got)
	}
	checkTimers(conn, everyone, alarm, fired, now+1000)
	if len(got) != 1 {
		t.Fatalf("rang twice: %q", got)
	}
	checkTimers(conn, everyone, alarm, fired, now+31000)
	if len(got) != 2 || got[1] != "Hết giờ! Hẹn giờ (01:00) đã kết thúc." {
		t.Fatalf("second timer: %q", got)
	}
}
