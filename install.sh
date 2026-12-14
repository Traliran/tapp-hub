#!/usr/bin/env bash
# tapp-hub installer: installs the binary, default config and a systemd unit.
# Usage: sudo ./install.sh [/path/to/tapp-hub-binary]
set -euo pipefail

SERVICE_NAME="tapp-hub"
INSTALL_BIN="/usr/local/bin/tapp-hub"
CONFIG_DIR="/etc/tapp-hub"
CONFIG_FILE="$CONFIG_DIR/config.json"
UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

log()  { printf '\033[1;32m[tapp-hub]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[tapp-hub]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[tapp-hub]\033[0m %s\n' "$*" >&2; exit 1; }

[[ ${EUID} -eq 0 ]] || die "Run as root: sudo $0"

arch="$(uname -m)"
case "$arch" in
    x86_64)  goarch="amd64" ;;
    aarch64|arm64) goarch="arm64" ;;
    *) goarch="" ;;
esac

bin_src="${1:-}"
if [[ -z "$bin_src" ]]; then
    for candidate in \
        "$SCRIPT_DIR/tapp-hub" \
        "$SCRIPT_DIR/tapp-hub-linux-${goarch:-$arch}" \
        "$SCRIPT_DIR/dist/tapp-hub-linux-${goarch:-$arch}" \
        "$SCRIPT_DIR/dist/tapp-hub"; do
        if [[ -f "$candidate" ]]; then
            bin_src="$candidate"
            break
        fi
    done
fi
[[ -n "$bin_src" && -f "$bin_src" ]] || die "Binary not found. Build it with 'make' or pass a path: sudo $0 ./tapp-hub"
[[ -x "$bin_src" ]] || chmod +x "$bin_src" || true

log "Installing binary to ${INSTALL_BIN}"
install -D -m 0755 "$bin_src" "$INSTALL_BIN"

log "Preparing config in ${CONFIG_DIR}"
mkdir -p "$CONFIG_DIR"
if [[ -f "$CONFIG_FILE" ]]; then
    log "Existing config kept: ${CONFIG_FILE}"
else
    "$INSTALL_BIN" -init-config "$CONFIG_FILE"
    chmod 0644 "$CONFIG_FILE"
fi

# --- Port 80 conflict (interactive) -----------------------------------------
port_busy() {
    if command -v ss >/dev/null 2>&1; then
        [[ -n "$(ss -H -ltnp 'sport = :80' 2>/dev/null || true)" ]]
    else
        fuser 80/tcp >/dev/null 2>&1
    fi
}

port_pids() {
    ss -H -ltnp 'sport = :80' 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
}

pid_unit() {
    local pid="$1" unit
    unit="$(grep -oE '[A-Za-z0-9_.@:-]+\.service' "/proc/$pid/cgroup" 2>/dev/null | head -n1 || true)"
    printf '%s' "$unit"
}

if port_busy && ! pgrep -x tapp-hub >/dev/null 2>&1; then
    warn "Port 80 is already in use:"
    ss -H -ltnp 'sport = :80' 2>/dev/null || true
    read -r -p "Stop the occupying process/service and continue? [y/N] " answer || answer=""
    case "$answer" in
        y|Y|yes|YES)
            while IFS= read -r pid; do
                [[ -n "$pid" ]] || continue
                unit="$(pid_unit "$pid")"
                if [[ -n "$unit" && "$unit" != "$SERVICE_NAME.service" ]]; then
                    warn "Stopping and disabling systemd unit: $unit"
                    systemctl disable --now "$unit" || true
                else
                    warn "Stopping process $pid"
                    kill "$pid" 2>/dev/null || true
                fi
            done < <(port_pids)
            for _ in $(seq 1 20); do
                port_busy || break
                sleep 0.5
            done
            port_busy && die "Port 80 is still busy; free it manually and rerun the installer."
            ;;
        *)
            die "Aborted: port 80 is required."
            ;;
    esac
fi

# --- systemd unit ------------------------------------------------------------
log "Writing ${UNIT_FILE}"
cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Tapp Hub - personal service dashboard
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${INSTALL_BIN} -listen :80 -config ${CONFIG_FILE}
Restart=always
RestartSec=2
User=root
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF
chmod 0644 "$UNIT_FILE"

# --- SELinux -----------------------------------------------------------------
if command -v getenforce >/dev/null 2>&1 && [[ "$(getenforce)" != "Disabled" ]]; then
    log "SELinux is $(getenforce); applying contexts"
    if command -v semanage >/dev/null 2>&1; then
        semanage fcontext -a -t bin_t "$INSTALL_BIN" 2>/dev/null \
            || semanage fcontext -m -t bin_t "$INSTALL_BIN" 2>/dev/null || true
        semanage fcontext -a -t etc_t "$CONFIG_DIR(/.*)?" 2>/dev/null \
            || semanage fcontext -m -t etc_t "$CONFIG_DIR(/.*)?" 2>/dev/null || true
        if ! semanage port -l 2>/dev/null | grep '^http_port_t' | grep -qw 80; then
            semanage port -a -t http_port_t -p tcp 80 2>/dev/null \
                || semanage port -m -t http_port_t -p tcp 80 2>/dev/null || true
        fi
        restorecon -RF "$INSTALL_BIN" "$CONFIG_DIR" "$UNIT_FILE" 2>/dev/null || true
    else
        warn "semanage not found; installing contexts is limited."
        warn "Install policycoreutils-python-utils if the service is denied by SELinux."
        restorecon -RF "$INSTALL_BIN" "$CONFIG_DIR" "$UNIT_FILE" 2>/dev/null || true
    fi
fi

# --- Start -------------------------------------------------------------------
log "Reloading systemd"
systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null
systemctl restart "$SERVICE_NAME"

for _ in $(seq 1 20); do
    if systemctl is-active --quiet "$SERVICE_NAME"; then
        break
    fi
    sleep 0.5
done
systemctl is-active --quiet "$SERVICE_NAME" || {
    journalctl -u "$SERVICE_NAME" -n 30 --no-pager || true
    die "Service failed to start."
}

health=""
if command -v curl >/dev/null 2>&1; then
    health="$(curl -fsS --max-time 3 http://127.0.0.1/api/health || true)"
elif command -v wget >/dev/null 2>&1; then
    health="$(wget -qO- --timeout=3 http://127.0.0.1/api/health || true)"
fi
[[ -n "$health" ]] || die "Service is running but the health check failed. Check: journalctl -u $SERVICE_NAME"

host_name="$(hostname -f 2>/dev/null || hostname 2>/dev/null || echo server)"
log "Done. Open http://${host_name}/"
log "Config: ${CONFIG_FILE} (edit it and the page updates within ~2s)"
