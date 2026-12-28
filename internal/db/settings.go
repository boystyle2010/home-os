package db

import (
	"database/sql"
	"errors"
	"fmt"
	"strconv"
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
	return PutKV(conn, key, val)
}

// PutKV writes one value, also inside a transaction.
func PutKV(q interface {
	Exec(string, ...any) (sql.Result, error)
}, key, val string) error {
	_, err := q.Exec(`
		INSERT INTO settings (key, value, updated_at)
		VALUES (?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET
			value = excluded.value,
			updated_at = CURRENT_TIMESTAMP
	`, key, val)
	return err
}

// AccountSettings returns the UI settings that accounts saved for themselves.
func AccountSettings(conn *sql.DB) (map[int64]string, error) {
	rows, err := conn.Query(`SELECT key, value FROM settings WHERE key LIKE '` + uiConfigKey + `:%'`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		if id, err := strconv.ParseInt(k[len(uiConfigKey)+1:], 10, 64); err == nil && id > 0 {
			out[id] = v
		}
	}
	return out, rows.Err()
}

// PutAccountSettings writes the UI settings of one account; "" removes them.
func PutAccountSettings(tx *sql.Tx, userID int64, raw string) error {
	if userID <= 0 {
		return errors.New("no account")
	}
	if raw == "" {
		_, err := tx.Exec(`DELETE FROM settings WHERE key = ?`, settingsKey(userID))
		return err
	}
	return PutKV(tx, settingsKey(userID), raw)
}

// settingsKey is the household default (user 0, also the lock screen) or one account's copy.
func settingsKey(userID int64) string {
	if userID <= 0 {
		return uiConfigKey
	}
	return fmt.Sprintf("%s:%d", uiConfigKey, userID)
}

// GetSettingsJSON returns this account's UI settings. An account with none yet
// sees the household default, without writing it, until they save their own.
func GetSettingsJSON(conn *sql.DB, userID int64) (string, error) {
	val, err := GetKV(conn, settingsKey(userID))
	if err != nil {
		return "", err
	}
	if val == "" && userID > 0 {
		return GetSettingsJSON(conn, 0)
	}
	if val == "" {
		return "{}", nil
	}
	return val, nil
}

func SaveSettingsJSON(conn *sql.DB, userID int64, rawJSON string) error {
	return SetKV(conn, settingsKey(userID), rawJSON)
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
