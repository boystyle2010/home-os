package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
)

type protector func(http.HandlerFunc) http.HandlerFunc

// registerPIM adds the Calendar and Notes APIs used by the built-in apps and widgets.
func registerPIM(mux *http.ServeMux, protect protector, conn *sql.DB) {
	decode := func(w http.ResponseWriter, r *http.Request, v any) bool {
		r.Body = http.MaxBytesReader(w, r.Body, 512*1024)
		if err := json.NewDecoder(r.Body).Decode(v); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return false
		}
		return true
	}
	fail := func(w http.ResponseWriter, err error) {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
	}

	mux.HandleFunc("GET /api/calendar/events", protect(func(w http.ResponseWriter, r *http.Request) {
		list, err := db.ListEvents(conn, auth.UserID(r))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, list)
	}))
	mux.HandleFunc("POST /api/calendar/events", protect(func(w http.ResponseWriter, r *http.Request) {
		var e db.Event
		if !decode(w, r, &e) {
			return
		}
		e.ID = ""
		saved, err := db.SaveEvent(conn, auth.UserID(r), e)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, saved)
	}))
	mux.HandleFunc("PUT /api/calendar/events/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		var e db.Event
		if !decode(w, r, &e) {
			return
		}
		e.ID = r.PathValue("id")
		saved, err := db.SaveEvent(conn, auth.UserID(r), e)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, saved)
	}))
	mux.HandleFunc("DELETE /api/calendar/events/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		if err := db.DeleteEvent(conn, auth.UserID(r), r.PathValue("id")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))

	mux.HandleFunc("GET /api/notes", protect(func(w http.ResponseWriter, r *http.Request) {
		list, err := db.ListNotes(conn, auth.UserID(r))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, list)
	}))
	mux.HandleFunc("POST /api/notes", protect(func(w http.ResponseWriter, r *http.Request) {
		var n db.Note
		if !decode(w, r, &n) {
			return
		}
		n.ID = ""
		saved, err := db.SaveNote(conn, auth.UserID(r), n)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, saved)
	}))
	mux.HandleFunc("PUT /api/notes/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		var n db.Note
		if !decode(w, r, &n) {
			return
		}
		n.ID = r.PathValue("id")
		saved, err := db.SaveNote(conn, auth.UserID(r), n)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, saved)
	}))
	mux.HandleFunc("DELETE /api/notes/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		if err := db.DeleteNote(conn, auth.UserID(r), r.PathValue("id")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
}
