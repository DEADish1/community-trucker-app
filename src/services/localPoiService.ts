import {
  DeliveryLocation,
  DriverRestaurant,
  FuelStation,
  LatLng,
  RoadHazard,
  TruckService,
} from '../types/models';
import { parseHeightToInches, queryOverpass } from './roadSignService';
import { distanceToPolylineMiles, haversineMiles } from './routingService';

export interface FuelStationWithDistance {
  station: FuelStation;
  distanceMiles: number;
}

export interface FuelStationAlongRoute {
  station: FuelStation;
  detourMiles: number;
  originMiles: number;
}

/**
 * Returns the top `limit` closest fuel stations to `origin`, sorted ascending by distance.
 */
export function getClosestFuelStations(
  stations: FuelStation[],
  origin: LatLng,
  limit = 5,
): FuelStationWithDistance[] {
  return stations
    .map((station) => ({
      station,
      distanceMiles: haversineMiles(origin, {
        latitude: station.latitude,
        longitude: station.longitude,
      }),
    }))
    .sort((a, b) => a.distanceMiles - b.distanceMiles)
    .slice(0, limit);
}

/**
 * Ranks fuel stations by minimal detour distance off the route corridor `[origin -> destination]`.
 */
export function getFuelStationsAlongRoute(
  stations: FuelStation[],
  origin: LatLng,
  destination: LatLng,
  limit = 5,
  corridorPolyline?: LatLng[],
): FuelStationAlongRoute[] {
  const line =
    corridorPolyline && corridorPolyline.length >= 2
      ? corridorPolyline
      : [origin, destination];

  return stations
    .map((station) => {
      const pt = { latitude: station.latitude, longitude: station.longitude };
      return {
        station,
        detourMiles: distanceToPolylineMiles(pt, line),
        originMiles: haversineMiles(origin, pt),
      };
    })
    .sort((a, b) => {
      if (a.detourMiles !== b.detourMiles) {
        return a.detourMiles - b.detourMiles;
      }
      return a.originMiles - b.originMiles;
    })
    .slice(0, limit);
}

interface NominatimHit {
  place_id?: string | number;
  address?: Record<string, string | undefined>;
  lat: string;
  lon: string;
  display_name?: string;
  type?: string;
}

async function fetchNominatimRaw(
  query: string,
  viewbox: string,
  bounded = true,
  limit = 10,
): Promise<NominatimHit[]> {
  try {
    const boundedParam = bounded ? '&bounded=1' : '';
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&accept-language=en&countrycodes=us,ca&limit=${limit}&q=${encodeURIComponent(query)}${boundedParam}&viewbox=${viewbox}`,
      {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'CommunityTruckerApp/1.1',
        },
      },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as NominatimHit[]) : [];
  } catch {
    return [];
  }
}

/**
 * Filters out non-Latin scripts (e.g. accidental overseas CJK/Japanese/Arabic hits).
 */
export function isEnglishLatinLabel(text: string): boolean {
  if (!text) return false;
  return !/[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0600-\u06FF\u0400-\u04FF]/.test(
    text,
  );
}

export interface AddressSearchHit {
  label: string;
  subtitle: string;
  coordinate: LatLng;
  distanceMiles: number;
  score?: number;
}

interface ArcGisCandidate {
  address?: string;
  location?: { x?: number; y?: number };
  score?: number;
  attributes?: {
    PlaceName?: string;
    Place_addr?: string;
    Addr_type?: string;
  };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    housenumber?: string;
    street?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
    countrycode?: string;
  };
}

async function fetchArcGisAddresses(
  origin: LatLng,
  query: string,
  limit = 8,
  localExtentOnly = false,
): Promise<Array<AddressSearchHit & { addrType?: string }>> {
  try {
    const extentParam = localExtentOnly
      ? `&searchExtent=${origin.longitude - 0.35},${origin.latitude - 0.3},${origin.longitude + 0.35},${origin.latitude + 0.3}`
      : '';
    const res = await fetch(
      `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(query)}&location=${origin.longitude},${origin.latitude}&countryCode=USA,CAN&outFields=PlaceName,Place_addr,Addr_type&maxLocations=${limit}${extentParam}&f=json`,
    );
    if (!res.ok) return [];
    const data = await res.json();
    const candidates: ArcGisCandidate[] = Array.isArray(data?.candidates) ? data.candidates : [];
    const hits: Array<AddressSearchHit & { addrType?: string }> = [];
    for (const c of candidates) {
      const lat = c.location?.y;
      const lng = c.location?.x;
      const label = (c.attributes?.PlaceName || c.address || '').trim();
      const placeAddr = (c.attributes?.Place_addr || c.address || label).trim();
      if (typeof lat !== 'number' || typeof lng !== 'number' || !label) continue;
      if (!isEnglishLatinLabel(label) || !isEnglishLatinLabel(placeAddr)) continue;
      const addrType = c.attributes?.Addr_type;
      const rawScore = typeof c.score === 'number' ? c.score : 70;
      const precisionBoost =
        addrType === 'StreetAddress' || addrType === 'PointAddress' || addrType === 'Subaddress'
          ? 24
          : addrType === 'POI' || addrType === 'StreetName'
            ? 10
            : 0;
      hits.push({
        label,
        subtitle: placeAddr,
        coordinate: { latitude: lat, longitude: lng },
        distanceMiles: haversineMiles(origin, { latitude: lat, longitude: lng }),
        score: rawScore + precisionBoost,
        addrType,
      });
    }
    return hits;
  } catch {
    return [];
  }
}

async function fetchPhotonAddresses(
  origin: LatLng,
  query: string,
  limit = 6,
): Promise<AddressSearchHit[]> {
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${origin.latitude}&lon=${origin.longitude}&lang=en&limit=${limit}`,
    );
    if (!res.ok) return [];
    const data = await res.json();
    const features: PhotonFeature[] = Array.isArray(data?.features) ? data.features : [];
    const hits: AddressSearchHit[] = [];
    for (const f of features) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || coords.length < 2 || !p) continue;
      const cc = (p.countrycode ?? '').toUpperCase();
      if (cc !== 'US' && cc !== 'CA') continue;
      const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
      const label = (p.name && streetLine && p.name !== streetLine
        ? `${p.name} (${streetLine})`
        : p.name || streetLine || p.city || ''
      ).trim();
      const subtitle = [streetLine, p.city, p.state, p.postcode].filter(Boolean).join(', ');
      if (!label || !isEnglishLatinLabel(label) || !isEnglishLatinLabel(subtitle)) continue;
      const coord = { latitude: coords[1], longitude: coords[0] };
      hits.push({
        label,
        subtitle: subtitle || label,
        coordinate: coord,
        distanceMiles: haversineMiles(origin, coord),
        score: p.housenumber ? 92 : 74,
      });
    }
    return hits;
  } catch {
    return [];
  }
}

export function scoreAddressRelevance(
  query: string,
  hit: Pick<AddressSearchHit, 'label' | 'subtitle' | 'distanceMiles' | 'score'>,
): number {
  const base = hit.score ?? 72;
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 || /^\d+$/.test(t));
  const haystack = `${hit.label} ${hit.subtitle}`.toLowerCase();
  let matched = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) matched += 1;
  }
  const tokenScore = tokens.length > 0 ? (matched / tokens.length) * 35 : 0;
  const startsWithNum = /^\d+\s+/.test(query.trim());
  const firstNum = query.trim().match(/^\d+/)?.[0];
  const exactNumBonus =
    startsWithNum && firstNum && hit.label.toLowerCase().startsWith(firstNum.toLowerCase()) ? 18 : 0;
  const proximityBonus = Math.max(0, 12 - Math.min(hit.distanceMiles, 240) / 20);
  return base + tokenScore + exactNumBonus + proximityBonus;
}

/**
 * Searches real local US/Canada addresses in English prioritized near `origin`,
 * combining Overpass house numbers (for digit prefixes) with ArcGIS, Photon, and Nominatim.
 */
export async function searchLocalAddresses(
  origin: LatLng,
  rawQuery: string,
): Promise<AddressSearchHit[]> {
  const q = rawQuery.trim();
  if (!q) return [];
  const viewbox = `${origin.longitude - 0.8},${origin.latitude + 0.65},${origin.longitude + 0.8},${origin.latitude - 0.65}`;
  const isDigitsOnly = /^\d{1,6}$/.test(q);
  const results: AddressSearchHit[] = [];

  const pushHit = (hit: AddressSearchHit) => {
    if (!isEnglishLatinLabel(hit.label) || !isEnglishLatinLabel(hit.subtitle)) return;
    if (Number.isNaN(hit.coordinate.latitude) || Number.isNaN(hit.coordinate.longitude)) return;
    const normLabel = hit.label.toLowerCase().replace(/\s+/g, ' ').trim();
    const dupIdx = results.findIndex(
      (existing) =>
        existing.label.toLowerCase().replace(/\s+/g, ' ').trim() === normLabel &&
        Math.abs(existing.coordinate.latitude - hit.coordinate.latitude) < 0.002 &&
        Math.abs(existing.coordinate.longitude - hit.coordinate.longitude) < 0.002,
    );
    if (dupIdx >= 0) {
      if ((hit.score ?? 0) > (results[dupIdx].score ?? 0)) {
        results[dupIdx] = hit;
      }
      return;
    }
    results.push(hit);
  };

  if (isDigitsOnly) {
    const prefix = q.replace(/\D/g, '');
    const overpassPromise =
      prefix.length >= 2
        ? queryOverpass(`
            [out:json][timeout:6];
            (
              node(around:12000,${origin.latitude},${origin.longitude})["addr:housenumber"~"^${prefix}"]["addr:street"];
              way(around:12000,${origin.latitude},${origin.longitude})["addr:housenumber"~"^${prefix}"]["addr:street"];
            );
            out center 12;
          `).catch(() => [])
        : Promise.resolve([]);
    const [els, nomHits, arcHits] = await Promise.all([
      overpassPromise,
      fetchNominatimRaw(q, viewbox, true, 5),
      fetchArcGisAddresses(origin, q, 5, true),
    ]);
    for (const el of els) {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      const num = el.tags?.['addr:housenumber'];
      const street = el.tags?.['addr:street'];
      const city = el.tags?.['addr:city'] ?? '';
      const state = el.tags?.['addr:state'] ?? '';
      if (typeof lat !== 'number' || typeof lng !== 'number' || !num || !street) continue;
      const label = `${num} ${street}`;
      const subParts = [label, city, state].filter(Boolean);
      const coord = { latitude: lat, longitude: lng };
      pushHit({
        label,
        subtitle: subParts.join(', '),
        coordinate: coord,
        distanceMiles: haversineMiles(origin, coord),
        score: 95,
      });
    }
    for (const h of nomHits) {
      const parts = (h.display_name ?? '').split(',');
      const coord = { latitude: Number(h.lat), longitude: Number(h.lon) };
      pushHit({
        label: parts.slice(0, 2).join(',').trim() || q,
        subtitle: h.display_name ?? '',
        coordinate: coord,
        distanceMiles: haversineMiles(origin, coord),
        score: 80,
      });
    }
    for (const a of arcHits) {
      pushHit(a);
    }
    return results.sort((a, b) => a.distanceMiles - b.distanceMiles).slice(0, 8);
  }

  // Multi-provider US/Canada query (proximity-biased, not hard-cropped to local bbox so cross-town/interstate routes work)
  const [arcHits, photonHits, nomHits] = await Promise.all([
    fetchArcGisAddresses(origin, q, 8, false),
    fetchPhotonAddresses(origin, q, 6),
    fetchNominatimRaw(q, viewbox, false, 5),
  ]);

  for (const a of arcHits) pushHit(a);
  for (const p of photonHits) pushHit(p);
  for (const h of nomHits) {
    const parts = (h.display_name ?? '').split(',');
    const coord = { latitude: Number(h.lat), longitude: Number(h.lon) };
    pushHit({
      label: parts.slice(0, 2).join(',').trim() || q,
      subtitle: h.display_name ?? '',
      coordinate: coord,
      distanceMiles: haversineMiles(origin, coord),
      score: 72,
    });
  }

  return results
    .sort((a, b) => scoreAddressRelevance(q, b) - scoreAddressRelevance(q, a))
    .slice(0, 8);
}

function cleanNominatimName(displayName: string | undefined, fallback: string): string {
  const parts = String(displayName ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const rawFirst = parts[0] ?? fallback;
  return /^\d+$/.test(rawFirst) ? parts[1] ?? fallback : rawFirst;
}

function parseOsmFuelPrice(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = raw.replace(/,/g, '.').match(/(\d+(?:\.\d{1,3})?)/);
  if (!match) return undefined;
  const val = Number(match[1]);
  if (!Number.isFinite(val) || val < 0.5 || val > 15) return undefined;
  return Math.round(val * 100) / 100;
}

function mapNominatimToFuel(hits: NominatimHit[]): FuelStation[] {
  const now = Date.now();
  const stations: FuelStation[] = [];
  for (const item of hits) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const cleanName = cleanNominatimName(item.display_name, 'Fuel Station');
    const id = `nom-${item.place_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}-fuel`;
    if (stations.some((s) => s.id === id)) continue;
    stations.push({
      id,
      name: cleanName,
      stateCode: parseRegionStateCode(item.address) ?? undefined,
      brand: detectFuelBrand(cleanName, item.display_name),
      latitude: lat,
      longitude: lng,
      dieselPriceCash: 0,
      dieselPriceCredit: 0,
      gasPriceCash: 0,
      defPrice: 0,
      priceSource: 'UNKNOWN',
      priceUpdatedAt: now,
      truckerRating: 0,
      amenities: ['OVERNIGHT_PARKING'],
      parkingStatus: 'OPEN',
    });
  }
  return stations;
}

function mapNominatimToRestaurants(hits: NominatimHit[]): DriverRestaurant[] {
  const list: DriverRestaurant[] = [];
  for (const item of hits) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const cleanName = cleanNominatimName(item.display_name, 'Local Diner');
    const id = `nom-${item.place_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}-food`;
    if (list.some((r) => r.id === id)) continue;
    list.push({
      id,
      name: cleanName,
      latitude: lat,
      longitude: lng,
      truckAccess: 'WALKABLE',
      priceTier: item.type === 'fast_food' ? '$' : '$$',
      driverRating: 0,
      tags: [item.type ? item.type.replace(/_/g, ' ') : 'Food', 'Local'],
    });
  }
  return list;
}

async function fetchNominatimFuelStations(viewbox: string): Promise<FuelStation[]> {
  return mapNominatimToFuel(await fetchNominatimRaw('fuel', viewbox));
}

/**
 * Searches real local restaurants and fuel stops near `origin` via OpenStreetMap Nominatim.
 */
export async function searchLocalFoodAndFuel(
  origin: LatLng,
  query: string,
): Promise<{ fuelStations: FuelStation[]; restaurants: DriverRestaurant[] }> {
  const viewbox = `${origin.longitude - 0.35},${origin.latitude + 0.3},${origin.longitude + 0.35},${origin.latitude - 0.3}`;
  const trimmed = query.trim().toLowerCase();
  const wantsFood =
    /\b(food|restaurant|diner|eat|coffee|breakfast|lunch|dinner|pizza|burger)\b/.test(trimmed);
  const wantsFuel = /\b(fuel|diesel|gas|pilot|love|flying|ta|petro|shell|mobil|irving)\b/.test(trimmed);

  const [fuelHits, foodHits] = await Promise.all([
    wantsFuel || !wantsFood ? fetchNominatimRaw(wantsFuel ? 'fuel' : trimmed, viewbox) : Promise.resolve([]),
    wantsFood || !wantsFuel
      ? fetchNominatimRaw(wantsFood ? 'restaurant' : trimmed, viewbox)
      : Promise.resolve([]),
  ]);

  const fuelStations = fuelHits.filter((h) => h.type === 'fuel' || wantsFuel).length > 0
    ? mapNominatimToFuel(fuelHits.filter((h) => h.type === 'fuel' || wantsFuel))
    : [];
  const restaurants = mapNominatimToRestaurants(
    foodHits.filter((h) => h.type !== 'fuel'),
  );
  return { fuelStations, restaurants };
}

/**
 * Searches OpenStreetMap Nominatim for industrial parks, distribution centers,
 * freight yards, or specific delivery addresses near `origin`.
 */
export async function searchLocalDeliveryDocks(
  origin: LatLng,
  query?: string,
): Promise<DeliveryLocation[]> {
  const viewbox = `${origin.longitude - 0.4},${origin.latitude + 0.35},${origin.longitude + 0.4},${origin.latitude - 0.35}`;
  const trimmed = query?.trim() ?? '';
  const hits = trimmed.length >= 2
    ? await fetchNominatimRaw(trimmed, viewbox)
    : await fetchNominatimRaw('warehouse', viewbox);

  const docs: DeliveryLocation[] = [];
  for (let i = 0; i < hits.length && docs.length < 8; i++) {
    const item = hits[i];
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) continue;
    const rawName = item.display_name ? item.display_name.split(',')[0] : 'Freight Dock';
    const address = item.display_name
      ? item.display_name.split(',').slice(1, 3).join(',').trim() || 'Local Industrial Access'
      : 'Local Industrial Access';
    docs.push({
      id: `osm-del-${i}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
      name: rawName,
      address,
      truckEntranceLat: lat,
      truckEntranceLng: lng,
      photos: [],
      overnightParking: item.type === 'industrial' || item.type === 'warehouse',
      avgWaitMinutes: 35,
      checkInNotes: 'Check commercial entrance signage & dock check-in on arrival.',
    });
  }
  return docs;
}

/**
 * Searches OpenStreetMap Nominatim across the bounding box spanning `origin` and `destination`
 * for real fuel/diesel stops along a planned route.
 */
export async function fetchDieselStationsAlongRoute(
  origin: LatLng,
  destination: LatLng,
): Promise<FuelStation[]> {
  const minLng = Math.min(origin.longitude, destination.longitude) - 0.15;
  const maxLng = Math.max(origin.longitude, destination.longitude) + 0.15;
  const minLat = Math.min(origin.latitude, destination.latitude) - 0.12;
  const maxLat = Math.max(origin.latitude, destination.latitude) + 0.12;
  return fetchNominatimFuelStations(`${minLng},${maxLat},${maxLng},${minLat}`);
}

export interface LivePoiBundle {
  fuelStations: FuelStation[];
  restaurants: DriverRestaurant[];
  services: TruckService[];
  weighStations: RoadHazard[];
}

function detectFuelBrand(name: string, brand?: string): FuelStation['brand'] {
  const s = `${name} ${brand ?? ''}`.toLowerCase();
  if (s.includes('love')) return "Love's";
  if (s.includes('pilot')) return 'Pilot';
  if (s.includes('flying j')) return 'Flying J';
  if (/\bpetro\b/.test(s)) return 'Petro';
  if (/\bta\b|travel\s*centers/.test(s)) return 'TA';
  return 'Independent';
}

/**
 * Fetches real nearby Fuel Stops, Rest Areas / Truck Parking, Weigh Stations,
 * Truck Repair/Wash services, and Restaurants around `center` from OpenStreetMap Overpass.
 */
export async function fetchLivePoisNear(center: LatLng): Promise<LivePoiBundle> {
  const query = `
    [out:json][timeout:12];
    (
      node(around:12000,${center.latitude},${center.longitude})["amenity"="fuel"];
      way(around:12000,${center.latitude},${center.longitude})["amenity"="fuel"];
      way(around:12000,${center.latitude},${center.longitude})["building"="roof"]["maxheight"];
      way(around:12000,${center.latitude},${center.longitude})["man_made"="canopy"]["maxheight"];
      node(around:20000,${center.latitude},${center.longitude})["amenity"="weighbridge"];
      way(around:20000,${center.latitude},${center.longitude})["amenity"="weighbridge"];
      node(around:15000,${center.latitude},${center.longitude})["highway"~"rest_area|services"];
      way(around:15000,${center.latitude},${center.longitude})["highway"~"rest_area|services"];
      node(around:15000,${center.latitude},${center.longitude})["amenity"="parking"]["hgv"~"yes|designated"];
      way(around:15000,${center.latitude},${center.longitude})["amenity"="parking"]["hgv"~"yes|designated"];
      node(around:15000,${center.latitude},${center.longitude})["shop"="truck_repair"];
      node(around:6000,${center.latitude},${center.longitude})["amenity"~"restaurant|fast_food"];
    );
    out center 80;
  `;

  const elements = await queryOverpass(query);
  const fuelStations: FuelStation[] = [];
  const roofCanopies: { lat: number; lng: number; heightInches: number }[] = [];
  const restaurants: DriverRestaurant[] = [];
  const services: TruckService[] = [];
  const weighStations: RoadHazard[] = [];

  const now = Date.now();
  const twoHoursMs = 2 * 60 * 60 * 1000;

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const tags = el.tags;
    if (typeof lat !== 'number' || typeof lng !== 'number' || !tags) continue;

    const idBase = `osm-${el.type}-${el.id}`;
    const name = tags.name ?? tags.brand ?? tags.operator;

    if (tags.amenity === 'fuel') {
      const stationName = resolveFuelStationName(tags);
      const hasTruck = tags.hgv === 'yes' || tags.hgv === 'designated' || tags.fuel_diesel === 'yes';
      const rawMaxHeight =
        tags['maxheight:physical'] ??
        tags['maxheight:hgv'] ??
        tags.maxheight ??
        tags['maxheight:legal'];
      const canopyHeightInches = parseHeightToInches(rawMaxHeight);
      const osmDiesel = parseOsmFuelPrice(tags['fuel:diesel:price'] ?? tags['charge:diesel']);
      const osmGas = parseOsmFuelPrice(
        tags['fuel:octane_87:price'] ??
          tags['fuel:gasoline:price'] ??
          tags['fuel:e10:price'] ??
          tags['fuel:regular:price'],
      );
      const osmDef = parseOsmFuelPrice(tags['fuel:adblue:price']);
      const hasOsmPrice = osmDiesel !== undefined || osmGas !== undefined;
      fuelStations.push({
        id: `${idBase}-fuel`,
        name: stationName,
        stateCode: parseRegionStateCode({ state: tags['addr:state'], state_code: tags['addr:state'] }) ?? undefined,
        storeNumber: tags.ref,
        brand: detectFuelBrand(stationName, tags.brand),
        latitude: lat,
        longitude: lng,
        dieselPriceCash: osmDiesel ?? 0,
        dieselPriceCredit: osmDiesel ?? 0,
        gasPriceCash: osmGas ?? 0,
        defPrice: osmDef ?? 0,
        priceSource: hasOsmPrice ? 'OSM' : 'UNKNOWN',
        priceUpdatedAt: now,
        truckerRating: 0,
        amenities: hasTruck
          ? ['OVERNIGHT_PARKING', 'SHOWERS']
          : [],
        parkingStatus: 'OPEN',
        ...(canopyHeightInches
          ? {
              canopyHeightInches,
              canopyHeightConfirmedCount: 1,
              canopyHeightSource: 'OSM' as const,
            }
          : {}),
      });
    } else if (
      (tags.building === 'roof' || tags.man_made === 'canopy') &&
      (tags.maxheight || tags['maxheight:physical'] || tags['maxheight:legal'])
    ) {
      const h = parseHeightToInches(
        tags['maxheight:physical'] ?? tags.maxheight ?? tags['maxheight:legal'],
      );
      if (h) roofCanopies.push({ lat, lng, heightInches: h });
    } else if (tags.amenity === 'weighbridge') {
      weighStations.push({
        id: `${idBase}-scale`,
        type: 'WEIGH_STATION_OPEN',
        latitude: lat,
        longitude: lng,
        reportedAt: now,
        expiresAt: now + twoHoursMs,
        upvotes: 1,
      });
    } else if (
      tags.highway === 'rest_area' ||
      tags.highway === 'services' ||
      (tags.amenity === 'parking' && (tags.hgv === 'yes' || tags.hgv === 'designated'))
    ) {
      const roadOrArea =
        tags.ref ||
        tags['addr:street'] ||
        tags['addr:city'] ||
        tags.operator ||
        '';
      const baseLabel =
        tags.highway === 'services'
          ? 'Service Plaza'
          : tags.highway === 'rest_area'
            ? 'Rest Area'
            : 'Truck Parking';
      const resolvedName =
        name || (roadOrArea ? `${baseLabel} · ${roadOrArea}` : baseLabel);

      const addrParts = [
        [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
        tags['addr:city'],
        tags['addr:state'],
      ].filter(Boolean);
      const detailParts: string[] = [];
      if (addrParts.length > 0) detailParts.push(addrParts.join(', '));
      else if (tags.ref) detailParts.push(`Route ${tags.ref}`);
      if (tags.operator) detailParts.push(`Operator: ${tags.operator}`);
      if (tags['capacity:hgv']) detailParts.push(`${tags['capacity:hgv']} truck spots`);
      else if (tags.capacity) detailParts.push(`${tags.capacity} spaces`);
      if (tags.toilets === 'yes') detailParts.push('Restrooms');
      if (tags.shower === 'yes') detailParts.push('Showers');
      if (tags.fee === 'yes') detailParts.push('Paid fee');
      if (tags.surface) detailParts.push(`Surface: ${tags.surface.replace(/_/g, ' ')}`);
      if (tags.opening_hours) detailParts.push(`Hours: ${tags.opening_hours}`);
      if (tags.description) detailParts.push(tags.description);

      const isFree = tags.fee !== 'yes';
      services.push({
        id: `${idBase}-svc`,
        name: resolvedName,
        tier: 'FREE_BASIC',
        category: 'PARKING',
        latitude: lat,
        longitude: lng,
        priceLabel: isFree ? 'Free' : 'Fee',
        open24_7: !tags.opening_hours || tags.opening_hours === '24/7',
        notes:
          detailParts.length > 0
            ? detailParts.join(' · ')
            : 'No street address or amenities listed on OpenStreetMap.',
      });
    } else if (tags.shop === 'truck_repair') {
      const repairAddr = [
        [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
        tags['addr:city'],
        tags['addr:state'],
      ].filter(Boolean);
      const repairDetails: string[] = [];
      if (repairAddr.length > 0) repairDetails.push(repairAddr.join(', '));
      if (tags.phone) repairDetails.push(`Phone: ${tags.phone}`);
      if (tags.opening_hours) repairDetails.push(`Hours: ${tags.opening_hours}`);
      services.push({
        id: `${idBase}-rep`,
        name: name || 'Commercial Truck Repair',
        tier: 'PAID',
        category: 'REPAIR',
        latitude: lat,
        longitude: lng,
        priceLabel: 'Service Bay',
        open24_7: tags.opening_hours === '24/7',
        notes:
          repairDetails.length > 0
            ? repairDetails.join(' · ')
            : 'No address or phone listed on OpenStreetMap.',
      });
    } else if (
      (tags.amenity === 'restaurant' || tags.amenity === 'fast_food') &&
      restaurants.length < 15 &&
      name
    ) {
      restaurants.push({
        id: `${idBase}-food`,
        name,
        latitude: lat,
        longitude: lng,
        truckAccess: 'WALKABLE',
        priceTier: tags.amenity === 'fast_food' ? '$' : '$$',
        driverRating: 0,
        tags: [tags.cuisine ? tags.cuisine.replace(/_/g, ' ') : 'Food', 'Live OSM'],
      });
    }
  }

  const dLng = 0.35;
  const dLat = 0.3;
  const viewbox = `${center.longitude - dLng},${center.latitude + dLat},${center.longitude + dLng},${center.latitude - dLat}`;
  if (fuelStations.length < 5) {
    const nomStations = await fetchNominatimFuelStations(viewbox);
    for (const st of nomStations) {
      if (!fuelStations.some((f) => f.id === st.id)) {
        fuelStations.push(st);
      }
    }
  }
  if (restaurants.length < 5) {
    const nomFood = mapNominatimToRestaurants(await fetchNominatimRaw('restaurant', viewbox));
    for (const rest of nomFood) {
      if (!restaurants.some((r) => r.id === rest.id)) {
        restaurants.push(rest);
      }
    }
  }

  // Match separate OSM roof/canopy structures with maxheight to the closest fuel station (~130 m)
  if (roofCanopies.length > 0 && fuelStations.length > 0) {
    for (const station of fuelStations) {
      if (station.canopyHeightInches) continue;
      for (const canopy of roofCanopies) {
        const d = haversineMiles(
          { latitude: station.latitude, longitude: station.longitude },
          { latitude: canopy.lat, longitude: canopy.lng },
        );
        if (d <= 0.08) {
          station.canopyHeightInches = canopy.heightInches;
          station.canopyHeightConfirmedCount = 1;
          station.canopyHeightSource = 'OSM';
          break;
        }
      }
    }
  }

  return { fuelStations, restaurants, services, weighStations };
}

/**
 * Builds a clear, non-generic fuel station name using brand, operator, or cross-street tags.
 */
export function resolveFuelStationName(tags: Record<string, string | undefined>): string {
  const base = tags.name?.trim() || tags.brand?.trim() || tags.operator?.trim();
  const street = tags['addr:street']?.trim();
  if (base && street && !base.toLowerCase().includes(street.toLowerCase())) {
    if (/^(shell|mobil|sunoco|exxon|citgo|gulf|bp|marathon|valero|speedway|love's|pilot|flying j|ta|petro)$/i.test(base)) {
      return `${base} — ${street}`;
    }
    return base;
  }
  if (base) return base;
  if (street) return `Diesel Stop — ${street}`;
  if (tags.ref?.trim()) return `Fuel Stop #${tags.ref.trim()}`;
  return 'Truck Fuel Stop';
}

const REGION_NAME_TO_CODE: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND',
  ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV',
  wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC',
  alberta: 'AB', 'british columbia': 'BC', manitoba: 'MB', 'new brunswick': 'NB',
  'newfoundland and labrador': 'NL', 'nova scotia': 'NS', ontario: 'ON',
  'prince edward island': 'PE', quebec: 'QC', saskatchewan: 'SK',
};

/**
 * Extracts a 2-letter US state or Canadian province code from reverse geocoding address metadata.
 */
export function parseRegionStateCode(address?: Record<string, string | undefined>): string | null {
  if (!address) return null;
  const iso = address['ISO3166-2-lvl4'] ?? address['ISO3166-2-lvl3'];
  if (typeof iso === 'string') {
    const match = iso.toUpperCase().match(/^(?:US|CA)-([A-Z]{2})$/);
    if (match?.[1]) return match[1];
  }
  const stateName = (address.state ?? address.province ?? address.region ?? '').trim().toLowerCase();
  if (REGION_NAME_TO_CODE[stateName]) {
    return REGION_NAME_TO_CODE[stateName];
  }
  const rawAbbr = (address.state_code ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(rawAbbr) ? rawAbbr : null;
}

let lastRegionCheckAt = 0;
let lastRegionCheckCoord: LatLng | null = null;
let cachedRegionCode: string | null = null;

/**
 * Reverse-geocodes the current 2-letter US/Canada jurisdiction for automatic IFTA mileage splitting.
 * Throttled cleanly to avoid excess requests while driving.
 */
export async function fetchCurrentRegionStateCode(coord: LatLng): Promise<string | null> {
  const now = Date.now();
  if (
    cachedRegionCode &&
    lastRegionCheckCoord &&
    now - lastRegionCheckAt < 90_000 &&
    haversineMiles(lastRegionCheckCoord, coord) < 2.0
  ) {
    return cachedRegionCode;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
      `&lat=${coord.latitude.toFixed(4)}&lon=${coord.longitude.toFixed(4)}&zoom=5&addressdetails=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CommunityTruckerApp/1.1 (trucking-safety-nav)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { address?: Record<string, string | undefined> };
    const code = parseRegionStateCode(data?.address);
    cachedRegionCode = code;
    lastRegionCheckAt = now;
    lastRegionCheckCoord = coord;
    return code;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
