import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { haversineMiles } from '../services/routingService';
import {
  AppFeedback,
  FuelLogEntry,
  LatLng,
  LiveMileageTrackerState,
  MileageLogEntry,
  TripLogEntry,
} from '../types/models';
import { safeStorage } from './storage';

const DEFAULT_LIVE_TRACKER: LiveMileageTrackerState = {
  active: false,
  label: 'Live GPS Trip',
  stateCode: 'MA',
  loaded: true,
  accumulatedMiles: 0,
  startedAt: null,
  lastCoord: null,
};

export interface StateMileageSummary {
  stateCode: string;
  totalMiles: number;
  loadedMiles: number;
  emptyMiles: number;
}

export interface RecordManualMileageInput {
  label: string;
  stateCode: string;
  miles?: number;
  startOdometer?: number;
  endOdometer?: number;
  loaded: boolean;
  truckName: string;
}

interface LogState {
  trips: TripLogEntry[];
  fuelLogs: FuelLogEntry[];
  mileageLogs: MileageLogEntry[];
  liveTracker: LiveMileageTrackerState;
  liveMileageManuallyPaused: boolean;
  odometerMiles: number;
  feedbacks: AppFeedback[];
  recordTrip: (input: Omit<TripLogEntry, 'id' | 'completedAt'>) => TripLogEntry;
  recordFuelPurchase: (
    input: Omit<FuelLogEntry, 'id' | 'timestamp' | 'totalUsd'>,
  ) => FuelLogEntry;
  deleteFuelEntry: (id: string) => void;
  startLiveMileageTracker: (input?: {
    label?: string;
    stateCode?: string;
    loaded?: boolean;
    initialCoord?: LatLng;
  }) => void;
  pauseLiveMileageTracker: () => void;
  resetLiveMileageTracker: () => void;
  recordLiveGpsDelta: (coord: LatLng) => number;
  saveLiveMileageTracker: (truckName: string) => MileageLogEntry | null;
  updateLiveTrackerState: (stateCode: string, truckName: string) => MileageLogEntry | null;
  recordManualMileage: (input: RecordManualMileageInput) => MileageLogEntry | null;
  deleteMileageEntry: (id: string) => void;
  setOdometerMiles: (miles: number) => void;
  recordFeedback: (input: Omit<AppFeedback, 'id' | 'createdAt'>) => AppFeedback;
}

/**
 * Aggregates logged miles by IFTA state/jurisdiction with Loaded vs Empty breakdown.
 */
export function summarizeStateMileage(
  mileageLogs: MileageLogEntry[],
): StateMileageSummary[] {
  const byState = new Map<string, StateMileageSummary>();
  for (const m of mileageLogs) {
    const code = (m.stateCode || 'US').trim().toUpperCase().slice(0, 2) || 'US';
    const existing = byState.get(code) ?? {
      stateCode: code,
      totalMiles: 0,
      loadedMiles: 0,
      emptyMiles: 0,
    };
    existing.totalMiles = Math.round((existing.totalMiles + m.miles) * 10) / 10;
    if (m.loaded) {
      existing.loadedMiles = Math.round((existing.loadedMiles + m.miles) * 10) / 10;
    } else {
      existing.emptyMiles = Math.round((existing.emptyMiles + m.miles) * 10) / 10;
    }
    byState.set(code, existing);
  }
  return Array.from(byState.values()).sort((a, b) => b.totalMiles - a.totalMiles);
}

/**
 * Exports all recorded mileage logs, trips, and IFTA diesel receipts into a CSV string.
 */
export function formatTripLogCsv(
  trips: TripLogEntry[],
  fuelLogs: FuelLogEntry[],
  mileageLogs: MileageLogEntry[] = [],
): string {
  const lines: string[] = [
    'TYPE,DATE_ISO,LABEL_OR_STATION,STATE,MILES,GALLONS,PRICE_PER_GAL,TOTAL_USD,TRUCK',
  ];
  for (const m of mileageLogs) {
    const odoTag =
      typeof m.startOdometer === 'number' && typeof m.endOdometer === 'number'
        ? ` [Odo ${m.startOdometer}-${m.endOdometer}]`
        : '';
    const loadTag = m.loaded ? 'Loaded' : 'Deadhead';
    const label = `${m.label} (${loadTag}${odoTag})`.replace(/,/g, ';');
    const truck = m.truckName.replace(/,/g, ';');
    lines.push(
      `MILEAGE,${new Date(m.timestamp).toISOString()},${label},${m.stateCode.toUpperCase()},${m.miles.toFixed(1)},,,,${truck}`,
    );
  }
  for (const t of trips) {
    const label = t.destinationLabel.replace(/,/g, ';');
    const truck = t.truckName.replace(/,/g, ';');
    lines.push(
      `TRIP,${new Date(t.completedAt).toISOString()},${label},,${t.distanceMiles.toFixed(1)},,,,${truck}`,
    );
  }
  for (const f of fuelLogs) {
    const station = f.stationName.replace(/,/g, ';');
    lines.push(
      `FUEL,${new Date(f.timestamp).toISOString()},${station},${f.stateCode.toUpperCase()},,${f.gallons.toFixed(2)},${f.pricePerGallon.toFixed(3)},${f.totalUsd.toFixed(2)},`,
    );
  }
  return lines.join('\n');
}

export const useLogStore = create<LogState>()(
  persist(
    (set, get) => ({
      trips: [],
      fuelLogs: [],
      mileageLogs: [],
      liveTracker: DEFAULT_LIVE_TRACKER,
      liveMileageManuallyPaused: false,
      odometerMiles: 0,
      feedbacks: [],

      recordTrip: (input) => {
        const entry: TripLogEntry = {
          ...input,
          id: `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          completedAt: Date.now(),
        };
        set((state) => ({
          trips: [entry, ...state.trips].slice(0, 100),
          odometerMiles: Math.round((state.odometerMiles + input.distanceMiles) * 10) / 10,
        }));
        return entry;
      },

      recordFuelPurchase: (input) => {
        const totalUsd = Math.round(input.gallons * input.pricePerGallon * 100) / 100;
        const entry: FuelLogEntry = {
          ...input,
          id: `flog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          totalUsd,
          timestamp: Date.now(),
        };
        set((state) => ({ fuelLogs: [entry, ...state.fuelLogs].slice(0, 200) }));
        return entry;
      },

      deleteFuelEntry: (id) =>
        set((state) => ({
          fuelLogs: state.fuelLogs.filter((f) => f.id !== id),
        })),

      startLiveMileageTracker: (input) =>
        set((state) => ({
          liveMileageManuallyPaused: false,
          liveTracker: {
            active: true,
            label: input?.label?.trim() || state.liveTracker.label || 'Live GPS Trip',
            stateCode:
              (input?.stateCode?.trim() || state.liveTracker.stateCode || 'MA')
                .toUpperCase()
                .slice(0, 2),
            loaded: typeof input?.loaded === 'boolean' ? input.loaded : state.liveTracker.loaded,
            accumulatedMiles: state.liveTracker.accumulatedMiles,
            startedAt: state.liveTracker.startedAt ?? Date.now(),
            lastCoord: input?.initialCoord ?? state.liveTracker.lastCoord,
          },
        })),

      pauseLiveMileageTracker: () =>
        set((state) => ({
          liveMileageManuallyPaused: true,
          liveTracker: {
            ...state.liveTracker,
            active: false,
            lastCoord: null,
          },
        })),

      resetLiveMileageTracker: () =>
        set({
          liveMileageManuallyPaused: false,
          liveTracker: DEFAULT_LIVE_TRACKER,
        }),

      recordLiveGpsDelta: (coord) => {
        const state = get();
        if (!state.liveTracker.active) return 0;
        const prev = state.liveTracker.lastCoord;
        if (!prev) {
          set({
            liveTracker: {
              ...state.liveTracker,
              lastCoord: coord,
            },
          });
          return 0;
        }
        const delta = haversineMiles(prev, coord);
        // Filter GPS noise (< ~21 ft) and unrealistic single-tick teleport spikes (> 2.5 mi)
        if (!Number.isFinite(delta) || delta < 0.004 || delta > 2.5) {
          if (delta > 2.5) {
            set({
              liveTracker: {
                ...state.liveTracker,
                lastCoord: coord,
              },
            });
          }
          return 0;
        }
        const nextAccum = Math.round((state.liveTracker.accumulatedMiles + delta) * 100) / 100;
        const nextOdo = Math.round((state.odometerMiles + delta) * 100) / 100;
        set({
          odometerMiles: nextOdo,
          liveTracker: {
            ...state.liveTracker,
            accumulatedMiles: nextAccum,
            lastCoord: coord,
          },
        });
        return delta;
      },

      saveLiveMileageTracker: (truckName) => {
        const tracker = get().liveTracker;
        const roundedMiles = Math.max(0.1, Math.round(tracker.accumulatedMiles * 10) / 10);
        if (tracker.accumulatedMiles < 0.05) {
          set({ liveTracker: DEFAULT_LIVE_TRACKER });
          return null;
        }
        const entry: MileageLogEntry = {
          id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: tracker.label.trim() || 'Live GPS Trip',
          stateCode: (tracker.stateCode || 'US').toUpperCase().slice(0, 2),
          miles: roundedMiles,
          loaded: tracker.loaded,
          truckName: truckName || 'Truck Rig',
          source: 'GPS_TRACKER',
          timestamp: Date.now(),
        };
        set((state) => ({
          mileageLogs: [entry, ...state.mileageLogs].slice(0, 300),
          liveMileageManuallyPaused: false,
          liveTracker: DEFAULT_LIVE_TRACKER,
        }));
        return entry;
      },

      updateLiveTrackerState: (stateCode, truckName) => {
        const cleanNext = stateCode.trim().toUpperCase().slice(0, 2);
        if (!/^[A-Z]{2}$/.test(cleanNext)) return null;
        const tracker = get().liveTracker;
        if (!tracker.active || tracker.stateCode === cleanNext) {
          if (tracker.stateCode !== cleanNext) {
            set({
              liveTracker: {
                ...tracker,
                stateCode: cleanNext,
              },
            });
          }
          return null;
        }

        // Crossed state/province line while actively recording with accumulated miles -> auto-bank prior state IFTA leg
        let banked: MileageLogEntry | null = null;
        if (tracker.accumulatedMiles >= 0.1) {
          banked = {
            id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: `${tracker.label.trim() || 'Live GPS Trip'} (${tracker.stateCode} leg)`,
            stateCode: tracker.stateCode || 'US',
            miles: Math.round(tracker.accumulatedMiles * 10) / 10,
            loaded: tracker.loaded,
            truckName: truckName || 'Truck Rig',
            source: 'GPS_TRACKER',
            timestamp: Date.now(),
          };
        }

        set((state) => ({
          mileageLogs: banked
            ? [banked, ...state.mileageLogs].slice(0, 300)
            : state.mileageLogs,
          liveTracker: {
            ...tracker,
            stateCode: cleanNext,
            accumulatedMiles: banked ? 0 : tracker.accumulatedMiles,
            startedAt: banked ? Date.now() : tracker.startedAt,
          },
        }));
        return banked;
      },

      recordManualMileage: (input) => {
        const hasOdo =
          typeof input.startOdometer === 'number' &&
          typeof input.endOdometer === 'number' &&
          Number.isFinite(input.startOdometer) &&
          Number.isFinite(input.endOdometer) &&
          input.endOdometer > input.startOdometer;

        const computedMiles = hasOdo
          ? Math.round((input.endOdometer! - input.startOdometer!) * 10) / 10
          : typeof input.miles === 'number' && Number.isFinite(input.miles) && input.miles > 0
            ? Math.round(input.miles * 10) / 10
            : 0;

        if (computedMiles <= 0) return null;

        const entry: MileageLogEntry = {
          id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: input.label.trim() || 'Mileage Entry',
          stateCode: (input.stateCode.trim() || 'US').toUpperCase().slice(0, 2),
          miles: computedMiles,
          ...(hasOdo
            ? {
                startOdometer: input.startOdometer,
                endOdometer: input.endOdometer,
              }
            : {}),
          loaded: input.loaded,
          truckName: input.truckName.trim() || 'Truck Rig',
          source: hasOdo ? 'ODOMETER' : 'MANUAL',
          timestamp: Date.now(),
        };

        set((state) => ({
          mileageLogs: [entry, ...state.mileageLogs].slice(0, 300),
          odometerMiles: hasOdo
            ? Math.max(state.odometerMiles, input.endOdometer!)
            : Math.round((state.odometerMiles + computedMiles) * 10) / 10,
        }));
        return entry;
      },

      deleteMileageEntry: (id) =>
        set((state) => ({
          mileageLogs: state.mileageLogs.filter((m) => m.id !== id),
        })),

      setOdometerMiles: (miles) =>
        set({
          odometerMiles: Number.isFinite(miles) && miles >= 0 ? Math.round(miles * 10) / 10 : 0,
        }),

      recordFeedback: (input) => {
        const entry: AppFeedback = {
          ...input,
          id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: Date.now(),
        };
        set((state) => ({ feedbacks: [entry, ...state.feedbacks].slice(0, 50) }));
        return entry;
      },
    }),
    {
      name: 'community-ifta-trip-log',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        trips: state.trips,
        fuelLogs: state.fuelLogs,
        mileageLogs: state.mileageLogs,
        liveTracker: state.liveTracker,
        odometerMiles: state.odometerMiles,
        feedbacks: state.feedbacks,
      }),
    },
  ),
);
