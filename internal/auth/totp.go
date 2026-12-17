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

// ---- backup codes: 10 one-time codes like ABCD-EFGH, stored as SHA-256 ----

const backupAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

func normalizeBackup(code string) string {
	return strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(strings.TrimSpace(code)))
}

func hashBackup(code string) string {
	sum := sha256.Sum256([]byte(normalizeBackup(code)))
	return hex.EncodeToString(sum[:])
}

func newBackupCodes() (codes []string, stored string, err error) {
	hashes := make([]string, 0, 10)
	for i := 0; i < 10; i++ {
		b := make([]byte, 8)
		if _, err := rand.Read(b); err != nil {
			return nil, "", err
		}
		var sb strings.Builder
		for j, x := range b {
			if j == 4 {
				sb.WriteByte('-')
			}
			sb.WriteByte(backupAlphabet[int(x)%len(backupAlphabet)])
		}
		codes = append(codes, sb.String())
		hashes = append(hashes, hashBackup(sb.String()))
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
	h := hashBackup(code)
	for i, x := range hashes {
		if subtle.ConstantTimeCompare([]byte(x), []byte(h)) == 1 {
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
