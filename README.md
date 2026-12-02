# TwinEther

> Two links, one view.

TwinEther is a personal Windows 11 desktop app for running Wi-Fi and Ethernet side by side. It starts by showing the real health of each link (adapter, gateway, DNS, internet, traffic), then grows into Speedify-style route control within what is possible without an external server.

**Status:** Planning. Next step is Milestone 0 (foundations).

## Stack

- Electron + electron-vite
- React + TypeScript + Tailwind CSS + shadcn/ui + Lucide
- Rust agent (`windows-rs`), talking to Electron over stdin/stdout with JSON Lines

## Roadmap

| Milestone | What you get |
|---|---|
| M0 | Foundations (Rust, Electron process model, networking basics) |
| M1 | Skeleton: Electron and the Rust agent talk over JSONL |
| M2 | Discovery: every adapter with status, IP, gateway and DNS |
| M3 | Traffic: real-time Mbps per interface (**Release 1**) |
| M4 | Local health: gateway and DNS |
| M5 | Internet health per interface (binding spike) |
| M6 | Diagnostics: packet loss, captive portal, event log |
| M7 | Windows installer (**Release 2, MVP**) |
| M8–M10 | Route control: manual switch, auto failover, per-app routing |

## Planned layout

```text
twinether/
├── docs/                  # Project brief and decisions
├── src/                   # electron-vite app (main, preload, renderer) — created in M1
└── rust/network-agent/    # Rust agent — created in M1
```

## Docs

- [Project brief v2 (Thai)](docs/project-brief-th-v2.md)
