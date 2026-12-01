package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

const (
	pinHashKey       = "auth_pin_hash"
	sessionSecretKey = "auth_session_secret"
	cookieName       = "homeos_session"
	sessionTTL       = 30 * 24 * time.Hour
)

type Status struct {
	PinEnabled    bool   `json:"pinEnabled"`
	Authenticated bool   `json:"authenticated"`
	SSOEmail      string `json:"ssoEmail,omitempty"`
}

type Manager struct {
	conn   *sql.DB
	secret []byte
}

func NewManager(conn *sql.DB) (*Manager, error) {
	hexSecret, err := db.GetKV(conn, sessionSecretKey)
	if err != nil {
		return nil, err
	}
	if hexSecret == "" {
		raw := make([]byte, 32)
		if _, err := rand.Read(raw); err != nil {
			return nil, err
		}
		hexSecret = hex.EncodeToString(raw)
		if err := db.SetKV(conn, sessionSecretKey, hexSecret); err != nil {
			return nil, err
		}
	}
	secretBytes, err := hex.DecodeString(hexSecret)
	if err != nil {
		return nil, err
	}
	return &Manager{conn: conn, secret: secretBytes}, nil
}

func (m *Manager) PinEnabled() bool {
	h, err := db.GetKV(m.conn, pinHashKey)
	return err == nil && h != ""
}

func (m *Manager) Status(r *http.Request) Status {
	ssoEmail := strings.TrimSpace(r.Header.Get("Cf-Access-Authenticated-User-Email"))
	enabled := m.PinEnabled()
	if !enabled || ssoEmail != "" {
		return Status{
			PinEnabled:    enabled,
			Authenticated: true,
			SSOEmail:      ssoEmail,
		}
	}
	return Status{
		PinEnabled:    true,
		Authenticated: m.validSessionCookie(r),
	}
}

func (m *Manager) VerifyPIN(pin string) bool {
	stored, err := db.GetKV(m.conn, pinHashKey)
	if err != nil || stored == "" {
		return false
	}
	parts := strings.SplitN(stored, ":", 2)
	if len(parts) != 2 {
		return false
	}
	computed := hashWithSalt(parts[0], pin)
	return subtle.ConstantTimeCompare([]byte(computed), []byte(parts[1])) == 1
}

func (m *Manager) SetPIN(newPIN string) error {
	trimmed := strings.TrimSpace(newPIN)
	if trimmed == "" {
		return db.SetKV(m.conn, pinHashKey, "")
	}
	saltBytes := make([]byte, 16)
	if _, err := rand.Read(saltBytes); err != nil {
		return err
	}
	salt := hex.EncodeToString(saltBytes)
	digest := hashWithSalt(salt, trimmed)
	return db.SetKV(m.conn, pinHashKey, salt+":"+digest)
}

func (m *Manager) IssueSessionCookie(w http.ResponseWriter, r *http.Request) {
	exp := time.Now().Add(sessionTTL).Unix()
	payload := strconv.FormatInt(exp, 10)
	sig := m.sign(payload)

	isHTTPS := r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    payload + "." + sig,
		Path:     "/",
		HttpOnly: true,
		Secure:   isHTTPS,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(sessionTTL.Seconds()),
	})
}

func (m *Manager) ClearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		MaxAge:   -1,
	})
}

func (m *Manager) Protect(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !m.Status(r).Authenticated {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":"authentication required"}`))
			return
		}
		next(w, r)
	}
}

func (m *Manager) validSessionCookie(r *http.Request) bool {
	c, err := r.Cookie(cookieName)
	if err != nil || c.Value == "" {
		return false
	}
	parts := strings.SplitN(c.Value, ".", 2)
	if len(parts) != 2 {
		return false
	}
	expected := m.sign(parts[0])
	if subtle.ConstantTimeCompare([]byte(parts[1]), []byte(expected)) != 1 {
		return false
	}
	exp, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return false
	}
	return time.Now().Unix() < exp
}

func (m *Manager) sign(payload string) string {
	mac := hmac.New(sha256.New, m.secret)
	_, _ = mac.Write([]byte(payload))
	return hex.EncodeToString(mac.Sum(nil))
}

func hashWithSalt(salt, pin string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s:%s", salt, pin)))
	return hex.EncodeToString(sum[:])
}
