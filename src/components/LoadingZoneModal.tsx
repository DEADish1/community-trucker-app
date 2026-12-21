import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { DeliveryLocation, LatLng } from '../types/models';
import { MODAL_TOP_PADDING } from './modalLayout';

interface LoadingZoneModalProps {
  visible: boolean;
  theme: AppTheme;
  currentLocation: LatLng;
  initialLocation?: DeliveryLocation | null;
  defaultLabel?: string;
  onSaved?: (saved: DeliveryLocation) => void;
  onClose: () => void;
}

export default function LoadingZoneModal({
  visible,
  theme,
  currentLocation,
  initialLocation,
  defaultLabel,
  onSaved,
  onClose,
}: LoadingZoneModalProps) {
  const upsertDeliveryLocation = useAppStore((s) => s.upsertDeliveryLocation);

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [dockNumbers, setDockNumbers] = useState('');
  const [lotEntryDirections, setLotEntryDirections] = useState('');
  const [checkInNotes, setCheckInNotes] = useState('');
  const [avgWait, setAvgWait] = useState('45');
  const [overnightParking, setOvernightParking] = useState(false);
  const [entranceCoord, setEntranceCoord] = useState<LatLng>(currentLocation);
  const [dockCoord, setDockCoord] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (initialLocation) {
      setName(initialLocation.name);
      setAddress(initialLocation.address);
      setDockNumbers(initialLocation.dockNumbers ?? '');
      setLotEntryDirections(initialLocation.lotEntryDirections ?? '');
      setCheckInNotes(initialLocation.checkInNotes ?? '');
      setAvgWait(String(initialLocation.avgWaitMinutes ?? 45));
      setOvernightParking(initialLocation.overnightParking);
      setEntranceCoord({
        latitude: initialLocation.truckEntranceLat,
        longitude: initialLocation.truckEntranceLng,
      });
      setDockCoord(
        typeof initialLocation.dockLat === 'number' &&
          typeof initialLocation.dockLng === 'number'
          ? { latitude: initialLocation.dockLat, longitude: initialLocation.dockLng }
          : null,
      );
    } else {
      setName(defaultLabel ?? '');
      setAddress('');
      setDockNumbers('');
      setLotEntryDirections('');
      setCheckInNotes('');
      setAvgWait('45');
      setOvernightParking(false);
      setEntranceCoord(currentLocation);
      setDockCoord(currentLocation);
    }
  }, [visible, initialLocation, defaultLabel, currentLocation]);

  const handleSave = () => {
    Keyboard.dismiss();
    const trimmedName = name.trim() || defaultLabel?.trim() || 'Loading Zone';
    const parsedWait = Math.max(0, Math.round(Number(avgWait.replace(/[^0-9]/g, '')) || 45));

    const saved: DeliveryLocation = {
      id: initialLocation?.id ?? `del-user-${Date.now()}`,
      name: trimmedName,
      address: address.trim() || 'Driver-submitted dock location',
      truckEntranceLat: entranceCoord.latitude,
      truckEntranceLng: entranceCoord.longitude,
      dockLat: dockCoord?.latitude,
      dockLng: dockCoord?.longitude,
      dockNumbers: dockNumbers.trim() || undefined,
      lotEntryDirections: lotEntryDirections.trim() || undefined,
      dockUpdatedAt: Date.now(),
      photos: initialLocation?.photos ?? [],
      overnightParking,
      avgWaitMinutes: parsedWait,
      checkInNotes: checkInNotes.trim() || 'No check-in notes yet.',
    };

    setError(null);
    upsertDeliveryLocation(saved);
    onSaved?.(saved);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            {initialLocation ? 'Edit Loading Zone' : 'Add Loading Zone / Dock'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={onClose}
              style={[styles.headerBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.headerBtnText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              style={[styles.headerBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={[styles.headerBtnText, { color: theme.primaryText }]}>Save</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <Text style={[styles.label, { color: theme.textMuted }]}>Facility / Location Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g., Cold Storage Hub — Receiving"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Address (Optional)</Text>
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="Street, City, State"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          />

          {/* Quick GPS Pin Buttons */}
          <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Mark Exact GPS Pins</Text>
            <View style={styles.row}>
              <Pressable
                onPress={() => setEntranceCoord(currentLocation)}
                style={[styles.pinBtn, { borderColor: theme.primary, backgroundColor: theme.surface }]}
              >
                <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 12 }}>
                  🚛 Set Truck Entrance Here
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                  {entranceCoord.latitude.toFixed(4)}, {entranceCoord.longitude.toFixed(4)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setDockCoord(currentLocation)}
                style={[styles.pinBtn, { borderColor: theme.success, backgroundColor: theme.surface }]}
              >
                <Text style={{ color: theme.success, fontWeight: '800', fontSize: 12 }}>
                  🏭 Mark Dock Spot Here
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10 }}>
                  {dockCoord
                    ? `${dockCoord.latitude.toFixed(4)}, ${dockCoord.longitude.toFixed(4)}`
                    : 'Not pinned yet'}
                </Text>
              </Pressable>
            </View>
          </View>

          <Text style={[styles.label, { color: theme.textMuted }]}>Dock Doors / Bays</Text>
          <TextInput
            value={dockNumbers}
            onChangeText={setDockNumbers}
            placeholder="e.g., Doors 1–12, North side behind building"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>
            Directions When Entering Lot
          </Text>
          <TextInput
            value={lotEntryDirections}
            onChangeText={setLotEntryDirections}
            placeholder="e.g., Use Gate B off Industrial Pkwy, stay right past guard shack, swing wide left to back in..."
            placeholderTextColor={theme.textMuted}
            multiline
            style={[
              styles.input,
              {
                minHeight: 86,
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Check-In Notes</Text>
          <TextInput
            value={checkInNotes}
            onChangeText={setCheckInNotes}
            placeholder="e.g., Guard shack checks BOL & seal, call receiving on CB Ch 14"
            placeholderTextColor={theme.textMuted}
            multiline
            style={[
              styles.input,
              {
                minHeight: 62,
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          />

          <View style={styles.row}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Avg Wait (min)</Text>
              <TextInput
                value={avgWait}
                onChangeText={setAvgWait}
                keyboardType="numeric"
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Overnight Parking?</Text>
              <View style={styles.row}>
                {([true, false] as const).map((val) => {
                  const active = overnightParking === val;
                  return (
                    <Pressable
                      key={String(val)}
                      onPress={() => setOvernightParking(val)}
                      style={[
                        styles.toggleBtn,
                        {
                          backgroundColor: active
                            ? val
                              ? theme.success
                              : theme.danger
                            : theme.surface,
                          borderColor: active
                            ? val
                              ? theme.success
                              : theme.danger
                            : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : theme.text,
                          fontWeight: '800',
                          fontSize: 13,
                        }}
                      >
                        {val ? 'Yes' : 'No'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {error && (
            <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '700' }}>
              {error}
            </Text>
          )}

          <Pressable
            onPress={handleSave}
            style={[styles.saveBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={{ color: theme.primaryText, fontSize: 16, fontWeight: '900' }}>
              {initialLocation ? 'Save Dock Changes' : 'Save Loading Zone'}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: MODAL_TOP_PADDING },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 8,
  },
  title: { fontSize: 18, fontWeight: '900', flex: 1 },
  headerBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  headerBtnText: { fontSize: 14, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 80, gap: 10 },
  label: {
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
  },
  card: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    marginTop: 4,
  },
  row: { flexDirection: 'row', gap: 8 },
  pinBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 10,
    gap: 2,
    alignItems: 'center',
  },
  toggleBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  saveBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
});
