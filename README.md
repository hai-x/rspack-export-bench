# Rspack Export Bench

English · [简体中文](README.zh-CN.md)

Compare how Rspack registers ESM exports and measure the impact on **load time, first execution time, and bundle size**.

[Run on GitHub](#github-actions) · [Run locally](#run-locally) · [Read the report](#read-the-report) · [Variant examples](#variant-examples)

> **Start with Δ execute. Negative means faster.** For example, `-8%` means the variant took 8% less time than the control on first execution.

## GitHub Actions

1. Open the [benchmark workflow](https://github.com/hai-x/rspack-export-bench/actions/workflows/benchmark.yml) and click **Run workflow**.
2. Keep the default `tree` for ESM and CommonJS, or choose `all` for every scenario.
3. Click **Run workflow** to start. When the run finishes, open **Summary**.

For raw data, download the `rspack-export-bench` artifact.

## Run locally

**Quick check** · Requires Node.js 22.14+ and runs without a browser.

```sh
npm ci --ignore-scripts
npm run smoke
```

**Full benchmark** · After installing dependencies, run all scenarios in Node.js and Chromium.

```sh
npx playwright install --only-shell chromium
npm run bench -- --scenario all
```

For Node.js only, skip the browser installation and run `npm run bench -- --scenario all --engine node`.

**View results** · Open `results/summary.md`. The same directory contains raw samples in `samples.csv` and full results in `results.json`.

## Read the report

| What do you want to know? | Column |
| --- | --- |
| What’s the median time from dynamic import until the entry point is ready? | Load p50 (ms) |
| What’s the median time to execute the module tree for the first time? | Execute p50 (ms) |
| How much did execution time change relative to the control? | Δ execute |
| How large is the minified or gzipped bundle? | Minified / Gzip |

**Next, check the 95% interval** (available after 10 measured rounds). If it includes zero, the result is inconclusive.

<details>
<summary>Which variants should I compare?</summary>

| Change to measure | Control | Variant |
| --- | --- | --- |
| Switch from objects to arrays with getters for every export | `object-getters` | `array-getters` |
| Switch to arrays while keeping Rspack’s registration strategy | `rspack` | `array-same` |
| Keep arrays and register more exports by value | `array-same` | `array-values` (when available) |

Only `rspack` and `cjs` retain Rspack’s original registration code. The other variants use rewrites specific to synthetic module trees. SWC minifies all bundles.

</details>

<details>
<summary>Scenarios and statistics</summary>

- `tree` covers `esm` and `cjs`.
- `all` adds mixed exports (`mixed90`, `mixed50`) and re-exports (`barrel`).
- The full benchmark defaults to 2 warmup rounds and 30 measured rounds. See [run options](src/options.mjs).
- Δ execute is the median of `(variant time / control time − 1) × 100%` across paired execution times.

</details>

## Variant examples

**`array-same` keeps Rspack’s getter and value choices for each export.** It changes the registration format from objects to an array and uses a matching runtime helper.

<details>
<summary>See all five ESM variants and the CommonJS baseline</summary>

All five ESM examples use this module. Calling `inc()` changes `count` from 1 to 2. A getter lets importers see the new value.

```js
export const base = 10
export let count = 1
export function inc() { count++ }
```

Here `d` stands for each variant’s [registration helper](src/variants.mjs), and `exports` is the target. In an array, `"inc", 0, inc` stores the function itself. The `0` marks the next item as a value.

**`rspack`** · Rspack 2.3.7 registers getters first, then values. To keep the key order `base, count, inc`, even the constant `base` gets a getter before `count`.

```js
d(exports, {
  base: () => base,
  count: () => count
}, { inc })
```

**`array-same`** · Keep both getters and register only `inc` by value.

```js
d(exports, [
  "base", () => base,
  "count", () => count,
  "inc", 0, inc
])
```

**`array-values`** · Register `base` by value too. Only `count` needs a getter here. The benchmark skips this variant when it matches `array-same`.

```js
d(exports, [
  "base", 0, base,
  "count", () => count,
  "inc", 0, inc
])
```

**`object-getters`** · Use a getter for every export in an object.

```js
d(exports, {
  base: () => base,
  count: () => count,
  inc: () => inc
})
```

**`array-getters`** · Use the same three getters in a flat array of name/getter pairs.

```js
d(exports, [
  "base", () => base,
  "count", () => count,
  "inc", () => inc
])
```

**`cjs`** · A separate CommonJS leaf module exports its result directly.

```js
module.exports = 1
```

</details>

Workloads and timing adapted from [Next.js module-cost](https://github.com/vercel/next.js/tree/4f61b84e57cbba11a61db0a51dbf0798e2f2a86c/bench/module-cost) · [Third-party notices](THIRD_PARTY_NOTICES.md)
