# Development

## Local setup

Development requires Node.js 22.18 or newer, while the published package supports Node.js 22 or
newer. `.npmrc` enables `strict-allow-scripts=true`, and `scripts/package-smoke.mjs` verifies that
`package.json` `allowScripts` matches every install-script entry in `package-lock.json`.

```bash
git clone https://github.com/NearlCrews/signalk-chart-sources.git
cd signalk-chart-sources
npm ci
npm run verify
```

## Verification gates

Run `npm run verify:commit` for the fast quality subset, `npm run verify:fast` to add dual
type-checking, or `npm run verify` for the full release-style local gate:

- **Formatting, linting, and docs**: Biome (`ci:biome`), workflow invariant checks
  (`ci:workflows`), Markdown lint (`lint:docs`), spelling (`spellcheck`), and Knip dead-code and
  cycle analysis (`deadcode`).
- **Type-checking**: strict checks under both TypeScript 7 and TypeScript 6 for source and test
  configs (`typecheck`).
- **Tests and coverage**: native Node test runner with `tsx` and coverage thresholds of 90% lines,
  90% functions, and 85% branches (`test:coverage`).
- **Package smoke (`test:package`)**: builds `dist/`, packs the tarball, enforces the exact
  allowlist (`dist/*`, `package.json`, `README.md`, `LICENSE`, `CHANGELOG.md`, and `MIGRATING.md`),
  checks `allowScripts`, runs strict Publint and `@arethetypeswrong/cli` (`attw`), smoke-tests both
  ESM `import` and CommonJS `require`, and type-checks declarations with TypeScript 7 and
  TypeScript 6 under both `NodeNext` and `Bundler` resolution.
- **Dependency audits**: runtime audit (`audit:runtime`) and full audit accepting only reviewed
  development advisories (`audit:full`).

CI builds, tests, and smoke-tests the packed package on Linux, macOS, and Windows, and checks
workflow files with `actionlint` and `zizmor`. Pull requests skip macOS, which runs on pushes to
`main`.

## Upstream monitoring

`npm run test:upstreams` runs `scripts/check-upstreams.ts` to make live requests against every
configured source and selected capability documents. Run it when catalog data or monitor behavior
changes. It runs on a separate schedule and is intentionally excluded from pull-request CI so an
upstream outage does not block unrelated development.

The monitor verifies:

- Configured WMS layers, styles, formats, CRS support, WMTS matrix definitions, and the complete
  transitive style and TileJSON host graph.
- Sample tile pixel dimensions for PNG and WebP responses and matching content format.
- WMS 1.3.0 inherited envelopes and styles from enclosing layers. Catalog bounds must lie within
  half a degree of the union of advertised layer envelopes and enclose all of them, so layer growth
  and missing envelopes are both reported. Only explicitly listed narrower edges (such as the EMODnet
  DTM's sampled extent) are exempt. WMTS source bounds must match a WMS source checked this way.
- TileJSON tile lists, attribution, and zoom ranges; GEBCO and EMODnet credits against each
  service's current release; NOAA ENC layer titles against each facet's requested layers; and NOAA
  MPA ArcGIS sub-layers and extent, including default visibility at every scale.

Each WMS service reports separately, and every redirect hop is checked before being followed. Only
transient failures are retried (network errors, timeouts, and HTTP 408, 425, 429, 500, 502, 503, and
504), up to twice, after roughly 2 and 6 seconds. Network failures include their URL and underlying
cause. Always verify the upstream service before updating catalog entries.

## Related guides

- [Contributor guide](https://github.com/NearlCrews/signalk-chart-sources/blob/main/.github/CONTRIBUTING.md)
- [Release guide](https://github.com/NearlCrews/signalk-chart-sources/blob/main/RELEASING.md)
