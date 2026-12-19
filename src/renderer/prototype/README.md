# TwinEther UI overhaul: prototype reference

This folder preserves the throwaway prototype and token research for [specification #37](https://github.com/iE4rthDEV/twinether/issues/37). It is a review reference, not production UI; do not copy its mock state machine into the application.

Open `src/renderer/prototype/twinether-ui-prototype.html` in a browser from the project checkout. The bundled font references resolve when the existing project dependencies are installed; if they are absent, the prototype falls back to system fonts. All network values, UAC, routes, monitoring and hosts operations shown here are simulated in memory.

- `docs/design/twinether-token-mapping-th.md` documents TwinEther baseline and proposed semantic mapping.
- `docs/design/discord-design-tokens.md` contains raw declarations from one public Discord website asset, not a verified Discord client design system. The file is large; inspect the raw file if the GitHub preview omits it.
- `docs/design/twinether-ui-overhaul-spec-th.md` is a snapshot of the issue at the time this reference was created. Issue #37 is the canonical spec; statements in the snapshot about references being uncommitted describe its original publication time.

Use the captured design as evidence alongside the spec and committed project contracts. Keep the Agent, Helper and IPC security boundaries and obtain the required separate test permissions for real system changes.
