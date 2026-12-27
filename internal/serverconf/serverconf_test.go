package serverconf

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/db"
)

func TestNormalize(t *testing.T) {
	ok := Config{LanIP: " 192.168.68.101 ", AppManagerURL: "http://192.168.68.101:8098/",
		WakeDevices: []WakeDevice{{Name: "PC", MAC: "AA-BB-CC-DD-EE-FF"}}}
	if err := Normalize(&ok); err != nil {
		t.Fatal(err)
	}
	if ok.LanIP != "192.168.68.101" || ok.AppManagerURL != "http://192.168.68.101:8098" || ok.WakeDevices[0].MAC != "aa-bb-cc-dd-ee-ff" || ok.WakeDevices[0].ID == "" {
		t.Fatalf("not normalised: %+v", ok)
	}
	bad := []Config{
		{LanIP: "http://x/"},
		{AppManagerURL: "javascript:alert(1)"},
		{Notify: Notify{Enabled: true}},
		{WakeDevices: []WakeDevice{{Name: "PC", MAC: "nope"}}},
		{Notify: Notify{DiskPercent: 150}},
	}
	for i, c := range bad {
		if err := Normalize(&c); err == nil {
			t.Errorf("case %d accepted: %+v", i, c)
		}
	}
}

func TestSaveLoad(t *testing.T) {
	conn, err := db.Init(filepath.Join(t.TempDir()))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	s, _ := Load(conn)
	if s.Get().Notify.DiskPercent != 90 {
		t.Fatal("defaults missing")
	}
	c := s.Get()
	c.LanIP = "10.0.0.5"
	if _, err := s.Save(c); err != nil {
		t.Fatal(err)
	}
	s2, _ := Load(conn)
	if s2.Get().LanIP != "10.0.0.5" {
		t.Fatal("not persisted")
	}
}

// An address saved before addresses were checked must not reach the browser.
func TestOldAddressesAreCleaned(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := db.SetKV(conn, kvKey, `{"appManagerUrl":"javascript:alert(1)","omniDriveUrl":"http://192.168.1.10:8080",
		"homeAssistant":{"enabled":true,"url":"javascript:alert(2)","relayLan":"data:text/html,x","relayPublic":"https://ha.example.com"}}`); err != nil {
		t.Fatal(err)
	}
	s, err := Load(conn)
	if err != nil {
		t.Fatal(err)
	}
	c := s.Get()
	if h := c.HomeAssistant; c.AppManagerURL != "" || h.URL != "" || h.RelayLan != "" || h.Enabled {
		t.Fatalf("kept a script address: %+v", c)
	}
	if c.OmniDriveURL != "http://192.168.1.10:8080" || c.HomeAssistant.RelayPublic != "https://ha.example.com" {
		t.Fatalf("dropped a good address: %+v", c)
	}
	if _, err := s.Save(c); err != nil {
		t.Fatalf("settings cannot be saved any more: %v", err)
	}
}

func TestHomeAssistantConfig(t *testing.T) {
	c := Config{HomeAssistant: HomeAssistant{Enabled: true}}
	if err := Normalize(&c); err == nil {
		t.Fatal("enabled without an address should fail")
	}
	c = Config{HomeAssistant: HomeAssistant{Enabled: true, URL: " http://192.168.1.20:8123/ "}}
	if err := Normalize(&c); err != nil || c.HomeAssistant.URL != "http://192.168.1.20:8123" {
		t.Fatalf("normalize: %v %q", err, c.HomeAssistant.URL)
	}
	c = Config{HomeAssistant: HomeAssistant{URL: "192.168.1.20:8123"}}
	if err := Normalize(&c); err == nil {
		t.Fatal("address without scheme should fail")
	}
}

func TestHomeAssistantRelayConfig(t *testing.T) {
	c := Config{HomeAssistant: HomeAssistant{URL: "http://192.168.1.20:8123", RelayPublic: " https://hos-ha.example.com/ "}}
	if err := Normalize(&c); err != nil || c.HomeAssistant.Mode != "relay" || !c.HomeAssistant.Relay() || c.HomeAssistant.RelayPublic != "https://hos-ha.example.com" {
		t.Fatalf("relay default: %v %+v", err, c.HomeAssistant)
	}
	c = Config{HomeAssistant: HomeAssistant{Mode: "direct", URL: "https://ha.example.com"}}
	if err := Normalize(&c); err != nil || c.HomeAssistant.Relay() {
		t.Fatalf("direct: %v %+v", err, c.HomeAssistant)
	}
	c = Config{HomeAssistant: HomeAssistant{RelayLan: "hos-ha:8124"}}
	if err := Normalize(&c); err == nil {
		t.Fatal("relay address without scheme accepted")
	}
}

func TestOmniDriveSSOCode(t *testing.T) {
	c := Config{OmniDriveSSOCode: " hos_abcdefghijklmnopqrstuvwxyz "}
	if err := Normalize(&c); err != nil || c.OmniDriveSSOCode != "hos_abcdefghijklmnopqrstuvwxyz" {
		t.Fatalf("good code: %v %q", err, c.OmniDriveSSOCode)
	}
	pub := c.Public()
	if _, leak := pub["omniDriveSsoCode"]; leak || pub["omniDriveSsoCodeSet"] != true {
		t.Fatalf("public config leaks or misses the code flag: %v", pub)
	}
	for _, bad := range []string{"odp_abcdefghijklmnopqrstuvwxyz", "hos_short", "hos_abc defghijklmnopqrstuvwxyz"} {
		c := Config{OmniDriveSSOCode: bad}
		if err := Normalize(&c); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestUbuntuUpdateSSOCode(t *testing.T) {
	c := Config{UbuntuUpdateSSOCode: " hos_abcdefghijklmnopqrstuvwxyz "}
	if err := Normalize(&c); err != nil || c.UbuntuUpdateSSOCode != "hos_abcdefghijklmnopqrstuvwxyz" {
		t.Fatalf("good code: %v %q", err, c.UbuntuUpdateSSOCode)
	}
	for _, bad := range []string{"uu_abcdefghijklmnopqrstuvwxyz", "hos_short", "hos_abc def ghijklmnopqrstuvwxyz"} {
		c := Config{UbuntuUpdateSSOCode: bad}
		if err := Normalize(&c); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	pub := Config{UbuntuUpdateSSOCode: "hos_abcdefghijklmnopqrstuvwxyz"}.Public()
	if _, leak := pub["ubuntuUpdateSsoCode"]; leak || pub["ubuntuUpdateSsoCodeSet"] != true {
		t.Fatalf("public: %v", pub)
	}
}

func TestBackupManagerSSOCode(t *testing.T) {
	c := Config{BackupManagerSSOCode: " hos_abcdefghijklmnopqrstuvwxyz "}
	if err := Normalize(&c); err != nil || c.BackupManagerSSOCode != "hos_abcdefghijklmnopqrstuvwxyz" {
		t.Fatalf("good code: %v %q", err, c.BackupManagerSSOCode)
	}
	for _, bad := range []string{"cbm_abcdefghijklmnopqrstuvwxyz", "hos_short", "hos_abc def ghijklmnopqrstuvwxyz"} {
		c := Config{BackupManagerSSOCode: bad}
		if err := Normalize(&c); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	pub := Config{BackupManagerSSOCode: "hos_abcdefghijklmnopqrstuvwxyz"}.Public()
	if _, leak := pub["backupManagerSsoCode"]; leak || pub["backupManagerSsoCodeSet"] != true {
		t.Fatalf("public: %v", pub)
	}
}

type plainBox struct{}

func (plainBox) Seal(p string) (string, error) { return "v1:" + p, nil }
func (plainBox) Open(s string) (string, error) {
	if len(s) < 3 || s[:3] != "v1:" {
		return "", errNotSealed
	}
	return s[3:], nil
}

var errNotSealed = errors.New("not sealed")

func TestDeviceKeyIsSealed(t *testing.T) {
	conn, err := db.Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	s, err := Load(conn)
	if err != nil {
		t.Fatal(err)
	}
	c := s.Get()
	c.Notify.DeviceKey = "BARKKEYSENTINEL"
	if _, err := s.Save(c); err != nil {
		t.Fatal(err)
	}
	raw, _ := db.GetKV(conn, "server_config")
	if !strings.Contains(raw, "BARKKEYSENTINEL") {
		t.Fatal("expected plaintext before the box is attached")
	}
	loaded, err := Load(conn)
	if err != nil {
		t.Fatal(err)
	}
	if err := loaded.UseBox(plainBox{}); err != nil {
		t.Fatal(err)
	}
	if got := loaded.Get().Notify.DeviceKey; got != "BARKKEYSENTINEL" {
		t.Fatalf("memory = %q", got)
	}
	raw, _ = db.GetKV(conn, "server_config")
	if strings.Contains(raw, `"deviceKey":"BARKKEYSENTINEL"`) || !strings.Contains(raw, `"deviceKey":"v1:BARKKEYSENTINEL"`) {
		t.Fatalf("disk = %s", raw)
	}
	pub := loaded.Get().Public()
	n, _ := pub["notify"].(map[string]any)
	if _, leak := n["deviceKey"]; leak || n["deviceKeySet"] != true {
		t.Fatalf("public notify: %v", n)
	}
}
