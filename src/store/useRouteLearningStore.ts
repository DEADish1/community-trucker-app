import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './storage';

export type DeviationKind =
  | 'CORRIDOR_DETOUR'
  | 'ARRIVAL_LOT'
  | 'OFFLINE_DEAD_ZONE'
  | 'LOW_BRIDGE_AVOID';

export interface RouteDeviationRecord {
  id: string;
  lat: number;
  lng: number;
  destinationLabel: string;
  kind: DeviationKind;
  distanceToDestMiles: number;
  truckName?: string;
  rigHeightInches?: number;
  hitCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  note?: string;
}

const MAX_DEVIATION_RECORDS = 400;

function makeSpotKey(lat: number, lng: number, destinationLabel: string): string {
  // ~0.07 mi grid cell so repeated deviations at the same turn increment hitCount
  const cellLat = lat.toFixed(3);
  const cellLng = lng.toFixed(3);
  const destSlug = destinationLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 28);
  return `dev-${cellLat}-${cellLng}-${destSlug}`;
}

interface RouteLearningState {
  deviations: Record<string, RouteDeviationRecord>;
  recordDeviation: (input: {
    lat: number;
    lng: number;
    destinationLabel: string;
    kind: DeviationKind;
    distanceToDestMiles: number;
    truckName?: string;
    rigHeightInches?: number;
    note?: string;
  }) => RouteDeviationRecord;
  clearDeviations: () => void;
  exportDeviationsJson: () => string;
}

export const useRouteLearningStore = create<RouteLearningState>()(
  persist(
    (set, get) => ({
      deviations: {},
      recordDeviation: (input) => {
        const key = makeSpotKey(input.lat, input.lng, input.destinationLabel);
        const now = Date.now();
        const existing = get().deviations[key];
        const record: RouteDeviationRecord = {
          id: key,
          lat: input.lat,
          lng: input.lng,
          destinationLabel: input.destinationLabel,
          kind: input.kind,
          distanceToDestMiles: Math.round(input.distanceToDestMiles * 100) / 100,
          truckName: input.truckName ?? existing?.truckName,
          rigHeightInches: input.rigHeightInches ?? existing?.rigHeightInches,
          hitCount: existing ? existing.hitCount + 1 : 1,
          firstSeenAt: existing?.firstSeenAt ?? now,
          lastSeenAt: now,
          note: input.note ?? existing?.note,
        };
        set((state) => {
          const next: Record<string, RouteDeviationRecord> = {
            ...state.deviations,
            [key]: record,
          };
          const keys = Object.keys(next);
          if (keys.length > MAX_DEVIATION_RECORDS) {
            keys
              .sort((a, b) => next[a].lastSeenAt - next[b].lastSeenAt)
              .slice(0, keys.length - MAX_DEVIATION_RECORDS)
              .forEach((k) => delete next[k]);
          }
          return { deviations: next };
        });
        return record;
      },
      clearDeviations: () => set({ deviations: {} }),
      exportDeviationsJson: () =>
        JSON.stringify(
          Object.values(get().deviations).sort((a, b) => b.lastSeenAt - a.lastSeenAt),
          null,
          2,
        ),
    }),
    {
      name: 'community-route-learning-v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ deviations: state.deviations }),
    },
  ),
);
