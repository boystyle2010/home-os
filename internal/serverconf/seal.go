package serverconf

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/boystyle2010/home-os/internal/db"
)

// Box seals secrets before they are written to SQLite and opens them on load.
// The in-memory config stays plaintext so the server can use the tokens.
type Box interface {
	Seal(plain string) (string, error)
	Open(sealed string) (string, error)
}

func secretFields(c *Config) []*string {
	return []*string{
		&c.AppManagerToken,
		&c.AppManagerSSOCode,
		&c.OmniDriveToken,
		&c.OmniDriveSSOCode,
		&c.UbuntuUpdateSSOCode,
		&c.BackupManagerSSOCode,
		&c.Notify.DeviceKey,
	}
}

// UseBox opens secrets already stored as v1: and re-saves any that are still
// plaintext. Call it once, after Load, before the config is used.
func (s *Store) UseBox(b Box) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.box = b
	c := s.cfg
	rewrite := false
	for _, f := range secretFields(&c) {
		v := *f
		if v == "" || !strings.HasPrefix(v, "v1:") {
			if v != "" {
				rewrite = true
			}
			continue
		}
		plain, err := b.Open(v)
		if err != nil {
			return fmt.Errorf("server config secret: %w", err)
		}
		*f = plain
	}
	s.cfg = c
	s.rewrote = rewrite
	if !rewrite {
		return nil
	}
	return s.persistLocked(c)
}

func (s *Store) persistLocked(mem Config) error {
	disk := mem
	if s.box != nil {
		for _, f := range secretFields(&disk) {
			if *f == "" || strings.HasPrefix(*f, "v1:") {
				continue
			}
			sealed, err := s.box.Seal(*f)
			if err != nil {
				return err
			}
			*f = sealed
		}
	}
	raw, err := json.Marshal(disk)
	if err != nil {
		return err
	}
	if err := db.SetKV(s.conn, kvKey, string(raw)); err != nil {
		return err
	}
	s.cfg = mem
	return nil
}
