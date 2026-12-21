import { FuelStation, LatLng, OfflineZone, RoadSign, TruckService } from '../types/models';
import { fetchLivePoisNear } from './localPoiService';
import { downloadNativeOfflineTilePack } from './nativeMapLibreBridge';
import { fetchCurrentRoadInfo, fetchNearbyRoadSigns } from './roadSignService';
import { haversineMiles } from './routingService';

export interface DownloadZoneParams {
  name: string;
  center: LatLng;
  radiusMiles: number;
  onTileProgress?: (pct: number) => void;
}

/**
 * Computes an enclosing center coordinate and download radius (in miles)
 * from a drawn corridor line of map points plus a corridor buffer width.
 */
export function computeZoneFromLine(
  points: LatLng[],
  bufferMiles = 5,
): { center: LatLng; radiusMiles: number; lengthMiles: number } | null {
  if (points.length === 0) return null;
  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLng = points[0].longitude;
  let maxLng = points[0].longitude;
  let lengthMiles = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
    if (i > 0) {
      lengthMiles += haversineMiles(points[i - 1], p);
    }
  }

  const center: LatLng = {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
  };
  let maxCornerDist = 0;
  for (const p of points) {
    const d = haversineMiles(center, p);
    if (d > maxCornerDist) maxCornerDist = d;
  }

  const radiusMiles = Math.max(
    2,
    Math.min(150, Math.round(maxCornerDist + Math.max(1, bufferMiles))),
  );
  return {
    center,
    radiusMiles,
    lengthMiles: Math.round(lengthMiles * 10) / 10,
  };
}

/**
 * Downloads road signs, clearances, speed limits, nearby truck POIs,
 * and (in native dev builds) MapLibre offline vector tile packs.
 */
export async function downloadCustomZone(
  params: DownloadZoneParams,
): Promise<OfflineZone> {
  const zoneName = params.name.trim() || `Zone (${params.radiusMiles} mi)`;
  const [signs, poiBundle, roadInfo, tilePack] = await Promise.all([
    fetchNearbyRoadSigns(params.center),
    fetchLivePoisNear(params.center).catch(() => ({
      fuelStations: [] as FuelStation[],
      restaurants: [],
      services: [] as TruckService[],
      weighStations: [],
    })),
    fetchCurrentRoadInfo(params.center).catch(() => ({
      speedMph: null,
      roadName: null,
      roadRef: null,
    })),
    downloadNativeOfflineTilePack(
      zoneName,
      params.center,
      params.radiusMiles,
      params.onTileProgress,
    ),
  ]);

  const poiCount = poiBundle.fuelStations.length + poiBundle.services.length;
  const tileBonusMb = tilePack.tilesReady ? params.radiusMiles * 1.1 : 0;
  const sizeMbEstimate =
    Math.round(
      (0.8 + params.radiusMiles * 0.35 + signs.length * 0.02 + poiCount * 0.015 + tileBonusMb) *
        10,
    ) / 10;

  return {
    id: `zone-${Date.now()}`,
    name: zoneName,
    center: params.center,
    radiusMiles: params.radiusMiles,
    downloadedAt: Date.now(),
    signCount: signs.length,
    sizeMbEstimate,
    signs,
    fuelStations: poiBundle.fuelStations,
    services: poiBundle.services,
    cachedRoadSpeedMph: roadInfo.speedMph,
    offlinePackId: tilePack.packId,
    offlineTilesReady: tilePack.tilesReady,
  };
}

/**
 * Returns cached offline zone signs, fuel stations, services, and corridor speed
 * whose radius covers `center`.
 */
export function getOfflineCorridorData(
  center: LatLng,
  zones: OfflineZone[],
): {
  signs: RoadSign[];
  fuelStations: FuelStation[];
  services: TruckService[];
  cachedSpeedMph: number | null;
} {
  const matching = zones.filter(
    (z) => haversineMiles(center, z.center) <= z.radiusMiles,
  );
  const signs: RoadSign[] = [];
  const fuelStations: FuelStation[] = [];
  const services: TruckService[] = [];
  let cachedSpeedMph: number | null = null;

  for (const z of matching) {
    signs.push(...z.signs);
    if (z.fuelStations) fuelStations.push(...z.fuelStations);
    if (z.services) services.push(...z.services);
    if (cachedSpeedMph === null && typeof z.cachedRoadSpeedMph === 'number') {
      cachedSpeedMph = z.cachedRoadSpeedMph;
    }
  }
  return { signs, fuelStations, services, cachedSpeedMph };
}
