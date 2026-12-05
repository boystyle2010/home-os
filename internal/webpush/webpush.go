// Package webpush sends Web Push notifications to the browsers and Home Screen web apps
// that turned them on (Settings → Notifications → This device). Only the Go standard
// library is used: the message is encrypted for the browser with RFC 8291 (aes128gcm,
// ECDH P-256 + HKDF-SHA256) and the push service gets a VAPID token (RFC 8292, ES256).
//
// The VAPID key pair and the device list live in the settings table (KV). Changing the
// key pair means every device has to turn notifications on again.
package webpush

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

const (
	kvKeys = "webpush_vapid"
	kvSubs = "webpush_subs"
	// MaxDevices: the oldest device is dropped when one more turns notifications on.
	MaxDevices = 20
	// Subject is the VAPID contact (RFC 8292 "sub"); Apple requires one.
	Subject = "https://github.com/boystyle2010/home-os"
)

// AllowHost reports whether an endpoint host belongs to a known push service. Only
// those are accepted, so a subscription can't make the server call any address.
// Tests replace it.
var AllowHost = func(host string) bool {
	host = strings.ToLower(host)
	for _, s := range []string{".push.apple.com", ".googleapis.com", ".push.services.mozilla.com", ".notify.windows.com"} {
		if strings.HasSuffix(host, s) {
			return true
		}
	}
	return false
}

// Subscription is one device, from the browser's PushSubscription.
type Subscription struct {
	Endpoint string `json:"endpoint"`
	P256dh   string `json:"p256dh"` // browser public key, base64url (65 bytes)
	Auth     string `json:"auth"`   // auth secret, base64url (16 bytes)
	Name     string `json:"name"`   // "iPhone", "Mac · Safari"… (from the browser)
	Added    int64  `json:"added"`  // unix seconds
}

// Message is what the service worker shows.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Tag   string `json:"tag,omitempty"` // same tag = replaces the previous notification
	URL   string `json:"url,omitempty"` // opened when the notification is tapped
}

type Store struct {
	conn   *sql.DB
	mu     sync.Mutex
	key    *ecdsa.PrivateKey
	pub    []byte // uncompressed P-256 point, 65 bytes
	Client *http.Client
}

func New(conn *sql.DB) *Store {
	return &Store{conn: conn, Client: &http.Client{Timeout: 15 * time.Second}}
}

var b64 = base64.RawURLEncoding

// PublicKey is the VAPID public key the browser needs (applicationServerKey), base64url.
func (s *Store) PublicKey() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.loadKey(); err != nil {
		return "", err
	}
	return b64.EncodeToString(s.pub), nil
}

func (s *Store) loadKey() error {
	if s.key != nil {
		return nil
	}
	var d []byte
	if raw, err := db.GetKV(s.conn, kvKeys); err == nil && raw != "" {
		var st struct {
			D string `json:"d"`
		}
		if json.Unmarshal([]byte(raw), &st) == nil {
			d, _ = b64.DecodeString(st.D)
		}
	}
	var priv *ecdh.PrivateKey
	var err error
	if len(d) == 32 {
		priv, err = ecdh.P256().NewPrivateKey(d)
	}
	if priv == nil || err != nil {
		if priv, err = ecdh.P256().GenerateKey(rand.Reader); err != nil {
			return err
		}
		st, _ := json.Marshal(map[string]string{"d": b64.EncodeToString(priv.Bytes())})
		if err := db.SetKV(s.conn, kvKeys, string(st)); err != nil {
			return err
		}
	}
	pub := priv.PublicKey().Bytes()
	s.pub = pub
	s.key = &ecdsa.PrivateKey{
		PublicKey: ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(pub[1:33]), Y: new(big.Int).SetBytes(pub[33:])},
		D:         new(big.Int).SetBytes(priv.Bytes()),
	}
	return nil
}

// Devices lists the devices with notifications on, newest first.
func (s *Store) Devices() []Subscription {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.subs()
}

func (s *Store) subs() []Subscription {
	var out []Subscription
	if raw, err := db.GetKV(s.conn, kvSubs); err == nil && raw != "" {
		_ = json.Unmarshal([]byte(raw), &out)
	}
	return out
}

func (s *Store) saveSubs(list []Subscription) error {
	raw, _ := json.Marshal(list)
	return db.SetKV(s.conn, kvSubs, string(raw))
}

// Check validates a subscription sent by a browser.
func Check(sub Subscription) error {
	u, err := url.Parse(sub.Endpoint)
	if err != nil || u.Scheme != "https" || u.Host == "" || len(sub.Endpoint) > 1024 {
		return errors.New("invalid push endpoint")
	}
	if !AllowHost(u.Hostname()) {
		return errors.New("unknown push service")
	}
	if k, err := b64.DecodeString(strings.TrimRight(sub.P256dh, "=")); err != nil || len(k) != 65 {
		return errors.New("invalid p256dh key")
	} else if _, err := ecdh.P256().NewPublicKey(k); err != nil {
		return errors.New("invalid p256dh key")
	}
	if a, err := b64.DecodeString(strings.TrimRight(sub.Auth, "=")); err != nil || len(a) != 16 {
		return errors.New("invalid auth secret")
	}
	return nil
}

// Add stores a device (the same endpoint replaces the old entry).
func (s *Store) Add(sub Subscription) error {
	if err := Check(sub); err != nil {
		return err
	}
	if len(sub.Name) > 60 {
		sub.Name = sub.Name[:60]
	}
	sub.Added = time.Now().Unix()
	s.mu.Lock()
	defer s.mu.Unlock()
	list := []Subscription{sub}
	for _, o := range s.subs() {
		if o.Endpoint != sub.Endpoint && len(list) < MaxDevices {
			list = append(list, o)
		}
	}
	return s.saveSubs(list)
}

// Remove forgets a device; true when it was there.
func (s *Store) Remove(endpoint string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var list []Subscription
	found := false
	for _, o := range s.subs() {
		if o.Endpoint == endpoint {
			found = true
			continue
		}
		list = append(list, o)
	}
	if !found {
		return false, nil
	}
	return true, s.saveSubs(list)
}

// SendAll sends m to every device and returns how many accepted it. Devices the push
// service says are gone (404 / 410) are removed.
func (s *Store) SendAll(ctx context.Context, m Message) (int, error) {
	payload, _ := json.Marshal(m)
	s.mu.Lock()
	err := s.loadKey()
	list := s.subs()
	s.mu.Unlock()
	if err != nil {
		return 0, err
	}
	sent := 0
	var firstErr error
	for _, sub := range list {
		code, err := s.send(ctx, sub, payload)
		switch {
		case err == nil:
			sent++
		case code == http.StatusNotFound || code == http.StatusGone:
			_, _ = s.Remove(sub.Endpoint)
		default:
			if firstErr == nil {
				firstErr = err
			}
		}
	}
	return sent, firstErr
}

// SendTo sends m to one device (the "Send test" button).
func (s *Store) SendTo(ctx context.Context, endpoint string, m Message) error {
	payload, _ := json.Marshal(m)
	s.mu.Lock()
	err := s.loadKey()
	var sub *Subscription
	for _, o := range s.subs() {
		if o.Endpoint == endpoint {
			o := o
			sub = &o
		}
	}
	s.mu.Unlock()
	if err != nil {
		return err
	}
	if sub == nil {
		return errors.New("this device is not registered")
	}
	code, err := s.send(ctx, *sub, payload)
	if code == http.StatusNotFound || code == http.StatusGone {
		_, _ = s.Remove(endpoint)
	}
	return err
}

func (s *Store) send(ctx context.Context, sub Subscription, payload []byte) (int, error) {
	if err := Check(sub); err != nil {
		return 0, err
	}
	body, err := Encrypt(sub, payload)
	if err != nil {
		return 0, err
	}
	auth, err := s.vapid(sub.Endpoint)
	if err != nil {
		return 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("TTL", "600")
	req.Header.Set("Urgency", "high")
	req.Header.Set("Authorization", auth)
	resp, err := s.Client.Do(req)
	if err != nil {
		return 0, fmt.Errorf("web push: %w", err)
	}
	defer resp.Body.Close()
	msg, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	if resp.StatusCode/100 != 2 {
		return resp.StatusCode, fmt.Errorf("web push: HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(msg)))
	}
	return resp.StatusCode, nil
}

// vapid builds the Authorization header: a 12-hour ES256 JWT for the endpoint's origin.
func (s *Store) vapid(endpoint string) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "", err
	}
	head := b64.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`))
	claims, _ := json.Marshal(map[string]any{"aud": u.Scheme + "://" + u.Host, "exp": time.Now().Add(12 * time.Hour).Unix(), "sub": Subject})
	unsigned := head + "." + b64.EncodeToString(claims)
	h := sha256.Sum256([]byte(unsigned))
	s.mu.Lock()
	key, pub := s.key, s.pub
	s.mu.Unlock()
	r, ss, err := ecdsa.Sign(rand.Reader, key, h[:])
	if err != nil {
		return "", err
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	ss.FillBytes(sig[32:])
	return "vapid t=" + unsigned + "." + b64.EncodeToString(sig) + ", k=" + b64.EncodeToString(pub), nil
}

// Encrypt encrypts payload for the browser (RFC 8291 with the aes128gcm coding of RFC 8188,
// one record).
func Encrypt(sub Subscription, payload []byte) ([]byte, error) {
	uaPub, err := b64.DecodeString(strings.TrimRight(sub.P256dh, "="))
	if err != nil {
		return nil, err
	}
	authSecret, err := b64.DecodeString(strings.TrimRight(sub.Auth, "="))
	if err != nil {
		return nil, err
	}
	ua, err := ecdh.P256().NewPublicKey(uaPub)
	if err != nil {
		return nil, err
	}
	as, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	asPub := as.PublicKey().Bytes()
	shared, err := as.ECDH(ua)
	if err != nil {
		return nil, err
	}
	keyInfo := "WebPush: info\x00" + string(uaPub) + string(asPub)
	ikm, err := hkdf.Key(sha256.New, shared, authSecret, keyInfo, 32)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	cek, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	plain := append(append([]byte{}, payload...), 0x02) // last (and only) record
	out := make([]byte, 0, 16+4+1+len(asPub)+len(plain)+gcm.Overhead())
	out = append(out, salt...)
	out = binary.BigEndian.AppendUint32(out, 4096)
	out = append(out, byte(len(asPub)))
	out = append(out, asPub...)
	return gcm.Seal(out, nonce, plain, nil), nil
}
