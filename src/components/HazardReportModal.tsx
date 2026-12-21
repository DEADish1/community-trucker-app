import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppTheme } from '../theme/theme';
import { HazardType } from '../types/models';

interface HazardOption {
  type: HazardType;
  label: string;
  icon: string;
  accent: string;
}

const HAZARD_OPTIONS: HazardOption[] = [
  { type: 'TRAFFIC', label: 'Traffic Jam', icon: '🚛', accent: '#EF4444' },
  { type: 'SPEED_TRAP', label: 'Speed Trap', icon: '🚔', accent: '#3B82F6' },
  { type: 'DEBRIS', label: 'Debris / Gator', icon: '⚠️', accent: '#F59E0B' },
  { type: 'WEATHER', label: 'Bad Weather', icon: '🌧️', accent: '#06B6D4' },
  { type: 'WEIGH_STATION_OPEN', label: 'Scales Open', icon: '⚖️', accent: '#DC2626' },
  { type: 'WEIGH_STATION_CLOSED', label: 'Scales Closed', icon: '✅', accent: '#22C55E' },
  { type: 'PARKING_FULL', label: 'Parking Full', icon: '🅿️', accent: '#A855F7' },
];

interface HazardReportModalProps {
  visible: boolean;
  theme: AppTheme;
  onSelectHazard: (type: HazardType) => void;
  onReportBadRoad?: () => void;
  onClose: () => void;
}

export default function HazardReportModal({
  visible,
  theme,
  onSelectHazard,
  onReportBadRoad,
  onClose,
}: HazardReportModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.title, { color: theme.text }]}>
            Report Road Hazard
          </Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            One tap drops a pin at your location (auto-expires in 2 hrs)
          </Text>

          <ScrollView
            style={{ maxHeight: 420 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.grid}
          >
            {HAZARD_OPTIONS.map((opt) => (
              <Pressable
                key={opt.type}
                onPress={() => {
                  onSelectHazard(opt.type);
                  onClose();
                }}
                style={[
                  styles.tile,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: opt.accent,
                  },
                ]}
              >
                <Text style={styles.icon}>{opt.icon}</Text>
                <Text style={[styles.tileLabel, { color: theme.text }]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}

            {onReportBadRoad && (
              <Pressable
                onPress={() => {
                  onClose();
                  onReportBadRoad();
                }}
                style={[
                  styles.tile,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.danger,
                  },
                ]}
              >
                <Text style={styles.icon}>🚫</Text>
                <Text style={[styles.tileLabel, { color: theme.text }]}>
                  Bad Truck Road
                </Text>
              </Pressable>
            )}
          </ScrollView>

          <Pressable
            onPress={onClose}
            style={[styles.cancelBtn, { borderColor: theme.border }]}
          >
            <Text style={[styles.cancelText, { color: theme.text }]}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    borderRadius: 22,
    borderWidth: 2,
    padding: 18,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    marginVertical: 6,
  },
  tile: {
    width: '47%',
    minHeight: 82,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    gap: 4,
  },
  icon: {
    fontSize: 28,
  },
  tileLabel: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  cancelBtn: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
