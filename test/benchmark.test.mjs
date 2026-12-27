import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from '../src/build.mjs'
import { scenarios } from '../src/fixtures.mjs'
import { options } from '../src/options.mjs'
import { runEngine } from '../src/runner.mjs'
import { analyze, describe, pairedChange } from '../src/stats.mjs'
import { prepare } from '../src/variants.mjs'

test('defaults reproduce the six-way tree and reject invalid inputs', () => {
  const config = options([])
  assert.deepEqual(config.scenarios, ['esm', 'cjs'])
  assert.equal((6 ** (config.depth + 1) - 1) / 5, 9331)
  for (const args of [['--depth', '6'], ['--samples', '1'], ['--seed', '1.1'], ['--warmups', ''],
    ['--scenario', '../'], ['--engine', 'shell']]) {
    assert.throws(() => options(args))
  }
})

test('unrecognized export registration fails before timing', () => {
  const input = '__webpack_require__.d = f; __webpack_require__.d(__webpack_exports__, {default: () => fn()});'
  assert.throws(() => prepare(input, { scenario: 'esm', modules: 1, bindings: 1, live: 0 }))
})

test('mixed and barrel variants preserve the live bindings and count the intended descriptors', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'rspack-export-bench-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const scenario of scenarios) {
    const artifacts = await build(dir, scenario, { depth: 1, seed: 15936 })
    const byName = Object.fromEntries(artifacts.map(item => [item.variant, item]))
    for (const item of artifacts) {
      assert.equal(item.result, 8)
      assert.equal(item.values + item.getters, item.bindings)
      assert.equal(item.modules, scenario === 'barrel' ? 14 : 7)
    }
    if (scenario === 'cjs') {
      assert.deepEqual(Object.keys(byName), ['cjs'])
      continue
    }
    assert.equal(byName['object-getters'].values, 0)
    assert.equal(byName['array-getters'].values, 0)
    assert.equal(byName['array-same'].values, byName.rspack.values)
    if (scenario === 'esm') {
      assert.equal(byName.rspack.values, 7)
      assert.equal(byName['array-values'], undefined)
    } else {
      assert.equal(byName['array-values'].values, { barrel: 14, mixed90: 63, mixed50: 35 }[scenario])
      assert.ok(byName['array-values'].values > byName.rspack.values)
    }
  }
})

test('a warmup does not enter Node samples', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'rspack-export-bench-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = { depth: 1, seed: 1, warmups: 1, samples: 2 }
  const artifacts = await build(dir, 'cjs', config)
  const rows = []
  await runEngine('node', dir, artifacts, config, row => rows.push(row))
  assert.deepEqual(rows.map(row => row.round), [1, 2])
  assert.ok(rows.every(row => row.result === 8))
})

test('changes pair samples by round, handle zero resolution and reproduce intervals', () => {
  assert.equal(describe([4, 3, 1, 2]).median, 2.5)
  assert.equal(pairedChange([0], [1], 50), null)
  const control = Array(10).fill(4)
  assert.deepEqual(pairedChange(control, Array(10).fill(3), 42), { median: -25, interval: [-25, -25] })
  const sample = (variant, round, execute) => ({ engine: 'node', scenario: 'esm', variant, round, execute, load: 1 })
  const data = analyze([
    sample('array-getters', 2, 5), sample('object-getters', 1, 4),
    sample('array-getters', 1, 2), sample('object-getters', 2, 10)
  ], 42)
  assert.deepEqual(data.comparisons[0].execute, { median: -50, interval: null })
})
