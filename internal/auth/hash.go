package auth

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/hex"
	"strconv"
	"strings"
)

// Passwords and PINs are stored as salted PBKDF2-SHA512 hashes:
//
//	pbkdf2_sha512$<iterations>$<salt hex>$<key hex>
//
// 210 000 iterations is the OWASP figure for PBKDF2-SHA512 and still verifies in
// well under a second on a Raspberry Pi class CPU.
const (
	hashIterations = 210_000
	hashPrefix     = "pbkdf2_sha512"
)

// hashSem caps concurrent hash work so a burst of guesses cannot pin the CPU.
var hashSem = make(chan struct{}, 2)

// dummyHash is checked for unknown users so a wrong username costs the same
// time as a wrong password (no account enumeration by timing).
var dummyHash = hashPrefix + "$" + strconv.Itoa(hashIterations) + "$" + strings.Repeat("00", 16) + "$" + strings.Repeat("00", 64)

func hashSecret(secret string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hashSem <- struct{}{}
	defer func() { <-hashSem }()
	key, err := pbkdf2.Key(sha512.New, secret, salt, hashIterations, 64)
	if err != nil {
		return "", err
	}
	return hashPrefix + "$" + strconv.Itoa(hashIterations) + "$" + hex.EncodeToString(salt) + "$" + hex.EncodeToString(key), nil
}

// checkSecret reports whether secret matches stored. An empty or malformed
// stored hash never matches (but still costs one hash, like a real check).
func checkSecret(stored, secret string) bool {
	fake := false
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != hashPrefix {
		parts, fake = strings.Split(dummyHash, "$"), true
	}
	iter, err := strconv.Atoi(parts[1])
	if err != nil || iter < 1000 || iter > 10_000_000 {
		return false
	}
	salt, err1 := hex.DecodeString(parts[2])
	want, err2 := hex.DecodeString(parts[3])
	if err1 != nil || err2 != nil || len(want) == 0 {
		return false
	}
	hashSem <- struct{}{}
	key, err := pbkdf2.Key(sha512.New, secret, salt, iter, len(want))
	<-hashSem
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(key, want) == 1 && !fake
}
