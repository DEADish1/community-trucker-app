import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  FleetCardNetwork,
  FleetDispatchAssignment,
  FleetDriver,
  FleetSettings,
  FleetSpeedCapMph,
  FuelStation,
  TruckProfile,
  TruckService,
} from '../types/models';
import { safeStorage } from './storage';

export interface CompanyFleetPolicy {
  companyKey: string;
  companyName: string;
  dotNumber?: string;
  governedSpeedMph: FleetSpeedCapMph;
  speedLimitOffsetMph?: number;
  minCanopyMarginInches: number;
  preferredFuelBrands: FuelStation['brand'][];
  fleetCardNetworks: FleetCardNetwork[];
  requireFuelNetworkMatch: boolean;
  autoAvoidFlaggedRoads: boolean;
  updatedAt: number;
}

export const DEFAULT_FLEET_SETTINGS: FleetSettings = {
  fleetEnabled: false,
  companyName: '',
  dotNumber: '',
  unitNumber: '',
  driverId: '',
  preferredFuelBrands: ["Love's", 'Pilot', 'Flying J'],
  fleetCardNetworks: ['Comdata', 'EFS'],
  governedSpeedMph: null,
  speedLimitOffsetMph: 0,
  requireFuelNetworkMatch: false,
  minCanopyMarginInches: 6,
  autoAvoidFlaggedRoads: true,
};

export function normalizeCompanyPolicyKey(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.length > 0 ? clean : null;
}

function buildPolicyFromFleet(
  companyKey: string,
  fleet: FleetSettings,
  companyNameOverride?: string,
): CompanyFleetPolicy {
  return {
    companyKey,
    companyName: (companyNameOverride ?? fleet.companyName).trim() || companyKey,
    dotNumber: fleet.dotNumber.trim(),
    governedSpeedMph: fleet.governedSpeedMph,
    speedLimitOffsetMph: clampSpeedLimitOffsetMph(fleet.speedLimitOffsetMph),
    minCanopyMarginInches: fleet.minCanopyMarginInches,
    preferredFuelBrands: [...fleet.preferredFuelBrands],
    fleetCardNetworks: [...fleet.fleetCardNetworks],
    requireFuelNetworkMatch: fleet.requireFuelNetworkMatch,
    autoAvoidFlaggedRoads: fleet.autoAvoidFlaggedRoads,
    updatedAt: Date.now(),
  };
}

const SEED_COMPANY_POLICIES: Record<string, CompanyFleetPolicy> = {
  'ACME-FLEET': {
    companyKey: 'ACME-FLEET',
    companyName: 'Acme Logistics',
    dotNumber: '3849201',
    governedSpeedMph: 65,
    speedLimitOffsetMph: 0,
    minCanopyMarginInches: 6,
    preferredFuelBrands: ["Love's", 'Pilot', 'Flying J'],
    fleetCardNetworks: ['Comdata', 'EFS'],
    requireFuelNetworkMatch: false,
    autoAvoidFlaggedRoads: true,
    updatedAt: 1700000000000,
  },
};

interface FleetState {
  fleetSettings: FleetSettings;
  activeCompanyKey: string | null;
  companyPolicies: Record<string, CompanyFleetPolicy>;
  fleetDrivers: FleetDriver[];
  activeFleetDriverId: string | null;
  dispatches: FleetDispatchAssignment[];
  updateFleetSettings: (patch: Partial<FleetSettings>) => void;
  applyCompanyPolicy: (input: {
    companyKey?: string | null;
    companyName?: string | null;
    dotNumber?: string | null;
  }) => void;
  togglePreferredFuelBrand: (brand: FuelStation['brand']) => void;
  toggleFleetCardNetwork: (network: FleetCardNetwork) => void;
  addFleetDriver: (input: Omit<FleetDriver, 'id'>) => FleetDriver;
  setActiveFleetDriver: (id: string) => void;
  removeFleetDriver: (id: string) => void;
  addFleetDispatch: (
    input: Omit<FleetDispatchAssignment, 'id' | 'completed' | 'createdAt'>,
  ) => FleetDispatchAssignment;
  toggleDispatchCompleted: (id: string) => void;
  deleteFleetDispatch: (id: string) => void;
  resetFleetSettings: () => void;
}

/**
 * Checks whether a fuel station matches the configured fleet preferred fuel brands.
 */
export function isFuelStationInFleetNetwork(
  station: Pick<FuelStation, 'brand'>,
  fleet: FleetSettings,
): boolean {
  if (!fleet.fleetEnabled || fleet.preferredFuelBrands.length === 0) return false;
  return fleet.preferredFuelBrands.includes(station.brand);
}

/**
 * Checks whether a truck service bay accepts one of the configured fleet card networks or company yards.
 */
export function isServiceInFleetNetwork(
  service: Pick<TruckService, 'tier' | 'fleetNetworks'>,
  fleet: FleetSettings,
): boolean {
  if (!fleet.fleetEnabled) return false;
  if (!service.fleetNetworks || service.fleetNetworks.length === 0) {
    return service.tier === 'FLEET';
  }
  const loweredCards = fleet.fleetCardNetworks.map((c) => c.toLowerCase());
  const loweredBrands = fleet.preferredFuelBrands.map((b) => b.toLowerCase());
  return service.fleetNetworks.some((net) => {
    const n = net.toLowerCase();
    return (
      loweredCards.some((card) => n.includes(card)) ||
      loweredBrands.some((brand) => n.includes(brand))
    );
  });
}

/**
 * Computes effective clearance check height (truck height + fleet safety margin when fleet mode is enabled).
 */
export function getEffectiveClearanceHeightInches(
  profile: TruckProfile | null,
  fleet: FleetSettings,
): number {
  const baseHeight = profile?.heightInches ?? 162;
  const margin = fleet.fleetEnabled ? Math.max(0, fleet.minCanopyMarginInches) : 0;
  return baseHeight + margin;
}

/**
 * Checks whether a fuel station canopy height violates the rig's effective clearance (including fleet margin).
 */
export function isFuelCanopyTooLow(
  canopyHeightInches: number | undefined,
  profile: TruckProfile | null,
  fleet: FleetSettings,
): boolean {
  return (
    typeof canopyHeightInches === 'number' &&
    canopyHeightInches <= getEffectiveClearanceHeightInches(profile, fleet)
  );
}

/**
 * Clamps a company speed-limit offset (MPH relative to posted limit) to [-12, +12].
 */
export function clampSpeedLimitOffsetMph(raw?: number | null): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(-12, Math.min(12, Math.round(raw)));
}

/**
 * Resolves the active company's speed-limit offset (-12 to +12 MPH) used for drive time/ETA
 * and target speed calculations.
 */
export function getEffectiveCompanySpeedOffsetMph(
  fleet: FleetSettings,
  companyIdentity?: string | null,
): number {
  if (!fleet.fleetEnabled) return 0;
  const hasCompanyScope = Boolean(
    normalizeCompanyPolicyKey(companyIdentity) ||
      normalizeCompanyPolicyKey(fleet.companyName) ||
      normalizeCompanyPolicyKey(fleet.dotNumber),
  );
  if (!hasCompanyScope) return 0;
  return clampSpeedLimitOffsetMph(fleet.speedLimitOffsetMph);
}

/**
 * Resolves the company-specific governed speed cap in MPH.
 * Enforced ONLY when Fleet Mode is active AND tied to a configured company policy.
 */
export function getEffectiveCompanyGovernorMph(
  fleet: FleetSettings,
  companyIdentity?: string | null,
): number | null {
  if (!fleet.fleetEnabled) return null;
  const hasCompanyScope = Boolean(
    normalizeCompanyPolicyKey(companyIdentity) ||
      normalizeCompanyPolicyKey(fleet.companyName) ||
      normalizeCompanyPolicyKey(fleet.dotNumber),
  );
  if (!hasCompanyScope) return null;
  if (typeof fleet.governedSpeedMph !== 'number' || fleet.governedSpeedMph <= 0) {
    return null;
  }
  return fleet.governedSpeedMph;
}

/**
 * Returns true if current truck speed exceeds the active company's governed speed cap.
 */
export function isOverGovernedSpeed(
  speedMph: number,
  fleet: FleetSettings,
  companyIdentity?: string | null,
): boolean {
  const cap = getEffectiveCompanyGovernorMph(fleet, companyIdentity);
  return cap !== null && speedMph > cap;
}

export const useFleetStore = create<FleetState>()(
  persist(
    (set) => ({
      fleetSettings: DEFAULT_FLEET_SETTINGS,
      activeCompanyKey: null,
      companyPolicies: SEED_COMPANY_POLICIES,
      fleetDrivers: [
        {
          id: 'drv-default-1',
          name: 'Lead Driver',
          driverId: 'D-101',
          unitNumber: 'T-408',
          status: 'DRIVING',
        },
      ],
      activeFleetDriverId: 'drv-default-1',
      dispatches: [
        {
          id: 'disp-seed-1',
          title: 'Midwest Cold Storage Load #842',
          destinationLabel: 'Gary, IN',
          latitude: 41.5934,
          longitude: -87.3464,
          assignedUnit: 'T-408',
          notes: 'Check in at Guard Shack B. Trailer temp 34F.',
          completed: false,
          createdAt: Date.now(),
        },
      ],

      updateFleetSettings: (patch) =>
        set((state) => {
          const next = { ...state.fleetSettings, ...patch };
          const derivedKey =
            normalizeCompanyPolicyKey(patch.companyName) ??
            state.activeCompanyKey ??
            normalizeCompanyPolicyKey(next.companyName) ??
            normalizeCompanyPolicyKey(next.dotNumber);
          return {
            fleetSettings: next,
            activeCompanyKey: derivedKey,
            companyPolicies: derivedKey
              ? {
                  ...state.companyPolicies,
                  [derivedKey]: buildPolicyFromFleet(derivedKey, next),
                }
              : state.companyPolicies,
          };
        }),

      applyCompanyPolicy: ({ companyKey, companyName, dotNumber }) =>
        set((state) => {
          const key =
            normalizeCompanyPolicyKey(companyKey) ??
            normalizeCompanyPolicyKey(companyName) ??
            normalizeCompanyPolicyKey(dotNumber);
          if (!key) {
            return { activeCompanyKey: null };
          }
          const existing = state.companyPolicies[key];
          if (existing) {
            return {
              activeCompanyKey: key,
              fleetSettings: {
                ...state.fleetSettings,
                companyName: companyName?.trim() || existing.companyName,
                dotNumber: dotNumber?.trim() || existing.dotNumber || state.fleetSettings.dotNumber,
                governedSpeedMph: existing.governedSpeedMph,
                speedLimitOffsetMph: clampSpeedLimitOffsetMph(existing.speedLimitOffsetMph),
                minCanopyMarginInches: existing.minCanopyMarginInches,
                preferredFuelBrands: [...existing.preferredFuelBrands],
                fleetCardNetworks: [...existing.fleetCardNetworks],
                requireFuelNetworkMatch: existing.requireFuelNetworkMatch,
                autoAvoidFlaggedRoads: existing.autoAvoidFlaggedRoads,
              },
            };
          }
          const freshSettings: FleetSettings = {
            ...state.fleetSettings,
            companyName: companyName?.trim() || state.fleetSettings.companyName || key,
            dotNumber: dotNumber?.trim() || state.fleetSettings.dotNumber,
            governedSpeedMph: null,
            speedLimitOffsetMph: 0,
          };
          return {
            activeCompanyKey: key,
            fleetSettings: freshSettings,
            companyPolicies: {
              ...state.companyPolicies,
              [key]: buildPolicyFromFleet(key, freshSettings, companyName?.trim()),
            },
          };
        }),

      togglePreferredFuelBrand: (brand) =>
        set((state) => {
          const exists = state.fleetSettings.preferredFuelBrands.includes(brand);
          const nextBrands = exists
            ? state.fleetSettings.preferredFuelBrands.filter((b) => b !== brand)
            : [...state.fleetSettings.preferredFuelBrands, brand];
          const nextSettings = {
            ...state.fleetSettings,
            preferredFuelBrands: nextBrands,
          };
          const key =
            state.activeCompanyKey ??
            normalizeCompanyPolicyKey(nextSettings.companyName);
          return {
            fleetSettings: nextSettings,
            companyPolicies: key
              ? {
                  ...state.companyPolicies,
                  [key]: buildPolicyFromFleet(key, nextSettings),
                }
              : state.companyPolicies,
          };
        }),

      toggleFleetCardNetwork: (network) =>
        set((state) => {
          const exists = state.fleetSettings.fleetCardNetworks.includes(network);
          const nextCards = exists
            ? state.fleetSettings.fleetCardNetworks.filter((n) => n !== network)
            : [...state.fleetSettings.fleetCardNetworks, network];
          const nextSettings = {
            ...state.fleetSettings,
            fleetCardNetworks: nextCards,
          };
          const key =
            state.activeCompanyKey ??
            normalizeCompanyPolicyKey(nextSettings.companyName);
          return {
            fleetSettings: nextSettings,
            companyPolicies: key
              ? {
                  ...state.companyPolicies,
                  [key]: buildPolicyFromFleet(key, nextSettings),
                }
              : state.companyPolicies,
          };
        }),

      addFleetDriver: (input) => {
        const drv: FleetDriver = {
          ...input,
          id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        };
        set((state) => ({
          fleetDrivers: [drv, ...state.fleetDrivers],
          activeFleetDriverId: drv.id,
          fleetSettings: {
            ...state.fleetSettings,
            driverId: drv.driverId || drv.name,
            unitNumber: drv.unitNumber,
          },
        }));
        return drv;
      },

      setActiveFleetDriver: (id) =>
        set((state) => {
          const match = state.fleetDrivers.find((d) => d.id === id);
          return {
            activeFleetDriverId: id,
            fleetSettings: match
              ? {
                  ...state.fleetSettings,
                  driverId: match.driverId || match.name,
                  unitNumber: match.unitNumber,
                }
              : state.fleetSettings,
          };
        }),

      removeFleetDriver: (id) =>
        set((state) => ({
          fleetDrivers: state.fleetDrivers.filter((d) => d.id !== id),
          activeFleetDriverId:
            state.activeFleetDriverId === id
              ? (state.fleetDrivers.find((d) => d.id !== id)?.id ?? null)
              : state.activeFleetDriverId,
        })),

      addFleetDispatch: (input) => {
        const disp: FleetDispatchAssignment = {
          ...input,
          id: `disp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          completed: false,
          createdAt: Date.now(),
        };
        set((state) => ({ dispatches: [disp, ...state.dispatches] }));
        return disp;
      },

      toggleDispatchCompleted: (id) =>
        set((state) => ({
          dispatches: state.dispatches.map((d) =>
            d.id === id ? { ...d, completed: !d.completed } : d,
          ),
        })),

      deleteFleetDispatch: (id) =>
        set((state) => ({
          dispatches: state.dispatches.filter((d) => d.id !== id),
        })),

      resetFleetSettings: () =>
        set({
          fleetSettings: DEFAULT_FLEET_SETTINGS,
          activeCompanyKey: null,
        }),
    }),
    {
      name: 'community-fleet-settings',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        fleetSettings: state.fleetSettings,
        activeCompanyKey: state.activeCompanyKey,
        companyPolicies: state.companyPolicies,
        fleetDrivers: state.fleetDrivers,
        activeFleetDriverId: state.activeFleetDriverId,
        dispatches: state.dispatches,
      }),
    },
  ),
);
