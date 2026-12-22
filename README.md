# TwinEther

> Two links, one view.

TwinEther is a personal Windows 11 desktop app that runs Wi-Fi and Ethernet side by side. It shows adapter, gateway, DNS, internet, and traffic health per link, and provides Speedify-style route control within the limits of running without an external server.

**Status** — M6 diagnostics (including real portal expiry/recovery), the M7 installer, and [M8 manual switching](docs/design/m8-design-th.md) are delivered.

[M9 Auto Failover](docs/design/m9-design-th.md) adds a session-scoped elevated Helper, bounded failover/failback, and recovery. Validation passed for installed Admin switching, real per-interface Firewall-driven failover/failback, heartbeat and owner-loss watchdogs, and baseline restoration. Physical disconnect, sleep/resume, and further failure-case acceptance tests are pending.

The M9 installer installs per-machine into Program Files with Administrator approval. The main app runs as a normal user. M7 still lacks clean VM testing. M3 completed one-week validation and has no overnight soak planned.

**UI rebuild** — the previous UI was removed on `develop` and the app currently opens the rebuilt UI. All features are back and pass the mocked UI checks. Monitoring with real adapters and a manual switch and restore through real UAC prompts also passed with an unpacked package. An in-place upgrade, enabling Portal DNS, and starting and stopping Auto Failover also passed on the installed app. A failover caused by a real link loss has not been validated with the new UI, so do not release this state. See the [redesign plan](docs/design/twinether-win11-redesign-plan-th.md). The last complete UI is at tag `ui-v1`. Descriptions of screens below refer to that version.

## Stack

- Electron + electron-vite
- React + TypeScript + Tailwind CSS + shadcn/ui + Lucide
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
- [Windows 11 redesign plan and validation (Thai)](docs/design/twinether-win11-redesign-plan-th.md)
- [Earlier UX/UI refresh and validation (Thai)](docs/design/ux-refresh-th.md)
- [M9 Auto Failover design and validation (Thai)](docs/design/m9-design-th.md)

## Development

Use Node.js 24 and an x64 Windows Rust toolchain. The npm runner locates Cargo
and handles import libraries for the minimal Windows-GNU toolchain.

```powershell
npm ci
npm run build:agent
npm run dev
```

Build the agent before running `npm test`. Lint with `npm run lint`.
Run `npm run build:unpack` to package the Windows x64 app with the agent.
The unpacked app is at `dist/win-unpacked/TwinEther.exe`.

The lockfile pins the build chain. npm overrides require patched versions of
`tar`, `@electron/universal`, and the build chain's `minimatch` 10 dependency
until upstream adopts compatible fixes. Recheck Windows packaging when changing
these overrides.

See the Thai walkthroughs for [M1](docs/guides/m1-walkthrough-th.md), [M2](docs/guides/m2-walkthrough-th.md),
[M3](docs/guides/m3-walkthrough-th.md), [M4](docs/guides/m4-walkthrough-th.md), [M5](docs/guides/m5-walkthrough-th.md),
[M6](docs/guides/m6-walkthrough-th.md), [M7](docs/guides/m7-walkthrough-th.md),
[M8–M9](docs/guides/m8-m9-walkthrough-th.md), and [M10 Portal DNS](docs/guides/m10-portal-dns-walkthrough-th.md).

## Internet Health in the app

Internet Health runs while Monitoring is active. Each selected, connected IPv4
interface uses its configured DNS server and verified HTTPS to api.ipify.org.
DNS and TCP both use Source Bind and IP_UNICAST_IF. Probes never fall back to
unbound or default-route requests. Constrained route and source checks and
change notifications invalidate stale results.

Each interface polls 10 seconds after its previous result. Two bounded Internet
workers and at most two renderer requests keep slow or broken links from blocking
healthy links or traffic monitoring. HTTPS Latency measures TCP/TLS/HTTP only,
excluding DNS and ICMP RTT. Probe Failed/Timeout applies only to the tested
endpoint. The app reports IPv6-only and local-only interfaces as unsupported.

Shared DNS/TCP/TLS/HTTP/route code lives in rust/network-probe. Run
npm run test:probe, npm run test:agent, and npm test for core, Agent and
IPC/integration tests. The packaged app is dist/win-unpacked/TwinEther.exe.

## Diagnostics (M6)

Gateway Packet Loss uses up to 24 actual ICMP outcomes from the last 120 seconds.
It measures only the Gateway and requires at least 10 probes. It reports Unknown
during warm-up, when data is stale or unavailable, or after a disconnect or
source change. Local IPC errors never count as lost packets.

Captive Portal detection uses interface-bound DNS and plain HTTP to
`http://www.msftconnecttest.com/connecttest.txt`. Exact expected content means
no portal was detected; a valid HTTP redirect or HTTP 511 means Login Required.
Timeouts, unexpected bodies, endpoint errors, and stale results mean Unknown.
It never follows redirects, logs in, exposes the redirect URL, or retries unbound.
Two bounded portal workers run separately from HTTPS/local probes and traffic.

See [M6 acceptance and remaining external validation](docs/acceptance/m6-acceptance-th.md).
After building the Agent, run `npm test`, `npm run test:agent`, `npm run test:probe`,
and `npm run test:binding`. `npm run test:ui` builds the renderer and uses installed
Microsoft Edge with a mocked bridge. `npm run test:live`
checks an existing package with isolated app config and connected physical
adapters. The default executable is `dist/win-unpacked/TwinEther.exe`.
To test another executable, run `npm run test:live -- <path-to-exe>`.

## Session Event Log (M6)

The Events sidebar records connected/disconnected, Gateway lost/restored, and
Internet Probe failed/restored transitions for monitored interfaces only.
The first observation sets the baseline. Repeated results, Unknown, and
unavailable checks never trigger outage events. After disconnect, stale probes
never trigger Gateway or Internet loss events.

The log keeps the latest 500 entries in memory and shows the newest first. Stop
freezes the log. The next successful Start clears it. Navigation and theme
changes preserve the log. Closing the app or restarting the Agent resets the
workspace and log. The log has no disk history or export.

Run `node --test tests/network-events.test.mjs` for transition, session isolation
and capacity checks, including two simulated days of transitions.

## M5 Binding Spike

The standalone Rust CLI in `rust/binding-spike` collects per-interface Binding Gate
evidence outside the app's Internet Health monitoring. It does not modify routes
or Interface Metric.

```powershell
npm run spike:binding -- --list
npm run spike:binding -- --all --repeat 3
npm run spike:binding -- --interface <GUID> --repeat 3
npm run test:binding
```

`--list` performs local discovery only. Each probe uses Source Bind,
`IP_UNICAST_IF`, and verified HTTPS to `api.ipify.org`. All selected interfaces
use the same endpoint IPv4. JSON output includes socket/route checks, Public IP,
TCP/TLS timings, and Counter Delta. Treat Counter Delta as supporting evidence.
Other apps and Windows filter interfaces may contribute traffic.

The CLI keeps gatePassed: false for historical compatibility. The flag does not
control app features. Dual-ISP and default-route switching in both directions
passed on 2026-12-05. The CLI uses the OS resolver for DNS. The production Agent
uses per-interface DNS.

The executable is `rust/binding-spike/target/release/binding-spike.exe`.
Build with the npm runner. On minimal x64 Windows-GNU, it generates import
libraries with Rust's bundled `lld-link` and requires no separate assembler.
The setup applies only to the child process. The Agent and CLI share
`rust/network-probe`. `npm run build:agent` uses the same build helper.

Raw reports contain Public IP and local network information. If saving a report,
use an ignored name such as `binding-report.local.json`:

```powershell
npm run --silent spike:binding -- --all --repeat 3 > binding-report.local.json
```
