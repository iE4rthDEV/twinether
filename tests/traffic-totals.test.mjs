import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeTraffic } from '../src/renderer/src/lib/traffic-totals.ts'

const live = { interfaceId: 'lan', state: 'live', downloadMbps: 8.5, uploadMbps: 1.25 }
const offline = { interfaceId: 'wifi', state: 'offline', downloadMbps: null, uploadMbps: null }

test('an offline selected adapter does not hide traffic from a live adapter', () => {
  assert.deepEqual(summarizeTraffic([live, offline]), {
    downloadMbps: 8.5,
    uploadMbps: 1.25,
    liveCount: 1,
    totalCount: 2
  })
})

test('all live adapters contribute their unrounded download and upload rates', () => {
  assert.deepEqual(
    summarizeTraffic([live, { ...live, interfaceId: 'wifi', downloadMbps: 2.25, uploadMbps: 0.5 }]),
    {
      downloadMbps: 10.75,
      uploadMbps: 1.75,
      liveCount: 2,
      totalCount: 2
    }
  )
})

test('valid live zero traffic is zero even when another adapter is offline', () => {
  assert.deepEqual(summarizeTraffic([{ ...live, downloadMbps: 0, uploadMbps: 0 }, offline]), {
    downloadMbps: 0,
    uploadMbps: 0,
    liveCount: 1,
    totalCount: 2
  })
})

test('all offline or pending samples produce missing totals rather than a false zero', () => {
  for (const samples of [[], [offline], [offline, undefined, { ...offline, state: 'sampling' }]]) {
    assert.deepEqual(summarizeTraffic(samples), {
      downloadMbps: null,
      uploadMbps: null,
      liveCount: 0,
      totalCount: samples.length
    })
  }
})

test('a missing sample still counts toward the number of monitored adapters', () => {
  assert.deepEqual(summarizeTraffic([live, undefined]), {
    downloadMbps: 8.5,
    uploadMbps: 1.25,
    liveCount: 1,
    totalCount: 2
  })
})

test('invalid or incomplete rates exclude the entire sample from both totals', () => {
  for (const invalid of [
    { ...live, downloadMbps: null },
    { ...live, uploadMbps: null },
    { ...live, downloadMbps: NaN },
    { ...live, uploadMbps: Infinity },
    { ...live, downloadMbps: -1 },
    { ...live, uploadMbps: -1 }
  ]) {
    assert.deepEqual(summarizeTraffic([live, invalid]), {
      downloadMbps: 8.5,
      uploadMbps: 1.25,
      liveCount: 1,
      totalCount: 2
    })
  }
})

test('non-live samples with stale numeric rates never contribute', () => {
  assert.deepEqual(
    summarizeTraffic([
      { ...live, state: 'offline' },
      { ...live, state: 'unavailable' },
      { ...live, state: 'sampling' }
    ]),
    {
      downloadMbps: null,
      uploadMbps: null,
      liveCount: 0,
      totalCount: 3
    }
  )
})
