package db

import "testing"

func TestParseLockLook(t *testing.T) {
	cases := []struct {
		raw  string
		want LockLook
	}{
		{`{"lockStyle":"hologram","lang":"en","accent":"#ec4899","other":1}`, LockLook{LockStyle: "hologram", Lang: "en", Accent: "#ec4899"}},
		{`{"lockStyle":"robot","uiStyle":"crisp"}`, LockLook{LockStyle: "robot", UIStyle: "crisp"}},
		{`{"uiStyle":"weird"}`, LockLook{}},
		{`{"lockStyle":"classic","lang":"vi"}`, LockLook{LockStyle: "classic", Lang: "vi"}},
		{`{"lockStyle":"robot"}`, LockLook{LockStyle: "robot"}},
		{`{"lockStyle":"<script>","lang":"fr","accent":"red; x"}`, LockLook{}},
		{`{}`, LockLook{}},
		{`not json`, LockLook{}},
	}
	for _, c := range cases {
		if got := parseLockLook(c.raw); got != c.want {
			t.Errorf("parseLockLook(%q) = %+v, want %+v", c.raw, got, c.want)
		}
	}
}
