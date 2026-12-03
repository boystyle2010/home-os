// Package monitor runs Home OS' background checks: it probes every app's
// address, keeps 24 h of server metrics, and sends Bark notifications when
// something changes (container stopped, app down, disk full, hot CPU).
package monitor

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/system"
)

const (
	checkEvery     = time.Minute
	historyLen     = 24 * 60 // one sample per minute
	probeTimeout   = 6 * time.Second
	alertCooldown  = 6 * time.Hour
	downConfirmRun = 2 // consecutive failed probes before an app counts as down
)

type Target struct {
	ID          string
	Name        string
	URL         string
	State       string // docker state, "" for non-container apps
	ContainerID string
}

type AppStatus struct {
	Status    string `json:"status"` // up | down | unknown
	LatencyMs int64  `json:"latencyMs,omitempty"`
	Code      int    `json:"code,omitempty"`
	Error     string `json:"error,omitempty"`
	CheckedAt int64  `json:"checkedAt"`
	failures  int
}

type Sample struct {
	T    int64   `json:"t"`
	CPU  float64 `json:"cpu"`
	RAM  float64 `json:"ram"`
	Disk float64 `json:"disk"`
	Temp float64 `json:"temp"`
}

type Monitor struct {
	targets func(context.Context) []Target
	metrics func() system.Metrics
	notify  func() serverconf.Notify
	client  *http.Client

	mu         sync.RWMutex
	status     map[string]*AppStatus
	states     map[string]string // last docker state per app
	history    []Sample
	alertedAt  map[string]time.Time
	alertState map[string]bool // alert currently active (to send "recovered")
	sendFn     func(n serverconf.Notify, title, body string) error
	alarmFn    func(n serverconf.Notify, title, body string) error
}

func New(targets func(context.Context) []Target, metrics func() system.Metrics, notify func() serverconf.Notify) *Monitor {
	m := &Monitor{
		targets: targets,
		metrics: metrics,
		notify:  notify,
		client: &http.Client{
			Timeout: probeTimeout,
			Transport: &http.Transport{
				TLSClientConfig:   &tls.Config{InsecureSkipVerify: true},
				DisableKeepAlives: true,
			},
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
		status:     map[string]*AppStatus{},
		states:     map[string]string{},
		alertedAt:  map[string]time.Time{},
		alertState: map[string]bool{},
	}
	m.sendFn = func(n serverconf.Notify, title, body string) error { return m.sendBark(n, title, body, nil) }
	m.alarmFn = func(n serverconf.Notify, title, body string) error {
		// Ring like an alarm: the "alarm" sound repeated for 30 s (call=1), shown
		// even in Focus modes (timeSensitive).
		return m.sendBark(n, title, body, map[string]string{"sound": "alarm", "call": "1", "level": "timeSensitive"})
	}
	return m
}

// Run checks once shortly after start, then every minute, until ctx ends.
func (m *Monitor) Run(ctx context.Context) {
	timer := time.NewTimer(5 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			m.Tick(ctx)
			timer.Reset(checkEvery)
		}
	}
}

// Tick performs one round of checks.
func (m *Monitor) Tick(ctx context.Context) {
	m.sample()
	targets := m.targets(ctx)
	var wg sync.WaitGroup
	results := make([]AppStatus, len(targets))
	for i, t := range targets {
		wg.Add(1)
		go func(i int, t Target) {
			defer wg.Done()
			results[i] = m.probe(ctx, t.URL)
		}(i, t)
	}
	wg.Wait()

	n := m.notify()
	var alerts []string
	m.mu.Lock()
	seen := map[string]bool{}
	for i, t := range targets {
		seen[t.ID] = true
		res := results[i]
		prev := m.status[t.ID]
		if prev == nil {
			prev = &AppStatus{Status: "unknown"}
		}
		if res.Status == "down" {
			res.failures = prev.failures + 1
			if res.failures < downConfirmRun && prev.Status == "up" {
				// A single failed probe of a healthy app is not enough to call it
				// down: keep the last good reading.
				kept := *prev
				kept.failures = res.failures
				kept.CheckedAt = res.CheckedAt
				res = kept
			}
		}
		if t.URL == "" {
			res = AppStatus{Status: "unknown", CheckedAt: time.Now().Unix()}
		}
		// Transitions (never on the first observation, to avoid start-up noise).
		if prev.Status != "unknown" && prev.Status != res.Status && n.AppDown && t.State != "exited" {
			if res.Status == "down" {
				alerts = append(alerts, fmt.Sprintf("app:%s|%s không phản hồi|%s (%s) không phản hồi: %s", t.ID, t.Name, t.Name, t.URL, res.Error))
			} else if res.Status == "up" && prev.Status == "down" {
				alerts = append(alerts, fmt.Sprintf("app:%s:ok|%s hoạt động trở lại|%s đã phản hồi trở lại (%d ms).", t.ID, t.Name, t.Name, res.LatencyMs))
			}
		}
		if t.ContainerID != "" {
			old, known := m.states[t.ID]
			if known && old != t.State && n.ContainerDown {
				if t.State == "exited" || t.State == "dead" {
					alerts = append(alerts, fmt.Sprintf("ct:%s|Container %s đã dừng|Container của %s chuyển sang trạng thái %s.", t.ID, t.Name, t.Name, t.State))
				} else if t.State == "running" && (old == "exited" || old == "dead") {
					alerts = append(alerts, fmt.Sprintf("ct:%s:ok|Container %s chạy lại|%s đang chạy trở lại.", t.ID, t.Name, t.Name))
				}
			}
			m.states[t.ID] = t.State
		}
		r := res
		m.status[t.ID] = &r
	}
	for id := range m.status {
		if !seen[id] {
			delete(m.status, id)
			delete(m.states, id)
		}
	}
	m.mu.Unlock()

	alerts = append(alerts, m.thresholdAlerts(n)...)
	if !n.Enabled || n.DeviceKey == "" {
		return
	}
	for _, a := range alerts {
		parts := strings.SplitN(a, "|", 3)
		if len(parts) != 3 || !m.allow(parts[0]) {
			continue
		}
		if err := m.sendFn(n, parts[1], parts[2]); err != nil {
			log.Printf("notify: %v", err)
		}
	}
}

func (m *Monitor) probe(ctx context.Context, url string) AppStatus {
	now := time.Now()
	st := AppStatus{CheckedAt: now.Unix()}
	if url == "" {
		st.Status = "unknown"
		return st
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		st.Status, st.Error = "down", "invalid address"
		return st
	}
	req.Header.Set("User-Agent", "HomeOS-healthcheck")
	resp, err := m.client.Do(req)
	st.LatencyMs = time.Since(now).Milliseconds()
	if err != nil {
		st.Status, st.Error = "down", shortErr(err)
		return st
	}
	_, _ = io.CopyN(io.Discard, resp.Body, 4096)
	resp.Body.Close()
	st.Code = resp.StatusCode
	// Any HTTP answer below 500 (incl. 401/403/404) means the app is reachable.
	if resp.StatusCode >= 500 {
		st.Status, st.Error = "down", fmt.Sprintf("HTTP %d", resp.StatusCode)
	} else {
		st.Status = "up"
	}
	return st
}

func shortErr(err error) string {
	msg := err.Error()
	switch {
	case errors.Is(err, context.DeadlineExceeded) || strings.Contains(msg, "Client.Timeout"):
		return "timeout"
	case strings.Contains(msg, "connection refused"):
		return "connection refused"
	case strings.Contains(msg, "no route to host"):
		return "no route to host"
	case strings.Contains(msg, "no such host"):
		return "unknown host"
	}
	if i := strings.LastIndex(msg, ": "); i >= 0 {
		return msg[i+2:]
	}
	return msg
}

func (m *Monitor) sample() {
	mt := m.metrics()
	m.mu.Lock()
	m.history = append(m.history, Sample{
		T:    time.Now().Unix(),
		CPU:  round1(mt.CPUPercent),
		RAM:  round1(mt.RAMPercent),
		Disk: round1(mt.DiskPercent),
		Temp: round1(mt.TempC),
	})
	if len(m.history) > historyLen {
		m.history = m.history[len(m.history)-historyLen:]
	}
	m.mu.Unlock()
}

func round1(v float64) float64 { return float64(int64(v*10+0.5)) / 10 }

func (m *Monitor) thresholdAlerts(n serverconf.Notify) []string {
	m.mu.RLock()
	var last Sample
	if len(m.history) > 0 {
		last = m.history[len(m.history)-1]
	}
	m.mu.RUnlock()
	var out []string
	check := func(key string, value float64, limit int, title, body string) {
		if limit <= 0 {
			return
		}
		m.mu.Lock()
		active := m.alertState[key]
		switch {
		case value >= float64(limit) && !active:
			m.alertState[key] = true
			out = append(out, key+"|"+title+"|"+body)
		case value < float64(limit)-5 && active:
			m.alertState[key] = false // hysteresis: re-arm once clearly below
		}
		m.mu.Unlock()
	}
	check("disk", last.Disk, n.DiskPercent, "Ổ đĩa sắp đầy", fmt.Sprintf("Ổ đĩa máy chủ đã dùng %.0f%% (ngưỡng %d%%).", last.Disk, n.DiskPercent))
	if last.Temp > 0 {
		check("temp", last.Temp, n.TempC, "Máy chủ đang nóng", fmt.Sprintf("Nhiệt độ CPU %.0f°C (ngưỡng %d°C).", last.Temp, n.TempC))
	}
	return out
}

// allow rate-limits identical alerts.
func (m *Monitor) allow(key string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if t, ok := m.alertedAt[key]; ok && time.Since(t) < alertCooldown && !strings.HasSuffix(key, ":ok") {
		return false
	}
	m.alertedAt[key] = time.Now()
	return true
}

// Statuses returns a copy of the latest per-app health.
func (m *Monitor) Statuses() map[string]AppStatus {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make(map[string]AppStatus, len(m.status))
	for k, v := range m.status {
		out[k] = *v
	}
	return out
}

// History returns samples newer than since (unix seconds).
func (m *Monitor) History(since int64) []Sample {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]Sample, 0, len(m.history))
	for _, s := range m.history {
		if s.T >= since {
			out = append(out, s)
		}
	}
	return out
}

// SendTest sends a test notification with the given (possibly unsaved) settings.
func (m *Monitor) SendTest(n serverconf.Notify) error {
	if strings.TrimSpace(n.DeviceKey) == "" {
		return errors.New("enter your Bark device key first")
	}
	if strings.TrimSpace(n.BarkServer) == "" {
		n.BarkServer = "https://api.day.app"
	}
	return m.sendFn(n, "Home OS", "Thông báo thử — Home OS đã kết nối với Bark. 🎉")
}

// Alarm sends a ringing Bark notification (used when a Clock timer ends). It does
// nothing and returns false when notifications or timer alerts are off.
func (m *Monitor) Alarm(title, body string) (bool, error) {
	n := m.notify()
	if !n.Enabled || !n.Timers || strings.TrimSpace(n.DeviceKey) == "" {
		return false, nil
	}
	if strings.TrimSpace(n.BarkServer) == "" {
		n.BarkServer = "https://api.day.app"
	}
	return true, m.alarmFn(n, title, body)
}

// Remind sends a Calendar event reminder through Bark (time-sensitive, so it
// shows through Focus); false when event reminders or Bark are off.
func (m *Monitor) Remind(title, body string) (bool, error) {
	n := m.notify()
	if !n.Enabled || !n.Events || strings.TrimSpace(n.DeviceKey) == "" {
		return false, nil
	}
	if strings.TrimSpace(n.BarkServer) == "" {
		n.BarkServer = "https://api.day.app"
	}
	return true, m.sendBark(n, title, body, map[string]string{"level": "timeSensitive", "sound": "bell", "group": "Calendar"})
}

func (m *Monitor) sendBark(n serverconf.Notify, title, body string, extra map[string]string) error {
	fields := map[string]string{
		"device_key": n.DeviceKey,
		"title":      title,
		"body":       body,
		"group":      "Home OS",
	}
	for k, v := range extra {
		fields[k] = v
	}
	payload, _ := json.Marshal(fields)
	url := strings.TrimRight(n.BarkServer, "/") + "/push"
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	client := &http.Client{Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("bark: %w", err)
	}
	defer resp.Body.Close()
	var res struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	}
	_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&res)
	if resp.StatusCode != http.StatusOK || (res.Code != 0 && res.Code != 200) {
		if res.Message != "" {
			return fmt.Errorf("bark: %s", res.Message)
		}
		return fmt.Errorf("bark: HTTP %d", resp.StatusCode)
	}
	return nil
}
