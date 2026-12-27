import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { randomFor, shuffled } from './fixtures.mjs'
import { measure } from './measure.mjs'

const runProcess = promisify(execFile)

export async function nodeSample(dir, file) {
  const url = pathToFileURL(join(dir, file)).href
  const worker = join(import.meta.dirname, 'worker.mjs')
  const { stdout } = await runProcess(process.execPath, [worker, url], { timeout: 30_000 })
  return JSON.parse(stdout)
}

async function startBrowser(dir, artifacts) {
  const files = new Map(artifacts.map(a => ['/' + a.file, readFileSync(join(dir, a.file))]))
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    if (req.url === '/') {
      res.setHeader('Content-Type', 'text/html')
      res.end('<!doctype html><title>Rspack Export Bench</title>')
    } else if (files.has(req.url)) {
      res.setHeader('Content-Type', 'text/javascript')
      res.end(files.get(req.url))
    } else {
      res.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.BENCH_CHROMIUM_PATH || undefined })
  } catch (error) {
    server.close()
    throw error
  }
  return {
    version: browser.version(),
    async sample(file) {
      const context = await browser.newContext({ serviceWorkers: 'block' })
      try {
        const page = await context.newPage()
        await page.goto(origin)
        return await page.evaluate(measure, origin + '/' + file)
      } finally {
        await context.close()
      }
    },
    async close() {
      server.close()
      await browser.close()
    }
  }
}

export async function runEngine(engine, dir, artifacts, config, record) {
  const browser = engine === 'chromium' ? await startBrowser(dir, artifacts) : null
  const random = randomFor(config.seed)
  try {
    const count = config.samples + config.warmups
    for (let i = 0; i < count; i++) {
      const round = i - config.warmups + 1
      const order = shuffled(artifacts, random)
      for (const [position, item] of order.entries()) {
        const sample = browser ? await browser.sample(item.file) : await nodeSample(dir, item.file)
        assert.equal(sample.result, item.result, engine + '/' + item.file + ' produced the wrong checksum')
        assert.ok(sample.load >= 0 && sample.execute >= 0)
        if (round > 0) {
          record({ engine, scenario: item.scenario, variant: item.variant, round, position, ...sample })
        }
      }
      if (round <= 1 || round % 5 === 0 || round === config.samples) {
        console.log(engine, round > 0 ? 'round ' + round + '/' + config.samples : 'warmup ' + (i + 1))
      }
    }
    return browser?.version ?? process.version
  } finally {
    await browser?.close()
  }
}
