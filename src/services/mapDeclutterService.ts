export type ZoomDisplayTier = 'REGION' | 'METRO' | 'CORRIDOR' | 'STREET';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/**
 * Classifies map zoom into clear visual density tiers so labels never clutter zoomed-out views.
 */
export function getZoomDisplayTier(zoom: number): ZoomDisplayTier {
  if (zoom < 9.5) return 'REGION';
  if (zoom < 12.0) return 'METRO';
  if (zoom < 13.8) return 'CORRIDOR';
  return 'STREET';
}

/**
 * Computes approximate logical pixel distance between two geographic coordinates at a given zoom level
 * and keeps items only when they do not collide with already-kept items or higher-priority coordinates.
 */
export function declutterByZoom<T>(
  items: T[],
  zoom: number,
  getCoord: (item: T) => GeoPoint,
  minSpacingPxX = 84,
  minSpacingPxY = 38,
  existingCoords: GeoPoint[] = [],
): T[] {
  if (items.length === 0) return items;

  const worldPx = 256 * Math.pow(2, zoom);
  const occupied: { coord: GeoPoint; cosLat: number }[] = existingCoords.map((coord) => ({
    coord,
    cosLat: Math.max(0.35, Math.cos((coord.latitude * Math.PI) / 180)),
  }));
  const kept: T[] = [];

  for (const item of items) {
    const coord = getCoord(item);
    const cosLat = Math.max(0.35, Math.cos((coord.latitude * Math.PI) / 180));
    let overlaps = false;

    for (const prev of occupied) {
      const dxPx = Math.abs(coord.longitude - prev.coord.longitude) * (worldPx / 360);
      const dyPx =
        (Math.abs(coord.latitude - prev.coord.latitude) * (worldPx / 360)) / cosLat;
      if (dxPx < minSpacingPxX && dyPx < minSpacingPxY) {
        overlaps = true;
        break;
      }
    }

    if (!overlaps) {
      occupied.push({ coord, cosLat });
      kept.push(item);
    }
  }

  return kept;
}
