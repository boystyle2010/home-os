package db

import (
	"encoding/json"
	"testing"
)

func TestEventsCRUDAndValidation(t *testing.T) {
	conn, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	bad := []Event{
		{Title: "", Date: "2026-12-02", AllDay: true},
		{Title: "x", Date: "2026-02-30", AllDay: true},
		{Title: "x", Date: "2026-12-02", Start: "25:00"},
		{Title: "x", Date: "2026-12-02", Start: "10:00", End: "09:00"},
		{Title: "x", Date: "2026-12-02", EndDate: "2026-12-01", AllDay: true},
		{Title: "x", Date: "2026-12-02", AllDay: true, Repeat: "hourly"},
		{Title: "x", Date: "2026-12-02", AllDay: true, Color: "red;}"},
	}
	for i, e := range bad {
		if _, err := SaveEvent(conn, 1, e); err == nil {
			t.Errorf("bad event %d accepted", i)
		}
	}

	e, err := SaveEvent(conn, 1, Event{Title: " Giỗ ông ", Date: "2026-12-02", AllDay: true, Start: "10:00", Repeat: "lunar-yearly", Color: "#ff3b30"})
	if err != nil {
		t.Fatal(err)
	}
	if e.ID == "" || e.Title != "Giỗ ông" || e.Start != "" {
		t.Fatalf("unexpected saved event %+v", e)
	}
	e.AllDay = false
	e.Start, e.End = "09:00", "10:30"
	if _, err := SaveEvent(conn, 1, *e); err != nil {
		t.Fatal(err)
	}
	list, _ := ListEvents(conn, 1)
	if len(list) != 1 || list[0].Start != "09:00" || list[0].AllDay {
		t.Fatalf("update not stored: %+v", list)
	}
	if err := DeleteEvent(conn, 1, e.ID); err != nil {
		t.Fatal(err)
	}
	if err := DeleteEvent(conn, 1, e.ID); err != ErrNotFound {
		t.Fatalf("second delete: %v", err)
	}
	if _, err := SaveEvent(conn, 1, Event{ID: "ev_missing", Title: "x", Date: "2026-12-02", AllDay: true}); err != ErrNotFound {
		t.Fatalf("update of missing event: %v", err)
	}
}

func TestNotesOrderAndBackup(t *testing.T) {
	conn, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	a, _ := SaveNote(conn, 1, Note{Body: "Shopping\nmilk"})
	b, _ := SaveNote(conn, 1, Note{Body: "Ideas"})
	a.Pinned = true
	if _, err := SaveNote(conn, 1, *a); err != nil {
		t.Fatal(err)
	}
	list, _ := ListNotes(conn, 1)
	if len(list) != 2 || list[0].ID != a.ID || list[1].ID != b.ID {
		t.Fatalf("pinned note should come first: %+v", list)
	}

	if _, err := SaveEvent(conn, 1, Event{Title: "Trip", Date: "2026-12-20", EndDate: "2026-12-22", AllDay: true}); err != nil {
		t.Fatal(err)
	}
	payload, err := ExportBackup(conn, "test")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(payload)

	other, _ := Init(t.TempDir())
	defer other.Close()
	var back BackupPayload
	if err := json.Unmarshal(raw, &back); err != nil {
		t.Fatal(err)
	}
	if err := ImportBackup(other, back, nil); err != nil {
		t.Fatal(err)
	}
	notes, _ := ListNotes(other, 1)
	events, _ := ListEvents(other, 1)
	if len(notes) != 2 || len(events) != 1 || events[0].EndDate != "2026-12-22" {
		t.Fatalf("restore lost data: %d notes, %+v", len(notes), events)
	}

	// An old backup without events / notes keeps what is there.
	if err := ImportBackup(other, BackupPayload{Settings: json.RawMessage(`{}`)}, nil); err != nil {
		t.Fatal(err)
	}
	if n, _ := ListNotes(other, 1); len(n) != 2 {
		t.Fatal("old backup wiped notes")
	}
}

func TestNoteFolders(t *testing.T) {
	conn, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	n, err := SaveNote(conn, 1, Note{Body: "Recipe", Folder: "  Nấu ăn "})
	if err != nil || n.Folder != "Nấu ăn" {
		t.Fatalf("folder not trimmed: %+v %v", n, err)
	}
	if _, err := SaveNote(conn, 1, Note{Body: "x", Folder: "a\nb"}); err == nil {
		t.Fatal("control characters accepted")
	}
	if _, err := SaveNote(conn, 1, Note{Body: "x", Folder: "12345678901234567890123456789012345678901"}); err == nil {
		t.Fatal("41-character folder accepted")
	}
	before := n.UpdatedAt
	n.Folder = ""
	moved, err := SaveNote(conn, 1, *n)
	if err != nil || moved.Folder != "" || moved.UpdatedAt != before {
		t.Fatalf("moving out of a folder should keep the edit time: %+v %v", moved, err)
	}
	payload, _ := ExportBackup(conn, "test")
	other, _ := Init(t.TempDir())
	defer other.Close()
	n.Folder = "Kept"
	SaveNote(conn, 1, *n)
	payload, _ = ExportBackup(conn, "test")
	raw, _ := json.Marshal(payload)
	var back BackupPayload
	json.Unmarshal(raw, &back)
	if err := ImportBackup(other, back, nil); err != nil {
		t.Fatal(err)
	}
	notes, _ := ListNotes(other, 1)
	if len(notes) != 1 || notes[0].Folder != "Kept" {
		t.Fatalf("folder lost in backup: %+v", notes)
	}
}
