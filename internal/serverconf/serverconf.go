// Package serverconf holds settings the *server* needs (LAN IP, notifications,
// Wake-on-LAN devices…). UI preferences live in /api/settings instead.
package serverconf

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strings"
	"sync"

	"github.com/boystyle2010/home-os/internal/backupfile"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/safeurl"
)

const kvKey = "server_config"

type Notify struct {
	Enabled       bool   `json:"enabled"`
	BarkServer    string `json:"barkServer"` // e.g. https://api.day.app or http://192.168.1.10:8080
	DeviceKey     string `json:"deviceKey"`
	ContainerDown bool   `json:"containerDown"`
	AppDown       bool   `json:"appDown"`
	DiskPercent   int    `json:"diskPercent"` // 0 = off
	TempC         int    `json:"tempC"`       // 0 = off
	// Timers: a Bark alarm (sound + vibration, time-sensitive) when a Clock timer
	// ends, so it rings even when Home OS is closed on the phone.
	Timers bool `json:"timers"`
	// Events: a Bark notification at the reminder time of a Calendar event.
	Events bool `json:"events"`
}

type WakeDevice struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	MAC       string `json:"mac"`
	Broadcast string `json:"broadcast"` // optional, default 255.255.255.255
}

// OmniDriveBackup: where (an OmniDrive folder such as "/Backups/Home OS") and whether
// Home OS saves its settings backup there once a day.
type OmniDriveBackup struct {
	Folder string `json:"folder"`
	Auto   bool   `json:"auto"`
	// Password encrypts these backups ("" = plain JSON without accounts and tokens).
	// Never sent to the browser.
	Password string `json:"password,omitempty"`
}

type Config struct {
	LanIP         string `json:"lanIp"`         // overrides HOMEOS_LAN_IP when set
	AppManagerURL string `json:"appManagerUrl"` // AppManager Pro address (empty = the detected container)
	// AppManager API token (amp_…). Stored for server-to-server calls, never sent to the browser.
	AppManagerToken string `json:"appManagerToken,omitempty"`
	// AppManager "Sign-in from Home OS" link code (hos_…): signs the one-time tickets
	// that open AppManager without its own login. Never sent to the browser.
	AppManagerSSOCode string `json:"appManagerSsoCode,omitempty"`
	OmniDriveURL      string `json:"omniDriveUrl"` // OmniDrive Pro address (empty = the detected container)
	// OmniDrive read-only API token (odp_…). Server-to-server only, never sent to the browser.
	OmniDriveToken string `json:"omniDriveToken,omitempty"`
	// OmniDrive "Sign-in from Home OS" code (hos_…): signs the one-time tickets that open
	// the Files app without OmniDrive's own login. Never sent to the browser.
	OmniDriveSSOCode string `json:"omniDriveSsoCode,omitempty"`
	// Ubuntu Update "Sign-in from Home OS" code (hos_…): signs the one-time tickets that open
	// Ubuntu Update (core "system" app) without its own login. Never sent to the browser.
	UbuntuUpdateSSOCode string `json:"ubuntuUpdateSsoCode,omitempty"`
	// Backup Manager Pro "Sign-in from Home OS" code (hos_…): signs the one-time tickets that open
	// Backup Manager (core "backup" app) without its own login. Never sent to the browser.
	BackupManagerSSOCode string `json:"backupManagerSsoCode,omitempty"`
	// Home OS settings backups saved into an OmniDrive folder (needs the sign-in code).
	OmniDriveBackup OmniDriveBackup `json:"omniDriveBackup"`
	Notify          Notify          `json:"notify"`
	WakeDevices     []WakeDevice    `json:"wakeDevices"`
	// Home Assistant as a core app: an icon on the home screen that opens this address
	// full screen inside Home OS while Enabled is on.
	HomeAssistant HomeAssistant `json:"homeAssistant"`
}

type HomeAssistant struct {
	Enabled bool `json:"enabled"`
	// Mode "relay" (default): the frame opens Home OS's Home Assistant relay port, which
	// forwards to URL (the address the Home OS server reaches, usually the LAN one) and
	// drops Home Assistant's framing block. "direct": the frame opens URL itself (Home
	// Assistant must allow framing).
	Mode string `json:"mode"`
	URL  string `json:"url"` // e.g. http://192.168.1.20:8123 (relay) or https://ha.example.com (direct)
	// Relay addresses the phone opens: on the LAN (empty = this Home OS host + the relay
	// port) and through Cloudflare (a hostname of its own, e.g. https://hos-ha.example.com).
	RelayLan    string `json:"relayLan"`
	RelayPublic string `json:"relayPublic"`
	// RelayAccess: the public relay hostname is behind Cloudflare Access; Home OS sends the
	// window through Access first when the frame can't get through.
	RelayAccess bool `json:"relayAccess"`
	// RelayRemember: the relay keeps Home Assistant's sign-in on the Home OS server, so it
	// survives the frame's storage being dropped (Safari, home screen apps).
	RelayRemember bool `json:"relayRemember"`
}

// Relay reports whether Home Assistant is opened through the Home OS relay.
func (h HomeAssistant) Relay() bool { return h.Mode != "direct" }

type Store struct {
	conn    *sql.DB
	mu      sync.RWMutex
	cfg     Config
	box     Box
	rewrote bool // a plaintext secret was sealed on load; the caller should scrub the file
}

func Load(conn *sql.DB) (*Store, error) {
	s := &Store{conn: conn, cfg: defaults()}
	raw, err := db.GetKV(conn, kvKey)
	if err != nil {
		return nil, err
	}
	if raw != "" {
		cfg := defaults()
		if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
			return nil, fmt.Errorf("server config: %w", err)
		}
		cleanAddresses(&cfg)
		s.cfg = cfg
	}
	return s, nil
}

// cleanAddresses drops an address an older version saved without checking it: the
// browser opens these as links or frames, so only http and https may stay.
func cleanAddresses(c *Config) {
	h := &c.HomeAssistant
	for _, f := range []*string{&c.AppManagerURL, &c.OmniDriveURL, &h.URL, &h.RelayLan, &h.RelayPublic} {
		*f, _ = safeurl.CleanLink(*f)
	}
	if h.URL == "" {
		h.Enabled = false
	}
}

func defaults() Config {
	return Config{
		Notify:      Notify{BarkServer: "https://api.day.app", ContainerDown: true, AppDown: true, DiskPercent: 90, TempC: 80, Timers: true, Events: true},
		WakeDevices: []WakeDevice{},
		// Keep Cloudflare Access in front of the public relay address unless turned off.
		HomeAssistant: HomeAssistant{Mode: "relay", RelayAccess: true, RelayRemember: true},
	}
}

func (s *Store) Get() Config {
	s.mu.RLock()
	defer s.mu.RUnlock()
	c := s.cfg
	c.WakeDevices = append([]WakeDevice{}, s.cfg.WakeDevices...)
	return c
}

// RewroteSecrets reports whether UseBox sealed a value that was still plaintext.
func (s *Store) RewroteSecrets() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.rewrote
}

// Save validates, normalises and persists a full config. Secrets are sealed
// in the database; Get still returns them in plaintext.
func (s *Store) Save(c Config) (Config, error) {
	if err := Normalize(&c); err != nil {
		return Config{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.persistLocked(c); err != nil {
		return Config{}, err
	}
	return c, nil
}

var (
	hostRe = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$`)
	macRe  = regexp.MustCompile(`^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$`)
	idRe   = regexp.MustCompile(`[^a-z0-9]+`)
)

func Normalize(c *Config) error {
	c.LanIP = strings.TrimSpace(c.LanIP)
	if c.LanIP != "" && net.ParseIP(c.LanIP) == nil && !hostRe.MatchString(c.LanIP) {
		return errors.New("LAN IP must be an IP address or hostname, e.g. 192.168.1.10")
	}

	c.AppManagerURL = strings.TrimRight(strings.TrimSpace(c.AppManagerURL), "/")
	if c.AppManagerURL != "" && !validHTTP(c.AppManagerURL) {
		return errors.New("AppManager address must start with http:// or https://")
	}
	c.AppManagerToken = strings.TrimSpace(c.AppManagerToken)
	if c.AppManagerToken != "" && (!strings.HasPrefix(c.AppManagerToken, "amp_") || len(c.AppManagerToken) > 100 || strings.ContainsAny(c.AppManagerToken, " \r\n\t")) {
		return errors.New("AppManager API token must start with amp_ (create one in AppManager → Settings → API Token)")
	}

	c.AppManagerSSOCode = strings.TrimSpace(c.AppManagerSSOCode)
	if c.AppManagerSSOCode != "" && (!strings.HasPrefix(c.AppManagerSSOCode, "hos_") || len(c.AppManagerSSOCode) < 20 || len(c.AppManagerSSOCode) > 200 || strings.ContainsAny(c.AppManagerSSOCode, " \r\n\t")) {
		return errors.New("the sign-in code must start with hos_ (create it in AppManager → Settings → Sign-in from Home OS)")
	}

	c.OmniDriveURL = strings.TrimRight(strings.TrimSpace(c.OmniDriveURL), "/")
	if c.OmniDriveURL != "" && !validHTTP(c.OmniDriveURL) {
		return errors.New("OmniDrive address must start with http:// or https://")
	}
	c.OmniDriveToken = strings.TrimSpace(c.OmniDriveToken)
	if c.OmniDriveToken != "" && (!strings.HasPrefix(c.OmniDriveToken, "odp_") || len(c.OmniDriveToken) > 100 || strings.ContainsAny(c.OmniDriveToken, " \r\n\t")) {
		return errors.New("OmniDrive API token must start with odp_ (create one in OmniDrive → Security → API Tokens)")
	}
	c.OmniDriveBackup.Folder = strings.TrimSpace(c.OmniDriveBackup.Folder)
	if f := c.OmniDriveBackup.Folder; f != "" {
		if !strings.HasPrefix(f, "/") {
			f = "/" + f
		}
		if len(f) > 1024 || strings.ContainsAny(f, "\r\n\t\\") || strings.Contains("/"+f+"/", "/../") {
			return errors.New("invalid OmniDrive backup folder")
		}
		c.OmniDriveBackup.Folder = f
	}
	if p := c.OmniDriveBackup.Password; p != "" && !backupfile.GoodPassword(p) {
		return backupfile.ErrPassword
	}
	if c.OmniDriveBackup.Auto && c.OmniDriveBackup.Folder == "" {
		return errors.New("choose an OmniDrive folder for the daily backup")
	}
	c.OmniDriveSSOCode = strings.TrimSpace(c.OmniDriveSSOCode)
	if c.OmniDriveSSOCode != "" && (!strings.HasPrefix(c.OmniDriveSSOCode, "hos_") || len(c.OmniDriveSSOCode) < 20 || len(c.OmniDriveSSOCode) > 200 || strings.ContainsAny(c.OmniDriveSSOCode, " \r\n\t")) {
		return errors.New("the OmniDrive sign-in code must start with hos_ (create it in OmniDrive → Security → Sign-in from Home OS)")
	}
	c.UbuntuUpdateSSOCode = strings.TrimSpace(c.UbuntuUpdateSSOCode)
	if c.UbuntuUpdateSSOCode != "" && (!strings.HasPrefix(c.UbuntuUpdateSSOCode, "hos_") || len(c.UbuntuUpdateSSOCode) < 20 || len(c.UbuntuUpdateSSOCode) > 200 || strings.ContainsAny(c.UbuntuUpdateSSOCode, " \r\n\t")) {
		return errors.New("the Ubuntu Update sign-in code must start with hos_ (create it in Ubuntu Update → Settings → Sign-in from Home OS)")
	}
	c.BackupManagerSSOCode = strings.TrimSpace(c.BackupManagerSSOCode)
	if c.BackupManagerSSOCode != "" && (!strings.HasPrefix(c.BackupManagerSSOCode, "hos_") || len(c.BackupManagerSSOCode) < 20 || len(c.BackupManagerSSOCode) > 200 || strings.ContainsAny(c.BackupManagerSSOCode, " \r\n\t")) {
		return errors.New("the Backup Manager sign-in code must start with hos_ (create it in Backup Manager → Settings → Account & security → Sign-in from Home OS)")
	}

	c.HomeAssistant.URL = strings.TrimRight(strings.TrimSpace(c.HomeAssistant.URL), "/")
	if c.HomeAssistant.URL != "" && !validHTTP(c.HomeAssistant.URL) {
		return errors.New("Home Assistant address must start with http:// or https://, e.g. http://192.168.1.20:8123")
	}
	if c.HomeAssistant.Mode != "direct" {
		c.HomeAssistant.Mode = "relay"
	}
	for _, f := range []*string{&c.HomeAssistant.RelayLan, &c.HomeAssistant.RelayPublic} {
		*f = strings.TrimRight(strings.TrimSpace(*f), "/")
		if *f != "" && !validHTTP(*f) {
			return errors.New("relay address must start with http:// or https://, e.g. https://hos-ha.example.com")
		}
	}
	if c.HomeAssistant.Enabled && c.HomeAssistant.URL == "" {
		return errors.New("enter the address of your Home Assistant server to turn it on")
	}

	n := &c.Notify
	n.BarkServer = strings.TrimRight(strings.TrimSpace(n.BarkServer), "/")
	if n.BarkServer == "" {
		n.BarkServer = "https://api.day.app"
	}
	if !validHTTP(n.BarkServer) {
		return errors.New("Bark server must start with http:// or https://")
	}
	n.DeviceKey = strings.TrimSpace(n.DeviceKey)
	if n.Enabled && n.DeviceKey == "" {
		return errors.New("enter your Bark device key to turn notifications on")
	}
	if n.DiskPercent < 0 || n.DiskPercent > 100 || n.TempC < 0 || n.TempC > 120 {
		return errors.New("notification thresholds are out of range")
	}

	seen := map[string]bool{}
	out := make([]WakeDevice, 0, len(c.WakeDevices))
	for _, d := range c.WakeDevices {
		d.Name = strings.TrimSpace(d.Name)
		d.MAC = strings.ToLower(strings.TrimSpace(d.MAC))
		d.Broadcast = strings.TrimSpace(d.Broadcast)
		if d.Name == "" || !macRe.MatchString(d.MAC) {
			return fmt.Errorf("device %q needs a name and a MAC address like AA:BB:CC:DD:EE:FF", d.Name)
		}
		if d.Broadcast != "" && net.ParseIP(d.Broadcast).To4() == nil {
			return fmt.Errorf("device %q: broadcast must be an IPv4 address", d.Name)
		}
		if d.ID == "" {
			d.ID = strings.Trim(idRe.ReplaceAllString(strings.ToLower(d.Name+"-"+d.MAC), "-"), "-")
		}
		if seen[d.ID] {
			continue
		}
		seen[d.ID] = true
		out = append(out, d)
	}
	c.WakeDevices = out
	return nil
}

func validHTTP(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

// Public is the config as sent to the browser: secrets removed.
func (c Config) Public() map[string]any {
	raw, _ := json.Marshal(c)
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	delete(out, "appManagerToken")
	out["appManagerTokenSet"] = c.AppManagerToken != ""
	delete(out, "appManagerSsoCode")
	out["appManagerSsoCodeSet"] = c.AppManagerSSOCode != ""
	delete(out, "omniDriveToken")
	out["omniDriveTokenSet"] = c.OmniDriveToken != ""
	delete(out, "omniDriveSsoCode")
	out["omniDriveSsoCodeSet"] = c.OmniDriveSSOCode != ""
	delete(out, "ubuntuUpdateSsoCode")
	out["ubuntuUpdateSsoCodeSet"] = c.UbuntuUpdateSSOCode != ""
	delete(out, "backupManagerSsoCode")
	out["backupManagerSsoCodeSet"] = c.BackupManagerSSOCode != ""
	if b, ok := out["omniDriveBackup"].(map[string]any); ok {
		delete(b, "password")
		b["passwordSet"] = c.OmniDriveBackup.Password != ""
	}
	if n, ok := out["notify"].(map[string]any); ok {
		delete(n, "deviceKey")
		n["deviceKeySet"] = c.Notify.DeviceKey != ""
	}
	return out
}
