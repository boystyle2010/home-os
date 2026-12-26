package db

import "testing"

func TestClockItems(t *testing.T) {
	conn, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	for _, raw := range []string{`{"name":"X","tz":"Mars/Base"}`, `{"name":"","tz":"Asia/Ho_Chi_Minh"}`} {
		if item, err := DecodeClockItem("city", []byte(raw)); err == nil {
			t.Errorf("bad city accepted: %+v", item)
		}
	}
	if _, err := DecodeClockItem("timer", []byte(`{"durationMs":500}`)); err == nil {
		t.Error("0.5 s timer accepted")
	}
	if _, err := DecodeClockItem("countdown", []byte(`{"title":"Tết","date":"2027-02-30"}`)); err == nil {
		t.Error("bad date accepted")
	}

	city, err := DecodeClockItem("city", []byte(`{"name":"Hồ Chí Minh","tz":"Asia/Ho_Chi_Minh"}`))
	if err != nil {
		t.Fatal(err)
	}
	saved, err := SaveClockItem(conn, 1, "city", "", city)
	if err != nil {
		t.Fatal(err)
	}
	cid := saved.(*ClockCity).ID
	tm, _ := DecodeClockItem("timer", []byte(`{"label":"Trà","durationMs":180000,"endsAt":1800000000000}`))
	saved, err = SaveClockItem(conn, 1, "timer", "", tm)
	if err != nil {
		t.Fatal(err)
	}
	tid := saved.(*ClockTimer).ID
	tm, _ = DecodeClockItem("timer", []byte(`{"label":"Trà","durationMs":180000,"remainingMs":90000}`))
	if _, err := SaveClockItem(conn, 1, "timer", tid, tm); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveClockItem(conn, 1, "timer", "nope", tm); err != ErrNotFound {
		t.Fatalf("update of missing timer: %v", err)
	}
	cd, _ := DecodeClockItem("countdown", []byte(`{"title":"Tết","date":"2027-02-06","yearly":false}`))
	if _, err := SaveClockItem(conn, 1, "countdown", "", cd); err != nil {
		t.Fatal(err)
	}
	if _, err := SaveStopwatch(conn, 1, Stopwatch{StartedAt: 5, ElapsedMs: 10, Laps: []int64{3}}); err != nil {
		t.Fatal(err)
	}

	st, err := GetClock(conn, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(st.Cities) != 1 || st.Cities[0].ID != cid || len(st.Timers) != 1 || st.Timers[0].RemainingMs != 90000 || st.Timers[0].EndsAt != 0 ||
		len(st.Countdowns) != 1 || st.Stopwatch.ElapsedMs != 10 || len(st.Stopwatch.Laps) != 1 {
		t.Fatalf("state: %+v", st)
	}
	if err := DeleteClockItem(conn, 1, "city", cid); err != nil {
		t.Fatal(err)
	}
	if err := DeleteClockItem(conn, 1, "timer", cid); err != ErrNotFound {
		t.Fatalf("delete with wrong kind: %v", err)
	}

	// Backup round trip keeps world clocks and countdowns.
	c2, _ := DecodeClockItem("city", []byte(`{"name":"Tokyo","tz":"Asia/Tokyo"}`))
	if _, err := SaveClockItem(conn, 1, "city", "", c2); err != nil {
		t.Fatal(err)
	}
	payload, err := ExportBackup(conn, "test")
	if err != nil {
		t.Fatal(err)
	}
	other, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	if err := ImportBackup(other, *payload, nil); err != nil {
		t.Fatal(err)
	}
	st, _ = GetClock(other, 1)
	if len(st.Cities) != 1 || st.Cities[0].Name != "Tokyo" || len(st.Countdowns) != 1 {
		t.Fatalf("restored: %+v", st)
	}
}
