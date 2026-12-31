import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { RoadSign } from '../types/models';
import { safeStorage } from './storage';

export interface CommunityBridgeRecord extends RoadSign {
  confirmedCount: number;
  updatedAt: number;
  reportedBy?: string;
  roadName?: string;
  weightLbs?: number;
  source: 'COMMUNITY';
}

interface CommunityBridgeState {
  bridges: Record<string, CommunityBridgeRecord>;
  upsertBridge: (input: {
    id?: string;
    kind: 'LOW_CLEARANCE' | 'WEIGHT_LIMIT';
    label: string;
    heightInches?: number;
    weightLbs?: number;
    latitude: number;
    longitude: number;
    roadName?: string;
    reportedBy?: string;
  }) => CommunityBridgeRecord;
  confirmBridge: (id: string) => CommunityBridgeRecord | null;
  mergeSyncedBridges: (incoming: CommunityBridgeRecord[]) => void;
  getAllBridgeSigns: () => RoadSign[];
}

export const useCommunityBridgeStore = create<CommunityBridgeState>()(
  persist(
    (set, get) => ({
      bridges: {},
      upsertBridge: (input) => {
        const key =
          input.id ??
          `cb-${input.kind.toLowerCase()}-${input.latitude.toFixed(4)}-${input.longitude.toFixed(4)}`;
        const existing = get().bridges[key];
        const record: CommunityBridgeRecord = {
          id: key,
          kind: input.kind,
          label: input.label,
          heightInches: input.heightInches,
          weightLbs: input.weightLbs,
          latitude: input.latitude,
          longitude: input.longitude,
          roadName: input.roadName ?? existing?.roadName,
          reportedBy: input.reportedBy ?? existing?.reportedBy ?? 'Driver',
          confirmedCount: existing ? existing.confirmedCount + 1 : 1,
          updatedAt: Date.now(),
          source: 'COMMUNITY',
        };
        set((state) => ({
          bridges: { ...state.bridges, [key]: record },
        }));
        return record;
      },
      confirmBridge: (id) => {
        const existing = get().bridges[id];
        if (!existing) return null;
        const updated: CommunityBridgeRecord = {
          ...existing,
          confirmedCount: existing.confirmedCount + 1,
          updatedAt: Date.now(),
        };
        set((state) => ({
          bridges: { ...state.bridges, [id]: updated },
        }));
        return updated;
      },
      mergeSyncedBridges: (incoming) => {
        if (incoming.length === 0) return;
        set((state) => {
          const next = { ...state.bridges };
          for (const rec of incoming) {
            const cur = next[rec.id];
            if (!cur || rec.updatedAt >= cur.updatedAt) {
              next[rec.id] = rec;
            }
          }
          return { bridges: next };
        });
      },
      getAllBridgeSigns: () => Object.values(get().bridges),
    }),
    {
      name: 'community-shared-bridges-v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ bridges: state.bridges }),
    },
  ),
);
