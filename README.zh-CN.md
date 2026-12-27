# Rspack Export Bench

[English](README.md) · 简体中文

比较 Rspack 的 ESM 导出注册方式，测量**加载时间、首次执行时间和包体积**。

[在 GitHub 运行](#github-actions) · [本地运行](#本地运行) · [读懂报告](#读懂报告) · [变体示例](#变体示例)

> **先看 Δ execute，负值表示更快。** 例如，`-8%` 表示实验组首次执行耗时比对照组少 8%。

## GitHub Actions

1. 打开[基准测试工作流](https://github.com/hai-x/rspack-export-bench/actions/workflows/benchmark.yml)，点击 **Run workflow**。
2. 选择场景。默认的 `tree` 测试 ESM 和 CommonJS，`all` 测试全部场景。
3. 点击 **Run workflow** 启动测试。完成后打开 **Summary** 查看结果。

需要原始数据时，下载 `rspack-export-bench` 产物。

## 本地运行

**快速检查** · 需要 Node.js 22.14+，无需浏览器。

```sh
npm ci --ignore-scripts
npm run smoke
```

**完整测试** · 安装依赖后，在 Node.js 和 Chromium 上运行全部场景。

```sh
npx playwright install --only-shell chromium
npm run bench -- --scenario all
```

只测 Node.js 时，跳过浏览器安装，运行 `npm run bench -- --scenario all --engine node`。

**查看结果** · 打开 `results/summary.md`。原始样本 `samples.csv` 和完整数据 `results.json` 也在同一目录。

## 读懂报告

| 想知道什么 | 看哪一列 |
| --- | --- |
| 从动态导入到入口就绪通常要多久？ | Load p50 (ms) |
| 首次执行整棵模块树通常要多久？ | Execute p50 (ms) |
| 相比对照组，执行耗时变了多少？ | Δ execute |
| 压缩后的包有多大？ | Minified / Gzip |

**再看 95% interval**（至少测量 10 轮）。如果区间包含 0，暂时无法判断哪组更快。

<details>
<summary>怎么选对照组？</summary>

| 要比较的改动 | 对照组 | 实验组 |
| --- | --- | --- |
| 全用 getter 时，对象换成数组 | `object-getters` | `array-getters` |
| 保留 Rspack 的注册策略，对象换成数组 | `rspack` | `array-same` |
| 保持数组格式，更多导出按值注册 | `array-same` | `array-values`（如有） |

只有 `rspack` 和 `cjs` 保留 Rspack 原始注册代码。其余变体只针对合成模块树改写。所有产物均由 SWC 压缩。

</details>

<details>
<summary>测试场景和统计方法</summary>

- `tree` 包含 `esm` 和 `cjs`。
- `all` 还包括混合导出（`mixed90`、`mixed50`）和重导出（`barrel`）。
- 正式测试默认预热 2 轮、测量 30 轮。参见[运行参数](src/options.mjs)。
- 每轮计算 `(实验组执行时间 / 对照组执行时间 − 1) × 100%`，取各轮中位数作为 Δ execute。

</details>

## 变体示例

**`array-same` 中的 `same` 指每个导出仍沿用原来的 getter 或按值注册方式。** 它把对象换成数组，同时调整运行时注册函数。

<details>
<summary>展开查看 5 种 ESM 写法和 CommonJS 基线</summary>

下面 5 种 ESM 写法都用同一个模块。调用 `inc()` 后，`count` 从 1 变成 2。通过 getter，导入方能读到新值。

```js
export const base = 10
export let count = 1
export function inc() { count++ }
```

示例用 `d` 代表各变体的[注册函数](src/variants.mjs)，`exports` 是目标对象。数组中，`"inc", 0, inc` 的 `0` 表示下一项是值，所以注册的是函数本身。

**`rspack`** · Rspack 2.3.7 先注册 getter，再按值注册。为了保持 `base, count, inc` 的键顺序，排在 `count` 前面的常量 `base` 也用了 getter。

```js
d(exports, {
  base: () => base,
  count: () => count
}, { inc })
```

**`array-same`** · 保留两个 getter，仍然只有 `inc` 按值注册。

```js
d(exports, [
  "base", () => base,
  "count", () => count,
  "inc", 0, inc
])
```

**`array-values`** · 把 `base` 也改为按值注册，只给 `count` 保留 getter。若结果与 `array-same` 相同，基准会跳过这个变体。

```js
d(exports, [
  "base", 0, base,
  "count", () => count,
  "inc", 0, inc
])
```

**`object-getters`** · 用对象传入三个 getter。

```js
d(exports, {
  base: () => base,
  count: () => count,
  inc: () => inc
})
```

**`array-getters`** · 把同样的三个 getter 放进数组，依次传入名称和 getter。

```js
d(exports, [
  "base", () => base,
  "count", () => count,
  "inc", () => inc
])
```

**`cjs`** · 独立的 CommonJS 基线。叶子模块直接导出计算结果。

```js
module.exports = 1
```

</details>

测试用例和计时方式来自 [Next.js module-cost](https://github.com/vercel/next.js/tree/4f61b84e57cbba11a61db0a51dbf0798e2f2a86c/bench/module-cost) · [第三方许可](THIRD_PARTY_NOTICES.md)
