package appmanager

import (
	"testing"
	"time"
)

func TestEstimateProgress(t *testing.T) {
	now := time.Now()
	head := "==> Updating Jellyfin (jellyfin)\n==> Compose file: /x\n\n"
	backup := head + "==> Backing up image + docker-compose.yml and config files (/DATA)...\n==> Backup done — archive 2 MB\n\n"
	pull := backup + "$ docker compose pull\n a Pull complete\n b Pull complete\n c Already exists\n"
	up := pull + "\n$ docker compose up -d\n Container jellyfin Recreated\n"
	health := up + "\n==> Checking the new container for 40s...\n"
	cases := []struct {
		log, status, stage string
		min, max           int
		since              time.Time
	}{
		{head, "running", "start", 1, 9, time.Time{}},
		{backup, "running", "backup", 15, 20, time.Time{}},
		{pull, "running", "pull", 28, 40, time.Time{}},
		{up, "running", "recreate", 60, 60, time.Time{}},
		{health, "running", "health", 70, 72, now},
		{health, "running", "health", 82, 82, now.Add(-20 * time.Second)},
		{health, "running", "health", 94, 94, now.Add(-5 * time.Minute)},
		{health + "\n==> New version is unhealthy. Rolling back to the previous version (app data is kept)...\n", "running", "rollback", 85, 99, now},
		{health + "\n==> Rolling back\n↩️ Rolled back\n", "failed", "rollback", 85, 99, now},
		{health + "==> Refreshing update status...\n", "running", "finish", 97, 97, now},
		{head + "==> Detected self-update for AppManager Pro.\n==> Helper launched! AppManager Pro restarts\n", "success", "done", 100, 100, time.Time{}},
		{head + "[ERROR] docker compose pull failed", "failed", "failed", 1, 99, time.Time{}},
	}
	for i, c := range cases {
		p := EstimateProgress(c.log, c.status, c.since, now)
		if p.Stage != c.stage || p.Percent < c.min || p.Percent > c.max {
			t.Errorf("case %d: got %+v, want %s %d–%d", i, p, c.stage, c.min, c.max)
		}
	}
}
