import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import DeliveryPhotoGallery from '../components/DeliveryPhotoGallery';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import { uploadDeliveryPhoto } from '../services/firebaseService';
import { searchLocalDeliveryDocks } from '../services/localPoiService';
import { useAppStore } from '../store/useAppStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { getTheme } from '../theme/theme';
import { DeliveryLocation } from '../types/models';

interface DeliveryDetailScreenProps {
  deliveryId?: string;
  onClose?: () => void;
}

export default function DeliveryDetailScreen({
  deliveryId,
  onClose,
}: DeliveryDetailScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const deliveries = useAppStore((s) => s.deliveries);
  const routeStops = useAppStore((s) => s.routeStops);
  const addRouteStop = useAppStore((s) => s.addRouteStop);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const setDestination = useAppStore((s) => s.setDestination);
  const addDeliveryPhoto = useAppStore((s) => s.addDeliveryPhoto);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');

  const [searchQuery, setSearchQuery] = useState('');
  const [liveDocks, setLiveDocks] = useState<DeliveryLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState<PaidFeatureKey | null>(null);

  useEffect(() => {
    if (deliveryId) return;
    let cancelled = false;
    const q = searchQuery.trim();
    const timer = setTimeout(() => {
      setSearching(true);
      void searchLocalDeliveryDocks(lastGpsLocation, q)
        .then((found) => {
          if (!cancelled) setLiveDocks(found);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, q.length === 0 ? 50 : 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [deliveryId, searchQuery, lastGpsLocation.latitude, lastGpsLocation.longitude]);

  const items: DeliveryLocation[] = useMemo(() => {
    if (deliveryId) return deliveries.filter((d) => d.id === deliveryId);
    const merged = [...liveDocks, ...deliveries];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.address.toLowerCase().includes(q) ||
        d.checkInNotes.toLowerCase().includes(q),
    );
  }, [deliveryId, deliveries, liveDocks, searchQuery]);

  const handleAddPhoto = async (id: string) => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      const localUri = result.assets[0].uri;
      addDeliveryPhoto(id, localUri);
      void uploadDeliveryPhoto(id, localUri)
        .then((remoteUrl) => {
          if (remoteUrl) addDeliveryPhoto(id, remoteUrl);
        })
        .catch(() => {});
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Delivery Locations
          </Text>
          {onClose && (
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
            </Pressable>
          )}
        </View>

        {!deliveryId && (
          <View style={styles.searchWrap}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search warehouses, cold storage, industrial docks..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.searchInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            />
            {searching && (
              <View style={styles.searchingRow}>
                <ActivityIndicator color={theme.info} size="small" />
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
                  Searching local docks & distribution centers...
                </Text>
              </View>
            )}
          </View>
        )}

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {items.map((del) => {
            const added = routeStops.some((s) => s.id === del.id);
            return (
              <View
                key={del.id}
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.name, { color: theme.text }]}>{del.name}</Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  {del.address} · Avg Wait: {del.avgWaitMinutes} min ·{' '}
                  {del.overnightParking ? 'Overnight OK' : 'No Overnight'}
                </Text>
                <Text style={[styles.notes, { color: theme.text }]}>
                  {del.checkInNotes}
                </Text>

                <DeliveryPhotoGallery
                  photos={del.photos}
                  theme={theme}
                  onAddPhoto={() => handleAddPhoto(del.id)}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => {
                      setRouteStops([]);
                      setDestination({
                        label: del.name,
                        coordinate: {
                          latitude: del.truckEntranceLat,
                          longitude: del.truckEntranceLng,
                        },
                      });
                      onClose?.();
                    }}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: theme.success },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      🚛 Route Here (Free)
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (!canMultiStop) {
                        setPaywallFeature('MULTI_STOP_ROUTING');
                        return;
                      }
                      addRouteStop({
                        id: del.id,
                        label: del.name,
                        latitude: del.truckEntranceLat,
                        longitude: del.truckEntranceLng,
                        kind: 'DELIVERY',
                      });
                    }}
                    disabled={added}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: added ? theme.success : theme.primary },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      {added
                        ? '✓ Added Stop'
                        : canMultiStop
                          ? '+ Add Stop'
                          : '+ Add Stop 🔒'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
      <SubscriptionPaywallModal
        visible={paywallFeature !== null}
        lockedFeature={paywallFeature}
        theme={theme}
        onClose={() => setPaywallFeature(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: MODAL_TOP_PADDING },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  title: { fontSize: 21, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  closeText: { fontSize: 15, fontWeight: '800' },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  searchingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  list: { padding: 16, gap: 14, paddingBottom: 44 },
  card: { borderRadius: 16, borderWidth: 1.5, padding: 14, gap: 8 },
  name: { fontSize: 18, fontWeight: '900' },
  meta: { fontSize: 13, fontWeight: '700' },
  notes: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  addBtn: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
