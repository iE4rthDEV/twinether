import { createInterface } from 'node:readline'

process.stdout.write('bad json\n{"type":"event",')
setTimeout(() => {
  process.stdout.write('"event":"ready","data":{},"timestamp":"2026-12-03T00:00:00Z"}\n')
}, 20)

const inputs = createInterface({ input: process.stdin })
let previous
inputs.on('line', (line) => {
  const { id, command } = JSON.parse(line)
  const response = JSON.stringify({ type: 'response', id, success: true, data: id }) + '\n'
  switch (process.argv[2]) {
    case 'pair':
      if (previous) {
        process.stdout.write(response + previous)
        previous = undefined
      } else previous = response
      break
    case 'exit':
      process.exit(7)
      break
    case 'silent':
      break
    default:
      if (command === 'ping') process.stdout.write(response)
  }
})
