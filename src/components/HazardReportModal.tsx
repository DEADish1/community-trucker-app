import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppTheme } from '../theme/theme';
import { HazardType } from '../types/models';

interface HazardOption {
  type: HazardType;
  label: string;
  icon: React.ComponentProps<typeof Icon>['name'];
}

const HAZARD_OPTIONS: HazardOption[] = [
  { type: 'TRAFFIC', label: 'Traffic Jam', icon: 'traffic-light-outline' },
  { type: 'SPEED_TRAP', label: 'Speed Trap', icon: 'car-emergency' },
  { type: 'DEBRIS', label: 'Debris / Gator', icon: 'alert-outline' },
  { type: 'WEATHER', label: 'Bad Weather', icon: 'weather-pouring' },
  { type: 'WEIGH_STATION_OPEN', label: 'Scales Open', icon: 'scale-balance' },
  { type: 'WEIGH_STATION_CLOSED', label: 'Scales Closed', icon: 'check-circle-outline' },
  { type: 'PARKING_FULL', label: 'Parking Full', icon: 'parking' },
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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>Report a hazard</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Choose a hazard to report it at your location. Reports expire after two hours.
          </Text>

          <ScrollView
            style={{ maxHeight: 410, flexShrink: 1 }}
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
                    borderColor: theme.border,
                  },
                ]}
              >
                <Icon name={opt.icon} size={30} color={theme.link} />
                <Text style={[styles.tileLabel, { color: theme.text }]}>{opt.label}</Text>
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
                    borderColor: theme.border,
                  },
                ]}
              >
                <Icon name="road-variant" size={30} color={theme.link} />
                <Text style={[styles.tileLabel, { color: theme.text }]}>Bad Truck Road</Text>
              </Pressable>
            )}
          </ScrollView>

          <Pressable
            onPress={onClose}
            style={[
              styles.cancelBtn,
              { backgroundColor: theme.primary, borderColor: theme.primary },
            ]}
          >
            <Text style={[styles.cancelText, { color: theme.primaryText }]}>Cancel</Text>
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
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  card: {
    maxHeight: '92%',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1,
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    gap: 4,
  },
  tileLabel: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  cancelBtn: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
