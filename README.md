# TwinEther

> Two links, one view.

TwinEther is a personal Windows 11 desktop app for running Wi-Fi and Ethernet side by side. It starts by showing the real health of each link (adapter, gateway, DNS, internet, traffic), then grows into Speedify-style route control within what is possible without an external server.

**Status:** M6 diagnostics (including real portal expiry/recovery), M7 installer, and [M8 manual switching](docs/design/m8-design-th.md) are delivered. [M9 Auto Failover](docs/design/m9-design-th.md) passes installed Admin switching, real per-interface Firewall-driven failover/failback, heartbeat/owner-loss watchdogs, and baseline restoration. Physical disconnect, sleep/resume and further negative acceptance remain pending. It adds a session-scoped elevated Helper, bounded failover/failback policy, and recovery. The M9 installer installs per-machine into Program Files with Administrator approval; the main app still runs as a normal user. M7 was not tested on a clean VM; M3 one-week validation is complete and a literal overnight soak is not planned.

## Stack

- Electron + electron-vite
- React + TypeScript + Tailwind CSS + shadcn/ui + Lucide + Motion
- Rust agent (`windows-rs`), talking to Electron over stdin/stdout with JSON Lines

## Roadmap

| Milestone | What you get                                                 |
| --------- | ------------------------------------------------------------ |
| M0        | Learn alongside implementation throughout M1–M11             |
| M1        | Skeleton: Electron and the Rust agent talk over JSONL        |
| M2        | Discovery: every adapter with status, IP, gateway and DNS    |
| M3        | Traffic: real-time Mbps per interface (**Release 1**)        |
| M4        | Local health: gateway and DNS                                |
| M5        | Internet health per interface (binding spike)                |
| M6        | Diagnostics: packet loss, captive portal, event log          |
| M7        | Windows installer (**Release 2, MVP**)                       |
| M8–M11    | Route control: manual switch, auto failover, per-app routing |

## Project layout

```text
twinether/
├── docs/                  # Project brief and decisions
├── src/                   # electron-vite app (main, preload, renderer)
└── rust/network-agent/    # Rust agent
```

## Docs

- [Documentation index](docs/README.md)
- [Project brief v2 (Thai)](docs/project-brief-th-v2.md)
- [UX/UI refresh and validation (Thai)](docs/design/ux-refresh-th.md)
- [M9 Auto Failover design and validation (Thai)](docs/design/m9-design-th.md)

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

See the Thai walkthroughs for [M1](docs/guides/m1-walkthrough-th.md), [M2](docs/guides/m2-walkthrough-th.md),
[M3](docs/guides/m3-walkthrough-th.md), [M4](docs/guides/m4-walkthrough-th.md), [M5](docs/guides/m5-walkthrough-th.md),
[M6](docs/guides/m6-walkthrough-th.md), [M7](docs/guides/m7-walkthrough-th.md),
[M8–M9](docs/guides/m8-m9-walkthrough-th.md), and [M10 Portal DNS](docs/guides/m10-portal-dns-walkthrough-th.md).

## Internet Health in the app

Internet Health starts/stops with Monitoring. Every selected connected IPv4
interface uses its own configured DNS server and verified HTTPS to api.ipify.org,
with Source Bind plus IP_UNICAST_IF for both DNS and TCP. Probes never fall back
to an unbound/default-route request. Constrained route/source checks and change
notifications invalidate stale results.

Each interface polls 10 seconds after its previous result. Two bounded Internet
workers and at most two renderer requests keep a slow or broken link from
blocking healthy links or traffic monitoring. HTTPS Latency includes TCP/TLS/HTTP
and excludes DNS; it is not an ICMP RTT. Probe Failed/Timeout describes the tested
endpoint and does not claim every Internet destination is down. IPv6-only and
local-only interfaces are reported as unsupported.

Shared DNS/TCP/TLS/HTTP/route code lives in rust/network-probe. Run
npm run test:probe, npm run test:agent, and npm test for core, Agent and
IPC/integration tests. The packaged app is dist/win-unpacked/TwinEther.exe.

## Diagnostics (M6)

Gateway Packet Loss uses up to 24 actual ICMP outcomes from the last 120 seconds,
with at least 10 probes required. It shows Unknown while warming up, when data
is stale/unavailable, or after a disconnect/source change. Local IPC errors are
not counted as lost packets. The target is the Gateway, not the entire Internet.

Captive Portal detection uses interface-bound DNS and plain HTTP to
`http://www.msftconnecttest.com/connecttest.txt`. Exact expected content means
no portal was detected; a valid HTTP redirect or HTTP 511 means Login Required.
Timeouts, unexpected bodies, endpoint errors, and stale results mean Unknown.
It never follows redirects, logs in, exposes the redirect URL, or retries unbound.
Two bounded portal workers are separate from HTTPS/local probes and traffic.

See [M6 acceptance and remaining external validation](docs/acceptance/m6-acceptance-th.md).
After building the Agent, run `npm test`, `npm run test:agent`, `npm run test:probe`,
and `npm run test:binding`. `npm run test:ui` builds the renderer and runs mock UI,
lifecycle and accessibility checks using installed Microsoft Edge. `npm run test:live`
checks an existing M6 package with isolated app config and the currently connected
physical adapters. Its default executable is
`dist/m6-diagnostics/win-unpacked/TwinEther.exe`; an alternate path can be supplied
with `npm run test:live -- <path-to-exe>`.

## Session Event Log (M6)

The Events sidebar page records connected/disconnected, Gateway lost/restored,
and Internet Probe failed/restored transitions for monitored interfaces only.
The first observation establishes a baseline; repeated results, Unknown and
unavailable checks do not generate outage events. A disconnected adapter does
not also generate Gateway/Internet loss events from stale probe results.

The log keeps the newest 500 entries in memory, newest first in the UI. Stop
freezes the history; the next successful Start clears it. Navigation and theme
changes preserve the current log. Closing the app or restarting the Agent resets
the workspace and its log. No disk history or export is included.

Run `node --test tests/network-events.test.mjs` for transition, session isolation
and capacity checks, including two simulated days of transitions.

## M5 Binding Spike

The standalone Rust CLI in `rust/binding-spike` collects per-interface Binding Gate
evidence independently from the app's normal Internet Health monitoring.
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

The CLI keeps its original gatePassed: false flag for historical compatibility;
it is an evidence collector, not the app's feature switch. Dual-ISP and both-way
default-route switching evidence passed on 2026-12-05. DNS resolution for this
standalone CLI uses the OS resolver; the production Agent uses per-interface DNS.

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
