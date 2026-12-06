package appmanager

import (
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Progress of an AppManager update job, worked out from its log so the browser can show a
// progress bar (AppManager's job API only has running / success / failed). AppManager keeps
// its own safety steps — backup, health check, automatic rollback — and logs each one:
//
//	==> Backing up image + docker-compose.yml and config files ...   → backup
//	$ docker compose pull / docker pull ... (one line per layer)      → pull
//	$ docker compose up / ==> Creating / ==> Stopping ...             → recreate
//	==> Checking the new container for 30s...                         → health (timed)
//	==> New version is unhealthy. Rolling back ...                    → rollback
//	==> Helper launched! AppManager Pro restarts ...                  → self (AppManager itself)
//	==> Refreshing update status...                                   → finish
type JobProgress struct {
	Stage   string `json:"stage"`
	Percent int    `json:"percent"`
}

var reWindow = regexp.MustCompile(`for (\d+)s`)

type progressTracker struct {
	mu     sync.Mutex
	health map[string]time.Time // job id → when the health check was first seen
}

func (p *progressTracker) healthStart(id string, now time.Time) time.Time {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.health == nil {
		p.health = map[string]time.Time{}
	}
	if t, ok := p.health[id]; ok {
		return t
	}
	for k, t := range p.health { // forget old jobs
		if now.Sub(t) > time.Hour {
			delete(p.health, k)
		}
	}
	p.health[id] = now
	return now
}

// EstimateProgress reads an update log. healthSince is when the health check started
// (zero = use now); it returns the stage and a percentage that only grows.
func EstimateProgress(log, status string, healthSince, now time.Time) JobProgress {
	if status == "success" {
		return JobProgress{"done", 100}
	}
	last := func(sub string) int { return strings.LastIndex(log, sub) }
	stage, pct := "start", 4
	if last("Backing up") >= 0 {
		stage, pct = "backup", 10
		if strings.Contains(log[last("Backing up"):], "archive") {
			pct = 18
		}
	}
	pullAt := -1
	for _, k := range []string{"$ docker compose pull", "$ docker pull", "docker-compose pull", "Pulling "} {
		if i := last(k); i > pullAt {
			pullAt = i
		}
	}
	if pullAt >= 0 {
		layers := 0
		for _, k := range []string{"Pull complete", "Pulled", "Already exists", "Download complete"} {
			layers += strings.Count(log[pullAt:], k)
		}
		stage, pct = "pull", 22+min(33, layers*3)
	}
	for _, k := range []string{"$ docker compose up", "==> Creating ", "==> Stopping ", "Recreat"} {
		if i := last(k); i >= 0 && i > pullAt {
			stage, pct = "recreate", 60
			break
		}
	}
	if i := last("Checking the new container"); i >= 0 {
		window := 30
		if m := reWindow.FindStringSubmatch(log[i:min(len(log), i+120)]); m != nil {
			if n, err := strconv.Atoi(m[1]); err == nil && n > 0 {
				window = n
			}
		}
		if healthSince.IsZero() {
			healthSince = now
		}
		frac := now.Sub(healthSince).Seconds() / float64(window)
		stage, pct = "health", 70+int(min(1, frac)*24)
	}
	if last("Helper launched") >= 0 {
		stage, pct = "self", 55
	}
	if last("Rolling back") >= 0 || last("Rolled back") >= 0 {
		stage, pct = "rollback", max(pct, 85)
	}
	if last("Refreshing update status") >= 0 && stage != "rollback" {
		stage, pct = "finish", 97
	}
	if status == "failed" {
		if stage != "rollback" {
			stage = "failed"
		}
	}
	return JobProgress{stage, pct}
}
