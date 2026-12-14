"use strict";

const $ = (id) => document.getElementById(id);

const CIRCUMFERENCE = 2 * Math.PI * 52;
const REFRESH_MS = 2000;

const icons = {
    memos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
    navidrome: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    drive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.3 8.5 4.5 4.5 0 0 0 7 19z"/><path d="M12 12v7M9.5 16.5 12 19l2.5-2.5"/></svg>',
    copkit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m7 10 3 3-3 3M13 16h4"/></svg>',
    server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/></svg>',
    generic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
};

const extIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';

let currentServices = [];
let lastConfigJSON = "";

function safeColor(value) {
    return /^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : "#34d399";
}

function safeURL(value) {
    try {
        const url = new URL(value);
        if (url.protocol === "http:" || url.protocol === "https:") return url;
    } catch (_) {
        /* ignore malformed URLs */
    }
    return null;
}

function renderServices() {
    const query = $("search").value.trim().toLowerCase();
    const visible = currentServices.filter((service) => {
        if (!query) return true;
        return [service.name, service.description, service.url]
            .some((field) => String(field || "").toLowerCase().includes(query));
    });

    const grid = $("grid");
    const fragment = document.createDocumentFragment();

    visible.forEach((service, index) => {
        const url = safeURL(service.url);
        const accent = safeColor(service.color);

        const tile = document.createElement("a");
        tile.className = "tile";
        tile.style.setProperty("--accent", accent);
        tile.style.animationDelay = `${Math.min(index * 35, 280)}ms`;
        tile.href = url ? url.href : "#";
        tile.target = "_blank";
        tile.rel = "noopener noreferrer";

        const top = document.createElement("div");
        top.className = "tile-top";

        const icon = document.createElement("span");
        icon.className = "tile-icon";
        icon.innerHTML = icons[service.icon] || icons.generic;

        const ext = document.createElement("span");
        ext.className = "tile-ext";
        ext.innerHTML = extIcon;

        top.append(icon, ext);

        const title = document.createElement("h3");
        title.textContent = service.name || "Untitled";

        const description = document.createElement("p");
        description.textContent = service.description || "";

        const host = document.createElement("span");
        host.className = "tile-host";
        host.textContent = url ? url.host : "invalid URL";

        tile.append(top, title, description, host);
        fragment.append(tile);
    });

    grid.replaceChildren(fragment);
    $("empty").classList.toggle("hidden", visible.length > 0);
    $("count").textContent = `${visible.length} of ${currentServices.length}`;
}

async function loadConfig() {
    try {
        const response = await fetch("/api/config", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        if (text === lastConfigJSON) return;
        lastConfigJSON = text;

        const config = JSON.parse(text);
        currentServices = Array.isArray(config.services) ? config.services : [];
        $("hubTitle").textContent = config.title || "Tapp Hub";
        document.title = config.title || "Tapp Hub";
        $("subtitle").textContent = config.subtitle || "";
        renderServices();
    } catch (_) {
        /* keep showing the last good config */
    }
}

function setRing(key, percent, value, sub, color) {
    const progress = $(`ring-${key}`);
    const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
    progress.style.strokeDasharray = String(CIRCUMFERENCE);
    progress.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - safePercent / 100));
    progress.style.stroke = color;
    progress.style.filter = `drop-shadow(0 0 5px ${color}59)`;
    $(`${key}-val`).textContent = value;
    $(`${key}-sub`).textContent = sub;
}

function usageColor(percent) {
    if (percent >= 85) return "#f87171";
    if (percent >= 60) return "#fbbf24";
    return "#34d399";
}

function temperatureColor(value) {
    if (value >= 80) return "#f87171";
    if (value >= 60) return "#fbbf24";
    return "#34d399";
}

function formatGB(bytes) {
    const gb = (Number(bytes) || 0) / 1024 ** 3;
    return gb >= 100 ? gb.toFixed(0) : gb.toFixed(1);
}

function formatUptime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) return `up ${days}d ${hours}h`;
    if (hours > 0) return `up ${hours}h ${minutes}m`;
    return `up ${minutes}m`;
}

function renderStats(stats) {
    $("live").classList.remove("offline");
    $("host").textContent = `${stats.hostname || "server"} · ${formatUptime(stats.uptime)}`;

    const memory = stats.memory || {};
    const memPercent = Number(memory.percent) || 0;
    setRing(
        "mem",
        memPercent,
        memory.total ? `${memPercent.toFixed(0)}%` : "—",
        memory.total ? `${formatGB(memory.used)} / ${formatGB(memory.total)} GB` : "no data",
        usageColor(memPercent),
    );

    const cpuPercent = Number(stats.cpu_percent) || 0;
    setRing("cpu", cpuPercent, `${cpuPercent.toFixed(0)}%`, `${stats.cpu_cores || 0} threads`, usageColor(cpuPercent));

    if (stats.temperature === null || stats.temperature === undefined) {
        setRing("temp", 0, "—", "no sensor", "#6b7280");
    } else {
        const temperature = Number(stats.temperature);
        setRing(
            "temp",
            Math.min(temperature, 100),
            `${temperature.toFixed(0)}°`,
            "CPU",
            temperatureColor(temperature),
        );
    }

    const disk = stats.disk || {};
    const diskPercent = Number(disk.percent) || 0;
    setRing(
        "disk",
        diskPercent,
        disk.total ? `${diskPercent.toFixed(0)}%` : "—",
        disk.total ? `${formatGB(disk.used)} / ${formatGB(disk.total)} GB` : "no data",
        usageColor(diskPercent),
    );

    const load = stats.load || {};
    $("load1").textContent = Number(load.one || 0).toFixed(2);
    $("load5").textContent = Number(load.five || 0).toFixed(2);
    $("load15").textContent = Number(load.fifteen || 0).toFixed(2);
}

async function loadStats() {
    try {
        const response = await fetch("/api/stats", { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        renderStats(await response.json());
    } catch (_) {
        $("live").classList.add("offline");
    }
}

async function refresh() {
    await Promise.allSettled([loadConfig(), loadStats()]);
    window.setTimeout(refresh, REFRESH_MS);
}

$("search").addEventListener("input", renderServices);

document.addEventListener("keydown", (event) => {
    const search = $("search");
    if (event.key === "/" && document.activeElement !== search) {
        event.preventDefault();
        search.focus();
    } else if (event.key === "Escape" && document.activeElement === search) {
        search.value = "";
        search.blur();
        renderServices();
    }
});

refresh();
