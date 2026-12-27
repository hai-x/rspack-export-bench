import { randomFor } from './fixtures.mjs'

function quantile(sorted, p) {
  const index = (sorted.length - 1) * p
  const start = Math.floor(index)
  return sorted[start] + (sorted[Math.ceil(index)] - sorted[start]) * (index - start)
}

function sorted(values) {
  return [...values].sort((a, b) => a - b)
}

export function describe(values) {
  const ordered = sorted(values)
  const mean = values.reduce((s, x) => s + x, 0) / values.length
  const sd = Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (values.length - 1))
  return {
    median: quantile(ordered, 0.5), p95: quantile(ordered, 0.95), mean, sd,
    cv: mean ? (100 * sd) / mean : null
  }
}

export function pairedChange(control, experiment, seed) {
  const delta = control.map((x, index) => 100 * (experiment[index] / x - 1))
  if (!delta.every(Number.isFinite)) return null
  const median = quantile(sorted(delta), 0.5)
  if (delta.length < 10) return { median, interval: null }
  const random = randomFor(seed)
  const resampled = sorted(Array.from({ length: 2000 }, () => {
    const sample = delta.map(() => delta[Math.floor(random() * delta.length)])
    return quantile(sorted(sample), 0.5)
  }))
  return { median, interval: [quantile(resampled, 0.025), quantile(resampled, 0.975)] }
}

export function analyze(samples, seed) {
  const ordered = samples.toSorted((a, b) => a.round - b.round)
  const groups = Map.groupBy(ordered, row => [row.engine, row.scenario, row.variant].join('/'))
  const timings = []
  const comparisons = []
  for (const rows of groups.values()) {
    const { engine, scenario, variant } = rows[0]
    const load = rows.map(row => row.load)
    const execute = rows.map(row => row.execute)
    timings.push({ engine, scenario, variant, load: describe(load), execute: describe(execute) })
    const controls = {
      'array-getters': ['object-getters'],
      rspack: ['object-getters'],
      'array-same': ['rspack', 'array-getters'],
      'array-values': ['array-same', 'rspack']
    }
    for (const control of controls[variant] ?? []) {
      const baseline = groups.get([engine, scenario, control].join('/'))
      comparisons.push({
        engine, scenario, control, variant,
        execute: pairedChange(baseline.map(row => row.execute), execute, seed)
      })
    }
  }
  const sortKey = x => [x.scenario, x.variant].join('/')
  const byName = (a, b) => sortKey(a).localeCompare(sortKey(b))
  return { timings: timings.sort(byName), comparisons: comparisons.sort(byName) }
}
