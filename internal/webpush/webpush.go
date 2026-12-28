// Package webpush sends Web Push notifications to the browsers and Home Screen web apps
// that turned them on (Settings → Notifications → This device). Only the Go standard
// library is used: the message is encrypted for the browser with RFC 8291 (aes128gcm,
// ECDH P-256 + HKDF-SHA256) and the push service gets a VAPID token (RFC 8292, ES256).
//
// The VAPID key pair and the device list live in the settings table (KV), sealed with
// auth.key. A device belongs to the account that turned it on. Changing the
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
	"unicode/utf8"

	"github.com/boystyle2010/home-os/internal/db"
)

const (
	kvKeys     = "webpush_vapid"
	kvSubs     = "webpush_subs"
	sealPrefix = "v1:"
	// MaxDevices per account: its oldest device is dropped when one more turns notifications on.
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
	UserID   int64  `json:"user"`   // account; 0 = saved before devices had one
	Kinds    *Kinds `json:"kinds,omitempty"`
}

// Kinds is what one device wants. A device without it (saved before kinds existed, or
// never changed) gets everything.
type Kinds struct {
	Timers bool `json:"timers"`
	Events bool `json:"events"`
}

// Kind of a notification.
type Kind string

const (
	KindTimer Kind = "timer" // a Clock timer ended
	KindEvent Kind = "event" // a Calendar alert
)

// Wanted is what the device gets now.
func (d Subscription) Wanted() Kinds {
	if d.Kinds == nil {
		return Kinds{Timers: true, Events: true}
	}
	return *d.Kinds
}

func (d Subscription) wants(k Kind) bool {
	switch w := d.Wanted(); k {
	case KindTimer:
		return w.Timers
	case KindEvent:
		return w.Events
	}
	return true
}

// Change is an edit of one device; a nil field stays as it is.
type Change struct {
	Name   *string
	Timers *bool
	Events *bool
}

// Message is what the service worker shows.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Tag   string `json:"tag,omitempty"` // same tag = replaces the previous notification
	URL   string `json:"url,omitempty"` // opened when the notification is tapped
}

// Box seals the secrets of the store (auth.Manager).
type Box interface {
	Seal(string) (string, error)
	Open(string) (string, error)
}

type Store struct {
	conn    *sql.DB
	box     Box
	primary func() int64 // the first administrator
	mu      sync.Mutex
	key     *ecdsa.PrivateKey
	pub     []byte // uncompressed P-256 point, 65 bytes
	Client  *http.Client
}

func New(conn *sql.DB, box Box, primary func() int64) *Store {
	return &Store{conn: conn, box: box, primary: primary, Client: &http.Client{Timeout: 15 * time.Second}}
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
	raw, err := s.load(kvKeys)
	if err != nil {
		return err // never replace a key pair that is only unreadable now
	}
	if raw != "" {
		var st struct {
			D string `json:"d"`
		}
		if json.Unmarshal([]byte(raw), &st) == nil {
			d, _ = b64.DecodeString(st.D)
		}
	}
	var priv *ecdh.PrivateKey
	if len(d) == 32 {
		priv, err = ecdh.P256().NewPrivateKey(d)
	}
	if priv == nil || err != nil {
		if priv, err = ecdh.P256().GenerateKey(rand.Reader); err != nil {
			return err
		}
		st, _ := json.Marshal(map[string]string{"d": b64.EncodeToString(priv.Bytes())})
		if err := s.save(kvKeys, string(st)); err != nil {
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

// Devices lists one account's devices with notifications on, newest first.
func (s *Store) Devices(userID int64) ([]Subscription, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	all, err := s.subs()
	var out []Subscription
	for _, d := range all {
		if s.owns(userID, d) {
			out = append(out, d)
		}
	}
	return out, err
}

// owns: a device saved before devices had an account counts as the first
// administrator's until the account that uses it opens Home OS there (Claim).
func (s *Store) owns(userID int64, d Subscription) bool {
	if userID <= 0 {
		return false
	}
	return d.UserID == userID || (d.UserID == 0 && s.primary() == userID)
}

func (s *Store) subs() ([]Subscription, error) {
	raw, err := s.load(kvSubs)
	if err != nil || raw == "" {
		return nil, err
	}
	var out []Subscription
	return out, json.Unmarshal([]byte(raw), &out)
}

func (s *Store) saveSubs(list []Subscription) error {
	if len(list) == 0 {
		return db.SetKV(s.conn, kvSubs, "")
	}
	raw, _ := json.Marshal(list)
	return s.save(kvSubs, string(raw))
}

// load and save keep the VAPID key and the devices sealed in the database.
func (s *Store) load(key string) (string, error) {
	raw, err := db.GetKV(s.conn, key)
	if err != nil || !strings.HasPrefix(raw, sealPrefix) {
		return raw, err // empty, or stored before 0.20 (Migrate seals it)
	}
	return s.box.Open(raw)
}

func (s *Store) save(key, plain string) error {
	sealed, err := s.box.Seal(plain)
	if err != nil {
		return err
	}
	return db.SetKV(s.conn, key, sealed)
}

// Migrate seals what an older version stored as plain text; true when it did.
func (s *Store) Migrate() (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	done := false
	for _, k := range []string{kvKeys, kvSubs} {
		raw, err := db.GetKV(s.conn, k)
		if err != nil {
			return done, err
		}
		if raw == "" || strings.HasPrefix(raw, sealPrefix) {
			continue
		}
		if err := s.save(k, raw); err != nil {
			return done, err
		}
		done = true
	}
	return done, nil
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

// Add stores a device of one account (the same endpoint replaces the old entry,
// also when another account used this browser before). The limit is per account,
// so nobody can push out someone else's devices. A device this account already has keeps
// its name and its kinds; a browser that comes from another account starts fresh.
func (s *Store) Add(userID int64, sub Subscription) error {
	if err := Check(sub); err != nil {
		return err
	}
	if userID <= 0 {
		return errors.New("no account")
	}
	sub.Name = strings.ToValidUTF8(sub.Name[:min(len(sub.Name), 60)], "")
	sub.Added, sub.UserID, sub.Kinds = time.Now().Unix(), userID, nil
	s.mu.Lock()
	defer s.mu.Unlock()
	old, err := s.subs()
	if err != nil {
		return err
	}
	for _, o := range old {
		if o.Endpoint == sub.Endpoint && s.owns(userID, o) {
			sub.Kinds = o.Kinds
			if o.Name != "" {
				sub.Name = o.Name
			}
		}
	}
	list, mine := []Subscription{sub}, 1
	for _, o := range old {
		if o.Endpoint == sub.Endpoint {
			continue
		}
		if o.UserID == userID {
			if mine >= MaxDevices {
				continue
			}
			mine++
		}
		list = append(list, o)
	}
	return s.saveSubs(list)
}

// Claim gives a device saved before devices had an account to the account that
// uses it. A device that has an account already keeps it.
func (s *Store) Claim(userID int64, endpoint string) (bool, error) {
	if userID <= 0 || endpoint == "" {
		return false, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.subs()
	if err != nil {
		return false, err
	}
	for i := range list {
		if list[i].Endpoint == endpoint && list[i].UserID == 0 {
			list[i].UserID = userID
			return true, s.saveSubs(list)
		}
	}
	return false, nil
}

// ErrName: a device name that is empty or too long.
var ErrName = errors.New("a device name has 1 to 40 characters")

// Update changes the name or the kinds of one of the account's devices; false when the
// account has no such device.
func (s *Store) Update(userID int64, endpoint string, c Change) (bool, error) {
	name := ""
	if c.Name != nil {
		name = strings.Join(strings.Fields(strings.ToValidUTF8(*c.Name, "")), " ")
		if n := utf8.RuneCountInString(name); n == 0 || n > 40 {
			return false, ErrName
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.subs()
	if err != nil {
		return false, err
	}
	for i := range list {
		d := &list[i]
		if d.Endpoint != endpoint || !s.owns(userID, *d) {
			continue
		}
		if c.Name != nil {
			d.Name = name
		}
		k := d.Wanted()
		if c.Timers != nil {
			k.Timers = *c.Timers
		}
		if c.Events != nil {
			k.Events = *c.Events
		}
		if c.Timers != nil || c.Events != nil {
			d.Kinds = &k
		}
		return true, s.saveSubs(list)
	}
	return false, nil
}

// Counts is the number of devices per account (administrators see this, never the
// devices of someone else).
func (s *Store) Counts() (map[int64]int, error) {
	all, err := s.All()
	out := map[int64]int{}
	for _, d := range all {
		id := d.UserID
		if id == 0 {
			id = s.primary()
		}
		out[id]++
	}
	return out, err
}

// Remove forgets one of the account's devices; true when it was there.
func (s *Store) Remove(userID int64, endpoint string) (bool, error) {
	return s.drop(func(d Subscription) bool { return d.Endpoint == endpoint && s.owns(userID, d) })
}

// RemoveUser forgets every device of a deleted account.
func (s *Store) RemoveUser(userID int64) error {
	_, err := s.drop(func(d Subscription) bool { return d.UserID == userID && userID > 0 })
	return err
}

// All lists every device, of any account.
func (s *Store) All() ([]Subscription, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.subs()
}

// RemoveExact forgets one device of exactly this account.
func (s *Store) RemoveExact(userID int64, endpoint string) (bool, error) {
	return s.drop(func(d Subscription) bool { return userID > 0 && d.UserID == userID && d.Endpoint == endpoint })
}

func (s *Store) drop(match func(Subscription) bool) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	all, err := s.subs()
	if err != nil {
		return false, err
	}
	var list []Subscription
	for _, o := range all {
		if !match(o) {
			list = append(list, o)
		}
	}
	if len(list) == len(all) {
		return false, nil
	}
	return true, s.saveSubs(list)
}

// SendUser sends m to the devices of one account that want this kind and returns how many
// accepted it.
// Devices the push service says are gone (404 / 410) are removed.
func (s *Store) SendUser(ctx context.Context, userID int64, kind Kind, m Message) (int, error) {
	list, err := s.Devices(userID)
	if err != nil || len(list) == 0 {
		return 0, err
	}
	sent := 0
	var firstErr error
	for _, sub := range list {
		if !sub.wants(kind) {
			continue
		}
		err := s.deliver(ctx, sub, m)
		switch {
		case err == nil:
			sent++
		case errors.Is(err, errGone):
		case firstErr == nil:
			firstErr = err
		}
	}
	return sent, firstErr
}

// SendTo sends m to one device of the account (the "Send test" button).
func (s *Store) SendTo(ctx context.Context, userID int64, endpoint string, m Message) error {
	list, err := s.Devices(userID)
	if err != nil {
		return err
	}
	for _, sub := range list {
		if sub.Endpoint == endpoint {
			return s.deliver(ctx, sub, m)
		}
	}
	return errors.New("this device is not registered")
}

var errGone = errors.New("web push: this device no longer accepts notifications")

func (s *Store) deliver(ctx context.Context, sub Subscription, m Message) error {
	s.mu.Lock()
	err := s.loadKey()
	s.mu.Unlock()
	if err != nil {
		return err
	}
	payload, _ := json.Marshal(m)
	code, err := s.send(ctx, sub, payload)
	if code == http.StatusNotFound || code == http.StatusGone {
		_, _ = s.drop(func(d Subscription) bool { return d.Endpoint == sub.Endpoint })
		return errGone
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
