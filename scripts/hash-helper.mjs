// Writes <helper>.sha256 next to the built Helper so the app can detect a swapped or
// corrupted binary before it asks Windows for Administrator rights.
// This is NOT a signature: someone who can replace the exe can usually replace this file too.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const exe = join(root, 'rust', 'metric-helper', 'target', 'release', 'metric-helper.exe')
const digest = createHash('sha256').update(readFileSync(exe)).digest('hex')
writeFileSync(exe + '.sha256', digest + '\n')
console.log(`metric-helper.exe sha256 ${digest}`)
