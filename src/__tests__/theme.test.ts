import assert from 'node:assert/strict';
import test from 'node:test';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { mapStyles } from '../theme/mapStyle';
import { getTheme, palette } from '../theme/theme';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const mode of ['day', 'night'] as const) {
  test(mode + ' theme maintains readable label contrast', () => {
    const theme = getTheme(mode);
    const pairs: [string, string][] = [
      [theme.primaryText, theme.primary],
      [theme.chipActiveText, theme.chipActiveBg],
      [palette.ivory, theme.danger],
      [palette.ivory, theme.success],
      [palette.charcoal, theme.warning],
    ];
    for (const surface of [theme.bg, theme.surface, theme.surfaceElevated]) {
      for (const color of [
        theme.text,
        theme.textMuted,
        theme.link,
        theme.positive,
        theme.negative,
      ]) {
        pairs.push([color, surface]);
      }
    }
    for (const [color, surface] of pairs) {
      const [lo, hi] = [luminance(color), luminance(surface)].sort((a, b) => a - b);
      assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, color + ' on ' + surface);
    }
  });

  test(mode + ' basemap is a valid MapLibre style with the sources used by overlays', () => {
    const style = mapStyles[mode];
    assert.deepEqual(
      validateStyleMin(style).map((error) => error.message),
      [],
    );
    assert.equal(style.sources.openmaptiles.type, 'vector');
    assert.ok(style.layers.some((layer) => layer.id === 'road-lookup'));
  });
}
