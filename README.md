# tapp-hub

A single Go binary that serves a dark, tile-based dashboard for the services on
your server, plus live system metrics (memory, CPU, temperature, load average,
root disk). Service tiles and all labels come from a JSON config that is
reloaded automatically when the file changes.

> Projects with "Tapp" in their name are ones I’ve developed for my own homelab. They were not created for general public use—they were built solely for my own purposes—but I’ve decided to share their source code.

## Build

```sh
make            # builds dist/tapp-hub-linux-amd64 and dist/tapp-hub-linux-arm64
make build      # amd64 only
```

## Install on the server

Copy the binary and `install.sh` to the server (same directory), then:

```sh
sudo ./install.sh
# or explicitly:
sudo ./install.sh ./tapp-hub-linux-amd64
```

The installer:

- installs `/usr/local/bin/tapp-hub`;
- creates `/etc/tapp-hub/config.json` only if missing (existing config is kept);
- writes and starts `tapp-hub.service` on port 80;
- if port 80 is busy, asks before stopping/disabling the occupying process;
- applies SELinux contexts and ensures port 80 is labelled `http_port_t`.

Requirements: Linux with systemd. `curl` is used for the post-install health
check. On SELinux systems, `semanage` (`policycoreutils-python-utils`) is used
when present.

## Config

`/etc/tapp-hub/config.json`:

```json
{
  "title": "Tapp Hub",
  "subtitle": "Services running on this server",
  "services": [
    {
      "name": "Memos",
      "url": "http://server:5230",
      "description": "Quick notes and memos",
      "icon": "memos",
      "color": "#34d399"
    }
  ]
}
```

Edit and save the file; the page picks up changes on the next poll (~2 s),
without restarting the service. Built-in icon names: `memos`, `navidrome`,
`drive`, `copkit`, `server`, `generic` (unknown names fall back to `generic`).

## Local development

```sh
make run
# open http://localhost:8080
```

## Operations

```sh
systemctl status tapp-hub
journalctl -u tapp-hub -f
systemctl restart tapp-hub
```

`/api/config`, `/api/stats` and `/api/health` are available for debugging.

## Contribution Guidelines:

This project is not intended for external contributions, as it is a "Tapp."

If you wish to contribute, please simply open an issue.

If you would like to submit a pull request (PR), it must adhere to the same contribution guidelines as my other projects:

> ## Contributing
>
> Contributions are welcome. This repository does not include harness-specific folders.
>
> ### AI-Assisted Contributions
>
> AI assistance is accepted only when you use the `TSkRun` skill from [https://github.com/Traliran/tskrun](https://github.com/Traliran/tskrun). Changes made with AI without using `TSkRun` will not be accepted.
>
> In the pull request description, the **very first line** (immediately following the title/heading) must state that the patch was created using AI, followed by the `TSkRun` task report(s) (each strictly under 1,000 tokens). If multiple AI tasks or runs were involved, please include **all** of them.
>
> ### Human Contributions
>
> If the patch was written by a human, please state this on the **first line after the heading** in the pull request description, followed by a description provided by the human author. There are no strict formatting requirements for human-authored descriptions beyond that initial line.

## Notes

- The dashboard has no authentication; expose it only on a trusted network or
  put it behind a reverse proxy/VPN.
- CPU temperature needs a supported sensor (`coretemp`, `k10temp`, SoC) or a
  thermal zone; otherwise the tile shows `no sensor`.
- If the port is unreachable from other machines, check the host firewall
  (firewalld/ufw); the installer does not modify firewall rules.
