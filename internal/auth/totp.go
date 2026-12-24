package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// TOTP (RFC 6238): 6 digits, 30 s steps, SHA-1, as every authenticator app supports.
const totpStep = 30

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

func newTOTPSecret() (string, error) {
	b := make([]byte, 20)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return b32.EncodeToString(b), nil
}

func totpCode(secret string, counter int64) (string, error) {
	key, err := b32.DecodeString(strings.ToUpper(strings.TrimSpace(secret)))
	if err != nil {
		return "", err
	}
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(counter))
	mac := hmac.New(sha1.New, key)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%06d", v%1_000_000), nil
}

// verifyTOTP checks code against the current step ±1 (clock drift) and returns
// the matched counter. Counters <= last are refused so a code cannot be reused.
func verifyTOTP(secret, code string, last int64, now time.Time) (int64, bool) {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(code) != 6 {
		return 0, false
	}
	cur := now.Unix() / totpStep
	for _, c := range []int64{cur - 1, cur, cur + 1} {
		if c <= last {
			continue
		}
		want, err := totpCode(secret, c)
		if err == nil && subtle.ConstantTimeCompare([]byte(want), []byte(code)) == 1 {
			return c, true
		}
	}
	return 0, false
}

func totpURI(secret, account string) string {
	label := url.PathEscape("Home OS:" + account)
	q := url.Values{"secret": {secret}, "issuer": {"Home OS"}, "algorithm": {"SHA1"}, "digits": {"6"}, "period": {"30"}}
	return "otpauth://totp/" + label + "?" + q.Encode()
}

// ---- backup codes: 10 one-time codes like ABCD-EFGH-IJKL, stored salted ----

const backupAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

func normalizeBackup(code string) string {
	return strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(strings.TrimSpace(code)))
}

// hashBackup stores salt:sha256(salt:code). Older rows are a bare SHA-256 and
// still match. 12 characters from a 32-symbol alphabet is 60 bits; the old
// 8-character codes were only 40.
func hashBackup(code string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	sh := hex.EncodeToString(salt)
	sum := sha256.Sum256([]byte(sh + ":" + normalizeBackup(code)))
	return sh + ":" + hex.EncodeToString(sum[:]), nil
}

func backupMatches(stored, code string) bool {
	norm := normalizeBackup(code)
	if i := strings.IndexByte(stored, ':'); i > 0 {
		salt, sum := stored[:i], stored[i+1:]
		got := sha256.Sum256([]byte(salt + ":" + norm))
		return subtle.ConstantTimeCompare([]byte(hex.EncodeToString(got[:])), []byte(sum)) == 1
	}
	sum := sha256.Sum256([]byte(norm))
	return subtle.ConstantTimeCompare([]byte(hex.EncodeToString(sum[:])), []byte(stored)) == 1
}

func newBackupCodes() (codes []string, stored string, err error) {
	hashes := make([]string, 0, 10)
	for i := 0; i < 10; i++ {
		raw := make([]byte, 12)
		if _, err := rand.Read(raw); err != nil {
			return nil, "", err
		}
		var sb strings.Builder
		for j, x := range raw {
			if j == 4 || j == 8 {
				sb.WriteByte('-')
			}
			sb.WriteByte(backupAlphabet[int(x)%len(backupAlphabet)])
		}
		codes = append(codes, sb.String())
		h, err := hashBackup(sb.String())
		if err != nil {
			return nil, "", err
		}
		hashes = append(hashes, h)
	}
	raw, _ := json.Marshal(hashes)
	return codes, string(raw), nil
}

// useBackupCode returns the stored list without code, and whether it was there.
func useBackupCode(stored, code string) (string, bool) {
	var hashes []string
	if json.Unmarshal([]byte(stored), &hashes) != nil {
		return stored, false
	}
	for i, x := range hashes {
		if backupMatches(x, code) {
			hashes = append(hashes[:i], hashes[i+1:]...)
			raw, _ := json.Marshal(hashes)
			return string(raw), true
		}
	}
	return stored, false
}

func backupCount(stored string) int {
	var hashes []string
	_ = json.Unmarshal([]byte(stored), &hashes)
	return len(hashes)
}
