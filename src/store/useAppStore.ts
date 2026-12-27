import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ThemeMode } from '../theme/theme';
import {
  DeliveryLocation,
  DistanceUnitMode,
  DriverRestaurant,
  DutyStatus,
  FleetCardNetwork,
  FuelCardReport,
  FuelStation,
  LatLng,
  MapLayerFilter,
  OfflineZone,
  RouteStop,
  SelectedMapItem,
  ServiceTier,
  TruckService,
} from '../types/models';
import {
  AppCredentialsConfig,
  setRuntimeCredentials,
} from '../services/configService';
import { safeStorage } from './storage';

export type ThemePreference = 'night' | 'day' | 'auto';

/**
 * Estimates daytime vs nighttime cleanly from approximate solar hour using longitude & day-of-year.
 */
export function computeSolarThemeMode(
  location: LatLng,
  date: Date = new Date(),
): ThemeMode {
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60;
  const solarOffsetHours = location.longitude / 15;
  const localSolarHour = (((utcHours + solarOffsetHours) % 24) + 24) % 24;

  // Approximate seasonal day-length shift (~ +/- 1.4h around equinox)
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.floor(
    (date.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000),
  );
  const seasonalShift =
    Math.sin(((dayOfYear - 80) / 365) * 2 * Math.PI) *
    (Math.min(50, Math.abs(location.latitude)) / 45) *
    1.4;
  const sunriseHour = 6.2 - seasonalShift;
  const sunsetHour = 18.2 + seasonalShift;

  return localSolarHour >= sunriseHour && localSolarHour < sunsetHour
    ? 'day'
    : 'night';
}

export interface FuelCardSummaryEntry {
  cardNetwork: FleetCardNetwork;
  workedCount: number;
  declinedCount: number;
  lastWorked: boolean;
  lastReportedAt: number;
}

/**
 * Aggregates driver-submitted fuel card reports by card network for display.
 */
export function summarizeFuelCardReports(
  reports: FuelCardReport[] | undefined,
): FuelCardSummaryEntry[] {
  if (!reports || reports.length === 0) return [];
  const map = new Map<FleetCardNetwork, FuelCardSummaryEntry>();
  for (const r of reports) {
    const existing = map.get(r.cardNetwork);
    if (!existing) {
      map.set(r.cardNetwork, {
        cardNetwork: r.cardNetwork,
        workedCount: r.worked ? 1 : 0,
        declinedCount: r.worked ? 0 : 1,
        lastWorked: r.worked,
        lastReportedAt: r.reportedAt,
      });
    } else {
      if (r.worked) existing.workedCount += 1;
      else existing.declinedCount += 1;
      if (r.reportedAt >= existing.lastReportedAt) {
        existing.lastWorked = r.worked;
        existing.lastReportedAt = r.reportedAt;
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.lastReportedAt - a.lastReportedAt,
  );
}

export interface DestinationTarget {
  label: string;
  coordinate: LatLng;
  visitCount?: number;
  lastVisitedAt?: number;
}

export interface CanopyHeightOverride {
  heightInches: number;
  confirmedCount: number;
  source: 'OSM' | 'DRIVER';
}

export type HosRuleSet =
  | 'US_70_8'
  | 'US_60_7'
  | 'PASSENGER_10'
  | 'US_SHORTHAUL'
  | 'US_OILFIELD'
  | 'US_AG_EXEMPT'
  | 'CA_INTRASTATE'
  | 'TX_INTRASTATE'
  | 'FL_INTRASTATE'
  | 'AK_INTRASTATE'
  | 'WA_INTRASTATE'
  | 'CA_70_7'
  | 'CA_120_14'
  | 'CUSTOM';

export interface HosSettings {
  ruleSet: HosRuleSet;
  dailyDriveLimitMinutes: number;
  breakIntervalMinutes: number;
  shiftWindowMinutes: number;
  cycleLimitMinutes: number;
  cycleRemainingMinutes: number;
  lowDriveAlertMinutes: number;
  lowBreakAlertMinutes: number;
}

export const DEFAULT_HOS_SETTINGS: HosSettings = {
  ruleSet: 'US_70_8',
  dailyDriveLimitMinutes: 11 * 60,
  breakIntervalMinutes: 8 * 60,
  shiftWindowMinutes: 14 * 60,
  cycleLimitMinutes: 70 * 60,
  cycleRemainingMinutes: 70 * 60,
  lowDriveAlertMinutes: 60,
  lowBreakAlertMinutes: 45,
};

interface AppState {
  themeMode: ThemeMode;
  themePreference: ThemePreference;
  activeLayers: MapLayerFilter[];
  selectedItem: SelectedMapItem | null;
  routeStops: RouteStop[];
  destination: DestinationTarget | null;
  recentDestinations: DestinationTarget[];
  hosRemainingMinutes: number;
  breakDueMinutesRemaining: number;
  dutyStatus: DutyStatus;
  hosSettings: HosSettings;
  updateHosSettings: (patch: Partial<HosSettings>) => void;
  setHosClocks: (clocks: {
    driveMinutes?: number;
    breakMinutes?: number;
    cycleMinutes?: number;
  }) => void;
  resetHosShift: () => void;
  fuelStations: FuelStation[];
  canopyOverrides: Record<string, CanopyHeightOverride>;
  fuelCardOverrides: Record<string, FuelCardReport[]>;
  restaurants: DriverRestaurant[];
  deliveries: DeliveryLocation[];
  services: TruckService[];
  serviceTierFilter: ServiceTier | 'ALL';
  voiceAlertsEnabled: boolean;
  unitMode: DistanceUnitMode;
  offlineZones: OfflineZone[];
  toggleTheme: () => void;
  cycleThemePreference: () => void;
  syncAutoTheme: (location?: LatLng, now?: Date) => void;
  toggleVoiceAlerts: () => void;
  toggleUnitMode: () => void;
  setUnitMode: (mode: DistanceUnitMode) => void;
  addOfflineZone: (zone: OfflineZone) => void;
  removeOfflineZone: (id: string) => void;
  mergeLivePois: (
    fuel: FuelStation[],
    food: DriverRestaurant[],
    svc: TruckService[],
  ) => void;
  toggleLayer: (layer: MapLayerFilter) => void;
  setSelectedItem: (item: SelectedMapItem | null) => void;
  setServiceTierFilter: (tier: ServiceTier | 'ALL') => void;
  setDestination: (dest: DestinationTarget | null) => void;
  setDutyStatus: (status: DutyStatus) => void;
  tickHosMinute: (speedMph?: number) => void;
  takeThirtyMinBreak: () => void;
  addRouteStop: (stop: RouteStop) => void;
  setRouteStops: (stops: RouteStop[]) => void;
  moveRouteStop: (id: string, direction: 'UP' | 'DOWN') => void;
  removeRouteStop: (id: string) => void;
  completeCurrentStop: () => { nextTargetLabel: string | null; routeCompleted: boolean };
  updateFuelPrices: (
    stationId: string,
    cash: number,
    credit: number,
    def: number,
    parkingStatus: FuelStation['parkingStatus'],
    gasCash?: number,
  ) => void;
  setFuelCanopyHeight: (stationId: string, heightInches: number) => void;
  confirmFuelCanopyHeight: (stationId: string) => void;
  addFuelCardReport: (
    stationId: string,
    cardNetwork: FleetCardNetwork,
    worked: boolean,
  ) => FuelCardReport;
  credentials: AppCredentialsConfig;
  lastGpsLocation: LatLng;
  setLastGpsLocation: (loc: LatLng) => void;
  setCredentials: (creds: AppCredentialsConfig) => void;
  addDeliveryPhoto: (deliveryId: string, photoUri: string) => void;
  upsertDeliveryLocation: (location: DeliveryLocation) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      themeMode: 'night',
      themePreference: 'night',
      activeLayers: [
        'FUEL',
        'HAZARDS',
        'WEIGH_STATIONS',
        'SERVICES',
        'SIGNS',
      ],
      selectedItem: null,
      routeStops: [],
      destination: null,
      recentDestinations: [],
      hosRemainingMinutes: 9 * 60 + 45, // 9h 45m drive time left
      breakDueMinutesRemaining: 7 * 60 + 30, // 7h 30m until mandatory 30m break
      dutyStatus: 'DRIVING',
      hosSettings: DEFAULT_HOS_SETTINGS,
      fuelStations: [],
      canopyOverrides: {},
      fuelCardOverrides: {},
      restaurants: [],
      deliveries: [],
      services: [],
      serviceTierFilter: 'ALL',
      voiceAlertsEnabled: true,
      unitMode: 'US',
      offlineZones: [],
      credentials: {},
      lastGpsLocation: { latitude: 39.8283, longitude: -98.5795 },

      toggleTheme: () =>
        set((state) => {
          const nextMode: ThemeMode = state.themeMode === 'day' ? 'night' : 'day';
          return { themeMode: nextMode, themePreference: nextMode };
        }),

      cycleThemePreference: () =>
        set((state) => {
          const order: ThemePreference[] = ['night', 'day', 'auto'];
          const nextPref = order[(order.indexOf(state.themePreference) + 1) % order.length];
          const nextMode: ThemeMode =
            nextPref === 'auto'
              ? computeSolarThemeMode(state.lastGpsLocation)
              : nextPref;
          return { themePreference: nextPref, themeMode: nextMode };
        }),

      syncAutoTheme: (location, now) =>
        set((state) => {
          if (state.themePreference !== 'auto') return state;
          const nextMode = computeSolarThemeMode(
            location ?? state.lastGpsLocation,
            now ?? new Date(),
          );
          if (nextMode === state.themeMode) return state;
          return { themeMode: nextMode };
        }),

      toggleVoiceAlerts: () =>
        set((state) => ({
          voiceAlertsEnabled: !state.voiceAlertsEnabled,
        })),

      toggleUnitMode: () =>
        set((state) => ({
          unitMode: state.unitMode === 'US' ? 'METRIC' : 'US',
        })),

      setUnitMode: (unitMode) => set({ unitMode }),

      addOfflineZone: (zone) =>
        set((state) => ({
          offlineZones: [zone, ...state.offlineZones.filter((z) => z.id !== zone.id)],
        })),

      removeOfflineZone: (id) =>
        set((state) => ({
          offlineZones: state.offlineZones.filter((z) => z.id !== id),
        })),

      mergeLivePois: (fuel, food, svc) =>
        set((state) => {
          const mergeById = <T extends { id: string }>(existing: T[], incoming: T[]) => {
            const map = new Map<string, T>();
            for (const item of existing) map.set(item.id, item);
            for (const item of incoming) map.set(item.id, item);
            return Array.from(map.values());
          };
          // A POI refresh only knows about OSM. Keep recent driver reports on the same stop.
          const reports = new Map(state.fuelStations
            .filter(f => f.priceSource === 'DRIVER' && Date.now() - f.priceUpdatedAt < 48 * 3600000)
            .map(f => [f.id, f]));
          const incomingFuel = fuel.map(f => {
            const report = reports.get(f.id);
            if (!report || f.priceSource === 'DRIVER') return f;
            return {
              ...f,
              gasPriceCash: report.gasPriceCash,
              dieselPriceCash: report.dieselPriceCash,
              dieselPriceCredit: report.dieselPriceCredit,
              defPrice: report.defPrice,
              priceSource: report.priceSource,
              priceUpdatedAt: report.priceUpdatedAt,
              parkingStatus: report.parkingStatus,
            };
          });
          const mergedFuel = mergeById(state.fuelStations, incomingFuel).map((station) => {
            const ov = state.canopyOverrides[station.id];
            const cardReps = state.fuelCardOverrides[station.id] ?? station.fleetCardReports;
            if (!ov && !cardReps) return station;
            return {
              ...station,
              ...(ov
                ? {
                    canopyHeightInches: ov.heightInches,
                    canopyHeightConfirmedCount: ov.confirmedCount,
                    canopyHeightSource: ov.source,
                  }
                : {}),
              ...(cardReps ? { fleetCardReports: cardReps } : {}),
            };
          });
          return {
            fuelStations: mergedFuel,
            restaurants: mergeById(state.restaurants, food),
            services: mergeById(state.services, svc),
          };
        }),

      toggleLayer: (layer) =>
        set((state) => {
          const exists = state.activeLayers.includes(layer);
          return {
            activeLayers: exists
              ? state.activeLayers.filter((l) => l !== layer)
              : [...state.activeLayers, layer],
          };
        }),

      setSelectedItem: (item) => set({ selectedItem: item }),

      setServiceTierFilter: (serviceTierFilter) => set({ serviceTierFilter }),

      setDestination: (destination) =>
        set((state) => {
          if (!destination) {
            return { destination: null, routeStops: [] };
          }
          const existing = state.recentDestinations.find(
            (d) => d.label === destination.label,
          );
          const updatedEntry: DestinationTarget = {
            ...destination,
            visitCount: (existing?.visitCount ?? 0) + 1,
            lastVisitedAt: Date.now(),
          };
          const others = state.recentDestinations.filter(
            (d) => d.label !== destination.label,
          );
          // Rank saved destinations by most common (visitCount desc), then most recent
          const ranked = [updatedEntry, ...others]
            .sort(
              (a, b) =>
                (b.visitCount ?? 1) - (a.visitCount ?? 1) ||
                (b.lastVisitedAt ?? 0) - (a.lastVisitedAt ?? 0),
            )
            .slice(0, 5);
          return {
            destination,
            recentDestinations: ranked,
          };
        }),

      setDutyStatus: (dutyStatus) => set({ dutyStatus }),

      updateHosSettings: (patch) =>
        set((state) => ({
          hosSettings: {
            ...state.hosSettings,
            ...patch,
          },
        })),

      setHosClocks: ({ driveMinutes, breakMinutes, cycleMinutes }) =>
        set((state) => ({
          ...(typeof driveMinutes === 'number'
            ? { hosRemainingMinutes: Math.max(0, Math.round(driveMinutes)) }
            : {}),
          ...(typeof breakMinutes === 'number'
            ? { breakDueMinutesRemaining: Math.max(0, Math.round(breakMinutes)) }
            : {}),
          ...(typeof cycleMinutes === 'number'
            ? {
                hosSettings: {
                  ...state.hosSettings,
                  cycleRemainingMinutes: Math.max(0, Math.round(cycleMinutes)),
                },
              }
            : {}),
        })),

      resetHosShift: () =>
        set((state) => ({
          hosRemainingMinutes: state.hosSettings.dailyDriveLimitMinutes,
          breakDueMinutesRemaining: state.hosSettings.breakIntervalMinutes,
          dutyStatus: 'OFF_DUTY',
        })),

      tickHosMinute: (speedMph) =>
        set((state) => {
          if (state.dutyStatus !== 'DRIVING') return state;
          if (typeof speedMph === 'number' && speedMph < 5) return state;
          return {
            hosRemainingMinutes: Math.max(0, state.hosRemainingMinutes - 1),
            breakDueMinutesRemaining: Math.max(0, state.breakDueMinutesRemaining - 1),
            hosSettings: {
              ...state.hosSettings,
              cycleRemainingMinutes: Math.max(
                0,
                state.hosSettings.cycleRemainingMinutes - 1,
              ),
            },
          };
        }),

      takeThirtyMinBreak: () =>
        set((state) => ({
          breakDueMinutesRemaining: state.hosSettings.breakIntervalMinutes,
          dutyStatus: 'OFF_DUTY',
        })),

      addRouteStop: (stop) =>
        set((state) => {
          if (state.routeStops.some((s) => s.id === stop.id)) {
            return state;
          }
          return { routeStops: [...state.routeStops, stop] };
        }),

      setRouteStops: (routeStops) => set({ routeStops }),

      moveRouteStop: (id, direction) =>
        set((state) => {
          const idx = state.routeStops.findIndex((s) => s.id === id);
          if (idx === -1) return state;
          const swapIdx = direction === 'UP' ? idx - 1 : idx + 1;
          if (swapIdx < 0 || swapIdx >= state.routeStops.length) return state;
          const next = [...state.routeStops];
          const tmp = next[idx];
          next[idx] = next[swapIdx];
          next[swapIdx] = tmp;
          return { routeStops: next };
        }),

      removeRouteStop: (id) =>
        set((state) => ({
          routeStops: state.routeStops.filter((s) => s.id !== id),
        })),

      completeCurrentStop: () => {
        let nextTargetLabel: string | null = null;
        let routeCompleted = false;
        set((state) => {
          if (state.routeStops.length > 0) {
            const remaining = state.routeStops.slice(1);
            nextTargetLabel = remaining[0]?.label ?? state.destination?.label ?? null;
            return { routeStops: remaining };
          }
          routeCompleted = true;
          return { destination: null, routeStops: [] };
        });
        return { nextTargetLabel, routeCompleted };
      },

      updateFuelPrices: (stationId, cash, credit, def, parkingStatus, gasCash) =>
        set((state) => ({
          fuelStations: state.fuelStations.map((f) =>
            f.id === stationId
              ? {
                  ...f,
                  dieselPriceCash: cash,
                  dieselPriceCredit: credit,
                  ...(typeof gasCash === 'number' ? { gasPriceCash: gasCash } : {}),
                  defPrice: def,
                  parkingStatus,
                  priceSource: 'DRIVER' as const,
                  priceUpdatedAt: Date.now(),
                }
              : f,
          ),
        })),

      setFuelCanopyHeight: (stationId, heightInches) =>
        set((state) => {
          const override: CanopyHeightOverride = {
            heightInches,
            confirmedCount: 1,
            source: 'DRIVER',
          };
          return {
            canopyOverrides: { ...state.canopyOverrides, [stationId]: override },
            fuelStations: state.fuelStations.map((f) =>
              f.id === stationId
                ? {
                    ...f,
                    canopyHeightInches: heightInches,
                    canopyHeightConfirmedCount: 1,
                    canopyHeightSource: 'DRIVER',
                  }
                : f,
            ),
          };
        }),

      confirmFuelCanopyHeight: (stationId) =>
        set((state) => {
          const station = state.fuelStations.find((f) => f.id === stationId);
          const heightInches =
            station?.canopyHeightInches ?? state.canopyOverrides[stationId]?.heightInches;
          if (!heightInches) return state;
          const prevCount =
            state.canopyOverrides[stationId]?.confirmedCount ??
            station?.canopyHeightConfirmedCount ??
            1;
          const nextCount = prevCount + 1;
          const override: CanopyHeightOverride = {
            heightInches,
            confirmedCount: nextCount,
            source: 'DRIVER',
          };
          return {
            canopyOverrides: { ...state.canopyOverrides, [stationId]: override },
            fuelStations: state.fuelStations.map((f) =>
              f.id === stationId
                ? {
                    ...f,
                    canopyHeightInches: heightInches,
                    canopyHeightConfirmedCount: nextCount,
                    canopyHeightSource: 'DRIVER',
                  }
                : f,
            ),
          };
        }),

      addFuelCardReport: (stationId, cardNetwork, worked) => {
        const entry: FuelCardReport = {
          id: `fcr-${Date.now()}-${Math.round(Math.random() * 1e5)}`,
          stationId,
          cardNetwork,
          worked,
          reportedAt: Date.now(),
        };
        set((state) => {
          const existingForStation =
            state.fuelCardOverrides[stationId] ??
            state.fuelStations.find((f) => f.id === stationId)?.fleetCardReports ??
            [];
          const nextReports = [entry, ...existingForStation].slice(0, 40);
          return {
            fuelCardOverrides: {
              ...state.fuelCardOverrides,
              [stationId]: nextReports,
            },
            fuelStations: state.fuelStations.map((f) =>
              f.id === stationId ? { ...f, fleetCardReports: nextReports } : f,
            ),
          };
        });
        return entry;
      },

      setLastGpsLocation: (lastGpsLocation) => set({ lastGpsLocation }),

      setCredentials: (credentials) => {
        setRuntimeCredentials(credentials);
        set({ credentials });
      },

      upsertDeliveryLocation: (location) =>
        set((state) => {
          const exists = state.deliveries.some((d) => d.id === location.id);
          return {
            deliveries: exists
              ? state.deliveries.map((d) => (d.id === location.id ? location : d))
              : [location, ...state.deliveries],
            selectedItem:
              state.selectedItem?.kind === 'DELIVERY' &&
              state.selectedItem.item.id === location.id
                ? { kind: 'DELIVERY', item: location }
                : state.selectedItem,
          };
        }),

      addDeliveryPhoto: (deliveryId, photoUri) =>
        set((state) => ({
          deliveries: state.deliveries.map((d) =>
            d.id === deliveryId ? { ...d, photos: [photoUri, ...d.photos] } : d,
          ),
        })),
    }),
    {
      name: 'community-app-prefs',
      version: 4,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persisted: unknown, version: number) => {
        const state = persisted as Partial<AppState> | undefined;
        let layers = state?.activeLayers ?? [];
        if (version < 3) {
          layers = layers.filter((l) => l !== 'SAFETY' && l !== 'DELIVERIES');
        }
        if (state?.activeLayers && !layers.includes('SIGNS')) {
          layers = [...layers, 'SIGNS'];
        }
        const migratedDest =
          version < 4 && state?.destination?.label === 'Gary, IN'
            ? null
            : state?.destination ?? null;
        return state
          ? { ...state, activeLayers: layers, destination: migratedDest }
          : {};
      },
      partialize: (state) => ({
        themeMode: state.themeMode,
        themePreference: state.themePreference,
        activeLayers: state.activeLayers,
        serviceTierFilter: state.serviceTierFilter,
        voiceAlertsEnabled: state.voiceAlertsEnabled,
        unitMode: state.unitMode,
        offlineZones: state.offlineZones,
        recentDestinations: state.recentDestinations,
        dutyStatus: state.dutyStatus,
        hosSettings: state.hosSettings,
        hosRemainingMinutes: state.hosRemainingMinutes,
        breakDueMinutesRemaining: state.breakDueMinutesRemaining,
        canopyOverrides: state.canopyOverrides,
        fuelCardOverrides: state.fuelCardOverrides,
        deliveries: state.deliveries,
        lastGpsLocation: state.lastGpsLocation,
        credentials: state.credentials,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.credentials) {
          setRuntimeCredentials(state.credentials);
        }
      },
    },
  ),
);
