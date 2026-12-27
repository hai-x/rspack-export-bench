import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism, cpus, platform, arch, release } from 'node:os'
import { resolve } from 'node:path'
import pkg from '../package.json' with { type: 'json' }
import { options } from './options.mjs'
import { build } from './build.mjs'
import { runEngine } from './runner.mjs'
import { analyze } from './stats.mjs'
import { report } from './report.mjs'

const config = options(process.argv.slice(2))
const dir = resolve('.bench', 'bundles')
const environment = {
  timestamp: new Date().toISOString(),
  commit: process.env.GITHUB_SHA,
  run: process.env.GITHUB_RUN_ID,
  system: [platform(), arch(), release()].join(' '),
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: availableParallelism(),
  node: process.version,
  v8: process.versions.v8,
  dependencies: pkg.devDependencies
}
const artifacts = []
for (const scenario of config.scenarios) {
  console.log('Building', scenario)
  artifacts.push(...await build(dir, scenario, config))
}

const samples = []
mkdirSync('results', { recursive: true })
const columns = ['engine', 'scenario', 'variant', 'round', 'position', 'load', 'execute', 'result']
writeFileSync('results/samples.csv', columns.join(',') + '\n')
function record(sample) {
  samples.push(sample)
  appendFileSync('results/samples.csv', columns.map(key => sample[key]).join(',') + '\n')
}

for (const engine of config.engines) {
  environment[engine] = await runEngine(engine, dir, artifacts, config, record)
}
const data = { environment, config, artifacts, samples, ...analyze(samples, config.seed) }
const summary = report(data)
writeFileSync('results/results.json', JSON.stringify(data, null, 2) + '\n')
writeFileSync('results/summary.md', summary)
console.log(summary)
