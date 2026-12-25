# API reference

Detailed runtime contract and validation rules for `signalk-chart-sources` (`0.10.x`). The package
ships static data and pure helpers with no runtime dependencies, no I/O, and no platform-specific
Node.js or browser APIs. Import everything from the package root.

## Catalog

- `CHART_SOURCES`: deeply frozen, readonly array of the built-in catalog entries.
- `chartSourceById(id)`: return the immutable source with that stable id, or `undefined`.
- `validateChartSource(source)`: assertion function accepting `unknown` and narrowing valid values
  to `ChartSource`. Throws on an invalid runtime shape, id, text field, tile size, zoom range, URL,
  bounds, coverage, fallback size, TTL, group descriptor, or mode-specific requirement.
- `ChartSource`, `UpstreamTemplate`, and `ChartGroup`: public catalog types.

### `ChartSource` fields

- `bounds`: optional geographic display envelope (`[west, south, east, north]`), omitted for
  worldwide sources. Validation and the tile helpers accept a box that crosses the antimeridian
  (`west > east`). MapLibre's source `bounds` treats a west edge east of the east edge as covering
  no tile at all, so it hides the layer everywhere. No catalog source crosses. A renderer handed a
  consumer-supplied crossing envelope must widen it, for example to `[-180, south, 180, north]`,
  before passing it to MapLibre.
- `coverage`: optional warming and estimate regions. When present, tile helpers use `coverage`
  instead of `bounds`. Every region must lie within `bounds` when a source carries both, because a
  renderer never requests a tile outside the display envelope and warming one would fetch it for
  nothing. Regions need not be disjoint, because tile helpers deduplicate overlaps. The NOAA ENC
  sources carry coverage regions derived from the NOAA ENC product catalog so counts and estimates
  track actual chart coverage instead of the global service envelope.
- `fallbackTileBytes`: conservative first-download estimate used until a measured average exists.
- `vectorMaxzoom`: native vector-data maximum, below the visual overzoom ceiling when needed.
- `upstream.tileJsonUrl` (`xyz` only): the TileJSON the service publishes for the tileset, when one
  exists. The upstream monitor compares transcribed attribution and zoom ceilings against it.
- `maxAgeSeconds`: how long a fetched tile stays usable. Absent means static (cache indefinitely).
  Present means time-dynamic: a cache must expire older tiles and must not pre-warm the source.
  Bathymetry and chart display never carry `maxAgeSeconds`; `weather-*` and `ocean-*` sources
  always do, and stop short of the chart-display zoom ceiling because they are re-fetched on a
  timer and represent coarse products (for example, ~1 km NEXRAD mosaics and daily SST analyses).

Catalog entries are frozen at runtime, readonly in TypeScript, and validated once when the catalog
loads. Helpers do not re-validate unchanged catalog sources unnecessarily, and consumers must derive
local display metadata instead of mutating catalog entries.

### HTML attribution allowlist

`attribution` is HTML because MapLibre renders it as markup and several upstreams require linked
credits. Validation accepts plain text, character entities, and `<a href="https://...">` links,
optionally with `target="_blank"`, and rejects all other markup. This allowlist is defense in depth,
not a full sanitizer: applications accepting source definitions from outside this catalog should
still sanitize `attribution` or render it as plain text.

### Source catalog

The catalog holds 36 sources:

| Category | Stable ids | Upstream modes |
| --- | --- | --- |
| Bathymetry | `depth-gebco`, `depth-gebco-color`, `depth-gebco-measured`, `depth-emodnet`, `depth-emodnet-quality`, `depth-emodnet-contours`, `depth-bluetopo`, `depth-bluetopo-uncertainty`, `depth-noaa-enc`, `depth-noaa-enc-quality`, `seascape-dem`, `seascape-vector` | WMS, WMTS, XYZ |
| Seamarks | `seamark` | XYZ |
| Maritime boundaries | `bound-eez`, `bound-12nm`, `bound-24nm`, `bound-high-seas`, `bound-iho` | WMS |
| Marine protected areas | `mpa-emodnet`, `mpa-natura2000`, `mpa-noaa`, `mpa-unesco` | WMS, ArcGIS |
| Seabed infrastructure | `infra-power-cables`, `infra-telecom-cables`, `infra-pipelines`, `infra-wind-farms` | WMS |
| Traffic | `traffic-vessel-density` | WMS |
| Weather and ocean | `weather-radar-conus`, `weather-radar-alaska`, `weather-radar-hawaii`, `weather-radar-caribbean`, `weather-tropical`, `weather-alerts-us`, `ocean-sst-global` | WMS |
| Basemap | `basemap`, `basemap-dark` | Style |

Weather and ocean sources carry `maxAgeSeconds`. Expire cached tiles for these sources and skip them
when preparing an offline region.

## Coordinate types

- `LngLatBbox`: `[west, south, east, north]` in degrees.
- `MercatorBbox`: `[minX, minY, maxX, maxY]` in EPSG:3857 meters.
- `ZoomRange`: inclusive `[minzoom, maxzoom]` integers.
- `ZXY`: readonly `{ z, x, y }` tile coordinate.
- `TileEnumerationOptions`: `{ maxTiles?: number }`. When passed to `tilesInBbox` or
  `iterateTilesInBbox`, it must be an object, and only its own `maxTiles` property is read so a
  value inherited from a prototype cannot lift the default limit.

A longitude-latitude box crosses the antimeridian when `west > east`. Degenerate boxes, invalid
latitudes or longitudes, and non-finite values throw `RangeError`. Both `[180, south, -180, north]`
and any box whose west equals its east have zero longitude span and are invalid (the first even
though `west > east`).

## Tile math

- `webMercatorTileBounds(z, x, y)`: return the EPSG:3857 bounds of one valid XYZ tile.
- `tileForLngLat(lng, lat, z)`: return readonly `{ x, y }` of the integer tile containing a finite
  point (without `z`). Latitude clamps to `MAX_MERCATOR_LAT`, and finite longitudes outside
  `[-180, 180]` clamp to an edge tile.
- `tileCountInBbox(source, bbox, zoomRange)`: count distinct tiles without allocating a tile array.
- `coversBbox(source, bbox, zoomRange)`: report whether the source covers any tile of the box within
  the zoom range. Equivalent to `tileCountInBbox(...) > 0` without counting or raising the
  safe-integer overflow error for huge boxes at deep zooms.
- `coversPoint(source, lng, lat, zoomRange?)`: report whether a point lies inside the source's
  coverage regions, its bounds, or anywhere for a worldwide source. Edges are inclusive, and
  antimeridian-crossing regions are split at the antimeridian. Finite points beyond `[-180, 180]` or
  past `MAX_MERCATOR_LAT` return `false`; non-finite coordinates throw `RangeError`. With
  `zoomRange`, the source must also serve a zoom in that range.
- `tilesInBbox(source, bbox, zoomRange, options)`: return distinct tiles as an array. Default
  `maxTiles` is `DEFAULT_MAX_ENUMERATED_TILES` (`1,000,000`).
- `iterateTilesInBbox(source, bbox, zoomRange, options)`: lazily yield distinct tiles. Inputs and
  the total count are validated against `maxTiles` when called, not when first iterated, so rejected
  requests fail closed even if the caller never iterates.
- `MAX_MERCATOR_LAT`: Web Mercator latitude limit (~85.0511 degrees).
- `MAX_TILE_ZOOM`: highest accepted zoom (`30`).
- `DEFAULT_MAX_ENUMERATED_TILES`: defensive default enumeration limit (`1,000,000`).

### Iterating across the antimeridian

Enumerate an antimeridian-crossing region lazily without allocating an array:

```ts
import { chartSourceById, iterateTilesInBbox, type LngLatBbox } from 'signalk-chart-sources'

const source = chartSourceById('seamark')
if (!source) throw new Error('Seamark source is unavailable')

const region: LngLatBbox = [170, -10, -170, 10]
for (const tile of iterateTilesInBbox(source, region, [3, 8], { maxTiles: 100_000 })) {
  // Queue tile.z, tile.x, and tile.y for bounded processing.
}
```

### Error types and defensive copying

Tile helpers throw instead of returning partial or ambiguous results:

- `TypeError`: malformed source object, text field, URL field, or enumeration options value.
- `RangeError`: box, zoom range, coordinate, zoom, count, `maxTiles`, or numeric source field out of
  range or of the wrong type.

Catch both `TypeError` and `RangeError` at request and UI boundaries.

`validateChartSource` and every helper read a source's own enumerable properties once and work on
that private copy. A getter cannot hand validation one value and tile math another. A source built
from prototype properties or `Object.create` throws, and a polluted `Object.prototype` cannot inject
`coverage` or `maxAgeSeconds` onto any source (including catalog sources). List fields (`bounds`,
`coverage`, and `allowedHosts`) are copied entry by entry using own entries only, never through the
list's own constructor, so an entry inherited from a polluted `Array.prototype` stays a hole and
fails the dense check. Callers' `bbox` and `zoomRange` arguments are copied the same way, each entry
once, so an index getter or custom iterator cannot swap values between validation and math.

Because `validateChartSource` asserts values read during the call, a source with accessors can read
differently afterwards. Validate plain data (such as parsed JSON) before relying on the narrowed
`ChartSource` type. Helpers never rely on prior narrowing and validate their own copy.

### Precision and edge inclusivity

`webMercatorTileBounds` is bit-exact with the Rust tile cache. `tileForLngLat` shares the Rust
formula and operation order, but differing math libraries mean a point within a few units in the
last place (ULP) of a tile boundary can land in the neighboring tile. A count here and an enumeration
in Rust can therefore differ by the odd boundary tile, which is why consuming servers enforce their
own tile limits.

Geographic bbox edges are inclusive for conservative warming, and inclusivity is directional because
the tile index always floors: a box whose east or south edge lands exactly on a tile boundary also
covers the tile beyond that edge, while a box whose west or north edge lands on a boundary does not
reach back across it.

## URL construction

- `expandUpstreamUrl(source, z, x, y)`: validate source and coordinate, substitute XYZ or WMTS
  tokens, construct WMS or ArcGIS parameters, or return a style URL. Returns a string only; the
  consumer performs the request.
- `upstreamTileTemplate(source)`: return the direct renderer template (XYZ or WMTS as written, or
  WMS `GetMap` or ArcGIS export URL with MapLibre's `{bbox-epsg-3857}` token). Built by the same code
  path as `expandUpstreamUrl` so direct renderers and proxying caches request identical images.
  Throws `TypeError` for `style` sources.
- `proxyTileTemplate(pluginBase, sourceId)`: normalize trailing slashes on the plugin base, validate
  the base and path-safe source id, and return the Chart Locker tile template.

### Validation, IDNA, and SSRF rules

- Bounded HTTPS URLs naming their host directly after `https://`, with no credentials, backslashes,
  or fragments (including a bare trailing `#`). This prevents URL-parser repairs like `https:///host`
  and `https:\\host` from creating multiple spellings for one upstream.
- URL fields, style hosts, WMS values, and plugin bases reject the full Unicode default-ignorable
  character set (zero-width marks, bidirectional marks, variation selectors, and Hangul fillers).
  IDNA discards them, which would otherwise make a validated host differ from the requested host.
- XYZ and WMTS templates may contain only `{z}`, `{x}`, and `{y}` tokens, each exactly once; the
  host may not contain tokens or vary with the requested tile, and no other brace may survive
  expansion.
- WMS and ArcGIS base URLs may not contain query parameters or a bare trailing `?`. WMS version must
  be `1.3.0`.
- WMS layer, style, and format values may not contain `%` (which servers decode after validation),
  query delimiters, `+`, `;`, or `=`. Neither those values nor WMS or ArcGIS base URLs may contain
  braces, because MapLibre expands its own tokens anywhere in a template.
- WMS `LAYERS` may not contain an empty entry, and `STYLES` must be either empty or name one style
  per requested layer, matching WMS 1.3.0 positional pairing.
- Optional text fields accept the empty string but reject non-empty whitespace-only values. Style
  hosts must be unique case-insensitively and must authorize the style URL itself. Plugin bases
  reject whitespace, control and invisible characters, `?`, `#`, braces, and backslashes.
- Every URL field rejects ports, IP address literals (including octal and integer forms), loopback
  names, empty labels, and trailing dots (for example `https://host:8443/wms`,
  `https://127.0.0.1/wms`, `https://[::1]/wms`, `https://localhost/wms`, and
  `https://localhost./wms`). This is definition-time SSRF protection only: a public hostname can
  still resolve or rebind to a private address at request time, so proxying servers must validate
  the resolved address before connecting.
- Only `style` sources carry a host allowlist. Applications accepting non-catalog definitions must
  apply their own host policy on top of `validateChartSource`.
- WMS and ArcGIS `BBOX` values are always formatted as plain decimal, avoiding exponential notation
  from floating-point residue near the projection origin that violates the OGC `BBOX` grammar.

## Download planning

- `estimateBytes(sources, bbox, zoomRange, perSourceAvgBytes)`: multiply distinct tile counts by a
  positive measured average or a conservative fallback. Each entry is a catalog id or a full
  `ChartSource`. Every supplied source is validated in full before deduplication, so an invalid
  entry throws even if an earlier entry shares its id. Duplicate ids are counted once (first
  occurrence wins).
- `DEFAULT_TILE_BYTES_BY_MODE`: per-mode fallbacks for XYZ, WMTS, WMS, ArcGIS, and style sources
  when a source omits `fallbackTileBytes`.

`perSourceAvgBytes` is read by own property only so inherited averages are ignored. The box, zoom
range, and averages object are validated even for an empty source list. Unknown source ids, invalid
measured averages, and totals above `Number.MAX_SAFE_INTEGER` throw. Compressed tile sizes vary, so
averages are not mathematical upper bounds; servers must enforce transferred-byte and tile-count
limits during downloads.
