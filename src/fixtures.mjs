import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const scenarios = ['esm', 'cjs', 'mixed90', 'mixed50', 'barrel']

export function randomFor(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function shuffled(list, random) {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const item = result[i]
    result[i] = result[j]
    result[j] = item
  }
  return result
}

export function generate(dir, scenario, depth, seed) {
  mkdirSync(dir, { recursive: true })
  const write = (file, code) => writeFileSync(join(dir, file), code + '\n')
  const random = randomFor(seed)
  const live = { mixed90: 1, mixed50: 5 }[scenario] ?? 0
  const cjs = scenario === 'cjs'
  const barrel = scenario === 'barrel'
  const extension = cjs ? '.cjs' : '.mjs'
  let nodes = 0

  function visit(name, level) {
    nodes++
    const file = name + extension
    const imports = []
    const parts = ['1']
    for (let i = 0; level > 0 && i < 6; i++) {
      const child = visit(name + '_' + i, level - 1)
      const id = 'n' + i
      const path = JSON.stringify('./' + child.file)
      if (cjs) imports.push('const ' + id + ' = require(' + path + ');')
      else imports.push('import { ' + child.key + ' as ' + id + ' } from ' + path + ';')
      parts.push(id)
    }
    const sum = parts.join(' + ')
    const body = [...imports]
    let key = 'default'
    if (live) {
      const slots = shuffled(Array.from({ length: 10 }, (_, i) => 'x' + i), random)
      key = slots[0] + '_total'
      body.push('export const ' + key + ' = ' + sum + ';')
      const updates = []
      for (let i = 2; i < 10; i++) {
        if (i < live + 2) {
          body.push('export let ' + slots[i] + '_live = ' + i + ';')
          updates.push(slots[i] + '_live++;')
        } else {
          body.push('export const ' + slots[i] + '_fixed = ' + i + ';')
        }
      }
      body.push('export function ' + slots[1] + '_bump() { ' + updates.join(' ') + ' }')
    } else {
      body.push((cjs ? 'module.exports = ' : 'export default ') + sum + ';')
    }
    if (barrel) {
      const impl = name + '_impl.mjs'
      write(impl, body.join('\n'))
      write(file, 'export { default } from "./' + impl + '";')
    } else {
      write(file, body.join('\n'))
    }
    return { file, key }
  }

  const root = visit('index', depth)
  write('entry.cjs', [
    'function readRoot() { return require("./' + root.file + '"); }',
    'globalThis.readRoot = readRoot;',
    'globalThis.execute = () => readRoot()' + (cjs ? '' : '.' + root.key) + ' + 1;'
  ].join('\n'))
  const modules = nodes * (barrel ? 2 : 1)
  return { scenario, nodes, modules, result: nodes + 1, live, bindings: cjs ? 0 : modules * (live ? 10 : 1) }
}
