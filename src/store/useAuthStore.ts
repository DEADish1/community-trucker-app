import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './storage';
import { useFleetStore } from './useFleetStore';
import { SubscriptionTier, useSubscriptionStore } from './useSubscriptionStore';

export type AccountSession =
  | {
      mode: 'USER';
      accountId: string;
      emailOrHandle: string;
      displayName: string;
      signedInAt: number;
    }
  | {
      mode: 'ADMIN';
      accountId: string;
      emailOrHandle: string;
      displayName: string;
      signedInAt: number;
      isTempAdmin?: boolean;
      tempExpiresAt?: number;
    }
  | {
      mode: 'FLEET_TRUCK';
      fleetCode: string;
      companyName: string;
      truckNumber: string;
      signedInAt: number;
    };

export interface RegisteredUserAccount {
  id: string;
  emailOrHandle: string;
  displayName: string;
  password: string;
  createdAt: number;
}

export interface RegisteredFleetAccount {
  fleetCode: string;
  companyName: string;
  pin: string;
  createdAt: number;
}

export interface TempAdminCredential {
  id: string;
  username: string;
  password: string;
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

export function normalizeTruckNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeFleetCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export const SEED_ADMIN_CREDENTIALS = {
  emailOrHandle: 'admin',
  password: 'admin2026',
  displayName: 'App Owner / Admin',
} as const;

export const INITIAL_TEMP_ADMIN: TempAdminCredential = {
  id: 'tmp-admin-seed-1',
  username: 'tempadmin',
  password: 'temp-9421',
  createdAt: 1797465600000, // 2026-12-16T19:00:00Z
  expiresAt: 1798675200000, // 2026-12-30T19:00:00Z (14-day QA pass)
  revoked: false,
};

interface AuthState {
  session: AccountSession | null;
  registeredUsers: Record<string, RegisteredUserAccount>;
  registeredFleets: Record<string, RegisteredFleetAccount>;
  savedPersonalTier: Exclude<SubscriptionTier, 'FLEET_PRO'>;
  adminPassword: string;
  tempAdminLogins: TempAdminCredential[];
  registerUserAccount: (input: {
    emailOrHandle: string;
    displayName?: string;
    password: string;
  }) => AuthActionResult;
  signInUserAccount: (input: {
    emailOrHandle: string;
    password: string;
  }) => AuthActionResult;
  signInAdminAccount: (input: {
    username: string;
    password: string;
    now?: number;
  }) => AuthActionResult;
  createTempAdminLogin: (
    durationHours: number,
    now?: number,
  ) => TempAdminCredential | null;
  revokeTempAdminLogin: (id: string) => void;
  pruneOrCheckAdminSession: (now?: number) => boolean;
  updateAdminPassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => AuthActionResult;
  signInFleetTruck: (input: {
    fleetCode?: string;
    truckNumber: string;
    pin?: string;
    userId?: string;
    companyName?: string;
  }) => AuthActionResult;
  switchFleetTruckNumber: (truckNumber: string) => AuthActionResult;
  signOut: () => void;
}

// Temporary testing fleet so testers can sign in with just User ID + Truck #.
// Switch back to required company-specific Fleet Code + PIN after testing.
export const TEST_FLEET_CODE = 'TEST-FLEET';

const SEED_FLEET: RegisteredFleetAccount = {
  fleetCode: 'ACME-FLEET',
  companyName: 'Acme Logistics',
  pin: '1234',
  createdAt: 1700000000000,
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      session: null,
      registeredUsers: {},
      registeredFleets: {
        [SEED_FLEET.fleetCode]: SEED_FLEET,
      },
      savedPersonalTier: 'FREE',
      adminPassword: SEED_ADMIN_CREDENTIALS.password,
      tempAdminLogins: [INITIAL_TEMP_ADMIN],

      registerUserAccount: ({ emailOrHandle, displayName, password }) => {
        const cleanHandle = emailOrHandle.trim().toLowerCase();
        const cleanPass = password.trim();
        if (cleanHandle === SEED_ADMIN_CREDENTIALS.emailOrHandle) {
          return { ok: false, error: 'Reserved username. Sign in via Settings -> Admin Controls.' };
        }
        if (cleanHandle.length < 3) {
          return { ok: false, error: 'Enter a valid email or driver handle (3+ chars).' };
        }
        if (cleanPass.length < 4) {
          return { ok: false, error: 'Password must be at least 4 characters.' };
        }
        if (get().registeredUsers[cleanHandle]) {
          return { ok: false, error: 'An account with that email/handle already exists. Sign in instead.' };
        }

        const user: RegisteredUserAccount = {
          id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          emailOrHandle: cleanHandle,
          displayName: displayName?.trim() || emailOrHandle.trim(),
          password: cleanPass,
          createdAt: Date.now(),
        };

        const currentSub = useSubscriptionStore.getState().tier;
        const personalTier: Exclude<SubscriptionTier, 'FLEET_PRO'> =
          currentSub === 'PRO_DRIVER' ? 'PRO_DRIVER' : get().savedPersonalTier;

        if (get().session?.mode === 'FLEET_TRUCK') {
          useFleetStore.getState().updateFleetSettings({ fleetEnabled: false });
          useSubscriptionStore.getState().setPlanTier(personalTier);
        }

        set((state) => ({
          registeredUsers: {
            ...state.registeredUsers,
            [cleanHandle]: user,
          },
          session: {
            mode: 'USER',
            accountId: user.id,
            emailOrHandle: user.emailOrHandle,
            displayName: user.displayName,
            signedInAt: Date.now(),
          },
          savedPersonalTier: personalTier,
        }));
        return { ok: true };
      },

      signInUserAccount: ({ emailOrHandle, password }) => {
        const cleanHandle = emailOrHandle.trim().toLowerCase();
        const cleanPass = password.trim();
        const isTempName = get().tempAdminLogins.some(
          (t) => t.username.toLowerCase() === cleanHandle,
        );
        if (cleanHandle === SEED_ADMIN_CREDENTIALS.emailOrHandle || isTempName) {
          return { ok: false, error: 'Admin sign-in is located in Settings → Admin Controls.' };
        }
        const found = get().registeredUsers[cleanHandle];
        if (!found) {
          return { ok: false, error: 'User account not found. Create an account first or use Fleet + Truck # sign-in.' };
        }
        if (found.password !== cleanPass) {
          return { ok: false, error: 'Incorrect password for user account.' };
        }

        const personalTier = get().savedPersonalTier;
        if (get().session?.mode === 'FLEET_TRUCK' || get().session?.mode === 'ADMIN') {
          useFleetStore.getState().updateFleetSettings({ fleetEnabled: false });
        }
        useSubscriptionStore.getState().setPlanTier(personalTier);

        set({
          session: {
            mode: 'USER',
            accountId: found.id,
            emailOrHandle: found.emailOrHandle,
            displayName: found.displayName,
            signedInAt: Date.now(),
          },
        });
        return { ok: true };
      },

      signInAdminAccount: ({ username, password, now = Date.now() }) => {
        const cleanUser = username.trim().toLowerCase();
        const cleanPass = password.trim();

        const isOwnerAdmin =
          cleanUser === SEED_ADMIN_CREDENTIALS.emailOrHandle &&
          Boolean(cleanPass) &&
          cleanPass === get().adminPassword;

        const tempMatch = !isOwnerAdmin
          ? get().tempAdminLogins.find(
              (t) =>
                !t.revoked &&
                t.username.toLowerCase() === cleanUser &&
                t.password === cleanPass,
            )
          : undefined;

        if (tempMatch && now >= tempMatch.expiresAt) {
          return { ok: false, error: 'Temporary Admin login has expired.' };
        }
        if (!isOwnerAdmin && !tempMatch) {
          return { ok: false, error: 'Invalid Admin username or password.' };
        }

        const currentTier = useSubscriptionStore.getState().tier;
        const savedPersonalTier: Exclude<SubscriptionTier, 'FLEET_PRO'> =
          currentTier === 'FLEET_PRO' ? get().savedPersonalTier : currentTier;

        useFleetStore.getState().updateFleetSettings({
          fleetEnabled: true,
          companyName: tempMatch ? 'Temp Admin QA Fleet' : 'Admin QA Fleet',
          unitNumber: 'ADMIN-01',
          driverId: tempMatch ? 'Temp Admin' : 'Admin',
        });
        useSubscriptionStore.getState().setPlanTier('FLEET_PRO');

        set({
          savedPersonalTier,
          session: tempMatch
            ? {
                mode: 'ADMIN',
                accountId: tempMatch.id,
                emailOrHandle: tempMatch.username,
                displayName: `Temp Admin (${tempMatch.username})`,
                signedInAt: now,
                isTempAdmin: true,
                tempExpiresAt: tempMatch.expiresAt,
              }
            : {
                mode: 'ADMIN',
                accountId: 'admin-owner-1',
                emailOrHandle: SEED_ADMIN_CREDENTIALS.emailOrHandle,
                displayName: SEED_ADMIN_CREDENTIALS.displayName,
                signedInAt: now,
              },
        });
        return { ok: true };
      },

      createTempAdminLogin: (durationHours, now = Date.now()) => {
        const current = get().session;
        if (!current || current.mode !== 'ADMIN' || current.isTempAdmin) {
          return null;
        }
        const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
        const passcode = `QA-${Math.floor(1000 + Math.random() * 9000)}`;
        const tempCred: TempAdminCredential = {
          id: `tmp-${now}-${suffix}`,
          username: `temp-${suffix.toLowerCase()}`,
          password: passcode,
          createdAt: now,
          expiresAt: now + Math.max(1, durationHours) * 60 * 60 * 1000,
          revoked: false,
        };
        set((state) => ({
          tempAdminLogins: [tempCred, ...state.tempAdminLogins.filter((t) => !t.revoked && t.expiresAt > now)].slice(0, 12),
        }));
        return tempCred;
      },

      revokeTempAdminLogin: (id) =>
        set((state) => ({
          tempAdminLogins: state.tempAdminLogins.map((t) =>
            t.id === id ? { ...t, revoked: true } : t,
          ),
        })),

      pruneOrCheckAdminSession: (now = Date.now()) => {
        const current = get().session;
        if (!current || current.mode !== 'ADMIN') return false;
        if (current.isTempAdmin && typeof current.tempExpiresAt === 'number') {
          const matchingCred = get().tempAdminLogins.find(
            (t) => t.id === current.accountId,
          );
          if (now >= current.tempExpiresAt || matchingCred?.revoked) {
            get().signOut();
            return false;
          }
        }
        return true;
      },

      updateAdminPassword: ({ currentPassword, newPassword }) => {
        const current = get().session;
        if (!current || current.mode !== 'ADMIN' || current.isTempAdmin) {
          return { ok: false, error: 'Permanent Owner Admin sign-in required.' };
        }
        if (currentPassword.trim() !== get().adminPassword) {
          return { ok: false, error: 'Current Admin password is incorrect.' };
        }
        const nextPass = newPassword.trim();
        if (nextPass.length < 6) {
          return { ok: false, error: 'New Admin password must be at least 6 characters.' };
        }
        set({ adminPassword: nextPass });
        return { ok: true };
      },

      signInFleetTruck: ({ fleetCode, truckNumber, pin, userId, companyName }) => {
        const cleanUserId = (userId ?? '').trim();
        const rawCode = (fleetCode ?? '').trim();
        // During testing, allow signing in with User ID + Truck # into TEST-FLEET without a company code/PIN
        const usingTestFleet = !rawCode && Boolean(cleanUserId);
        const cleanCode = usingTestFleet
          ? TEST_FLEET_CODE
          : normalizeFleetCode(rawCode);
        const cleanTruck = normalizeTruckNumber(truckNumber);
        const cleanPin = (pin ?? '').trim();

        if (!usingTestFleet && cleanCode.length < 2) {
          return { ok: false, error: 'Enter a User ID (for testing) or your Fleet Account Code.' };
        }
        if (cleanTruck.length < 1) {
          return { ok: false, error: 'Enter the Truck Number for this rig (e.g. T-408).' };
        }
        if (!usingTestFleet && cleanPin.length < 4) {
          return { ok: false, error: 'Fleet PIN must be at least 4 characters.' };
        }

        const existingFleet = get().registeredFleets[cleanCode];
        if (!usingTestFleet && existingFleet && existingFleet.pin !== cleanPin) {
          return { ok: false, error: `Incorrect Fleet PIN for ${cleanCode}.` };
        }

        const fleetRecord: RegisteredFleetAccount = existingFleet ?? {
          fleetCode: cleanCode,
          companyName: usingTestFleet
            ? 'Testing Fleet'
            : companyName?.trim() || cleanCode,
          pin: usingTestFleet ? 'TEST' : cleanPin,
          createdAt: Date.now(),
        };

        const currentTier = useSubscriptionStore.getState().tier;
        const savedPersonalTier: Exclude<SubscriptionTier, 'FLEET_PRO'> =
          currentTier === 'FLEET_PRO' ? get().savedPersonalTier : currentTier;

        // Load company-specific fleet policy & bind truck unit without needing a personal user account
        const fleetStore = useFleetStore.getState();
        fleetStore.applyCompanyPolicy({
          companyKey: fleetRecord.fleetCode,
          companyName: fleetRecord.companyName,
        });
        fleetStore.updateFleetSettings({
          fleetEnabled: true,
          companyName: fleetRecord.companyName,
          unitNumber: cleanTruck,
          driverId: cleanUserId || `Truck ${cleanTruck}`,
        });
        useSubscriptionStore.getState().setPlanTier('FLEET_PRO');

        set((state) => ({
          savedPersonalTier,
          registeredFleets: existingFleet
            ? state.registeredFleets
            : { ...state.registeredFleets, [cleanCode]: fleetRecord },
          session: {
            mode: 'FLEET_TRUCK',
            fleetCode: fleetRecord.fleetCode,
            companyName: fleetRecord.companyName,
            truckNumber: cleanTruck,
            signedInAt: Date.now(),
          },
        }));
        return { ok: true };
      },

      switchFleetTruckNumber: (truckNumber) => {
        const cleanTruck = normalizeTruckNumber(truckNumber);
        const current = get().session;
        if (!current || current.mode !== 'FLEET_TRUCK') {
          return { ok: false, error: 'Not currently signed into a Fleet Truck session.' };
        }
        if (cleanTruck.length < 1) {
          return { ok: false, error: 'Enter a valid Truck Number.' };
        }
        useFleetStore.getState().updateFleetSettings({
          unitNumber: cleanTruck,
          driverId: `Truck ${cleanTruck}`,
        });
        set({
          session: {
            ...current,
            truckNumber: cleanTruck,
            signedInAt: Date.now(),
          },
        });
        return { ok: true };
      },

      signOut: () => {
        const current = get().session;
        if (current?.mode === 'FLEET_TRUCK' || current?.mode === 'ADMIN') {
          useFleetStore.getState().updateFleetSettings({ fleetEnabled: false });
          useSubscriptionStore.getState().setPlanTier(get().savedPersonalTier);
        }
        set({ session: null });
      },
    }),
    {
      name: 'community-auth-v1',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState as Partial<AuthState>) ?? {};
        const existingTemps = Array.isArray(persisted.tempAdminLogins)
          ? persisted.tempAdminLogins
          : [];
        const existingSeedIdx = existingTemps.findIndex(
          (t) => t.id === INITIAL_TEMP_ADMIN.id,
        );
        const normalizedTemps =
          existingSeedIdx === -1
            ? [INITIAL_TEMP_ADMIN, ...existingTemps]
            : existingTemps.map((t) =>
                t.id === INITIAL_TEMP_ADMIN.id &&
                !t.revoked &&
                t.expiresAt < INITIAL_TEMP_ADMIN.expiresAt
                  ? INITIAL_TEMP_ADMIN
                  : t,
              );
        return {
          ...currentState,
          ...persisted,
          adminPassword: persisted.adminPassword || currentState.adminPassword,
          tempAdminLogins: normalizedTemps,
        };
      },
      partialize: (state) => ({
        session: state.session,
        registeredUsers: state.registeredUsers,
        registeredFleets: state.registeredFleets,
        savedPersonalTier: state.savedPersonalTier,
        adminPassword: state.adminPassword,
        tempAdminLogins: state.tempAdminLogins,
      }),
    },
  ),
);
