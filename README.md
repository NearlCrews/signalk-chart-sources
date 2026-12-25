# signalk-chart-sources

[![npm version](https://img.shields.io/npm/v/signalk-chart-sources.svg)](https://www.npmjs.com/package/signalk-chart-sources)
[![npm downloads](https://img.shields.io/npm/dm/signalk-chart-sources.svg)](https://www.npmjs.com/package/signalk-chart-sources)
[![CI](https://github.com/NearlCrews/signalk-chart-sources/actions/workflows/ci.yml/badge.svg)](https://github.com/NearlCrews/signalk-chart-sources/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/NearlCrews/signalk-chart-sources/blob/main/LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/nearlcrews)

Use the same marine chart catalog and tile calculations as
[Binnacle](https://github.com/NearlCrews/signalk-binnacle) and
[Chart Locker](https://github.com/NearlCrews/signalk-chart-locker).
Both projects install this TypeScript library automatically. Install it
directly to build your own chart viewer or cache.

> Chart data is advisory. Always use independent means of navigation.

## What's new in 0.10.0

- **Skip empty tiles.** Seascape vector coverage now starts at zoom 4.
  URL expansion throws `RangeError` below that level.
- **Load from CommonJS.** Use `require('signalk-chart-sources')` on
  Node.js 22.12 or newer.
- **Read package metadata.** Import `signalk-chart-sources/package.json`
  to check the installed version.

[Release notes for 0.10.0](https://github.com/NearlCrews/signalk-chart-sources/blob/main/CHANGELOG.md#v0100) · [Full changelog](https://github.com/NearlCrews/signalk-chart-sources/blob/main/CHANGELOG.md)

## Features

- Look up 36 sources, including bathymetry, seamarks, and weather.
- Build tile URLs and check coverage without making network requests.
- Count tiles and estimate download sizes before fetching a region.
  Iterate over large areas with a tile limit, even across the antimeridian.

## Requirements

Node.js 22 or newer for Node.js projects. The library also works in browsers
and has no runtime dependencies.

## Installation

```bash
npm install signalk-chart-sources
```

## Quick start

Estimate the number of GEBCO tiles needed for part of San Francisco Bay.

```js
import { chartSourceById, tileCountInBbox } from 'signalk-chart-sources'

const source = chartSourceById('depth-gebco')
if (!source) throw new Error('GEBCO source is unavailable')

const region = [-122.5, 37.7, -122.3, 37.9] // west, south, east, north
console.log(tileCountInBbox(source, region, [0, 12]))
```

For download planning, use `estimateBytes` and enforce limits during the
download. Skip sources with `maxAgeSeconds` when preparing offline regions.

## Documentation

- [Source catalog](https://github.com/NearlCrews/signalk-chart-sources/blob/main/docs/api-reference.md#source-catalog)
- [API reference](https://github.com/NearlCrews/signalk-chart-sources/blob/main/docs/api-reference.md)
- [Migration guide](https://github.com/NearlCrews/signalk-chart-sources/blob/main/MIGRATING.md)
- [Development](https://github.com/NearlCrews/signalk-chart-sources/blob/main/docs/development.md)

## License

[MIT](https://github.com/NearlCrews/signalk-chart-sources/blob/main/LICENSE)

## Support

[Report a bug](https://github.com/NearlCrews/signalk-chart-sources/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/NearlCrews/signalk-chart-sources/issues/new?template=feature_request.yml) · [Security policy](https://github.com/NearlCrews/signalk-chart-sources/blob/main/.github/SECURITY.md)
