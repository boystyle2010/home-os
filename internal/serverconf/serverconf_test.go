package serverconf

import (
	"path/filepath"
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
