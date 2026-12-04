# TwinEther

> Two links, one view.

TwinEther is a personal Windows 11 desktop app for running Wi-Fi and Ethernet side by side. It starts by showing the real health of each link (adapter, gateway, DNS, internet, traffic), then grows into Speedify-style route control within what is possible without an external server.

**Status:** M5 Internet Health is available in the app for the Windows route to the probe endpoint. Other monitored interfaces show Not Checked. Full per-interface dual-ISP validation remains pending; M3 real-world validation is deferred.

## Stack

- Electron + electron-vite
- React + TypeScript + Tailwind CSS + shadcn/ui + Lucide + Motion
- Rust agent (`windows-rs`), talking to Electron over stdin/stdout with JSON Lines

## Roadmap

| Milestone | What you get                                                 |
| --------- | ------------------------------------------------------------ |
| M0        | Learn alongside implementation throughout M1–M10             |
| M1        | Skeleton: Electron and the Rust agent talk over JSONL        |
| M2        | Discovery: every adapter with status, IP, gateway and DNS    |
| M3        | Traffic: real-time Mbps per interface (**Release 1**)        |
| M4        | Local health: gateway and DNS                                |
| M5        | Internet health per interface (binding spike)                |
| M6        | Diagnostics: packet loss, captive portal, event log          |
| M7        | Windows installer (**Release 2, MVP**)                       |
| M8–M10    | Route control: manual switch, auto failover, per-app routing |

## Project layout

```text
twinether/
├── docs/                  # Project brief and decisions
├── src/                   # electron-vite app (main, preload, renderer)
└── rust/network-agent/    # Rust agent
```

## Docs

- [Project brief v2 (Thai)](docs/project-brief-th-v2.md)
- [UX/UI refresh and validation (Thai)](docs/ux-refresh-th.md)

## Development

Use Node.js 24 and an x64 Windows Rust toolchain. The npm Rust runner locates
Cargo and handles import libraries for the minimal Windows-GNU toolchain.

```powershell
npm ci
npm run build:agent
npm run dev
```

Run `npm test` after building the agent. Use `npm run lint` for lint checks
and `npm run build:unpack` for a Windows x64 package with the agent included.
The unpacked app is at `dist/win-unpacked/TwinEther.exe`.

The lockfile pins the build chain. npm overrides constrain patched versions of
`tar`, `@electron/universal` and the build chain's `minimatch` 10 dependency
until upstream releases adopt compatible fixes. Recheck Windows packaging when
changing these overrides.

See the Thai walkthroughs for [M1](docs/m1-walkthrough-th.md) [M2](docs/m2-walkthrough-th.md), and [M3](docs/m3-walkthrough-th.md).

## Internet Health in the app

Internet Health starts/stops with Monitoring and polls every 10 seconds after
the previous request completes. It uses verified HTTPS to `api.ipify.org`.
HTTPS Latency includes TCP/TLS/HTTP and excludes endpoint DNS resolution.
Only the monitored interface owning the Windows route to that endpoint gets a
probe; other monitored interfaces show Not Checked. Route/source checks and
IPv4 change notifications invalidate stale results. Probe Failed/Timeout does
not claim that every Internet destination is down.

Shared TCP/TLS/HTTP/route code lives in `rust/network-probe`. Run
`npm run test:probe`, `npm run test:agent`, and `npm test` for core, Agent and
IPC/integration tests. The latest milestone build is
`dist/health-bento-top/win-unpacked/TwinEther.exe`.

## M5 Binding Spike

The standalone Rust CLI in `rust/binding-spike` collects evidence for the full
per-interface Binding Gate alongside the app's limited Default Route mode.
It does not modify routes or Interface Metric.

```powershell
npm run spike:binding -- --list
npm run spike:binding -- --all --repeat 3
npm run spike:binding -- --interface <GUID> --repeat 3
npm run test:binding
```

`--list` performs local discovery only. Each probe uses Source Bind plus
`IP_UNICAST_IF` and verified HTTPS to `api.ipify.org`, with the same endpoint IPv4
for all selected interfaces. JSON output includes socket/route checks, Public IP,
TCP/TLS timings and Counter Delta. Counter Delta is supporting evidence because
other applications and Windows filter interfaces may contribute traffic.

A successful run still reports `gatePassed: false`: two different ISPs and a
repeat after changing Default Route in both directions are required. With one
Ethernet adapter, that gate is **pending**, not failed or passed. DNS resolution
for this CLI uses the OS resolver; it is not another per-interface DNS test.

The executable is `rust/binding-spike/target/release/binding-spike.exe`.
Use the npm runner when building: on the minimal x64 Windows-GNU toolchain it
uses Rust's bundled `lld-link` to generate import libraries without requiring a
separate assembler. This setup is local to the child process. Both the Agent and
CLI reuse `rust/network-probe`; `npm run build:agent` uses the same build helper.

Raw reports contain Public IP and local network information. If saving a report,
use an ignored name such as `binding-report.local.json`:

```powershell
npm run --silent spike:binding -- --all --repeat 3 > binding-report.local.json
```
