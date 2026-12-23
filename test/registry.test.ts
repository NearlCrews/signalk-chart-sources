import assert from 'node:assert/strict'
import test from 'node:test'
import { EXPECTED_EXPORTS } from '../scripts/expected-exports.mjs'
import { overhang } from '../scripts/upstream-documents.js'
import { expandUpstreamUrl } from '../src/expand.js'
import { MAX_MERCATOR_LAT, tileCountInBbox } from '../src/mercator.js'
import { assertGroupCoherence, CHART_SOURCES, chartSourceById } from '../src/registry.js'
import type { ChartSource, LngLatBbox } from '../src/types.js'
import { src } from './fixtures.js'

const inBox = (b: LngLatBbox | undefined, lng: number, lat: number): boolean =>
  b !== undefined && lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]

/** Whether any of a source's coverage regions contains a point, for the drift guards below. */
const coveredBy =
  (source: ChartSource) =>
  (lng: number, lat: number): boolean =>
    (source.coverage ?? []).some((b) => inBox(b, lng, lat))

test('every source id is unique', () => {
  const ids = CHART_SOURCES.map((s) => s.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('the public barrel exports exactly the documented runtime surface', async () => {
  // The package entry point is the contract. This checks the source tree in process;
  // scripts/package-smoke.mjs checks the packed tarball against the same shared list.
  const api: Record<string, unknown> = await import('../src/index.js')
  assert.deepEqual(Object.keys(api).sort(), [...EXPECTED_EXPORTS].sort())
})

test('every non-style source expands to an absolute https URL at its minzoom', () => {
  for (const s of CHART_SOURCES) {
    if (s.upstream.mode === 'style') continue
    const url = expandUpstreamUrl(s, s.minzoom, 0, 0)
    assert.ok(/^https:\/\//.test(url), `${s.id} expanded to ${url}`)
  }
})

test('the basemaps are the only style sources and each carries an allowed host', () => {
  const styles = CHART_SOURCES.filter((s) => s.upstream.mode === 'style')
  assert.deepEqual(
    styles.map((s) => s.id),
    ['basemap', 'basemap-dark']
  )
  for (const style of styles) {
    assert.ok(style.upstream.mode === 'style')
    // Both variants are served whole from one host, so an allowlist that grew a second entry means
    // the style graph moved and the proxy needs re-checking.
    assert.deepEqual(style.upstream.allowedHosts, ['tiles.openfreemap.org'], `${style.id} allowed hosts`)
    assert.ok(
      style.upstream.styleUrl.startsWith('https://tiles.openfreemap.org/styles/'),
      `${style.id} style URL must stay on the OpenFreeMap style path`
    )
  }
})

test('key sources pin their transcribed upstream data (drift guard)', () => {
  const gebco = src('depth-gebco')
  assert.ok(gebco.upstream.mode === 'wms')
  assert.equal(gebco.upstream.base, 'https://wms.gebco.net/mapserv')
  assert.equal(gebco.upstream.layers, 'GEBCO_LATEST')
  assert.equal(
    gebco.attribution,
    'Imagery reproduced from the GEBCO_2026 Grid, GEBCO Compilation Group (2026) GEBCO 2026 Grid ' +
      '(doi:10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa)'
  )
  const enc = src('depth-noaa-enc')
  assert.ok(enc.upstream.mode === 'wms')
  assert.equal(enc.upstream.layers, '0,1,2,3,4,5,6,7,10')
  const bluetopo = src('depth-bluetopo')
  assert.equal(bluetopo.tileSize, 512)
  assert.ok(bluetopo.upstream.mode === 'wmts')
  // Pin the whole template. Expanding it only at tile 0/0 elsewhere would not notice TILEROW and
  // TILECOL being swapped, nor a changed layer, matrix set, or format.
  assert.equal(
    bluetopo.upstream.urlTemplate,
    'https://nowcoast.noaa.gov/geoserver/gwc/service/wmts?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetTile' +
      '&LAYER=bluetopo:bathymetry&STYLE=&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}' +
      '&TILECOL={x}&FORMAT=image/png8'
  )
  // Expand at a tile whose x and y differ so a swap cannot pass.
  const expanded = new URL(expandUpstreamUrl(bluetopo, 5, 9, 20))
  assert.equal(expanded.searchParams.get('TILECOL'), '9')
  assert.equal(expanded.searchParams.get('TILEROW'), '20')
  assert.equal(expanded.searchParams.get('TILEMATRIX'), 'EPSG:3857:5')
  const seamark = src('seamark')
  assert.ok(seamark.upstream.mode === 'xyz')
  assert.equal(seamark.upstream.urlTemplate, 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png')
  const mpaNoaa = src('mpa-noaa')
  assert.ok(mpaNoaa.upstream.mode === 'arcgis')
  assert.equal(
    mpaNoaa.upstream.base,
    'https://gis.charttools.noaa.gov/arcgis/rest/services/survey_priorities2_national/MPA_Inventory_Separates/MapServer'
  )
  const basemap = src('basemap')
  assert.ok(basemap.upstream.mode === 'style')
  assert.equal(basemap.upstream.styleUrl, 'https://tiles.openfreemap.org/styles/liberty')
  const seascapeDem = src('seascape-dem')
  assert.ok(seascapeDem.upstream.mode === 'xyz')
  assert.equal(seascapeDem.upstream.urlTemplate, 'https://tiles.openwaters.io/seascape/{z}/{x}/{y}.webp')
  assert.equal(seascapeDem.tileSize, 512)
  const seascapeVector = src('seascape-vector')
  assert.ok(seascapeVector.upstream.mode === 'xyz')
  assert.equal(seascapeVector.upstream.urlTemplate, 'https://tiles.openwaters.io/seascape/{z}/{x}/{y}.pbf')
  assert.equal(seascapeVector.minzoom, 4)
  const vesselDensity = src('traffic-vessel-density')
  assert.ok(vesselDensity.upstream.mode === 'wms')
  // The annual average, not the monthly layer whose TIME-less default is a single month.
  assert.equal(vesselDensity.upstream.layers, 'vesseldensity_allavg')
  assert.equal(vesselDensity.title, 'Vessel density (annual average)')
})

test('attribution names the release and the license each upstream states (drift guard)', () => {
  // Each string credits what its upstream says it serves today: a stale release year or a license
  // the dataset does not carry is a misstatement, so these are pinned rather than pattern-matched.
  for (const id of ['depth-emodnet', 'depth-emodnet-quality', 'depth-emodnet-contours']) {
    assert.equal(
      src(id).attribution,
      'EMODnet Bathymetry Consortium (2024): EMODnet Digital Bathymetry (DTM 2024)',
      `${id} attribution`
    )
  }
  // The IHO sea areas are non-commercial and share-alike, unlike the other Marine Regions layers.
  assert.equal(
    src('bound-iho').attribution,
    'Flanders Marine Institute (VLIZ) (2018): IHO Sea Areas, version 3, marineregions.org, CC BY-NC-SA 4.0'
  )
  for (const id of ['bound-eez', 'bound-12nm', 'bound-24nm', 'bound-high-seas']) {
    assert.equal(
      src(id).attribution,
      'Flanders Marine Institute (VLIZ), marineregions.org, CC BY 4.0',
      `${id} attribution`
    )
  }
  // Every EMODnet Human Activities layer is CC BY 4.0 and credits its data originator.
  for (const id of [
    'mpa-emodnet',
    'mpa-natura2000',
    'infra-power-cables',
    'infra-telecom-cables',
    'infra-pipelines',
    'traffic-vessel-density'
  ]) {
    assert.equal(src(id).attribution, 'Cogea for EMODnet Human Activities, CC BY 4.0', `${id} attribution`)
  }
  assert.equal(src('infra-wind-farms').attribution, 'CETMAR for EMODnet Human Activities, CC BY 4.0')
  assert.equal(
    src('mpa-unesco').attribution,
    'UNESCO (2023): Boundaries of UNESCO World Heritage Marine Sites (v02), marineregions.org, CC BY 4.0'
  )
  assert.equal(
    src('ocean-sst-global').attribution,
    'NOAA/NWS/NCEP nowCOAST, GFS NSST global sea surface temperature analysis'
  )
  assert.equal(
    src('seamark').attribution,
    '© OpenSeaMap contributors, CC BY-SA 2.0, © OpenStreetMap contributors, ODbL'
  )
  // Transcribed from the OpenFreeMap planet TileJSON, entity and link targets included.
  // cspell:disable -- verbatim upstream attribution
  const openFreeMap =
    '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'
  // cspell:enable
  for (const id of ['basemap', 'basemap-dark']) {
    assert.equal(src(id).attribution, openFreeMap, `${id} attribution`)
  }
})

test('chartSourceById returns the catalog entry or undefined', () => {
  assert.equal(chartSourceById('depth-gebco')?.title, 'GEBCO bathymetry')
  assert.equal(chartSourceById('does-not-exist'), undefined)
})

test('chart bounds preserve service coverage envelopes', () => {
  // NOAA ENC reports a global service envelope because it includes remote US chart coverage.
  assert.equal(inBox(src('depth-noaa-enc').bounds, 144.8, 13.5), true)
  assert.equal(inBox(src('depth-noaa-enc').bounds, -71.3, 41.5), true)
  // EMODnet reaches the Caribbean overseas territories, so its display envelope has to span the
  // Atlantic. Where it actually has data is the coverage list's job, which is asserted below; the
  // envelope only has to contain it.
  assert.equal(inBox(src('depth-emodnet').bounds, 0, 50), true)
  assert.equal(inBox(src('depth-emodnet').bounds, -62, 16), true)
  assert.equal(inBox(src('depth-emodnet').bounds, -140, 40), false)
  // The EU protected-area layers carry bounds so they self-hide outside Europe.
  assert.ok(src('mpa-emodnet').bounds)
  assert.ok(src('mpa-natura2000').bounds)
  assert.equal(inBox(src('mpa-emodnet').bounds, -71, 42.3), false)
})

test('the catalog and every nested source object are immutable', () => {
  assert.ok(Object.isFrozen(CHART_SOURCES))
  // A source carrying a group, bounds, and coverage, so the nested-object claim is fully exercised.
  const source = src('depth-emodnet')
  const { bounds, coverage, group } = source
  assert.ok(bounds && coverage && group, 'depth-emodnet must carry bounds, coverage, and a group')
  for (const nested of [source, source.upstream, group, bounds, coverage, ...coverage]) {
    assert.ok(Object.isFrozen(nested), 'every nested source object must be frozen')
  }
  assert.throws(() => (CHART_SOURCES as unknown as ChartSource[]).pop(), TypeError)
  assert.equal(chartSourceById('depth-emodnet'), source)
})

test('every source has a sane zoom range and a vectorMaxzoom within maxzoom', () => {
  for (const s of CHART_SOURCES) {
    assert.ok(s.minzoom <= s.maxzoom, `${s.id} minzoom ${s.minzoom} > maxzoom ${s.maxzoom}`)
    if (s.vectorMaxzoom !== undefined) {
      assert.ok(s.vectorMaxzoom <= s.maxzoom, `${s.id} vectorMaxzoom ${s.vectorMaxzoom} > maxzoom ${s.maxzoom}`)
    }
  }
})

test('the Seascape credit is one exact https link to its license', () => {
  // MapLibre renders attribution as HTML, so validation, which runs on every source when the catalog
  // is built, allows only plain anchors. This pins the shape of the one credit that links its license.
  const seascape = src('seascape-dem')
  assert.match(seascape.attribution, /^<a href="https:\/\/openwaters\.io\/[^"]+">[^<]+<\/a> $/)
})

test('every bounded source has a finite, non-degenerate west, south, east, north box', () => {
  for (const s of CHART_SOURCES) {
    if (!s.bounds) continue
    const [west, south, east, north] = s.bounds
    assert.ok([west, south, east, north].every(Number.isFinite), `${s.id} bounds must be finite`)
    assert.ok(west < east, `${s.id} west ${west} must be less than east ${east}`)
    assert.ok(south < north, `${s.id} south ${south} must be less than north ${north}`)
    assert.ok(west >= -180 && east <= 180, `${s.id} longitudes must fall within [-180, 180]`)
    assert.ok(south >= -90 && north <= 90, `${s.id} latitudes must fall within [-90, 90]`)
  }
})

test('group coherence is enforced when the catalog is built, not only by this suite', () => {
  // A consumer importing the catalog must not be able to receive a group whose members disagree,
  // so the invariant belongs to defineCatalog rather than to a test a consumer never runs.
  const source = src('depth-emodnet')
  const group = source.group
  assert.ok(group)
  assert.throws(
    () => assertGroupCoherence([source, { ...source, id: 'other', group: { ...group, title: 'Different' } }]),
    /two titles/
  )
  assert.throws(
    () => assertGroupCoherence([source, { ...source, id: 'other', attribution: 'Different attribution' }]),
    /disagree on attribution/
  )
})

test('BlueTopo bounds pin the US extent from the service capabilities (drift guard)', () => {
  const bluetopo = src('depth-bluetopo')
  assert.ok(bluetopo.bounds, 'depth-bluetopo must carry bounds')
  // South is a positive latitude and east is a negative longitude; a regression to the earlier
  // South Atlantic and European box fails here.
  assert.deepEqual(bluetopo.bounds, [-138.1, 16.785, -64.197, 59.551])
  // The upstream monitor checks these bounds through the WMS facet, because the WMTS layer advertises
  // a broken envelope, so the two must stay one box.
  assert.deepEqual(src('depth-bluetopo-uncertainty').bounds, bluetopo.bounds)
})

test('NOAA ENC coverage pins the chart regions from the ENC product catalog (drift guard)', () => {
  const enc = src('depth-noaa-enc')
  const quality = src('depth-noaa-enc-quality')
  assert.ok(enc.coverage, 'depth-noaa-enc must carry coverage')
  assert.deepEqual(quality.coverage, enc.coverage)
  // Pin every region, not just the count and the first box. A silently edited box in the middle of
  // the list would otherwise change what gets warmed with nothing to catch it.
  assert.deepEqual(enc.coverage, [
    [-100.8, 15.6, -64.3, 52.8],
    [-180, 30.5, -113.7, 81.6],
    [165.6, 48, 180, 68],
    [-179.3, 5, -154, 30],
    [-178.8, 15.6, -153.6, 28.8],
    [-166.4, 18, -150, 30],
    [-180, 18.7, -116.3, 38.4],
    [-154, 15, -116.5, 18.8],
    [-180, -7.5, -154.3, 18.8],
    [-173.8, -17.6, -165.2, -10],
    [131, 0, 173.6, 26],
    [-80.1, 8.7, -78, 9.9],
    [-64.5, -64.9, -63.9, -64.6],
    [-40, -78.333333, -30, -75]
  ])
  // The first region is the densest one, so the upstream monitor samples a representative US tile.
  const covered = coveredBy(enc)
  assert.equal(covered(-76.2, 37.5), true, 'Chesapeake Bay must be covered')
  assert.equal(covered(144.8, 13.5), true, 'Guam must be covered')
  assert.equal(covered(-157.9, 21.3), true, 'Honolulu must be covered')
  assert.equal(covered(-146, 61), true, 'Prince William Sound must be covered')
  assert.equal(covered(0, 50), false, 'the English Channel must not be covered')
  assert.equal(covered(-15, -30), false, 'the South Atlantic must not be covered')
})

test('EMODnet coverage pins the sampled DTM regions (drift guard)', () => {
  const emodnet = src('depth-emodnet')
  // The quality index and the contours render the same grid as the bathymetry, but advertise a
  // narrower envelope, so they warm the DTM coverage clipped to it: the same ground wherever they can
  // be drawn, and nothing their bounds would hide. Pinned box by box so the derivation is visible.
  const facetCoverage = [
    [-37.5, 27.5, 40.0, 85.0],
    [40.0, 40.0, 43.01, 85.0],
    [-37.5, 15.0, -12.5, 27.5],
    [-70.5, 11.0, -57.5, 20.0],
    [32.5, 22.5, 37.5, 27.5],
    [35.0, 15.0, 42.5, 25.0],
    [42.5, 15.0, 43.01, 17.5]
  ]
  for (const id of ['depth-emodnet-quality', 'depth-emodnet-contours']) {
    const facet = src(id)
    assert.deepEqual(facet.bounds, [-70.5, 11.0, 43.01, 85.0], `${id} bounds`)
    assert.deepEqual(facet.coverage, facetCoverage, `${id} coverage`)
  }
  // Disjoint by construction, so each box is exactly the region its comment names and none is
  // implied by a neighbor. tileCountInBbox deduplicates overlaps, so this is for the reader.
  assert.deepEqual(emodnet.coverage, [
    [-37.5, 27.5, 40.0, 85.0],
    [40.0, 40.0, 45.0, 85.0],
    [-37.5, 15.0, -12.5, 27.5],
    [-72.5, 10.0, -57.5, 20.0],
    [32.5, 22.5, 37.5, 27.5],
    [35.0, 15.0, 42.5, 25.0],
    [42.5, 15.0, 45.0, 17.5]
  ])
  const covered = coveredBy(emodnet)
  assert.equal(covered(0, 50), true, 'the English Channel must be covered')
  assert.equal(covered(-28, 38.5), true, 'the Azores must be covered')
  assert.equal(covered(-16, 28.3), true, 'the Canaries must be covered')
  assert.equal(covered(-61.5, 16.2), true, 'Guadeloupe must be covered')
  assert.equal(covered(20, 63), true, 'the Gulf of Bothnia must be covered')
  // The advertised bbox reaches these; the sampled data does not, which is the whole point.
  assert.equal(covered(-71, 42.3), false, 'Boston must not be covered')
  assert.equal(covered(10, 20), false, 'the Sahara must not be covered')
})

test('clipped catalog coverage pins the tiles it warms', () => {
  // The EMODnet facets and the NOAA ENC sources carry coverage clipped to their envelopes as the
  // catalog loads. The counts over the whole world at the chart-display zooms pin the clipped result.
  const world: LngLatBbox = [-180, -MAX_MERCATOR_LAT, 180, MAX_MERCATOR_LAT]
  for (const [id, tiles] of [
    ['depth-emodnet-quality', 2_191_191],
    ['depth-emodnet-contours', 2_191_191],
    ['depth-noaa-enc', 2_267_078],
    ['depth-noaa-enc-quality', 2_267_078]
  ] as const) {
    assert.equal(tileCountInBbox(src(id), world, [0, 12]), tiles, id)
  }
})

test('NOAA MPA coverage pins the inventory regions (drift guard)', () => {
  const mpa = src('mpa-noaa')
  assert.deepEqual(mpa.coverage, [
    [-180, 12, -156, 30],
    [-156, 18, -154, 22],
    [176, 28, 180, 32],
    [-180, 44, -118, 76],
    [166, 46, 180, 58],
    [-130, 30, -116, 44],
    [-100, 24, -98, 28],
    [-98, 22, -64, 48],
    [-90, 48, -88, 50],
    [-76, 16, -64, 22],
    [142, 10, 150, 16],
    [142, 16, 172, 24],
    [-164, -4, -156, 8],
    [-178, -2, -174, 2],
    [-172, -16, -166, -10]
  ])
  const covered = coveredBy(mpa)
  // The Pacific territories, which a single box around the US mainland, such as [-180, 15, -60, 75],
  // would miss.
  assert.equal(covered(144.75, 13.45), true, 'Guam must be covered')
  assert.equal(covered(145.75, 15.2), true, 'the Northern Marianas must be covered')
  assert.equal(covered(-170.7, -14.3), true, 'American Samoa must be covered')
  assert.equal(covered(166.6, 19.3), true, 'Wake Island must be covered')
  assert.equal(covered(-162.1, 5.9), true, 'Palmyra Atoll must be covered')
  // And the mainland and Alaska, which such a box does hold.
  assert.equal(covered(-121.9, 36.6), true, 'Monterey Bay must be covered')
  assert.equal(covered(-81.8, 24.5), true, 'the Florida Keys must be covered')
  assert.equal(covered(-176.6, 51.9), true, 'the Aleutians must be covered')
  assert.equal(covered(0, 50), false, 'the English Channel must not be covered')
})

test('only time-dynamic sources carry a TTL, and every one of them caps its zoom', () => {
  const volatile = CHART_SOURCES.filter((s) => s.maxAgeSeconds !== undefined)
  assert.deepEqual(
    volatile.map((s) => s.id),
    [
      'weather-radar-conus',
      'weather-radar-alaska',
      'weather-radar-hawaii',
      'weather-radar-caribbean',
      'weather-tropical',
      'weather-alerts-us',
      'ocean-sst-global'
    ]
  )
  for (const s of volatile) {
    assert.ok(
      s.maxAgeSeconds !== undefined && Number.isSafeInteger(s.maxAgeSeconds) && s.maxAgeSeconds > 0,
      `${s.id} TTL must be a positive safe integer`
    )
    // A cache re-fetches these on a timer, so the tile count is a recurring cost rather than a
    // one-time warm. The chart-display ceiling would multiply that by hundreds.
    assert.ok(s.maxzoom <= 10, `${s.id} maxzoom ${s.maxzoom} is too deep for a source that re-fetches on a timer`)
  }
  // Bathymetry and chart display are static: a TTL there would make a cache re-fetch a grid that
  // changes on a multi-year cycle.
  for (const id of ['depth-gebco', 'depth-noaa-enc', 'depth-bluetopo', 'seascape-dem', 'basemap']) {
    assert.equal(src(id).maxAgeSeconds, undefined, `${id} must not carry a TTL`)
  }
})

test('every catalog source carries a positive safe-integer fallbackTileBytes', () => {
  // Locks the estimateBytes invariant that the mode and default fallbacks stay unreachable for
  // catalog sources; a new source without fallbackTileBytes would silently shift onto them.
  for (const s of CHART_SOURCES) {
    assert.ok(
      s.fallbackTileBytes !== undefined && Number.isSafeInteger(s.fallbackTileBytes) && s.fallbackTileBytes > 0,
      `${s.id} must carry a positive safe-integer fallbackTileBytes`
    )
  }
})

test('bounds transcribed from an advertised envelope hold all of it (drift guard)', () => {
  // Each layer's EX_GeographicBoundingBox as its service advertised it on 2026-10-14. Rounding an
  // edge to the nearest digit can cut a strip of real data off the edge, so every catalog box must
  // reach at least this far on every side. check-upstreams.ts holds the live service to the same rule.
  const advertised: Readonly<Record<string, LngLatBbox>> = {
    'mpa-emodnet': [-42.38993453979492, 34.0986328125, 36.17428970336914, 74.91666412353516],
    'mpa-natura2000': [-32.36805725097656, 24.58873176574707, 34.10148620605469, 69.10978698730469],
    'infra-power-cables': [-151.771606445312, -22.3335704803467, 166.472946166992, 71.0426406860352],
    'infra-telecom-cables': [-178.212066650391, -33.8243865966797, 178.97834777832, 61.5149345397949],
    'infra-pipelines': [-11.0591726303101, 35.9955024719238, 28.1422805786133, 71.5687103271484],
    'infra-wind-farms': [-16.589679718017578, 27.73302459716797, 24.7377872467041, 65.47056579589844],
    'traffic-vessel-density': [-87.7064839294012, 14.961111053032125, 97.63302660959336, 86.80081200297836],
    'weather-radar-conus': [-129.99999999985712, 20.002682634774324, -59.996793505634635, 54.99999999985709],
    'weather-radar-alaska': [-175.9999999999, 49.996239780201094, -125.99435744000417, 72.0],
    'weather-radar-hawaii': [-164.00000684818352, 14.997893958991074, -151.00052400333598, 25.99999726557036],
    'weather-radar-caribbean': [-89.99999999983326, 9.995911550389966, -60.004112585492315, 24.999999999999996],
    'depth-bluetopo-uncertainty': [-138.09879914514408, 16.78577581054834, -64.19767058826523, 59.55048862948487]
  }
  for (const [id, envelope] of Object.entries(advertised)) {
    const bounds = src(id).bounds
    assert.ok(bounds, `${id} must carry bounds`)
    assert.ok(
      overhang(envelope, bounds) <= 0,
      `${id} bounds ${JSON.stringify(bounds)} cut into the advertised ${JSON.stringify(envelope)}`
    )
    // Rounded outward, not padded: no edge reaches a hundredth of a degree past the envelope.
    assert.ok(
      overhang(bounds, envelope) < 0.01,
      `${id} bounds ${JSON.stringify(bounds)} reach well past the advertised envelope`
    )
  }
})

test('the radar mosaics are one product over four regions', () => {
  const regions = {
    'weather-radar-conus': ['Contiguous US weather radar', 'conus'],
    'weather-radar-alaska': ['Alaska weather radar', 'alaska'],
    'weather-radar-hawaii': ['Hawaii weather radar', 'hawaii'],
    'weather-radar-caribbean': ['Caribbean weather radar', 'caribbean']
  } as const
  for (const [id, [title, region]] of Object.entries(regions)) {
    const radar = src(id)
    assert.ok(radar.upstream.mode === 'wms', `${id} mode`)
    assert.equal(radar.title, title)
    assert.equal(radar.upstream.layers, `weather_radar:${region}_base_reflectivity_mosaic`)
    assert.equal(radar.upstream.base, 'https://nowcoast.noaa.gov/geoserver/ows')
    assert.deepEqual(
      [radar.maxzoom, radar.maxAgeSeconds, radar.attribution, radar.group],
      [
        10,
        300,
        'NOAA/NWS nowCOAST, NEXRAD base reflectivity mosaic',
        { id: 'weather-radar', title: 'Weather radar (US)' }
      ],
      `${id} product fields`
    )
  }
})

test('the protected-area sources sit together in the catalog', () => {
  const ids = CHART_SOURCES.map((s) => s.id)
  const start = ids.indexOf('mpa-emodnet')
  assert.deepEqual(ids.slice(start, start + 4), ['mpa-emodnet', 'mpa-natura2000', 'mpa-noaa', 'mpa-unesco'])
})
