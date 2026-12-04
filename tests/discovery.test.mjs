import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'
import { loadSelection, saveSelection } from '../src/main/selection.ts'

const powershell = (script) =>
  execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true
  })

test(
  'Windows discovery returns stable, unique GUIDs and matches active IP configuration',
  { timeout: 20_000 },
  async (t) => {
    const agent = new Agent(
      join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')
    )
    const ready = new Promise((resolve, reject) => {
      agent.onStatus = (status) => {
        if (status === 'ready') resolve()
        if (status === 'unavailable') reject(new Error('Agent unavailable'))
      }
    })
    t.after(() => agent.stop())
    agent.start()
    await ready
    const interfaces = await agent.request('get_network_interfaces')
    assert.ok(interfaces.length > 0)
    assert.equal(new Set(interfaces.map(({ id }) => id)).size, interfaces.length)
    for (const adapter of interfaces) {
      assert.match(adapter.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
      assert.ok(['wifi', 'ethernet', 'other'].includes(adapter.type))
      assert.ok(['connected', 'disconnected', 'disabled', 'unknown'].includes(adapter.status))
      assert.ok(Array.isArray(adapter.dns))
      assert.equal(typeof adapter.isPhysical, 'boolean')
    }
    const detail = await agent.request('get_interface_details', undefined, {
      interfaceId: interfaces[0].id
    })
    assert.deepEqual(detail, interfaces[0])
    await assert.rejects(agent.request('get_interface_details'), /interfaceId is required/)
    await assert.rejects(
      agent.request('get_interface_details', undefined, { interfaceId: 'missing' }),
      /Interface not found/
    )

    const expected = JSON.parse(
      powershell(`
    $records = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True' |
      Where-Object { $_.DefaultIPGateway -and $_.IPAddress -match '^\\d+\\.' } |
      ForEach-Object {
        @{
          id = $_.SettingID.Trim('{}').ToLowerInvariant()
          ipv4 = @($_.IPAddress -match '^\\d+\\.')
          gateway = @($_.DefaultIPGateway)
          dns = @($_.DNSServerSearchOrder | Where-Object { $_ })
        }
      })
    ConvertTo-Json -InputObject $records -Compress
  `)
    )
    const ipconfig = execFileSync('ipconfig.exe', ['/all'], { encoding: 'utf8', windowsHide: true })
    for (const config of expected) {
      const adapter = interfaces.find((candidate) => candidate.id === config.id)
      assert.ok(adapter, 'active Windows adapter must be present')
      assert.equal(adapter.status, 'connected')
      assert.ok(config.ipv4.includes(adapter.ipv4) && ipconfig.includes(adapter.ipv4))
      assert.ok(config.gateway.includes(adapter.gateway) && ipconfig.includes(adapter.gateway))
      assert.ok(config.dns.every((dns) => adapter.dns.includes(dns) && ipconfig.includes(dns)))
    }

    const rescanned = await agent.request('get_network_interfaces')
    assert.deepEqual(rescanned.map(({ id }) => id).sort(), interfaces.map(({ id }) => id).sort())
  }
)

test('selection survives reloading and replacing the config, with invalid writes preserving it', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'twinether-selection-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'nested', 'interface-selection.json')
  const id = '8a77fc60-a001-4fb5-9164-dcdf52a83013'
  assert.deepEqual(loadSelection(file), [])
  saveSelection(file, [id.toUpperCase(), id])
  assert.deepEqual(loadSelection(file), [id])
  assert.throws(() => saveSelection(file, ['bad-guid']), /Invalid interface ID/)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [id])
  saveSelection(file, [])
  assert.deepEqual(loadSelection(file), [])
  writeFileSync(file, '{', 'utf8')
  assert.throws(() => loadSelection(file), SyntaxError)
})
