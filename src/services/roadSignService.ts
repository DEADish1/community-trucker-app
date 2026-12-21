import { HouseNumberPoint, LatLng, RoadSign } from '../types/models';

const OVERPASS_MIRRORS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const mirrorCooldownUntil = new Map<string, number>();
const responseCache = new Map<string, { ts: number; elements: OverpassElement[] }>();
const CACHE_TTL_MS = 3 * 60 * 1000;

export interface OverpassElement {
  type: 'node' | 'way';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

/**
 * Clears in-memory Overpass mirror cooldowns and response cache (for tests).
 */
export function resetOverpassState(): void {
  mirrorCooldownUntil.clear();
  responseCache.clear();
}

/**
 * Executes an Overpass QL query across multiple public mirrors with failover,
 * mirror cooldown tracking, User-Agent header, and short-lived caching.
 */
export async function queryOverpass(query: string): Promise<OverpassElement[]> {
  const now = Date.now();
  const cached = responseCache.get(query);
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.elements;
  }

  for (const endpoint of OVERPASS_MIRRORS) {
    const blockedUntil = mirrorCooldownUntil.get(endpoint) ?? 0;
    if (blockedUntil > now) continue;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'CommunityTruckerApp/1.1',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!res.ok) {
        mirrorCooldownUntil.set(endpoint, now + 60_000);
        continue;
      }
      const data = await res.json();
      if (data?.error || !Array.isArray(data?.elements)) {
        mirrorCooldownUntil.set(endpoint, now + 60_000);
        continue;
      }
      const elements = data.elements as OverpassElement[];
      responseCache.set(query, { ts: now, elements });
      if (responseCache.size > 24) {
        const firstKey = responseCache.keys().next().value;
        if (firstKey) responseCache.delete(firstKey);
      }
      return elements;
    } catch {
      mirrorCooldownUntil.set(endpoint, now + 45_000);
    }
  }
  return cached?.elements ?? [];
}

export function parseHeightToInches(raw?: string): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'none' || trimmed === 'unsigned' || trimmed === 'default') {
    return undefined;
  }

  // Feet & inches: 13'6", 13' 6", 13 ft 6 in, 13ft6in
  const ftIn = trimmed.match(/(\d+)\s*(?:'|ft|feet)\s*(\d+)?\s*(?:"|in|inches)?/);
  if (ftIn) {
    const feet = Number(ftIn[1]);
    const inches = ftIn[2] ? Number(ftIn[2]) : 0;
    if (!Number.isNaN(feet) && feet > 0) return feet * 12 + inches;
  }

  // Decimal feet: 13.5 ft or 13.5'
  const decFt = trimmed.match(/^(\d+\.\d+)\s*(?:'|ft|feet)$/);
  if (decFt) {
    const feet = Number(decFt[1]);
    if (!Number.isNaN(feet) && feet > 0) return Math.round(feet * 12);
  }

  // Meters: "4.1", "4.1 m", "4.1m"
  const metersMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*m?$/);
  if (metersMatch) {
    const meters = Number(metersMatch[1]);
    if (!Number.isNaN(meters) && meters > 0) {
      return Math.round(meters * 39.3701);
    }
  }
  return undefined;
}

export function formatInchesToFeetInches(inches: number): string {
  const ft = Math.floor(inches / 12);
  const rem = inches % 12;
  return `${ft}'${rem}"`;
}

export function parseSpeedToMph(raw?: string): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'none' || trimmed === 'signals' || trimmed === 'variable') {
    return undefined;
  }
  const numMatch = trimmed.match(/(\d+)/);
  if (!numMatch) return undefined;
  const val = Number(numMatch[1]);
  if (Number.isNaN(val) || val <= 0) return undefined;
  const mph = trimmed.includes('mph') ? val : Math.round(val * 0.621371);
  if (mph < 5 || mph > 85) return undefined;
  return mph;
}

/**
 * Fallback signs helper used solely in unit tests or explicit offline simulation.
 */
export function getFallbackSignsNear(center: LatLng): RoadSign[] {
  return [
    {
      id: 'sign-clearance-1',
      kind: 'LOW_CLEARANCE',
      label: `13'8"`,
      heightInches: 164,
      latitude: center.latitude + 0.0042,
      longitude: center.longitude + 0.002,
    },
    {
      id: 'sign-weight-1',
      kind: 'WEIGHT_LIMIT',
      label: '40T',
      latitude: center.latitude + 0.0012,
      longitude: center.longitude - 0.004,
    },
    {
      id: 'sign-signal-1',
      kind: 'TRAFFIC_SIGNAL',
      label: '🚦',
      latitude: center.latitude - 0.0022,
      longitude: center.longitude - 0.0055,
    },
  ];
}

export interface CurrentRoadInfo {
  speedMph: number | null;
  roadName: string | null;
  roadRef: string | null;
  highwayType?: string | null;
  isEstimated?: boolean;
}

const NON_DRIVABLE_HIGHWAYS = new Set([
  'footway',
  'cycleway',
  'path',
  'steps',
  'pedestrian',
  'bridleway',
  'corridor',
  'proposed',
  'construction',
  'bus_guideway',
  'raceway',
  'elevator',
  'escalator',
  'track',
]);

/**
 * Reliable US road-class speed limit fallback when an OSM way lacks an explicit
 * `maxspeed` / `maxspeed:hgv` tag.
 */
export function inferSpeedLimitFromHighway(
  highway?: string,
  tags?: Record<string, string>,
): number {
  const hw = (highway ?? '').toLowerCase();
  const ref = (tags?.ref ?? '').toUpperCase();

  switch (hw) {
    case 'motorway':
      return 65;
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
    case 'secondary_link':
      return 45;
    case 'trunk':
      return 55;
    case 'primary':
      return ref.startsWith('US ') || ref.startsWith('US-') ? 55 : 45;
    case 'secondary':
      return 45;
    case 'tertiary':
    case 'tertiary_link':
    case 'unclassified':
      return 35;
    case 'residential':
      return 25;
    case 'living_street':
    case 'service':
      return 15;
    default:
      if (ref.startsWith('I-') || ref.startsWith('I ')) return 65;
      if (ref.startsWith('US-') || ref.startsWith('US ')) return 55;
      return 35;
  }
}

function segmentClosestPointMeters(
  p: LatLng,
  a: LatLng,
  b: LatLng,
): { distMeters: number; bearingDeg: number } {
  const cosLat = Math.max(0.2, Math.cos((p.latitude * Math.PI) / 180));
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * cosLat;

  const ax = (a.longitude - p.longitude) * mPerDegLon;
  const ay = (a.latitude - p.latitude) * mPerDegLat;
  const bx = (b.longitude - p.longitude) * mPerDegLon;
  const by = (b.latitude - p.latitude) * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 0.0001) {
    t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  }
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const distMeters = Math.hypot(cx, cy);
  const bearingDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return { distMeters, bearingDeg };
}

function acuteAngleDiffDeg(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  // Treat road segments as bidirectional (0° = aligned, 90° = perpendicular cross-street)
  return diff > 90 ? 180 - diff : diff;
}

/**
 * Selects the drivable road way closest to `location` using real polyline geometry
 * and optional vehicle heading/speed alignment so side streets & overpasses do not
 * hijack the active speed limit.
 */
export function selectBestRoadFromElements(
  location: LatLng,
  elements: OverpassElement[],
  opts?: { heading?: number; speedMph?: number },
): CurrentRoadInfo {
  const speedMphNow = opts?.speedMph ?? 0;
  const hasHeading =
    typeof opts?.heading === 'number' &&
    !Number.isNaN(opts.heading) &&
    speedMphNow >= 5;

  let best: { info: CurrentRoadInfo; score: number } | null = null;

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;
    const highway = tags.highway?.toLowerCase() ?? '';
    if (!highway || NON_DRIVABLE_HIGHWAYS.has(highway)) continue;

    // Compute true perpendicular distance to way geometry (fall back to center)
    let minDist = Infinity;
    let bestBearing = 0;
    if (el.geometry && el.geometry.length >= 2) {
      for (let i = 0; i < el.geometry.length - 1; i++) {
        const g1 = el.geometry[i];
        const g2 = el.geometry[i + 1];
        const seg = segmentClosestPointMeters(
          location,
          { latitude: g1.lat, longitude: g1.lon },
          { latitude: g2.lat, longitude: g2.lon },
        );
        if (seg.distMeters < minDist) {
          minDist = seg.distMeters;
          bestBearing = seg.bearingDeg;
        }
      }
    } else if (el.center) {
      const seg = segmentClosestPointMeters(
        location,
        { latitude: el.center.lat, longitude: el.center.lon },
        { latitude: el.center.lat, longitude: el.center.lon },
      );
      minDist = seg.distMeters;
    } else {
      continue;
    }

    const rawSpeed =
      tags['maxspeed:hgv'] ?? tags['maxspeed:truck'] ?? tags.maxspeed;
    const explicitSpeed = parseSpeedToMph(rawSpeed) ?? null;
    const resolvedSpeed =
      explicitSpeed ?? inferSpeedLimitFromHighway(highway, tags);
    const roadName = tags.name ?? tags.ref ?? null;
    const roadRef = tags.ref ?? null;

    let score = minDist;

    // Heavily penalize cross-streets / overpasses when moving along a road
    if (hasHeading && el.geometry && el.geometry.length >= 2) {
      const angleDiff = acuteAngleDiffDeg(opts!.heading!, bestBearing);
      if (angleDiff > 55) score += 60;
      else if (angleDiff > 30) score += 20;
    }

    // Penalize parking aisles / service roads when driving at road speed
    if (highway === 'service' && speedMphNow >= 20) {
      score += 80;
    }

    // Slight preference for ways with an explicit posted speed limit
    if (explicitSpeed !== null) {
      score -= 8;
    }

    // Prefer major roads slightly when essentially tied on distance
    if (highway === 'motorway' || highway === 'trunk') {
      score -= 4;
    }

    if (!best || score < best.score) {
      best = {
        score,
        info: {
          speedMph: resolvedSpeed,
          roadName,
          roadRef,
          highwayType: highway,
          isEstimated: explicitSpeed === null,
        },
      };
    }
  }

  return (
    best?.info ?? {
      speedMph: null,
      roadName: null,
      roadRef: null,
      highwayType: null,
      isEstimated: true,
    }
  );
}

/**
 * Queries OpenStreetMap Overpass for the exact road directly under `location`
 * using full way geometry + heading alignment, and falls back to road-class
 * speed limits when OSM lacks an explicit `maxspeed` tag.
 */
export async function fetchCurrentRoadInfo(
  location: LatLng,
  opts?: { heading?: number; speedMph?: number },
): Promise<CurrentRoadInfo> {
  const queryTight = `
    [out:json][timeout:8];
    way(around:80,${location.latitude},${location.longitude})["highway"];
    out tags geom 15;
  `;

  const tightElements = await queryOverpass(queryTight);
  const tightBest = selectBestRoadFromElements(location, tightElements, opts);
  if (tightBest.speedMph !== null) return tightBest;

  // Retry wider radius (e.g. wide divided interstate or GPS drift)
  const queryWide = `
    [out:json][timeout:8];
    way(around:250,${location.latitude},${location.longitude})["highway"];
    out tags geom 15;
  `;
  const wideElements = await queryOverpass(queryWide);
  return selectBestRoadFromElements(location, wideElements, opts);
}

/**
 * Dedicated Overpass query for bridge clearances & weight restrictions (~6 mi radius)
 * so they are never truncated by traffic lights or street signs.
 */
async function fetchBridgeAndWeightSigns(center: LatLng): Promise<RoadSign[]> {
  const query = `
    [out:json][timeout:10];
    (
      way(around:10000,${center.latitude},${center.longitude})["maxheight"];
      node(around:10000,${center.latitude},${center.longitude})["maxheight"];
      way(around:10000,${center.latitude},${center.longitude})["maxheight:physical"];
      node(around:10000,${center.latitude},${center.longitude})["maxheight:physical"];
      way(around:10000,${center.latitude},${center.longitude})["maxheight:legal"];
      way(around:10000,${center.latitude},${center.longitude})["maxheight:hgv"];
      way(around:10000,${center.latitude},${center.longitude})["maxweight"];
      way(around:10000,${center.latitude},${center.longitude})["maxweight:hgv"];
    );
    out center 80;
  `;

  const elements = await queryOverpass(query);
  const bridgeSigns: RoadSign[] = [];
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const tags = el.tags;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !tags) continue;

    const rawHeight =
      tags['maxheight:physical'] ??
      tags['maxheight:hgv'] ??
      tags.maxheight ??
      tags['maxheight:legal'];

    if (rawHeight) {
      const inches = parseHeightToInches(rawHeight);
      if (inches) {
        bridgeSigns.push({
          id: `osms-${el.type}-${el.id}-mh`,
          kind: 'LOW_CLEARANCE',
          label: formatInchesToFeetInches(inches),
          heightInches: inches,
          latitude: lat,
          longitude: lng,
        });
      }
    } else if (tags['maxweight:hgv'] || tags.maxweight) {
      const wt = (tags['maxweight:hgv'] ?? tags.maxweight).toUpperCase();
      bridgeSigns.push({
        id: `osms-${el.type}-${el.id}-mw`,
        kind: 'WEIGHT_LIMIT',
        label: wt,
        latitude: lat,
        longitude: lng,
      });
    }
  }
  return bridgeSigns;
}

/**
 * Fetches real street & highway signs (clearances, weight limits, speed limits,
 * route shields, traffic signals, stop signs, rail crossings) from OpenStreetMap Overpass.
 */
export async function fetchNearbyRoadSigns(center: LatLng): Promise<RoadSign[]> {
  const streetQuery = `
    [out:json][timeout:10];
    (
      way(around:3000,${center.latitude},${center.longitude})["maxspeed"];
      way(around:3000,${center.latitude},${center.longitude})["maxspeed:hgv"];
      way(around:5000,${center.latitude},${center.longitude})["highway"~"motorway|trunk|primary|secondary"]["ref"];
      node(around:2000,${center.latitude},${center.longitude})["highway"~"traffic_signals|stop|give_way|motorway_junction"];
      node(around:3500,${center.latitude},${center.longitude})["railway"="level_crossing"];
    );
    out center 60;
  `;

  const [bridgeSigns, streetElements] = await Promise.all([
    fetchBridgeAndWeightSigns(center),
    queryOverpass(streetQuery),
  ]);

  const signs: RoadSign[] = [...bridgeSigns];
  const seenKeys = new Set<string>();

  for (const el of streetElements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const tags = el.tags;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !tags) continue;

    if (tags.highway === 'motorway_junction' && tags.ref) {
      signs.push({
        id: `osms-${el.type}-${el.id}-exit`,
        kind: 'HIGHWAY_SHIELD',
        label: `EXIT ${tags.ref}`,
        latitude: lat,
        longitude: lng,
      });
    } else if (
      tags.ref &&
      (tags.highway === 'motorway' ||
        tags.highway === 'trunk' ||
        tags.highway === 'primary' ||
        tags.highway === 'secondary')
    ) {
      const refLabel = tags.ref.split(';')[0].trim();
      const key = `shield-${refLabel}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        signs.push({
          id: `osms-${el.type}-${el.id}-ref`,
          kind: 'HIGHWAY_SHIELD',
          label: refLabel,
          latitude: lat,
          longitude: lng,
        });
      }
    } else if (tags['maxspeed:hgv'] || tags.maxspeed) {
      const mph = parseSpeedToMph(tags['maxspeed:hgv'] ?? tags.maxspeed);
      if (mph) {
        const key = `spd-${mph}-${Math.round(lat * 200)}-${Math.round(lng * 200)}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          signs.push({
            id: `osms-${el.type}-${el.id}-spd`,
            kind: 'SPEED_LIMIT',
            label: String(mph),
            speedMph: mph,
            latitude: lat,
            longitude: lng,
          });
        }
      }
    } else if (tags.highway === 'traffic_signals') {
      signs.push({
        id: `osms-${el.type}-${el.id}-sig`,
        kind: 'TRAFFIC_SIGNAL',
        label: '🚦',
        latitude: lat,
        longitude: lng,
      });
    } else if (tags.highway === 'stop') {
      signs.push({
        id: `osms-${el.type}-${el.id}-stop`,
        kind: 'STOP_SIGN',
        label: 'STOP',
        latitude: lat,
        longitude: lng,
      });
    } else if (tags.railway === 'level_crossing') {
      signs.push({
        id: `osms-${el.type}-${el.id}-rail`,
        kind: 'RAIL_CROSSING',
        label: 'RR',
        latitude: lat,
        longitude: lng,
      });
    }
  }

  return signs;
}

/**
 * Fetches building/address house numbers (`addr:housenumber`) within ~0.75 mi
 * of `center` from OpenStreetMap Overpass for labeling 3D buildings.
 */
export async function fetchNearbyHouseNumbers(
  center: LatLng,
): Promise<HouseNumberPoint[]> {
  const query = `
    [out:json][timeout:10];
    (
      way(around:1200,${center.latitude},${center.longitude})["addr:housenumber"];
      node(around:1200,${center.latitude},${center.longitude})["addr:housenumber"];
    );
    out center 200;
  `;

  const elements = await queryOverpass(query);
  const points: HouseNumberPoint[] = [];

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const num = el.tags?.['addr:housenumber'];
    if (typeof lat !== 'number' || typeof lng !== 'number' || !num) continue;

    points.push({
      id: `hn-${el.type}-${el.id}`,
      number: num,
      latitude: lat,
      longitude: lng,
    });
  }

  return points;
}
