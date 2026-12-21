import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import { computeBearingDegrees, haversineMiles } from '../services/routingService';
import { useAppStore } from '../store/useAppStore';
import {
  isServiceInFleetNetwork,
  useFleetStore,
} from '../store/useFleetStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { getTheme } from '../theme/theme';
import { ServiceTier, TruckService } from '../types/models';

interface ServicesScreenProps {
  onClose?: () => void;
}

const TIER_TABS: { key: ServiceTier | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'FREE_BASIC', label: '🆓 Free Basic' },
  { key: 'FLEET', label: '🏢 Fleet' },
  { key: 'PAID', label: '💲 Paid' },
];

function getTierColor(tier: ServiceTier): string {
  switch (tier) {
    case 'FREE_BASIC':
      return '#0D9488';
    case 'FLEET':
      return '#6366F1';
    case 'PAID':
      return '#9333EA';
  }
}

function getCompassDirection(bearingDeg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((bearingDeg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

function formatServiceNotes(svc: TruckService): string {
  if (
    !svc.notes ||
    svc.notes === 'Mapped public rest area / truck parking from OpenStreetMap.'
  ) {
    return 'No street address or amenities listed on OpenStreetMap yet.';
  }
  return svc.notes;
}

export default function ServicesScreen({ onClose }: ServicesScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const services = useAppStore((s) => s.services);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const tierFilter = useAppStore((s) => s.serviceTierFilter);
  const setTierFilter = useAppStore((s) => s.setServiceTierFilter);
  const routeStops = useAppStore((s) => s.routeStops);
  const addRouteStop = useAppStore((s) => s.addRouteStop);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const setDestination = useAppStore((s) => s.setDestination);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');
  const canFleet = hasFeatureAccess(subscriptionTier, 'FLEET_MANAGEMENT');
  const canPaid = hasFeatureAccess(subscriptionTier, 'COMMERCIAL_TOOLS');
  const [searchQuery, setSearchQuery] = useState('');
  const [paywallFeature, setPaywallFeature] = useState<PaidFeatureKey | null>(null);

  const visibleServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = services
      .filter((s) => {
        if (s.tier === 'FLEET' && !canFleet) return false;
        if (s.tier === 'PAID' && !canPaid) return false;
        if (tierFilter !== 'ALL' && s.tier !== tierFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q) ||
          s.priceLabel.toLowerCase().includes(q) ||
          (s.fleetNetworks?.some((n) => n.toLowerCase().includes(q)) ?? false)
        );
      })
      .map((svc) => {
        const coord = { latitude: svc.latitude, longitude: svc.longitude };
        const distanceMiles = haversineMiles(lastGpsLocation, coord);
        const direction = getCompassDirection(
          computeBearingDegrees(lastGpsLocation, coord),
        );
        return { svc, distanceMiles, direction };
      });
    return filtered.sort((a, b) => {
      if (fleetSettings.fleetEnabled) {
        const aMatch = isServiceInFleetNetwork(a.svc, fleetSettings) ? 1 : 0;
        const bMatch = isServiceInFleetNetwork(b.svc, fleetSettings) ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
      }
      return a.distanceMiles - b.distanceMiles;
    });
  }, [services, tierFilter, searchQuery, fleetSettings, canFleet, canPaid, lastGpsLocation]);

  const handleAddStop = (svc: TruckService) => {
    if (!canMultiStop) {
      setPaywallFeature('MULTI_STOP_ROUTING');
      return;
    }
    addRouteStop({
      id: svc.id,
      label: svc.name,
      latitude: svc.latitude,
      longitude: svc.longitude,
      kind: 'SERVICE',
    });
  };

  const handleRouteDirect = (svc: TruckService) => {
    setRouteStops([]);
    setDestination({
      label: svc.name,
      coordinate: { latitude: svc.latitude, longitude: svc.longitude },
    });
    onClose?.();
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Truck Services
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

        <View style={styles.searchWrap}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search repair shops, truck wash, scales, Comdata, EFS..."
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
        </View>

        <View style={styles.tabsRow}>
          {TIER_TABS.map((tab) => {
            const active = tierFilter === tab.key;
            const lockedTab =
              (tab.key === 'FLEET' && !canFleet) ||
              (tab.key === 'PAID' && !canPaid);
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  if (tab.key === 'FLEET' && !canFleet) {
                    setPaywallFeature('FLEET_MANAGEMENT');
                    return;
                  }
                  if (tab.key === 'PAID' && !canPaid) {
                    setPaywallFeature('COMMERCIAL_TOOLS');
                    return;
                  }
                  setTierFilter(tab.key);
                }}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : theme.text,
                    fontWeight: '800',
                    fontSize: 12,
                  }}
                >
                  {tab.label}
                  {lockedTab ? ' 🔒' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {visibleServices.length === 0 && (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No truck services found nearby
              </Text>
              <Text style={[styles.notes, { color: theme.textMuted }]}>
                Try switching filter tabs or panning the map to load more OpenStreetMap locations.
              </Text>
            </View>
          )}
          {visibleServices.map(({ svc, distanceMiles, direction }) => {
            const added = routeStops.some((s) => s.id === svc.id);
            const tierColor = getTierColor(svc.tier);
            const matchesFleetCard = isServiceInFleetNetwork(svc, fleetSettings);
            const distLabel =
              distanceMiles < 0.1
                ? 'Here'
                : `${distanceMiles.toFixed(1)} mi ${direction}`;
            return (
              <View
                key={svc.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.surface,
                    borderColor: matchesFleetCard ? '#6366F1' : theme.border,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.eyebrow, { color: tierColor }]}>
                      {svc.tier.replace('_', ' ')} · {svc.category.replace('_', ' ')}
                      {matchesFleetCard ? ' · ✓ FLEET CARD MATCH' : ''}
                    </Text>
                    <Text style={[styles.name, { color: theme.text }]}>
                      {svc.name}
                    </Text>
                  </View>
                  <View style={[styles.priceBadge, { backgroundColor: tierColor }]}>
                    <Text style={styles.priceBadgeText}>{svc.priceLabel}</Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <View
                    style={[
                      styles.metaPill,
                      { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.metaPillText, { color: theme.text }]}>
                      📍 {distLabel}
                    </Text>
                  </View>
                  {svc.open24_7 && (
                    <View
                      style={[
                        styles.metaPill,
                        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                      ]}
                    >
                      <Text style={[styles.metaPillText, { color: theme.success }]}>
                        24/7
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.coordsText, { color: theme.textMuted }]}>
                    {svc.latitude.toFixed(4)}, {svc.longitude.toFixed(4)}
                  </Text>
                </View>

                <Text style={[styles.notes, { color: theme.textMuted }]}>
                  {formatServiceNotes(svc)}
                </Text>

                {svc.fleetNetworks && svc.fleetNetworks.length > 0 && (
                  <Text style={[styles.networks, { color: theme.info }]}>
                    Networks: {svc.fleetNetworks.join(' · ')}
                  </Text>
                )}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => handleRouteDirect(svc)}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: theme.success },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      Route Here (Free)
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleAddStop(svc)}
                    disabled={added}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: added ? theme.success : theme.primary },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      {added ? '✓ Added Stop' : canMultiStop ? '+ Add Stop' : '+ Add Stop 🔒'}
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
  searchWrap: { paddingHorizontal: 16, paddingTop: 12 },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  list: { padding: 16, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1.5, padding: 14, gap: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  name: { fontSize: 17, fontWeight: '800' },
  priceBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  priceBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  notes: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaPillText: { fontSize: 12, fontWeight: '800' },
  coordsText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 18,
    gap: 6,
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  networks: { fontSize: 12, fontWeight: '800' },
  addBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
