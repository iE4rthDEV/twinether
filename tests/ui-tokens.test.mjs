import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync(
  new URL('../src/renderer/src/assets/main.css', import.meta.url),
  'utf8'
).replaceAll('\r\n', '\n')

function tokens(selector) {
  const start = css.indexOf(`${selector} {`)
  assert.ok(start >= 0, `${selector} is missing`)
  const block = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value])
  )
}

function luminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

const light = tokens(':root')
const dark = tokens(":root[data-theme='dark']")
const SURFACES = ['bg', 'surface', 'surface-subtle']
// These also draw chart lines and focus rings, where 3:1 would be enough.
const TEXT = ['ink', 'ink-2', 'link', 'wifi', 'ethernet', 'success', 'warning', 'danger']

test('the contrast formula matches the WCAG reference value', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21)
})

test('both themes define the same color tokens', () => {
  assert.ok(Object.keys(light).length >= 16)
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort())
})

for (const [theme, values] of Object.entries({ light, dark })) {
  test(`${theme} colors meet WCAG AA contrast on every surface`, () => {
    const check = (color, surface, minimum) => {
      const ratio = contrast(values[color], values[surface])
      assert.ok(
        ratio >= minimum,
        `${theme} --${color} on --${surface}: ${ratio.toFixed(2)} is below ${minimum}`
      )
    }
    for (const surface of SURFACES) {
      for (const color of TEXT) check(color, surface, 4.5)
      check('control-line', surface, 3)
    }
    check('on-action', 'action', 4.5)
    check('on-action', 'action-hover', 4.5)
  })
}
