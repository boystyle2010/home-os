package system

import (
	"bufio"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Network throughput and uptime for the Network / Uptime widgets.
//
// Inside a container /proc/net/dev only shows the container's own network. When the
// host's /proc is mounted (HOST_PROC, default /host/proc: `- /proc:/host/proc:ro`), the
// host's interfaces are read through its PID 1 instead; with `network_mode: host` the
// container's own view already is the host's.

type NetPoint struct {
	T  int64   `json:"t"`  // unix seconds
	Rx float64 `json:"rx"` // bytes / s
	Tx float64 `json:"tx"`
}

type NetStatus struct {
	Scope      string     `json:"scope"` // "host" | "container"
	Interfaces []string   `json:"interfaces"`
	RxRate     float64    `json:"rxRate"`
	TxRate     float64    `json:"txRate"`
	RxTotal    uint64     `json:"rxTotal"`
	TxTotal    uint64     `json:"txTotal"`
	History    []NetPoint `json:"history"`
}

type netSample struct {
	at     time.Time
	rx, tx uint64
}

type NetMeter struct {
	mu      sync.Mutex
	path    string
	scope   string
	prev    *netSample
	history []NetPoint
	last    *NetStatus
}

func hostProc() string {
	if p := os.Getenv("HOST_PROC"); p != "" {
		return p
	}
	return "/host/proc"
}

func NewNetMeter() *NetMeter {
	m := &NetMeter{path: "/proc/net/dev", scope: "container"}
	if p := hostProc() + "/1/net/dev"; fileExists(p) {
		m.path, m.scope = p, "host"
	} else if sameNetNS() {
		m.scope = "host"
	}
	return m
}

func fileExists(p string) bool {
	_, err := os.Stat(p)
	return err == nil
}

// sameNetNS: Home OS runs outside a container (or the container shares the host's
// network: then the default bridge interface docker0 is visible).
func sameNetNS() bool {
	if !fileExists("/.dockerenv") {
		return true
	}
	return fileExists("/sys/class/net/docker0")
}

// Virtual / tunnel interfaces are left out: their traffic is also counted on the real one.
func skipIface(name string) bool {
	if name == "lo" {
		return true
	}
	for _, p := range []string{"veth", "docker", "br-", "virbr", "vnet", "tap", "cni", "flannel", "cali", "kube", "ifb", "tailscale", "wg", "tun", "zt"} {
		if strings.HasPrefix(name, p) {
			return true
		}
	}
	return false
}

// ParseNetDev sums the received / sent bytes of the real interfaces in a /proc/net/dev file.
func ParseNetDev(data string) (rx, tx uint64, names []string) {
	sc := bufio.NewScanner(strings.NewReader(data))
	for sc.Scan() {
		line := sc.Text()
		i := strings.Index(line, ":")
		if i < 0 {
			continue
		}
		name := strings.TrimSpace(line[:i])
		f := strings.Fields(line[i+1:])
		if len(f) < 9 || skipIface(name) {
			continue
		}
		r, err1 := strconv.ParseUint(f[0], 10, 64)
		t, err2 := strconv.ParseUint(f[8], 10, 64)
		if err1 != nil || err2 != nil {
			continue
		}
		rx += r
		tx += t
		names = append(names, name)
	}
	return rx, tx, names
}

const netHistory = 40

// Read samples the counters (at most once a second) and returns rates + recent history.
func (m *NetMeter) Read() NetStatus {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	if m.last != nil && m.prev != nil && now.Sub(m.prev.at) < time.Second {
		return *m.last
	}
	data, err := os.ReadFile(m.path)
	if err != nil {
		return NetStatus{Scope: m.scope, History: []NetPoint{}}
	}
	rx, tx, names := ParseNetDev(string(data))
	st := NetStatus{Scope: m.scope, Interfaces: names, RxTotal: rx, TxTotal: tx}
	if m.prev != nil {
		dt := now.Sub(m.prev.at).Seconds()
		if dt > 0 && rx >= m.prev.rx && tx >= m.prev.tx {
			st.RxRate = round1(float64(rx-m.prev.rx) / dt)
			st.TxRate = round1(float64(tx-m.prev.tx) / dt)
			// A long gap (no one watching) is not a point on the graph.
			if dt < 120 {
				m.history = append(m.history, NetPoint{T: now.Unix(), Rx: st.RxRate, Tx: st.TxRate})
				if len(m.history) > netHistory {
					m.history = m.history[len(m.history)-netHistory:]
				}
			} else {
				m.history = nil
			}
		}
	}
	m.prev = &netSample{at: now, rx: rx, tx: tx}
	st.History = append([]NetPoint{}, m.history...)
	m.last = &st
	return st
}

// Uptime of the server (the kernel's, the same inside a container) and of Home OS.
type Uptime struct {
	HostSeconds   float64 `json:"hostSeconds"`
	HomeOSSeconds float64 `json:"homeOsSeconds"`
	Load1         float64 `json:"load1"`
}

var started = time.Now()

func ReadUptime() Uptime {
	u := Uptime{HomeOSSeconds: time.Since(started).Seconds()}
	if data, err := os.ReadFile("/proc/uptime"); err == nil {
		if f := strings.Fields(string(data)); len(f) > 0 {
			u.HostSeconds, _ = strconv.ParseFloat(f[0], 64)
		}
	}
	if data, err := os.ReadFile("/proc/loadavg"); err == nil {
		if f := strings.Fields(string(data)); len(f) > 0 {
			u.Load1, _ = strconv.ParseFloat(f[0], 64)
		}
	}
	return u
}
