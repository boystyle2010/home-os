package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"sort"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/harelay"
	"github.com/boystyle2010/home-os/internal/webpush"
)

type orphanGroup struct {
	UserID   int64       `json:"userId"`
	Username string      `json:"username"` // last name in the activity log, "" when not known
	Items    []db.Orphan `json:"items"`
}

// deviceID names a push device without giving away its address, which is a secret.
func deviceID(endpoint string) string {
	sum := sha256.Sum256([]byte(endpoint))
	return hex.EncodeToString(sum[:])
}

// listOrphans collects what deleted accounts left behind, in the tables, the push
// devices and the remembered Home Assistant sign-ins.
func listOrphans(conn *sql.DB, known map[int64]bool, push *webpush.Store, relay *harelay.Relay) ([]orphanGroup, error) {
	items, err := db.ListOrphans(conn)
	if err != nil {
		return nil, err
	}
	devices, err := push.All()
	if err != nil {
		return nil, err
	}
	for _, d := range devices {
		if d.UserID > 0 && !known[d.UserID] {
			items = append(items, db.Orphan{UserID: d.UserID, Kind: "push", ID: deviceID(d.Endpoint), Title: d.Name, Saved: d.Added})
		}
	}
	for id, logins := range relay.LoginOwners() {
		if id > 0 && !known[id] {
			sort.Slice(logins, func(i, j int) bool { return logins[i].Address < logins[j].Address })
			for _, l := range logins {
				items = append(items, db.Orphan{UserID: id, Kind: "ha", ID: l.Address, Title: l.Address, Saved: l.Saved})
			}
		}
	}
	byUser := map[int64]*orphanGroup{}
	for _, o := range items {
		g := byUser[o.UserID]
		if g == nil {
			g = &orphanGroup{UserID: o.UserID}
			_ = conn.QueryRow(`SELECT username FROM auth_events WHERE user_id = ? ORDER BY id DESC LIMIT 1`, o.UserID).Scan(&g.Username)
			byUser[o.UserID] = g
		}
		g.Items = append(g.Items, o)
	}
	groups := make([]orphanGroup, 0, len(byUser))
	for _, g := range byUser {
		groups = append(groups, *g)
	}
	sort.Slice(groups, func(i, j int) bool { return groups[i].UserID < groups[j].UserID })
	return groups, nil
}

// registerOrphans adds GET /api/orphans (the list) and POST /api/orphans/delete, which
// deletes only the items named in the request. Administrators only.
func registerOrphans(mux *http.ServeMux, authMgr *auth.Manager, conn *sql.DB, push *webpush.Store, relay *harelay.Relay) {
	list := func(w http.ResponseWriter) ([]orphanGroup, bool) {
		known, err := authMgr.UserIDs()
		var groups []orphanGroup
		if err == nil {
			groups, err = listOrphans(conn, known, push, relay)
		}
		if err != nil {
			log.Printf("orphans: %v", err)
			writeError(w, http.StatusInternalServerError, "server_error")
			return nil, false
		}
		return groups, true
	}
	mux.HandleFunc("GET /api/orphans", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		if groups, ok := list(w); ok {
			w.Header().Set("Cache-Control", "no-store")
			writeJSON(w, http.StatusOK, map[string]any{"groups": groups})
		}
	}))
	mux.HandleFunc("POST /api/orphans/delete", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Items []db.Orphan `json:"items"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&in); err != nil || len(in.Items) == 0 {
			writeError(w, http.StatusBadRequest, "invalid_request")
			return
		}
		known, err := authMgr.UserIDs()
		if err != nil {
			writeError(w, http.StatusInternalServerError, "server_error")
			return
		}
		var rows, outside []db.Orphan
		for _, o := range in.Items {
			if o.UserID <= 0 || known[o.UserID] {
				writeError(w, http.StatusConflict, "account_exists")
				return
			}
			if o.Kind == "push" || o.Kind == "ha" {
				outside = append(outside, o)
			} else {
				rows = append(rows, o)
			}
		}
		n, err := db.DeleteOrphans(conn, rows)
		for _, o := range outside {
			if err != nil {
				break
			}
			gone := false
			if o.Kind == "ha" {
				gone = relay.ForgetUserLogin(o.UserID, o.ID)
			} else {
				gone, err = removeDevice(push, o)
			}
			if gone {
				n++
			}
		}
		if n > 0 {
			authMgr.LogOrphans(r, n)
		}
		if err != nil {
			log.Printf("orphans: %v", err)
			writeError(w, http.StatusInternalServerError, "server_error")
			return
		}
		if groups, ok := list(w); ok {
			writeJSON(w, http.StatusOK, map[string]any{"deleted": n, "groups": groups})
		}
	}))
}

func removeDevice(push *webpush.Store, o db.Orphan) (bool, error) {
	devices, err := push.All()
	if err != nil {
		return false, err
	}
	for _, d := range devices {
		if d.UserID == o.UserID && deviceID(d.Endpoint) == o.ID {
			return push.RemoveExact(d.UserID, d.Endpoint)
		}
	}
	return false, nil
}
