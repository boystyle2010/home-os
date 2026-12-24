package db

// Calendar events and notes for the built-in Calendar and Notes apps.

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const pimSchema = `
CREATE TABLE IF NOT EXISTS cal_events (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	date TEXT NOT NULL,
	end_date TEXT NOT NULL DEFAULT '',
	all_day INTEGER NOT NULL DEFAULT 1,
	start_time TEXT NOT NULL DEFAULT '',
	end_time TEXT NOT NULL DEFAULT '',
	repeat TEXT NOT NULL DEFAULT 'none',
	color TEXT NOT NULL DEFAULT '',
	location TEXT NOT NULL DEFAULT '',
	notes TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	alert INTEGER NOT NULL DEFAULT -1,
	tz TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS cal_events_date ON cal_events(date);

CREATE TABLE IF NOT EXISTS notes (
	id TEXT PRIMARY KEY,
	body TEXT NOT NULL DEFAULT '',
	pinned INTEGER NOT NULL DEFAULT 0,
	color TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
`

// ErrNotFound is returned when an event or note does not exist.
var ErrNotFound = errors.New("not found")

// Event is a calendar entry. Dates are local calendar dates (YYYY-MM-DD) so an
// all-day event never shifts with the time zone; times are HH:MM.
type Event struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Date     string `json:"date"`
	EndDate  string `json:"endDate"`
	AllDay   bool   `json:"allDay"`
	Start    string `json:"start"`
	End      string `json:"end"`
	Repeat   string `json:"repeat"` // none | daily | weekly | monthly | yearly | lunar-yearly
	Color    string `json:"color"`
	Location string `json:"location"`
	Notes    string `json:"notes"`
	// Alert is the reminder in minutes before the start (all-day events: before
	// 09:00 of the day); nil = no reminder. Sent through Bark by the server.
	Alert *int `json:"alert,omitempty"`
	// TZ is the IANA time zone of the device that saved the event, so the server
	// rings at the right local time even when its own clock runs in UTC.
	TZ        string `json:"tz,omitempty"`
	CreatedAt int64  `json:"createdAt"`
	UpdatedAt int64  `json:"updatedAt"`
	UserID    int64  `json:"userId,omitempty"`
}

// AlertChoices are the reminder offsets (minutes) the Calendar app offers.
var AlertChoices = map[int]bool{0: true, 5: true, 10: true, 15: true, 30: true, 60: true, 120: true, 1440: true, 2880: true, 10080: true}

// Note is a plain-text note; the first line is its title (like Apple Notes).
type Note struct {
	ID        string `json:"id"`
	Body      string `json:"body"`
	Pinned    bool   `json:"pinned"`
	Color     string `json:"color"`
	Folder    string `json:"folder"` // "" = no folder (0.11.0)
	CreatedAt int64  `json:"createdAt"`
	UpdatedAt int64  `json:"updatedAt"`
	UserID    int64  `json:"userId,omitempty"`
}

var (
	reDate  = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
	reTime  = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	reColor = regexp.MustCompile(`^(#[0-9a-fA-F]{6}|[a-z]{1,16})?$`)
	repeats = map[string]bool{"none": true, "daily": true, "weekly": true, "monthly": true, "yearly": true, "lunar-yearly": true}
)

const (
	maxNoteBytes  = 200 * 1024
	maxNotes      = 5000
	maxEvents     = 20000
	maxTitleRunes = 300
)

func newID(prefix string) string {
	b := make([]byte, 9)
	_, _ = rand.Read(b)
	return prefix + hex.EncodeToString(b)
}

// ValidateEvent cleans up an event and reports what is wrong with it.
func ValidateEvent(e *Event) error {
	e.Title = strings.TrimSpace(e.Title)
	e.Location = strings.TrimSpace(e.Location)
	if e.Title == "" {
		return errors.New("title is required")
	}
	if utf8.RuneCountInString(e.Title) > maxTitleRunes || utf8.RuneCountInString(e.Location) > maxTitleRunes {
		return errors.New("title is too long")
	}
	if len(e.Notes) > maxNoteBytes {
		return errors.New("notes are too long")
	}
	if !validDate(e.Date) {
		return errors.New("invalid date")
	}
	if e.EndDate == e.Date {
		e.EndDate = ""
	}
	if e.EndDate != "" && (!validDate(e.EndDate) || e.EndDate < e.Date) {
		return errors.New("invalid end date")
	}
	if e.AllDay {
		e.Start, e.End = "", ""
	} else {
		if !reTime.MatchString(e.Start) {
			return errors.New("invalid start time")
		}
		if e.End != "" && !reTime.MatchString(e.End) {
			return errors.New("invalid end time")
		}
		if e.End != "" && e.EndDate == "" && e.End < e.Start {
			return errors.New("end time is before start time")
		}
	}
	if e.Repeat == "" {
		e.Repeat = "none"
	}
	if !repeats[e.Repeat] {
		return errors.New("invalid repeat")
	}
	if !reColor.MatchString(e.Color) {
		return errors.New("invalid colour")
	}
	if e.Alert != nil && !AlertChoices[*e.Alert] {
		return errors.New("invalid reminder")
	}
	if e.TZ != "" {
		if _, err := time.LoadLocation(e.TZ); err != nil || len(e.TZ) > 64 {
			return errors.New("invalid time zone")
		}
	}
	return nil
}

func validDate(s string) bool {
	if !reDate.MatchString(s) {
		return false
	}
	_, err := time.Parse("2006-01-02", s)
	return err == nil
}

const eventCols = `id, title, date, end_date, all_day, start_time, end_time, repeat, color, location, notes, created_at, updated_at, alert, tz, user_id`

func scanEvent(row interface{ Scan(...any) error }) (Event, error) {
	var e Event
	var allDay, alert int
	err := row.Scan(&e.ID, &e.Title, &e.Date, &e.EndDate, &allDay, &e.Start, &e.End, &e.Repeat, &e.Color, &e.Location, &e.Notes, &e.CreatedAt, &e.UpdatedAt, &alert, &e.TZ, &e.UserID)
	e.AllDay = allDay == 1
	if alert >= 0 {
		e.Alert = &alert
	}
	return e, err
}

func alertCol(a *int) int {
	if a == nil {
		return -1
	}
	return *a
}

// migratePIM adds columns that newer versions need to an older database.
func migratePIM(conn *sql.DB) error {
	for _, c := range []struct{ name, def string }{
		{"alert", "INTEGER NOT NULL DEFAULT -1"},
		{"tz", "TEXT NOT NULL DEFAULT ''"},
	} {
		var n int
		if err := conn.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('cal_events') WHERE name = ?`, c.name).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			if _, err := conn.Exec(`ALTER TABLE cal_events ADD COLUMN ` + c.name + ` ` + c.def); err != nil {
				return err
			}
		}
	}
	// 0.11.0: notes can be kept in folders.
	var n int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'folder'`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if _, err := conn.Exec(`ALTER TABLE notes ADD COLUMN folder TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	for _, tbl := range []string{"cal_events", "notes"} {
		var c int
		if err := conn.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('` + tbl + `') WHERE name = 'user_id'`).Scan(&c); err != nil {
			return err
		}
		if c == 0 {
			if _, err := conn.Exec(`ALTER TABLE ` + tbl + ` ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0`); err != nil {
				return err
			}
		}
	}
	return nil
}

// CleanFolder trims a note folder name: at most 40 characters, no control characters.
func CleanFolder(s string) (string, error) {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > 40 {
		return "", errors.New("folder name is too long (max 40)")
	}
	for _, r := range s {
		if unicode.IsControl(r) {
			return "", errors.New("invalid folder name")
		}
	}
	return s, nil
}

// ListEvents returns one account's events (a home calendar is small; repeats are
// expanded by the client).
func ListEvents(conn *sql.DB, userID int64) ([]Event, error) {
	rows, err := conn.Query(`SELECT `+eventCols+` FROM cal_events WHERE user_id = ? ORDER BY date, start_time, title`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Event, 0)
	for rows.Next() {
		e, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// ListAllEvents returns every account's events (reminders and backup).
func ListAllEvents(conn *sql.DB) ([]Event, error) {
	rows, err := conn.Query(`SELECT ` + eventCols + ` FROM cal_events ORDER BY date, start_time, title`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Event, 0)
	for rows.Next() {
		e, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func GetEvent(conn *sql.DB, userID int64, id string) (*Event, error) {
	e, err := scanEvent(conn.QueryRow(`SELECT `+eventCols+` FROM cal_events WHERE id = ? AND user_id = ?`, id, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &e, nil
}

// SaveEvent inserts (empty ID) or updates an event owned by userID.
func SaveEvent(conn *sql.DB, userID int64, e Event) (*Event, error) {
	if err := ValidateEvent(&e); err != nil {
		return nil, err
	}
	e.UserID = userID
	now := time.Now().UnixMilli()
	allDay := 0
	if e.AllDay {
		allDay = 1
	}
	if e.ID == "" {
		var n int
		if err := conn.QueryRow(`SELECT COUNT(*) FROM cal_events WHERE user_id = ?`, userID).Scan(&n); err != nil {
			return nil, err
		}
		if n >= maxEvents {
			return nil, fmt.Errorf("too many events (max %d)", maxEvents)
		}
		e.ID = newID("ev_")
		e.CreatedAt, e.UpdatedAt = now, now
		_, err := conn.Exec(`INSERT INTO cal_events (`+eventCols+`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			e.ID, e.Title, e.Date, e.EndDate, allDay, e.Start, e.End, e.Repeat, e.Color, e.Location, e.Notes, e.CreatedAt, e.UpdatedAt, alertCol(e.Alert), e.TZ, userID)
		if err != nil {
			return nil, err
		}
		return &e, nil
	}
	old, err := GetEvent(conn, userID, e.ID)
	if err != nil {
		return nil, err
	}
	e.CreatedAt, e.UpdatedAt = old.CreatedAt, now
	_, err = conn.Exec(`UPDATE cal_events SET title=?, date=?, end_date=?, all_day=?, start_time=?, end_time=?, repeat=?, color=?, location=?, notes=?, updated_at=?, alert=?, tz=? WHERE id=? AND user_id=?`,
		e.Title, e.Date, e.EndDate, allDay, e.Start, e.End, e.Repeat, e.Color, e.Location, e.Notes, e.UpdatedAt, alertCol(e.Alert), e.TZ, e.ID, userID)
	if err != nil {
		return nil, err
	}
	return &e, nil
}

func DeleteEvent(conn *sql.DB, userID int64, id string) error {
	res, err := conn.Exec(`DELETE FROM cal_events WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ── Notes ──────────────────────────────────────────────────────────────────

const noteCols = `id, body, pinned, color, created_at, updated_at, folder, user_id`

func scanNote(row interface{ Scan(...any) error }) (Note, error) {
	var n Note
	var pinned int
	err := row.Scan(&n.ID, &n.Body, &pinned, &n.Color, &n.CreatedAt, &n.UpdatedAt, &n.Folder, &n.UserID)
	n.Pinned = pinned == 1
	return n, err
}

// ListNotes returns one account's notes, pinned first, then most recently edited.
func ListNotes(conn *sql.DB, userID int64) ([]Note, error) {
	rows, err := conn.Query(`SELECT `+noteCols+` FROM notes WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Note, 0)
	for rows.Next() {
		n, err := scanNote(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func ListAllNotes(conn *sql.DB) ([]Note, error) {
	rows, err := conn.Query(`SELECT ` + noteCols + ` FROM notes ORDER BY pinned DESC, updated_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Note, 0)
	for rows.Next() {
		n, err := scanNote(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func GetNote(conn *sql.DB, userID int64, id string) (*Note, error) {
	n, err := scanNote(conn.QueryRow(`SELECT `+noteCols+` FROM notes WHERE id = ? AND user_id = ?`, id, userID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &n, nil
}

// SaveNote inserts (empty ID) or updates a note owned by userID.
func SaveNote(conn *sql.DB, userID int64, n Note) (*Note, error) {
	if len(n.Body) > maxNoteBytes {
		return nil, errors.New("note is too long")
	}
	if !reColor.MatchString(n.Color) {
		return nil, errors.New("invalid colour")
	}
	folder, err := CleanFolder(n.Folder)
	if err != nil {
		return nil, err
	}
	n.Folder = folder
	n.UserID = userID
	now := time.Now().UnixMilli()
	pinned := 0
	if n.Pinned {
		pinned = 1
	}
	if n.ID == "" {
		var c int
		if err := conn.QueryRow(`SELECT COUNT(*) FROM notes WHERE user_id = ?`, userID).Scan(&c); err != nil {
			return nil, err
		}
		if c >= maxNotes {
			return nil, fmt.Errorf("too many notes (max %d)", maxNotes)
		}
		n.ID = newID("nt_")
		n.CreatedAt, n.UpdatedAt = now, now
		_, err := conn.Exec(`INSERT INTO notes (`+noteCols+`) VALUES (?,?,?,?,?,?,?,?)`, n.ID, n.Body, pinned, n.Color, n.CreatedAt, n.UpdatedAt, n.Folder, userID)
		if err != nil {
			return nil, err
		}
		return &n, nil
	}
	old, err := GetNote(conn, userID, n.ID)
	if err != nil {
		return nil, err
	}
	n.CreatedAt = old.CreatedAt
	n.UpdatedAt = now
	if old.Body == n.Body {
		n.UpdatedAt = old.UpdatedAt // pin / colour / folder only: keep its place in "recent"
	}
	_, err = conn.Exec(`UPDATE notes SET body=?, pinned=?, color=?, updated_at=?, folder=? WHERE id=? AND user_id=?`, n.Body, pinned, n.Color, n.UpdatedAt, n.Folder, n.ID, userID)
	if err != nil {
		return nil, err
	}
	return &n, nil
}

func DeleteNote(conn *sql.DB, userID int64, id string) error {
	res, err := conn.Exec(`DELETE FROM notes WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// replacePIM swaps all events and notes (backup restore).
func replacePIM(tx *sql.Tx, events []Event, notes []Note) error {
	if events != nil {
		if _, err := tx.Exec(`DELETE FROM cal_events`); err != nil {
			return err
		}
		for _, e := range events {
			if e.ID == "" || ValidateEvent(&e) != nil {
				continue
			}
			allDay := 0
			if e.AllDay {
				allDay = 1
			}
			if _, err := tx.Exec(`INSERT INTO cal_events (`+eventCols+`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
				e.ID, e.Title, e.Date, e.EndDate, allDay, e.Start, e.End, e.Repeat, e.Color, e.Location, e.Notes, e.CreatedAt, e.UpdatedAt, alertCol(e.Alert), e.TZ, e.UserID); err != nil {
				return err
			}
		}
	}
	if notes != nil {
		if _, err := tx.Exec(`DELETE FROM notes`); err != nil {
			return err
		}
		for _, n := range notes {
			if n.ID == "" || len(n.Body) > maxNoteBytes || !reColor.MatchString(n.Color) {
				continue
			}
			if f, err := CleanFolder(n.Folder); err == nil {
				n.Folder = f
			} else {
				n.Folder = ""
			}
			pinned := 0
			if n.Pinned {
				pinned = 1
			}
			if _, err := tx.Exec(`INSERT INTO notes (`+noteCols+`) VALUES (?,?,?,?,?,?,?,?)`, n.ID, n.Body, pinned, n.Color, n.CreatedAt, n.UpdatedAt, n.Folder, n.UserID); err != nil {
				return err
			}
		}
	}
	return nil
}
