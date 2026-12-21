import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import AccountAuthModal from '../components/AccountAuthModal';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import TruckSpecsForm from '../components/TruckSpecsForm';
import { INITIAL_MAP_REGION } from '../data/mockData';
import { searchLocalAddresses } from '../services/localPoiService';
import { formatInchesToFeetInches } from '../services/roadSignService';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  clampSpeedLimitOffsetMph,
  useFleetStore,
} from '../store/useFleetStore';
import { formatTripLogCsv, useLogStore } from '../store/useLogStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';
import {
  AVAILABLE_FLEET_CARDS,
  FleetSpeedCapMph,
  FuelStation,
  TRUCK_CLASS_LABELS,
  TruckProfile,
} from '../types/models';

interface FleetSettingsScreenProps {
  onClose: () => void;
}

type FleetTab = 'POLICY' | 'VEHICLES' | 'DISPATCH';

const FUEL_BRANDS: FuelStation['brand'][] = [
  "Love's",
  'Pilot',
  'Flying J',
  'TA',
  'Petro',
  'Independent',
];

const FLEET_CARD_NETWORKS = AVAILABLE_FLEET_CARDS;

const SPEED_CAPS: { label: string; value: FleetSpeedCapMph }[] = [
  { label: '60 MPH', value: 60 },
  { label: '62 MPH', value: 62 },
  { label: '65 MPH', value: 65 },
  { label: '68 MPH', value: 68 },
  { label: '70 MPH', value: 70 },
  { label: '72 MPH', value: 72 },
  { label: 'No Cap', value: null },
];

const CLEARANCE_MARGINS: { label: string; inches: number }[] = [
  { label: '0" Exact', inches: 0 },
  { label: '+3"', inches: 3 },
  { label: '+6"', inches: 6 },
  { label: '+12"', inches: 12 },
];

export default function FleetSettingsScreen({
  onClose,
}: FleetSettingsScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const setDestination = useAppStore((s) => s.setDestination);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const theme = getTheme(themeMode);

  const fleet = useFleetStore((s) => s.fleetSettings);
  const authSession = useAuthStore((s) => s.session);
  const [showFleetAuthModal, setShowFleetAuthModal] = useState(false);
  const fleetDrivers = useFleetStore((s) => s.fleetDrivers);
  const activeFleetDriverId = useFleetStore((s) => s.activeFleetDriverId);
  const dispatches = useFleetStore((s) => s.dispatches);
  const updateFleet = useFleetStore((s) => s.updateFleetSettings);
  const applyCompanyPolicy = useFleetStore((s) => s.applyCompanyPolicy);
  const toggleFuelBrand = useFleetStore((s) => s.togglePreferredFuelBrand);
  const toggleCardNetwork = useFleetStore((s) => s.toggleFleetCardNetwork);
  const addFleetDriver = useFleetStore((s) => s.addFleetDriver);
  const setActiveFleetDriver = useFleetStore((s) => s.setActiveFleetDriver);
  const removeFleetDriver = useFleetStore((s) => s.removeFleetDriver);
  const addFleetDispatch = useFleetStore((s) => s.addFleetDispatch);
  const toggleDispatchCompleted = useFleetStore((s) => s.toggleDispatchCompleted);
  const deleteFleetDispatch = useFleetStore((s) => s.deleteFleetDispatch);
  const resetFleet = useFleetStore((s) => s.resetFleetSettings);

  const [customGovInput, setCustomGovInput] = useState(
    fleet.governedSpeedMph ? String(fleet.governedSpeedMph) : '',
  );

  useEffect(() => {
    setCustomGovInput(fleet.governedSpeedMph ? String(fleet.governedSpeedMph) : '');
  }, [fleet.governedSpeedMph]);

  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const setActiveProfile = useTruckStore((s) => s.setActiveProfile);
  const addProfile = useTruckStore((s) => s.addProfile);
  const updateProfile = useTruckStore((s) => s.updateProfile);
  const deleteProfile = useTruckStore((s) => s.deleteProfile);

  const trips = useLogStore((s) => s.trips);
  const fuelLogs = useLogStore((s) => s.fuelLogs);

  const [tab, setTab] = useState<FleetTab>('POLICY');
  const [editingRig, setEditingRig] = useState<TruckProfile | 'new' | null>(null);

  const [driverName, setDriverName] = useState('');
  const [driverCode, setDriverCode] = useState('');
  const [driverUnit, setDriverUnit] = useState(fleet.unitNumber || 'T-408');

  const [loadTitle, setLoadTitle] = useState('');
  const [loadDest, setLoadDest] = useState('');
  const [loadNotes, setLoadNotes] = useState('');
  const [creatingDispatch, setCreatingDispatch] = useState(false);

  const offsetTrackWidthRef = useRef(260);
  const offsetGrantXRef = useRef(0);
  const speedOffsetMph = clampSpeedLimitOffsetMph(fleet.speedLimitOffsetMph);
  const updateSpeedOffsetFromX = (x: number) => {
    const w = Math.max(120, offsetTrackWidthRef.current);
    const ratio = Math.max(0, Math.min(1, x / w));
    const nextVal = Math.round(-12 + ratio * 24);
    updateFleet({ speedLimitOffsetMph: nextVal });
  };
  const speedOffsetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          offsetGrantXRef.current = evt.nativeEvent.locationX;
          updateSpeedOffsetFromX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (_evt, gestureState) => {
          updateSpeedOffsetFromX(offsetGrantXRef.current + gestureState.dx);
        },
      }),
    [updateFleet],
  );

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const baseHeight = activeProfile?.heightInches ?? 162;
  const effectiveHeight =
    baseHeight + (fleet.fleetEnabled ? fleet.minCanopyMarginInches : 0);

  const handleExportFleetSummary = async () => {
    const headerLines = [
      `FLEET REPORT: ${fleet.companyName || 'In-App Fleet'} (USDOT: ${fleet.dotNumber || 'N/A'})`,
      `Mode: ${fleet.fleetEnabled ? 'ACTIVE' : 'OFF'} | Gov: ${fleet.governedSpeedMph ?? 'None'} MPH | Margin: +${fleet.minCanopyMarginInches}"`,
      `Drivers (${fleetDrivers.length}): ${fleetDrivers.map((d) => `${d.name} [${d.unitNumber}]`).join(', ')}`,
      `Open Dispatches (${dispatches.filter((d) => !d.completed).length}): ${dispatches.filter((d) => !d.completed).map((d) => `${d.title} -> ${d.destinationLabel}`).join('; ') || 'None'}`,
      '',
      formatTripLogCsv(trips, fuelLogs),
    ].join('\n');
    try {
      await Share.share({
        title: 'In-App Fleet Operations Report',
        message: headerLines,
      });
    } catch {
      // Dismissed share sheet
    }
  };

  const handleCreateDispatch = async () => {
    const cleanTitle = loadTitle.trim();
    const cleanDest = loadDest.trim();
    if (!cleanTitle || !cleanDest) return;
    setCreatingDispatch(true);
    let latitude = lastGpsLocation?.latitude ?? INITIAL_MAP_REGION.latitude;
    let longitude = (lastGpsLocation?.longitude ?? INITIAL_MAP_REGION.longitude) + 0.15;

    try {
      const origin = lastGpsLocation ?? INITIAL_MAP_REGION;
      const hits = await searchLocalAddresses(origin, cleanDest);
      if (hits[0]) {
        latitude = hits[0].coordinate.latitude;
        longitude = hits[0].coordinate.longitude;
      }
    } catch {
      // Fallback near current corridor if offline
    } finally {
      setCreatingDispatch(false);
    }

    addFleetDispatch({
      title: cleanTitle,
      destinationLabel: cleanDest,
      latitude,
      longitude,
      assignedUnit: fleet.unitNumber || 'T-408',
      notes: loadNotes.trim() || 'Follow commercial truck route & check in at guard shack.',
    });
    if (!fleet.fleetEnabled) updateFleet({ fleetEnabled: true });
    setLoadTitle('');
    setLoadDest('');
    setLoadNotes('');
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>
              🏢 In-App Fleet Manager
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Manage fleet rules, rigs, drivers & dispatch completely in-app
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => void handleExportFleetSummary()}
              style={[styles.closeBtn, { backgroundColor: theme.info }]}
            >
              <Text style={[styles.closeText, { color: '#FFFFFF' }]}>📤 Report</Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
            </Pressable>
          </View>
        </View>

        {/* Master Fleet Mode Toggle */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
          {authSession?.mode === 'FLEET_TRUCK' && (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: '#6366F1',
                  padding: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#A5B4FC', fontWeight: '900', fontSize: 12 }}>
                  🚛 FLEET SESSION · {authSession.fleetCode} · TRUCK #{authSession.truckNumber}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                  No user account required — signed in directly to truck unit
                </Text>
              </View>
              <Pressable
                onPress={() => setShowFleetAuthModal(true)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: '#4F46E5',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 11 }}>
                  Switch Truck #
                </Text>
              </Pressable>
            </View>
          )}
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: fleet.fleetEnabled ? '#6366F1' : theme.border,
                padding: 12,
              },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  Built-In Fleet Mode {fleet.fleetEnabled ? 'ON' : 'OFF'}
                </Text>
                <Text style={[styles.helper, { color: theme.textMuted }]}>
                  {fleet.fleetEnabled
                    ? `${fleet.companyName || 'Company Fleet'} · Clearance ${formatInchesToFeetInches(effectiveHeight)} · ${fleetDrivers.length} drivers`
                    : 'Turn on to enforce fleet speed caps, fuel chains, drivers & dispatch'}
                </Text>
              </View>
              <Switch
                value={fleet.fleetEnabled}
                onValueChange={(fleetEnabled) => updateFleet({ fleetEnabled })}
                trackColor={{ false: theme.border, true: '#6366F1' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          <View style={styles.tabsRow}>
            {(
              [
                { key: 'POLICY', label: '📋 Policy & Fuel' },
                { key: 'VEHICLES', label: `🚛 Fleet Units (${profiles.length})` },
                { key: 'DISPATCH', label: `👥 Drivers & Loads (${dispatches.filter((d) => !d.completed).length})` },
              ] as { key: FleetTab; label: string }[]
            ).map((t) => {
              const active = tab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => {
                    setEditingRig(null);
                    setTab(t.key);
                  }}
                  style={[
                    styles.tabChip,
                    {
                      backgroundColor: active ? '#4F46E5' : theme.surface,
                      borderColor: active ? '#6366F1' : theme.border,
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
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          persistentScrollbar
          contentContainerStyle={styles.content}
        >
          {tab === 'POLICY' && (
            <>
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionEyebrow, { color: theme.info }]}>
                  CARRIER & UNIT IDENTITY
                </Text>
                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                      Carrier / Fleet Name
                    </Text>
                    <TextInput
                      value={fleet.companyName}
                      onChangeText={(companyName) => updateFleet({ companyName })}
                      onBlur={() => {
                        if (fleet.companyName.trim()) {
                          applyCompanyPolicy({
                            companyKey:
                              authSession?.mode === 'FLEET_TRUCK'
                                ? authSession.fleetCode
                                : fleet.companyName,
                            companyName: fleet.companyName,
                            dotNumber: fleet.dotNumber,
                          });
                        }
                      }}
                      placeholder="e.g., Midwest Freight Co."
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.input,
                        { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                      USDOT #
                    </Text>
                    <TextInput
                      value={fleet.dotNumber}
                      onChangeText={(dotNumber) => updateFleet({ dotNumber })}
                      placeholder="e.g., 3849201"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="number-pad"
                      style={[
                        styles.input,
                        { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                      Tractor / Unit #
                    </Text>
                    <TextInput
                      value={fleet.unitNumber}
                      onChangeText={(unitNumber) => updateFleet({ unitNumber })}
                      placeholder="e.g., T-408"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.input,
                        { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                      Driver ID / Handle
                    </Text>
                    <TextInput
                      value={fleet.driverId}
                      onChangeText={(driverId) => updateFleet({ driverId })}
                      placeholder="e.g., D-1192"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.input,
                        { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    />
                  </View>
                </View>
              </View>

              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionEyebrow, { color: theme.success }]}>
                  FLEET FUEL & CARD NETWORKS
                </Text>
                <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                  Authorized Fuel Chains ({fleet.preferredFuelBrands.length} selected)
                </Text>
                <View style={styles.chipWrap}>
                  {FUEL_BRANDS.map((brand) => {
                    const active = fleet.preferredFuelBrands.includes(brand);
                    return (
                      <Pressable
                        key={brand}
                        onPress={() => toggleFuelBrand(brand)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? '#6366F1' : theme.bg,
                            borderColor: active ? '#6366F1' : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                          {active ? `✓ ${brand}` : brand}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLabel, { color: theme.textMuted, marginTop: 6 }]}>
                  Fleet Payment / Service Cards
                </Text>
                <View style={styles.chipWrap}>
                  {FLEET_CARD_NETWORKS.map((net) => {
                    const active = fleet.fleetCardNetworks.includes(net);
                    return (
                      <Pressable
                        key={net}
                        onPress={() => toggleCardNetwork(net)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? '#0D9488' : theme.bg,
                            borderColor: active ? '#0D9488' : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                          {active ? `✓ ${net}` : net}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={[styles.switchRow, { marginTop: 6 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      Prioritize In-Network Fuel Stops
                    </Text>
                    <Text style={[styles.helper, { color: theme.textMuted }]}>
                      Highlight and rank authorized fleet fuel chains first
                    </Text>
                  </View>
                  <Switch
                    value={fleet.requireFuelNetworkMatch}
                    onValueChange={(requireFuelNetworkMatch) =>
                      updateFleet({ requireFuelNetworkMatch })
                    }
                    trackColor={{ false: theme.border, true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionEyebrow, { color: theme.warning }]}>
                  SPEED, GOVERNOR &amp; DRIVING POLICIES
                </Text>
                <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                  {fleet.companyName.trim() || authSession?.mode === 'FLEET_TRUCK'
                    ? `Governed cap for ${fleet.companyName.trim() || (authSession?.mode === 'FLEET_TRUCK' ? authSession.companyName : '')} (saved per carrier)`
                    : 'Set a personal speed governor, ±12 MPH limit offset, and clearance margin — or sign in with Fleet + Truck # for carrier policy'}
                </Text>
                <View style={styles.chipWrap}>
                  {SPEED_CAPS.map((item) => {
                    const active = fleet.governedSpeedMph === item.value;
                    return (
                      <Pressable
                        key={item.label}
                        onPress={() => {
                          updateFleet({ governedSpeedMph: item.value });
                          setCustomGovInput(item.value ? String(item.value) : '');
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primary : theme.bg,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={[styles.row, { alignItems: 'center', marginTop: 6 }]}>
                  <TextInput
                    value={customGovInput}
                    onChangeText={setCustomGovInput}
                    placeholder="Custom MPH (50-80)"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="number-pad"
                    style={[
                      styles.input,
                      { flex: 1, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />
                  <Pressable
                    onPress={() => {
                      const parsed = Number(customGovInput.trim());
                      if (Number.isFinite(parsed) && parsed >= 50 && parsed <= 80) {
                        const rounded = Math.round(parsed);
                        updateFleet({ governedSpeedMph: rounded });
                        setCustomGovInput(String(rounded));
                      }
                    }}
                    style={[styles.chip, { backgroundColor: '#4F46E5', borderColor: '#6366F1' }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>
                      Set Co. Cap
                    </Text>
                  </Pressable>
                </View>

                <View
                  style={{
                    marginTop: 10,
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor:
                      speedOffsetMph === 0
                        ? theme.border
                        : speedOffsetMph < 0
                          ? theme.info
                          : theme.warning,
                    backgroundColor: theme.bg,
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: theme.text, fontWeight: '900' }]}>
                        Speed Limit Offset (ETA & Drive Time)
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                        {speedOffsetMph === 0
                          ? 'At posted speed limit (0 MPH offset)'
                          : speedOffsetMph < 0
                            ? `${Math.abs(speedOffsetMph)} MPH below posted limit — adds time to route ETAs`
                            : `${speedOffsetMph} MPH above posted limit — adjusts route ETAs faster`}
                      </Text>
                    </View>
                    <Text
                      style={{
                        color:
                          speedOffsetMph === 0
                            ? theme.text
                            : speedOffsetMph < 0
                              ? theme.info
                              : theme.warning,
                        fontSize: 18,
                        fontWeight: '900',
                      }}
                    >
                      {speedOffsetMph > 0 ? `+${speedOffsetMph}` : speedOffsetMph} MPH
                    </Text>
                  </View>

                  <View
                    onLayout={(ev) => {
                      offsetTrackWidthRef.current = Math.max(120, ev.nativeEvent.layout.width);
                    }}
                    {...speedOffsetPanResponder.panHandlers}
                    style={{
                      height: 36,
                      justifyContent: 'center',
                      position: 'relative',
                    }}
                  >
                    <View
                      style={{
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: theme.border,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: speedOffsetMph >= 0 ? '50%' : `${((speedOffsetMph + 12) / 24) * 100}%`,
                          width: `${(Math.abs(speedOffsetMph) / 24) * 100}%`,
                          backgroundColor: speedOffsetMph < 0 ? theme.info : theme.warning,
                        }}
                      />
                    </View>
                    {/* Center 0 MPH tick */}
                    <View
                      style={{
                        position: 'absolute',
                        left: '50%',
                        marginLeft: -1,
                        width: 2,
                        height: 16,
                        backgroundColor: theme.textMuted,
                      }}
                    />
                    {/* Draggable Thumb */}
                    <View
                      style={{
                        position: 'absolute',
                        left: `${((speedOffsetMph + 12) / 24) * 100}%`,
                        marginLeft: -13,
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        backgroundColor:
                          speedOffsetMph === 0
                            ? theme.surface
                            : speedOffsetMph < 0
                              ? theme.info
                              : theme.warning,
                        borderWidth: 2.5,
                        borderColor: '#FFFFFF',
                        shadowColor: '#000',
                        shadowOpacity: 0.3,
                        shadowRadius: 4,
                        elevation: 4,
                      }}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '800' }}>−12 MPH</Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {([-5, 0, 5] as const).map((preset) => {
                        const active = speedOffsetMph === preset;
                        return (
                          <Pressable
                            key={preset}
                            onPress={() => updateFleet({ speedLimitOffsetMph: preset })}
                            style={[
                              styles.chip,
                              {
                                paddingHorizontal: 10,
                                paddingVertical: 4,
                                backgroundColor: active ? theme.primary : theme.surface,
                                borderColor: active ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Text style={{ color: active ? '#FFFFFF' : theme.text, fontSize: 11, fontWeight: '800' }}>
                              {preset > 0 ? `+${preset}` : preset}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '800' }}>+12 MPH</Text>
                  </View>
                </View>

                <Text style={[styles.fieldLabel, { color: theme.textMuted, marginTop: 6 }]}>
                  Extra Bridge & Canopy Safety Margin (above {formatInchesToFeetInches(baseHeight)} rig)
                </Text>
                <View style={styles.chipWrap}>
                  {CLEARANCE_MARGINS.map((item) => {
                    const active = fleet.minCanopyMarginInches === item.inches;
                    return (
                      <Pressable
                        key={item.label}
                        onPress={() =>
                          updateFleet({ minCanopyMarginInches: item.inches })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.warning : theme.bg,
                            borderColor: active ? theme.warning : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={[styles.switchRow, { marginTop: 6 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      Auto-Avoid Flagged Truck Roads
                    </Text>
                    <Text style={[styles.helper, { color: theme.textMuted }]}>
                      Bypass low-scoring community road segments when routing
                    </Text>
                  </View>
                  <Switch
                    value={fleet.autoAvoidFlaggedRoads}
                    onValueChange={(autoAvoidFlaggedRoads) =>
                      updateFleet({ autoAvoidFlaggedRoads })
                    }
                    trackColor={{ false: theme.border, true: theme.warning }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              <Pressable
                onPress={resetFleet}
                style={[styles.resetBtn, { borderColor: theme.danger }]}
              >
                <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 13 }}>
                  Reset Fleet Settings to Defaults
                </Text>
              </Pressable>
            </>
          )}

          {tab === 'VEHICLES' && (
            <>
              {editingRig !== null ? (
                <TruckSpecsForm
                  initialProfile={editingRig === 'new' ? undefined : editingRig}
                  theme={theme}
                  onCancel={() => setEditingRig(null)}
                  onSave={(data) => {
                    if (editingRig === 'new') {
                      addProfile(data);
                    } else {
                      updateProfile({ ...data, id: editingRig.id });
                    }
                    setEditingRig(null);
                  }}
                />
              ) : (
                <>
                  {profiles.map((p) => {
                    const isActive = p.id === activeProfileId;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setActiveProfile(p.id)}
                        style={[
                          styles.card,
                          {
                            backgroundColor: theme.surface,
                            borderColor: isActive ? '#6366F1' : theme.border,
                          },
                        ]}
                      >
                        <View style={styles.switchRow}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={{ color: theme.text, fontWeight: '900', fontSize: 16 }}>
                              {p.name}
                            </Text>
                            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                              {p.truckClass ? `${TRUCK_CLASS_LABELS[p.truckClass]} · ` : ''}
                              {formatInchesToFeetInches(p.heightInches)} H · {formatInchesToFeetInches(p.widthInches)} W · {(p.weightLbs / 1000).toFixed(1)}k lbs · {p.lengthFeet}ft · {p.axleCount} axles · Hazmat: {p.hazmatClass}
                              {p.hazmatClass !== 'None' && p.tunnelCategory && p.tunnelCategory !== 'None'
                                ? ` (Tunnel ${p.tunnelCategory})`
                                : ''}
                            </Text>
                          </View>
                          {isActive && (
                            <View style={{ backgroundColor: '#4F46E5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
                              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 11 }}>
                                ACTIVE UNIT
                              </Text>
                            </View>
                          )}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable
                            onPress={() => setEditingRig(p)}
                            style={[styles.chip, { borderColor: theme.border }]}
                          >
                            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
                              Edit Specs
                            </Text>
                          </Pressable>
                          {profiles.length > 1 && (
                            <Pressable
                              onPress={() => deleteProfile(p.id)}
                              style={[styles.chip, { borderColor: theme.danger }]}
                            >
                              <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 12 }}>
                                Remove
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    onPress={() => setEditingRig('new')}
                    style={[styles.primaryBtn, { backgroundColor: '#4F46E5' }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      + Add Fleet Tractor / Trailer Unit
                    </Text>
                  </Pressable>
                </>
              )}
            </>
          )}

          {tab === 'DISPATCH' && (
            <>
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionEyebrow, { color: theme.info }]}>
                  FLEET ROSTER ({fleetDrivers.length} DRIVERS)
                </Text>
                <View style={styles.row}>
                  <TextInput
                    value={driverName}
                    onChangeText={setDriverName}
                    placeholder="Driver Name"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 1.4, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                  />
                  <TextInput
                    value={driverCode}
                    onChangeText={setDriverCode}
                    placeholder="ID (D-102)"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 0.9, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                  />
                  <TextInput
                    value={driverUnit}
                    onChangeText={setDriverUnit}
                    placeholder="Unit #"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 0.9, color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                  />
                </View>
                <Pressable
                  onPress={() => {
                    if (!driverName.trim()) return;
                    addFleetDriver({
                      name: driverName.trim(),
                      driverId: driverCode.trim() || `D-${fleetDrivers.length + 101}`,
                      unitNumber: driverUnit.trim() || 'T-408',
                      status: 'DRIVING',
                    });
                    if (!fleet.fleetEnabled) updateFleet({ fleetEnabled: true });
                    setDriverName('');
                    setDriverCode('');
                  }}
                  style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                >
                  <Text style={styles.primaryBtnText}>+ Add Driver to Fleet</Text>
                </Pressable>

                {fleetDrivers.map((d) => {
                  const isActive = d.id === activeFleetDriverId;
                  return (
                    <Pressable
                      key={d.id}
                      onPress={() => setActiveFleetDriver(d.id)}
                      style={[
                        styles.subCard,
                        {
                          backgroundColor: theme.bg,
                          borderColor: isActive ? '#6366F1' : theme.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14 }}>
                          {d.name} · {d.driverId} · Unit {d.unitNumber}
                        </Text>
                        <Text style={{ color: isActive ? '#818CF8' : theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                          {isActive ? '✓ Active Cab Operator' : 'Tap to switch active driver'}
                        </Text>
                      </View>
                      {fleetDrivers.length > 1 && (
                        <Pressable onPress={() => removeFleetDriver(d.id)} style={{ paddingHorizontal: 8 }}>
                          <Text style={{ color: theme.danger, fontWeight: '900' }}>✕</Text>
                        </Pressable>
                      )}
                    </Pressable>
                  );
                })}
              </View>

              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionEyebrow, { color: theme.success }]}>
                  ASSIGN IN-APP DISPATCH LOAD
                </Text>
                <TextInput
                  value={loadTitle}
                  onChangeText={setLoadTitle}
                  placeholder="Load name (e.g., Target DC #210 Reefers)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
                <TextInput
                  value={loadDest}
                  onChangeText={setLoadDest}
                  placeholder="Destination city or address (e.g., Joliet, IL)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
                <TextInput
                  value={loadNotes}
                  onChangeText={setLoadNotes}
                  placeholder="Gate instructions / Seal # / Reefer temp (optional)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
                <Pressable
                  onPress={() => void handleCreateDispatch()}
                  disabled={creatingDispatch}
                  style={[styles.primaryBtn, { backgroundColor: theme.success }]}
                >
                  {creatingDispatch ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      + Assign Dispatch Route to Unit {fleet.unitNumber || 'T-408'}
                    </Text>
                  )}
                </Pressable>
              </View>

              {dispatches.map((disp) => (
                <View
                  key={disp.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.surface,
                      borderColor: disp.completed ? theme.border : theme.success,
                    },
                  ]}
                >
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: disp.completed ? theme.textMuted : theme.success, fontSize: 11, fontWeight: '900' }}>
                        {disp.completed ? '✓ COMPLETED' : `ACTIVE DISPATCH · UNIT ${disp.assignedUnit}`}
                      </Text>
                      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '900' }}>
                        {disp.title}
                      </Text>
                      <Text style={{ color: theme.info, fontSize: 13, fontWeight: '700' }}>
                        🎯 {disp.destinationLabel}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        {disp.notes}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {!disp.completed && (
                      <Pressable
                        onPress={() => {
                          setDestination({
                            label: disp.destinationLabel,
                            coordinate: {
                              latitude: disp.latitude,
                              longitude: disp.longitude,
                            },
                          });
                          onClose();
                        }}
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.primary, minHeight: 42 }]}
                      >
                        <Text style={styles.primaryBtnText}>🚛 Launch Route</Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => toggleDispatchCompleted(disp.id)}
                      style={[styles.chip, { borderColor: theme.border, justifyContent: 'center' }]}
                    >
                      <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
                        {disp.completed ? 'Reopen' : '✓ Done'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => deleteFleetDispatch(disp.id)}
                      style={[styles.chip, { borderColor: theme.danger, justifyContent: 'center' }]}
                    >
                      <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 12 }}>
                        ✕
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </View>
      <AccountAuthModal
        visible={showFleetAuthModal}
        initialTab="FLEET_TRUCK"
        theme={theme}
        onClose={() => setShowFleetAuthModal(false)}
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
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  title: { fontSize: 21, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  closeText: { fontSize: 13, fontWeight: '800' },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  content: { padding: 16, gap: 14, paddingBottom: 68 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  subCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTitle: { fontSize: 14, fontWeight: '800' },
  helper: { fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 5 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  resetBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
});
