import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  convertMphToDisplay,
  getSpeedUnitLabel,
} from '../services/unitService';
import { AppTheme } from '../theme/theme';
import { DistanceUnitMode } from '../types/models';

interface SpeedLimitHUDProps {
  currentSpeedMph: number;
  truckSpeedLimitMph: number | null;
  governedSpeedMph?: number | null;
  unitMode?: DistanceUnitMode;
  garminStyle?: boolean;
  theme: AppTheme;
}

export default function SpeedLimitHUD({
  currentSpeedMph,
  truckSpeedLimitMph,
  governedSpeedMph = null,
  unitMode = 'US',
  garminStyle = false,
  theme,
}: SpeedLimitHUDProps) {
  const isOverPosted =
    truckSpeedLimitMph !== null && currentSpeedMph > truckSpeedLimitMph;
  const isOverGoverned =
    governedSpeedMph !== null && currentSpeedMph > governedSpeedMph;
  const isOverLimit = isOverPosted || isOverGoverned;

  const displaySpeed = convertMphToDisplay(currentSpeedMph, unitMode);
  const displayLimit =
    truckSpeedLimitMph !== null ? convertMphToDisplay(truckSpeedLimitMph, unitMode) : null;
  const displayGov =
    governedSpeedMph !== null ? convertMphToDisplay(governedSpeedMph, unitMode) : null;
  const unitLabel = getSpeedUnitLabel(unitMode);

  return (
    <View
      style={[
        styles.container,
        garminStyle && {
          borderRadius: 16,
          paddingHorizontal: 10,
          paddingVertical: 6,
          gap: 8,
        },
        {
          backgroundColor: isOverLimit ? theme.danger : theme.surface,
          borderColor: isOverLimit ? '#FCA5A5' : theme.border,
        },
      ]}
      accessibilityLabel={`Current speed ${displaySpeed} ${unitLabel}, truck limit ${displayLimit ?? 'unknown'}`}
    >
      <View
        style={[
          styles.limitSign,
          {
            backgroundColor: '#FFFFFF',
            borderColor: isOverLimit ? '#DC2626' : '#0F172A',
          },
        ]}
      >
        <Text style={styles.limitHeader}>LIMIT</Text>
        <Text style={styles.limitValue}>
          {displayLimit !== null ? displayLimit : '--'}
        </Text>
      </View>

      <View style={styles.speedBlock}>
        <Text
          style={[
            styles.speedValue,
            garminStyle && { fontSize: 24, lineHeight: 26 },
            { color: isOverLimit ? '#FFFFFF' : theme.text },
          ]}
        >
          {displaySpeed}
        </Text>
        <Text
          style={[
            styles.speedUnit,
            { color: isOverLimit ? '#FEE2E2' : theme.textMuted },
          ]}
        >
          {garminStyle ? `${unitLabel.toLowerCase()} · Speed` : unitLabel}
        </Text>
      </View>

      {displayGov !== null && (
        <View
          style={{
            backgroundColor: isOverGoverned ? '#DC2626' : '#4F46E5',
            borderRadius: 10,
            paddingHorizontal: 7,
            paddingVertical: 4,
            alignItems: 'center',
          }}
        >
          <Text style={{ fontSize: 8, fontWeight: '900', color: '#E0E7FF' }}>
            GOV
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '900', color: '#FFFFFF', lineHeight: 15 }}>
            {displayGov}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  speedBlock: {
    alignItems: 'center',
    minWidth: 44,
  },
  speedValue: {
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 32,
  },
  speedUnit: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  limitSign: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderRadius: 24,
    width: 46,
    height: 46,
  },
  limitHeader: {
    fontSize: 7,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 8,
  },
  limitValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 20,
  },
});
