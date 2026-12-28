package backupfile

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

const pw = "correct horse"

func TestRoundTrip(t *testing.T) {
	ctx := context.Background()
	plain := []byte(strings.Repeat("my secret note ", 100))
	raw, err := Seal(ctx, plain, pw)
	if err != nil {
		t.Fatal(err)
	}
	if !Encrypted(raw) || bytes.Contains(raw, []byte("secret")) || !json.Valid(raw) {
		t.Fatalf("container: %.200s", raw)
	}
	got, err := Open(ctx, raw, pw)
	if err != nil || !bytes.Equal(got, plain) {
		t.Fatalf("open: %v", err)
	}
	again, _ := Seal(ctx, plain, pw)
	if bytes.Equal(raw, again) {
		t.Fatal("same salt and nonce twice")
	}
	for _, p := range []string{"", "wrong password", pw + " ", strings.Repeat("x", 300)} {
		if _, err := Open(ctx, raw, p); !errors.Is(err, ErrOpen) {
			t.Fatalf("password %.10q: %v", p, err)
		}
	}
	if _, err := Seal(ctx, plain, "short"); !errors.Is(err, ErrPassword) {
		t.Fatalf("short password: %v", err)
	}
	var f file
	change := func(name string, want error, edit func(*file)) {
		t.Helper()
		f = file{}
		if err := json.Unmarshal(raw, &f); err != nil {
			t.Fatal(err)
		}
		edit(&f)
		bad, _ := json.Marshal(f)
		if _, err := Open(ctx, bad, pw); !errors.Is(err, want) {
			t.Errorf("%s: %v", name, err)
		}
	}
	change("first byte", ErrOpen, func(f *file) { f.Data[0] ^= 1 })
	change("last byte", ErrOpen, func(f *file) { f.Data[len(f.Data)-1] ^= 1 })
	change("cut", ErrOpen, func(f *file) { f.Data = f.Data[:len(f.Data)/2] })
	change("empty", ErrOpen, func(f *file) { f.Data = nil })
	change("salt", ErrOpen, func(f *file) { f.Salt[3] ^= 1 })
	change("nonce", ErrOpen, func(f *file) { f.Nonce[3] ^= 1 })
	change("iterations", ErrOpen, func(f *file) { f.Iterations++ })
	change("cheap key", ErrFormat, func(f *file) { f.Iterations = 1 })
	change("endless key", ErrFormat, func(f *file) { f.Iterations = 1 << 40 })
	change("cipher", ErrFormat, func(f *file) { f.Cipher = "none" })
	change("newer", ErrNewer, func(f *file) { f.Version = 3 })
	for _, junk := range []string{"", "{}", "[]", "null", `{"settings":{}}`, `{"format":7}`} {
		if _, err := Open(ctx, []byte(junk), pw); !errors.Is(err, ErrFormat) || Encrypted([]byte(junk)) {
			t.Errorf("%q: %v", junk, err)
		}
	}
	done, cancel := context.WithCancel(ctx)
	cancel()
	slot <- struct{}{} // busy with another file
	defer func() { <-slot }()
	if _, err := Open(done, raw, pw); !errors.Is(err, context.Canceled) {
		t.Fatalf("a request that is gone still waits: %v", err)
	}
}

func BenchmarkOpen(b *testing.B) {
	raw, _ := Seal(context.Background(), []byte("x"), pw)
	for b.Loop() {
		_, _ = Open(context.Background(), raw, pw)
	}
}
