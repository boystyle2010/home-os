package db

import (
	"database/sql"
	"errors"
)

const uiConfigKey = "ui_config"

func GetKV(conn *sql.DB, key string) (string, error) {
	var val string
	err := conn.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&val)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return val, err
}

func SetKV(conn *sql.DB, key, val string) error {
	if val == "" {
		_, err := conn.Exec(`DELETE FROM settings WHERE key = ?`, key)
		return err
	}
	_, err := conn.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES (?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET
			value = excluded.value,
			updated_at = CURRENT_TIMESTAMP
	`, key, val)
	return err
}

func GetSettingsJSON(conn *sql.DB) (string, error) {
	val, err := GetKV(conn, uiConfigKey)
	if err != nil {
		return "", err
	}
	if val == "" {
		return "{}", nil
	}
	return val, nil
}

func SaveSettingsJSON(conn *sql.DB, rawJSON string) error {
	return SetKV(conn, uiConfigKey, rawJSON)
}

func ReorderApps(conn *sql.DB, orderedIDs []string) error {
	tx, err := conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare(`UPDATE apps SET sort_order = ? WHERE id = ?`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for idx, id := range orderedIDs {
		if _, err := stmt.Exec(idx, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
