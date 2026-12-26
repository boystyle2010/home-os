package db

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

// BackupPayload holds nothing that is encrypted, so it does not carry auth.key.
// Files made by 0.19.0 have an "authKey" field: it is ignored. Writing it over
// the key of this machine locked the server out of its own secrets.
type BackupPayload struct {
	Version    string          `json:"version"`
	ExportedAt string          `json:"exportedAt"`
	Settings   json.RawMessage `json:"settings"`
	Apps       []App           `json:"apps"`
	Events     []Event         `json:"events,omitempty"`
	Notes      []Note          `json:"notes,omitempty"`
	Cities     []ClockCity     `json:"worldClocks,omitempty"`
	Countdowns []Countdown     `json:"countdowns,omitempty"`
}

func ExportBackup(conn *sql.DB, version string) (*BackupPayload, error) {
	settingsRaw, err := GetSettingsJSON(conn, 0)
	if err != nil {
		return nil, err
	}
	apps, err := ListApps(conn)
	if err != nil {
		return nil, err
	}
	events, err := ListAllEvents(conn)
	if err != nil {
		return nil, err
	}
	notes, err := ListAllNotes(conn)
	if err != nil {
		return nil, err
	}
	cities, countdowns, err := ExportClock(conn)
	if err != nil {
		return nil, err
	}
	return &BackupPayload{
		Version:    version,
		ExportedAt: time.Now().UTC().Format(time.RFC3339),
		Settings:   json.RawMessage(settingsRaw),
		Apps:       apps,
		Events:     events,
		Notes:      notes,
		Cities:     cities,
		Countdowns: countdowns,
	}, nil
}

// ErrBadBackup marks a file that was refused before anything was written.
var ErrBadBackup = errors.New("invalid backup")

func badBackup(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrBadBackup, fmt.Sprintf(format, args...))
}

// check validates the whole file. Nothing may be skipped silently: an import
// replaces the current rows, so a dropped row would be lost data.
// owner maps the account of a row to an account of this machine (nil = keep).
func (p *BackupPayload) check(owner func(int64) int64) error {
	if owner == nil {
		owner = func(id int64) int64 { return id }
	}
	if string(bytes.TrimSpace(p.Settings)) == "null" {
		p.Settings = nil
	}
	if len(p.Settings) == 0 && p.Apps == nil && p.Events == nil && p.Notes == nil && p.Cities == nil && p.Countdowns == nil {
		return badBackup("not a Home OS backup")
	}
	if len(p.Settings) > 0 {
		var obj map[string]json.RawMessage
		if err := json.Unmarshal(p.Settings, &obj); err != nil {
			return badBackup("settings must be an object")
		}
	}
	seen := map[string]bool{}
	id := func(kind string, i int, v string) error {
		if v == "" {
			return badBackup("%s %d has no id", kind, i+1)
		}
		if seen[kind+v] {
			return badBackup("%s %d repeats an id", kind, i+1)
		}
		seen[kind+v] = true
		return nil
	}
	for i := range p.Apps {
		if err := id("app", i, p.Apps[i].ID); err != nil {
			return err
		}
		if err := p.Apps[i].cleanURLs(); err != nil {
			return badBackup("app %d (%.60q): %v", i+1, p.Apps[i].Name, err)
		}
	}
	for i := range p.Events {
		e := &p.Events[i]
		if err := id("event", i, e.ID); err != nil {
			return err
		}
		if err := ValidateEvent(e); err != nil {
			return badBackup("event %d: %v", i+1, err)
		}
		e.UserID = owner(e.UserID)
	}
	for i := range p.Notes {
		n := &p.Notes[i]
		if err := id("note", i, n.ID); err != nil {
			return err
		}
		if len(n.Body) > maxNoteBytes {
			return badBackup("note %d is too long", i+1)
		}
		if !reColor.MatchString(n.Color) {
			return badBackup("note %d: invalid colour", i+1)
		}
		n.UserID = owner(n.UserID)
	}
	// Clock rows are unique per account, cities and countdowns together.
	clockID := func(kind string, i int, v *string, uid int64) error {
		if *v == "" {
			return badBackup("%s %d has no id", kind, i+1)
		}
		key := fmt.Sprintf("clock %d %s", uid, *v)
		if seen[key] { // two accounts merged into one
			*v = newID("ck_")
			key = fmt.Sprintf("clock %d %s", uid, *v)
		}
		seen[key] = true
		return nil
	}
	for i := range p.Cities {
		c := &p.Cities[i]
		if err := validCity(c); err != nil {
			return badBackup("world clock %d: %v", i+1, err)
		}
		c.UserID = owner(c.UserID)
		if err := clockID("world clock", i, &c.ID, c.UserID); err != nil {
			return err
		}
	}
	for i := range p.Countdowns {
		c := &p.Countdowns[i]
		if err := validCountdown(c); err != nil {
			return badBackup("countdown %d: %v", i+1, err)
		}
		c.UserID = owner(c.UserID)
		if err := clockID("countdown", i, &c.ID, c.UserID); err != nil {
			return err
		}
	}
	return nil
}

// ImportBackup checks the whole file, then replaces the data in one
// transaction. On any error the database is left as it was.
func ImportBackup(conn *sql.DB, payload BackupPayload, owner func(int64) int64) error {
	if err := payload.check(owner); err != nil {
		return err
	}
	tx, err := conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if len(payload.Settings) > 0 {
		if _, err := tx.Exec(`
			INSERT INTO settings (key, value, updated_at)
			VALUES (?, ?, CURRENT_TIMESTAMP)
			ON CONFLICT(key) DO UPDATE SET
				value = excluded.value,
				updated_at = CURRENT_TIMESTAMP
		`, uiConfigKey, string(payload.Settings)); err != nil {
			return err
		}
	}

	if payload.Apps != nil {
		if _, err := tx.Exec(`DELETE FROM apps`); err != nil {
			return err
		}
		stmt, err := tx.Prepare(`
			INSERT INTO apps (id, name, container_id, group_name, icon, local_url, tunnel_url, open_mode, tile_size, sort_order)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, a := range payload.Apps {
			if _, err := stmt.Exec(
				a.ID, a.Name, a.ContainerID, a.GroupName, a.Icon,
				a.LocalURL, a.TunnelURL, a.OpenMode, a.TileSize, a.SortOrder,
			); err != nil {
				return err
			}
		}
	}

	// Older backups have no events / notes: keep the current ones.
	if err := replacePIM(tx, payload.Events, payload.Notes); err != nil {
		return err
	}
	if err := replaceClock(tx, payload.Cities, payload.Countdowns); err != nil {
		return err
	}
	return tx.Commit()
}
