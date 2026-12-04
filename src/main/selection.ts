import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function normalizeInterfaceId(id: unknown): string {
  if (typeof id !== 'string' || !GUID.test(id)) throw new Error('Invalid interface ID')
  return id.toLowerCase()
}

function normalizeSelection(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('Invalid interface selection')
  return [...new Set(value.map(normalizeInterfaceId))]
}

export function loadSelection(file: string): string[] {
  try {
    return normalizeSelection(JSON.parse(readFileSync(file, 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

export function saveSelection(file: string, value: unknown): void {
  const ids = normalizeSelection(value)
  mkdirSync(dirname(file), { recursive: true })
  const temporary = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temporary, JSON.stringify(ids) + '\n', { flag: 'wx' })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
}
