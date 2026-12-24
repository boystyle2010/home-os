package safeurl

import (
	"context"
	"testing"
)

func TestValidate(t *testing.T) {
	ctx := context.Background()
	for _, raw := range []string{
		"http://127.0.0.1/",
		"http://127.1.2.3/",
		"http://[::1]/",
		"http://169.254.169.254/latest/meta-data/",
		"http://localhost/x",
		"http://metadata.google.internal/",
		"http://2130706433/",
		"file:///etc/passwd",
		"http://user:pass@192.168.1.10/",
		"",
	} {
		if err := Validate(ctx, raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
	if err := Validate(ctx, "https://example.com/"); err != nil {
		t.Fatalf("public name: %v", err)
	}
	if err := Validate(ctx, "http://192.168.1.20:8096/"); err != nil {
		t.Fatalf("LAN app: %v", err)
	}
}
