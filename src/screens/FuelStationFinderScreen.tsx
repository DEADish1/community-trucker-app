import { usePricedFuelStations } from '../store/useFuelMarket';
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
import CommunityReviewsSection from '../components/CommunityReviewsSection';
import FuelCardReportSection, {
  summarizeFuelCardReports,
} from '../components/FuelCardReportSection';
import DriverPage from '../components/DriverPage';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import FuelMarketPanel from '../components/FuelMarketPanel';
import { stationPrice, priceSourceLabel, stationPriceText } from '../services/stationPriceService';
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
  const fuelStations = usePricedFuelStations();
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const routeStops = useAppStore((s) => s.routeStops);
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
      return (stationPrice(a, 'diesel') ?? Infinity) - (stationPrice(b, 'diesel') ?? Infinity);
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
      <DriverPage theme={theme} title="Fuel & parking" icon="gas-station-outline" onClose={onClose}>

        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search stops, brands or amenities"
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
                  backgroundColor: sortRecommended ? theme.chipActiveBg : theme.surface,
                  borderColor: sortRecommended ? theme.chipActiveBg : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: sortRecommended ? theme.chipActiveText : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {sortRecommended ? 'Recommended' : 'Lowest diesel'}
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
                  color: onlyOpenParking ? theme.primaryText : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {onlyOpenParking ? '✓ Open parking' : 'Open parking'}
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
                    backgroundColor: onlyFleetNetwork && canFleetFilter ? '#A73D09' : theme.surface,
                    borderColor: onlyFleetNetwork && canFleetFilter ? '#A73D09' : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: onlyFleetNetwork && canFleetFilter ? '#F8F1E3' : theme.text,
                    fontWeight: '800',
                    fontSize: 13,
                  }}
                >
                  {onlyFleetNetwork && canFleetFilter ? 'Fleet Network ✓' : canFleetFilter ? 'Fleet Network' : 'Fleet Network · Pro'}
                </Text>
              </Pressable>
            )}
          </View>
          <FuelMarketPanel location={lastGpsLocation} theme={theme} />
          <Text style={[styles.name,{color:theme.text}]}>Nearby stops</Text>
          {sortedStations.length === 0 && (
            <Text style={[styles.meta, { color: theme.textMuted }]}>
              {fuelStations.length ? 'No stops match these filters.' : 'No nearby stops loaded yet.'}
            </Text>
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
                        ? '#A73D09'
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
                      <Text style={{ color: theme.link, fontSize: 11, fontWeight: '900', marginTop: 2 }}>
                        IN FLEET NETWORK
                      </Text>
                    )}
                    {lowCanopy && (
                      <Text style={{ color: theme.negative, fontSize: 11, fontWeight: '900', marginTop: 2 }}>
                        LOW CANOPY ({formatInchesToFeetInches(station.canopyHeightInches!)}) FOR YOUR RIG
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <Text style={{ color: theme.text, fontWeight: '900', fontSize: 13 }}>
                      GAS{' '}
                      {stationPriceText(station, 'gas')}
                    </Text>
                    <Text style={{ color: theme.positive, fontWeight: '900', fontSize: 14 }}>
                      DSL{' '}
                      {stationPriceText(station, 'diesel')}
                    </Text>
                  </View>
                </View>
                <View style={styles.filterRow}>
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
                    <Text style={{ color: theme.link, fontWeight: '800', fontSize: 11 }}>
                      {station.fleetCardReports?.length ? 'Cards ('+station.fleetCardReports.length+')' : (canCommercialCards ? 'Fleet Cards' : 'Cards · Pro')}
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
                    <Text style={{ color: theme.link, fontWeight: '800', fontSize: 11 }}>
                      {getReviewSummary(station.id, reviews).count || 'Reviews'}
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
                  {priceSourceLabel(station)}{'\n'}
                  {station.dieselPriceCredit > 0 ? `Diesel credit $${station.dieselPriceCredit.toFixed(2)} · ` : ''}
                  {station.defPrice > 0 ? `DEF $${station.defPrice.toFixed(2)} · ` : ''}
                  Parking: {station.parkingStatus.replace('_', ' ')}
                </Text>
                <View style={styles.canopyRow}>
                  <Text
                    style={{
                      color: station.canopyHeightInches ? theme.link : theme.textMuted,
                      fontWeight: '700',
                      fontSize: 12,
                      flex: 1,
                    }}
                  >
                    {station.canopyHeightInches
                      ? `Canopy ${formatInchesToFeetInches(station.canopyHeightInches)} (✓ ${station.canopyHeightConfirmedCount ?? 1})`
                      : 'Canopy: Unverified'}
                  </Text>
                  {station.canopyHeightInches && (
                    <Pressable
                      onPress={() => confirmFuelCanopyHeight(station.id)}
                      style={[styles.canopyChip, { borderColor: theme.success }]}
                    >
                      <Text style={{ color: theme.positive, fontWeight: '800', fontSize: 11 }}>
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
                      <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 12 }}>Save</Text>
                    </Pressable>
                  </View>
                )}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => handleRouteDirect(station)}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: theme.primary },
                    ]}
                  >
                    <Text style={[styles.addBtnText,{color:theme.primaryText}]}>
                      Route here
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleAddStop(station)}
                    disabled={added}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: added ? theme.success : theme.info },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      {added ? '✓ Added Stop' : canMultiStop ? '+ Add Stop' : 'Add stop · Pro'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </DriverPage>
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
  searchInput: { minHeight: 44, justifyContent:'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: { minHeight: 44, justifyContent:'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  list: { padding: 16, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flexShrink:1, fontSize: 18, fontWeight: '800' },
  meta: { fontSize: 13, fontWeight: '600' },
  addBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addBtnText: { color: '#F8F1E3', fontSize: 15, fontWeight: '800' },
  canopyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  canopyChip: { minHeight: 44, justifyContent:'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  canopyInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '700',
  },
});
