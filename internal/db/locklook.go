package db

import (
	"database/sql"
	"encoding/json"
	"regexp"
)

// LockLook is the small, harmless part of the UI settings the lock screen needs
// before sign-in (the full settings are only readable once authenticated):
// which lock screen to draw, in which language and accent colour.
type LockLook struct {
	LockStyle string `json:"lockStyle,omitempty"`
	Lang      string `json:"lang,omitempty"`
	Accent    string `json:"accent,omitempty"`
	// UIStyle: the corner style (rounded / soft / crisp), so the sign-in card matches the app.
	UIStyle string `json:"uiStyle,omitempty"`
}

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{3,8}$`)

// GetLockLook reads LockLook from the stored UI settings. Unknown or malformed
// values are dropped, so the endpoint never echoes arbitrary settings content.
func GetLockLook(conn *sql.DB) LockLook {
	raw, err := GetSettingsJSON(conn, 0)
	if err != nil {
		return LockLook{}
	}
	return parseLockLook(raw)
}

func parseLockLook(raw string) LockLook {
	var s LockLook
	if json.Unmarshal([]byte(raw), &s) != nil {
		return LockLook{}
	}
	out := LockLook{}
	if s.LockStyle == "classic" || s.LockStyle == "hologram" || s.LockStyle == "robot" {
		out.LockStyle = s.LockStyle
	}
	if s.Lang == "vi" || s.Lang == "en" {
		out.Lang = s.Lang
	}
	if hexColor.MatchString(s.Accent) {
		out.Accent = s.Accent
	}
	if s.UIStyle == "rounded" || s.UIStyle == "soft" || s.UIStyle == "crisp" {
		out.UIStyle = s.UIStyle
	}
	return out
}
