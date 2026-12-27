import { parseArgs } from 'node:util'
import { scenarios } from './fixtures.mjs'

export function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      engine: { type: 'string', default: 'both' },
      scenario: { type: 'string', default: 'tree' },
      depth: { type: 'string', default: '5' },
      samples: { type: 'string', default: '30' },
      warmups: { type: 'string', default: '2' },
      seed: { type: 'string', default: '15936' }
    }
  })
  const integer = (key, low, high) => {
    const value = Number(values[key])
    if (!/^\d+$/.test(values[key]) || value < low || value > high) {
      throw new Error('--' + key + ' must be an integer from ' + low + ' to ' + high)
    }
    return value
  }
  const { engine, scenario } = values
  if (!['both', 'node', 'chromium'].includes(engine)) throw new Error('Unknown engine ' + engine)
  if (!['tree', 'all', ...scenarios].includes(scenario)) throw new Error('Unknown scenario ' + scenario)
  return {
    engines: engine === 'both' ? ['node', 'chromium'] : [engine],
    scenarios: scenario === 'all' ? scenarios : scenario === 'tree' ? ['esm', 'cjs'] : [scenario],
    depth: integer('depth', 1, 5),
    samples: integer('samples', 2, 100),
    warmups: integer('warmups', 0, 10),
    seed: integer('seed', 0, 4294967295)
  }
}
