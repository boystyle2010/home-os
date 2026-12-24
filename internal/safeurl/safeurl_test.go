package safeurl

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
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

func TestSkipVerifyOnlyOffThePublicInternet(t *testing.T) {
	if skipVerify(net.ParseIP("1.1.1.1")) || skipVerify(net.ParseIP("8.8.8.8")) {
		t.Fatal("a public address must be checked")
	}
	for _, raw := range []string{"192.168.1.5", "10.1.2.3", "172.16.0.4", "127.0.0.1", "169.254.1.1"} {
		if !skipVerify(net.ParseIP(raw)) {
			t.Fatalf("%s should skip verification", raw)
		}
	}
}

func TestClientDialsTheAddressItChecked(t *testing.T) {
	AllowLoopbackForTest()
	var got string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r.URL.Path
	}))
	defer srv.Close()
	res, err := NewClient(2 * time.Second).Get(srv.URL + "/pinned")
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if got != "/pinned" {
		t.Fatalf("path %q", got)
	}
}
