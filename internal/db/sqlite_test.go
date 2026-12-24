package db

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Rewriting a secret does not wipe the old bytes. Once the settings page holds
// other rows, the old value stays in free space of the main file. VACUUM
// rebuilds a clean database into the WAL and leaves that file untouched until
// another checkpoint. SIGTERM does not checkpoint.
func TestScrubDropsPlaintextFromMainFileAndWAL(t *testing.T) {
	dir := t.TempDir()
	conn, err := Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	for i := 0; i < 30; i++ {
		if err := SetKV(conn, "pad"+strings.Repeat("k", i), strings.Repeat("P", 200)); err != nil {
			t.Fatal(err)
		}
	}
	sentinel := "HARELAYSENTINEL9f3a7c" + strings.Repeat("Z", 500)
	if err := SetKV(conn, "ha_relay_secret", sentinel); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(`PRAGMA wal_checkpoint(TRUNCATE)`); err != nil {
		t.Fatal(err)
	}
	if err := SetKV(conn, "ha_relay_secret", "v1:"+strings.Repeat("Q", 40)); err != nil {
		t.Fatal(err)
	}
	if err := Scrub(conn); err != nil {
		t.Fatal(err)
	}

	dbPath := filepath.Join(dir, "homeos.db")
	for _, path := range []string{dbPath, dbPath + "-wal"} {
		raw, err := os.ReadFile(path)
		if err != nil {
			if os.IsNotExist(err) {
				continue
			}
			t.Fatal(err)
		}
		if bytes.Contains(raw, []byte(sentinel)) || bytes.Contains(raw, []byte("HARELAYSENTINEL9f3a7c")) {
			t.Fatalf("plaintext still in %s (%d bytes)", filepath.Base(path), len(raw))
		}
	}
}
