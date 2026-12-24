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
