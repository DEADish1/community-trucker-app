import type { StyleSpecification, LayerSpecification } from '@maplibre/maplibre-gl-style-spec';
import { palette as p } from './theme';

// Show the surrounding roads and keep nearby junctions above the zoom controls.
export const OVERVIEW_ZOOM = 12;

// Both renderers use the same OpenMapTiles features. Keep the base style local
// so the map can draw cached tiles without first downloading a style document.
function buildStyle(dark: boolean): StyleSpecification {
  const source = 'openmaptiles';
  const ground = dark ? p.charcoal : p.sand;
  const ink = dark ? p.ivory : p.charcoal;
  const water = dark ? '#10100E' : '#ABA982';
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': ground } },
    {
      id: 'landuse',
      type: 'fill',
      source,
      'source-layer': 'landuse',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['residential', 'commercial', 'industrial'],
          dark ? p.graphite : p.linen,
          ['farmland', 'farm', 'orchard', 'vineyard'],
          dark ? p.graphite : '#D8CAA8',
          ['cemetery', 'grass', 'park', 'recreation_ground'],
          dark ? '#393B29' : p.sage,
          ground,
        ],
      },
    },
    {
      id: 'landcover',
      type: 'fill',
      source,
      'source-layer': 'landcover',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['wood', 'forest'],
          dark ? '#363A27' : p.olive,
          ['grass', 'wetland', 'scrub'],
          dark ? p.graphite : p.sage,
          ground,
        ],
        'fill-opacity': 0.74,
      },
    },
    { id: 'water', type: 'fill', source, 'source-layer': 'water', paint: { 'fill-color': water } },
    {
      id: 'streams',
      type: 'line',
      source,
      'source-layer': 'waterway',
      paint: {
        'line-color': water,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 16, 4],
      },
    },
    {
      id: 'buildings',
      type: 'fill',
      source,
      'source-layer': 'building',
      minzoom: 12,
      paint: {
        'fill-color': dark ? p.stone : '#B6A787',
        'fill-outline-color': dark ? p.graphite : p.umber,
      },
    },
    {
      id: 'boundaries',
      type: 'line',
      source,
      'source-layer': 'boundary',
      filter: ['<=', 'admin_level', 4],
      paint: { 'line-color': p.stone, 'line-dasharray': [4, 3] },
    },
    {
      id: 'tracks',
      type: 'line',
      source,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['in', 'class', 'rail', 'transit'],
      paint: { 'line-color': p.stone, 'line-dasharray': [2, 2] },
    },
  ];
  const roads = [
    { types: ['path', 'track', 'service', 'pier'], min: 12, width: 1.2 },
    { types: ['minor', 'residential', 'unclassified', 'living_street'], min: 10, width: 2.3 },
    { types: ['secondary', 'tertiary'], min: 7, width: 3.4 },
    { types: ['primary', 'trunk', 'motorway'], min: 4, width: 5 },
  ];
  for (const [i, road] of roads.entries()) {
    const highway = i === 3;
    for (const casing of [true, false]) {
      const edge = casing ? (highway ? 2 : 1.2) : 0;
      layers.push({
        id: 'road-' + i + (casing ? '-edge' : ''),
        type: 'line',
        source,
        'source-layer': 'transportation',
        minzoom: road.min,
        filter: ['in', 'class', ...road.types],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casing
            ? dark
              ? '#10100E'
              : p.umber
            : highway
              ? dark
                ? p.amber
                : p.highway
              : dark
                ? i === 2
                  ? p.linen
                  : p.stone
                : p.ivory,
          'line-width': [
            'interpolate',
            ['exponential', 1.45],
            ['zoom'],
            4,
            0.5 + edge / 3,
            12,
            road.width * 1.2 + edge,
            16,
            road.width * 3 + edge,
            20,
            road.width * 18 + edge,
          ],
        },
      });
    }
  }
  const labelPaint = {
    'text-color': ink,
    'text-halo-color': dark ? p.charcoal : p.ivory,
    'text-halo-width': 1.6,
  };
  layers.push(
    // Hit testing names independently of which street labels fit the viewport.
    {
      id: 'road-lookup',
      type: 'line',
      source,
      'source-layer': 'transportation_name',
      filter: ['has', 'name'],
      minzoom: 11,
      paint: { 'line-width': 3, 'line-opacity': 0 },
    },
    {
      id: 'towns',
      type: 'symbol',
      source,
      'source-layer': 'place',
      filter: ['in', 'class', 'city', 'town', 'village', 'hamlet', 'state', 'country'],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 12, 16, 16, 20],
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        'text-padding': 8,
        'text-anchor': 'top-right',
        'text-offset': [-0.75,0.45],
      },
      paint: labelPaint,
    },
    {
      id: 'route-numbers',
      type: 'symbol',
      source,
      'source-layer': 'transportation_name',
      minzoom: 6,
      filter: ['all', ['has', 'ref'], ['in', 'class', 'motorway', 'primary', 'trunk', 'secondary']],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 340,
        'text-rotation-alignment': 'viewport',
        'text-field': '{ref}',
        'text-font': ['Noto Sans Bold'],
        'text-size': 13,
      },
      paint: { ...labelPaint, 'text-halo-width': 3 },
    },
    {
      id: 'street-names',
      type: 'symbol',
      source,
      'source-layer': 'transportation_name',
      minzoom: 10,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 300,
        'text-field': '{name}',
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 14, 13, 18, 16],
      },
      paint: labelPaint,
    },
    {
      id: 'one-way',
      type: 'symbol',
      source,
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['in', 'oneway', 1, -1],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 140,
        'text-field': ['case', ['==', ['get', 'oneway'], 1], '→', '←'],
        'text-keep-upright': false,
        'text-font': ['Noto Sans Bold'],
        'text-size': 15,
      },
      paint: labelPaint,
    },
    {
      id: 'local-names',
      type: 'symbol',
      source,
      'source-layer': 'poi',
      minzoom: 16,
      layout: {
        'text-field': '{name}',
        'text-size': 11,
        'text-font': ['Noto Sans Regular'],
        'text-padding': 10,
      },
      paint: labelPaint,
    },
  );
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers,
  };
}

export const mapStyles = { day: buildStyle(false), night: buildStyle(true) };
