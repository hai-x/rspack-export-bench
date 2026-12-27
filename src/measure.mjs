export async function measure(url) {
  const start = performance.now()
  await import(url)
  const loaded = performance.now()
  const result = globalThis.execute()
  const finished = performance.now()
  return { load: loaded - start, execute: finished - loaded, result }
}
