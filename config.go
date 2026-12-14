package main

import (
	"encoding/json"
	"log"
	"os"
	"sync"
	"time"
)

// Service is a single tile shown on the hub.
type Service struct {
	Name        string `json:"name"`
	URL         string `json:"url"`
	Description string `json:"description"`
	Icon        string `json:"icon"`
	Color       string `json:"color"`
}

// Config is the server-side hub configuration.
type Config struct {
	Title    string    `json:"title"`
	Subtitle string    `json:"subtitle"`
	Services []Service `json:"services"`
}

// ConfigManager reloads the configuration file whenever its mtime or size
// changes, so edits are visible on the next poll without a restart.
type ConfigManager struct {
	path string

	mu      sync.Mutex
	cfg     Config
	modTime time.Time
	size    int64
	lastErr error
}

func NewConfigManager(path string) (*ConfigManager, error) {
	m := &ConfigManager{path: path, cfg: defaultConfig()}
	m.mu.Lock()
	defer m.mu.Unlock()
	return m, m.reloadLocked()
}

func (m *ConfigManager) Current() Config {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.reloadLocked(); err != nil {
		m.lastErr = err
	}
	return m.cfg
}

func (m *ConfigManager) reloadLocked() error {
	info, err := os.Stat(m.path)
	if err != nil {
		return err
	}
	if info.ModTime().Equal(m.modTime) && info.Size() == m.size {
		return nil
	}

	// Remember the file state even on a parse error so a broken file is not
	// re-parsed on every request. The previous good config stays active.
	m.modTime = info.ModTime()
	m.size = info.Size()

	data, err := os.ReadFile(m.path)
	if err != nil {
		return err
	}
	var next Config
	if err := json.Unmarshal(data, &next); err != nil {
		log.Printf("config: parse %s: %v (keeping previous config)", m.path, err)
		return err
	}
	if next.Title == "" {
		next.Title = "Tapp Hub"
	}
	m.cfg = next
	return nil
}

func defaultConfig() Config {
	return Config{
		Title:    "Tapp Hub",
		Subtitle: "Services running on this server",
		Services: []Service{
			{
				Name:        "Memos",
				URL:         "http://server:5230",
				Description: "Quick notes and memos",
				Icon:        "memos",
				Color:       "#34d399",
			},
			{
				Name:        "Navidrome",
				URL:         "http://server:4533",
				Description: "Music streaming server",
				Icon:        "navidrome",
				Color:       "#38bdf8",
			},
			{
				Name:        "tapp-Drive",
				URL:         "http://server:4081",
				Description: "Personal cloud drive",
				Icon:        "drive",
				Color:       "#a78bfa",
			},
			{
				Name:        "Copkit",
				URL:         "https://server:9090",
				Description: "Self-hosted coding assistant",
				Icon:        "copkit",
				Color:       "#fbbf24",
			},
		},
	}
}
