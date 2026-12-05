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

func TestSendAll(t *testing.T) {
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

	s := New(conn)
	s.Client = srv.Client()
	pubKey, err := s.PublicKey()
	if err != nil {
		t.Fatal(err)
	}
	a, b := newBrowser(t), newBrowser(t)
	if err := s.Add(a.sub(srv.URL + "/a")); err != nil {
		t.Fatal(err)
	}
	if err := s.Add(b.sub(srv.URL + "/gone")); err != nil {
		t.Fatal(err)
	}
	if err := s.Add(a.sub(srv.URL + "/a")); err != nil || len(s.Devices()) != 2 {
		t.Fatalf("same endpoint must replace: %v %d", err, len(s.Devices()))
	}
	n, err := s.SendAll(context.Background(), Message{Title: "Hết giờ", Body: "5 phút", Tag: "timer"})
	if err != nil || n != 1 {
		t.Fatalf("sent %d, err %v", n, err)
	}
	if d := s.Devices(); len(d) != 1 || !strings.HasSuffix(d[0].Endpoint, "/a") {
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
	if k2, _ := New(conn).PublicKey(); k2 != pubKey {
		t.Fatal("VAPID key not kept")
	}
	if err := s.SendTo(context.Background(), srv.URL+"/a", Message{Title: "Test"}); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.Remove(srv.URL + "/a"); !ok || len(s.Devices()) != 0 {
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
