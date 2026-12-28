package webpush

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/db"
)

// browser plays the part of the browser: its key pair + auth secret, and RFC 8291 decryption.
type browser struct {
	priv *ecdh.PrivateKey
	auth []byte
}

func newBrowser(t *testing.T) *browser {
	p, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	a := make([]byte, 16)
	_, _ = rand.Read(a)
	return &browser{p, a}
}

func (b *browser) sub(endpoint string) Subscription {
	return Subscription{Endpoint: endpoint, P256dh: b64.EncodeToString(b.priv.PublicKey().Bytes()), Auth: b64.EncodeToString(b.auth)}
}

func (b *browser) decrypt(t *testing.T, body []byte) []byte {
	t.Helper()
	salt, rs, idlen := body[:16], binary.BigEndian.Uint32(body[16:20]), int(body[20])
	if rs != 4096 || idlen != 65 {
		t.Fatalf("header rs=%d idlen=%d", rs, idlen)
	}
	asPub := body[21 : 21+idlen]
	as, err := ecdh.P256().NewPublicKey(asPub)
	if err != nil {
		t.Fatal(err)
	}
	shared, _ := b.priv.ECDH(as)
	ikm, _ := hkdf.Key(sha256.New, shared, b.auth, "WebPush: info\x00"+string(b.priv.PublicKey().Bytes())+string(asPub), 32)
	cek, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	blk, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(blk)
	plain, err := gcm.Open(nil, nonce, body[21+idlen:], nil)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	if plain[len(plain)-1] != 0x02 {
		t.Fatalf("no last-record delimiter")
	}
	return plain[:len(plain)-1]
}

// plainBox stands in for auth.key: sealed text is reversible but not the plain text.
type plainBox struct{ broken bool }

func (plainBox) Seal(p string) (string, error) { return "v1:" + b64.EncodeToString([]byte(p)), nil }
func (b plainBox) Open(s string) (string, error) {
	if b.broken {
		return "", errors.New("cannot open")
	}
	raw, err := b64.DecodeString(strings.TrimPrefix(s, "v1:"))
	return string(raw), err
}

func devices(t *testing.T, s *Store, user int64) []Subscription {
	t.Helper()
	d, err := s.Devices(user)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestDevicesBelongToAccounts(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	b := newBrowser(t)
	dev := func(n string) Subscription { return b.sub("https://web.push.apple.com/" + n) }

	// 0.19 stored both values as plain text and devices without an account.
	legacy, _ := json.Marshal([]Subscription{dev("old1"), dev("old2")})
	if err := db.SetKV(conn, kvSubs, string(legacy)); err != nil {
		t.Fatal(err)
	}
	if err := db.SetKV(conn, kvKeys, `{"d":"`+b64.EncodeToString(b.priv.Bytes())+`"}`); err != nil {
		t.Fatal(err)
	}
	s := New(conn, plainBox{}, func() int64 { return 1 })
	if done, err := s.Migrate(); !done || err != nil {
		t.Fatalf("migrate: %v %v", done, err)
	}
	if done, _ := s.Migrate(); done {
		t.Fatal("sealed twice")
	}
	for _, k := range []string{kvSubs, kvKeys} {
		if raw, _ := db.GetKV(conn, k); !strings.HasPrefix(raw, "v1:") {
			t.Fatalf("%s is not sealed: %s", k, raw)
		}
	}
	if pub, _ := s.PublicKey(); pub != b64.EncodeToString(b.priv.PublicKey().Bytes()) {
		t.Fatal("the key pair changed: every device would have to turn notifications on again")
	}

	// Until the device is claimed only the first administrator has it.
	if len(devices(t, s, 1)) != 2 || len(devices(t, s, 2)) != 0 {
		t.Fatal("old devices belong to the first administrator")
	}
	if ok, _ := s.Claim(2, dev("old2").Endpoint); !ok {
		t.Fatal("claim")
	}
	if ok, _ := s.Claim(1, dev("old2").Endpoint); ok {
		t.Fatal("a claimed device was taken over")
	}

	// 20 fake devices of one account do not push out the others.
	for i := 0; i < MaxDevices+5; i++ {
		if err := s.Add(3, dev(fmt.Sprint("fake", i))); err != nil {
			t.Fatal(err)
		}
	}
	if len(devices(t, s, 1)) != 1 || len(devices(t, s, 2)) != 1 || len(devices(t, s, 3)) != MaxDevices {
		t.Fatalf("devices: %d %d %d", len(devices(t, s, 1)), len(devices(t, s, 2)), len(devices(t, s, 3)))
	}
	// Nobody removes or tests someone else's device.
	if ok, _ := s.Remove(3, dev("old2").Endpoint); ok || len(devices(t, s, 2)) != 1 {
		t.Fatal("removed another account's device")
	}
	if err := s.SendTo(context.Background(), 3, dev("old2").Endpoint, Message{}); err == nil {
		t.Fatal("sent to another account's device")
	}
	// The same browser used by another account moves.
	if err := s.Add(1, dev("old2")); err != nil || len(devices(t, s, 2)) != 0 || len(devices(t, s, 1)) != 2 {
		t.Fatalf("move: %v", err)
	}
	if err := s.RemoveUser(3); err != nil || len(devices(t, s, 3)) != 0 || len(devices(t, s, 1)) != 2 {
		t.Fatalf("remove user: %v", err)
	}

	// Unreadable secrets are an error, never replaced.
	before, _ := db.GetKV(conn, kvSubs)
	bad := New(conn, plainBox{broken: true}, func() int64 { return 1 })
	if _, err := bad.PublicKey(); err == nil {
		t.Fatal("made a new key pair over an unreadable one")
	}
	if err := bad.Add(1, dev("x")); err == nil {
		t.Fatal("replaced an unreadable list")
	}
	if after, _ := db.GetKV(conn, kvSubs); after != before {
		t.Fatal("the list changed")
	}
}

func TestSendUser(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	type got struct {
		auth, enc, ttl string
		body           []byte
	}
	var hits = map[string]got{}
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		hits[r.URL.Path] = got{r.Header.Get("Authorization"), r.Header.Get("Content-Encoding"), r.Header.Get("TTL"), body}
		if r.URL.Path == "/gone" {
			w.WriteHeader(http.StatusGone)
			return
		}
		w.WriteHeader(http.StatusCreated)
	}))
	defer srv.Close()
	old := AllowHost
	AllowHost = func(h string) bool { return h == "127.0.0.1" }
	defer func() { AllowHost = old }()

	s := New(conn, plainBox{}, func() int64 { return 1 })
	s.Client = srv.Client()
	pubKey, err := s.PublicKey()
	if err != nil {
		t.Fatal(err)
	}
	a, b := newBrowser(t), newBrowser(t)
	if err := s.Add(1, a.sub(srv.URL+"/a")); err != nil {
		t.Fatal(err)
	}
	if err := s.Add(1, b.sub(srv.URL+"/gone")); err != nil {
		t.Fatal(err)
	}
	if err := s.Add(1, a.sub(srv.URL+"/a")); err != nil || len(devices(t, s, 1)) != 2 {
		t.Fatalf("same endpoint must replace: %v %d", err, len(devices(t, s, 1)))
	}
	n, err := s.SendUser(context.Background(), 1, KindTimer, Message{Title: "Hết giờ", Body: "5 phút", Tag: "timer"})
	if err != nil || n != 1 {
		t.Fatalf("sent %d, err %v", n, err)
	}
	if d := devices(t, s, 1); len(d) != 1 || !strings.HasSuffix(d[0].Endpoint, "/a") {
		t.Fatalf("410 device not removed: %+v", d)
	}
	h := hits["/a"]
	if h.enc != "aes128gcm" || h.ttl == "" {
		t.Fatalf("headers %+v", h)
	}
	var m Message
	if err := json.Unmarshal(a.decrypt(t, h.body), &m); err != nil || m.Title != "Hết giờ" || m.Tag != "timer" {
		t.Fatalf("payload %+v %v", m, err)
	}
	// VAPID: k = our public key, t = ES256 JWT for the endpoint origin, signed by it
	if !strings.HasPrefix(h.auth, "vapid t=") || !strings.HasSuffix(h.auth, ", k="+pubKey) {
		t.Fatalf("auth %q", h.auth)
	}
	jwt := strings.TrimSuffix(strings.TrimPrefix(h.auth, "vapid t="), ", k="+pubKey)
	parts := strings.Split(jwt, ".")
	claims, _ := b64.DecodeString(parts[1])
	var c struct {
		Aud string `json:"aud"`
		Sub string `json:"sub"`
		Exp int64  `json:"exp"`
	}
	_ = json.Unmarshal(claims, &c)
	if c.Aud != srv.URL || c.Sub != Subject || c.Exp == 0 {
		t.Fatalf("claims %+v", c)
	}
	sig, _ := b64.DecodeString(parts[2])
	pub, _ := b64.DecodeString(pubKey)
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	pk := &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(pub[1:33]), Y: new(big.Int).SetBytes(pub[33:])}
	if !ecdsa.Verify(pk, digest[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Fatal("bad VAPID signature")
	}
	// the key pair is kept: a new store over the same database has the same public key
	if k2, _ := New(conn, plainBox{}, func() int64 { return 1 }).PublicKey(); k2 != pubKey {
		t.Fatal("VAPID key not kept")
	}
	if err := s.SendTo(context.Background(), 1, srv.URL+"/a", Message{Title: "Test"}); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.Remove(1, srv.URL+"/a"); !ok || len(devices(t, s, 1)) != 0 {
		t.Fatal("remove")
	}
}

func TestCheck(t *testing.T) {
	b := &browser{}
	b.priv, _ = ecdh.P256().GenerateKey(rand.Reader)
	b.auth = make([]byte, 16)
	good := b.sub("https://web.push.apple.com/QAbc")
	if err := Check(good); err != nil {
		t.Fatal(err)
	}
	for name, s := range map[string]Subscription{
		"http":        b.sub("http://web.push.apple.com/x"),
		"other host":  b.sub("https://192.168.1.10/x"),
		"lookalike":   b.sub("https://push.apple.com.evil.example/x"),
		"bad key":     {Endpoint: good.Endpoint, P256dh: "abc", Auth: good.Auth},
		"bad auth":    {Endpoint: good.Endpoint, P256dh: good.P256dh, Auth: "abc"},
		"fcm allowed": b.sub("https://fcm.googleapis.com/fcm/send/x"),
	} {
		err := Check(s)
		if (name == "fcm allowed") != (err == nil) {
			t.Errorf("%s: err=%v", name, err)
		}
	}
}

// A list written before kinds existed: the device gets both kinds, and stays that way.
func TestKindsOfOldDevice(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s := New(conn, plainBox{}, func() int64 { return 1 })
	b := newBrowser(t).sub("https://web.push.apple.com/old")
	raw := `[{"endpoint":"` + b.Endpoint + `","p256dh":"` + b.P256dh + `","auth":"` + b.Auth + `","name":"iPhone","added":5,"user":0}]`
	if err := s.save(kvSubs, raw); err != nil {
		t.Fatal(err)
	}
	d := devices(t, s, 1)
	if len(d) != 1 || !d[0].wants(KindTimer) || !d[0].wants(KindEvent) {
		t.Fatalf("%+v", d)
	}
	name, off := "Phone", false
	if ok, err := s.Update(2, b.Endpoint, Change{Name: &name}); ok || err != nil {
		t.Fatalf("another account changed it: %v %v", ok, err)
	}
	if ok, err := s.Update(1, b.Endpoint, Change{Name: &name}); !ok || err != nil {
		t.Fatal(ok, err)
	}
	if d = devices(t, s, 1); d[0].Kinds != nil || d[0].Name != "Phone" || d[0].Added != 5 {
		t.Fatalf("a new name must not touch the rest: %+v", d)
	}
	if _, err := s.Update(1, b.Endpoint, Change{Timers: &off}); err != nil {
		t.Fatal(err)
	}
	if d = devices(t, s, 1); d[0].wants(KindTimer) || !d[0].wants(KindEvent) {
		t.Fatalf("%+v", d[0].Wanted())
	}
}
