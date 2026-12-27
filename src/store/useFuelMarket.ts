import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { fetchFuelMarket, FuelMarket, matchStation, US_STATES } from '../services/stationPriceService';
import { haversineMiles } from '../services/routingService';
import { useAppStore } from './useAppStore';

// This feed is transient. Keep posted prices out of saved driver reports and offline POIs.
export const useFuelMarket = create<{
  market: FuelMarket | null;
  loading: boolean;
  refresh: number;
  retry: () => void;
}>((set) => ({
  market: null,
  loading: true,
  refresh: 0,
  retry: () => set(s => ({ refresh: s.refresh + 1 })),
}));

export function useRefreshFuelMarket(state: string | null | undefined) {
  const refresh = useFuelMarket(s => s.refresh);
  useEffect(() => {
    if (state === undefined) return;
    if (!state || !US_STATES.includes(state)) {
      useFuelMarket.setState({ market: null, loading: false });
      return;
    }
    let active = true;
    const load = async () => {
      useFuelMarket.setState(s => ({
        loading: true,
        market: s.market?.state === state ? s.market : null,
      }));
      const market = await fetchFuelMarket(state);
      if (active) useFuelMarket.setState({ market, loading: false });
    };
    void load();
    const timer = setInterval(load, 3600000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [state, refresh]);
}

export function usePricedFuelStations() {
  const stations = useAppStore(s => s.fuelStations);
  const market = useFuelMarket(s => s.market);
  const latitude = useAppStore(s => Math.round(s.lastGpsLocation.latitude * 20) / 20);
  const longitude = useAppStore(s => Math.round(s.lastGpsLocation.longitude * 20) / 20);
  return useMemo(() => {
    if (!market) return stations;
    return stations.map(station => {
      const posted = matchStation(station, market.quotes);
      // When the POI lacks an address, only show the driver's state as a named
      // comparison for nearby stops. Never carry it to a distant route stop.
      const state = station.stateCode ?? posted?.state ??
        (haversineMiles(station, { latitude, longitude }) < 15 ? market.state : undefined);
      const areaAverage = state ? market.averages[state] : undefined;
      return posted || areaAverage ? { ...station, posted, areaAverage } : station;
    });
  }, [stations, market, latitude, longitude]);
}
