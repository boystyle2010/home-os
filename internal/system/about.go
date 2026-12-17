package system

import (
	"os"
	"runtime"
	"strings"
)

// About describes the running Home OS process and the machine it runs on
// (Settings → About).
type About struct {
	GoVersion     string  `json:"goVersion"`
	OS            string  `json:"os"`
	Arch          string  `json:"arch"`
	CPUs          int     `json:"cpus"`
	Kernel        string  `json:"kernel"`
	Hostname      string  `json:"hostname"`
	HostSeconds   float64 `json:"hostSeconds"`
	HomeOSSeconds float64 `json:"homeOsSeconds"`
	StartedAt     string  `json:"startedAt"`
}

func ReadAbout() About {
	up := ReadUptime()
	a := About{
		GoVersion:     strings.TrimPrefix(runtime.Version(), "go"),
		OS:            runtime.GOOS,
		Arch:          runtime.GOARCH,
		CPUs:          runtime.NumCPU(),
		HostSeconds:   up.HostSeconds,
		HomeOSSeconds: up.HomeOSSeconds,
		StartedAt:     started.UTC().Format("2006-01-02T15:04:05Z"),
	}
	if data, err := os.ReadFile("/proc/sys/kernel/osrelease"); err == nil {
		a.Kernel = strings.TrimSpace(string(data))
	}
	a.Hostname, _ = os.Hostname()
	return a
}
