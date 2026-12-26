package db

import (
	"database/sql"
	"errors"
	"strings"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

type App struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	ContainerID string `json:"containerId,omitempty"`
	GroupName   string `json:"groupName"`
	Icon        string `json:"icon"`
	LocalURL    string `json:"localUrl"`
	TunnelURL   string `json:"tunnelUrl"`
	OpenMode    string `json:"openMode"` // "proxy" | "direct"
	TileSize    string `json:"tileSize"` // "1x1" | "2x1"
	SortOrder   int    `json:"sortOrder"`
	State       string `json:"state,omitempty"` // Trạng thái live từ Docker
	ManagedBy   string `json:"managedBy,omitempty"`
	Container   string `json:"container,omitempty"` // live container name (AppManager uses it)
	Core        string `json:"core,omitempty"`      // "apps" = AppManager Pro, a fixed Home OS app
}

func ListApps(conn *sql.DB) ([]App, error) {
	rows, err := conn.Query(`
		SELECT id, name, COALESCE(container_id, ''), group_name, icon,
		       COALESCE(local_url, ''), COALESCE(tunnel_url, ''),
		       open_mode, tile_size, sort_order
		FROM apps
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	apps := make([]App, 0)
	for rows.Next() {
		var a App
		if err := rows.Scan(
			&a.ID, &a.Name, &a.ContainerID, &a.GroupName, &a.Icon,
			&a.LocalURL, &a.TunnelURL, &a.OpenMode, &a.TileSize, &a.SortOrder,
		); err != nil {
			return nil, err
		}
		a.dropBadURLs()
		apps = append(apps, a)
	}
	return apps, rows.Err()
}

func GetApp(conn *sql.DB, id string) (*App, error) {
	var a App
	err := conn.QueryRow(`
		SELECT id, name, COALESCE(container_id, ''), group_name, icon,
		       COALESCE(local_url, ''), COALESCE(tunnel_url, ''),
		       open_mode, tile_size, sort_order
		FROM apps WHERE id = ?
	`, id).Scan(
		&a.ID, &a.Name, &a.ContainerID, &a.GroupName, &a.Icon,
		&a.LocalURL, &a.TunnelURL, &a.OpenMode, &a.TileSize, &a.SortOrder,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	a.dropBadURLs()
	return &a, nil
}

// cleanURLs checks both addresses. The browser opens them as links.
func (a *App) cleanURLs() error {
	for _, u := range []*string{&a.LocalURL, &a.TunnelURL} {
		v, err := safeurl.CleanLink(*u)
		if err != nil {
			return err
		}
		*u = v
	}
	return nil
}

// dropBadURLs empties addresses an older version saved without a check.
func (a *App) dropBadURLs() {
	a.LocalURL, _ = safeurl.CleanLink(a.LocalURL)
	a.TunnelURL, _ = safeurl.CleanLink(a.TunnelURL)
}

func UpsertApp(conn *sql.DB, a App) error {
	if err := a.cleanURLs(); err != nil {
		return err
	}
	if strings.TrimSpace(a.GroupName) == "" {
		a.GroupName = "General"
	}
	if strings.TrimSpace(a.Icon) == "" {
		a.Icon = "box"
	}
	// "builtin" = a Home OS app (Calendar, Notes): only for the reserved hos- ids.
	if a.OpenMode != "direct" && !(a.OpenMode == "builtin" && IsBuiltinApp(a.ID)) {
		a.OpenMode = "proxy"
	}
	if a.TileSize != "2x1" {
		a.TileSize = "1x1"
	}

	_, err := conn.Exec(`
		INSERT INTO apps (id, name, container_id, group_name, icon, local_url, tunnel_url, open_mode, tile_size, sort_order)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			name = excluded.name,
			container_id = excluded.container_id,
			group_name = excluded.group_name,
			icon = excluded.icon,
			local_url = excluded.local_url,
			tunnel_url = excluded.tunnel_url,
			open_mode = excluded.open_mode,
			tile_size = excluded.tile_size,
			sort_order = excluded.sort_order
	`, a.ID, a.Name, a.ContainerID, a.GroupName, a.Icon, a.LocalURL, a.TunnelURL, a.OpenMode, a.TileSize, a.SortOrder)
	return err
}

func DeleteApp(conn *sql.DB, id string) error {
	_, err := conn.Exec(`DELETE FROM apps WHERE id = ?`, id)
	return err
}

// BuiltinApps are the Home OS apps that can sit in the app grid.
var BuiltinApps = map[string]bool{"hos-calendar": true, "hos-notes": true, "hos-weather": true, "hos-clock": true}

func IsBuiltinApp(id string) bool { return BuiltinApps[id] }
