import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { convertMphToDisplay, getSpeedUnitLabel } from '../services/unitService';
import { palette as p } from '../theme/theme';
import { DistanceUnitMode } from '../types/models';

interface SpeedLimitHUDProps {
  currentSpeedMph: number;
  truckSpeedLimitMph: number | null;
  governedSpeedMph?: number | null;
  unitMode: DistanceUnitMode;
}

export default function SpeedLimitHUD({
  currentSpeedMph,
  truckSpeedLimitMph,
  governedSpeedMph,
  unitMode,
}: SpeedLimitHUDProps) {
  const over =
    (truckSpeedLimitMph != null && currentSpeedMph > truckSpeedLimitMph) ||
    (governedSpeedMph != null && currentSpeedMph > governedSpeedMph);
  const speed = convertMphToDisplay(currentSpeedMph, unitMode);
  const limit =
    truckSpeedLimitMph == null ? null : convertMphToDisplay(truckSpeedLimitMph, unitMode);
  const unit = getSpeedUnitLabel(unitMode);
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Speed ${speed} ${unit}, limit ${limit ?? 'unknown'}`}
    >
      <View style={[styles.speed, over && { backgroundColor: p.hazard }]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.number}>
          {speed}
        </Text>
        <Text maxFontSizeMultiplier={1.15} style={styles.unit}>
          {unit}
        </Text>
      </View>
      <View style={styles.sign}>
        <View style={styles.frame}>
          <Text maxFontSizeMultiplier={1.1} style={styles.caption}>
            LIMIT
          </Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.limit}>
            {limit ?? '–'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  speed: { alignItems: 'center', width: 60, borderRadius: 10 },
  number: { fontSize: 48, lineHeight: 51, fontWeight: '900', color: p.ivory, letterSpacing: -2 },
  unit: { fontSize: 14, fontWeight: '900', letterSpacing: 0.8, color: p.ivory },
  sign: { backgroundColor: p.ivory, borderRadius: 8, width: 54, padding: 2 },
  frame: {
    borderWidth: 2,
    borderRadius: 7,
    borderColor: p.charcoal,
    alignItems: 'center',
    padding: 2,
  },
  caption: { fontSize: 12, fontWeight: '900', color: p.charcoal },
  limit: { fontSize: 31, fontWeight: '900', color: p.charcoal, lineHeight: 33, letterSpacing: -1 },
});
