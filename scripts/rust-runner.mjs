import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const crate = process.argv[2]
if (
  !['binding-spike', 'metric-helper', 'metric-spike', 'network-agent', 'network-probe'].includes(
    crate
  )
)
  throw new Error('Unknown Rust crate')
const mode = process.argv[3]
if (!['run', 'test', 'build'].includes(mode)) throw new Error('Use run, test or build')
const env = { ...process.env }
const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'Path'
const cargoBin = join(env.USERPROFILE ?? '', '.cargo', 'bin')
if (existsSync(cargoBin)) env[pathKey] = cargoBin + ';' + (env[pathKey] ?? '')
const rustc = (args) =>
  execFileSync('rustc', args, { env, windowsHide: true, encoding: 'utf8' }).trim()
const flags =
  env.CARGO_ENCODED_RUSTFLAGS !== undefined
    ? env.CARGO_ENCODED_RUSTFLAGS.split('\x1f').filter(Boolean)
    : (env.RUSTFLAGS ?? '').split(/\s+/).filter(Boolean)
const customDlltool = flags.some(
  (flag) => flag.startsWith('dlltool=') || flag.startsWith('-Cdlltool=')
)
const host = /^host: (.+)$/m.exec(rustc(['-vV']))?.[1]
if (process.platform === 'win32' && host === 'x86_64-pc-windows-gnu' && !customDlltool) {
  const sysroot = rustc(['--print', 'sysroot'])
  const linker = join(sysroot, 'lib', 'rustlib', host, 'bin', 'gcc-ld', 'lld-link.exe')
  if (!existsSync(linker))
    throw new Error('Rust lld-link is missing; install a complete Rust toolchain')
  const source = join(root, 'scripts', 'dlltool-lld.rs')
  const hash = createHash('sha256')
    .update(readFileSync(source))
    .update(sysroot)
    .digest('hex')
    .slice(0, 12)
  const tools = join(root, 'rust', crate, 'target', 'binding-tools')
  mkdirSync(tools, { recursive: true })
  const adapter = join(tools, 'dlltool-lld-' + hash + '.exe')
  if (!existsSync(adapter))
    execFileSync('rustc', [source, '-o', adapter], { env, windowsHide: true, stdio: 'inherit' })
  env.TWINETHER_SPIKE_LLD_LINK = linker
  // Encoded flags preserve spaces in paths. Existing user flags keep their order.
  env.CARGO_ENCODED_RUSTFLAGS = [...flags, '-C', 'dlltool=' + adapter].join('\x1f')
}
const args = [mode, '--locked']
if (mode !== 'test') args.push('--release')
args.push('--manifest-path', join(root, 'rust', crate, 'Cargo.toml'))
if (mode === 'run') args.push('--')
args.push(...process.argv.slice(4))
const result = spawnSync('cargo', args, { cwd: root, env, windowsHide: true, stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
