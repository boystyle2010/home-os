package config

import "os"

var (
	Version   = "dev"
	Commit    = "none"
	BuildDate = "unknown"
)

type Config struct {
	Port         string
	DataDir      string
	Timezone     string
	DockerSocket string
	LanIP        string
}

func Load() *Config {
	return &Config{
		Port:         getEnv("HOMEOS_PORT", "8088"),
		DataDir:      getEnv("HOMEOS_DATA_DIR", "/data"),
		Timezone:     getEnv("TZ", "UTC"),
		DockerSocket: getEnv("HOMEOS_DOCKER_SOCKET", "/var/run/docker.sock"),
		LanIP:        getEnv("HOMEOS_LAN_IP", "127.0.0.1"),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
