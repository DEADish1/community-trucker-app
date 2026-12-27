import assert from 'node:assert/strict';
import test from 'node:test';
import { MOCK_FUEL_STATIONS } from '../data/mockData';
import {
  fetchFuelMarket,
  fuelPinLabel,
  matchStation,
  parseStateAverage,
  parseStationPrices,
  stationPrice,
  stationPriceText,
} from '../services/stationPriceService';
import { useAppStore } from '../store/useAppStore';
import type { FuelStation } from '../types/models';

const now = Date.parse('2026-12-27T04:30:00Z');
const row = {
  station_id: 'ta-0252', name: 'TA Beto Junction #0252', city: 'Lebo', state: 'KS',
  latitude: 38.4276, longitude: -95.7272, fuel_type: 'unleaded', price: 2.659,
  reported_at: '2026-12-27T04:00:04.024Z',
};
const local: FuelStation = {
  ...MOCK_FUEL_STATIONS[0], name: 'TA', brand: 'TA', stateCode: 'KS',
  latitude: 38.4277, longitude: -95.7271, gasPriceCash: 0, dieselPriceCash: 0,
};

test('latest exact-grade station reports survive duplicates, other grades and bad data', () => {
  const quotes = parseStationPrices('KS', [null, { prices: [
    row, null, { ...row, price: 5, reported_at: '2026-12-26T04:00:00Z' },
    { ...row, fuel_type: 'unleaded premium', price: 4, reported_at: '2026-12-27T04:20:00Z' },
    { ...row, fuel_type: 'diesel #2 self uls', price: 4.129 },
    { ...row, station_id: 'wrong', state: 'TX' },
    { ...row, station_id: 'auto', fuel_type: 'auto diesel' },
    { ...row, station_id: 'bio', fuel_type: 'bio diesel 20% uls' },
    { ...row, station_id: 'invalid', price: 0 },
    { ...row, station_id: 'future', reported_at: '2026-12-28T00:00:00Z' },
    { ...row, station_id: 'stale', reported_at: '2026-12-24T00:00:00Z' },
  ] }], now);
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].gas?.price, 2.659);
  assert.equal(quotes[0].diesel?.price, 4.129);
});

test('matching requires the right chain and an unambiguous location or verified store number', () => {
  const quotes = parseStationPrices('KS', [{ prices: [row] }], now);
  assert.equal(matchStation(local, quotes)?.id, row.station_id);
  for (const change of [{ brand: 'Independent' as const }, { latitude: 39 }, { stateCode: 'TX' }, { storeNumber: '14' }]) {
    assert.equal(matchStation({ ...local, ...change }, quotes), undefined);
  }
  assert.equal(matchStation(local, [...quotes, { ...quotes[0], id: 'ta-0022' }]), undefined);
  const pilot = [{ ...quotes[0], id: 'pilot-658', location: undefined }];
  const stop = { ...local, brand: 'Pilot' as const, name: 'Pilot #658' };
  assert.equal(matchStation(stop, pilot)?.id, 'pilot-658');
  assert.equal(matchStation({ ...stop, stateCode: undefined }, pilot), undefined);
  assert.equal(matchStation({ ...stop, name: 'Pilot' }, pilot), undefined);
});

test('daily averages expire and are never used for a missing pump price', () => {
  const data = { date: '2026-12-26', states: { KS: { regular: 2.94, diesel: 4.235 } } };
  assert.equal(parseStateAverage(data, 'KS', now)?.gas, 2.94);
  assert.equal(parseStateAverage(data, 'TX', now), null);
  assert.equal(parseStateAverage(data, 'KS', now + 5 * 86400000), null);
  const unpriced = { ...local, areaAverage: parseStateAverage(data, 'KS', now)! };
  assert.equal(stationPrice(unpriced, 'gas'), undefined);
  assert.equal(stationPriceText(unpriced, 'gas'), 'KS avg $2.940');
  assert.equal(fuelPinLabel(local), '⛽');
});

test('newer driver reports survive POI refresh while missing grades can use station quotes', () => {
  const store = useAppStore.getState();
  store.mergeLivePois([local], [], []);
  store.updateFuelPrices(local.id, 0, 0, 0, 'OPEN', 2.79);
  store.mergeLivePois([local], [], []);
  const updated = useAppStore.getState().fuelStations.find(f => f.id === local.id)!;
  const reportedAt = Date.now() - 10000;
  const station = { ...updated, posted: {
    id: row.station_id, name: row.name, city: row.city, state: row.state,
    gas: { price: 2.659, reportedAt }, diesel: { price: 4.129, reportedAt },
  } };
  assert.equal(stationPrice(station, 'gas'), 2.79);
  assert.equal(stationPrice(station, 'diesel'), 4.129);
  assert.equal(stationPrice({ ...station, priceUpdatedAt: reportedAt - 1 }, 'gas'), 2.659);
  assert.equal(fuelPinLabel(station), '⛽ D $4.13');
});

test('one feed can fail without hiding the other grade, and retries reuse successful requests', async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    if (url.endsWith('diesel')) throw new Error('unavailable');
    if (url.endsWith('latest.json')) return Response.json({ date: new Date().toISOString().slice(0, 10),
      states: { KS: { regular: 2.94, diesel: 4.235 } } });
    return Response.json({ prices: [{ ...row, reported_at: new Date().toISOString() }] });
  });
  const market = await fetchFuelMarket('KS');
  assert.equal(market.unavailable, true);
  assert.equal(market.quotes[0].gas?.price, row.price);
  assert.equal(market.averages.KS?.diesel, 4.235);
  await fetchFuelMarket('KS');
  await fetchFuelMarket('ON');
  assert.equal(calls.length, 4);
});
