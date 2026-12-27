function percent(value) {
  return value == null ? '—' : value.toFixed(2) + '%'
}

export function report({ config, environment: env, artifacts, timings, comparisons }) {
  const lines = [
    '# Rspack Export Bench',
    '',
    'Rspack ' + env.dependencies['@rspack/core'] + ' · Node ' + env.node +
      (env.chromium ? ' · Chromium ' + env.chromium : ''),
    '',
    env.system + ' · ' + env.cpu + ' · ' + env.cores + ' logical CPUs',
    '',
    'Depth ' + config.depth + ' · ' + config.samples + ' measured rounds · ' +
      config.warmups + ' warmups · seed ' + config.seed,
    '',
    'Only `rspack` and `cjs` use unmodified Rspack registration. All bundles use the same SWC minification.',
    '',
    'Changes are medians of within-round execution time ratios minus one. Negative is faster. ' +
      '95% bootstrap intervals are shown for at least 10 rounds. Intervals crossing zero are inconclusive.',
    ''
  ]
  const row = (...fields) => lines.push('| ' + fields.join(' | ') + ' |')
  for (const engine of config.engines) {
    lines.push('## ' + engine, '')
    const pairs = comparisons.filter(item => item.engine === engine)
    if (pairs.length) {
      row('Scenario', 'Control', 'Variant', 'Δ execute', '95% interval')
      row('---', '---', '---', '---:', '---:')
      for (const { scenario, control, variant, execute } of pairs) {
        row(scenario, control, variant, percent(execute?.median),
          execute?.interval?.map(percent).join(' to ') ?? '—')
      }
      lines.push('')
    }
    row('Scenario', 'Variant', 'Load p50 (ms)', 'Execute p50 (ms)', 'Execute p95 (ms)', 'Execute mean (ms)', 'Execute CV')
    row('---', '---', '---:', '---:', '---:', '---:', '---:')
    for (const item of timings.filter(item => item.engine === engine)) {
      const { scenario, variant, load, execute } = item
      row(scenario, variant, load.median.toFixed(3), execute.median.toFixed(3),
        execute.p95.toFixed(3), execute.mean.toFixed(3), percent(execute.cv))
    }
    lines.push('')
  }
  lines.push('## Bundles', '', 'Module counts exclude the entry wrapper. Sizes are in bytes.', '')
  row('Scenario', 'Variant', 'Modules', 'Getters', 'Values', 'Minified', 'Gzip')
  row('---', '---', '---:', '---:', '---:', '---:', '---:')
  for (const a of artifacts) row(a.scenario, a.variant, a.modules, a.getters, a.values, a.bytes, a.gzip)
  return lines.join('\n') + '\n'
}
