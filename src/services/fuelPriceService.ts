import { LatLng } from '../types/models';

export interface EiaRegionInfo {
  code: string;
  label: string;
}

export interface RegionalFuelBenchmark {
  regionCode: string;
  regionLabel: string;
  gasAvg: number | null;
  dieselAvg: number | null;
  period: string; // e.g. "2026-12-21"
  source: 'EIA';
  fetchedAt: number;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const benchmarkCache = new Map<string, RegionalFuelBenchmark>();

/**
 * Formats a station fuel price for display, showing "--" when unreported (<= 0).
 */
export function formatFuelPrice(price?: number | null): string {
  if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
    return `$${price.toFixed(2)}`;
  }
  return '--';
}

/**
 * Maps a U.S. coordinate to the closest EIA Petroleum Administration for Defense
 * District (PADD) / sub-district code used by `api.eia.gov/v2/petroleum/pri/gnd`.
 */
export function getEiaRegionForCoordinate(coord: LatLng): EiaRegionInfo {
  const { latitude: lat, longitude: lng } = coord;

  // Outside continental US / broad fallback -> U.S. average
  if (lat < 24 || lat > 50 || lng < -126 || lng > -66) {
    return { code: 'NUS', label: 'U.S. Avg' };
  }

  // New England (PADD 1A): ME, NH, VT, MA, RI, CT
  if (lat >= 41.0 && lng >= -73.7) {
    return { code: 'R1X', label: 'New England' };
  }
  // Central Atlantic (PADD 1B): NY, NJ, PA, DE, MD, DC
  if (lat >= 38.0 && lng >= -80.6) {
    return { code: 'R1Y', label: 'Central Atlantic' };
  }
  // Lower Atlantic (PADD 1C): VA, WV, NC, SC, GA, FL
  if (lat < 38.0 && lng >= -85.0) {
    return { code: 'R1Z', label: 'Lower Atlantic' };
  }
  // Midwest (PADD 2)
  if (lat >= 36.5 && lng >= -104.0) {
    return { code: 'R20', label: 'Midwest' };
  }
  // Gulf Coast (PADD 3): TX, LA, MS, AL, AR, NM
  if (lat < 36.5 && lng >= -106.5) {
    return { code: 'R30', label: 'Gulf Coast' };
  }
  // Rocky Mountain (PADD 4): CO, UT, WY, ID, MT
  if (lng >= -116.5) {
    return { code: 'R40', label: 'Rocky Mountain' };
  }
  // West Coast (PADD 5): CA, OR, WA, NV, AZ
  return { code: 'R50', label: 'West Coast' };
}

interface EiaRow {
  period?: string;
  product?: string;
  value?: string | number | null;
}

/**
 * Extracts the latest regular gasoline (EPMR) and diesel (EPD2D) retail prices
 * from an EIA v2 `/petroleum/pri/gnd/data/` JSON response.
 */
export function parseEiaFuelResponse(
  payload: unknown,
  region: EiaRegionInfo,
  fetchedAt = Date.now(),
): RegionalFuelBenchmark | null {
  const rows = (payload as { response?: { data?: EiaRow[] } })?.response?.data;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  let gasAvg: number | null = null;
  let dieselAvg: number | null = null;
  let latestPeriod = '';

  for (const row of rows) {
    const val =
      typeof row.value === 'number'
        ? row.value
        : typeof row.value === 'string'
          ? parseFloat(row.value)
          : NaN;
    if (!Number.isFinite(val) || val <= 0) continue;

    if (row.period && row.period > latestPeriod) {
      latestPeriod = row.period;
    }

    if (row.product === 'EPMR' && gasAvg === null) {
      gasAvg = val;
    } else if (row.product === 'EPD2D' && dieselAvg === null) {
      dieselAvg = val;
    }
    if (gasAvg !== null && dieselAvg !== null) break;
  }

  if (gasAvg === null && dieselAvg === null) return null;

  return {
    regionCode: region.code,
    regionLabel: region.label,
    gasAvg,
    dieselAvg,
    period: latestPeriod,
    source: 'EIA',
    fetchedAt,
  };
}

export interface RegionalFuelFetchResult {
  benchmark: RegionalFuelBenchmark | null;
  error: string | null;
}

/**
 * Fetches official weekly U.S. EIA regional retail gasoline and diesel averages
 * and returns any HTTP/network error string for diagnostics when unavailable.
 */
export async function fetchRegionalFuelBenchmarkWithStatus(
  coord: LatLng,
): Promise<RegionalFuelFetchResult> {
  const region = getEiaRegionForCoordinate(coord);
  const cached = benchmarkCache.get(region.code);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { benchmark: cached, error: null };
  }

  const apiKey = process.env.EXPO_PUBLIC_EIA_API_KEY?.trim() || 'DEMO_KEY';
  // Percent-encode brackets so iOS NSURLSession / RFC 3986 never rejects the query string
  const url =
    `https://api.eia.gov/v2/petroleum/pri/gnd/data/` +
    `?api_key=${encodeURIComponent(apiKey)}` +
    `&frequency=weekly` +
    `&data%5B0%5D=value` +
    `&facets%5Bduoarea%5D%5B%5D=${encodeURIComponent(region.code)}` +
    `&facets%5Bproduct%5D%5B%5D=EPMR` +
    `&facets%5Bproduct%5D%5B%5D=EPD2D` +
    `&sort%5B0%5D%5Bcolumn%5D=period` +
    `&sort%5B0%5D%5Bdirection%5D=desc` +
    `&offset=0&length=12`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        benchmark: cached ?? null,
        error: `EIA HTTP ${res.status}`,
      };
    }

    const json = await res.json();
    const parsed = parseEiaFuelResponse(json, region);
    if (!parsed) {
      return {
        benchmark: cached ?? null,
        error: 'EIA returned empty data',
      };
    }
    benchmarkCache.set(region.code, parsed);
    return { benchmark: parsed, error: null };
  } catch (err) {
    return {
      benchmark: cached ?? null,
      error: err instanceof Error ? err.message : 'EIA network error',
    };
  }
}

/**
 * Fetches official weekly U.S. EIA regional retail gasoline and diesel averages.
 * Uses `EXPO_PUBLIC_EIA_API_KEY` when set, falling back to EIA's public `DEMO_KEY`.
 */
export async function fetchRegionalFuelBenchmark(
  coord: LatLng,
): Promise<RegionalFuelBenchmark | null> {
  const { benchmark } = await fetchRegionalFuelBenchmarkWithStatus(coord);
  return benchmark;
}
