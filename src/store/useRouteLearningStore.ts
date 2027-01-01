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

export interface EtaPaceSample {
  id: string;
  destinationLabel: string;
  distanceMiles: number;
  estimatedMinutes: number;
  actualMinutes: number;
  ratio: number; // actual / estimated (clamped 0.75..1.85)
  truckName?: string;
  recordedAt: number;
}

const MAX_DEVIATION_RECORDS = 400;
const MAX_ETA_SAMPLES = 50;

/**
 * Computes a blended pace multiplier (actual / estimated) from recent valid drive samples.
 * Returns 1.0 when uncalibrated; gently ramps up confidence over the first 5 drives.
 */
export function computeLearnedPaceFactor(samples: EtaPaceSample[]): number {
  if (samples.length === 0) return 1.0;
  let weightedSum = 0;
  let totalWeight = 0;
  // Most recent samples carry higher weight
  samples.forEach((s, idx) => {
    const recencyWeight = Math.max(0.35, 1 - idx * 0.04);
    weightedSum += s.ratio * recencyWeight;
    totalWeight += recencyWeight;
  });
  const avgRatio = totalWeight > 0 ? weightedSum / totalWeight : 1.0;
  const confidence = Math.min(1, samples.length / 5);
  const blended = 1.0 + (avgRatio - 1.0) * confidence;
  return Math.round(Math.max(0.85, Math.min(1.45, blended)) * 100) / 100;
}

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
  etaSamples: EtaPaceSample[];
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
  recordEtaSample: (input: {
    destinationLabel: string;
    distanceMiles: number;
    estimatedMinutes: number;
    actualMinutes: number;
    truckName?: string;
  }) => EtaPaceSample | null;
  getLearnedPaceFactor: () => number;
  clearDeviations: () => void;
  exportDeviationsJson: () => string;
}

export const useRouteLearningStore = create<RouteLearningState>()(
  persist(
    (set, get) => ({
      deviations: {},
      etaSamples: [],
      recordEtaSample: (input) => {
        if (
          !Number.isFinite(input.distanceMiles) ||
          input.distanceMiles < 1.0 ||
          !Number.isFinite(input.estimatedMinutes) ||
          input.estimatedMinutes < 2 ||
          !Number.isFinite(input.actualMinutes) ||
          input.actualMinutes < 2
        ) {
          return null;
        }
        const rawRatio = input.actualMinutes / input.estimatedMinutes;
        // Ignore wild outliers (e.g. driver forgot to end trip while parked overnight)
        if (rawRatio < 0.7 || rawRatio > 2.2) {
          return null;
        }
        const ratio = Math.round(Math.max(0.75, Math.min(1.85, rawRatio)) * 100) / 100;
        const sample: EtaPaceSample = {
          id: `eta-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          destinationLabel: input.destinationLabel,
          distanceMiles: Math.round(input.distanceMiles * 10) / 10,
          estimatedMinutes: Math.round(input.estimatedMinutes),
          actualMinutes: Math.round(input.actualMinutes),
          ratio,
          truckName: input.truckName,
          recordedAt: Date.now(),
        };
        set((state) => ({
          etaSamples: [sample, ...(state.etaSamples ?? [])].slice(0, MAX_ETA_SAMPLES),
        }));
        return sample;
      },
      getLearnedPaceFactor: () => computeLearnedPaceFactor(get().etaSamples ?? []),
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
      partialize: (state) => ({
        deviations: state.deviations,
        etaSamples: state.etaSamples ?? [],
      }),
    },
  ),
);
