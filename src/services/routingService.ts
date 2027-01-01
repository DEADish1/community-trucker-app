import {
  MOCK_I80_CORRIDOR_POLYLINE,
  MOCK_ROUTE_DESTINATION,
} from '../data/mockData';
import {
  LatLng,
  RoadSafetySegment,
  RoadSign,
  RouteStep,
  RouteStop,
  TruckProfile,
  TruckRouteResult,
} from '../types/models';
import { getEffectiveHereApiKey } from './configService';
import { logDiagnostic } from '../store/useDiagnosticsStore';

const ROUTE_FETCH_TIMEOUT_MS = 8500;

async function fetchWithTimeout(
  url: string,
  timeoutMs: number = ROUTE_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface CalculateTruckRouteParams {
  origin: LatLng;
  destination: LatLng;
  destinationLabel?: string;
  stops?: RouteStop[];
  truckProfile: TruckProfile | null;
  avoidSegmentIds?: string[];
  roadSigns?: RoadSign[];
  safetySegments?: RoadSafetySegment[];
}

export interface TruckRouteOption {
  id: string;
  label: string;
  summaryTag: string;
  route: TruckRouteResult;
}

export interface RoadSnapResult {
  snappedCoord: LatLng;
  roadBearingDeg: number;
  distanceMiles: number;
  segmentIndex: number;
}

/**
 * Snaps a raw GPS coordinate onto the nearest point along `polyline` (within `maxSnapMiles`)
 * and returns the forward road tangent bearing along that polyline segment.
 */
export function snapLocationToRoute(
  point: LatLng,
  polyline: LatLng[],
  maxSnapMiles = 0.065,
  preferredSegIndex?: number,
): RoadSnapResult | null {
  if (polyline.length < 2) return null;
  let bestDist = Infinity;
  let bestScore = Infinity;
  let bestCoord: LatLng = point;
  let bestSegIdx = 0;

  const cosLat = Math.max(0.2, Math.cos((point.latitude * Math.PI) / 180));
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    const px = (point.longitude - a.longitude) * cosLat * 69.172;
    const py = (point.latitude - a.latitude) * 69.0;
    const bx = (b.longitude - a.longitude) * cosLat * 69.172;
    const by = (b.latitude - a.latitude) * 69.0;
    const lenSq = bx * bx + by * by;
    const t = lenSq <= 1e-9 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
    const d = Math.hypot(px - t * bx, py - t * by);

    // Strongly favor segments near the previous snapped segment so overlapping / two-way roads never flip bearing 180°
    let segPenalty = 0;
    if (typeof preferredSegIndex === 'number' && preferredSegIndex >= 0) {
      const segIdx = i - 1;
      const forwardDelta = segIdx - preferredSegIndex;
      if (forwardDelta < -2) {
        segPenalty = 0.03; // Behind us on an out-and-back road
      } else if (forwardDelta > 30) {
        segPenalty = 0.025; // Far ahead on an overlapping return leg
      }
    }
    const score = d + segPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestDist = d;
      bestSegIdx = i - 1;
      bestCoord = {
        latitude: a.latitude + t * (b.latitude - a.latitude),
        longitude: a.longitude + t * (b.longitude - a.longitude),
      };
    }
  }

  if (!Number.isFinite(bestDist) || bestDist > maxSnapMiles) {
    return null;
  }

  // Look ahead ~0.025 mi (~130 ft) along the polyline so bearing ignores micro-segment curve jitter
  const segStart = polyline[bestSegIdx];
  let segEnd = polyline[bestSegIdx + 1];
  for (let k = bestSegIdx + 1; k < polyline.length; k++) {
    segEnd = polyline[k];
    if (haversineMiles(segStart, segEnd) >= 0.025) break;
  }

  return {
    snappedCoord: bestCoord,
    roadBearingDeg: computeBearingDegrees(segStart, segEnd),
    distanceMiles: bestDist,
    segmentIndex: bestSegIdx,
  };
}

export function computeBearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = (from.latitude * Math.PI) / 180;
  const lat2 = (to.latitude * Math.PI) / 180;
  const dLon = ((to.longitude - from.longitude) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

export function haversineMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function pointToSegmentMiles(p: LatLng, a: LatLng, b: LatLng): number {
  const cosLat = Math.cos((p.latitude * Math.PI) / 180);
  const px = (p.longitude - a.longitude) * cosLat * 69.172;
  const py = (p.latitude - a.latitude) * 69.0;
  const bx = (b.longitude - a.longitude) * cosLat * 69.172;
  const by = (b.latitude - a.latitude) * 69.0;
  const lenSq = bx * bx + by * by;
  if (lenSq <= 1e-9) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  return Math.hypot(px - t * bx, py - t * by);
}

/**
 * Returns the shortest perpendicular distance in miles from `point` to `polyline`.
 */
export function distanceToPolylineMiles(
  point: LatLng,
  polyline: LatLng[],
): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) return haversineMiles(point, polyline[0]);
  let minMiles = Infinity;
  for (let i = 1; i < polyline.length; i++) {
    const d = pointToSegmentMiles(point, polyline[i - 1], polyline[i]);
    if (d < minMiles) minMiles = d;
  }
  return minMiles;
}

/**
 * Returns true if `point` has drifted farther than `thresholdMiles` from `polyline`.
 */
export function isOffRoute(
  point: LatLng,
  polyline: LatLng[],
  thresholdMiles = 0.25,
): boolean {
  if (polyline.length < 2) return true;
  return distanceToPolylineMiles(point, polyline) > thresholdMiles;
}

/**
 * Returns the nearest LOW_CLEARANCE sign on `polyline` (within `corridorMiles`)
 * whose posted clearance is at or below `rigHeightInches`, or null when clear.
 */
export function findRouteLowBridgeSign(
  polyline: LatLng[],
  rigHeightInches: number,
  roadSigns: RoadSign[] = [],
  corridorMiles = 0.08,
): RoadSign | null {
  if (polyline.length < 2) return null;
  let closestSign: RoadSign | null = null;
  let closestDist = Infinity;

  for (const sign of roadSigns) {
    if (
      sign.kind !== 'LOW_CLEARANCE' ||
      typeof sign.heightInches !== 'number' ||
      sign.heightInches > rigHeightInches
    ) {
      continue;
    }
    const dist = distanceToPolylineMiles(
      { latitude: sign.latitude, longitude: sign.longitude },
      polyline,
    );
    if (dist <= corridorMiles && dist < closestDist) {
      closestDist = dist;
      closestSign = sign;
    }
  }

  return closestSign;
}

/**
 * Checks a route polyline against nearby low-clearance bridges and low-scoring truck segments.
 */
export function scanPolylineRestrictions(
  polyline: LatLng[],
  profile: TruckProfile | null,
  roadSigns: RoadSign[] = [],
  safetySegments: RoadSafetySegment[] = [],
): string | null {
  if (polyline.length === 0) return getClearanceWarning(profile);
  const rigHeight = profile?.heightInches ?? 162;

  const blockingBridge = findRouteLowBridgeSign(polyline, rigHeight, roadSigns, 0.08);
  if (blockingBridge) {
    return `Route passes low clearance (${blockingBridge.label}) — exceeds rig limit`;
  }

  for (const seg of safetySegments) {
    if (seg.safetyScore >= 40) continue;
    const touchesRoute = seg.coordinates.some(
      (pt) => !isOffRoute(pt, polyline, 0.08),
    );
    if (touchesRoute) {
      return `Caution: route touches flagged road (${seg.roadName}, score ${seg.safetyScore})`;
    }
  }

  return getClearanceWarning(profile);
}

function getClearanceWarning(profile: TruckProfile | null): string | null {
  if (!profile) return null;
  if (profile.heightInches > 162) {
    const ft = Math.floor(profile.heightInches / 12);
    const rem = profile.heightInches % 12;
    return `Over-height (${ft}'${rem}") — low bridge clearance alerts active`;
  }
  if (profile.weightLbs > 80000) {
    return `Overweight (${(profile.weightLbs / 1000).toFixed(1)}k lbs) — permit/bridge restrictions apply`;
  }
  if (profile.hazmatClass !== 'None') {
    const tunnelNote =
      profile.tunnelCategory && profile.tunnelCategory !== 'None'
        ? ` · Tunnel ${profile.tunnelCategory}`
        : '';
    return `Hazmat active (${profile.hazmatClass}${tunnelNote}) — hazmat/tunnel restrictions apply`;
  }
  return null;
}

function mapHazmatToHere(
  hazmatClass: TruckProfile['hazmatClass'],
): string | undefined {
  switch (hazmatClass) {
    case 'Class 1':
      return 'explosive';
    case 'Class 2':
      return 'gas';
    case 'Class 3':
      return 'flammable';
    case 'Class 4':
      return 'combustible';
    case 'Class 5':
      return 'organic';
    case 'Class 6':
      return 'poison';
    case 'Class 7':
      return 'radioactive';
    case 'Class 8':
      return 'corrosive';
    case 'Harmful to Water':
      return 'harmfulToWater';
    case 'Class 9':
    case 'Other':
      return 'other';
    default:
      return undefined;
  }
}

const DECODING_TABLE = [
  62, -1, -1, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, -1, -1, -1, -1, -1, -1, -1,
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
  22, 23, 24, 25, -1, -1, -1, -1, 63, -1, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
  36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51,
];

/**
 * Decodes HERE Flexible Polyline strings into LatLng coordinates.
 */
export function decodeHerePolyline(encoded: string): LatLng[] {
  let index = 0;
  const decodeUnsigned = (): number => {
    let result = 0;
    let shift = 0;
    while (index < encoded.length) {
      const code = encoded.charCodeAt(index++) - 45;
      const val = code >= 0 && code < DECODING_TABLE.length ? DECODING_TABLE[code] : -1;
      if (val < 0) throw new Error('Invalid HERE polyline character');
      result |= (val & 0x1f) << shift;
      if ((val & 0x20) === 0) return result;
      shift += 5;
    }
    throw new Error('Truncated HERE polyline');
  };

  const decodeSigned = (): number => {
    const val = decodeUnsigned();
    return (val & 1) !== 0 ? ~(val >> 1) : val >> 1;
  };

  const headerVersion = decodeUnsigned();
  if (headerVersion !== 1) return [];
  const headerContent = decodeUnsigned();
  const precision = headerContent & 15;
  const thirdDim = (headerContent >> 4) & 7;
  const factor = Math.pow(10, precision);

  const coords: LatLng[] = [];
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    lat += decodeSigned();
    lng += decodeSigned();
    if (thirdDim !== 0) {
      decodeSigned();
    }
    coords.push({ latitude: lat / factor, longitude: lng / factor });
  }
  return coords;
}

function buildMockRoute(params: CalculateTruckRouteParams): TruckRouteResult {
  const stops = params.stops ?? [];
  const isDefaultCorridor =
    stops.length === 0 &&
    Math.abs(params.origin.latitude - 41.525) < 0.01 &&
    Math.abs(params.origin.longitude - -88.081) < 0.01 &&
    Math.abs(params.destination.latitude - MOCK_ROUTE_DESTINATION.latitude) < 0.001 &&
    Math.abs(params.destination.longitude - MOCK_ROUTE_DESTINATION.longitude) < 0.001;

  const polyline: LatLng[] = isDefaultCorridor
    ? MOCK_I80_CORRIDOR_POLYLINE
    : [
        params.origin,
        ...stops.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
        params.destination,
      ];

  let totalMiles = 0;
  for (let i = 1; i < polyline.length; i++) {
    totalMiles += haversineMiles(polyline[i - 1], polyline[i]);
  }
  const distanceMiles = Math.max(1, Math.round(totalMiles * 10) / 10);
  const durationMinutes = Math.max(2, Math.round((distanceMiles / 55) * 60));
  const firstTarget = stops[0]?.label ?? params.destinationLabel ?? 'Gary, IN';
  const nextDist =
    polyline.length > 1
      ? Math.max(0.4, Math.round(haversineMiles(polyline[0], polyline[1]) * 10) / 10)
      : 14.2;

  return {
    polyline,
    distanceMiles,
    durationMinutes,
    avoidedSegmentIds: params.avoidSegmentIds ?? [],
    isMocked: true,
    nextTurnInstruction: `Head toward ${firstTarget}`,
    nextTurnDistanceMiles: nextDist,
    steps: [
      {
        instruction: `Head toward ${firstTarget}`,
        distanceMiles: nextDist,
        arrow: '↑',
        coordinate: polyline[1] ?? params.destination,
      },
      {
        instruction: `Arrive at ${params.destinationLabel ?? 'Destination'}`,
        distanceMiles: Math.max(0.2, Math.round((distanceMiles - nextDist) * 10) / 10),
        arrow: '🎯',
        coordinate: params.destination,
      },
    ],
    truckSpeedLimitMph: 65,
    clearanceWarning: scanPolylineRestrictions(
      polyline,
      params.truckProfile,
      params.roadSigns,
      params.safetySegments,
    ),
  };
}

function modifierToArrow(modifier?: string): string {
  switch (modifier) {
    case 'left':
    case 'sharp left':
    case 'slight left':
      return '↰';
    case 'right':
    case 'sharp right':
    case 'slight right':
      return '↱';
    case 'uturn':
      return '⮌';
    default:
      return '↑';
  }
}

function formatOsrmStepInstruction(
  type: string | undefined,
  modifier: string | undefined,
  road: string,
  arrow: string,
  destinationLabel: string,
): string {
  if (type === 'arrive') return `Arrive at ${destinationLabel}`;
  if (type === 'depart') return `Depart on ${road}`;
  if (type === 'roundabout' || type === 'rotary') return `Take roundabout onto ${road}`;
  if (type === 'off ramp' || type === 'exit') return `Take exit toward ${road}`;
  if (type === 'on ramp') return `Take ramp onto ${road}`;
  if (type === 'merge') return `Merge onto ${road}`;
  if (type === 'fork') {
    return modifier?.includes('left') ? `Keep left onto ${road}` : `Keep right onto ${road}`;
  }
  return arrow === '↑' ? `Continue on ${road}` : `Turn onto ${road}`;
}

function parseOsrmSingleRoute(
  route: any,
  params: CalculateTruckRouteParams,
): TruckRouteResult | null {
  const coords: [number, number][] = route?.geometry?.coordinates ?? [];
  if (coords.length < 2) return null;

  const steps = route?.legs?.[0]?.steps ?? [];
  const nextStep = steps.length > 1 ? steps[1] : steps[0];
  const activeStep = steps[0];
  const stepName = nextStep?.name ? nextStep.name : activeStep?.name ?? '';
  const modifier = nextStep?.maneuver?.modifier ?? activeStep?.maneuver?.modifier;
  const nextTurnArrow =
    nextStep?.maneuver?.type === 'arrive' ? '🎯' : modifierToArrow(modifier);

  const rawLanes = nextStep?.intersections?.[0]?.lanes ?? activeStep?.intersections?.[0]?.lanes;
  const lanes =
    Array.isArray(rawLanes) && rawLanes.length > 0
      ? rawLanes.slice(0, 4).map((ln: { valid?: boolean; indications?: string[] }) => ({
          valid: Boolean(ln.valid),
          arrow: modifierToArrow(ln.indications?.[0]),
        }))
      : undefined;

  const stepMiles =
    typeof activeStep?.distance === 'number'
      ? Math.max(0.1, Math.round((activeStep.distance / 1609.34) * 10) / 10)
      : 0.5;

  const destLabel = params.destinationLabel ?? 'Destination';
  const instruction = stepName
    ? formatOsrmStepInstruction(
        nextStep?.maneuver?.type,
        modifier,
        stepName,
        nextTurnArrow,
        destLabel,
      )
    : `Continue toward ${destLabel}`;

  const parsedSteps: RouteStep[] = (route?.legs ?? []).flatMap(
    (leg: { steps?: any[] }, legIdx: number, allLegs: any[]) =>
      (leg.steps ?? []).map((st: {
        name?: string;
        distance?: number;
        maneuver?: { type?: string; modifier?: string; location?: [number, number] };
        intersections?: { lanes?: { valid?: boolean; indications?: string[] }[] }[];
      }) => {
        const arr =
          st.maneuver?.type === 'arrive' ? '🎯' : modifierToArrow(st.maneuver?.modifier);
        const road = st.name ? st.name : 'current road';
        const legTarget =
          legIdx < (params.stops?.length ?? 0) && allLegs.length > 1
            ? params.stops?.[legIdx]?.label ?? destLabel
            : destLabel;
        const loc = st.maneuver?.location;
        const stLanes = st.intersections?.[0]?.lanes;
        return {
          instruction: formatOsrmStepInstruction(
            st.maneuver?.type,
            st.maneuver?.modifier,
            road,
            arr,
            legTarget,
          ),
          distanceMiles:
            typeof st.distance === 'number'
              ? Math.max(0.1, Math.round((st.distance / 1609.34) * 10) / 10)
              : 0.1,
          arrow: arr,
          coordinate:
            Array.isArray(loc) && loc.length === 2
              ? { latitude: loc[1], longitude: loc[0] }
              : undefined,
          lanes:
            Array.isArray(stLanes) && stLanes.length > 0
              ? stLanes.slice(0, 4).map((ln) => ({
                  valid: Boolean(ln.valid),
                  arrow: modifierToArrow(ln.indications?.[0]),
                }))
              : undefined,
        };
      }),
  );

  const polyline = coords.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
  return {
    polyline,
    distanceMiles: Math.max(
      0.1,
      Math.round(((route.distance ?? 0) / 1609.34) * 10) / 10,
    ),
    durationMinutes: Math.max(1, Math.round((route.duration ?? 60) / 60)),
    avoidedSegmentIds: params.avoidSegmentIds ?? [],
    isMocked: false,
    nextTurnInstruction: instruction,
    nextTurnDistanceMiles: stepMiles,
    nextTurnArrow,
    lanes,
    steps: parsedSteps.length > 0 ? parsedSteps : undefined,
    truckSpeedLimitMph: 65,
    clearanceWarning: scanPolylineRestrictions(
      polyline,
      params.truckProfile,
      params.roadSigns,
      params.safetySegments,
    ),
  };
}

async function fetchOsrmRoutes(
  params: CalculateTruckRouteParams,
): Promise<TruckRouteResult[]> {
  try {
    const waypoints = [
      params.origin,
      ...(params.stops ?? []).map((s) => ({
        latitude: s.latitude,
        longitude: s.longitude,
      })),
      params.destination,
    ];
    const coordStr = waypoints
      .map((p) => `${p.longitude},${p.latitude}`)
      .join(';');

    const res = await fetchWithTimeout(
      `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=true&alternatives=3&continue_straight=false`,
    );
    if (!res.ok) return [];
    const data = await res.json();
    const rawRoutes: any[] = Array.isArray(data?.routes) ? data.routes : [];
    const parsed = rawRoutes
      .map((rt) => parseOsrmSingleRoute(rt, params))
      .filter((rt): rt is TruckRouteResult => Boolean(rt));
    return parsed;
  } catch {
    return [];
  }
}

async function fetchOsrmRoute(
  params: CalculateTruckRouteParams,
): Promise<TruckRouteResult | null> {
  const routes = await fetchOsrmRoutes(params);
  if (routes.length === 0) return null;
  // Prefer direct / shortest-balanced route so drivers aren't forced on unnecessary long highway detours
  const ranked = [...routes].sort((a, b) => {
    const scoreA = a.durationMinutes * 0.55 + a.distanceMiles * 0.85;
    const scoreB = b.durationMinutes * 0.55 + b.distanceMiles * 0.85;
    return scoreA - scoreB;
  });
  return ranked[0] ?? routes[0];
}

function getPolylineProgress(
  point: LatLng,
  polyline: LatLng[],
  minSegIndex = 0,
): number {
  if (polyline.length <= 1) return 0;
  let bestProgress = minSegIndex;
  let bestDist = Infinity;
  const start = Math.max(1, minSegIndex + 1);
  for (let i = start; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    const cosLat = Math.cos((point.latitude * Math.PI) / 180);
    const px = (point.longitude - a.longitude) * cosLat * 69.172;
    const py = (point.latitude - a.latitude) * 69.0;
    const bx = (b.longitude - a.longitude) * cosLat * 69.172;
    const by = (b.latitude - a.latitude) * 69.0;
    const lenSq = bx * bx + by * by;
    const t = lenSq <= 1e-9 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
    const d = Math.hypot(px - t * bx, py - t * by);
    if (d < bestDist) {
      bestDist = d;
      bestProgress = i - 1 + t;
    }
  }
  return bestProgress;
}

/**
 * Computes the live upcoming turn instruction and remaining distance to maneuver
 * along the active route polyline without extra routing API calls.
 */
export function getActiveNavigationTurn(
  currentLocation: LatLng,
  route: TruckRouteResult | null,
): {
  instruction: string;
  distanceMiles: number;
  arrow: string;
  lanes?: { valid: boolean; arrow: string }[];
  coordinate?: LatLng;
} | null {
  if (!route) return null;
  const steps = route.steps ?? [];
  const stepWithCoords = steps.filter((s) => Boolean(s.coordinate));
  if (stepWithCoords.length === 0) {
    return {
      instruction: route.nextTurnInstruction ?? 'Continue on route',
      distanceMiles: route.nextTurnDistanceMiles ?? route.distanceMiles,
      arrow: route.nextTurnArrow ?? '↑',
      lanes: route.lanes,
      coordinate: route.polyline[route.polyline.length - 1],
    };
  }

  const polyline = route.polyline;
  const currProgress = polyline.length > 1 ? getPolylineProgress(currentLocation, polyline, 0) : 0;

  let minSegIdx = 0;
  const stepProgresses = stepWithCoords.map((s) => {
    const p =
      polyline.length > 1
        ? getPolylineProgress(s.coordinate!, polyline, minSegIdx)
        : 0;
    minSegIdx = Math.floor(p);
    return p;
  });

  const startIdx = stepWithCoords.length > 1 ? 1 : 0;
  let chosen = stepWithCoords[stepWithCoords.length - 1];
  for (let i = startIdx; i < stepWithCoords.length; i++) {
    const candidate = stepWithCoords[i];
    const dist = haversineMiles(currentLocation, candidate.coordinate!);
    const aheadOnPolyline = polyline.length <= 1 || stepProgresses[i] > currProgress + 0.005;
    if ((aheadOnPolyline && dist > 0.03) || i === stepWithCoords.length - 1) {
      chosen = candidate;
      break;
    }
  }

  const distMiles = chosen.coordinate
    ? Math.max(0.1, Math.round(haversineMiles(currentLocation, chosen.coordinate) * 10) / 10)
    : chosen.distanceMiles;

  return {
    instruction: chosen.instruction,
    distanceMiles: distMiles,
    arrow: chosen.arrow,
    lanes: chosen.lanes ?? route.lanes,
    coordinate: chosen.coordinate,
  };
}

export interface LiveRouteProgress {
  remainingDistanceMiles: number;
  remainingDurationMinutes: number;
  traveledMiles: number;
  progressFraction: number;
  arrivalTimestampMs: number;
}

/**
 * Returns the maneuver/turn count for a calculated route.
 */
export function getRouteTurnCount(route: TruckRouteResult | null): number {
  if (!route) return 0;
  if (Array.isArray(route.steps) && route.steps.length > 0) {
    return route.steps.length;
  }
  return route.nextTurnInstruction ? 1 : 0;
}

/**
 * Adjusts route drive time (minutes) based on a company speed-limit offset (-12 to +12 MPH)
 * and optional governed speed cap.
 */
export function adjustDurationForSpeedPolicy(input: {
  distanceMiles: number;
  baseDurationMinutes: number;
  speedOffsetMph?: number;
  governedSpeedMph?: number | null;
}): number {
  const dist = Math.max(0, input.distanceMiles);
  const baseMins = Math.max(0, input.baseDurationMinutes);
  if (dist <= 0.05 || baseMins <= 0) return Math.round(baseMins);

  const offset =
    typeof input.speedOffsetMph === 'number' && Number.isFinite(input.speedOffsetMph)
      ? Math.max(-12, Math.min(12, Math.round(input.speedOffsetMph)))
      : 0;
  const gov =
    typeof input.governedSpeedMph === 'number' && input.governedSpeedMph > 0
      ? input.governedSpeedMph
      : null;

  if (offset === 0 && gov === null) return Math.round(baseMins);

  const baseAvgMph = Math.max(12, Math.min(78, dist / (baseMins / 60)));
  let adjustedMph = baseAvgMph + offset;
  if (gov !== null) {
    adjustedMph = Math.min(adjustedMph, gov);
  }
  adjustedMph = Math.max(12, adjustedMph);
  return Math.max(1, Math.round((dist / adjustedMph) * 60));
}

/**
 * Computes live remaining route distance, remaining duration, distance traveled,
 * and updated arrival timestamp from the truck's current GPS coordinate and speed.
 */
export function getLiveRouteProgress(
  currentLocation: LatLng,
  route: TruckRouteResult | null,
  currentSpeedMph = 0,
  nowMs = Date.now(),
  speedOffsetMph = 0,
  governedSpeedMph: number | null = null,
  etaPaceFactor = 1.0,
): LiveRouteProgress | null {
  const safePaceFactor =
    Number.isFinite(etaPaceFactor) && etaPaceFactor > 0
      ? Math.max(0.85, Math.min(1.45, etaPaceFactor))
      : 1.0;
  if (!route) return null;
  if (route.polyline.length < 2) {
    const dist = Math.max(0, route.distanceMiles);
    const baseMins = adjustDurationForSpeedPolicy({
      distanceMiles: dist,
      baseDurationMinutes: Math.max(0, route.durationMinutes),
      speedOffsetMph,
      governedSpeedMph,
    });
    const mins = Math.max(0, Math.round(baseMins * safePaceFactor));
    return {
      remainingDistanceMiles: dist,
      remainingDurationMinutes: mins,
      traveledMiles: 0,
      progressFraction: 0,
      arrivalTimestampMs: nowMs + mins * 60_000,
    };
  }

  const polyline = route.polyline;
  const segLengths: number[] = [];
  let totalPolyMiles = 0;
  for (let i = 1; i < polyline.length; i++) {
    const len = haversineMiles(polyline[i - 1], polyline[i]);
    segLengths.push(len);
    totalPolyMiles += len;
  }

  const progress = getPolylineProgress(currentLocation, polyline, 0);
  const rawIdx = Math.floor(progress);
  const segIdx = Math.min(Math.max(0, rawIdx), segLengths.length - 1);
  const frac = Math.min(1, Math.max(0, progress - segIdx));

  let remainingPolyMiles = segLengths[segIdx] * (1 - frac);
  for (let i = segIdx + 1; i < segLengths.length; i++) {
    remainingPolyMiles += segLengths[i];
  }

  const scale =
    totalPolyMiles > 0.05 && route.distanceMiles > 0
      ? route.distanceMiles / totalPolyMiles
      : 1;
  const remainingDistanceMiles = Math.max(
    0,
    Math.round(remainingPolyMiles * scale * 10) / 10,
  );
  const totalRouteMiles =
    route.distanceMiles > 0 ? route.distanceMiles : Math.round(totalPolyMiles * 10) / 10;
  const progressFraction =
    totalPolyMiles > 0
      ? Math.min(1, Math.max(0, 1 - remainingPolyMiles / totalPolyMiles))
      : 0;
  const traveledMiles = Math.max(
    0,
    Math.round((totalRouteMiles - remainingDistanceMiles) * 10) / 10,
  );

  const clampedOffset = Math.max(-12, Math.min(12, Math.round(speedOffsetMph || 0)));
  const baseRouteAvgMph =
    route.durationMinutes > 0 && totalRouteMiles > 0
      ? Math.min(72, Math.max(15, (totalRouteMiles / route.durationMinutes) * 60))
      : 55;
  let policyRouteAvgMph = Math.max(12, baseRouteAvgMph + clampedOffset);
  if (typeof governedSpeedMph === 'number' && governedSpeedMph > 0) {
    policyRouteAvgMph = Math.min(policyRouteAvgMph, governedSpeedMph);
  }
  const effectiveSpeedMph =
    currentSpeedMph >= 20
      ? policyRouteAvgMph * 0.65 + Math.min(75, currentSpeedMph) * 0.35
      : policyRouteAvgMph;
  const rawRemainingMins =
    remainingDistanceMiles <= 0.05
      ? 0
      : (remainingDistanceMiles / Math.max(12, effectiveSpeedMph)) * 60 * safePaceFactor;
  const remainingDurationMinutes = Math.max(0, Math.round(rawRemainingMins));

  return {
    remainingDistanceMiles,
    remainingDurationMinutes,
    traveledMiles,
    progressFraction,
    arrivalTimestampMs: nowMs + remainingDurationMinutes * 60_000,
  };
}

export interface FollowCameraTarget {
  center: [number, number]; // [lng, lat]
  zoom: number;
  pitch: number;
  bearing: number;
}

/**
 * Computes navigation Follow Mode camera zoom, pitch, and forward look-ahead center
 * based on vehicle speed and upcoming turn distance so drivers get a close street view
 * when turning/in city and a clear look-ahead corridor on highways.
 */
export function computeFollowCameraTarget(input: {
  currentLocation: LatLng;
  heading?: number;
  speedMph?: number;
  nextTurnDistanceMiles?: number | null;
  hasActiveRoute?: boolean;
  zoomBias?: number;
}): FollowCameraTarget {
  const speed = Math.max(0, input.speedMph ?? 0);
  const turnDist =
    typeof input.nextTurnDistanceMiles === 'number' &&
    Number.isFinite(input.nextTurnDistanceMiles)
      ? input.nextTurnDistanceMiles
      : null;

  // Continuous dynamic zoom & pitch based on speed (17.6 at <=5 MPH down to 15.2 at >=70 MPH)
  const speedRatio = Math.max(0, Math.min(1, (speed - 5) / 65));
  const speedZoom = 17.6 - speedRatio * 2.4;
  const speedPitch = 66 - speedRatio * 7;

  // Smoothly tighten zoom toward intersection scale as vehicle approaches a turn (<= 0.45 mi)
  const turnProximity =
    input.hasActiveRoute && turnDist !== null && turnDist <= 0.45
      ? Math.max(0, Math.min(1, 1 - turnDist / 0.45))
      : 0;
  const targetTurnZoom = Math.max(speedZoom, 17.55);
  const baseZoom = speedZoom + (targetTurnZoom - speedZoom) * turnProximity;
  const pitch = Math.round((speedPitch + (66 - speedPitch) * turnProximity) * 2) / 2;

  const zoom =
    Math.round(Math.max(9.0, Math.min(19.5, baseZoom + (input.zoomBias ?? 0))) * 100) /
    100;
  const bearing =
    typeof input.heading === 'number' && Number.isFinite(input.heading) && input.heading >= 0
      ? input.heading
      : 0;
  const headingRad = (bearing * Math.PI) / 180;
  const cosLat = Math.max(
    0.2,
    Math.cos((input.currentLocation.latitude * Math.PI) / 180),
  );
  // Moderate forward look-ahead so small heading changes never swing the viewport wildly
  const metersPerPixel = (156543.03 * cosLat) / Math.pow(2, zoom);
  const lookaheadMeters = Math.max(35, Math.min(900, 110 * metersPerPixel));
  const dLat = (lookaheadMeters * Math.cos(headingRad)) / 111320;
  const dLng = (lookaheadMeters * Math.sin(headingRad)) / (111320 * cosLat);

  return {
    center: [
      input.currentLocation.longitude + dLng,
      input.currentLocation.latitude + dLat,
    ],
    zoom,
    pitch,
    bearing,
  };
}

async function fetchHereRoutes(
  params: CalculateTruckRouteParams,
  routingMode: 'fast' | 'short' = 'fast',
  alternatives = 2,
): Promise<TruckRouteResult[]> {
  const apiKey = getEffectiveHereApiKey();
  if (!apiKey) return [];

  const query = new URLSearchParams({
    transportMode: 'truck',
    routingMode,
    alternatives: String(alternatives),
    origin: `${params.origin.latitude},${params.origin.longitude}`,
    destination: `${params.destination.latitude},${params.destination.longitude}`,
    return: 'summary,polyline,actions,turnByTurnActions',
    apiKey,
  });

  if (params.truckProfile) {
    // HERE Routing v8 expects metric units (cm, kg)
    const heightCm = Math.round(params.truckProfile.heightInches * 2.54);
    const widthCm = Math.round(params.truckProfile.widthInches * 2.54);
    const lengthCm = Math.round(params.truckProfile.lengthFeet * 30.48);
    const grossWeightKg = Math.round(params.truckProfile.weightLbs * 0.453592);

    query.set('truck[height]', String(heightCm));
    query.set('truck[width]', String(widthCm));
    query.set('truck[length]', String(lengthCm));
    query.set('truck[grossWeight]', String(grossWeightKg));
    query.set('truck[axleCount]', String(params.truckProfile.axleCount));

    const hazmat = mapHazmatToHere(params.truckProfile.hazmatClass);
    if (hazmat) {
      query.set('truck[shippedHazardousGoods]', hazmat);
    }
    if (
      params.truckProfile.tunnelCategory &&
      params.truckProfile.tunnelCategory !== 'None'
    ) {
      query.set('truck[tunnelCategory]', params.truckProfile.tunnelCategory);
    }
    const trailerCount =
      params.truckProfile.trailerCount ??
      (params.truckProfile.truckClass === 'DOUBLES_TRIPLES' ? 2 : undefined);
    if (trailerCount && trailerCount >= 1) {
      query.set('truck[trailerCount]', String(trailerCount));
    }
  }

  // Only pass valid HERE topology segment IDs (avoid app-local seg-* IDs that trigger 400 Bad Request)
  const hereAvoidSegments = (params.avoidSegmentIds ?? []).filter(
    (id) => !id.startsWith('seg-'),
  );
  if (hereAvoidSegments.length > 0) {
    query.set('avoid[segments]', hereAvoidSegments.join(','));
  }

  for (const stop of params.stops ?? []) {
    query.append('via', `${stop.latitude},${stop.longitude}`);
  }

  try {
    const response = await fetchWithTimeout(
      `https://router.hereapi.com/v8/routes?${query.toString()}`,
    );
    if (!response.ok) return [];
    const data = await response.json();
    const rawHereRoutes: any[] = Array.isArray(data?.routes) ? data.routes : [];
    const fallback = buildMockRoute(params);
    const out: TruckRouteResult[] = [];

    for (const rawRt of rawHereRoutes) {
      const sections: any[] = rawRt?.sections ?? [];
      if (sections.length === 0 || !sections[0]?.summary) continue;

      const stitchedPolyline: LatLng[] = [];
      const stitchedSteps: RouteStep[] = [];
      let totalLengthMeters = 0;
      let totalDurationSeconds = 0;

      for (const sec of sections) {
        totalLengthMeters += sec?.summary?.length ?? 0;
        totalDurationSeconds += sec?.summary?.duration ?? 0;
        const secDecoded =
          typeof sec?.polyline === 'string'
            ? decodeHerePolyline(sec.polyline)
            : [];
        for (const pt of secDecoded) {
          const last = stitchedPolyline[stitchedPolyline.length - 1];
          if (
            !last ||
            Math.abs(last.latitude - pt.latitude) > 1e-6 ||
            Math.abs(last.longitude - pt.longitude) > 1e-6
          ) {
            stitchedPolyline.push(pt);
          }
        }
        if (Array.isArray(sec?.actions)) {
          for (const act of sec.actions as {
            instruction?: string;
            length?: number;
            direction?: string;
            action?: string;
            offset?: number;
          }[]) {
            const arrow = act.action === 'arrive' ? '🎯' : modifierToArrow(act.direction);
            const coord =
              typeof act.offset === 'number' && secDecoded[act.offset]
                ? secDecoded[act.offset]
                : undefined;
            stitchedSteps.push({
              instruction: act.instruction || 'Continue',
              distanceMiles:
                typeof act.length === 'number'
                  ? Math.max(0.1, Math.round((act.length / 1609.34) * 10) / 10)
                  : 0.1,
              arrow,
              coordinate: coord,
            });
          }
        }
      }

      const activePolyline = stitchedPolyline.length > 1 ? stitchedPolyline : fallback.polyline;
      const primaryStep = stitchedSteps.length > 1 ? stitchedSteps[1] : stitchedSteps[0];
      const hereInstruction =
        primaryStep?.instruction || fallback.nextTurnInstruction;
      const hereStepMiles =
        stitchedSteps[0]?.distanceMiles ?? fallback.nextTurnDistanceMiles;
      const hereSteps = stitchedSteps.length > 0 ? stitchedSteps : fallback.steps;

      out.push({
        polyline: activePolyline,
        distanceMiles: Math.max(0.1, Math.round((totalLengthMeters / 1609.34) * 10) / 10),
        durationMinutes: Math.max(1, Math.round(totalDurationSeconds / 60)),
        avoidedSegmentIds: params.avoidSegmentIds ?? [],
        isMocked: false,
        nextTurnInstruction: hereInstruction,
        nextTurnDistanceMiles: hereStepMiles,
        nextTurnArrow: primaryStep?.arrow,
        steps: hereSteps,
        truckSpeedLimitMph: 65,
        clearanceWarning: scanPolylineRestrictions(
          activePolyline,
          params.truckProfile,
          params.roadSigns,
          params.safetySegments,
        ),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function dedupeCandidateRoutes(routes: TruckRouteResult[]): TruckRouteResult[] {
  const unique: TruckRouteResult[] = [];
  for (const rt of routes) {
    const turns = getRouteTurnCount(rt);
    const exists = unique.some(
      (u) =>
        Math.abs(u.distanceMiles - rt.distanceMiles) < 0.25 &&
        Math.abs(u.durationMinutes - rt.durationMinutes) <= 1 &&
        Math.abs(getRouteTurnCount(u) - turns) <= 1,
    );
    if (!exists) {
      unique.push(rt);
    }
  }
  return unique;
}

/**
 * Returns a copy of `route` annotated with exact low-bridge blocking flags
 * so routing sorters and UI never treat an unsafe bridge route as clear.
 */
function annotateRouteClearance(
  route: TruckRouteResult,
  params: CalculateTruckRouteParams,
): TruckRouteResult {
  const rigHeight = params.truckProfile?.heightInches ?? 162;
  const blockingBridge = findRouteLowBridgeSign(
    route.polyline,
    rigHeight,
    params.roadSigns,
    0.08,
  );
  const clearanceWarning = scanPolylineRestrictions(
    route.polyline,
    params.truckProfile,
    params.roadSigns,
    params.safetySegments,
  );
  return {
    ...route,
    clearanceWarning,
    blockedByLowBridge: Boolean(blockingBridge),
    blockingBridgeLabel: blockingBridge?.label ?? null,
  };
}

/**
 * Generates perpendicular detour waypoints around a blocking low bridge
 * so car-only fallback engines (OSRM) or alternative probes can route around it.
 */
export function buildBridgeDetourWaypoints(
  bridge: RoadSign,
  origin: LatLng,
  destination: LatLng,
): RouteStop[] {
  const dLat = destination.latitude - origin.latitude;
  const dLng = destination.longitude - origin.longitude;
  const cosLat = Math.max(0.2, Math.cos((bridge.latitude * Math.PI) / 180));
  const vx = dLng * cosLat;
  const vy = dLat;
  const mag = Math.hypot(vx, vy) || 1;
  // Perpendicular unit vector in local miles
  const px = -vy / mag;
  const py = vx / mag;

  const distancesMiles = [0.6, 1.5, 2.8];
  const stops: RouteStop[] = [];
  for (const dist of distancesMiles) {
    for (const side of [-1, 1]) {
      const latOffset = (py * dist * side) / 69.0;
      const lngOffset = (px * dist * side) / (69.172 * cosLat);
      stops.push({
        id: `bridge-bypass-${bridge.id}-${dist}-${side > 0 ? 'r' : 'l'}`,
        label: `Bridge Bypass (${bridge.label})`,
        latitude: bridge.latitude + latOffset,
        longitude: bridge.longitude + lngOffset,
        kind: 'WAYPOINT',
      });
    }
  }
  return stops;
}

async function probeRoutesAroundLowBridge(
  params: CalculateTruckRouteParams,
  bridge: RoadSign,
): Promise<TruckRouteResult[]> {
  const detourStops = buildBridgeDetourWaypoints(bridge, params.origin, params.destination);
  const existingStops = params.stops ?? [];
  const results = await Promise.all(
    detourStops.map((bypass) => {
      const probeParams: CalculateTruckRouteParams = {
        ...params,
        stops: [...existingStops, bypass],
      };
      return fetchOsrmRoutes(probeParams);
    }),
  );
  return results
    .flat()
    .map((rt) => annotateRouteClearance(rt, params))
    .filter((rt) => !rt.blockedByLowBridge);
}

/**
 * Computes up to 3 distinct route options for route selection (Direct/Shortest, Fastest, Alternate),
 * each with turn count, duration, and distance. Always ranks clear routes above any route blocked
 * by a low bridge and probes detour corridors whenever a low bridge is detected.
 */
export async function calculateTruckRouteOptions(
  params: CalculateTruckRouteParams,
): Promise<TruckRouteOption[]> {
  const apiKey = getEffectiveHereApiKey();
  const rigHeight = params.truckProfile?.heightInches ?? 162;
  let pool: TruckRouteResult[] = [];
  let engineUsed: 'HERE_TRUCK' | 'OSRM_FALLBACK' | 'MOCK' = 'MOCK';

  if (apiKey) {
    const [fastRoutes, shortRoutes] = await Promise.all([
      fetchHereRoutes(params, 'fast', 2),
      fetchHereRoutes(params, 'short', 0),
    ]);
    pool = [...shortRoutes, ...fastRoutes];
    if (pool.length > 0) engineUsed = 'HERE_TRUCK';
  }

  if (pool.length === 0) {
    pool = await fetchOsrmRoutes(params);
    if (pool.length > 0) {
      engineUsed = 'OSRM_FALLBACK';
      if (!apiKey) {
        logDiagnostic({
          severity: 'WARN',
          category: 'API',
          event: 'OSRM_FALLBACK_NO_HERE_KEY',
          message:
            'No HERE Truck API key configured — using OSRM car routing with local low-bridge avoidance.',
          truckName: params.truckProfile?.name,
          rigHeightInches: rigHeight,
          lat: params.origin.latitude,
          lng: params.origin.longitude,
        });
      }
    }
  }

  let candidates = dedupeCandidateRoutes(
    pool.map((rt) => annotateRouteClearance(rt, params)),
  );

  // If ANY candidate passes under a low bridge, immediately probe detour corridors around it
  const blockedCandidate = candidates.find((c) => c.blockedByLowBridge);
  if (blockedCandidate) {
    const bridge = findRouteLowBridgeSign(
      blockedCandidate.polyline,
      rigHeight,
      params.roadSigns,
      0.08,
    );
    if (bridge) {
      logDiagnostic({
        severity: 'WARN',
        category: 'BRIDGE',
        event: 'LOW_BRIDGE_ON_CANDIDATE_ROUTE',
        message: `Initial route hit ${bridge.label} bridge (rig ${Math.floor(rigHeight / 12)}'${rigHeight % 12}") — probing bypass detours.`,
        truckName: params.truckProfile?.name,
        rigHeightInches: rigHeight,
        lat: bridge.latitude,
        lng: bridge.longitude,
        meta: {
          bridgeId: bridge.id,
          bridgeInches: bridge.heightInches ?? null,
          engine: engineUsed,
        },
      });
      const bypassRoutes = await probeRoutesAroundLowBridge(params, bridge);
      if (bypassRoutes.length > 0) {
        candidates = dedupeCandidateRoutes([...bypassRoutes, ...candidates]);
        logDiagnostic({
          severity: 'INFO',
          category: 'BRIDGE',
          event: 'LOW_BRIDGE_BYPASS_FOUND',
          message: `Found ${bypassRoutes.length} clear detour route(s) avoiding ${bridge.label} bridge.`,
          truckName: params.truckProfile?.name,
          rigHeightInches: rigHeight,
          lat: bridge.latitude,
          lng: bridge.longitude,
        });
      } else {
        logDiagnostic({
          severity: 'CRITICAL',
          category: 'BRIDGE',
          event: 'LOW_BRIDGE_NO_BYPASS_FOUND',
          message: `NO clear bypass found around ${bridge.label} bridge for ${params.destinationLabel ?? 'destination'}.`,
          truckName: params.truckProfile?.name,
          rigHeightInches: rigHeight,
          lat: bridge.latitude,
          lng: bridge.longitude,
        });
      }
    }
  }

  // If routing engine returned fewer than 3 alternatives on a multi-street trip, probe alternate corridor nudges
  const chordMiles = haversineMiles(params.origin, params.destination);
  if (
    candidates.length > 0 &&
    candidates.length < 3 &&
    (params.stops?.length ?? 0) === 0 &&
    chordMiles >= 1.0 &&
    !candidates[0].isMocked
  ) {
    const midLat = (params.origin.latitude + params.destination.latitude) / 2;
    const midLng = (params.origin.longitude + params.destination.longitude) / 2;
    const dLat = params.destination.latitude - params.origin.latitude;
    const dLng = params.destination.longitude - params.origin.longitude;
    const offsetScale = 0.16;
    const nudgeA: RouteStop = {
      id: 'alt-nudge-a',
      label: 'Corridor A',
      latitude: midLat - dLng * offsetScale,
      longitude: midLng + dLat * offsetScale,
      kind: 'WAYPOINT',
    };
    const nudgeB: RouteStop = {
      id: 'alt-nudge-b',
      label: 'Corridor B',
      latitude: midLat + dLng * offsetScale,
      longitude: midLng - dLat * offsetScale,
      kind: 'WAYPOINT',
    };
    const [altARoutes, altBRoutes] = await Promise.all([
      fetchOsrmRoutes({ ...params, stops: [nudgeA] }),
      fetchOsrmRoutes({ ...params, stops: [nudgeB] }),
    ]);
    const primaryDist = candidates[0].distanceMiles;
    const reasonable = [...altARoutes, ...altBRoutes]
      .map((rt) => annotateRouteClearance(rt, params))
      .filter(
        (rt) => rt.distanceMiles <= Math.max(primaryDist + 2.5, primaryDist * 1.75),
      );
    candidates = dedupeCandidateRoutes([...candidates, ...reasonable]);
  }

  if (candidates.length === 0) {
    const mockPrimary = annotateRouteClearance(buildMockRoute(params), params);
    candidates = [mockPrimary];
    engineUsed = 'MOCK';
  }

  // CRITICAL: Always sort CLEAR routes ahead of any route blocked by a low bridge!
  const sorted = [...candidates].sort((a, b) => {
    const blockA = a.blockedByLowBridge ? 1 : 0;
    const blockB = b.blockedByLowBridge ? 1 : 0;
    if (blockA !== blockB) return blockA - blockB;
    const scoreA = a.distanceMiles * 1.0 + a.durationMinutes * 0.55;
    const scoreB = b.distanceMiles * 1.0 + b.durationMinutes * 0.55;
    return scoreA - scoreB;
  });

  // Pad offline/short fallback with up to 3 distinct options only when offline mock is all that's available
  if (sorted[0].isMocked && sorted.length < 3) {
    const base = sorted[0];
    const baseTurns = getRouteTurnCount(base);
    if (sorted.length === 1) {
      sorted.push({
        ...base,
        distanceMiles: Math.round((base.distanceMiles * 1.08) * 10) / 10,
        durationMinutes: Math.max(2, Math.round(base.durationMinutes * 0.94)),
        steps: [...(base.steps ?? []), { instruction: 'Use highway bypass', distanceMiles: 1.2, arrow: '↱' }],
      });
    }
    if (sorted.length === 2) {
      sorted.push({
        ...base,
        distanceMiles: Math.round((base.distanceMiles * 1.15) * 10) / 10,
        durationMinutes: Math.max(2, Math.round(base.durationMinutes * 1.05)),
        steps: (base.steps ?? []).slice(0, Math.max(1, baseTurns - 1)),
      });
    }
  }

  const top3 = sorted.slice(0, 3);
  const fastestMins = Math.min(...top3.map((r) => r.durationMinutes));
  const shortestMiles = Math.min(...top3.map((r) => r.distanceMiles));

  logDiagnostic({
    severity: top3[0].blockedByLowBridge ? 'CRITICAL' : 'INFO',
    category: 'ROUTING',
    event: 'ROUTE_OPTIONS_CALCULATED',
    message: `Calculated ${top3.length} option(s) via ${engineUsed}${params.destinationLabel ? ` to ${params.destinationLabel}` : ''}. Best: ${top3[0].distanceMiles.toFixed(1)} mi / ${top3[0].durationMinutes} min${top3[0].blockedByLowBridge ? ` [BLOCKED ${top3[0].blockingBridgeLabel}]` : ' [CLEAR]'}.`,
    truckName: params.truckProfile?.name,
    rigHeightInches: rigHeight,
    lat: params.origin.latitude,
    lng: params.origin.longitude,
    meta: {
      engine: engineUsed,
      optionCount: top3.length,
      bestClear: !top3[0].blockedByLowBridge,
      blockingBridge: top3[0].blockingBridgeLabel ?? null,
    },
  });

  return top3.map((route, idx) => {
    const turns = getRouteTurnCount(route);
    const isShortest = route.distanceMiles === shortestMiles;
    const isFastest = route.durationMinutes === fastestMins;
    const title = route.blockedByLowBridge
      ? `BLOCKED · Low Bridge ${route.blockingBridgeLabel ?? ''}`.trim()
      : isShortest && isFastest
        ? 'Shortest & Fastest'
        : isShortest
          ? 'Shortest Direct'
          : isFastest
            ? 'Fastest'
            : idx === 1
              ? 'Balanced'
              : 'Alternate';
    return {
      id: `route-opt-${idx + 1}`,
      label: route.blockedByLowBridge
        ? `Option ${idx + 1} · 🚫 ${title}`
        : `Option ${idx + 1} · ${title}`,
      summaryTag: `${route.blockedByLowBridge ? 'LOW BRIDGE · ' : ''}${turns} ${turns === 1 ? 'turn' : 'turns'} · ${route.durationMinutes} min · ${route.distanceMiles.toFixed(1)} mi`,
      route,
    };
  });
}

export async function calculateTruckRoute(
  params: CalculateTruckRouteParams,
): Promise<TruckRouteResult> {
  const options = await calculateTruckRouteOptions(params);
  return options[0]?.route ?? annotateRouteClearance(buildMockRoute(params), params);
}
