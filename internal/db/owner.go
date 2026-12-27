package db

import "database/sql"

// ClaimSharedRows gives calendar, notes and clock rows that predate per-account
// storage (user_id 0) to the first administrator, so a family account cannot
// read or edit them.
func ClaimSharedRows(conn *sql.DB, userID int64) error {
	if userID <= 0 {
		return nil
	}
	for _, q := range []string{
		`UPDATE cal_events SET user_id = ? WHERE user_id = 0`,
		`UPDATE notes SET user_id = ? WHERE user_id = 0`,
		`UPDATE clock_items SET user_id = ? WHERE user_id = 0`,
	} {
		if _, err := conn.Exec(q, userID); err != nil {
			return err
		}
	}
	return nil
}

// DeleteUserData removes what an account saved: calendar, notes, clock and its
// own settings. It runs in the transaction that deletes the account.
func DeleteUserData(tx *sql.Tx, userID int64) error {
	if userID <= 0 {
		return nil
	}
	for _, q := range []string{
		`DELETE FROM cal_events WHERE user_id = ?`,
		`DELETE FROM notes WHERE user_id = ?`,
		`DELETE FROM clock_items WHERE user_id = ?`,
	} {
		if _, err := tx.Exec(q, userID); err != nil {
			return err
		}
	}
	_, err := tx.Exec(`DELETE FROM settings WHERE key = ?`, settingsKey(userID))
	return err
}
