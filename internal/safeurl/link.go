package safeurl

import (
	"errors"
	"net/url"
	"strings"
)

// ErrNotWeb is returned for a link that is not a full http(s) address.
var ErrNotWeb = errors.New("address must start with http:// or https://")

// CleanLink checks an address that the browser opens as a link. A javascript:
// or data: link would run script inside Home OS, so only http and https with a
// host pass. Empty stays empty, and so does a bare "https://" left in a form.
func CleanLink(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	switch strings.ToLower(s) {
	case "", "http://", "https://":
		return "", nil
	}
	u, err := url.Parse(s) // also refuses control characters, which browsers skip
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return "", ErrNotWeb
	}
	return s, nil
}
