import { LatLng } from '../types/models';

export const OPENFREEMAP_STYLE_NIGHT = 'https://tiles.openfreemap.org/styles/dark';
export const OPENFREEMAP_STYLE_DAY = 'https://tiles.openfreemap.org/styles/bright';

export function isNativeMapLibreAvailable(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      TurboModuleRegistry?: { get?: (name: string) => unknown };
    };
    return (
      typeof rn?.TurboModuleRegistry?.get === 'function' &&
      rn.TurboModuleRegistry.get('MLRNOfflineModule') != null
    );
  } catch {
    return false;
  }
}

function milesToBounds(
  center: LatLng,
  radiusMiles: number,
): [number, number, number, number] {
  const latDelta = radiusMiles / 69.0;
  const lngDelta =
    radiusMiles / Math.max(10, 69.172 * Math.cos((center.latitude * Math.PI) / 180));
  return [
    center.longitude - lngDelta, // west
    center.latitude - latDelta, // south
    center.longitude + lngDelta, // east
    center.latitude + latDelta, // north
  ];
}

export async function downloadNativeOfflineTilePack(
  zoneName: string,
  center: LatLng,
  radiusMiles: number,
  onProgress?: (pct: number) => void,
): Promise<{ packId?: string; tilesReady: boolean }> {
  if (!isNativeMapLibreAvailable()) {
    return { tilesReady: false };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const maplibre = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
    const OfflineManager = maplibre.OfflineManager;
    const bounds = milesToBounds(center, Math.min(radiusMiles, 25));

    return await new Promise<{ packId?: string; tilesReady: boolean }>((resolve) => {
      let settled = false;
      const finish = (res: { packId?: string; tilesReady: boolean }) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeoutId);
          resolve(res);
        }
      };

      const timeoutId = setTimeout(() => {
        finish({ tilesReady: false });
      }, 45_000);

      void OfflineManager.createPack(
        {
          mapStyle: OPENFREEMAP_STYLE_NIGHT,
          bounds,
          minZoom: 11,
          maxZoom: 15,
          metadata: { zoneName },
        },
        (pack, status) => {
          const pct = Math.round(status.percentage ?? 0);
          onProgress?.(pct);
          if (status.state === 'complete' || pct >= 100) {
            finish({ packId: pack.id, tilesReady: true });
          }
        },
        (_pack, _err) => {
          finish({ tilesReady: false });
        },
      )
        .then((pack) => {
          void pack.status().then((st) => {
            if (st?.state === 'complete') {
              finish({ packId: pack.id, tilesReady: true });
            }
          });
        })
        .catch(() => {
          finish({ tilesReady: false });
        });
    });
  } catch {
    return { tilesReady: false };
  }
}

export async function deleteNativeOfflineTilePack(packId?: string): Promise<void> {
  if (!packId || !isNativeMapLibreAvailable()) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const maplibre = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
    await maplibre.OfflineManager.deletePack(packId);
  } catch {
    // Ignore cleanup errors
  }
}
