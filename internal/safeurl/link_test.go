package safeurl

import (
	"errors"
	"testing"
)

var badURLs = []string{
	"javascript:alert(1)", "JavaScript:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "\x01javascript:alert(1)",
	"javascript://example.com/%0aalert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/passwd",
	"blob:https://a/b", "//evil.example", "/api/backup/export", "192.168.1.5:8080", "http:///path", "http:evil", "ftp://nas/x",
}

func TestCleanLink(t *testing.T) {
	for in, want := range map[string]string{
		"": "", "  ": "", "http://": "", "https://": "", " https:// ": "",
		"http://192.168.1.5:8080": "http://192.168.1.5:8080", " https://app.example.com/x?y=1#z ": "https://app.example.com/x?y=1#z",
		"HTTP://nas.local/": "HTTP://nas.local/", "http://[fd00::1]:81/": "http://[fd00::1]:81/", "http://u:p@nas/": "http://u:p@nas/",
	} {
		if got, err := CleanLink(in); err != nil || got != want {
			t.Errorf("CleanLink(%q) = %q, %v", in, got, err)
		}
	}
	for _, in := range badURLs {
		if got, err := CleanLink(in); !errors.Is(err, ErrNotWeb) || got != "" {
			t.Errorf("CleanLink(%q) = %q, %v", in, got, err)
		}
	}
}
