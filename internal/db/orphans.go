package db

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Orphan is one saved item whose account no longer exists. Older versions left
// these behind when an account was deleted. Nothing removes them on its own: an
// administrator reads the list and picks what to delete.
type Orphan struct {
	UserID int64  `json:"userId"`
	Kind   string `json:"kind"` // event | note | city | timer | stopwatch | countdown | settings | push | ha
	ID     string `json:"id"`
	Title  string `json:"title"`
	Date   string `json:"date,omitempty"`  // YYYY-MM-DD, of an event or a countdown
	Saved  int64  `json:"saved,omitempty"` // unix seconds
}

const noAccount = ` user_id > 0 AND user_id NOT IN (SELECT id FROM users)`

// preview is the first line with text, short enough for a list.
func preview(s string) string {
	for _, line := range strings.Split(s, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			if r := []rune(line); len(r) > 120 {
				return string(r[:120]) + "…"
			}
			return line
		}
	}
	return ""
}

// ListOrphans returns the calendar, notes, clock and settings of deleted accounts.
func ListOrphans(conn *sql.DB) ([]Orphan, error) {
	out := []Orphan{}
	read := func(query string, scan func(*sql.Rows) (Orphan, error)) error {
		rows, err := conn.Query(query)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			o, err := scan(rows)
			if err != nil {
				return err
			}
			if o.Kind != "" {
				out = append(out, o)
			}
		}
		return rows.Err()
	}
	if err := read(`SELECT user_id, id, title, date, updated_at FROM cal_events WHERE`+noAccount+` ORDER BY user_id, date`, func(r *sql.Rows) (Orphan, error) {
		o := Orphan{Kind: "event"}
		err := r.Scan(&o.UserID, &o.ID, &o.Title, &o.Date, &o.Saved)
		o.Saved = seconds(o.Saved)
		return o, err
	}); err != nil {
		return nil, err
	}
	if err := read(`SELECT user_id, id, body, updated_at FROM notes WHERE`+noAccount+` ORDER BY user_id, updated_at DESC`, func(r *sql.Rows) (Orphan, error) {
		o := Orphan{Kind: "note"}
		err := r.Scan(&o.UserID, &o.ID, &o.Title, &o.Saved)
		o.Title, o.Saved = preview(o.Title), seconds(o.Saved)
		return o, err
	}); err != nil {
		return nil, err
	}
	if err := read(`SELECT user_id, id, kind, data, updated_at FROM clock_items WHERE`+noAccount+` ORDER BY user_id, kind, sort`, func(r *sql.Rows) (Orphan, error) {
		var o Orphan
		var data string
		err := r.Scan(&o.UserID, &o.ID, &o.Kind, &data, &o.Saved)
		var d struct {
			Name, Label, Title, Date string
			DurationMs               int64
		}
		_ = json.Unmarshal([]byte(data), &d) // a damaged item is listed too, without a title
		o.Title, o.Date, o.Saved = preview(d.Name+d.Label+d.Title), d.Date, seconds(o.Saved)
		if o.Title == "" && d.DurationMs > 0 {
			o.Title = (time.Duration(d.DurationMs) * time.Millisecond).String()
		}
		return o, err
	}); err != nil {
		return nil, err
	}
	known, err := accountIDs(conn)
	if err != nil {
		return nil, err
	}
	err = read(`SELECT key, CAST(strftime('%s', updated_at) AS INTEGER) FROM settings WHERE key LIKE '`+uiConfigKey+`:%' ORDER BY key`, func(r *sql.Rows) (Orphan, error) {
		var key string
		var saved sql.NullInt64
		if err := r.Scan(&key, &saved); err != nil {
			return Orphan{}, err
		}
		id, err := strconv.ParseInt(strings.TrimPrefix(key, uiConfigKey+":"), 10, 64)
		if err != nil || id <= 0 || known[id] {
			return Orphan{}, nil
		}
		return Orphan{UserID: id, Kind: "settings", ID: key, Saved: saved.Int64}, nil
	})
	return out, err
}

func accountIDs(conn *sql.DB) (map[int64]bool, error) {
	rows, err := conn.Query(`SELECT id FROM users`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids[id] = true
	}
	return ids, rows.Err()
}

// seconds accepts both units: rows are stamped in milliseconds, very old ones in seconds.
func seconds(t int64) int64 {
	if t > 1e11 {
		return t / 1000
	}
	return t
}

// DeleteOrphans removes exactly these items, all or none on an error, and returns how
// many there were. The account is checked again in each statement: an item of an
// account that exists is never touched, whatever the request says.
func DeleteOrphans(conn *sql.DB, items []Orphan) (int, error) {
	tx, err := conn.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	total := 0
	for _, o := range items {
		var res sql.Result
		switch o.Kind {
		case "event":
			res, err = tx.Exec(`DELETE FROM cal_events WHERE id = ? AND user_id = ? AND`+noAccount, o.ID, o.UserID)
		case "note":
			res, err = tx.Exec(`DELETE FROM notes WHERE id = ? AND user_id = ? AND`+noAccount, o.ID, o.UserID)
		case "city", "timer", "stopwatch", "countdown":
			res, err = tx.Exec(`DELETE FROM clock_items WHERE id = ? AND user_id = ? AND kind = ? AND`+noAccount, o.ID, o.UserID, o.Kind)
		case "settings":
			if o.UserID <= 0 {
				continue // the household default
			}
			res, err = tx.Exec(`DELETE FROM settings WHERE key = ? AND ? NOT IN (SELECT id FROM users)`, settingsKey(o.UserID), o.UserID)
		default:
			return 0, fmt.Errorf("unknown kind %q", o.Kind)
		}
		if err != nil {
			return 0, err
		}
		n, _ := res.RowsAffected()
		total += int(n)
	}
	return total, tx.Commit()
}
