import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { TruckProfile } from '../types/models';
import { safeStorage } from './storage';

const LEGACY_DEFAULT_TRUCK_IDS = new Set(['truck-1', 'truck-2']);
const LEGACY_DEFAULT_TRUCK_NAMES = new Set([
  '2024 Freightliner + 53ft Dry Van',
  'Peterbilt 579 + 53ft Reefer',
]);

function stripLegacyDefaultTrucks(profiles: TruckProfile[]): TruckProfile[] {
  return profiles.filter(
    (p) =>
      !(
        LEGACY_DEFAULT_TRUCK_IDS.has(p.id) &&
        LEGACY_DEFAULT_TRUCK_NAMES.has(p.name)
      ),
  );
}

interface TruckState {
  profiles: TruckProfile[];
  activeProfileId: string | null;
  addProfile: (profile: Omit<TruckProfile, 'id'>) => void;
  updateProfile: (profile: TruckProfile) => void;
  deleteProfile: (id: string) => void;
  setActiveProfile: (id: string) => void;
}

export const useTruckStore = create<TruckState>()(
  persist(
    (set) => ({
      profiles: [],
      activeProfileId: null,

      addProfile: (profile) =>
        set((state) => {
          const id = `truck-${Date.now()}`;
          const newProfile: TruckProfile = { ...profile, id };
          return {
            profiles: [...state.profiles, newProfile],
            activeProfileId: id,
          };
        }),

      updateProfile: (profile) =>
        set((state) => ({
          profiles: state.profiles.map((p) => (p.id === profile.id ? profile : p)),
        })),

      deleteProfile: (id) =>
        set((state) => {
          const remaining = state.profiles.filter((p) => p.id !== id);
          const activeProfileId =
            state.activeProfileId === id
              ? (remaining[0]?.id ?? null)
              : state.activeProfileId;
          return { profiles: remaining, activeProfileId };
        }),

      setActiveProfile: (id) => set({ activeProfileId: id }),
    }),
    {
      name: 'community-truck-profiles',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState) => {
        const persisted = (persistedState as Partial<TruckState>) ?? {};
        const cleaned = Array.isArray(persisted.profiles)
          ? stripLegacyDefaultTrucks(persisted.profiles)
          : [];
        const activeStillExists = cleaned.some(
          (p) => p.id === persisted.activeProfileId,
        );
        return {
          profiles: cleaned,
          activeProfileId: activeStillExists
            ? (persisted.activeProfileId ?? null)
            : (cleaned[0]?.id ?? null),
        };
      },
      partialize: (state) => ({
        profiles: state.profiles,
        activeProfileId: state.activeProfileId,
      }),
    },
  ),
);
