import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import {
  convertMilesToDisplay,
  getDistanceUnitLabel,
} from '../services/unitService';
import { useAppStore } from '../store/useAppStore';
import {
  formatTripLogCsv,
  summarizeStateMileage,
  useLogStore,
} from '../store/useLogStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';

interface TripLogScreenProps {
  onClose: () => void;
}

export default function TripLogScreen({ onClose }: TripLogScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const unitMode = useAppStore((s) => s.unitMode);
  const distUnit = getDistanceUnitLabel(unitMode);
  const theme = getTheme(themeMode);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const activeTruckName =
    profiles.find((p) => p.id === activeProfileId)?.name ??
    profiles[0]?.name ??
    'Truck Rig';

  const trips = useLogStore((s) => s.trips);
  const fuelLogs = useLogStore((s) => s.fuelLogs);
  const mileageLogs = useLogStore((s) => s.mileageLogs);
  const liveTracker = useLogStore((s) => s.liveTracker);
  const odometerMiles = useLogStore((s) => s.odometerMiles);

  const recordFuelPurchase = useLogStore((s) => s.recordFuelPurchase);
  const deleteFuelEntry = useLogStore((s) => s.deleteFuelEntry);
  const startLiveMileageTracker = useLogStore((s) => s.startLiveMileageTracker);
  const pauseLiveMileageTracker = useLogStore((s) => s.pauseLiveMileageTracker);
  const resetLiveMileageTracker = useLogStore((s) => s.resetLiveMileageTracker);
  const saveLiveMileageTracker = useLogStore((s) => s.saveLiveMileageTracker);
  const recordManualMileage = useLogStore((s) => s.recordManualMileage);
  const deleteMileageEntry = useLogStore((s) => s.deleteMileageEntry);
  const setOdometerMiles = useLogStore((s) => s.setOdometerMiles);

  const [editingOdo, setEditingOdo] = useState(false);
  const [odoDraftText, setOdoDraftText] = useState('');

  // Live tracker draft controls
  const [liveLabel, setLiveLabel] = useState(liveTracker.label || 'Live GPS Trip');
  const [liveState, setLiveState] = useState(liveTracker.stateCode || 'MA');
  const [liveLoaded, setLiveLoaded] = useState(liveTracker.loaded);

  // Manual / Odometer Mileage Entry state
  const [entryMode, setEntryMode] = useState<'DIRECT' | 'ODOMETER'>('DIRECT');
  const [mileageLabel, setMileageLabel] = useState('');
  const [mileageState, setMileageState] = useState('MA');
  const [directMilesText, setDirectMilesText] = useState('');
  const [startOdoText, setStartOdoText] = useState(
    odometerMiles > 0 ? odometerMiles.toFixed(1) : '',
  );
  const [endOdoText, setEndOdoText] = useState('');
  const [manualLoaded, setManualLoaded] = useState(true);
  const [mileageFeedback, setMileageFeedback] = useState<string | null>(null);

  // Fuel Receipt state
  const [stationName, setStationName] = useState('');
  const [stateCode, setStateCode] = useState('MA');
  const [gallons, setGallons] = useState('120');
  const [pricePerGal, setPricePerGal] = useState('3.79');

  const summary = useMemo(() => {
    const tripMiles = trips.reduce((s, t) => s + t.distanceMiles, 0);
    const loggedMiles = mileageLogs.reduce((s, m) => s + m.miles, 0);
    const loadedMiles = mileageLogs
      .filter((m) => m.loaded)
      .reduce((s, m) => s + m.miles, 0);
    const emptyMiles = mileageLogs
      .filter((m) => !m.loaded)
      .reduce((s, m) => s + m.miles, 0);
    const totalMiles = tripMiles + loggedMiles + liveTracker.accumulatedMiles;
    const totalGallons = fuelLogs.reduce((s, f) => s + f.gallons, 0);
    const totalUsd = fuelLogs.reduce((s, f) => s + f.totalUsd, 0);
    return {
      totalMiles,
      loadedMiles,
      emptyMiles,
      totalGallons,
      totalUsd,
    };
  }, [trips, mileageLogs, fuelLogs, liveTracker.accumulatedMiles]);

  const stateBreakdown = useMemo(
    () => summarizeStateMileage(mileageLogs),
    [mileageLogs],
  );

  const handleSaveManualMileage = () => {
    setMileageFeedback(null);
    if (entryMode === 'ODOMETER') {
      const startOdo = Number(startOdoText);
      const endOdo = Number(endOdoText);
      if (
        !Number.isFinite(startOdo) ||
        !Number.isFinite(endOdo) ||
        endOdo <= startOdo
      ) {
        setMileageFeedback('End odometer must be greater than Start odometer.');
        return;
      }
      const saved = recordManualMileage({
        label: mileageLabel.trim() || 'Odometer Run',
        stateCode: mileageState,
        startOdometer: startOdo,
        endOdometer: endOdo,
        loaded: manualLoaded,
        truckName: activeTruckName,
      });
      if (saved) {
        setMileageLabel('');
        setStartOdoText(String(endOdo));
        setEndOdoText('');
        setMileageFeedback(`Logged ${saved.miles.toFixed(1)} mi (${saved.stateCode}).`);
      }
      return;
    }

    const miles = Number(directMilesText);
    if (!Number.isFinite(miles) || miles <= 0) {
      setMileageFeedback('Enter a positive distance in miles.');
      return;
    }
    const saved = recordManualMileage({
      label: mileageLabel.trim() || 'Manual Trip',
      stateCode: mileageState,
      miles,
      loaded: manualLoaded,
      truckName: activeTruckName,
    });
    if (saved) {
      setMileageLabel('');
      setDirectMilesText('');
      setMileageFeedback(`Logged ${saved.miles.toFixed(1)} mi (${saved.stateCode}).`);
    }
  };

  const handleLogFuel = () => {
    const gal = Number(gallons);
    const ppg = Number(pricePerGal);
    if (
      !stationName.trim() ||
      Number.isNaN(gal) ||
      gal <= 0 ||
      Number.isNaN(ppg) ||
      ppg <= 0
    ) {
      return;
    }
    recordFuelPurchase({
      stationName: stationName.trim(),
      stateCode: (stateCode.trim() || 'US').toUpperCase().slice(0, 2),
      gallons: gal,
      pricePerGallon: ppg,
    });
    setStationName('');
  };

  const handleExportCsv = async () => {
    const csv = formatTripLogCsv(trips, fuelLogs, mileageLogs);
    try {
      await Share.share({
        title: 'Mileage Logger & IFTA CSV',
        message: csv,
      });
    } catch {
      // Dismissed share sheet
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>
              Mileage Logger & IFTA
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Live GPS odometer, state mileage & diesel receipts
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => void handleExportCsv()}
              style={[styles.closeBtn, { backgroundColor: theme.info }]}
            >
              <Text style={[styles.closeText, { color: '#FFFFFF' }]}>📤 Export CSV</Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {/* Summary Stats */}
          <View style={styles.statsRow}>
            <View style={[styles.statBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>TOTAL ({distUnit.toUpperCase()})</Text>
              <Text style={[styles.statVal, { color: theme.info }]}>
                {convertMilesToDisplay(summary.totalMiles, unitMode, 1).toFixed(1)}
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>LOADED / EMPTY</Text>
              <Text style={[styles.statVal, { color: theme.text, fontSize: 15 }]}>
                {convertMilesToDisplay(summary.loadedMiles, unitMode, 0)} / {convertMilesToDisplay(summary.emptyMiles, unitMode, 0)}
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>DIESEL GAL</Text>
              <Text style={[styles.statVal, { color: theme.success }]}>
                {summary.totalGallons.toFixed(1)}
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.statLabel, { color: theme.textMuted }]}>FUEL SPEND</Text>
              <Text style={[styles.statVal, { color: theme.text }]}>
                ${summary.totalUsd.toFixed(0)}
              </Text>
            </View>
          </View>

          {/* Live GPS Mileage Tracker */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: liveTracker.active ? theme.success : theme.border,
              },
            ]}
          >
            <View style={styles.cardRow}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.sectionEyebrow,
                    { color: liveTracker.active ? theme.success : theme.info },
                  ]}
                >
                  {liveTracker.active
                    ? '● RECORDING LIVE GPS MILEAGE'
                    : 'LIVE GPS MILEAGE TRACKER'}
                </Text>
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', marginTop: 2 }}>
                  {convertMilesToDisplay(liveTracker.accumulatedMiles, unitMode, 2).toFixed(2)} {distUnit}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                    Odo: {odometerMiles.toFixed(1)} mi · {activeTruckName} · Auto-IFTA ON
                  </Text>
                  <Pressable
                    onPress={() => {
                      setOdoDraftText(odometerMiles > 0 ? String(odometerMiles) : '');
                      setEditingOdo((v) => !v);
                    }}
                    style={[styles.chipBtn, { borderColor: theme.info, paddingHorizontal: 7, paddingVertical: 2 }]}
                  >
                    <Text style={{ color: theme.info, fontWeight: '800', fontSize: 10 }}>
                      {editingOdo ? 'Cancel' : 'Edit Odo'}
                    </Text>
                  </Pressable>
                </View>
              </View>
              <Pressable
                onPress={() => {
                  const next = !liveLoaded;
                  setLiveLoaded(next);
                  if (liveTracker.active) {
                    startLiveMileageTracker({
                      label: liveLabel,
                      stateCode: liveState,
                      loaded: next,
                      initialCoord: lastGpsLocation,
                    });
                  }
                }}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: liveLoaded ? '#064E3B' : theme.surfaceElevated,
                    borderColor: liveLoaded ? theme.success : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: liveLoaded ? '#6EE7B7' : theme.textMuted,
                    fontWeight: '900',
                    fontSize: 12,
                  }}
                >
                  {liveLoaded ? '📦 Loaded' : '🚛 Deadhead'}
                </Text>
              </Pressable>
            </View>

            {editingOdo && (
              <View style={styles.row}>
                <TextInput
                  value={odoDraftText}
                  onChangeText={setOdoDraftText}
                  placeholder="Dash odometer (e.g., 412850)"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="decimal-pad"
                  style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.info }]}
                />
                <Pressable
                  onPress={() => {
                    const val = Number(odoDraftText);
                    if (Number.isFinite(val) && val >= 0) {
                      setOdometerMiles(val);
                      setStartOdoText(String(val));
                      setEditingOdo(false);
                      setMileageFeedback(`Updated rig odometer to ${val.toFixed(1)} mi.`);
                    }
                  }}
                  style={[styles.addBtn, { backgroundColor: theme.info }]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 12 }}>
                    Set Odo
                  </Text>
                </Pressable>
              </View>
            )}

            <View style={styles.row}>
              <TextInput
                value={liveLabel}
                onChangeText={setLiveLabel}
                placeholder="Trip label (e.g., I-90 East Haul)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 2, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
              <TextInput
                value={liveState}
                onChangeText={(v) => setLiveState(v.toUpperCase().slice(0, 2))}
                placeholder="State"
                placeholderTextColor={theme.textMuted}
                maxLength={2}
                autoCapitalize="characters"
                style={[styles.input, { flex: 0.7, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
            </View>

            <View style={styles.row}>
              {!liveTracker.active ? (
                <Pressable
                  onPress={() =>
                    startLiveMileageTracker({
                      label: liveLabel,
                      stateCode: liveState,
                      loaded: liveLoaded,
                      initialCoord: lastGpsLocation,
                    })
                  }
                  style={[styles.addBtn, { flex: 1, backgroundColor: theme.success }]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                    {liveTracker.accumulatedMiles > 0 ? '▶ Resume GPS' : '▶ Start GPS Mileage'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={pauseLiveMileageTracker}
                  style={[styles.addBtn, { flex: 1, backgroundColor: theme.warning }]}
                >
                  <Text style={{ color: '#0F172A', fontWeight: '900', fontSize: 13 }}>
                    ⏸ Pause
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => {
                  const saved = saveLiveMileageTracker(activeTruckName);
                  setMileageFeedback(
                    saved
                      ? `Saved ${saved.miles.toFixed(1)} GPS miles.`
                      : 'Drive at least 0.1 mi before saving GPS trip.',
                  );
                }}
                style={[styles.addBtn, { flex: 1, backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                  💾 Save Trip
                </Text>
              </Pressable>

              {liveTracker.accumulatedMiles > 0 && (
                <Pressable
                  onPress={resetLiveMileageTracker}
                  style={[styles.addBtn, { backgroundColor: theme.surfaceElevated }]}
                >
                  <Text style={{ color: theme.danger, fontWeight: '900', fontSize: 13 }}>
                    Reset
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* Manual / Odometer Mileage Entry */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.cardRow}>
              <Text style={[styles.sectionEyebrow, { color: theme.info, flex: 1 }]}>
                LOG MILEAGE (MANUAL / ODOMETER)
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['DIRECT', 'ODOMETER'] as const).map((m) => {
                  const active = entryMode === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setEntryMode(m)}
                      style={[
                        styles.chipBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.bg,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : theme.textMuted,
                          fontWeight: '800',
                          fontSize: 11,
                        }}
                      >
                        {m === 'DIRECT' ? 'Miles' : 'Odometer'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.row}>
              <TextInput
                value={mileageLabel}
                onChangeText={setMileageLabel}
                placeholder="Load # or route (e.g., Boston -> Albany)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 2, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
              <TextInput
                value={mileageState}
                onChangeText={(v) => setMileageState(v.toUpperCase().slice(0, 2))}
                placeholder="State"
                placeholderTextColor={theme.textMuted}
                maxLength={2}
                autoCapitalize="characters"
                style={[styles.input, { flex: 0.65, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
            </View>

            <View style={styles.row}>
              {entryMode === 'DIRECT' ? (
                <TextInput
                  value={directMilesText}
                  onChangeText={setDirectMilesText}
                  placeholder="Miles driven (e.g., 142.5)"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="decimal-pad"
                  style={[styles.input, { flex: 1.4, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              ) : (
                <>
                  <TextInput
                    value={startOdoText}
                    onChangeText={setStartOdoText}
                    placeholder="Start odo"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="decimal-pad"
                    style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                  />
                  <TextInput
                    value={endOdoText}
                    onChangeText={setEndOdoText}
                    placeholder="End odo"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="decimal-pad"
                    style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                  />
                </>
              )}

              <Pressable
                onPress={() => setManualLoaded((v) => !v)}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: manualLoaded ? '#064E3B' : theme.bg,
                    borderColor: manualLoaded ? theme.success : theme.border,
                    paddingVertical: 10,
                  },
                ]}
              >
                <Text
                  style={{
                    color: manualLoaded ? '#6EE7B7' : theme.textMuted,
                    fontWeight: '800',
                    fontSize: 12,
                  }}
                >
                  {manualLoaded ? 'Loaded' : 'Empty'}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleSaveManualMileage}
                style={[styles.addBtn, { backgroundColor: theme.info }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                  + Log
                </Text>
              </Pressable>
            </View>

            {mileageFeedback && (
              <Text style={{ color: theme.success, fontSize: 12, fontWeight: '800' }}>
                {mileageFeedback}
              </Text>
            )}
          </View>

          {/* IFTA State Breakdown */}
          {stateBreakdown.length > 0 && (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionEyebrow, { color: theme.textMuted }]}>
                IFTA MILEAGE BY STATE
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {stateBreakdown.map((st) => (
                  <View
                    key={st.stateCode}
                    style={[
                      styles.stateBadge,
                      { backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '900', fontSize: 12 }}>
                      {st.stateCode}: {st.totalMiles.toFixed(1)} mi
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '700' }}>
                      L {st.loadedMiles.toFixed(0)} · E {st.emptyMiles.toFixed(0)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Logged Mileage Entries */}
          <Text style={[styles.sectionEyebrow, { color: theme.textMuted }]}>
            MILEAGE ENTRIES ({mileageLogs.length})
          </Text>
          {mileageLogs.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              Start the live GPS tracker or enter odometer/miles above to log your mileage.
            </Text>
          ) : (
            mileageLogs.map((m) => (
              <View
                key={m.id}
                style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={styles.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '900', fontSize: 15 }}>
                      📏 {m.label} ({m.stateCode})
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                      {m.source === 'GPS_TRACKER'
                        ? 'GPS'
                        : m.source === 'ODOMETER'
                          ? `Odo ${m.startOdometer}–${m.endOdometer}`
                          : 'Manual'}{' '}
                      · {m.loaded ? 'Loaded' : 'Deadhead'} · {m.truckName} ·{' '}
                      {new Date(m.timestamp).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={{ color: theme.info, fontWeight: '900', fontSize: 16 }}>
                    {m.miles.toFixed(1)} mi
                  </Text>
                  <Pressable onPress={() => deleteMileageEntry(m.id)} style={{ paddingHorizontal: 8 }}>
                    <Text style={{ color: theme.danger, fontWeight: '900' }}>✕</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          {/* Fuel Receipt Logger */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.sectionEyebrow, { color: theme.success }]}>
              LOG FUEL RECEIPT (IFTA)
            </Text>
            <View style={styles.row}>
              <TextInput
                value={stationName}
                onChangeText={setStationName}
                placeholder="Truck stop (e.g., Love's #412)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 2, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
              <TextInput
                value={stateCode}
                onChangeText={setStateCode}
                placeholder="State (MA)"
                placeholderTextColor={theme.textMuted}
                maxLength={2}
                autoCapitalize="characters"
                style={[styles.input, { flex: 0.7, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
            </View>
            <View style={styles.row}>
              <TextInput
                value={gallons}
                onChangeText={setGallons}
                placeholder="Gallons"
                placeholderTextColor={theme.textMuted}
                keyboardType="decimal-pad"
                style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
              <TextInput
                value={pricePerGal}
                onChangeText={setPricePerGal}
                placeholder="$/gal"
                placeholderTextColor={theme.textMuted}
                keyboardType="decimal-pad"
                style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
              />
              <Pressable
                onPress={handleLogFuel}
                style={[styles.addBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                  + Save Fuel
                </Text>
              </Pressable>
            </View>
          </View>

          <Text style={[styles.sectionEyebrow, { color: theme.textMuted }]}>
            RECENT FUEL RECEIPTS ({fuelLogs.length})
          </Text>
          {fuelLogs.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              No fuel receipts logged yet.
            </Text>
          ) : (
            fuelLogs.map((f) => (
              <View
                key={f.id}
                style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={styles.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '900', fontSize: 15 }}>
                      ⛽ {f.stationName} ({f.stateCode})
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                      {f.gallons.toFixed(1)} gal @ ${f.pricePerGallon.toFixed(3)} · {new Date(f.timestamp).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={{ color: theme.success, fontWeight: '900', fontSize: 16 }}>
                    ${f.totalUsd.toFixed(2)}
                  </Text>
                  <Pressable onPress={() => deleteFuelEntry(f.id)} style={{ paddingHorizontal: 8 }}>
                    <Text style={{ color: theme.danger, fontWeight: '900' }}>✕</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <Text style={[styles.sectionEyebrow, { color: theme.textMuted, marginTop: 4 }]}>
            COMPLETED ROUTES ({trips.length})
          </Text>
          {trips.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              Completed trips are logged automatically when you confirm final arrival.
            </Text>
          ) : (
            trips.map((t) => (
              <View
                key={t.id}
                style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <View style={styles.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '900', fontSize: 15 }}>
                      🎯 {t.destinationLabel}
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                      {t.truckName} · {new Date(t.completedAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <Text style={{ color: theme.info, fontWeight: '900', fontSize: 15 }}>
                    {t.distanceMiles.toFixed(1)} mi
                  </Text>
                </View>
              </View>
            ))
          )}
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
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  title: { fontSize: 22, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  closeBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  closeText: { fontSize: 13, fontWeight: '900' },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statBox: {
    flex: 1,
    minWidth: '45%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 2,
  },
  statLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  statVal: { fontSize: 19, fontWeight: '900' },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  sectionEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '600',
  },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  stateBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 1,
  },
});
