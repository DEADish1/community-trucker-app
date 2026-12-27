import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import CommunityReviewsSection from '../components/CommunityReviewsSection';
import FuelCardReportSection, {
  summarizeFuelCardReports,
} from '../components/FuelCardReportSection';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import {
  fetchRegionalFuelBenchmark,
  formatFuelPrice,
  RegionalFuelBenchmark,
} from '../services/fuelPriceService';
import {
  formatInchesToFeetInches,
  parseHeightToInches,
} from '../services/roadSignService';
import { useAppStore } from '../store/useAppStore';
import {
  isFuelCanopyTooLow,
  isFuelStationInFleetNetwork,
  useFleetStore,
} from '../store/useFleetStore';
import { getReviewSummary, useReviewStore } from '../store/useReviewStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';
import { FuelStation } from '../types/models';

interface FuelStationFinderScreenProps {
  onClose?: () => void;
}

export default function FuelStationFinderScreen({
  onClose,
}: FuelStationFinderScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const fuelStations = useAppStore((s) => s.fuelStations);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const routeStops = useAppStore((s) => s.routeStops);
  const [eiaBenchmark, setEiaBenchmark] = useState<RegionalFuelBenchmark | null>(null);

  useEffect(() => {
    let active = true;
    void fetchRegionalFuelBenchmark(lastGpsLocation).then((result) => {
      if (active && result) setEiaBenchmark(result);
    });
    return () => {
      active = false;
    };
  }, [Math.round(lastGpsLocation.latitude), Math.round(lastGpsLocation.longitude)]);
  const addRouteStop = useAppStore((s) => s.addRouteStop);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const setDestination = useAppStore((s) => s.setDestination);
  const setFuelCanopyHeight = useAppStore((s) => s.setFuelCanopyHeight);
  const confirmFuelCanopyHeight = useAppStore((s) => s.confirmFuelCanopyHeight);
  const reviews = useReviewStore((s) => s.reviews);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');
  const canFleetFilter = hasFeatureAccess(subscriptionTier, 'FLEET_MANAGEMENT');
  const canCommercialCards = hasFeatureAccess(subscriptionTier, 'COMMERCIAL_TOOLS');
  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const [searchQuery, setSearchQuery] = useState('');
  const [onlyOpenParking, setOnlyOpenParking] = useState(false);
  const [onlyFleetNetwork, setOnlyFleetNetwork] = useState(
    fleetSettings.fleetEnabled && fleetSettings.requireFuelNetworkMatch,
  );
  const [sortRecommended, setSortRecommended] = useState(true);
  const [expandedReviewsId, setExpandedReviewsId] = useState<string | null>(null);
  const [expandedCardsId, setExpandedCardsId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [heightText, setHeightText] = useState(`13'6"`);
  const [paywallFeature, setPaywallFeature] = useState<PaidFeatureKey | null>(null);

  const sortedStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = fuelStations.filter((f) => {
      if (onlyOpenParking && f.parkingStatus !== 'OPEN') return false;
      if (
        onlyFleetNetwork &&
        fleetSettings.fleetEnabled &&
        !isFuelStationInFleetNetwork(f, fleetSettings)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.brand.toLowerCase().includes(q) ||
        f.amenities.some((a) => a.toLowerCase().includes(q))
      );
    });
    return [...filtered].sort((a, b) => {
      if (fleetSettings.fleetEnabled && fleetSettings.requireFuelNetworkMatch) {
        const aInNet = isFuelStationInFleetNetwork(a, fleetSettings) ? 1 : 0;
        const bInNet = isFuelStationInFleetNetwork(b, fleetSettings) ? 1 : 0;
        if (bInNet !== aInNet) return bInNet - aInNet;
      }
      if (sortRecommended) {
        const ra = getReviewSummary(a.id, reviews);
        const rb = getReviewSummary(b.id, reviews);
        if (rb.recommendCount !== ra.recommendCount) {
          return rb.recommendCount - ra.recommendCount;
        }
        if ((rb.avgRating ?? b.truckerRating) !== (ra.avgRating ?? a.truckerRating)) {
          return (rb.avgRating ?? b.truckerRating) - (ra.avgRating ?? a.truckerRating);
        }
      }
      const aHasPrice = a.dieselPriceCash > 0 ? 1 : 0;
      const bHasPrice = b.dieselPriceCash > 0 ? 1 : 0;
      if (bHasPrice !== aHasPrice) return bHasPrice - aHasPrice;
      return a.dieselPriceCash - b.dieselPriceCash;
    });
  }, [fuelStations, onlyOpenParking, onlyFleetNetwork, fleetSettings, reviews, searchQuery, sortRecommended]);

  const handleAddStop = (station: FuelStation) => {
    if (!canMultiStop) {
      setPaywallFeature('MULTI_STOP_ROUTING');
      return;
    }
    addRouteStop({
      id: station.id,
      label: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      kind: 'FUEL',
    });
  };

  const handleRouteDirect = (station: FuelStation) => {
    setRouteStops([]);
    setDestination({
      label: station.name,
      coordinate: { latitude: station.latitude, longitude: station.longitude },
    });
    onClose?.();
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Fuel & Parking Finder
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

        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search fuel stations, brand, showers, scale..."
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
          <View style={styles.filterRow}>
            <Pressable
              onPress={() => setSortRecommended((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: sortRecommended ? theme.success : theme.surface,
                  borderColor: sortRecommended ? theme.success : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: sortRecommended ? '#FFFFFF' : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {sortRecommended ? '👍 Trucker Recommended' : 'Sort: Lowest Price'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setOnlyOpenParking((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: onlyOpenParking ? theme.primary : theme.surface,
                  borderColor: onlyOpenParking ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: onlyOpenParking ? '#FFFFFF' : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {onlyOpenParking ? '✓ Open Parking' : 'Open Parking Only'}
              </Text>
            </Pressable>
            {fleetSettings.fleetEnabled && (
              <Pressable
                onPress={() => {
                  if (!canFleetFilter) {
                    setPaywallFeature('FLEET_MANAGEMENT');
                    return;
                  }
                  setOnlyFleetNetwork((v) => !v);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: onlyFleetNetwork && canFleetFilter ? '#4F46E5' : theme.surface,
                    borderColor: onlyFleetNetwork && canFleetFilter ? '#6366F1' : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: onlyFleetNetwork && canFleetFilter ? '#FFFFFF' : theme.text,
                    fontWeight: '800',
                    fontSize: 13,
                  }}
                >
                  {onlyFleetNetwork && canFleetFilter ? '🏢 Fleet Network ✓' : canFleetFilter ? '🏢 Fleet Network' : '🏢 Fleet Network 🔒'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {eiaBenchmark && (
            <View
              style={[
                styles.eiaBanner,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.eiaTitle, { color: theme.text }]}>
                  🇺🇸 {eiaBenchmark.regionLabel} Avg (EIA Weekly)
                </Text>
                <Text style={[styles.eiaSub, { color: theme.textMuted }]}>
                  Regional benchmark · wk of {eiaBenchmark.period || 'latest'} · tap a station to report live pump prices
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={{ color: '#EF4444', fontWeight: '900', fontSize: 12 }}>
                  GAS {formatFuelPrice(eiaBenchmark.gasAvg)}
                </Text>
                <Text style={{ color: '#22C55E', fontWeight: '900', fontSize: 13 }}>
                  DSL {formatFuelPrice(eiaBenchmark.dieselAvg)}
                </Text>
              </View>
            </View>
          )}
          {sortedStations.map((station) => {
            const added = routeStops.some((s) => s.id === station.id);
            const inFleet = isFuelStationInFleetNetwork(station, fleetSettings);
            const lowCanopy = isFuelCanopyTooLow(
              station.canopyHeightInches,
              activeProfile,
              fleetSettings,
            );
            return (
              <View
                key={station.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.surface,
                    borderColor: lowCanopy
                      ? theme.danger
                      : inFleet
                        ? '#6366F1'
                        : theme.border,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: theme.text }]}>
                      {station.name}
                    </Text>
                    {inFleet && (
                      <Text style={{ color: '#818CF8', fontSize: 11, fontWeight: '900', marginTop: 2 }}>
                        🏢 IN FLEET NETWORK
                      </Text>
                    )}
                    {lowCanopy && (
                      <Text style={{ color: theme.danger, fontSize: 11, fontWeight: '900', marginTop: 2 }}>
                        ⚠ LOW CANOPY ({formatInchesToFeetInches(station.canopyHeightInches!)}) FOR YOUR RIG
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <Text style={{ color: '#EF4444', fontWeight: '900', fontSize: 13 }}>
                      GAS{' '}
                      {station.gasPriceCash && station.gasPriceCash > 0
                        ? `$${station.gasPriceCash.toFixed(2)}`
                        : '--'}
                    </Text>
                    <Text style={{ color: '#22C55E', fontWeight: '900', fontSize: 14 }}>
                      DSL{' '}
                      {station.dieselPriceCash > 0
                        ? `$${station.dieselPriceCash.toFixed(2)}`
                        : '--'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      if (!canCommercialCards) {
                        setPaywallFeature('COMMERCIAL_TOOLS');
                        return;
                      }
                      setExpandedCardsId(
                        expandedCardsId === station.id ? null : station.id,
                      );
                    }}
                    style={[styles.canopyChip, { borderColor: theme.primary }]}
                  >
                    <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 11 }}>
                      💳 {station.fleetCardReports?.length || (canCommercialCards ? 'Fleet Cards' : 'Cards 🔒')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setExpandedReviewsId(
                        expandedReviewsId === station.id ? null : station.id,
                      )
                    }
                    style={[styles.canopyChip, { borderColor: theme.info }]}
                  >
                    <Text style={{ color: theme.info, fontWeight: '800', fontSize: 11 }}>
                      💬 {getReviewSummary(station.id, reviews).count || 'Reviews'}
                    </Text>
                  </Pressable>
                </View>

                {expandedCardsId === station.id && (
                  <FuelCardReportSection
                    stationId={station.id}
                    reports={station.fleetCardReports}
                    theme={theme}
                  />
                )}

                {expandedReviewsId === station.id && (
                  <CommunityReviewsSection
                    placeId={station.id}
                    placeKind="FUEL"
                    placeName={station.name}
                    theme={theme}
                  />
                )}
                {summarizeFuelCardReports(station.fleetCardReports).length > 0 && (
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                    Cards:{' '}
                    {summarizeFuelCardReports(station.fleetCardReports)
                      .slice(0, 3)
                      .map((e) => `${e.workedCount >= e.declinedCount ? '✓' : '✕'} ${e.cardNetwork}`)
                      .join(' · ')}
                  </Text>
                )}
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  Dsl Credit{' '}
                  {station.dieselPriceCredit > 0
                    ? `$${station.dieselPriceCredit.toFixed(2)}`
                    : '--'}{' '}
                  · DEF {station.defPrice > 0 ? `$${station.defPrice.toFixed(2)}` : '--'} ·{' '}
                  Parking: {station.parkingStatus.replace('_', ' ')}
                </Text>
                <View style={styles.canopyRow}>
                  <Text
                    style={{
                      color: station.canopyHeightInches ? theme.info : theme.textMuted,
                      fontWeight: '700',
                      fontSize: 12,
                      flex: 1,
                    }}
                  >
                    {station.canopyHeightInches
                      ? `↕ Canopy ${formatInchesToFeetInches(station.canopyHeightInches)} (✓ ${station.canopyHeightConfirmedCount ?? 1})`
                      : '↕ Canopy: Unverified'}
                  </Text>
                  {station.canopyHeightInches && (
                    <Pressable
                      onPress={() => confirmFuelCanopyHeight(station.id)}
                      style={[styles.canopyChip, { borderColor: theme.success }]}
                    >
                      <Text style={{ color: theme.success, fontWeight: '800', fontSize: 11 }}>
                        ✓ Confirm
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => {
                      setEditingId(editingId === station.id ? null : station.id);
                      setHeightText(
                        station.canopyHeightInches
                          ? formatInchesToFeetInches(station.canopyHeightInches)
                          : `13'6"`,
                      );
                    }}
                    style={[styles.canopyChip, { borderColor: theme.border }]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 11 }}>
                      {station.canopyHeightInches ? 'Edit' : '+ Set Canopy'}
                    </Text>
                  </Pressable>
                </View>

                {editingId === station.id && (
                  <View style={styles.canopyRow}>
                    <TextInput
                      value={heightText}
                      onChangeText={setHeightText}
                      placeholder={`13'8" or 14.0 ft`}
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.canopyInput,
                        { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg },
                      ]}
                    />
                    <Pressable
                      onPress={() => {
                        const inches = parseHeightToInches(heightText);
                        if (inches) {
                          setFuelCanopyHeight(station.id, inches);
                          setEditingId(null);
                        }
                      }}
                      style={[styles.canopyChip, { backgroundColor: theme.success, borderColor: theme.success }]}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 12 }}>Save</Text>
                    </Pressable>
                  </View>
                )}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => handleRouteDirect(station)}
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
                    onPress={() => handleAddStop(station)}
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
  searchInput: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  list: { padding: 16, gap: 12 },
  eiaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  eiaTitle: { fontSize: 12, fontWeight: '900' },
  eiaSub: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  card: { borderRadius: 16, borderWidth: 1.5, padding: 14, gap: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 17, fontWeight: '800', flex: 1 },
  price: { fontSize: 20, fontWeight: '900' },
  meta: { fontSize: 13, fontWeight: '600' },
  addBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  canopyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  canopyChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  canopyInput: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '700',
  },
});
