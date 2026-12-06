package docker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"sync"
	"time"
)

// ContainerStat is one running container's CPU / memory / network use and start time
// (for the CPU / RAM and uptime widgets). Rates are worked out from Home OS's own
// previous sample, so the Docker API is only asked for one-shot stats (no 1 s wait).
type ContainerStat struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	RawName    string    `json:"rawName"`
	Image      string    `json:"image"`
	Hidden     bool      `json:"hidden,omitempty"`
	CPUPercent float64   `json:"cpuPercent"`
	MemBytes   uint64    `json:"memBytes"`
	MemLimit   uint64    `json:"memLimit"`
	MemPercent float64   `json:"memPercent"`
	RxRate     float64   `json:"rxRate"` // bytes / s
	TxRate     float64   `json:"txRate"`
	StartedAt  time.Time `json:"startedAt"`
}

type StatsResult struct {
	At         time.Time       `json:"at"`
	Containers []ContainerStat `json:"containers"`
	Stopped    int             `json:"stopped"`
	Total      int             `json:"total"`
	Warming    bool            `json:"warming,omitempty"` // first sample: CPU / network rates not known yet
}

type rawStats struct {
	CPU struct {
		Usage struct {
			Total  uint64   `json:"total_usage"`
			PerCPU []uint64 `json:"percpu_usage"`
		} `json:"cpu_usage"`
		System uint64 `json:"system_cpu_usage"`
		Online int    `json:"online_cpus"`
	} `json:"cpu_stats"`
	Mem struct {
		Usage uint64            `json:"usage"`
		Limit uint64            `json:"limit"`
		Stats map[string]uint64 `json:"stats"`
	} `json:"memory_stats"`
	Networks map[string]struct {
		Rx uint64 `json:"rx_bytes"`
		Tx uint64 `json:"tx_bytes"`
	} `json:"networks"`
}

type statSample struct {
	at       time.Time
	cpu, sys uint64
	rx, tx   uint64
}

type startCache struct {
	started time.Time
	checked time.Time
}

// StatsCollector keeps the previous sample per container and a short-lived result.
type StatsCollector struct {
	c      *Client
	mu     sync.Mutex
	prev   map[string]statSample
	starts map[string]startCache
	last   *StatsResult
}

func NewStatsCollector(c *Client) *StatsCollector {
	return &StatsCollector{c: c, prev: map[string]statSample{}, starts: map[string]startCache{}}
}

const statsFresh = 8 * time.Second

func (s *StatsCollector) get(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://docker"+path, nil)
	if err != nil {
		return err
	}
	resp, err := s.c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("docker api returned status %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

// memUsed is what `docker stats` shows: usage minus the page cache that can be dropped.
func memUsed(st rawStats) uint64 {
	u := st.Mem.Usage
	for _, k := range []string{"inactive_file", "total_inactive_file"} {
		if v, ok := st.Mem.Stats[k]; ok && v < u {
			return u - v
		}
	}
	if v, ok := st.Mem.Stats["cache"]; ok && v < u {
		return u - v
	}
	return u
}

// Collect returns the stats of the running containers (cached for a few seconds).
func (s *StatsCollector) Collect(ctx context.Context) (*StatsResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.last != nil && time.Since(s.last.At) < statsFresh {
		return s.last, nil
	}
	res, err := s.collect(ctx)
	if err != nil {
		return nil, err
	}
	// First sample of some containers: take a second one a moment later so the
	// widget never starts with 0 % everywhere.
	if res.Warming {
		select {
		case <-ctx.Done():
		case <-time.After(900 * time.Millisecond):
			if again, err := s.collect(ctx); err == nil {
				res = again
			}
		}
	}
	s.last = res
	return res, nil
}

func (s *StatsCollector) collect(ctx context.Context) (*StatsResult, error) {
	list, err := s.c.ListContainers(ctx)
	if err != nil {
		return nil, err
	}
	res := &StatsResult{At: time.Now(), Containers: []ContainerStat{}, Total: len(list)}
	var running []ContainerInfo
	for _, ci := range list {
		if ci.State == "running" {
			running = append(running, ci)
		} else {
			res.Stopped++
		}
	}
	out := make([]ContainerStat, len(running))
	ok := make([]bool, len(running))
	warm := make([]bool, len(running))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)
	var mu sync.Mutex // guards s.prev / s.starts inside the workers
	for i, ci := range running {
		wg.Add(1)
		go func(i int, ci ContainerInfo) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			var st rawStats
			if err := s.get(ctx, "/containers/"+ci.ID+"/stats?stream=false&one-shot=true", &st); err != nil {
				return
			}
			now := time.Now()
			cs := ContainerStat{ID: ci.ID, Name: ci.Name, RawName: ci.RawName, Image: ci.Image, Hidden: ci.Hidden}
			cs.MemBytes = memUsed(st)
			cs.MemLimit = st.Mem.Limit
			if cs.MemLimit > 0 {
				cs.MemPercent = round1(float64(cs.MemBytes) / float64(cs.MemLimit) * 100)
			}
			var rx, tx uint64
			for _, n := range st.Networks {
				rx += n.Rx
				tx += n.Tx
			}
			cur := statSample{at: now, cpu: st.CPU.Usage.Total, sys: st.CPU.System, rx: rx, tx: tx}
			mu.Lock()
			prev, had := s.prev[ci.ID]
			s.prev[ci.ID] = cur
			sc, haveStart := s.starts[ci.ID]
			mu.Unlock()
			if had && cur.sys > prev.sys && cur.cpu >= prev.cpu {
				cpus := st.CPU.Online
				if cpus == 0 {
					cpus = len(st.CPU.Usage.PerCPU)
				}
				if cpus == 0 {
					cpus = 1
				}
				cs.CPUPercent = round1(float64(cur.cpu-prev.cpu) / float64(cur.sys-prev.sys) * float64(cpus) * 100)
			}
			if had {
				if dt := cur.at.Sub(prev.at).Seconds(); dt > 0 {
					if cur.rx >= prev.rx {
						cs.RxRate = round1(float64(cur.rx-prev.rx) / dt)
					}
					if cur.tx >= prev.tx {
						cs.TxRate = round1(float64(cur.tx-prev.tx) / dt)
					}
				}
			} else {
				warm[i] = true
			}
			// Start time: asked again every minute (a restart keeps the container id).
			if !haveStart || now.Sub(sc.checked) > time.Minute {
				var ins struct {
					State struct {
						StartedAt time.Time `json:"StartedAt"`
					} `json:"State"`
				}
				if err := s.get(ctx, "/containers/"+ci.ID+"/json", &ins); err == nil {
					sc = startCache{started: ins.State.StartedAt, checked: now}
					mu.Lock()
					s.starts[ci.ID] = sc
					mu.Unlock()
				}
			}
			cs.StartedAt = sc.started
			out[i] = cs
			ok[i] = true
		}(i, ci)
	}
	wg.Wait()
	alive := map[string]bool{}
	for i := range out {
		if ok[i] {
			res.Containers = append(res.Containers, out[i])
			alive[out[i].ID] = true
			if warm[i] {
				res.Warming = true
			}
		}
	}
	for id := range s.prev {
		if !alive[id] {
			delete(s.prev, id)
			delete(s.starts, id)
		}
	}
	sort.Slice(res.Containers, func(i, j int) bool { return res.Containers[i].CPUPercent > res.Containers[j].CPUPercent })
	return res, nil
}

func round1(v float64) float64 {
	return float64(int64(v*10+0.5)) / 10
}
