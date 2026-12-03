// Package weather fetches forecasts from Open-Meteo (no API key) for the Home OS
// weather widgets and the Weather app. Answers are cached per ~1 km cell and
// unit for 10 minutes; when Open-Meteo can't be reached a cached answer up to
// 12 hours old is returned instead (marked stale), so the weather doesn't vanish.
package weather

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	fresh    = 10 * time.Minute
	keepOld  = 12 * time.Hour
	maxItems = 128
)

// The fields the UI uses; the JSON is passed through unchanged.
var query = url.Values{
	"current":       {"temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,surface_pressure"},
	"hourly":        {"temperature_2m,weather_code,is_day,precipitation_probability,precipitation,wind_speed_10m,visibility,dew_point_2m"},
	"daily":         {"temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum,uv_index_max,sunrise,sunset"},
	"forecast_days": {"10"},
	"timezone":      {"auto"},
}

// Air quality (separate Open-Meteo service).
var airQuery = url.Values{
	"current":  {"us_aqi,european_aqi,pm2_5,pm10"},
	"timezone": {"auto"},
}

type entry struct {
	body []byte
	at   time.Time
}

type Service struct {
	base   string
	airURL string
	geoURL string
	client *http.Client
	mu     sync.Mutex
	cache  map[string]entry
	now    func() time.Time
}

func New() *Service {
	return &Service{
		base:   "https://api.open-meteo.com/v1/forecast",
		airURL: "https://air-quality-api.open-meteo.com/v1/air-quality",
		geoURL: "https://geocoding-api.open-meteo.com/v1/search",
		client: &http.Client{Timeout: 12 * time.Second},
		cache:  map[string]entry{},
		now:    time.Now,
	}
}

// Params are the validated request parameters.
type Params struct {
	Lat, Lon float64
	Unit     string // "c" | "f"
}

// ParseParams reads lat, lon and unit from a query string.
func ParseParams(q url.Values) (Params, error) {
	lat, err1 := strconv.ParseFloat(q.Get("lat"), 64)
	lon, err2 := strconv.ParseFloat(q.Get("lon"), 64)
	if err1 != nil || err2 != nil || math.IsNaN(lat) || math.IsNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 {
		return Params{}, errors.New("lat and lon are required (degrees)")
	}
	unit := q.Get("unit")
	if unit != "f" {
		unit = "c"
	}
	return Params{Lat: lat, Lon: lon, Unit: unit}, nil
}

func (p Params) key() string {
	return fmt.Sprintf("%.2f,%.2f,%s", p.Lat, p.Lon, p.Unit)
}

// Forecast returns the Open-Meteo JSON for p and whether it is a stale copy.
func (s *Service) Forecast(ctx context.Context, p Params) ([]byte, bool, error) {
	return s.cached(ctx, p.key(), func() ([]byte, error) { return s.fetch(ctx, s.base, query, p, true) })
}

// Air returns the current air quality JSON (US / European AQI, PM2.5, PM10).
func (s *Service) Air(ctx context.Context, p Params) ([]byte, bool, error) {
	return s.cached(ctx, "air:"+p.key()[:len(p.key())-2], func() ([]byte, error) { return s.fetch(ctx, s.airURL, airQuery, p, false) })
}

func (s *Service) cached(ctx context.Context, k string, get func() ([]byte, error)) ([]byte, bool, error) {
	s.mu.Lock()
	e, ok := s.cache[k]
	s.mu.Unlock()
	if ok && s.now().Sub(e.at) < fresh {
		return e.body, false, nil
	}
	body, err := get()
	if err != nil {
		if ok && s.now().Sub(e.at) < keepOld {
			return e.body, true, nil
		}
		return nil, false, err
	}
	s.mu.Lock()
	if len(s.cache) >= maxItems {
		for kk, v := range s.cache { // drop the oldest
			if s.now().Sub(v.at) > fresh {
				delete(s.cache, kk)
			}
		}
		if len(s.cache) >= maxItems {
			s.cache = map[string]entry{}
		}
	}
	s.cache[k] = entry{body: body, at: s.now()}
	s.mu.Unlock()
	return body, false, nil
}

func (s *Service) fetch(ctx context.Context, base string, fields url.Values, p Params, units bool) ([]byte, error) {
	q := url.Values{}
	for k, v := range fields {
		q[k] = v
	}
	q.Set("latitude", strconv.FormatFloat(p.Lat, 'f', 4, 64))
	q.Set("longitude", strconv.FormatFloat(p.Lon, 'f', 4, 64))
	if units && p.Unit == "f" {
		q.Set("temperature_unit", "fahrenheit")
		q.Set("wind_speed_unit", "mph")
		q.Set("precipitation_unit", "inch")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	res, err := s.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("weather service unreachable: %w", err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("weather service answered %d", res.StatusCode)
	}
	return body, nil
}

// Search finds places by name (Open-Meteo geocoding) for the Weather app and Settings.
// Answers are cached like forecasts; lang is "vi" or "en".
func (s *Service) Search(ctx context.Context, q, lang string) ([]byte, error) {
	q = strings.TrimSpace(q)
	if utf8.RuneCountInString(q) < 2 || len(q) > 100 {
		return nil, errors.New("query must be 2-100 characters")
	}
	if lang != "vi" {
		lang = "en"
	}
	body, _, err := s.cached(ctx, "geo:"+lang+":"+strings.ToLower(q), func() ([]byte, error) {
		v := url.Values{"name": {q}, "count": {"8"}, "language": {lang}, "format": {"json"}}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.geoURL+"?"+v.Encode(), nil)
		if err != nil {
			return nil, err
		}
		res, err := s.client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("place search unreachable: %w", err)
		}
		defer res.Body.Close()
		b, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		if err != nil {
			return nil, err
		}
		if res.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("place search answered %d", res.StatusCode)
		}
		return b, nil
	})
	return body, err
}
