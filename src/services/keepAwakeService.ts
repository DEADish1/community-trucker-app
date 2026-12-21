const NAV_KEEP_AWAKE_TAG = 'community-trucker-nav';

interface ExpoKeepAwakeNative {
  activate?: (tag: string) => Promise<boolean>;
  deactivate?: (tag: string) => Promise<boolean>;
}

function getKeepAwakeModule(): ExpoKeepAwakeNative | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    return core.requireOptionalNativeModule?.<ExpoKeepAwakeNative>('ExpoKeepAwake') ?? null;
  } catch {
    return null;
  }
}

/**
 * Prevents the device screen from auto-locking while actively navigating a route,
 * and restores the device's normal screen-off timer once navigation ends.
 */
export async function setNavigationKeepAwake(active: boolean): Promise<void> {
  const mod = getKeepAwakeModule();
  if (!mod) return;
  try {
    if (active) {
      await mod.activate?.(NAV_KEEP_AWAKE_TAG);
    } else {
      await mod.deactivate?.(NAV_KEEP_AWAKE_TAG);
    }
  } catch {
    // Ignore keep-awake failures on unsupported platforms/environments
  }
}
