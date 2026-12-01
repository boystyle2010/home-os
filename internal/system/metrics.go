package system

import (
	"os"
	"strconv"
	"strings"
	"sync"
	"syscall"
)

type Metrics struct {
	CPUPercent  float64 `json:"cpuPercent"`
	RAMPercent  float64 `json:"ramPercent"`
	RAMUsedGB   float64 `json:"ramUsedGb"`
	RAMTotalGB  float64 `json:"ramTotalGb"`
	DiskPercent float64 `json:"diskPercent"`
	DiskUsedGB  float64 `json:"diskUsedGb"`
	DiskTotalGB float64 `json:"diskTotalGb"`
	TempC       float64 `json:"tempC"`
}

type Collector struct {
	mu        sync.Mutex
	prevTotal uint64
	prevIdle  uint64
}

func NewCollector() *Collector {
	c := &Collector{}
	c.prevTotal, c.prevIdle = readCPUStat()
	return c
}

func (c *Collector) Read() Metrics {
	cpuPct := c.calcCPU()
	ramPct, ramUsed, ramTotal := readMemory()
	diskPct, diskUsed, diskTotal := readDisk("/")
	temp := readTemp()

	return Metrics{
		CPUPercent:  round1(cpuPct),
		RAMPercent:  round1(ramPct),
		RAMUsedGB:   round1(ramUsed),
		RAMTotalGB:  round1(ramTotal),
		DiskPercent: round1(diskPct),
		DiskUsedGB:  round1(diskUsed),
		DiskTotalGB: round1(diskTotal),
		TempC:       round1(temp),
	}
}

func (c *Collector) calcCPU() float64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	total, idle := readCPUStat()
	if total == 0 || total <= c.prevTotal {
		return 0
	}
	diffTotal := float64(total - c.prevTotal)
	diffIdle := float64(idle - c.prevIdle)
	c.prevTotal, c.prevIdle = total, idle
	if diffTotal <= 0 {
		return 0
	}
	return (1.0 - diffIdle/diffTotal) * 100.0
}

func readCPUStat() (uint64, uint64) {
	data, err := os.ReadFile("/proc/stat")
	if err != nil {
		return 0, 0
	}
	lines := strings.Split(string(data), "\n")
	if len(lines) == 0 {
		return 0, 0
	}
	fields := strings.Fields(lines[0])
	if len(fields) < 5 || fields[0] != "cpu" {
		return 0, 0
	}
	var total, idle uint64
	for i := 1; i < len(fields); i++ {
		v, err := strconv.ParseUint(fields[i], 10, 64)
		if err != nil {
			continue
		}
		total += v
		if i == 4 || i == 5 { // idle + iowait
			idle += v
		}
	}
	return total, idle
}

func readMemory() (float64, float64, float64) {
	data, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0, 0, 0
	}
	var totalKB, availKB uint64
	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		switch fields[0] {
		case "MemTotal:":
			totalKB, _ = strconv.ParseUint(fields[1], 10, 64)
		case "MemAvailable:":
			availKB, _ = strconv.ParseUint(fields[1], 10, 64)
		}
	}
	if totalKB == 0 {
		return 0, 0, 0
	}
	usedKB := totalKB - availKB
	pct := (float64(usedKB) / float64(totalKB)) * 100.0
	return pct, float64(usedKB) / 1048576.0, float64(totalKB) / 1048576.0
}

func readDisk(path string) (float64, float64, float64) {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(path, &stat); err != nil {
		return 0, 0, 0
	}
	total := uint64(stat.Blocks) * uint64(stat.Bsize)
	free := uint64(stat.Bavail) * uint64(stat.Bsize)
	if total == 0 {
		return 0, 0, 0
	}
	used := total - free
	pct := (float64(used) / float64(total)) * 100.0
	const gb = 1024 * 1024 * 1024
	return pct, float64(used) / gb, float64(total) / gb
}

func readTemp() float64 {
	paths := []string{
		"/sys/class/thermal/thermal_zone0/temp",
		"/sys/class/thermal/thermal_zone1/temp",
	}
	for _, p := range paths {
		raw, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		v, err := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64)
		if err == nil && v > 0 {
			if v > 1000 {
				return v / 1000.0
			}
			return v
		}
	}
	return 0
}

func round1(v float64) float64 {
	return float64(int(v*10+0.5)) / 10
}
