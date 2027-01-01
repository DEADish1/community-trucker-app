/**
 * Static MapLibre layer style & light constants.
 * Kept at module scope so React/MapLibre never re-allocate or re-diff
 * unchanged paint/layout objects on every GPS tick or zoom step.
 */

export const MAP_LIGHT_CONFIG = {
  anchor: 'viewport' as const,
  color: '#CBC3B3',
  intensity: 0.35,
  position: [1.5, 210, 45] as [number, number, number],
};

export const BUILDING_EXTRUSION_PAINT_DAY = {
  'fill-extrusion-vertical-gradient': true,
  'fill-extrusion-color': [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
    6,
    '#CBC3B3',
    20,
    '#E3D6BA',
    50,
    '#E3D6BA',
  ] as unknown as string,
  'fill-extrusion-height': [
    'coalesce',
    ['get', 'render_height'],
    ['get', 'height'],
    8.4,
  ] as unknown as number,
  'fill-extrusion-base': [
    'coalesce',
    ['get', 'render_min_height'],
    ['get', 'min_height'],
    0,
  ] as unknown as number,
  'fill-extrusion-opacity': [
    'interpolate',
    ['linear'],
    ['zoom'],
    14.85,
    0.28,
    15.8,
    0.44,
    17,
    0.56,
  ] as unknown as number,
};

export const BUILDING_EXTRUSION_PAINT_NIGHT = {
  ...BUILDING_EXTRUSION_PAINT_DAY,
  'fill-extrusion-color': [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
    6,
    '#2C2C26',
    18,
    '#2C2C26',
    45,
    '#2C2C26',
  ] as unknown as string,
};

export const HOUSENUMBER_LAYOUT = {
  'text-font': ['Noto Sans Regular'],
  'text-field': ['get', 'housenumber'],
  'text-size': ['interpolate', ['linear'], ['zoom'], 15.35, 9.5, 16.5, 11.5, 18, 13.5],
  'text-padding': 2,
  'text-allow-overlap': false,
  'text-pitch-alignment': 'viewport' as const,
  'text-rotation-alignment': 'viewport' as const,
  'text-offset': [0, -0.65] as [number, number],
};

export const HOUSENUMBER_PAINT_DAY = {
  'text-color': '#2C2C26',
  'text-halo-color': '#F8F1E3',
  'text-halo-width': 1.6,
  'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.35, 0.6, 16.2, 0.82] as unknown as number,
};

export const HOUSENUMBER_PAINT_NIGHT = {
  'text-color': '#CBC3B3',
  'text-halo-color': '#1A1A16',
  'text-halo-width': 1.6,
  'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.35, 0.6, 16.2, 0.82] as unknown as number,
};

export const RADIUS_FILL_PAINT = {
  'fill-color': '#FE6C16',
  'fill-opacity': 0.015,
};

export const RADIUS_LINE_PAINT = {
  'line-color': '#FE6C16',
  'line-width': 1.2,
  'line-dasharray': [4, 6],
  'line-opacity': 0.14,
};

export const ROUND_LINE_LAYOUT = {
  'line-cap': 'round' as const,
  'line-join': 'round' as const,
};

export const SAFETY_LINE_PAINT = {
  'line-color': ['get', 'color'] as unknown as string,
  'line-width': 4,
  'line-opacity': 0.88,
};

export const ROUTE_GLOW_PAINT = {
  'line-color': '#E3D6BA',
  'line-width': 20,
  'line-opacity': 0.25,
  'line-blur': 6,
};

export const ROUTE_CASING_PAINT = {
  'line-color': '#1A1A16',
  'line-width': 15,
  'line-opacity': 0.96,
};

export const ROUTE_CORE_PAINT = {
  'line-color': '#FE6C16',
  'line-width': 9,
  'line-opacity': 1,
};

export const DEST_BADGE_STYLE = {
  paddingHorizontal: 8,
  paddingVertical: 4,
  borderRadius: 14,
  backgroundColor: '#A73D09',
  borderWidth: 2,
  borderColor: '#F8F1E3',
};

export const DEST_BADGE_TEXT_STYLE = {
  color: '#F8F1E3',
  fontSize: 12,
  fontWeight: '900' as const,
};
