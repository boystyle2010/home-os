// Package backupfile is the container of an encrypted Home OS backup: a small JSON
// object with the parameters in the clear and everything else in one sealed block.
//
// The key comes from the password with PBKDF2-SHA512. The block is gzip, then
// AES-256-GCM. The parameters are authenticated with it, so a changed header is
// refused like a changed byte of the data. Only the Go standard library is used.
package backupfile

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha512"
	"encoding/json"
	"errors"
	"fmt"
	"io"
)

const (
	Format  = "home-os-backup"
	Version = 2

	minIterations = 100_000
	maxIterations = 2_000_000 // a file must not keep a weak machine busy for minutes

	MinPassword = 8
	MaxPassword = 256

	MaxFile  = 64 << 20 // sealed
	maxPlain = 80 << 20 // unpacked
)

// Iterations is about three times the cost of a sign-in: under a second on a PC, a
// few seconds on a Raspberry Pi. A variable only so that tests can be quick.
var Iterations = 600_000

var (
	ErrPassword = errors.New("a backup password has 8 to 256 characters")
	// ErrOpen: AES-GCM cannot tell a wrong password from a damaged file.
	ErrOpen     = errors.New("wrong password, or the file is damaged")
	ErrFormat   = errors.New("not a Home OS backup")
	ErrNewer    = errors.New("this backup was made by a newer Home OS, update first")
	ErrTooLarge = errors.New("the backup is too large, export it without pictures")
)

type header struct {
	Format     string `json:"format"`
	Version    int    `json:"formatVersion"`
	KDF        string `json:"kdf"`
	Iterations int    `json:"iterations"`
	Salt       []byte `json:"salt"`
	Cipher     string `json:"cipher"`
	Nonce      []byte `json:"nonce"`
}

type file struct {
	header
	Data []byte `json:"data"`
}

const (
	kdfName    = "pbkdf2-sha512"
	cipherName = "aes-256-gcm"
)

// one key at a time: a burst of requests must not take every core of a small machine.
var slot = make(chan struct{}, 1)

func (h header) key(ctx context.Context, password string) (cipher.AEAD, error) {
	select {
	case slot <- struct{}{}:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	defer func() { <-slot }()
	key, err := pbkdf2.Key(sha512.New, password, h.Salt, h.Iterations, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

func (h header) aad() []byte {
	raw, _ := json.Marshal(h)
	return raw
}

// GoodPassword checks the length only.
func GoodPassword(p string) bool { return len(p) >= MinPassword && len(p) <= MaxPassword }

// Seal encrypts plain with password.
func Seal(ctx context.Context, plain []byte, password string) ([]byte, error) {
	if !GoodPassword(password) {
		return nil, ErrPassword
	}
	if len(plain) > maxPlain {
		return nil, ErrTooLarge
	}
	h := header{Format: Format, Version: Version, KDF: kdfName, Iterations: Iterations, Cipher: cipherName, Salt: make([]byte, 16), Nonce: make([]byte, 12)}
	for _, b := range [][]byte{h.Salt, h.Nonce} {
		if _, err := rand.Read(b); err != nil {
			return nil, err
		}
	}
	var packed bytes.Buffer
	zw := gzip.NewWriter(&packed)
	if _, err := zw.Write(plain); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	aead, err := h.key(ctx, password)
	if err != nil {
		return nil, err
	}
	out, err := json.Marshal(file{header: h, Data: aead.Seal(nil, h.Nonce, packed.Bytes(), h.aad())})
	if err == nil && len(out) > MaxFile {
		err = ErrTooLarge
	}
	return out, err
}

// Encrypted reports whether raw is an encrypted backup, of any version.
func Encrypted(raw []byte) bool {
	var h struct {
		Format string `json:"format"`
	}
	return json.Unmarshal(raw, &h) == nil && h.Format == Format
}

// Open returns the content of an encrypted backup.
func Open(ctx context.Context, raw []byte, password string) ([]byte, error) {
	var f file
	if err := json.Unmarshal(raw, &f); err != nil || f.Format != Format {
		return nil, ErrFormat
	}
	if f.Version > Version {
		return nil, ErrNewer
	}
	if f.Version != Version || f.KDF != kdfName || f.Cipher != cipherName || len(f.Salt) != 16 || len(f.Nonce) != 12 ||
		f.Iterations < minIterations || f.Iterations > maxIterations {
		return nil, fmt.Errorf("%w: unknown parameters", ErrFormat)
	}
	if len(password) > MaxPassword {
		return nil, ErrOpen
	}
	aead, err := f.key(ctx, password)
	if err != nil {
		return nil, err
	}
	packed, err := aead.Open(nil, f.Nonce, f.Data, f.aad())
	if err != nil {
		return nil, ErrOpen
	}
	zr, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		return nil, ErrFormat
	}
	plain, err := io.ReadAll(io.LimitReader(zr, maxPlain+1))
	if err != nil {
		return nil, ErrFormat
	}
	if len(plain) > maxPlain {
		return nil, ErrTooLarge
	}
	return plain, nil
}
