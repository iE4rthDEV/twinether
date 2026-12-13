# AGENTS.md

## Project Overview

TwinEther is a Windows 11 app for monitoring Wi-Fi and Ethernet separately and managing network routes within the limits of Windows. The main app runs as a normal user. A separate Helper requests Administrator privileges when changing network settings.

## Tech Stack and Structure

- Electron and electron-vite, with React, TypeScript, Tailwind CSS, shadcn/ui, Radix UI, Lucide, and Motion.
- `src/main/` contains the Electron main process, IPC, scheduling, and route control. `src/preload/` contains the bridge. `src/renderer/` contains the UI. `src/shared/` contains shared types and contracts.
- `rust/network-agent/` provides Windows network discovery and diagnostics over JSON Lines. `rust/network-probe/` contains shared probe code. `rust/metric-helper/` handles route control and recovery.
- `rust/binding-spike/` and `rust/metric-spike/` contain experimental tools. `tests/` and `scripts/` contain automated tests, verification, and build tools. `docs/` contains designs and validation evidence.
- Use Node.js 24 and a Windows x64 Rust toolchain. The npm scripts use the project's Rust runner.

## Common Commands

| Command                                                              | Purpose                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `npm ci`                                                             | Install dependencies from the lockfile when needed.                |
| `npm run build:agent`                                                | Build the network agent before development or tests that need it.  |
| `npm run dev`                                                        | Start the app for development.                                     |
| `npm run typecheck` / `npm run lint`                                 | Check TypeScript / ESLint.                                         |
| `npm test`                                                           | Run Node tests. Build the agent first, as described in the README. |
| `npm run test:agent` / `npm run test:probe`                          | Test the Rust agent / shared network probe.                        |
| `npm run test:helper`                                                | Test the metric helper.                                            |
| `npm run test:ui` / `npm run test:route-ui` / `npm run test:auto-ui` | Test the relevant UI.                                              |
| `npm run build:unpack`                                               | Build the Windows x64 unpacked package with the agent and helper.  |

Choose checks appropriate to the change and its risk. See `README.md` and the relevant milestone design or acceptance documents for details and limitations. Do not reinstall dependencies unnecessarily or edit generated files and `node_modules/` directly.

## Working Guidelines

- **Read only what is needed:** Inspect files and context relevant to the task, including applicable project instructions.
- **Plan before editing:** Explain the approach and important files as appropriate, then complete the authorized task. If the work needs a wider scope, inform the user and preserve unrelated work.
- **Preserve existing work:** Treat changes you did not make as the user's work. Do not revert or delete them without authorization. Notify the user before changing important files or files outside the project.
- **Bugs and validation:** Use bug-triage to assess bugs before fixing them. Choose checks relevant to the change and report what remains unverified.
- **Code and comments:** Write code that a Junior/Mid developer can follow, use descriptive names, and use comments to explain reasons, constraints, or behavior that is not clear from the code. Preserve license notices and source attribution.
- Do not edit generated output or dependency directories such as `out/`, `dist/`, `target/`, or `node_modules/` directly. Use project commands to generate them.
- Preserve the Electron security boundary. The renderer should not have Node integration or Administrator privileges. Validate IPC input and use the existing preload bridge contracts.
- Network probes must bind to the selected interface and check route and source. Do not fall back to unbound requests, count local errors as network failures, or report Unknown as a successful check.
- Real tests that change the Firewall or Interface Metric require the user's permission for each round and must restore the original settings afterwards. Permission to test does not mean the user is ready to respond to UAC.
- For UI work, use the existing components, theme, and accessibility patterns, and verify changes appropriately.

### UAC / Steps Requiring User Action

- Before opening **every** UAC prompt, ask the user "พร้อมกดไหม" and wait until they say they are ready. Do not open it immediately after announcing the step. This applies to installers and test scripts too.
- State clearly which step is being performed and whether the user should press Yes or No. For a delayed-response case, also state how many minutes to wait before pressing.
- Permission to test Metric or Firewall is not the same as readiness to respond to UAC. Check readiness separately for every prompt, including installer and fixture prompts.

## Pull Requests

- Use an English Conventional Commit title. Write the body in Thai with technical English terms, using a concise summary and Changes, Validation, or Remaining validation sections appropriate to the change.

## Agent Skills

### Issue tracker

Issues are tracked in GitHub Issues for iE4rthDEV/twinether. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the standard five triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. See `docs/agents/domain.md`.
