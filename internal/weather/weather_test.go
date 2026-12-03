package weather

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

func TestParseParams(t *testing.T) {
	if _, err := ParseParams(url.Values{"lat": {"91"}, "lon": {"0"}}); err == nil {
		t.Fatal("lat 91 accepted")
	}
	if _, err := ParseParams(url.Values{"lat": {"x"}, "lon": {"0"}}); err == nil {
		t.Fatal("bad lat accepted")
	}
	p, err := ParseParams(url.Values{"lat": {"10.776"}, "lon": {"106.70"}, "unit": {"kelvin"}})
	if err != nil || p.Unit != "c" {
		t.Fatalf("got %+v %v", p, err)
	}
}

func TestCacheAndStale(t *testing.T) {
	calls := 0
	fail := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if fail {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		if r.URL.Query().Get("forecast_days") != "10" || r.URL.Query().Get("temperature_unit") != "fahrenheit" {
			t.Errorf("unexpected query %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"current":{"temperature_2m":44}}`))
	}))
	defer srv.Close()
	now := time.Unix(1_800_000_000, 0)
	s := New()
	s.base = srv.URL
	s.now = func() time.Time { return now }
	p := Params{Lat: 35.08, Lon: -106.65, Unit: "f"}
	ctx := context.Background()

	if b, stale, err := s.Forecast(ctx, p); err != nil || stale || string(b) == "" {
		t.Fatalf("first: %v %v", stale, err)
	}
	s.Forecast(ctx, Params{Lat: 35.081, Lon: -106.652, Unit: "f"}) // same ~1 km cell
	if calls != 1 {
		t.Fatalf("cache not used, calls=%d", calls)
	}
	now = now.Add(11 * time.Minute)
	fail = true
	b, stale, err := s.Forecast(ctx, p)
	if err != nil || !stale || string(b) != `{"current":{"temperature_2m":44}}` {
		t.Fatalf("stale fallback: %s %v %v", b, stale, err)
	}
	now = now.Add(13 * time.Hour)
	if _, _, err := s.Forecast(ctx, p); err == nil {
		t.Fatal("too-old copy should not be served")
	}
}

func TestSearch(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Query().Get("name") != "Hà Nội" || r.URL.Query().Get("language") != "vi" {
			t.Errorf("unexpected query %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{"results":[{"name":"Hà Nội"}]}`))
	}))
	defer srv.Close()
	s := New()
	s.geoURL = srv.URL
	if _, err := s.Search(context.Background(), "x", "vi"); err == nil {
		t.Fatal("1-letter query accepted")
	}
	for i := 0; i < 2; i++ {
		if b, err := s.Search(context.Background(), " Hà Nội ", "vi"); err != nil || string(b) == "" {
			t.Fatalf("search: %s %v", b, err)
		}
	}
	if calls != 1 {
		t.Fatalf("cache not used, calls=%d", calls)
	}
}
