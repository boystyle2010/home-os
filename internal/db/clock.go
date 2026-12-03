package db

// State of the built-in Clock app: world clocks, timers, the stopwatch and
// countdowns to dates. Kept on the server so every device shows the same
// timers and stopwatch (times are Unix milliseconds; the client draws them).

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const clockSchema = `
CREATE TABLE IF NOT EXISTS clock_items (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	sort INTEGER NOT NULL DEFAULT 0,
	data TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS clock_items_kind ON clock_items(kind, sort);
`

// ClockCity is a world clock: a place name and its IANA time zone.
type ClockCity struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	TZ   string `json:"tz"`
}

// ClockTimer counts down DurationMs. Running: EndsAt is set. Paused: RemainingMs
// is set. Idle: both are 0.
type ClockTimer struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	DurationMs  int64  `json:"durationMs"`
	EndsAt      int64  `json:"endsAt"`
	RemainingMs int64  `json:"remainingMs"`
}

// Stopwatch: running while StartedAt > 0; total = ElapsedMs + (now - StartedAt).
// Laps holds the total time at each lap press.
type Stopwatch struct {
	StartedAt int64   `json:"startedAt"`
	ElapsedMs int64   `json:"elapsedMs"`
	Laps      []int64 `json:"laps"`
}

// Countdown to a date (Tết, a birthday, a trip…), optionally every year.
type Countdown struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Date   string `json:"date"` // YYYY-MM-DD
	Time   string `json:"time"` // HH:MM or ""
	Yearly bool   `json:"yearly"`
	Color  string `json:"color"`
}

// ClockState is everything the Clock app shows. Now lets clients correct their clock.
type ClockState struct {
	Now        int64        `json:"now"`
	Cities     []ClockCity  `json:"cities"`
	Timers     []ClockTimer `json:"timers"`
	Stopwatch  Stopwatch    `json:"stopwatch"`
	Countdowns []Countdown  `json:"countdowns"`
}

const (
	maxCities     = 30
	maxTimers     = 20
	maxCountdowns = 100
	maxLaps       = 300
	maxTimerMs    = 100 * 3600 * 1000
	stopwatchID   = "stopwatch"
)

var clockLimits = map[string]int{"city": maxCities, "timer": maxTimers, "countdown": maxCountdowns}

func shortText(s string, n int, what string) (string, error) {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > n {
		return "", fmt.Errorf("%s is too long", what)
	}
	return s, nil
}

func validCity(c *ClockCity) error {
	var err error
	if c.Name, err = shortText(c.Name, 80, "name"); err != nil {
		return err
	}
	if c.Name == "" {
		return errors.New("name is required")
	}
	if c.TZ == "" || len(c.TZ) > 64 {
		return errors.New("invalid time zone")
	}
	if _, err := time.LoadLocation(c.TZ); err != nil {
		return errors.New("unknown time zone")
	}
	return nil
}

func validTimer(t *ClockTimer) error {
	var err error
	if t.Label, err = shortText(t.Label, 60, "label"); err != nil {
		return err
	}
	if t.DurationMs < 1000 || t.DurationMs > maxTimerMs {
		return errors.New("duration must be 1 s to 100 h")
	}
	if t.EndsAt < 0 || t.RemainingMs < 0 || t.RemainingMs > t.DurationMs {
		return errors.New("invalid timer state")
	}
	if t.EndsAt > 0 {
		t.RemainingMs = 0
	}
	return nil
}

func validCountdown(c *Countdown) error {
	var err error
	if c.Title, err = shortText(c.Title, 80, "title"); err != nil {
		return err
	}
	if c.Title == "" {
		return errors.New("title is required")
	}
	if !validDate(c.Date) {
		return errors.New("invalid date")
	}
	if c.Time != "" && !reTime.MatchString(c.Time) {
		return errors.New("invalid time")
	}
	if !reColor.MatchString(c.Color) {
		return errors.New("invalid colour")
	}
	return nil
}

func validStopwatch(s *Stopwatch) error {
	if s.StartedAt < 0 || s.ElapsedMs < 0 {
		return errors.New("invalid stopwatch")
	}
	if len(s.Laps) > maxLaps {
		s.Laps = s.Laps[len(s.Laps)-maxLaps:]
	}
	if s.Laps == nil {
		s.Laps = []int64{}
	}
	return nil
}

// GetClock returns the whole Clock app state.
func GetClock(conn *sql.DB) (*ClockState, error) {
	st := &ClockState{Now: time.Now().UnixMilli(), Cities: []ClockCity{}, Timers: []ClockTimer{}, Countdowns: []Countdown{}, Stopwatch: Stopwatch{Laps: []int64{}}}
	rows, err := conn.Query(`SELECT id, kind, data FROM clock_items ORDER BY sort, updated_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, kind, data string
		if err := rows.Scan(&id, &kind, &data); err != nil {
			return nil, err
		}
		switch kind {
		case "city":
			var c ClockCity
			if json.Unmarshal([]byte(data), &c) == nil {
				c.ID = id
				st.Cities = append(st.Cities, c)
			}
		case "timer":
			var t ClockTimer
			if json.Unmarshal([]byte(data), &t) == nil {
				t.ID = id
				st.Timers = append(st.Timers, t)
			}
		case "countdown":
			var c Countdown
			if json.Unmarshal([]byte(data), &c) == nil {
				c.ID = id
				st.Countdowns = append(st.Countdowns, c)
			}
		case "stopwatch":
			_ = json.Unmarshal([]byte(data), &st.Stopwatch)
			if st.Stopwatch.Laps == nil {
				st.Stopwatch.Laps = []int64{}
			}
		}
	}
	return st, rows.Err()
}

// DecodeClockItem validates a city / timer / countdown sent by the client.
func DecodeClockItem(kind string, raw []byte) (any, error) {
	switch kind {
	case "city":
		var c ClockCity
		if err := json.Unmarshal(raw, &c); err != nil {
			return nil, errors.New("invalid json")
		}
		return &c, validCity(&c)
	case "timer":
		var t ClockTimer
		if err := json.Unmarshal(raw, &t); err != nil {
			return nil, errors.New("invalid json")
		}
		return &t, validTimer(&t)
	case "countdown":
		var c Countdown
		if err := json.Unmarshal(raw, &c); err != nil {
			return nil, errors.New("invalid json")
		}
		return &c, validCountdown(&c)
	}
	return nil, errors.New("unknown kind")
}

func setItemID(item any, id string) {
	switch v := item.(type) {
	case *ClockCity:
		v.ID = id
	case *ClockTimer:
		v.ID = id
	case *Countdown:
		v.ID = id
	}
}

// SaveClockItem inserts (id "") or replaces an item of the given kind.
func SaveClockItem(conn *sql.DB, kind, id string, item any) (any, error) {
	now := time.Now().UnixMilli()
	if id == "" {
		var n, last int
		if err := conn.QueryRow(`SELECT COUNT(*), COALESCE(MAX(sort), 0) FROM clock_items WHERE kind = ?`, kind).Scan(&n, &last); err != nil {
			return nil, err
		}
		if n >= clockLimits[kind] {
			return nil, fmt.Errorf("too many items (max %d)", clockLimits[kind])
		}
		id = newID(kind[:2] + "_")
		setItemID(item, id)
		data, _ := json.Marshal(item)
		if _, err := conn.Exec(`INSERT INTO clock_items (id, kind, sort, data, updated_at) VALUES (?,?,?,?,?)`, id, kind, last+1, string(data), now); err != nil {
			return nil, err
		}
		return item, nil
	}
	setItemID(item, id)
	data, _ := json.Marshal(item)
	res, err := conn.Exec(`UPDATE clock_items SET data = ?, updated_at = ? WHERE id = ? AND kind = ?`, string(data), now, id, kind)
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, ErrNotFound
	}
	return item, nil
}

// DeleteClockItem removes one city / timer / countdown.
func DeleteClockItem(conn *sql.DB, kind, id string) error {
	res, err := conn.Exec(`DELETE FROM clock_items WHERE id = ? AND kind = ?`, id, kind)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ReorderClock sets the order of the items of one kind.
func ReorderClock(conn *sql.DB, kind string, ids []string) error {
	tx, err := conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for i, id := range ids {
		if _, err := tx.Exec(`UPDATE clock_items SET sort = ? WHERE id = ? AND kind = ?`, i, id, kind); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// SaveStopwatch replaces the stopwatch state.
func SaveStopwatch(conn *sql.DB, s Stopwatch) (*Stopwatch, error) {
	if err := validStopwatch(&s); err != nil {
		return nil, err
	}
	data, _ := json.Marshal(s)
	_, err := conn.Exec(`INSERT INTO clock_items (id, kind, sort, data, updated_at) VALUES (?, 'stopwatch', 0, ?, ?)
		ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`, stopwatchID, string(data), time.Now().UnixMilli())
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// replaceClock swaps the world clocks and countdowns (backup restore). Timers and
// the stopwatch are running state and are not restored.
func replaceClock(tx *sql.Tx, cities []ClockCity, countdowns []Countdown) error {
	put := func(kind string, items []any, ids []string) error {
		if _, err := tx.Exec(`DELETE FROM clock_items WHERE kind = ?`, kind); err != nil {
			return err
		}
		for i, it := range items {
			data, _ := json.Marshal(it)
			if _, err := tx.Exec(`INSERT INTO clock_items (id, kind, sort, data, updated_at) VALUES (?,?,?,?,?)`, ids[i], kind, i, string(data), time.Now().UnixMilli()); err != nil {
				return err
			}
		}
		return nil
	}
	if cities != nil {
		var items []any
		var ids []string
		for _, c := range cities {
			if c.ID == "" || validCity(&c) != nil {
				continue
			}
			c := c
			items, ids = append(items, &c), append(ids, c.ID)
		}
		if err := put("city", items, ids); err != nil {
			return err
		}
	}
	if countdowns != nil {
		var items []any
		var ids []string
		for _, c := range countdowns {
			if c.ID == "" || validCountdown(&c) != nil {
				continue
			}
			c := c
			items, ids = append(items, &c), append(ids, c.ID)
		}
		if err := put("countdown", items, ids); err != nil {
			return err
		}
	}
	return nil
}
