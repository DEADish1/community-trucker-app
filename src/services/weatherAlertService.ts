import { LatLng } from '../types/models';

export interface WeatherAdvisory {
  id: string;
  event: string;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor';
  headline: string;
  isWindOrChainHazard: boolean;
}

const TRUCK_CRITICAL_PATTERN =
  /\b(wind|gale|gust|winter|blizzard|ice|snow|freeze|sleet|chain|tornado|severe thunderstorm|dense fog|flood)\b/i;

const WIND_OR_CHAIN_PATTERN =
  /\b(wind|gale|gust|winter|blizzard|ice|snow|sleet|chain)\b/i;

interface NwsFeature {
  id?: string;
  properties?: {
    id?: string;
    event?: string;
    severity?: string;
    headline?: string;
  };
}

/**
 * Normalizes NWS GeoJSON alert features into ranked trucking safety advisories.
 */
export function parseNwsAlerts(features: NwsFeature[] = []): WeatherAdvisory[] {
  const rankOrder = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3 } as const;
  const parsed: WeatherAdvisory[] = [];

  for (let i = 0; i < features.length; i++) {
    const props = features[i]?.properties;
    const event = props?.event?.trim();
    if (!event || !TRUCK_CRITICAL_PATTERN.test(event)) continue;

    const rawSev = props?.severity ?? 'Moderate';
    const severity: WeatherAdvisory['severity'] =
      rawSev === 'Extreme' || rawSev === 'Severe' || rawSev === 'Minor'
        ? rawSev
        : 'Moderate';
    const headline = props?.headline?.trim() || event;

    parsed.push({
      id: props?.id ?? features[i]?.id ?? `nws-${i}-${event}`,
      event,
      severity,
      headline,
      isWindOrChainHazard: WIND_OR_CHAIN_PATTERN.test(event),
    });
  }

  return parsed.sort((a, b) => rankOrder[a.severity] - rankOrder[b.severity]);
}

let cachedWeatherKey = '';
let cachedWeatherAlerts: WeatherAdvisory[] = [];
let cachedWeatherAt = 0;

/**
 * Fetches live active National Weather Service alerts for `center` (free public API, 10-min cache).
 */
export async function fetchNearbyWeatherAlerts(
  center: LatLng,
): Promise<WeatherAdvisory[]> {
  const key = `${center.latitude.toFixed(1)},${center.longitude.toFixed(1)}`;
  if (key === cachedWeatherKey && Date.now() - cachedWeatherAt < 10 * 60_000) {
    return cachedWeatherAlerts;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const url = `https://api.weather.gov/alerts/active?point=${center.latitude.toFixed(4)},${center.longitude.toFixed(4)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/geo+json',
        'User-Agent': 'CommunityTruckerApp/1.1',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: NwsFeature[] };
    const alerts = parseNwsAlerts(data?.features ?? []);
    cachedWeatherKey = key;
    cachedWeatherAlerts = alerts;
    cachedWeatherAt = Date.now();
    return alerts;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
