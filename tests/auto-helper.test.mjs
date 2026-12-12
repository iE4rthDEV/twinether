import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { AutoHelper } from '../src/main/auto-helper.ts'

class Bridge extends EventEmitter {
  stdin = new PassThrough()
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false
  requests = []
  defer = false
  constructor() {
    super()
    this.stdin.on('data', (bytes) => {
      const request = JSON.parse(String(bytes))
      this.requests.push(request)
      if (!this.defer) this.answer(request)
    })
  }
  answer(request) {
    this.stdout.write(JSON.stringify({ id: request.id, ok: true, data: {} }) + '\n')
  }
  connected() {
    this.stdout.write('{"event":"connected"}\n')
  }
  kill() {
    this.killed = true
    return true
  }
}
test('late close/error/connected from a cancelled bridge cannot affect its replacement', async (t) => {
  const children = [],
    losses = []
  const helper = new AutoHelper('fixture', () => {
    const child = new Bridge()
    children.push(child)
    return child
  })
  helper.onLost = (reason) => losses.push(reason)
  t.after(() => {
    helper.close()
    for (const child of children) child.emit('close')
  })
  const oldStart = assert.rejects(helper.start('a', 'b'), /CANCELLED/)
  helper.close()
  await oldStart
  const nextStart = helper.start('a', 'b')
  children[1].connected()
  await nextStart
  children[1].defer = true
  const pending = helper.request('activate', 'backup')
  children[0].stdout.write('{"event":"connected"}\n{"event":"error","error":"old failure"}\n')
  children[0].emit('close')
  children[1].answer(children[1].requests.at(-1))
  await pending
  assert.deepEqual(losses, [])
  assert.equal(children[1].requests.filter((r) => r.command === 'commit').length, 1)
})
