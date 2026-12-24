package monitor

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/boystyle2010/home-os/internal/safeurl"
	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/system"
)

func init() { safeurl.AllowLoopbackForTest() }

type harness struct {
	m       *Monitor
	targets []Target
	metrics system.Metrics
	notify  serverconf.Notify
	mu      sync.Mutex
	sent    []string
}

func newHarness() *harness {
	h := &harness{notify: serverconf.Notify{Enabled: true, DeviceKey: "k", AppDown: true, ContainerDown: true, DiskPercent: 90}}
	h.m = New(func(context.Context) []Target { return h.targets }, func() system.Metrics { return h.metrics }, func() serverconf.Notify { return h.notify })
	h.m.sendFn = func(_ serverconf.Notify, title, _ string) error {
		h.mu.Lock()
		h.sent = append(h.sent, title)
		h.mu.Unlock()
		return nil
	}
	return h
}

func TestAppDownNeedsTwoFailuresAndNotifiesOnce(t *testing.T) {
	up := true
	app := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !up {
			w.WriteHeader(503)
			return
		}
		w.WriteHeader(401) // auth-protected apps still count as up
	}))
	defer app.Close()
	h := newHarness()
	h.targets = []Target{{ID: "a", Name: "Beszel", URL: app.URL}}
	ctx := context.Background()

	h.m.Tick(ctx)
	if s := h.m.Statuses()["a"]; s.Status != "up" || s.Code != 401 {
		t.Fatalf("expected up, got %+v", s)
	}
	up = false
	h.m.Tick(ctx)
	if h.m.Statuses()["a"].Status != "up" {
		t.Fatal("one failure must not flip to down")
	}
	h.m.Tick(ctx)
	h.m.Tick(ctx)
	if h.m.Statuses()["a"].Status != "down" {
		t.Fatal("should be down after repeated failures")
	}
	if len(h.sent) != 1 || !strings.Contains(h.sent[0], "Beszel") {
		t.Fatalf("expected exactly one alert, got %v", h.sent)
	}
	up = true
	h.m.Tick(ctx)
	if len(h.sent) != 2 || !strings.Contains(h.sent[1], "trở lại") {
		t.Fatalf("expected recovery alert, got %v", h.sent)
	}
}

func TestFirstFailureIsDownWithoutAlert(t *testing.T) {
	h := newHarness()
	h.targets = []Target{{ID: "x", Name: "Dead", URL: "http://127.0.0.1:1"}}
	h.m.Tick(context.Background())
	if s := h.m.Statuses()["x"]; s.Status != "down" || s.Error == "" {
		t.Fatalf("got %+v", s)
	}
	if len(h.sent) != 0 {
		t.Fatalf("no alert expected on first observation: %v", h.sent)
	}
}

func TestContainerStoppedAndDiskThreshold(t *testing.T) {
	h := newHarness()
	h.targets = []Target{{ID: "c", Name: "Jellyfin", ContainerID: "x", State: "running"}}
	h.metrics = system.Metrics{DiskPercent: 50}
	ctx := context.Background()
	h.m.Tick(ctx)
	h.targets[0].State = "exited"
	h.metrics.DiskPercent = 93
	h.m.Tick(ctx)
	h.m.Tick(ctx) // disk still high: no repeat
	got := strings.Join(h.sent, ",")
	if !strings.Contains(got, "Jellyfin đã dừng") || strings.Count(got, "Ổ đĩa") != 1 {
		t.Fatalf("alerts: %v", h.sent)
	}
	if len(h.m.History(0)) != 3 {
		t.Fatalf("history samples: %d", len(h.m.History(0)))
	}
}

func TestDisabledSendsNothing(t *testing.T) {
	h := newHarness()
	h.notify.Enabled = false
	h.targets = []Target{{ID: "c", Name: "X", ContainerID: "x", State: "running"}}
	h.m.Tick(context.Background())
	h.targets[0].State = "exited"
	h.m.Tick(context.Background())
	if len(h.sent) != 0 {
		t.Fatalf("sent while disabled: %v", h.sent)
	}
}

func TestSendBarkPayload(t *testing.T) {
	var got map[string]string
	bark := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/push" {
			t.Errorf("path %s", r.URL.Path)
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"code":200,"message":"success"}`))
	}))
	defer bark.Close()
	m := New(nil, nil, nil)
	if err := m.SendTest(serverconf.Notify{BarkServer: bark.URL, DeviceKey: "dev123"}); err != nil {
		t.Fatal(err)
	}
	if got["device_key"] != "dev123" || got["group"] != "Home OS" {
		t.Fatalf("payload %v", got)
	}
}

func TestAlarmPayload(t *testing.T) {
	var got map[string]string
	bark := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = w.Write([]byte(`{"code":200,"message":"success"}`))
	}))
	defer bark.Close()
	n := serverconf.Notify{Enabled: true, BarkServer: bark.URL, DeviceKey: "dev123", Timers: true}
	m := New(nil, nil, func() serverconf.Notify { return n })
	if sent, err := m.Alarm("Hết giờ!", "Trà"); err != nil || !sent {
		t.Fatalf("sent=%v err=%v", sent, err)
	}
	if got["sound"] != "alarm" || got["call"] != "1" || got["level"] != "timeSensitive" || got["title"] != "Hết giờ!" {
		t.Fatalf("payload %v", got)
	}
	got = nil
	n.Timers = false
	if sent, _ := m.Alarm("x", "y"); sent || got != nil {
		t.Fatal("alarm sent with timer alerts off")
	}
	n.Events = true
	if sent, err := m.Remind("Họp", "09:00"); err != nil || !sent || got["level"] != "timeSensitive" || got["group"] != "Calendar" || got["call"] != "" {
		t.Fatalf("remind sent=%v err=%v payload %v", sent, err, got)
	}
	got = nil
	n.Events = false
	if sent, _ := m.Remind("x", "y"); sent || got != nil {
		t.Fatal("reminder sent with event reminders off")
	}
}
