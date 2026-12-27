import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { rspack } from '@rspack/core'
import { minify } from '@swc/core'
import { generate } from './fixtures.mjs'
import { prepare, verify } from './variants.mjs'

async function bundle(context) {
  const output = join(context, 'out')
  const stats = await new Promise((resolve, reject) => {
    rspack({
      mode: 'production',
      context,
      entry: './entry.cjs',
      target: ['web', 'es2022'],
      output: { path: output, filename: 'bundle.js' },
      devtool: false,
      cache: false,
      optimization: {
        moduleIds: 'natural',
        concatenateModules: false,
        inlineExports: false,
        mangleExports: false,
        usedExports: false,
        sideEffects: false,
        minimize: false
      },
      performance: { hints: false }
    }, (error, stats) => error ? reject(error) : resolve(stats))
  })
  if (stats.hasErrors() || stats.hasWarnings()) {
    throw new Error(stats.toString({ all: false, errors: true, warnings: true }))
  }
  return readFileSync(join(output, 'bundle.js'), 'utf8')
}

export async function build(dir, scenario, { depth, seed }) {
  mkdirSync(dir, { recursive: true })
  const tmp = mkdtempSync(join(dir, 'input-'))
  try {
    const fixture = generate(tmp, scenario, depth, seed)
    const source = await bundle(tmp)
    const artifacts = []
    for (const item of prepare(source, fixture)) {
      const { code } = await minify(item.code, { ecma: 2022, compress: true, mangle: true, module: true })
      assert.ok(code)
      verify(code, fixture, item.variant)
      const file = scenario + '-' + item.variant + '.mjs'
      writeFileSync(join(dir, file), code)
      artifacts.push({
        ...fixture, file, variant: item.variant, getters: item.getters, values: item.values,
        bytes: Buffer.byteLength(code), gzip: gzipSync(code, { level: 9 }).length,
        sha256: createHash('sha256').update(code).digest('hex')
      })
    }
    return artifacts
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
