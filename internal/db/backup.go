package db

import (
	"database/sql"
	"encoding/json"
	"time"
)

type BackupPayload struct {
	Version    string          `json:"version"`
	ExportedAt string          `json:"exportedAt"`
	Settings   json.RawMessage `json:"settings"`
	Apps       []App           `json:"apps"`
	Events     []Event         `json:"events,omitempty"`
	Notes      []Note          `json:"notes,omitempty"`
	Cities     []ClockCity     `json:"worldClocks,omitempty"`
	Countdowns []Countdown     `json:"countdowns,omitempty"`
	// AuthKey is the raw auth.key (base64). A database restore without it
	// cannot decrypt TOTP secrets. The file is an administrator backup.
	AuthKey string `json:"authKey,omitempty"`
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

func ImportBackup(conn *sql.DB, payload BackupPayload) error {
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
