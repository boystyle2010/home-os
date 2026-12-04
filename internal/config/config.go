package config

import "os"

var (
	Version   = "dev"
	Commit    = "none"
	BuildDate = "unknown"
)

type Config struct {
	Port         string
	HAPort       string // Home Assistant relay port ("off" / "0" = no relay)
	DataDir      string
	Timezone     string
	DockerSocket string
	LanIP        string
	// Cloudflare Access: team domain (e.g. myteam.cloudflareaccess.com) and the
	// optional Application Audience (AUD) tag. Empty team = Access sign-in off.
	CFAccessTeam string
	CFAccessAUD  string
}

func Load() *Config {
	return &Config{
		Port:         getEnv("HOMEOS_PORT", "8085"),
		HAPort:       getEnv("HOMEOS_HA_PORT", "8124"),
		DataDir:      getEnv("HOMEOS_DATA_DIR", "/data"),
		Timezone:     getEnv("TZ", "UTC"),
		DockerSocket: getEnv("HOMEOS_DOCKER_SOCKET", "/var/run/docker.sock"),
		LanIP:        getEnv("HOMEOS_LAN_IP", "127.0.0.1"),
		CFAccessTeam: getEnv("HOMEOS_CF_ACCESS_TEAM_DOMAIN", ""),
		CFAccessAUD:  getEnv("HOMEOS_CF_ACCESS_AUD", ""),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
