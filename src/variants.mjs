import assert from 'node:assert/strict'
import { parse } from 'acorn'
import { runInNewContext } from 'node:vm'

const objectGetters = `(exports, getters) => {
  for (const key in getters) {
    if (__webpack_require__.o(getters, key) && !__webpack_require__.o(exports, key)) {
      Object.defineProperty(exports, key, { enumerable: true, get: getters[key] });
    }
  }
}`

const arrayGetters = `(exports, entries) => {
  for (let i = 0; i < entries.length; i += 2) {
    const key = entries[i];
    if (!__webpack_require__.o(exports, key)) {
      Object.defineProperty(exports, key, { enumerable: true, get: entries[i + 1] });
    }
  }
}`

const arrayMixed = `(exports, entries) => {
  let i = 0;
  while (i < entries.length) {
    const key = entries[i++];
    const item = entries[i++];
    const descriptor = item === 0
      ? { enumerable: true, value: entries[i++] }
      : { enumerable: true, get: item };
    if (!__webpack_require__.o(exports, key)) {
      Object.defineProperty(exports, key, descriptor);
    }
  }
}`

function isDefine(node) {
  return node?.type === 'MemberExpression' && !node.computed &&
    node.object.name === '__webpack_require__' && node.property.name === 'd'
}

function findSites(source) {
  const sites = []
  function visit(node) {
    if (!node?.type) return
    if (node.type === 'AssignmentExpression' && isDefine(node.left)) {
      sites.push({ start: node.right.start, end: node.right.end, helper: true })
      return
    }
    if (node.type === 'CallExpression' && isDefine(node.callee)) {
      const [target, ...maps] = node.arguments
      assert.equal(target.name, '__webpack_exports__')
      assert.ok(maps.length === 1 || maps.length === 2)
      const entries = maps.flatMap((map, index) => {
        assert.equal(map.type, 'ObjectExpression')
        return map.properties.map(({ key, value, computed }) => {
          assert.equal(computed, false)
          const name = key.name ?? key.value
          assert.match(name, /^(default|x[0-9]_(live|fixed|total|bump))$/)
          const getter = index === 0
          if (getter) assert.equal(value.type, 'ArrowFunctionExpression')
          const expr = getter ? value.body : value
          assert.ok(['Identifier', 'MemberExpression'].includes(expr.type))
          return { name, getter, expression: source.slice(expr.start, expr.end) }
        })
      })
      const names = entries.map(entry => entry.name)
      assert.deepEqual(names, [...new Set(names)].sort())
      sites.push({ start: maps[0].start, end: maps.at(-1).end, entries })
      return
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit)
      else if (child?.type) visit(child)
    }
  }
  visit(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }))
  return sites
}

function asGetter(item, variant) {
  if (variant === 'array-values') return item.name.endsWith('_live')
  if (variant.endsWith('-getters')) return true
  return item.getter
}

export function prepare(source, fixture) {
  if (fixture.scenario === 'cjs') {
    return [{ variant: 'cjs', code: source, getters: 0, values: 0 }]
  }
  const sites = findSites(source)
  const calls = sites.filter(site => !site.helper)
  assert.equal(sites.length - calls.length, 1, 'Expected one Rspack export helper')
  assert.equal(calls.length, fixture.modules, 'Unexpected registration count')
  assert.equal(calls.reduce((sum, c) => sum + c.entries.length, 0), fixture.bindings)
  for (const { entries } of calls) {
    assert.equal(entries.filter(item => item.name.endsWith('_live')).length, fixture.live)
    assert.ok(entries.every(item => item.getter || !item.name.endsWith('_live')))
  }
  const variants = ['object-getters', 'array-getters', 'rspack', 'array-same']
  if (calls.some(c => c.entries.some(e => e.getter && !e.name.endsWith('_live')))) {
    variants.push('array-values')
  }
  return variants.map(variant => {
    const isObject = variant === 'object-getters'
    const helper = isObject ? objectGetters : variant === 'array-getters' ? arrayGetters : arrayMixed
    let getters = 0
    const parts = []
    let previous = 0
    for (const site of sites) {
      assert.ok(previous <= site.start)
      if (variant !== 'rspack') parts.push(source.slice(previous, site.start))
      previous = site.end
      if (site.helper) {
        if (variant !== 'rspack') parts.push(helper)
        continue
      }
      const fields = []
      for (const item of site.entries) {
        const getter = asGetter(item, variant)
        if (getter) getters++
        if (variant === 'rspack') continue
        const key = JSON.stringify(item.name)
        const expr = item.expression
        if (isObject) fields.push(key + ':()=>(' + expr + ')')
        else fields.push(key, getter ? '()=>(' + expr + ')' : '0,' + expr)
      }
      if (variant !== 'rspack') parts.push(isObject ? '{' + fields.join(',') + '}' : '[' + fields.join(',') + ']')
    }
    parts.push(source.slice(previous))
    return {
      variant, getters, values: fixture.bindings - getters,
      code: variant === 'rspack' ? source : parts.join('')
    }
  })
}

export function verify(code, fixture, variant) {
  const context = {}
  runInNewContext(code, context)
  assert.equal(context.execute(), fixture.result)
  if (variant === 'cjs') return
  const root = context.readRoot()
  const keys = Object.keys(root)
  assert.deepEqual(keys, [...keys].sort())
  assert.equal(keys.length, fixture.live ? 10 : 1)
  const live = keys.filter(key => key.endsWith('_live'))
  const lastLive = keys.indexOf(live.at(-1))
  const before = { ...root }
  for (const [i, key] of keys.entries()) {
    const descriptor = Object.getOwnPropertyDescriptor(root, key)
    const getter = variant.endsWith('-getters') ||
      (variant === 'array-values' ? key.endsWith('_live') : i <= lastLive || fixture.scenario === 'barrel')
    assert.equal(typeof descriptor.get === 'function', getter, fixture.scenario + '/' + variant + '/' + key)
    assert.equal(descriptor.configurable, false)
    if (!getter) assert.equal(descriptor.writable, false)
  }
  if (fixture.live) {
    root[keys.find(k => k.endsWith('_bump'))]()
    for (const key of keys) assert.equal(root[key], live.includes(key) ? before[key] + 1 : before[key])
  }
}
