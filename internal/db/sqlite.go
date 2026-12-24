package db

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

func Init(dataDir string) (*sql.DB, error) {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, fmt.Errorf("create data dir: %w", err)
	}

	dbPath := filepath.Join(dataDir, "homeos.db")
	dsn := fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)", dbPath)

	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	// One writer. Concurrent writes otherwise return "database is locked"
	// even with a busy timeout.
	conn.SetMaxOpenConns(1)

	schema := `
	CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS apps (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		container_id TEXT,
		group_name TEXT DEFAULT 'General',
		icon TEXT DEFAULT 'box',
		local_url TEXT,
		tunnel_url TEXT,
		open_mode TEXT DEFAULT 'proxy',
		tile_size TEXT DEFAULT '1x1',
		sort_order INTEGER DEFAULT 0,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);
	`
	if _, err := conn.Exec(schema); err != nil {
		return nil, fmt.Errorf("migrate schema: %w", err)
	}
	if _, err := conn.Exec(pimSchema); err != nil {
		return nil, fmt.Errorf("migrate calendar/notes schema: %w", err)
	}
	if err := migratePIM(conn); err != nil {
		return nil, fmt.Errorf("migrate calendar columns: %w", err)
	}
	if _, err := conn.Exec(clockSchema); err != nil {
		return nil, fmt.Errorf("migrate clock schema: %w", err)
	}
	if err := migrateClock(conn); err != nil {
		return nil, fmt.Errorf("migrate clock owners: %w", err)
	}
	_ = os.Chmod(dataDir, 0o700)
	_ = os.Chmod(dbPath, 0o600)
	_ = os.Chmod(dbPath+"-wal", 0o600)
	_ = os.Chmod(dbPath+"-shm", 0o600)

	return conn, nil
}

// Scrub drops leftover plaintext from the WAL and free pages after a secret
// that used to be stored in the clear is rewritten sealed.
func Scrub(conn *sql.DB) error {
	if _, err := conn.Exec(`PRAGMA wal_checkpoint(TRUNCATE)`); err != nil {
		return err
	}
	_, err := conn.Exec(`VACUUM`)
	return err
}
