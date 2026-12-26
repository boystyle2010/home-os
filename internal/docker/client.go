package docker

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

type Client struct {
	socketPath string
	lanMu      sync.RWMutex
	lanIP      string
	httpClient *http.Client
}

type ContainerInfo struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	RawName     string            `json:"rawName"`
	Image       string            `json:"image"`
	State       string            `json:"state"`
	Status      string            `json:"status"`
	PublicPort  int               `json:"publicPort"`
	LocalURL    string            `json:"localUrl"`
	TunnelURL   string            `json:"tunnelUrl,omitempty"`
	GroupName   string            `json:"groupName"`
	Icon        string            `json:"icon"`
	OpenMode    string            `json:"openMode"`
	AutoEnabled bool              `json:"autoEnabled"`
	Hidden      bool              `json:"hidden,omitempty"`
	Labels      map[string]string `json:"labels,omitempty"`
}

type rawContainer struct {
	ID     string            `json:"Id"`
	Names  []string          `json:"Names"`
	Image  string            `json:"Image"`
	State  string            `json:"State"`
	Status string            `json:"Status"`
	Ports  []rawPort         `json:"Ports"`
	Labels map[string]string `json:"Labels"`
}

type rawPort struct {
	IP          string `json:"IP"`
	PrivatePort int    `json:"PrivatePort"`
	PublicPort  int    `json:"PublicPort"`
	Type        string `json:"Type"`
}

func NewClient(socketPath, lanIP string) *Client {
	network, addr := "unix", socketPath
	if strings.HasPrefix(socketPath, "tcp://") {
		network, addr = "tcp", strings.TrimPrefix(socketPath, "tcp://")
	}
	transport := &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, network, addr)
		},
	}
	return &Client{
		socketPath: socketPath,
		lanIP:      lanIP,
		httpClient: &http.Client{
			Transport: transport,
			Timeout:   5 * time.Second,
		},
	}
}

// SetLanIP changes the address used to build URLs of discovered containers.
func (c *Client) SetLanIP(ip string) {
	c.lanMu.Lock()
	c.lanIP = ip
	c.lanMu.Unlock()
}

func (c *Client) LanIP() string {
	c.lanMu.RLock()
	defer c.lanMu.RUnlock()
	return c.lanIP
}

func (c *Client) Available() bool {
	if strings.HasPrefix(c.socketPath, "tcp://") {
		conn, err := net.DialTimeout("tcp", strings.TrimPrefix(c.socketPath, "tcp://"), 400*time.Millisecond)
		if err != nil {
			return false
		}
		conn.Close()
		return true
	}
	_, err := os.Stat(c.socketPath)
	return err == nil
}

func (c *Client) ListContainers(ctx context.Context) ([]ContainerInfo, error) {
	if !c.Available() {
		return []ContainerInfo{}, nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://docker/containers/json?all=true", nil)
	if err != nil {
		return nil, err
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("docker socket request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("docker api returned status %d", resp.StatusCode)
	}

	var raw []rawContainer
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode docker containers: %w", err)
	}

	results := make([]ContainerInfo, 0, len(raw))
	for _, item := range raw {
		name := "container"
		if len(item.Names) > 0 {
			name = strings.TrimPrefix(item.Names[0], "/")
		}

		// Tìm cổng TCP public đầu tiên
		publicPort := 0
		for _, p := range item.Ports {
			if p.PublicPort > 0 && (p.Type == "" || p.Type == "tcp") {
				publicPort = p.PublicPort
				break
			}
		}

		labels := item.Labels
		if labels == nil {
			labels = map[string]string{}
		}

		displayName := labels["homeos.name"]
		if displayName == "" {
			displayName = prettifyName(name)
		}

		group := labels["homeos.group"]
		if group == "" {
			group = guessGroup(name, item.Image)
		}

		icon := labels["homeos.icon"]
		if icon == "" {
			icon = guessIcon(name, item.Image)
		}

		localURL := labelURL(labels, "homeos.url.local")
		if localURL == "" && publicPort > 0 {
			localURL = fmt.Sprintf("http://%s:%d", c.LanIP(), publicPort)
		}

		openMode := labels["homeos.open_mode"]
		if openMode != "direct" && openMode != "proxy" {
			openMode = "direct" // a label must opt in to the embedded proxy
		}

		shortID := item.ID
		if len(shortID) > 12 {
			shortID = shortID[:12]
		}

		results = append(results, ContainerInfo{
			ID:          shortID,
			Name:        displayName,
			RawName:     name,
			Image:       item.Image,
			State:       item.State,
			Status:      item.Status,
			PublicPort:  publicPort,
			LocalURL:    localURL,
			TunnelURL:   labelURL(labels, "homeos.url.tunnel"),
			GroupName:   group,
			Icon:        icon,
			OpenMode:    openMode,
			AutoEnabled: strings.EqualFold(labels["homeos.enable"], "true"),
			Hidden:      strings.EqualFold(labels["homeos.hidden"], "true") || isHomeOSImage(item.Image),
			Labels:      labels,
		})
	}

	sort.Slice(results, func(i, j int) bool {
		return strings.ToLower(results[i].Name) < strings.ToLower(results[j].Name)
	})
	return results, nil
}

// labelURL reads an address label. Anyone can publish an image with labels, so
// one that is not http(s) counts as missing.
func labelURL(labels map[string]string, key string) string {
	u, _ := safeurl.CleanLink(labels[key])
	return u
}

func prettifyName(raw string) string {
	parts := strings.FieldsFunc(raw, func(r rune) bool {
		return r == '-' || r == '_'
	})
	for i, p := range parts {
		if len(p) > 0 {
			parts[i] = strings.ToUpper(p[:1]) + p[1:]
		}
	}
	return strings.Join(parts, " ")
}

func guessIcon(name, image string) string {
	target := strings.ToLower(name + " " + image)
	switch {
	case strings.Contains(target, "homeassistant") || strings.Contains(target, "home-assistant"):
		return "home"
	case strings.Contains(target, "adguard") || strings.Contains(target, "pihole"):
		return "shield"
	case strings.Contains(target, "scrypted") || strings.Contains(target, "frigate") || strings.Contains(target, "camera"):
		return "camera"
	case strings.Contains(target, "drive") || strings.Contains(target, "nextcloud") || strings.Contains(target, "file"):
		return "hard-drive"
	case strings.Contains(target, "cloudflared") || strings.Contains(target, "tailscale") || strings.Contains(target, "wireguard"):
		return "globe"
	case strings.Contains(target, "plex") || strings.Contains(target, "jellyfin") || strings.Contains(target, "immich"):
		return "play"
	case strings.Contains(target, "grafana") || strings.Contains(target, "beszel") || strings.Contains(target, "uptime"):
		return "activity"
	case strings.Contains(target, "zwave") || strings.Contains(target, "zigbee") || strings.Contains(target, "mqtt"):
		return "cpu"
	default:
		return "box"
	}
}

func guessGroup(name, image string) string {
	target := strings.ToLower(name + " " + image)
	switch {
	case strings.Contains(target, "homeassistant") || strings.Contains(target, "scrypted") || strings.Contains(target, "zwave") || strings.Contains(target, "zigbee"):
		return "Smart Home"
	case strings.Contains(target, "adguard") || strings.Contains(target, "cloudflared") || strings.Contains(target, "tailscale") || strings.Contains(target, "nginx"):
		return "Network"
	case strings.Contains(target, "plex") || strings.Contains(target, "jellyfin") || strings.Contains(target, "immich"):
		return "Media"
	default:
		return "System"
	}
}

// isHomeOSImage reports whether a container runs Home OS itself.
func isHomeOSImage(image string) bool {
	name := strings.ToLower(image)
	if i := strings.LastIndex(name, ":"); i > strings.LastIndex(name, "/") {
		name = name[:i]
	}
	return strings.HasSuffix(name, "/home-os") || name == "home-os"
}
