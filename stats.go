package main

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/load"
	"github.com/shirou/gopsutil/v4/mem"
	"github.com/shirou/gopsutil/v4/sensors"
)

type Usage struct {
	Total   uint64  `json:"total"`
	Used    uint64  `json:"used"`
	Percent float64 `json:"percent"`
}

type LoadAvg struct {
	One     float64 `json:"one"`
	Five    float64 `json:"five"`
	Fifteen float64 `json:"fifteen"`
}

type SystemStats struct {
	Hostname    string   `json:"hostname"`
	Uptime      uint64   `json:"uptime"`
	CPUPercent  float64  `json:"cpu_percent"`
	CPUCores    int      `json:"cpu_cores"`
	Memory      Usage    `json:"memory"`
	Disk        Usage    `json:"disk"`
	Temperature *float64 `json:"temperature"`
	Load        LoadAvg  `json:"load"`
}

type StatsCollector struct {
	mu    sync.RWMutex
	stats SystemStats
}

func NewStatsCollector() *StatsCollector {
	s := &StatsCollector{}
	// Prime gopsutil's CPU counters so the first snapshot has a real delta.
	_, _ = cpu.Percent(100*time.Millisecond, false)
	s.collect()
	return s
}

func (s *StatsCollector) Start(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				s.collect()
			}
		}
	}()
}

func (s *StatsCollector) Snapshot() SystemStats {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.stats
}

func (s *StatsCollector) collect() {
	var next SystemStats

	if values, err := cpu.Percent(0, false); err == nil && len(values) > 0 {
		next.CPUPercent = clamp(values[0], 0, 100)
	}
	next.CPUCores = runtime.NumCPU()

	if vm, err := mem.VirtualMemory(); err == nil {
		used := vm.Total - vm.Available
		next.Memory = Usage{Total: vm.Total, Used: used, Percent: vm.UsedPercent}
	}

	if du, err := disk.Usage("/"); err == nil {
		next.Disk = Usage{Total: du.Total, Used: du.Used, Percent: du.UsedPercent}
	}

	if avg, err := load.Avg(); err == nil {
		next.Load = LoadAvg{One: avg.Load1, Five: avg.Load5, Fifteen: avg.Load15}
	}

	if info, err := host.Info(); err == nil {
		next.Hostname = info.Hostname
		next.Uptime = info.Uptime
	} else {
		next.Hostname, _ = os.Hostname()
	}

	next.Temperature = readTemperature()

	s.mu.Lock()
	s.stats = next
	s.mu.Unlock()
}

func readTemperature() *float64 {
	if temps, err := sensors.SensorsTemperatures(); err == nil {
		var best float64
		found := false
		for _, t := range temps {
			if t.Temperature < 1 || t.Temperature > 150 {
				continue
			}
			key := strings.ToLower(t.SensorKey)
			cpuLike := strings.Contains(key, "package") ||
				strings.Contains(key, "coretemp") ||
				strings.Contains(key, "k10temp") ||
				strings.Contains(key, "cpu") ||
				strings.Contains(key, "soc") ||
				strings.Contains(key, "tctl") ||
				strings.Contains(key, "tdie")
			if cpuLike && (!found || t.Temperature > best) {
				best, found = t.Temperature, true
			}
		}
		if !found {
			for _, t := range temps {
				if t.Temperature >= 1 && t.Temperature <= 150 && t.Temperature > best {
					best, found = t.Temperature, true
				}
			}
		}
		if found {
			return &best
		}
	}

	// Fallback for systems without a supported hwmon sensor.
	zones, _ := filepath.Glob("/sys/class/thermal/thermal_zone*/temp")
	var best float64
	found := false
	for _, zone := range zones {
		raw, err := os.ReadFile(zone)
		if err != nil {
			continue
		}
		milli, err := strconv.ParseInt(strings.TrimSpace(string(raw)), 10, 64)
		if err != nil {
			continue
		}
		value := float64(milli) / 1000
		if value >= 1 && value <= 150 && value > best {
			best, found = value, true
		}
	}
	if found {
		return &best
	}
	return nil
}

func clamp(v, min, max float64) float64 {
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}
