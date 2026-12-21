import appConfig from '../../app.json';

export const CURRENT_APP_VERSION: string = appConfig.expo.version ?? '1.1.0';

const REMOTE_APP_JSON_URL =
  'https://raw.githubusercontent.com/DEADish1/community-trucker-app/main/app.json';
const GITHUB_RELEASES_PAGE_URL =
  'https://github.com/DEADish1/community-trucker-app/releases';

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  downloadUrl: string;
  checkedAt: number;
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
 * Checks GitHub (`main/app.json`) on cold launch for a newer app version.
 *
 * NOTE: For true silent over-the-air (OTA) JS bundle replacement on iOS/Android,
 * install `expo-updates` and configure EAS Update (`eas init` + `eas update`).
 * Native iOS binary updates still require TestFlight / App Store / Xcode.
 */
export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  const checkedAt = Date.now();
  const base: AppUpdateInfo = {
    currentVersion: CURRENT_APP_VERSION,
    latestVersion: CURRENT_APP_VERSION,
    updateAvailable: false,
    downloadUrl: GITHUB_RELEASES_PAGE_URL,
    checkedAt,
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${REMOTE_APP_JSON_URL}?t=${checkedAt}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) return base;

    const data = (await res.json()) as { expo?: { version?: string } };
    const latestVersion = data?.expo?.version?.trim();
    if (!latestVersion) return base;

    return {
      currentVersion: CURRENT_APP_VERSION,
      latestVersion,
      updateAvailable: isVersionNewer(latestVersion, CURRENT_APP_VERSION),
      downloadUrl: GITHUB_RELEASES_PAGE_URL,
      checkedAt,
    };
  } catch {
    return base;
  }
}
