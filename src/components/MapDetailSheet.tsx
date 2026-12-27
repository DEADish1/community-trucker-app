import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stationPrice, priceSourceLabel } from '../services/stationPriceService';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  fetchRegionalFuelBenchmarkWithStatus,
  formatFuelPrice,
  RegionalFuelBenchmark,
} from '../services/fuelPriceService';
import {
  persistFuelPriceUpdate,
  uploadDeliveryPhoto,
} from '../services/firebaseService';
import {
  formatInchesToFeetInches,
  parseHeightToInches,
} from '../services/roadSignService';
import { useAppStore } from '../store/useAppStore';
import {
  getEffectiveClearanceHeightInches,
  useFleetStore,
} from '../store/useFleetStore';
import { useHazardStore } from '../store/useHazardStore';
import { getReviewSummary, useReviewStore } from '../store/useReviewStore';
import {
  hasFeatureAccess,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { useTruckStore } from '../store/useTruckStore';
import { AppTheme } from '../theme/theme';
import { FuelStation, SelectedMapItem } from '../types/models';
import CommunityReviewsSection from './CommunityReviewsSection';
import DeliveryPhotoGallery from './DeliveryPhotoGallery';
import FuelCardReportSection from './FuelCardReportSection';
import LoadingZoneModal from './LoadingZoneModal';
import SubscriptionPaywallModal from './SubscriptionPaywallModal';

interface MapDetailSheetProps {
  selected: SelectedMapItem | null;
  theme: AppTheme;
  onClose: () => void;
}

function getMinutesRemaining(expiresAt: number): number {
  return Math.max(0, Math.round((expiresAt - Date.now()) / 60000));
}

export default function MapDetailSheet({
  selected,
  theme,
  onClose,
}: MapDetailSheetProps) {
  const insets = useSafeAreaInsets();
  const addRouteStop = useAppStore((s) => s.addRouteStop);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const setDestination = useAppStore((s) => s.setDestination);
  const routeStops = useAppStore((s) => s.routeStops);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');
  const addDeliveryPhoto = useAppStore((s) => s.addDeliveryPhoto);
  const updateFuelPrices = useAppStore((s) => s.updateFuelPrices);
  const setFuelCanopyHeight = useAppStore((s) => s.setFuelCanopyHeight);
  const confirmFuelCanopyHeight = useAppStore((s) => s.confirmFuelCanopyHeight);
  const setSelectedItem = useAppStore((s) => s.setSelectedItem);
  const upvoteHazard = useHazardStore((s) => s.upvoteHazard);
  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;
  const activeRigHeightInches = getEffectiveClearanceHeightInches(activeProfile, fleetSettings);
  const reviews = useReviewStore((s) => s.reviews);

  const [editingFuel, setEditingFuel] = useState(false);
  const [editingCanopy, setEditingCanopy] = useState(false);
  const [editingDock, setEditingDock] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const [eiaBenchmark, setEiaBenchmark] = useState<RegionalFuelBenchmark | null>(null);
  const [eiaError, setEiaError] = useState<string | null>(null);
  const [eiaLoading, setEiaLoading] = useState(false);

  useEffect(() => {
    if (!selected || selected.kind !== 'FUEL' || selected.item.areaAverage) return;
    let active = true;
    setEiaBenchmark(null);
    setEiaLoading(true);
    setEiaError(null);
    void fetchRegionalFuelBenchmarkWithStatus({
      latitude: selected.item.latitude,
      longitude: selected.item.longitude,
    }).then(({ benchmark, error }) => {
      if (!active) return;
      setEiaLoading(false);
      if (benchmark) {
        setEiaBenchmark(benchmark);
        setEiaError(null);
      } else {
        setEiaError(error ?? 'Regional avg unavailable');
      }
    });
    return () => {
      active = false;
    };
  }, [selected?.kind, selected?.item.id, selected?.kind === 'FUEL' && selected.item.areaAverage]);
  const [canopyInput, setCanopyInput] = useState('');
  const [gasInput, setGasInput] = useState('');
  const [cashInput, setCashInput] = useState('');
  const [creditInput, setCreditInput] = useState('');
  const [defInput, setDefInput] = useState('');
  const [parkingInput, setParkingInput] =
    useState<FuelStation['parkingStatus']>('OPEN');

  if (!selected) return null;

  const saveCanopyInches = (station: FuelStation, heightInches: number) => {
    setFuelCanopyHeight(station.id, heightInches);
    const updated: FuelStation = {
      ...station,
      canopyHeightInches: heightInches,
      canopyHeightConfirmedCount: 1,
      canopyHeightSource: 'DRIVER',
    };
    setSelectedItem({ kind: 'FUEL', item: updated });
    void persistFuelPriceUpdate(station.id, {
      canopyHeightInches: heightInches,
      canopyHeightConfirmedCount: 1,
      canopyHeightSource: 'DRIVER',
    }).catch(() => {});
    setEditingCanopy(false);
    setCanopyInput('');
  };

  const handleConfirmCanopy = (station: FuelStation) => {
    if (!station.canopyHeightInches) return;
    confirmFuelCanopyHeight(station.id);
    const nextCount = (station.canopyHeightConfirmedCount ?? 1) + 1;
    const updated: FuelStation = {
      ...station,
      canopyHeightConfirmedCount: nextCount,
      canopyHeightSource: 'DRIVER',
    };
    setSelectedItem({ kind: 'FUEL', item: updated });
    void persistFuelPriceUpdate(station.id, {
      canopyHeightInches: station.canopyHeightInches,
      canopyHeightConfirmedCount: nextCount,
      canopyHeightSource: 'DRIVER',
    }).catch(() => {});
  };

  const openFuelEditor = (station: FuelStation) => {
    setGasInput(station.gasPriceCash && station.gasPriceCash > 0 ? station.gasPriceCash.toFixed(2) : '');
    setCashInput(station.dieselPriceCash > 0 ? station.dieselPriceCash.toFixed(2) : '');
    setCreditInput(station.dieselPriceCredit > 0 ? station.dieselPriceCredit.toFixed(2) : '');
    setDefInput(station.defPrice > 0 ? station.defPrice.toFixed(2) : '');
    setParkingInput(station.parkingStatus);
    setEditingFuel(true);
  };

  const saveFuelEditor = (station: FuelStation) => {
    const gas = gasInput.trim() ? parseFloat(gasInput) : (station.gasPriceCash ?? 0);
    const cash = cashInput.trim() ? parseFloat(cashInput) : station.dieselPriceCash;
    const credit = creditInput.trim() ? parseFloat(creditInput) : station.dieselPriceCredit;
    const def = defInput.trim() ? parseFloat(defInput) : station.defPrice;
    if ([gas, cash, credit, def].some((n) => Number.isNaN(n) || n < 0)) return;
    if (gas <= 0 && cash <= 0 && credit <= 0 && def <= 0) return;

    updateFuelPrices(station.id, cash, credit, def, parkingInput, gas);
    const updated: FuelStation = {
      ...station,
      gasPriceCash: gas,
      dieselPriceCash: cash,
      dieselPriceCredit: credit,
      defPrice: def,
      parkingStatus: parkingInput,
      priceSource: 'DRIVER',
      priceUpdatedAt: Date.now(),
    };
    setSelectedItem({ kind: 'FUEL', item: updated });
    void persistFuelPriceUpdate(station.id, {
      gasPriceCash: gas,
      dieselPriceCash: cash,
      dieselPriceCredit: credit,
      defPrice: def,
      parkingStatus: parkingInput,
      priceUpdatedAt: updated.priceUpdatedAt,
    }).catch(() => {});
    setEditingFuel(false);
  };

  const stopId =
    selected.kind === 'FUEL' ||
    selected.kind === 'FOOD' ||
    selected.kind === 'DELIVERY' ||
    selected.kind === 'SERVICE'
      ? selected.item.id
      : null;
  const isAdded = stopId ? routeStops.some((s) => s.id === stopId) : false;

  const handleRouteDirect = () => {
    if (selected.kind === 'FUEL') {
      setRouteStops([]);
      setDestination({
        label: selected.item.name,
        coordinate: {
          latitude: selected.item.latitude,
          longitude: selected.item.longitude,
        },
      });
      onClose();
    } else if (selected.kind === 'FOOD') {
      setRouteStops([]);
      setDestination({
        label: selected.item.name,
        coordinate: {
          latitude: selected.item.latitude,
          longitude: selected.item.longitude,
        },
      });
      onClose();
    } else if (selected.kind === 'DELIVERY') {
      setRouteStops([]);
      setDestination({
        label: selected.item.name,
        coordinate: {
          latitude: selected.item.truckEntranceLat,
          longitude: selected.item.truckEntranceLng,
        },
      });
      onClose();
    } else if (selected.kind === 'SERVICE') {
      setRouteStops([]);
      setDestination({
        label: selected.item.name,
        coordinate: {
          latitude: selected.item.latitude,
          longitude: selected.item.longitude,
        },
      });
      onClose();
    }
  };

  const handleAddStop = () => {
    if (!canMultiStop) {
      setShowPaywall(true);
      return;
    }
    if (selected.kind === 'FUEL') {
      addRouteStop({
        id: selected.item.id,
        label: selected.item.name,
        latitude: selected.item.latitude,
        longitude: selected.item.longitude,
        kind: 'FUEL',
      });
    } else if (selected.kind === 'FOOD') {
      addRouteStop({
        id: selected.item.id,
        label: selected.item.name,
        latitude: selected.item.latitude,
        longitude: selected.item.longitude,
        kind: 'FOOD',
      });
    } else if (selected.kind === 'DELIVERY') {
      addRouteStop({
        id: selected.item.id,
        label: selected.item.name,
        latitude: selected.item.truckEntranceLat,
        longitude: selected.item.truckEntranceLng,
        kind: 'DELIVERY',
      });
    } else if (selected.kind === 'SERVICE') {
      addRouteStop({
        id: selected.item.id,
        label: selected.item.name,
        latitude: selected.item.latitude,
        longitude: selected.item.longitude,
        kind: 'SERVICE',
      });
    }
  };

  const handlePickDeliveryPhoto = async (deliveryId: string) => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      const localUri = result.assets[0].uri;
      addDeliveryPhoto(deliveryId, localUri);
      void uploadDeliveryPhoto(deliveryId, localUri)
        .then((remoteUrl) => {
          if (remoteUrl) addDeliveryPhoto(deliveryId, remoteUrl);
        })
        .catch(() => {});
    }
  };

  return (
    <View
      style={[
        styles.sheet,
        { paddingBottom:insets.bottom+12, paddingHorizontal:16+Math.max(insets.left,insets.right) },
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >


      <ScrollView
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {selected.kind === 'FUEL' && (
          <>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  {selected.item.brand.toUpperCase()} ·{' '}
                  {selected.item.truckerRating > 0
                    ? `★ ${selected.item.truckerRating.toFixed(1)}`
                    : 'No ratings yet'}
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  {selected.item.name}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      selected.item.parkingStatus === 'OPEN'
                        ? theme.success
                        : selected.item.parkingStatus === 'FILLING_UP'
                          ? theme.warning
                          : theme.danger,
                  },
                ]}
              >
                <Text style={[styles.statusText,selected.item.parkingStatus==='FILLING_UP' && {color:theme.primaryText}]}>
                  PARKING: {selected.item.parkingStatus.replace('_', ' ')}
                </Text>
              </View>
            </View>

            <View style={styles.priceRow}>
              <View style={[styles.priceBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Text style={[styles.priceLabel, { color: theme.textMuted }]}>GAS{!stationPrice(selected.item, 'gas') && selected.item.areaAverage ? ' · ' + selected.item.areaAverage.state + ' AVG' : ''}</Text>
                <Text style={[styles.priceVal, { color: theme.text }]}>
                  {formatFuelPrice(stationPrice(selected.item, 'gas') ?? selected.item.areaAverage?.gas)}
                </Text>
              </View>
              <View style={[styles.priceBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Text style={[styles.priceLabel, { color: theme.textMuted }]}>DIESEL{!stationPrice(selected.item, 'diesel') && selected.item.areaAverage ? ' · ' + selected.item.areaAverage.state + ' AVG' : ''}</Text>
                <Text style={[styles.priceVal, { color: theme.text }]}>
                  {formatFuelPrice(stationPrice(selected.item, 'diesel') ?? selected.item.areaAverage?.diesel)}
                </Text>
              </View>
              <View style={[styles.priceBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Text style={[styles.priceLabel, { color: theme.textMuted }]}>DIESEL CREDIT</Text>
                <Text style={[styles.priceVal, { color: theme.text }]}>
                  {selected.item.dieselPriceCredit > 0
                    ? `$${selected.item.dieselPriceCredit.toFixed(2)}`
                    : '--'}
                </Text>
              </View>
              <View style={[styles.priceBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Text style={[styles.priceLabel, { color: theme.textMuted }]}>DEF</Text>
                <Text style={[styles.priceVal, { color: theme.link }]}>
                  {selected.item.defPrice > 0
                    ? `$${selected.item.defPrice.toFixed(2)}`
                    : '--'}
                </Text>
              </View>
            </View>
            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 4 }}>
              {priceSourceLabel(selected.item)}
            </Text>
            {selected.item.areaAverage ? null : eiaBenchmark ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                  borderWidth: 1,
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  marginBottom: 8,
                }}
              >
                <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700', flex: 1 }}>
                  {eiaBenchmark.regionLabel} Avg (EIA wk {eiaBenchmark.period || 'latest'})
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '900' }}>
                  <Text style={{ color: theme.negative }}>GAS {formatFuelPrice(eiaBenchmark.gasAvg)}</Text>
                  <Text style={{ color: theme.textMuted }}> · </Text>
                  <Text style={{ color: theme.positive }}>DSL {formatFuelPrice(eiaBenchmark.dieselAvg)}</Text>
                </Text>
              </View>
            ) : (eiaLoading || eiaError) ? (
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 8 }}>
                {eiaLoading ? 'Loading regional EIA fuel average…' : `Regional EIA avg unavailable (${eiaError})`}
              </Text>
            ) : null}

            <View style={styles.tagRow}>
              {selected.item.amenities.map((a) => (
                <View key={a} style={[styles.tag, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                  <Text style={[styles.tagText, { color: theme.text }]}>
                    {a.replace(/_/g, ' ')}
                  </Text>
                </View>
              ))}
            </View>

            {/* Canopy Clearance Display, Confirmation & Driver Height Entry */}
            <View
              style={[
                styles.notesBox,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor:
                    selected.item.canopyHeightInches &&
                    selected.item.canopyHeightInches <= activeRigHeightInches
                      ? theme.danger
                      : theme.border,
                },
              ]}
            >
              <View style={styles.headerRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.notesLabel, { color: theme.textMuted }]}>
                    DIESEL CANOPY CLEARANCE
                  </Text>
                  {selected.item.canopyHeightInches ? (
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: '900',
                        color:
                          selected.item.canopyHeightInches <= activeRigHeightInches
                            ? theme.negative
                            : theme.positive,
                      }}
                    >
                      {formatInchesToFeetInches(selected.item.canopyHeightInches)}
                      {selected.item.canopyHeightInches <= activeRigHeightInches
                        ? ` Low for ${formatInchesToFeetInches(activeRigHeightInches)}`
                        : ` ✓ Clears ${formatInchesToFeetInches(activeRigHeightInches)}`}
                    </Text>
                  ) : (
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.link }}>
                      Unverified canopy height
                    </Text>
                  )}
                  {selected.item.canopyHeightInches && (
                    <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textMuted }}>
                      {selected.item.canopyHeightSource === 'OSM' ? 'OSM map data' : 'Driver reported'} · ✓{' '}
                      {selected.item.canopyHeightConfirmedCount ?? 1} confirmed
                    </Text>
                  )}
                </View>
                <Pressable
                  onPress={() => {
                    setCanopyInput(
                      selected.item.canopyHeightInches
                        ? formatInchesToFeetInches(selected.item.canopyHeightInches)
                        : `13'6"`,
                    );
                    setEditingCanopy((v) => !v);
                  }}
                  style={[styles.tag, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <Text style={[styles.tagText, { color: theme.link }]}>
                    {editingCanopy
                      ? 'Close'
                      : selected.item.canopyHeightInches
                        ? 'Edit'
                        : '+ Set Height'}
                  </Text>
                </Pressable>
              </View>

              {selected.item.canopyHeightInches && !editingCanopy && (
                <Pressable
                  onPress={() => handleConfirmCanopy(selected.item)}
                  style={[
                    styles.updateLinkBtn,
                    { backgroundColor: theme.surface, borderColor: theme.success, marginTop: 6 },
                  ]}
                >
                  <Text style={[styles.updateLinkText, { color: theme.positive }]}>
                    ✓ Confirm Canopy Height ({formatInchesToFeetInches(selected.item.canopyHeightInches)})
                  </Text>
                </Pressable>
              )}

              {editingCanopy && (
                <View style={{ gap: 8, marginTop: 6 }}>
                  <View style={styles.tagRow}>
                    {[`13'0"`, `13'6"`, `14'0"`, `14'6"`, `15'0"`].map((preset) => {
                      const inches = parseHeightToInches(preset);
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => inches && saveCanopyInches(selected.item, inches)}
                          style={[
                            styles.tag,
                            { backgroundColor: theme.surface, borderColor: theme.primary },
                          ]}
                        >
                          <Text style={[styles.tagText, { color: theme.text }]}>{preset}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      value={canopyInput}
                      onChangeText={setCanopyInput}
                      placeholder={`Custom (e.g. 13'8" or 14.2 ft)`}
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.priceInput,
                        { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface },
                      ]}
                    />
                    <Pressable
                      onPress={() => {
                        const parsed = parseHeightToInches(canopyInput);
                        if (parsed) saveCanopyInches(selected.item, parsed);
                      }}
                      style={[
                        styles.closeBtn,
                        { backgroundColor: theme.success, borderColor: theme.success, minHeight: 42 },
                      ]}
                    >
                      <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 13 }}>
                        Save
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

            {editingFuel ? (
              <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Text style={[styles.notesLabel, { color: theme.textMuted }]}>
                  UPDATE FUEL & PARKING
                </Text>
                <View style={styles.priceRow}>
                  <TextInput
                    value={gasInput}
                    onChangeText={setGasInput}
                    keyboardType="decimal-pad"
                    placeholder="Gas"
                    placeholderTextColor="#FFBF32"
                    style={[styles.priceInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
                  />
                  <TextInput
                    value={cashInput}
                    onChangeText={setCashInput}
                    keyboardType="decimal-pad"
                    placeholder="Dsl Cash"
                    placeholderTextColor="#C9C59D"
                    style={[styles.priceInput, { color: theme.positive, borderColor: theme.positive, backgroundColor: theme.surface }]}
                  />
                  <TextInput
                    value={creditInput}
                    onChangeText={setCreditInput}
                    keyboardType="decimal-pad"
                    placeholder="Dsl Cred"
                    placeholderTextColor="#C9C59D"
                    style={[styles.priceInput, { color: theme.positive, borderColor: theme.positive, backgroundColor: theme.surface }]}
                  />
                  <TextInput
                    value={defInput}
                    onChangeText={setDefInput}
                    keyboardType="decimal-pad"
                    placeholder="DEF"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.priceInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
                  />
                </View>
                <View style={styles.tagRow}>
                  {(['OPEN', 'FILLING_UP', 'FULL'] as const).map((status) => (
                    <Pressable
                      key={status}
                      onPress={() => setParkingInput(status)}
                      style={[
                        styles.tag,
                        {
                          backgroundColor:
                            parkingInput === status ? theme.primary : theme.surface,
                          borderColor:
                            parkingInput === status ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagText,
                          { color: parkingInput === status ? theme.primaryText : theme.text },
                        ]}
                      >
                        {status.replace('_', ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.footer}>
                  <Pressable
                    onPress={() => setEditingFuel(false)}
                    style={[styles.closeBtn, { borderColor: theme.border }]}
                  >
                    <Text style={[styles.closeBtnText, { color: theme.text }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => saveFuelEditor(selected.item)}
                    style={[styles.primaryBtn, { backgroundColor: theme.success }]}
                  >
                    <Text style={[styles.primaryBtnText, { color: '#F8F1E3' }]}>
                      Save Update
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => openFuelEditor(selected.item)}
                style={[styles.updateLinkBtn, { borderColor: theme.border }]}
              >
                <Text style={[styles.updateLinkText, { color: theme.link }]}>
                  Update Gas / Diesel / DEF Price & Parking
                </Text>
              </Pressable>
            )}

            <FuelCardReportSection
              stationId={selected.item.id}
              reports={selected.item.fleetCardReports}
              theme={theme}
              onReportSaved={(nextReports) =>
                setSelectedItem({
                  kind: 'FUEL',
                  item: { ...selected.item, fleetCardReports: nextReports },
                })
              }
            />

            <CommunityReviewsSection
              placeId={selected.item.id}
              placeKind="FUEL"
              placeName={selected.item.name}
              theme={theme}
            />
          </>
        )}

        {selected.kind === 'FOOD' && (
          <>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  {(() => {
                    const rev = getReviewSummary(selected.item.id, reviews);
                    const ratingText =
                      rev.avgRating !== null
                        ? `★ ${rev.avgRating.toFixed(1)} (${rev.count})`
                        : 'No user ratings yet';
                    return `TRUCKERS RECOMMENDATION · ${selected.item.priceTier} · ${ratingText}`;
                  })()}
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  {selected.item.name}
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: theme.primary }]}>
                <Text style={[styles.statusText,{color:theme.primaryText}]}>
                  {selected.item.truckAccess.replace(/_/g, ' ')}
                </Text>
              </View>
            </View>

            <View style={styles.tagRow}>
              {selected.item.tags.map((tag) => (
                <View key={tag} style={[styles.tag, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                  <Text style={[styles.tagText, { color: theme.text }]}>{tag}</Text>
                </View>
              ))}
            </View>

            <CommunityReviewsSection
              placeId={selected.item.id}
              placeKind="FOOD"
              placeName={selected.item.name}
              theme={theme}
            />
          </>
        )}

        {selected.kind === 'DELIVERY' && (
          <>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  DELIVERY DOCK · AVG WAIT {selected.item.avgWaitMinutes} MIN
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  {selected.item.name}
                </Text>
                <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                  {selected.item.address}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: selected.item.overnightParking
                      ? theme.success
                      : theme.danger,
                  },
                ]}
              >
                <Text style={styles.statusText}>
                  {selected.item.overnightParking ? 'OVERNIGHT OK' : 'NO OVERNIGHT'}
                </Text>
              </View>
            </View>

            {selected.item.dockNumbers && (
              <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.primary }]}>
                <Text style={[styles.notesLabel, { color: theme.link }]}>
                  DOCK DOORS / BAYS
                </Text>
                <Text style={[styles.notesText, { color: theme.text }]}>
                  {selected.item.dockNumbers}
                </Text>
              </View>
            )}

            {selected.item.lotEntryDirections && (
              <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.success }]}>
                <Text style={[styles.notesLabel, { color: theme.positive }]}>
                  DIRECTIONS WHEN ENTERING LOT
                </Text>
                <Text style={[styles.notesText, { color: theme.text }]}>
                  {selected.item.lotEntryDirections}
                </Text>
              </View>
            )}

            {typeof selected.item.dockLat === 'number' &&
              typeof selected.item.dockLng === 'number' && (
                <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                  Dock Pin: {selected.item.dockLat.toFixed(4)}, {selected.item.dockLng.toFixed(4)}
                </Text>
              )}

            <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              <Text style={[styles.notesLabel, { color: theme.textMuted }]}>
                GUARD SHACK / CHECK-IN NOTES
              </Text>
              <Text style={[styles.notesText, { color: theme.text }]}>
                {selected.item.checkInNotes}
              </Text>
            </View>

            <Pressable
              onPress={() => setEditingDock(true)}
              style={{
                borderWidth: 1,
                borderColor: theme.primary,
                backgroundColor: theme.surfaceElevated,
                borderRadius: 10,
                paddingVertical: 10,
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <Text style={{ color: theme.link, fontWeight: '900', fontSize: 13 }}>
                Edit Dock &amp; Lot Directions
              </Text>
            </Pressable>

            <DeliveryPhotoGallery
              photos={selected.item.photos}
              theme={theme}
              onAddPhoto={() => handlePickDeliveryPhoto(selected.item.id)}
            />

            <LoadingZoneModal
              visible={editingDock}
              theme={theme}
              currentLocation={lastGpsLocation}
              initialLocation={selected.item}
              onSaved={(saved) => setSelectedItem({ kind: 'DELIVERY', item: saved })}
              onClose={() => setEditingDock(false)}
            />
          </>
        )}

        {selected.kind === 'HAZARD' && (
          <>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  COMMUNITY HAZARD · EXPIRES IN {getMinutesRemaining(selected.item.expiresAt)} MIN
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  {selected.item.type.replace(/_/g, ' ')}
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: theme.surfaceElevated }]}>
                <Text style={[styles.statusText, { color: theme.text }]}>
                  ▲ {selected.item.upvotes} CONFIRMED
                </Text>
              </View>
            </View>
          </>
        )}

        {selected.kind === 'SERVICE' && (
          <>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  {selected.item.tier.replace('_', ' ')} · {selected.item.category.replace('_', ' ')}
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  {selected.item.name}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      selected.item.tier === 'FREE_BASIC'
                        ? '#A73D09'
                        : selected.item.tier === 'FLEET'
                          ? '#A73D09'
                          : '#A73D09',
                  },
                ]}
              >
                <Text style={styles.statusText}>{selected.item.priceLabel}</Text>
              </View>
            </View>

            <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              <Text style={[styles.notesLabel, { color: theme.textMuted }]}>
                SERVICE DETAILS {selected.item.open24_7 ? '· OPEN 24/7' : ''}
              </Text>
              <Text style={[styles.notesText, { color: theme.text }]}>
                {selected.item.notes}
              </Text>
            </View>

            {selected.item.fleetNetworks && selected.item.fleetNetworks.length > 0 && (
              <View style={styles.tagRow}>
                {selected.item.fleetNetworks.map((net) => (
                  <View key={net} style={[styles.tag, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                    <Text style={[styles.tagText, { color: theme.text }]}>{net}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={onClose}
          style={[styles.closeBtn, { borderColor: theme.border }]}
        >
          <Text style={[styles.closeBtnText, { color: theme.text }]}>Close</Text>
        </Pressable>

        {selected.kind === 'HAZARD' ? (
          <Pressable
            onPress={() => upvoteHazard(selected.item.id)}
            style={[styles.primaryBtn, { backgroundColor: theme.warning }]}
          >
            <Text style={[styles.primaryBtnText, { color: '#1A1A16' }]}>
              Still There (+1)
            </Text>
          </Pressable>
        ) : (
          <View style={{ flex: 2, flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={handleRouteDirect}
              style={[
                styles.primaryBtn,
                { backgroundColor: theme.primary },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: theme.primaryText, fontSize: 14 }]}>
                Route here
              </Text>
            </Pressable>
            <Pressable
              onPress={handleAddStop}
              disabled={isAdded}
              style={[
                styles.primaryBtn,
                { backgroundColor: isAdded ? theme.success : theme.info },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: '#F8F1E3', fontSize: 13 }]}>
                {isAdded ? '✓ Added' : canMultiStop ? '+ Add Stop' : 'Add stop · Pro'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
      <SubscriptionPaywallModal
        visible={showPaywall}
        lockedFeature="MULTI_STOP_ROUTING"
        theme={theme}
        onClose={() => setShowPaywall(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '75%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 2,
    paddingHorizontal: 16,
    paddingTop: 18,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  content: {
    gap: 12,
    paddingBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#F8F1E3',
  },
  priceRow: {
    flexWrap:'wrap',
    flexDirection: 'row',
    gap: 10,
  },
  priceBox: {
    flexGrow:1, flexBasis:'45%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    alignItems: 'center',
  },
  priceLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
  priceVal: {
    fontSize: 20,
    fontWeight: '900',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  notesBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
  notesText: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 8,
  },
  closeBtn: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  primaryBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '900',
  },
  priceInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  updateLinkBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  updateLinkText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
