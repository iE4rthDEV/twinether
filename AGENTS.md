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

See `README.md` and the relevant milestone design or acceptance documents for validation details and limits. Reinstall dependencies only when needed.

## Working Guidelines

- **Read only what is needed:** Inspect relevant files and context, including applicable project instructions.
- **Plan before editing:** Explain the approach and key files as appropriate, then complete the authorized task. If the task needs a wider scope, notify the user and preserve unrelated work.
- **Preserve existing work:** Treat changes you did not make as the user's work. Do not revert or delete them without authorization. Notify the user before changing important files or files outside the project.
- **Bugs and validation:** Assess bugs with bug-triage before fixing them. Choose checks based on the change and its risk. Report what remains unverified.
- **Code and comments:** Write code a Junior/Mid developer can follow. Use descriptive names and explain non-obvious reasons, constraints, or behavior in comments. Preserve license notices and source attribution.
- Do not directly edit generated files, generated directories, or dependency directories such as `out/`, `dist/`, `target/`, or `node_modules/`. Use project commands to generate them.
- Preserve the Electron security boundary. The renderer should not have Node integration or Administrator privileges. Validate IPC input and use the existing preload bridge contracts.
- Network probes must bind to the selected interface and check route and source. Do not fall back to unbound requests, count local errors as network failures, or report Unknown as a successful check.
- Real tests that change the Firewall or Interface Metric require the user's permission for each round and must restore the original settings afterwards.
- For UI work, use the existing components, theme, and accessibility patterns, and verify changes appropriately.

### UAC / Steps Requiring User Action

- Before opening **every** UAC prompt, including prompts from installers, test scripts, and fixtures, ask "พร้อมกดไหม" and wait for the user to confirm readiness. Permission to test Metric or Firewall does not count as readiness.
- State the step and tell the user whether to press Yes or No. For delayed responses, say how many minutes to wait before pressing.

## Pull Requests

- Use an English Conventional Commit title. Write the body in Thai with technical English terms, using a concise summary and Changes, Validation, or Remaining validation sections appropriate to the change.

## Agent Skills

### Issue tracker

Issues are tracked in GitHub Issues for iE4rthDEV/twinether. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the standard five triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. See `docs/agents/domain.md`.
