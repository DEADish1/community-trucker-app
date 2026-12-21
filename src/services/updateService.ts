import * as Updates from 'expo-updates';
import appConfig from '../../app.json';

export const CURRENT_APP_VERSION: string = appConfig.expo.version ?? '1.1.0';

export type AppUpdateStatus = 'UP_TO_DATE' | 'READY' | 'UNAVAILABLE' | 'ERROR';

export interface AppUpdateResult {
  currentVersion: string;
  status: AppUpdateStatus;
  updateAvailable: boolean;
  updateId?: string;
  checkedAt: number;
  message?: string;
}

/**
 * Compares dotted semantic version strings (e.g. "1.2.0" > "1.1.0").
 * Returns true if `latest` is strictly newer than `current`.
 */
export function isVersionNewer(latest: string, current: string): boolean {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((part) => parseInt(part.replace(/[^0-9]/g, ''), 10) || 0);
  const a = clean(latest);
  const b = clean(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

/**
 * Checks Expo Updates (EAS Update) on cold launch and downloads any newer
 * JavaScript/UI/asset bundle completely inside the app — no browser or GitHub redirect.
 */
export async function checkAndDownloadAppUpdate(): Promise<AppUpdateResult> {
  const checkedAt = Date.now();

  if (!Updates.isEnabled) {
    return {
      currentVersion: CURRENT_APP_VERSION,
      status: 'UNAVAILABLE',
      updateAvailable: false,
      checkedAt,
    };
  }

  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return {
        currentVersion: CURRENT_APP_VERSION,
        status: 'UP_TO_DATE',
        updateAvailable: false,
        checkedAt,
      };
    }

    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      return {
        currentVersion: CURRENT_APP_VERSION,
        status: 'READY',
        updateAvailable: true,
        updateId: fetched.manifest?.id,
        checkedAt,
      };
    }

    return {
      currentVersion: CURRENT_APP_VERSION,
      status: 'UP_TO_DATE',
      updateAvailable: false,
      checkedAt,
    };
  } catch (err) {
    return {
      currentVersion: CURRENT_APP_VERSION,
      status: 'ERROR',
      updateAvailable: false,
      checkedAt,
      message: err instanceof Error ? err.message : 'Unable to check for updates.',
    };
  }
}

/**
 * Reloads the app directly into the already-downloaded in-app update bundle.
 */
export async function applyDownloadedUpdate(): Promise<boolean> {
  if (!Updates.isEnabled) return false;
  try {
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
}
