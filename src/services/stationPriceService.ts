import type { FuelStation, StationQuote, StateAverage } from '../types/models';
import { haversineMiles } from './routingService';

export type Grade = 'gas' | 'diesel';
const HOUR = 3600000;
const MAX_AGE = 48 * HOUR;
export const US_STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

export interface FuelMarket {
  state: string;
  averages: Partial<Record<string, StateAverage>>;
  quotes: StationQuote[];
  unavailable: boolean;
}

function validPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0.5 && value < 15;
}

export function parseStateAverage(payload: unknown, state: string, now = Date.now()): StateAverage | null {
  const data = payload as { date?: string; states?: Record<string, { regular?: number; diesel?: number }> };
  const row = data?.states?.[state];
  const date = data?.date;
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date) || !validPrice(row?.regular) || !validPrice(row.diesel)) return null;
  const age = now - Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(age) || age < 0 || age > 96 * HOUR) return null;
  return { state, date, gas: row.regular, diesel: row.diesel };
}

// The API returns several observations per station, plus unrelated grades
// such as premium unleaded, auto diesel and B20. Keep the latest of each exact grade.
export function parseStationPrices(state: string, feeds: unknown[], now = Date.now()): StationQuote[] {
  const stations = new Map<string, StationQuote>();
  for (const feed of feeds) {
    const rows = (feed as { prices?: unknown[] })?.prices;
    if (!Array.isArray(rows)) continue;
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as Record<string, unknown>;
      const { station_id: id, name, city, latitude, longitude, price, fuel_type: type } = row;
      if (row.state !== state || typeof id !== 'string' || !id || typeof name !== 'string' ||
          !name.trim() || typeof city !== 'string' || !validPrice(price)) continue;
      const grade = type === 'unleaded' ? 'gas'
        : type === 'diesel #2' || type === 'diesel #2 self uls' ? 'diesel' : null;
      const reportedAt = typeof row.reported_at === 'string' ? Date.parse(row.reported_at) : NaN;
      if (!grade || !Number.isFinite(reportedAt) || now - reportedAt > MAX_AGE || reportedAt > now + 300000) continue;
      const station: StationQuote = stations.get(id) ?? { id, name, state, city };
      if (typeof latitude === 'number' && typeof longitude === 'number' &&
          latitude > 18 && latitude < 72 && longitude > -180 && longitude < -65) {
        station.location = { latitude, longitude };
      }
      if ((station[grade]?.reportedAt ?? 0) < reportedAt) station[grade] = { price, reportedAt };
      stations.set(id, station);
    }
  }
  return [...stations.values()];
}

// Some chains omit GPS coordinates. A town or brand alone cannot identify a pump.
export function matchStation(station: FuelStation, quotes: StationQuote[]): StationQuote | undefined {
  const prefix = station.brand === 'Pilot' || station.brand === 'Flying J' ? 'pilot-'
    : station.brand === 'TA' || station.brand === 'Petro' ? 'ta-' : null;
  if (!prefix) return;
  const ref = station.storeNumber?.trim() || station.name.match(/#\s*(\d+)\b/)?.[1];
  const matches = quotes.filter((q) => {
    if (!q.id.startsWith(prefix) || (station.stateCode && station.stateCode !== q.state)) return false;
    if (ref && /^\d+$/.test(ref)) {
      if (Number(ref) !== Number(q.id.slice(prefix.length))) return false;
      if (!q.location) return q.state === station.stateCode;
    }
    return q.location && haversineMiles(station, q.location) <= 0.15;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

function resolvedPrice(station: FuelStation, grade: Grade) {
  const local = grade === 'gas' ? station.gasPriceCash : station.dieselPriceCash;
  const posted = station.posted?.[grade];
  if (posted && Date.now() - posted.reportedAt <= MAX_AGE &&
      !(station.priceSource === 'DRIVER' && validPrice(local) && station.priceUpdatedAt >= posted.reportedAt)) {
    return { price: posted.price, source: 'Rootz · ' + postedTime(posted.reportedAt) };
  }
  if (!validPrice(local)) return;
  return { price: local, source: station.priceSource === 'DRIVER' ? 'Driver · ' + postedTime(station.priceUpdatedAt) : 'OpenStreetMap' };
}

export function stationPrice(station: FuelStation, grade: Grade) {
  return resolvedPrice(station, grade)?.price;
}

// Only display text falls back to the average. Routing and sorting use actual quotes.
export function stationPriceText(station: FuelStation, grade: Grade): string {
  const price = stationPrice(station, grade);
  if (price) return '$' + price.toFixed(3);
  const avg = station.areaAverage;
  return avg ? avg.state + ' avg $' + avg[grade].toFixed(3) : '--';
}

export function priceSourceLabel(station: FuelStation): string {
  const gas = resolvedPrice(station, 'gas')?.source;
  const diesel = resolvedPrice(station, 'diesel')?.source;
  if (gas && diesel && gas !== diesel) return 'Gas: ' + gas + ' / Diesel: ' + diesel;
  const source = gas ?? diesel ?? 'No station report';
  return station.areaAverage && (!gas || !diesel)
    ? source + ' · AAA avg via Gas Tracker, ' + station.areaAverage.date
    : source;
}

export function fuelPinLabel(station: FuelStation): string {
  const diesel = stationPrice(station, 'diesel');
  const gas = stationPrice(station, 'gas');
  return diesel ? '⛽ D $' + diesel.toFixed(2) : gas ? '⛽ G $' + gas.toFixed(2) : '⛽';
}

export function postedTime(ts: number): string {
  const age = Math.floor((Date.now() - ts) / HOUR);
  return age < 1 ? '<1h ago' : age + 'h ago';
}

const requests = new Map<string, { expires: number; result: Promise<unknown> }>();

function fetchFeed(url: string): Promise<unknown> {
  const cached = requests.get(url);
  if (cached && cached.expires > Date.now()) return cached.result;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const result = fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error('Fuel feed HTTP ' + res.status);
      return res.json();
    })
    .catch(() => {
      requests.delete(url);
      return null;
    })
    .finally(() => clearTimeout(timer));
  requests.set(url, { expires: Date.now() + HOUR, result });
  return result;
}

export async function fetchFuelMarket(state: string): Promise<FuelMarket> {
  if (!US_STATES.includes(state)) return { state, quotes: [], averages: {}, unavailable: true };
  const base = 'https://fuel.rootz.global/api/station-prices?state=' + state + '&sort=recent&limit=100&fuel_type=';
  const [daily, gas, diesel] = await Promise.all([
    fetchFeed('https://jacobschulman.github.io/gas-tracker/api/v1/latest.json'),
    fetchFeed(base + 'unleaded'),
    fetchFeed(base + 'diesel'),
  ]);
  const averages: FuelMarket['averages'] = {};
  for (const code of US_STATES) {
    const average = parseStateAverage(daily, code);
    if (average) averages[code] = average;
  }
  return {
    state,
    averages,
    quotes: parseStationPrices(state, [gas, diesel]),
    unavailable: [gas, diesel].some(feed => !Array.isArray((feed as { prices?: unknown })?.prices)),
  };
}
