// Compatibility entry point for the standalone spike.
process.argv.splice(2, 0, 'binding-spike')
await import('./rust-runner.mjs')
