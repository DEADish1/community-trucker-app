import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { HazardType, RoadHazard } from '../types/models';
import { safeStorage } from './storage';

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

interface HazardState {
  hazards: RoadHazard[];
  addHazard: (type: HazardType, latitude: number, longitude: number) => RoadHazard;
  upvoteHazard: (id: string) => void;
  pruneExpired: () => void;
  setHazards: (hazards: RoadHazard[]) => void;
}

export const useHazardStore = create<HazardState>()(
  persist(
    (set) => ({
      hazards: [],

      addHazard: (type, latitude, longitude) => {
        const now = Date.now();
        const newHazard: RoadHazard = {
          id: `haz-${now}-${Math.random().toString(36).slice(2, 6)}`,
          type,
          latitude,
          longitude,
          reportedAt: now,
          expiresAt: now + TWO_HOURS_MS,
          upvotes: 1,
        };
        set((state) => ({ hazards: [newHazard, ...state.hazards] }));
        return newHazard;
      },

      upvoteHazard: (id) =>
        set((state) => ({
          hazards: state.hazards.map((h) =>
            h.id === id
              ? {
                  ...h,
                  upvotes: h.upvotes + 1,
                  expiresAt: Math.max(h.expiresAt, Date.now() + 30 * 60 * 1000),
                }
              : h,
          ),
        })),

      pruneExpired: () =>
        set((state) => {
          const now = Date.now();
          return { hazards: state.hazards.filter((h) => h.expiresAt > now) };
        }),

      setHazards: (hazards) => set({ hazards }),
    }),
    {
      name: 'community-road-hazards',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState) => {
        const persisted = (persistedState as Partial<HazardState>) ?? {};
        const cleaned = Array.isArray(persisted.hazards)
          ? persisted.hazards.filter((h) => !/^haz-\d+$/.test(h.id))
          : [];
        return { hazards: cleaned };
      },
      partialize: (state) => ({ hazards: state.hazards }),
      onRehydrateStorage: () => (state) => {
        state?.pruneExpired();
      },
    },
  ),
);
