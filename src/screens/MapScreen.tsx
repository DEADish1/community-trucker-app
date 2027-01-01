import { usePricedFuelStations, useRefreshFuelMarket, useFuelMarket } from '../store/useFuelMarket';
import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import AccountAuthModal from '../components/AccountAuthModal';
import AdminSettingsModal from '../components/AdminSettingsModal';
import AppFeedbackModal from '../components/AppFeedbackModal';
import CloudSettingsModal from '../components/CloudSettingsModal';
import DestinationSearchModal from '../components/DestinationSearchModal';
import HazardReportModal from '../components/HazardReportModal';
import HosSettingsModal from '../components/HosSettingsModal';
import LeafletMap, { LeafletMapHandle } from '../components/LeafletMap';
import LoadingZoneModal from '../components/LoadingZoneModal';
import MapDetailSheet from '../components/MapDetailSheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { Compass, DriveBar, DriveDock, ZoomRail } from '../components/DriveControls';
import { palette as p } from '../theme/theme';
import SafetyFeedbackModal from '../components/SafetyFeedbackModal';
import SpeedLimitHUD from '../components/SpeedLimitHUD';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import OfflineZonesScreen from './OfflineZonesScreen';
import {
  flushPendingSync,
  getPendingSyncCount,
  isFirebaseConfigured,
  loadPendingSyncQueue,
  persistCommunityBridge,
  persistDiagnosticEvent,
  persistHazard,
  persistRouteDeviation,
  persistSafetySegment,
  subscribeCommunityBridges,
  subscribeHazards,
  subscribeReviews,
  subscribeSafetySegments,
} from '../services/firebaseService';
import { setNavigationKeepAwake } from '../services/keepAwakeService';
import { fetchCurrentRegionStateCode, fetchLivePoisNear } from '../services/localPoiService';
import { getOfflineCorridorData } from '../services/offlineZoneService';
import {
  fetchCurrentRoadInfo,
  fetchNearbyRoadSigns,
  formatInchesToFeetInches,
} from '../services/roadSignService';
import {
  calculateTruckRoute,
  computeBearingDegrees,
  findRouteLowBridgeSign,
  getActiveNavigationTurn,
  getLiveRouteProgress,
  haversineMiles,
  isOffRoute,
  snapLocationToRoute,
} from '../services/routingService';
import { formatDistanceLabel } from '../services/unitService';
import { speakAlert } from '../services/voiceAlertService';
import { fetchNearbyWeatherAlerts, WeatherAdvisory } from '../services/weatherAlertService';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useLogStore } from '../store/useLogStore';
import {
  getEffectiveClearanceHeightInches,
  getEffectiveCompanyGovernorMph,
  getEffectiveCompanySpeedOffsetMph,
  isOverGovernedSpeed,
  useFleetStore,
} from '../store/useFleetStore';
import { useHazardStore } from '../store/useHazardStore';
import { getReviewSummary, useReviewStore } from '../store/useReviewStore';
import { useSafetyStore } from '../store/useSafetyStore';
import { useCommunityBridgeStore } from '../store/useCommunityBridgeStore';
import { logDiagnostic, setDiagnosticRemoteSink } from '../store/useDiagnosticsStore';
import { useRouteLearningStore } from '../store/useRouteLearningStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';
import {
  MapLayerFilter,
  RoadHazard,
  RoadSafetySegment,
  RoadSign,
  TruckRouteResult,
} from '../types/models';

interface MapScreenProps {
  onOpenTruckProfiles?: () => void;
  onOpenFinder?: (
    screen:
      | 'FLEET_SETTINGS'
      | 'FUEL_FINDER'
      | 'FOOD_FINDER'
      | 'DELIVERY_FINDER'
      | 'SERVICES_FINDER'
      | 'TRIP_LOG',
  ) => void;
}

const FILTER_CHIPS: {
  key: MapLayerFilter;
  label: string;
  icon: React.ComponentProps<typeof Icon>['name'];
}[] = [
  { key: 'FUEL', icon: 'gas-station-outline', label: 'Fuel' },
  { key: 'FOOD', icon: 'silverware-fork-knife', label: 'Food' },
  { key: 'PARKING', icon: 'parking', label: 'Parking' },
  { key: 'WEIGH_STATIONS', icon: 'scale-balance', label: 'Weigh Stations' },
  { key: 'HAZARDS', icon: 'alert-outline', label: 'Hazards' },
  { key: 'DELIVERIES', icon: 'package-variant-closed', label: 'Deliveries' },
  { key: 'SERVICES', icon: 'tools', label: 'Truck services' },
  { key: 'SIGNS', icon: 'sign-direction', label: 'Street & Hwy Signs' },
  { key: 'SAFETY', icon: 'shield-outline', label: 'Safety Alerts' },
];

function isWeighStationHazard(h: RoadHazard): boolean {
  return h.type === 'WEIGH_STATION_OPEN' || h.type === 'WEIGH_STATION_CLOSED';
}

// Admin Controls are strictly restricted to owner-device builds (pass EXPO_PUBLIC_OWNER_ADMIN=1).
// Public/GitHub/tester builds leave this false so Admin Controls never appear.
const IS_OWNER_ADMIN_BUILD = process.env.EXPO_PUBLIC_OWNER_ADMIN === '1';

export default function MapScreen({ onOpenTruckProfiles, onOpenFinder }: MapScreenProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = windowHeight < 530;
  const edge = Math.max(insets.left, insets.right, 12);
  const top = Math.max(insets.top, 10) + 4;
  const [bearing, setBearing] = useState(0);
  const [dockHeight, setDockHeight] = useState(compact ? 110 : 180);
  const menuMaxHeight = Math.max(124, windowHeight - top - insets.bottom - 116);
  const themeMode = useAppStore((s) => s.themeMode);
  const themePreference = useAppStore((s) => s.themePreference);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const cycleThemePreference = useAppStore((s) => s.cycleThemePreference);
  const syncAutoTheme = useAppStore((s) => s.syncAutoTheme);
  const theme = getTheme(themeMode);

  const activeLayers = useAppStore((s) => s.activeLayers);
  const toggleLayer = useAppStore((s) => s.toggleLayer);
  const selectedItem = useAppStore((s) => s.selectedItem);
  const setSelectedItem = useAppStore((s) => s.setSelectedItem);
  const routeStops = useAppStore((s) => s.routeStops);
  const removeRouteStop = useAppStore((s) => s.removeRouteStop);
  const completeCurrentStop = useAppStore((s) => s.completeCurrentStop);
  const destination = useAppStore((s) => s.destination);
  const setDestination = useAppStore((s) => s.setDestination);
  const hosRemainingMinutes = useAppStore((s) => s.hosRemainingMinutes);
  const breakDueMinutesRemaining = useAppStore((s) => s.breakDueMinutesRemaining);
  const hosSettings = useAppStore((s) => s.hosSettings);
  const takeThirtyMinBreak = useAppStore((s) => s.takeThirtyMinBreak);
  const tickHosMinute = useAppStore((s) => s.tickHosMinute);
  const serviceTierFilter = useAppStore((s) => s.serviceTierFilter);
  const voiceAlertsEnabled = useAppStore((s) => s.voiceAlertsEnabled);
  const toggleVoiceAlerts = useAppStore((s) => s.toggleVoiceAlerts);
  const unitMode = useAppStore((s) => s.unitMode);
  const toggleUnitMode = useAppStore((s) => s.toggleUnitMode);
  const offlineZones = useAppStore((s) => s.offlineZones);
  const mergeLivePois = useAppStore((s) => s.mergeLivePois);
  const setLastGpsLocation = useAppStore((s) => s.setLastGpsLocation);
  const fuelStations = usePricedFuelStations();
  const restaurants = useAppStore((s) => s.restaurants);
  const deliveries = useAppStore((s) => s.deliveries);
  const services = useAppStore((s) => s.services);

  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId],
  );
  const liveMileageTracker = useLogStore((s) => s.liveTracker);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const authSession = useAuthStore((s) => s.session);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');
  const canFleet = hasFeatureAccess(subscriptionTier, 'FLEET_MANAGEMENT');
  const canOffline = hasFeatureAccess(subscriptionTier, 'OFFLINE_ZONES');
  const canIfta = hasFeatureAccess(subscriptionTier, 'IFTA_LOG');
  const canCommercial = hasFeatureAccess(subscriptionTier, 'COMMERCIAL_TOOLS');
  const effectiveRigHeight = useMemo(
    () => getEffectiveClearanceHeightInches(activeProfile, fleetSettings),
    [activeProfile, fleetSettings],
  );
  const activeCompanyIdentity =
    authSession?.mode === 'FLEET_TRUCK'
      ? authSession.fleetCode || authSession.companyName
      : fleetSettings.companyName || fleetSettings.dotNumber;
  const activeCompanyGovernorMph = useMemo(
    () => getEffectiveCompanyGovernorMph(fleetSettings, activeCompanyIdentity),
    [fleetSettings, activeCompanyIdentity],
  );
  const activeCompanySpeedOffsetMph = useMemo(
    () => getEffectiveCompanySpeedOffsetMph(fleetSettings, activeCompanyIdentity),
    [fleetSettings, activeCompanyIdentity],
  );

  const hazards = useHazardStore((s) => s.hazards);
  const addHazard = useHazardStore((s) => s.addHazard);
  const pruneExpired = useHazardStore((s) => s.pruneExpired);
  const setHazards = useHazardStore((s) => s.setHazards);

  const segments = useSafetyStore((s) => s.segments);
  const submitSafetyVote = useSafetyStore((s) => s.submitSafetyVote);
  const reportBadRoad = useSafetyStore((s) => s.reportBadRoad);
  const setSegments = useSafetyStore((s) => s.setSegments);

  const mapRef = useRef<LeafletMapHandle | null>(null);
  const storedLastGps = useAppStore.getState().lastGpsLocation;
  const [currentLocation, setCurrentLocation] = useState(storedLastGps);
  const [currentSpeedMph, setCurrentSpeedMph] = useState(0);
  const [gpsSignalDegraded, setGpsSignalDegraded] = useState(false);
  const lastGoodGpsFixAtRef = useRef<number>(Date.now());
  const lastGoodSpeedMphRef = useRef<number>(0);
  const lastGoodHeadingRef = useRef<number>(0);
  const gpsDegradedLoggedRef = useRef<boolean>(false);
  const gpsLowAccLogAtRef = useRef<number>(0);
  const [heading, setHeading] = useState(0);
  const [centerCoord, setCenterCoord] = useState(storedLastGps);
  const [showLayersMenu, setShowLayersMenu] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [showDestinationModal, setShowDestinationModal] = useState(false);
  const [openPlanMode, setOpenPlanMode] = useState(false);
  const [arrivalPromptTarget, setArrivalPromptTarget] = useState<{
    id: string;
    label: string;
    isFinal: boolean;
  } | null>(null);
  const [dismissedArrivalId, setDismissedArrivalId] = useState<string | null>(null);
  const [showOfflineZones, setShowOfflineZones] = useState(false);
  const [showCloudSettings, setShowCloudSettings] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [paywallState, setPaywallState] = useState<{
    feature: PaidFeatureKey | null;
    pendingAction?: () => void;
  } | null>(null);
  const [showHazardModal, setShowHazardModal] = useState(false);
  const [showHosSettings, setShowHosSettings] = useState(false);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [loadingZonePrompt, setLoadingZonePrompt] = useState<{
    label: string;
    coordinate: { latitude: number; longitude: number };
    existing: import('../types/models').DeliveryLocation | null;
  } | null>(null);
  const [showLoadingZoneModal, setShowLoadingZoneModal] = useState(false);
  const [activeSafetySegment, setActiveSafetySegment] = useState<RoadSafetySegment | null>(null);
  const [routeResult, setRouteResult] = useState<TruckRouteResult | null>(null);
  const [roadSigns, setRoadSigns] = useState<RoadSign[]>([]);
  const [liveRoadSpeedLimit, setLiveRoadSpeedLimit] = useState<number | null>(null);
  const [tileRoadName, setTileRoadName] = useState<string | null>(null);
  const [liveRoadName, setLiveRoadName] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [weatherAlerts, setWeatherAlerts] = useState<WeatherAdvisory[]>([]);
  const [dismissedWeatherKey, setDismissedWeatherKey] = useState<string | null>(null);
  const [showTurnsModal, setShowTurnsModal] = useState(false);
  const [followMode, setFollowMode] = useState(false);
  const [isRerouting, setIsRerouting] = useState(false);
  const [clockTickMs, setClockTickMs] = useState(() => Date.now());
  const speedRef = useRef(currentSpeedMph);
  speedRef.current = currentSpeedMph;
  const lastRouteKeyRef = useRef<string>('');
  const lastDestinationKeyRef = useRef<string>('');
  const lastAutoFollowDestRef = useRef<string>('');
  const routePolylineRef = useRef<TruckRouteResult['polyline']>([]);
  const inFlightRequestIdRef = useRef<number>(0);
  const inFlightRouteSigRef = useRef<string>('');
  const lastRerouteAtRef = useRef<number>(0);
  const lastSpokenAlertRef = useRef<string>('');
  const chosenRouteOverrideRef = useRef<{ destKey: string; route: TruckRouteResult } | null>(null);
  const prevGpsCoordRef = useRef(storedLastGps);
  const lastSnapSegIdxRef = useRef<number>(-1);
  const lastStableHeadingRef = useRef<number>(0);
  const destinationRef = useRef(destination);
  destinationRef.current = destination;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const communityBridges = useCommunityBridgeStore((s) => s.bridges);
  const etaSamples = useRouteLearningStore((s) => s.etaSamples);
  const learnedEtaPaceFactor = useMemo(
    () => useRouteLearningStore.getState().getLearnedPaceFactor(),
    [etaSamples],
  );
  const tripStartRef = useRef<{
    destLabel: string;
    startedAtMs: number;
    estimatedMinutes: number;
    distanceMiles: number;
  } | null>(null);
  const roadSignsRef = useRef(roadSigns);
  roadSignsRef.current = roadSigns;
  const offlineZonesRef = useRef(offlineZones);
  offlineZonesRef.current = offlineZones;
  const communityBridgesRef = useRef(communityBridges);
  communityBridgesRef.current = communityBridges;
  const getAllKnownSigns = () => {
    const byId = new Map<string, RoadSign>();
    for (const z of offlineZonesRef.current) {
      for (const s of z.signs ?? []) byId.set(s.id, s);
    }
    for (const s of roadSignsRef.current) byId.set(s.id, s);
    for (const s of Object.values(communityBridgesRef.current)) {
      byId.set(s.id, s);
    }
    return Array.from(byId.values());
  };
  const voiceAlertsEnabledRef = useRef(voiceAlertsEnabled);
  voiceAlertsEnabledRef.current = voiceAlertsEnabled;
  const lastGovAlertAtRef = useRef<number>(0);

  // Hydrate offline pending sync queue and fetch nearby NWS truck weather advisories
  useEffect(() => {
    void loadPendingSyncQueue().then((cnt) => setPendingSyncCount(cnt));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchNearbyWeatherAlerts(currentLocation).then((alerts) => {
      if (cancelled) return;
      setWeatherAlerts(alerts);
      const urgent = alerts[0];
      if (
        urgent &&
        (urgent.severity === 'Extreme' ||
          urgent.severity === 'Severe' ||
          urgent.isWindOrChainHazard)
      ) {
        speakAlert(`Weather alert: ${urgent.event}`, voiceAlertsEnabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    Math.round(currentLocation.latitude * 10),
    Math.round(currentLocation.longitude * 10),
    voiceAlertsEnabled,
  ]);

  // Reuse the jurisdiction lookup for fuel prices and IFTA mileage.
  const [region, setRegion] = useState<string | null>();
  const fuelRefresh = useFuelMarket((s) => s.refresh);
  useRefreshFuelMarket(region);
  useEffect(() => {
    let cancelled = false;
    void fetchCurrentRegionStateCode(currentLocation).then((regionCode) => {
      if (cancelled) return;
      setRegion(regionCode);
      if (liveMileageTracker.active && regionCode) {
        useLogStore
          .getState()
          .updateLiveTrackerState(regionCode, activeProfile?.name ?? 'Truck Rig');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    liveMileageTracker.active,
    fuelRefresh,
    Math.round(currentLocation.latitude * (liveMileageTracker.active ? 50 : 10)),
    Math.round(currentLocation.longitude * (liveMileageTracker.active ? 50 : 10)),
    activeProfile?.name,
  ]);

  // Refresh clock ticker every 10s during active route so live arrival time stays exact
  useEffect(() => {
    if (!destination) return;
    setClockTickMs(Date.now());
    const id = setInterval(() => setClockTickMs(Date.now()), 10_000);
    return () => clearInterval(id);
  }, [destination]);

  // Spoken speed-governor warning when exceeding active company fleet cap
  useEffect(() => {
    if (!isOverGovernedSpeed(currentSpeedMph, fleetSettings, activeCompanyIdentity)) return;
    const now = Date.now();
    if (now - lastGovAlertAtRef.current < 30_000) return;
    lastGovAlertAtRef.current = now;
    const companyLabel =
      fleetSettings.companyName.trim() ||
      (authSession?.mode === 'FLEET_TRUCK' ? authSession.companyName : 'company');
    speakAlert(
      `Speed exceeds ${companyLabel} governed limit of ${activeCompanyGovernorMph} miles per hour`,
      voiceAlertsEnabled,
    );
  }, [
    currentSpeedMph,
    fleetSettings,
    activeCompanyIdentity,
    activeCompanyGovernorMph,
    authSession,
    voiceAlertsEnabled,
  ]);

  // Fetch nearby real road signs (staggered 450ms at cold launch so map tiles & splash stay smooth)
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchNearbyRoadSigns(currentLocation).then((signs) => {
        if (!cancelled) setRoadSigns(signs);
      });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [Math.round(currentLocation.latitude * 120), Math.round(currentLocation.longitude * 120)]);

  // Fetch current-road name & speed limit (~0.18 mi hysteresis) with heading alignment
  useEffect(() => {
    let cancelled = false;
    fetchCurrentRoadInfo(currentLocation, {
      heading,
      speedMph: speedRef.current,
    }).then((info) => {
      if (!cancelled) {
        setLiveRoadSpeedLimit(info.isEstimated ? null : info.speedMph);
        setLiveRoadName(info.roadRef ?? info.roadName);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [Math.round(currentLocation.latitude * 400), Math.round(currentLocation.longitude * 400)]);

  // Fetch real nearby Fuel, Rest Areas, Weigh Stations, and Food around live GPS (staggered 900ms at launch)
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchLivePoisNear(currentLocation).then((bundle) => {
        if (cancelled) return;
        mergeLivePois(bundle.fuelStations, bundle.restaurants, bundle.services);
        if (bundle.weighStations.length > 0) {
          const existingIds = new Set(useHazardStore.getState().hazards.map((h) => h.id));
          const newScales = bundle.weighStations.filter((w) => !existingIds.has(w.id));
          if (newScales.length > 0) {
            useHazardStore
              .getState()
              .setHazards([...useHazardStore.getState().hazards, ...newScales]);
          }
        }
      });
    }, 900);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    Math.round(currentLocation.latitude * 50),
    Math.round(currentLocation.longitude * 50),
    mergeLivePois,
  ]);

  // Prune expired hazards, tick HOS when driving, sync auto solar theme, and flush queued cloud syncs every 60s.
  // Reads prevGpsCoordRef so GPS updates do NOT tear down and recreate this interval every second.
  useEffect(() => {
    syncAutoTheme(prevGpsCoordRef.current);
    const timer = setInterval(() => {
      pruneExpired();
      tickHosMinute(speedRef.current);
      syncAutoTheme(prevGpsCoordRef.current);
      void flushPendingSync().then(() => {
        setPendingSyncCount(getPendingSyncCount());
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, [pruneExpired, tickHosMinute, syncAutoTheme]);

  // Subscribe to Firestore real-time updates (hazards, road conditions, reviews, shared bridges)
  useEffect(() => {
    setDiagnosticRemoteSink((entry) => {
      void persistDiagnosticEvent(entry);
    });
    const unsubHazards = subscribeHazards(setHazards);
    const unsubSafety = subscribeSafetySegments((incoming) => {
      if (Object.keys(incoming).length > 0) setSegments(incoming);
    });
    const unsubReviews = subscribeReviews(useReviewStore.getState().setReviews);
    const unsubBridges = subscribeCommunityBridges((list) => {
      useCommunityBridgeStore.getState().mergeSyncedBridges(list);
    });
    return () => {
      setDiagnosticRemoteSink(null);
      unsubHazards();
      unsubSafety();
      unsubReviews();
      unsubBridges();
    };
  }, [setHazards, setSegments]);

  // Live GPS tracking via expo-location
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let active = true;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || !active) return;

        const parseGpsSpeedMph = (rawSpeed: number | null | undefined): number => {
          if (typeof rawSpeed !== 'number' || !Number.isFinite(rawSpeed) || rawSpeed < 0.45) {
            return 0;
          }
          return Math.round(rawSpeed * 2.23694);
        };

        const lastKnown = await Location.getLastKnownPositionAsync();
        if (lastKnown && active) {
          const coords = {
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude,
          };
          setCurrentLocation(coords);
          setLastGpsLocation(coords);
          setCurrentSpeedMph(parseGpsSpeedMph(lastKnown.coords.speed));
          if (typeof lastKnown.coords.heading === 'number' && lastKnown.coords.heading >= 0) {
            setHeading(lastKnown.coords.heading);
          }
        }

        const initial = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (active) {
          const coords = {
            latitude: initial.coords.latitude,
            longitude: initial.coords.longitude,
          };
          setCurrentLocation(coords);
          setLastGpsLocation(coords);
          setCurrentSpeedMph(parseGpsSpeedMph(initial.coords.speed));
          if (typeof initial.coords.heading === 'number' && initial.coords.heading >= 0) {
            setHeading(initial.coords.heading);
          }
        }

        let lastPersistedGpsAt = 0;
        let lastPersistedCoord = lastKnown
          ? { latitude: lastKnown.coords.latitude, longitude: lastKnown.coords.longitude }
          : null;

        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000,
            distanceInterval: 3,
          },
          (loc) => {
            if (!active) return;
            const fixNow = Date.now();
            const accuracyM = typeof loc.coords.accuracy === 'number' ? loc.coords.accuracy : null;
            const fixAgeMs = fixNow - lastGoodGpsFixAtRef.current;

            // Reject noisy low-accuracy spikes while we already have a recent good GPS lock
            if (accuracyM !== null && accuracyM > 80 && fixAgeMs < 15_000) {
              if (fixNow - gpsLowAccLogAtRef.current > 20_000) {
                gpsLowAccLogAtRef.current = fixNow;
                logDiagnostic({
                  severity: 'WARN',
                  category: 'GPS',
                  event: 'GPS_LOW_ACCURACY_IGNORED',
                  message: `Ignored noisy GPS fix (±${Math.round(accuracyM)} m) — holding last lock / downloaded map.`,
                  lat: loc.coords.latitude,
                  lng: loc.coords.longitude,
                  meta: { accuracyMeters: Math.round(accuracyM) },
                });
              }
              setGpsSignalDegraded(true);
              return;
            }

            const coords = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
            };
            const prevGps = prevGpsCoordRef.current;
            const movedMiles = haversineMiles(prevGps, coords);
            const parsedMph = parseGpsSpeedMph(loc.coords.speed);

            // Clear weak-GPS state & log recovery when accurate lock returns
            if (gpsDegradedLoggedRef.current) {
              gpsDegradedLoggedRef.current = false;
              logDiagnostic({
                severity: 'INFO',
                category: 'GPS',
                event: 'GPS_SIGNAL_RESTORED',
                message: `GPS lock restored (±${accuracyM !== null ? Math.round(accuracyM) : '?'} m).`,
                lat: coords.latitude,
                lng: coords.longitude,
              });
            }
            setGpsSignalDegraded(false);
            lastGoodGpsFixAtRef.current = fixNow;
            lastGoodSpeedMphRef.current = parsedMph;

            setCurrentLocation(coords);
            // Throttle persisted AsyncStorage writes to >= 0.02 mi (~100 ft) or every 30s
            const movedFromSaved = lastPersistedCoord
              ? haversineMiles(lastPersistedCoord, coords)
              : Infinity;
            if (movedFromSaved >= 0.02 || fixNow - lastPersistedGpsAt >= 30_000) {
              lastPersistedGpsAt = fixNow;
              lastPersistedCoord = coords;
              setLastGpsLocation(coords);
            }
            setCurrentSpeedMph((prev) => (prev === parsedMph ? prev : parsedMph));

            if (typeof loc.coords.heading === 'number' && loc.coords.heading >= 0) {
              const roundedHdg = Math.round(loc.coords.heading);
              setHeading((prev) => (Math.round(prev) === roundedHdg ? prev : roundedHdg));
              lastGoodHeadingRef.current = loc.coords.heading;
            } else if (movedMiles >= 0.0018) {
              const brg = computeBearingDegrees(prevGps, coords);
              const roundedBrg = Math.round(brg);
              setHeading((prev) => (Math.round(prev) === roundedBrg ? prev : roundedBrg));
              lastGoodHeadingRef.current = brg;
            }
            if (movedMiles >= 0.0008) {
              prevGpsCoordRef.current = coords;
            }

            // Auto-start live GPS mileage logger whenever driving (>= 5 MPH) or actively routing
            const logState = useLogStore.getState();
            if (
              !logState.liveTracker.active &&
              !logState.liveMileageManuallyPaused &&
              (Boolean(destinationRef.current) || parsedMph >= 5)
            ) {
              logState.startLiveMileageTracker({
                label: destinationRef.current
                  ? `Route to ${destinationRef.current.label}`
                  : 'Live Drive',
                initialCoord: coords,
              });
            }
            useLogStore.getState().recordLiveGpsDelta(coords);
          },
        );
      } catch {
        // Keep fallback coordinates if location services are unavailable
      }
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  // Dead-reckoning & offline-map watchdog: when GPS stalls briefly while moving,
  // smoothly glide along the route/heading instead of stopping and violently jumping forward.
  useEffect(() => {
    const timer = setInterval(() => {
      const staleMs = Date.now() - lastGoodGpsFixAtRef.current;
      const movingFast = lastGoodSpeedMphRef.current >= 10;
      const hasRoute = Boolean(destinationRef.current) || routePolylineRef.current.length >= 2;
      if (!hasRoute && !movingFast) return;

      if (staleMs > 3000) {
        setGpsSignalDegraded(true);
        if (!gpsDegradedLoggedRef.current && staleMs > 5000) {
          gpsDegradedLoggedRef.current = true;
          const offlineMatch = offlineZonesRef.current.find(
            (z) => haversineMiles(prevGpsCoordRef.current, z.center) <= z.radiusMiles,
          );
          logDiagnostic({
            severity: 'WARN',
            category: 'GPS',
            event: 'GPS_SIGNAL_LOST',
            message: offlineMatch
              ? `GPS stalled ${(staleMs / 1000).toFixed(0)}s — falling back to downloaded map "${offlineMatch.name}" & dead-reckoning.`
              : `GPS stalled ${(staleMs / 1000).toFixed(0)}s — dead-reckoning along route until lock returns.`,
            lat: prevGpsCoordRef.current.latitude,
            lng: prevGpsCoordRef.current.longitude,
            meta: {
              offlineZone: offlineMatch?.name ?? null,
              lastSpeedMph: lastGoodSpeedMphRef.current,
            },
          });
        }
      }

      // Project smoothly forward up to 18s after last real GPS fix while cruising
      if (movingFast && staleMs >= 2500 && staleMs <= 18_000) {
        const dtHours = 1.0 / 3600;
        const stepMiles = lastGoodSpeedMphRef.current * dtHours;
        const cur = prevGpsCoordRef.current;
        const activeLine = routePolylineRef.current;
        const snapped =
          activeLine.length >= 2 ? snapLocationToRoute(cur, activeLine, 0.09) : null;
        const moveBearingDeg = snapped ? snapped.roadBearingDeg : lastGoodHeadingRef.current;
        const rad = (moveBearingDeg * Math.PI) / 180;
        const dLat = (stepMiles * Math.cos(rad)) / 69.0;
        const cosLat = Math.max(0.2, Math.cos((cur.latitude * Math.PI) / 180));
        const dLng = (stepMiles * Math.sin(rad)) / (69.172 * cosLat);
        const projected = { latitude: cur.latitude + dLat, longitude: cur.longitude + dLng };
        prevGpsCoordRef.current = projected;
        setCurrentLocation(projected);
        if (snapped) {
          setHeading(snapped.roadBearingDeg);
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Automatically enable Follow Mode & keep screen awake while actively navigating a destination
  useEffect(() => {
    if (!destination) {
      lastAutoFollowDestRef.current = '';
      setFollowMode(false);
      void setNavigationKeepAwake(false);
      return;
    }
    void setNavigationKeepAwake(true);
    const destKey = `${destination.label}|${destination.coordinate.latitude}|${destination.coordinate.longitude}`;
    if (destKey !== lastAutoFollowDestRef.current) {
      lastAutoFollowDestRef.current = destKey;
      setFollowMode(true);
    }
    return () => {
      void setNavigationKeepAwake(false);
    };
  }, [destination]);

  // Recalculate truck route when destination/stops/profile/avoid list change OR driver drifts off-route (>0.075 mi)
  // Uses request tokens + refs instead of effect-cleanup cancellation so 2s GPS updates never abort in-flight fetches.
  useEffect(() => {
    if (!destination) {
      inFlightRequestIdRef.current += 1;
      inFlightRouteSigRef.current = '';
      lastRouteKeyRef.current = '';
      lastDestinationKeyRef.current = '';
      lastSpokenAlertRef.current = '';
      routePolylineRef.current = [];
      setIsRerouting(false);
      setRouteResult(null);
      return;
    }

    const destKey = `${destination.label}|${destination.coordinate.latitude}|${destination.coordinate.longitude}`;
    if (destKey !== lastDestinationKeyRef.current) {
      routePolylineRef.current = [];
      lastSpokenAlertRef.current = '';
    }

    const avoidIds =
      fleetSettings.fleetEnabled && !fleetSettings.autoAvoidFlaggedRoads
        ? []
        : Object.values(segments)
            .filter((s) => s.safetyScore < 40)
            .map((s) => s.segmentId);
    const effectiveProfile = activeProfile
      ? { ...activeProfile, heightInches: effectiveRigHeight }
      : null;
    const effectiveStops = canMultiStop ? routeStops : [];
    const routeKey = JSON.stringify([
      destination.label,
      destination.coordinate.latitude,
      destination.coordinate.longitude,
      effectiveStops.map((s) => s.id),
      activeProfile?.id,
      effectiveRigHeight,
      avoidIds,
    ]);

    const paramsChanged = routeKey !== lastRouteKeyRef.current;
    const hasPolyline = routePolylineRef.current.length >= 2;

    if (
      paramsChanged &&
      chosenRouteOverrideRef.current &&
      chosenRouteOverrideRef.current.destKey === destKey
    ) {
      const preselected = chosenRouteOverrideRef.current.route;
      chosenRouteOverrideRef.current = null;
      lastRouteKeyRef.current = routeKey;
      lastDestinationKeyRef.current = destKey;
      routePolylineRef.current = preselected.polyline;
      setRouteResult(preselected);
      setFollowMode(true);
      mapRef.current?.recenter();
      return;
    }

    const driftedOffRoute =
      !paramsChanged && hasPolyline && isOffRoute(currentLocation, routePolylineRef.current, 0.075);

    if (!paramsChanged && !driftedOffRoute) return;

    const now = Date.now();
    if (driftedOffRoute && now - lastRerouteAtRef.current < 5000) {
      return;
    }

    const requestSig = `${routeKey}|${driftedOffRoute ? 'reroute' : 'route'}`;
    if (inFlightRouteSigRef.current === requestSig) {
      return;
    }

    const requestId = ++inFlightRequestIdRef.current;
    inFlightRouteSigRef.current = requestSig;
    if (driftedOffRoute) {
      const distToDestMiles = haversineMiles(currentLocation, destination.coordinate);
      // Skip noisy reroute spam when already maneuvering inside the destination lot
      if (distToDestMiles <= 0.25) {
        return;
      }
      lastRerouteAtRef.current = now;
      setIsRerouting(true);
      speakAlert('Off route, rerouting', voiceAlertsEnabledRef.current);
      const devKind = distToDestMiles <= 0.45 ? 'ARRIVAL_LOT' : 'CORRIDOR_DETOUR';
      const devRec = useRouteLearningStore.getState().recordDeviation({
        lat: currentLocation.latitude,
        lng: currentLocation.longitude,
        destinationLabel: destination.label,
        kind: devKind,
        distanceToDestMiles: distToDestMiles,
        truckName: effectiveProfile?.name,
        rigHeightInches: effectiveProfile?.heightInches,
      });
      void persistRouteDeviation(devRec);
      logDiagnostic({
        severity: 'INFO',
        category: 'TRIP',
        event: 'TRIP_REROUTE',
        message: `Driver went off route toward ${destination.label}; recalculating (${devKind}, ${distToDestMiles.toFixed(1)} mi left, hit #${devRec.hitCount}).`,
        truckName: effectiveProfile?.name,
        rigHeightInches: effectiveProfile?.heightInches,
        lat: currentLocation.latitude,
        lng: currentLocation.longitude,
      });
    }

    calculateTruckRoute({
      origin: currentLocation,
      destination: destination.coordinate,
      destinationLabel: destination.label,
      stops: effectiveStops,
      truckProfile: effectiveProfile,
      avoidSegmentIds: avoidIds,
      roadSigns: getAllKnownSigns(),
      safetySegments: Object.values(segmentsRef.current),
    })
      .then((res) => {
        if (requestId !== inFlightRequestIdRef.current || !destinationRef.current || !res) {
          return;
        }
        // In cell dead zones, never overwrite a real active route with a fake MOCK fallback
        if (res.isMocked && routePolylineRef.current.length > 2) {
          const distToDestMiles = haversineMiles(currentLocation, destination.coordinate);
          const deadZoneRec = useRouteLearningStore.getState().recordDeviation({
            lat: currentLocation.latitude,
            lng: currentLocation.longitude,
            destinationLabel: destination.label,
            kind: 'OFFLINE_DEAD_ZONE',
            distanceToDestMiles: distToDestMiles,
            truckName: effectiveProfile?.name,
            rigHeightInches: effectiveProfile?.heightInches,
            note: 'Kept last real route polyline while offline.',
          });
          void persistRouteDeviation(deadZoneRec);
          logDiagnostic({
            severity: 'WARN',
            category: 'API',
            event: 'OFFLINE_REROUTE_KEPT_LAST_ROUTE',
            message: `No cell signal while rerouting to ${destination.label} — kept existing real route instead of MOCK fallback.`,
            truckName: effectiveProfile?.name,
            rigHeightInches: effectiveProfile?.heightInches,
            lat: currentLocation.latitude,
            lng: currentLocation.longitude,
          });
          return;
        }
        const isFirstRouteForDest = routePolylineRef.current.length === 0;
        lastRouteKeyRef.current = routeKey;
        lastDestinationKeyRef.current = destKey;
        routePolylineRef.current = res.polyline;
        if (isFirstRouteForDest && destinationRef.current) {
          tripStartRef.current = {
            destLabel: destinationRef.current.label,
            startedAtMs: Date.now(),
            estimatedMinutes: res.durationMinutes,
            distanceMiles: res.distanceMiles,
          };
        }
        setRouteResult(res);
        if (isFirstRouteForDest) {
          setFollowMode(true);
          mapRef.current?.recenter();
        }
        const isActualRouteAlert =
          res.clearanceWarning && !res.clearanceWarning.startsWith('Over-height');
        if (isActualRouteAlert && res.clearanceWarning !== lastSpokenAlertRef.current) {
          lastSpokenAlertRef.current = res.clearanceWarning ?? '';
          if (res.clearanceWarning) {
            speakAlert(res.clearanceWarning, voiceAlertsEnabledRef.current);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (inFlightRequestIdRef.current === requestId) {
          inFlightRouteSigRef.current = '';
          setIsRerouting(false);
        }
      });
  }, [
    currentLocation,
    activeProfile,
    effectiveRigHeight,
    fleetSettings.fleetEnabled,
    fleetSettings.autoAvoidFlaggedRoads,
    routeStops,
    canMultiStop,
    destination,
    segments,
  ]);

  const roadSnap = useMemo(() => {
    if (!destination || !routeResult || routeResult.polyline.length < 2) {
      lastSnapSegIdxRef.current = -1;
      return null;
    }
    const snapped = snapLocationToRoute(
      currentLocation,
      routeResult.polyline,
      0.065,
      lastSnapSegIdxRef.current >= 0 ? lastSnapSegIdxRef.current : undefined,
    );
    if (snapped) {
      lastSnapSegIdxRef.current = snapped.segmentIndex;
    }
    return snapped;
  }, [destination, currentLocation, routeResult]);

  const displayNavLocation = roadSnap ? roadSnap.snappedCoord : currentLocation;
  const displayNavHeading = useMemo(() => {
    // When stationary or creeping (< 2 MPH), keep the last stable heading so the map never flips north/south
    if (currentSpeedMph < 2 && lastStableHeadingRef.current !== 0) {
      return lastStableHeadingRef.current;
    }
    const nextHeading = roadSnap ? roadSnap.roadBearingDeg : heading;
    if (Number.isFinite(nextHeading) && nextHeading >= 0) {
      lastStableHeadingRef.current = nextHeading;
      return nextHeading;
    }
    return lastStableHeadingRef.current;
  }, [roadSnap, heading, currentSpeedMph]);

  const activeNavigationTurn = useMemo(
    () => getActiveNavigationTurn(displayNavLocation, routeResult),
    [displayNavLocation, routeResult],
  );

  const activeTurnLanes = activeNavigationTurn?.lanes ?? [];
  const activeTurnDistanceMiles =
    activeNavigationTurn?.distanceMiles ?? routeResult?.nextTurnDistanceMiles;
  const isApproachingIntersection =
    destination &&
    activeTurnDistanceMiles != null &&
    activeTurnDistanceMiles <= 0.35 &&
    activeTurnLanes.length > 0;

  // Arrival detection for current stop or final destination (requires confirmation before advancing)
  const activeNextStop = canMultiStop ? (routeStops[0] ?? null) : null;
  const activeTargetId = activeNextStop
    ? activeNextStop.id
    : destination
      ? `dest-${destination.label}`
      : null;
  const activeTargetLabel = activeNextStop ? activeNextStop.label : (destination?.label ?? null);

  // Automatically clear arrival & dock prompts whenever the user inputs a new destination or advances to a new stop
  const prevTargetKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const nextKey = destination?.label ? `${destination.label}|${activeTargetId ?? ''}` : null;
    if (nextKey && prevTargetKeyRef.current !== nextKey) {
      setArrivalPromptTarget(null);
      setDismissedArrivalId(null);
      setLoadingZonePrompt(null);
      setShowLoadingZoneModal(false);
    }
    prevTargetKeyRef.current = nextKey;
  }, [destination?.label, activeTargetId]);

  // Optional dock prompt auto-clears after 45s if the driver ignores it
  useEffect(() => {
    if (!loadingZonePrompt || showLoadingZoneModal) return;
    const timer = setTimeout(() => {
      setLoadingZonePrompt(null);
    }, 45_000);
    return () => clearTimeout(timer);
  }, [loadingZonePrompt, showLoadingZoneModal]);

  useEffect(() => {
    if (!destination || !activeTargetId || !activeTargetLabel) {
      setArrivalPromptTarget(null);
      return;
    }
    const targetCoord = activeNextStop
      ? { latitude: activeNextStop.latitude, longitude: activeNextStop.longitude }
      : destination.coordinate;
    const distMiles = haversineMiles(currentLocation, targetCoord);

    if (distMiles <= 0.25 && dismissedArrivalId !== activeTargetId) {
      setArrivalPromptTarget({
        id: activeTargetId,
        label: activeTargetLabel,
        isFinal: !activeNextStop,
      });
    } else if (distMiles > 0.35) {
      setArrivalPromptTarget(null);
      if (dismissedArrivalId === activeTargetId) {
        setDismissedArrivalId(null);
      }
      if (!showLoadingZoneModal) {
        setLoadingZonePrompt(null);
      }
    }
  }, [
    currentLocation,
    destination,
    activeNextStop,
    activeTargetId,
    activeTargetLabel,
    dismissedArrivalId,
    showLoadingZoneModal,
  ]);

  const showFuel = activeLayers.includes('FUEL');
  const showFood = activeLayers.includes('FOOD');
  const showParking = activeLayers.includes('PARKING');
  const showWeigh = activeLayers.includes('WEIGH_STATIONS');
  const showHazards = activeLayers.includes('HAZARDS');
  const showDeliveries = activeLayers.includes('DELIVERIES');
  const showServices = activeLayers.includes('SERVICES');
  const showSigns = activeLayers.includes('SIGNS');
  const showSafety = activeLayers.includes('SAFETY');

  const offlineCorridor = useMemo(
    () => getOfflineCorridorData(currentLocation, offlineZones),
    [currentLocation, offlineZones],
  );
  const matchedOfflineZone = useMemo(
    () =>
      offlineZones.find(
        (z) => haversineMiles(currentLocation, z.center) <= z.radiusMiles,
      ) ?? null,
    [currentLocation, offlineZones],
  );

  const visibleHazards = useMemo(() => {
    const now = Date.now();
    return hazards.filter((h) => {
      if (h.expiresAt <= now) return false;
      if (haversineMiles(currentLocation, { latitude: h.latitude, longitude: h.longitude }) > 120) {
        return false;
      }
      if (isWeighStationHazard(h)) return showWeigh;
      if (h.type === 'PARKING_FULL') return showParking || showHazards;
      return showHazards;
    });
  }, [hazards, currentLocation, showWeigh, showParking, showHazards]);

  const visibleFuel = useMemo(() => {
    const byId = new Map<string, (typeof fuelStations)[number]>();
    for (const f of offlineCorridor.fuelStations) byId.set(f.id, f);
    for (const f of fuelStations) byId.set(f.id, f);
    const nearby = Array.from(byId.values()).filter(
      (f) =>
        haversineMiles(currentLocation, { latitude: f.latitude, longitude: f.longitude }) <= 75,
    );
    if (showFuel) return nearby;
    if (showParking) {
      return nearby.filter((f) => f.amenities.includes('OVERNIGHT_PARKING'));
    }
    return [];
  }, [fuelStations, offlineCorridor.fuelStations, currentLocation, showFuel, showParking]);

  const reviews = useReviewStore((s) => s.reviews);

  const visibleRestaurants = useMemo(() => {
    if (!showFood) return [];
    return restaurants
      .filter(
        (r) =>
          haversineMiles(currentLocation, { latitude: r.latitude, longitude: r.longitude }) <= 50,
      )
      .map((r) => {
        const rev = getReviewSummary(r.id, reviews);
        return {
          ...r,
          driverRating: rev.avgRating ?? 0,
        };
      });
  }, [restaurants, reviews, showFood, currentLocation]);

  const visibleDeliveries = useMemo(() => {
    if (!showDeliveries) return [];
    return deliveries.filter(
      (d) =>
        haversineMiles(currentLocation, {
          latitude: d.truckEntranceLat,
          longitude: d.truckEntranceLng,
        }) <= 75,
    );
  }, [deliveries, showDeliveries, currentLocation]);

  const visibleServices = useMemo(() => {
    if (!showServices) return [];
    const byId = new Map<string, (typeof services)[number]>();
    for (const s of offlineCorridor.services) byId.set(s.id, s);
    for (const s of services) byId.set(s.id, s);
    const nearby = Array.from(byId.values()).filter(
      (s) =>
        haversineMiles(currentLocation, { latitude: s.latitude, longitude: s.longitude }) <= 75,
    );
    if (serviceTierFilter === 'ALL') return nearby;
    return nearby.filter((s) => s.tier === serviceTierFilter);
  }, [services, offlineCorridor.services, currentLocation, showServices, serviceTierFilter]);

  const hosHours = Math.floor(hosRemainingMinutes / 60);
  const hosMins = hosRemainingMinutes % 60;

  const liveRouteProgress = useMemo(
    () =>
      destination
        ? getLiveRouteProgress(
            currentLocation,
            routeResult,
            currentSpeedMph,
            clockTickMs,
            activeCompanySpeedOffsetMph,
            activeCompanyGovernorMph,
            learnedEtaPaceFactor,
          )
        : null,
    [
      destination,
      currentLocation,
      routeResult,
      currentSpeedMph,
      clockTickMs,
      activeCompanySpeedOffsetMph,
      activeCompanyGovernorMph,
      learnedEtaPaceFactor,
    ],
  );

  const arrivalTimeLabel = useMemo(() => {
    if (!destination || !liveRouteProgress) return '--:--';
    const eta = new Date(liveRouteProgress.arrivalTimestampMs);
    return eta.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }, [destination, liveRouteProgress]);

  const mergedSigns = useMemo(() => {
    const byId = new Map<string, RoadSign>();
    for (const s of offlineCorridor.signs) byId.set(s.id, s);
    for (const s of Object.values(communityBridges)) byId.set(s.id, s);
    for (const s of roadSigns) byId.set(s.id, s);
    for (const seg of Object.values(segments)) {
      if (typeof seg.reportedMaxHeightInches === 'number' && seg.coordinates.length > 0) {
        const pt = seg.coordinates[Math.floor(seg.coordinates.length / 2)];
        if (haversineMiles(currentLocation, pt) <= 75) {
          byId.set(`seg-bridge-${seg.segmentId}`, {
            id: `seg-bridge-${seg.segmentId}`,
            kind: 'LOW_CLEARANCE',
            label: formatInchesToFeetInches(seg.reportedMaxHeightInches),
            heightInches: seg.reportedMaxHeightInches,
            latitude: pt.latitude,
            longitude: pt.longitude,
          });
        }
      }
    }
    return Array.from(byId.values());
  }, [offlineCorridor.signs, communityBridges, roadSigns, segments, currentLocation]);

  // A route estimate, the zone center and nearby signs can all be on a
  // different road. Only present an explicit current-road value as the limit.
  const nearbySpeedLimit = liveRoadSpeedLimit;

  const onRouteLowBridgeSign = useMemo(() => {
    if (!destination || !routeResult || routeResult.polyline.length < 2) {
      return null;
    }
    return findRouteLowBridgeSign(routeResult.polyline, effectiveRigHeight, mergedSigns, 0.08);
  }, [destination, routeResult, mergedSigns, effectiveRigHeight]);

  const activeClearanceAlert = useMemo(() => {
    if (!destination) return null;
    if (onRouteLowBridgeSign) {
      return `Low clearance on route (${onRouteLowBridgeSign.label}) for your rig`;
    }
    const routeWarn = routeResult?.clearanceWarning ?? null;
    if (routeWarn && !routeWarn.startsWith('Over-height')) {
      return routeWarn;
    }
    return null;
  }, [destination, onRouteLowBridgeSign, routeResult?.clearanceWarning]);

  const visibleSafetySegments = useMemo(() => {
    if (!showSafety) return [];
    return Object.values(segments).filter((seg) =>
      seg.coordinates.some((pt) => haversineMiles(currentLocation, pt) <= 150),
    );
  }, [segments, showSafety, currentLocation]);

  const menuOpen = showLayersMenu || showQuickMenu;
  const closeMenus = () => {
    setShowQuickMenu(false);
    setShowLayersMenu(false);
  };
  const openSearch = () => {
    closeMenus();
    setOpenPlanMode(false);
    setShowDestinationModal(true);
  };
  const openTurns = () => {
    closeMenus();
    setShowTurnsModal(true);
  };
  const lowHos = hosRemainingMinutes <= hosSettings.lowDriveAlertMinutes;
  const alerts =
    arrivalPromptTarget ||
    (loadingZonePrompt && !showLoadingZoneModal) ||
    gpsSignalDegraded ||
    (isRerouting && destination) ||
    activeClearanceAlert ||
    lowHos ||
    breakDueMinutesRemaining <= hosSettings.lowBreakAlertMinutes ||
    weatherAlerts[0];
  const duration = liveRouteProgress?.remainingDurationMinutes;
  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <View
        style={[
          StyleSheet.absoluteFill,
          { bottom: menuOpen || selectedItem ? 0 : Math.max(0, dockHeight - (compact ? 26 : 54)) },
        ]}
      >
        <LeafletMap
          onRoadName={setTileRoadName}
          ref={mapRef}
          initialLat={currentLocation.latitude}
          initialLng={currentLocation.longitude}
          currentLocation={displayNavLocation}
          heading={displayNavHeading}
          themeMode={themeMode}
          routePolyline={routeResult?.polyline ?? []}
          safetySegments={visibleSafetySegments}
          fuelStations={visibleFuel}
          restaurants={visibleRestaurants}
          deliveries={visibleDeliveries}
          hazards={visibleHazards}
          services={visibleServices}
          roadSigns={showSigns ? mergedSigns : []}
          houseNumbers={[]}
          activeTruckHeightInches={activeProfile?.heightInches}
          currentRoadLabel={liveRoadName}
          followMode={followMode}
          speedMph={currentSpeedMph}
          nextTurnDistanceMiles={
            destination
              ? (activeNavigationTurn?.distanceMiles ?? routeResult?.nextTurnDistanceMiles ?? null)
              : null
          }
          hasActiveRoute={Boolean(destination)}
          activeTurn={
            destination && activeNavigationTurn
              ? {
                  coordinate: activeNavigationTurn.coordinate,
                  arrow: activeNavigationTurn.arrow,
                }
              : null
          }
          onUserPan={() => setFollowMode(false)}
          onSelectFuel={(id) => {
            const item = visibleFuel.find((f) => f.id === id);
            if (item) setSelectedItem({ kind: 'FUEL', item });
          }}
          onSelectFood={(id) => {
            const item = restaurants.find((r) => r.id === id);
            if (item) setSelectedItem({ kind: 'FOOD', item });
          }}
          onSelectDelivery={(id) => {
            const item = deliveries.find((d) => d.id === id);
            if (item) setSelectedItem({ kind: 'DELIVERY', item });
          }}
          onSelectHazard={(id) => {
            const item = hazards.find((h) => h.id === id);
            if (item) setSelectedItem({ kind: 'HAZARD', item });
          }}
          onSelectService={(id) => {
            const item = services.find((s) => s.id === id);
            if (item) setSelectedItem({ kind: 'SERVICE', item });
          }}
          onSelectSegment={(segmentId) => {
            const seg = segments[segmentId];
            if (seg) {
              setActiveSafetySegment(seg);
              setShowSafetyModal(true);
            }
          }}
          onCenterChange={(latitude, longitude, angle) => {
            setBearing(angle || 0);
            setCenterCoord({ latitude, longitude });
          }}
          onMapPress={() => {
            setSelectedItem(null);
            setShowLayersMenu(false);
            setShowQuickMenu(false);
          }}
        />
      </View>
      {!selectedItem && !menuOpen && (
        <View
          style={[
            styles.dock,
            { paddingBottom: insets.bottom, paddingHorizontal: Math.max(0, edge - 12) },
          ]}
          onLayout={({ nativeEvent }) => setDockHeight(nativeEvent.layout.height)}
        >
          <DriveDock
            speed={
              <SpeedLimitHUD
                currentSpeedMph={currentSpeedMph}
                truckSpeedLimitMph={nearbySpeedLimit}
                governedSpeedMph={activeCompanyGovernorMph}
                unitMode={unitMode}
              />
            }
            road={
              liveRoadName ||
              tileRoadName ||
              activeTargetLabel ||
              (region ? region + ' roads' : 'On the road')
            }
            mode={destination ? 'On route' : 'Free drive'}
            profile={activeProfile}
            hos={hosHours + 'h ' + hosMins + 'm'}
            low={lowHos}
            openProfile={() => onOpenTruckProfiles?.()}
            openHos={() => setShowHosSettings(true)}
            openRoad={destination ? openTurns : openSearch}
            report={() => setShowHazardModal(true)}
            trip={
              destination
                ? {
                    eta: arrivalTimeLabel,
                    duration:
                      duration == null
                        ? 'Calculating'
                        : Math.floor(duration / 60) + 'h ' + (duration % 60) + 'm',
                    distance: liveRouteProgress
                      ? formatDistanceLabel(liveRouteProgress.remainingDistanceMiles, unitMode)
                      : '–',
                    end: () => setDestination(null),
                  }
                : undefined
            }
          />
        </View>
      )}
      {!selectedItem && !menuOpen && (
        <View style={{ position: 'absolute', right: edge, bottom: dockHeight + 16 }}>
          <ZoomRail
            theme={theme}
            compact={compact}
            following={followMode}
            zoomIn={() => mapRef.current?.zoomIn()}
            zoomOut={() => mapRef.current?.zoomOut()}
            recenter={() => {
              setFollowMode(true);
              mapRef.current?.recenter();
            }}
          />
        </View>
      )}
      {menuOpen && (
        <Pressable
          accessibilityLabel="Close menu"
          onPress={closeMenus}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(26,26,22,0.36)' }]}
        />
      )}
      {!selectedItem && (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top, left: edge, right: edge, gap: 10 }}
        >
          <DriveBar
            theme={theme}
            menu={showQuickMenu}
            layers={showLayersMenu}
            count={activeLayers.length}
            onMenu={() => {
              setShowLayersMenu(false);
              setShowQuickMenu((v) => !v);
            }}
            onLayers={() => {
              setShowQuickMenu(false);
              setShowLayersMenu((v) => !v);
            }}
            onSearch={destination ? openTurns : openSearch}
            instruction={
              destination
                ? activeNavigationTurn?.instruction ||
                  routeResult?.nextTurnInstruction ||
                  activeTargetLabel ||
                  'Routing…'
                : undefined
            }
            turn={activeNavigationTurn?.arrow ?? routeResult?.nextTurnArrow}
            distance={
              destination && activeTurnDistanceMiles != null
                ? formatDistanceLabel(activeTurnDistanceMiles, unitMode)
                : undefined
            }
          />
          {!menuOpen && (
            <View
              pointerEvents="box-none"
              style={{ flexDirection: 'row', gap: 8, marginRight: compact ? 155 : 52 }}
            >
              <Compass
                bearing={bearing}
                reset={() => {
                  setFollowMode(false);
                  mapRef.current?.northUp();
                }}
              />
              {(alerts || isApproachingIntersection) && (
                <ScrollView
                  style={{
                    maxHeight: Math.max(88, windowHeight - top - dockHeight - 110),
                    flex: 1,
                  }}
                  contentContainerStyle={{ gap: 6 }}
                >
                  {isApproachingIntersection && (
                    <View style={styles.lanes}>
                      {activeTurnLanes.map((lane, index) => (
                        <Text
                          key={index}
                          style={{
                            fontSize: 24,
                            fontWeight: '900',
                            color: lane.valid ? p.orange : p.linen,
                          }}
                        >
                          {lane.arrow}
                        </Text>
                      ))}
                    </View>
                  )}
                  {arrivalPromptTarget && (
                    <View
                      style={[
                        styles.clearanceBanner,
                        {
                          backgroundColor: '#2C2C26',
                          borderWidth: 1.5,
                          borderColor: '#C9C59D',
                          gap: 8,
                        },
                      ]}
                    >
                      <Text style={styles.clearanceText}>
                        Arrived at {arrivalPromptTarget.label}?
                      </Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          gap: 8,
                          justifyContent: 'center',
                        }}
                      >
                        <Pressable
                          onPress={() => {
                            const arrivedLabel = arrivalPromptTarget.label;
                            const matchedStop = routeStops.find(
                              (s) => s.id === arrivalPromptTarget.id,
                            );
                            const arrivedCoord =
                              matchedStop ?? destination?.coordinate ?? currentLocation;
                            const isFuelOrFoodStop =
                              matchedStop?.kind === 'FUEL' ||
                              matchedStop?.kind === 'FOOD' ||
                              fuelStations.some(
                                (f) =>
                                  haversineMiles(arrivedCoord, {
                                    latitude: f.latitude,
                                    longitude: f.longitude,
                                  }) <= 0.15,
                              ) ||
                              restaurants.some(
                                (r) =>
                                  haversineMiles(arrivedCoord, {
                                    latitude: r.latitude,
                                    longitude: r.longitude,
                                  }) <= 0.15,
                              );
                            const finishedLabel = destination?.label ?? arrivalPromptTarget.label;
                            const finishedMiles = routeResult?.distanceMiles ?? 0;
                            const truckName = activeProfile?.name ?? 'Truck Rig';
                            const res = completeCurrentStop();
                            setArrivalPromptTarget(null);
                            setDismissedArrivalId(null);
                            if (res.routeCompleted) {
                              useLogStore.getState().recordTrip({
                                destinationLabel: finishedLabel,
                                distanceMiles: finishedMiles,
                                truckName,
                              });
                              const started = tripStartRef.current;
                              tripStartRef.current = null;
                              if (started && started.destLabel === finishedLabel) {
                                const actualMins = (Date.now() - started.startedAtMs) / 60_000;
                                const sample = useRouteLearningStore.getState().recordEtaSample({
                                  destinationLabel: finishedLabel,
                                  distanceMiles: Math.max(started.distanceMiles, finishedMiles),
                                  estimatedMinutes: started.estimatedMinutes,
                                  actualMinutes: actualMins,
                                  truckName,
                                });
                                if (sample) {
                                  const nextFactor = useRouteLearningStore
                                    .getState()
                                    .getLearnedPaceFactor();
                                  logDiagnostic({
                                    severity: 'INFO',
                                    category: 'TRIP',
                                    event: 'ETA_CALIBRATED',
                                    message: `Learned pace from drive to ${finishedLabel}: est ${sample.estimatedMinutes} min vs actual ${sample.actualMinutes} min (${sample.ratio.toFixed(2)}x). New ETA factor: ${nextFactor.toFixed(2)}x.`,
                                    truckName,
                                    rigHeightInches: activeProfile?.heightInches,
                                    meta: {
                                      estimatedMinutes: sample.estimatedMinutes,
                                      actualMinutes: sample.actualMinutes,
                                      sampleRatio: sample.ratio,
                                      paceFactor: nextFactor,
                                    },
                                  });
                                }
                              }
                            }
                            if (!isFuelOrFoodStop) {
                              const existingDock =
                                deliveries.find(
                                  (d) =>
                                    haversineMiles(arrivedCoord, {
                                      latitude: d.truckEntranceLat,
                                      longitude: d.truckEntranceLng,
                                    }) <= 0.2 ||
                                    d.name.toLowerCase() === arrivedLabel.toLowerCase(),
                                ) ?? null;
                              setLoadingZonePrompt({
                                label: arrivedLabel,
                                coordinate: arrivedCoord,
                                existing: existingDock,
                              });
                            }
                            const msg = res.routeCompleted
                              ? 'Route completed and logged'
                              : `Proceeding to ${res.nextTargetLabel ?? 'next stop'}`;
                            speakAlert(msg, voiceAlertsEnabled);
                          }}
                          style={{
                            backgroundColor: '#3E613B',
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 10,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 13 }}>
                            {arrivalPromptTarget.isFinal
                              ? '✓ Confirm Arrival & Finish'
                              : `✓ Confirm & Next (${routeStops[1]?.label ?? destination?.label ?? 'Next'})`}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setDismissedArrivalId(arrivalPromptTarget.id);
                            setArrivalPromptTarget(null);
                          }}
                          style={{
                            backgroundColor: 'rgba(255,255,255,0.16)',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 10,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '800', fontSize: 13 }}>
                            Not Yet
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {loadingZonePrompt && !showLoadingZoneModal && (
                    <View
                      style={[
                        styles.clearanceBanner,
                        {
                          backgroundColor: '#2C2C26',
                          borderWidth: 1.5,
                          borderColor: '#FE6C16',
                          gap: 8,
                        },
                      ]}
                    >
                      <Text style={styles.clearanceText}>
                        Is {loadingZonePrompt.label} a loading zone / dock?
                      </Text>
                      <Text
                        style={{
                          color: '#CBC3B3',
                          fontSize: 12,
                          textAlign: 'center',
                          fontWeight: '600',
                        }}
                      >
                        {loadingZonePrompt.existing
                          ? `Dock info exists${loadingZonePrompt.existing.dockNumbers ? ` (${loadingZonePrompt.existing.dockNumbers})` : ''} — update if needed.`
                          : 'Add dock doors, lot entry directions, and check-in notes for drivers.'}
                      </Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          gap: 8,
                          justifyContent: 'center',
                        }}
                      >
                        <Pressable
                          onPress={() => setShowLoadingZoneModal(true)}
                          style={{
                            backgroundColor: '#A73D09',
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 10,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 13 }}>
                            {loadingZonePrompt.existing ? 'Edit Dock Info' : '➕ Add Dock Info'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setLoadingZonePrompt(null)}
                          style={{
                            backgroundColor: 'rgba(255,255,255,0.16)',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 10,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '800', fontSize: 13 }}>
                            {loadingZonePrompt.existing ? 'Done' : 'No, Skip'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {gpsSignalDegraded && (
                    <View
                      style={[
                        styles.clearanceBanner,
                        { backgroundColor: '#78350F', borderColor: '#FFBF32', borderWidth: 1 },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.clearanceText, { color: '#FEF3C7' }]}>
                          {matchedOfflineZone
                            ? `📡 Weak GPS · Using downloaded map (${matchedOfflineZone.name})`
                            : '📡 Weak GPS · Dead-reckoning along route'}
                        </Text>
                      </View>
                    </View>
                  )}

                  {isRerouting && destination && (
                    <View
                      style={[
                        styles.clearanceBanner,
                        { backgroundColor: '#A73D09', borderColor: '#FE6C16', borderWidth: 1 },
                      ]}
                    >
                      <Text style={styles.clearanceText}>
                        Off route — recalculating truck route...
                      </Text>
                    </View>
                  )}

                  {activeClearanceAlert && (
                    <View style={[styles.clearanceBanner, { backgroundColor: theme.danger }]}>
                      <Text style={styles.clearanceText}>{activeClearanceAlert}</Text>
                    </View>
                  )}

                  {(breakDueMinutesRemaining <= hosSettings.lowBreakAlertMinutes ||
                    hosRemainingMinutes <= hosSettings.lowDriveAlertMinutes) && (
                    <View
                      style={[
                        styles.clearanceBanner,
                        {
                          backgroundColor:
                            hosRemainingMinutes <= hosSettings.lowDriveAlertMinutes
                              ? '#A83224'
                              : '#2C2C26',
                          borderColor: '#FFBF32',
                          borderWidth: 1,
                          gap: 6,
                        },
                      ]}
                    >
                      <Text style={styles.clearanceText}>
                        {' '}
                        {hosRemainingMinutes <= hosSettings.lowDriveAlertMinutes
                          ? `Low HOS drive time (${hosRemainingMinutes}m left)`
                          : `FMCSA 30-min break due in ${breakDueMinutesRemaining}m`}
                      </Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          flexWrap: 'wrap',
                          gap: 8,
                          justifyContent: 'center',
                        }}
                      >
                        <Pressable
                          onPress={() => onOpenFinder?.('FUEL_FINDER')}
                          style={{
                            backgroundColor: '#A73D09',
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 8,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 12 }}>
                            Find Parking
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => takeThirtyMinBreak()}
                          style={{
                            backgroundColor: 'rgba(255,255,255,0.18)',
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 8,
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '800', fontSize: 12 }}>
                            Log 30m Break
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {weatherAlerts[0] &&
                    dismissedWeatherKey !==
                      `${weatherAlerts[0].event}|${weatherAlerts[0].headline}` && (
                      <View
                        style={[
                          styles.clearanceBanner,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            backgroundColor:
                              weatherAlerts[0].severity === 'Extreme' ||
                              weatherAlerts[0].severity === 'Severe'
                                ? '#2C2C26'
                                : '#1A1A16',
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={2}
                          style={[styles.clearanceText, { flex: 1, textAlign: 'left' }]}
                        >
                          {weatherAlerts[0].event}: {weatherAlerts[0].headline}
                        </Text>
                        <Pressable
                          onPress={() =>
                            setDismissedWeatherKey(
                              `${weatherAlerts[0].event}|${weatherAlerts[0].headline}`,
                            )
                          }
                          accessibilityLabel="Dismiss weather alert"
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 8,
                            backgroundColor: 'rgba(255,255,255,0.16)',
                          }}
                        >
                          <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 12 }}>
                            ✕
                          </Text>
                        </Pressable>
                      </View>
                    )}
                </ScrollView>
              )}
            </View>
          )}
          {/* Layers Dropdown Menu */}
          {showLayersMenu && (
            <View
              style={[
                styles.dropdownPanel,
                styles.layersPanel,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <ScrollView
                style={{ maxHeight: menuMaxHeight }}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                showsVerticalScrollIndicator
                persistentScrollbar
                contentContainerStyle={{ paddingBottom: 8 }}
              >
                <Text style={[styles.panelHeader, { color: theme.textMuted }]}>MAP LAYERS</Text>
                {FILTER_CHIPS.map((chip) => {
                  const active = activeLayers.includes(chip.key);
                  return (
                    <Pressable
                      key={chip.key}
                      onPress={() => toggleLayer(chip.key)}
                      style={[
                        styles.menuItem,
                        {
                          backgroundColor: active ? theme.surfaceElevated : 'transparent',
                        },
                      ]}
                    >
                      <Icon
                        name={chip.icon}
                        size={22}
                        color={active ? theme.link : theme.textMuted}
                      />
                      <Text style={[styles.menuItemText, { color: theme.text }]}>{chip.label}</Text>
                      <Text
                        style={{
                          color: active ? theme.link : theme.textMuted,
                          fontWeight: '900',
                          fontSize: 15,
                        }}
                      >
                        {active ? '✓' : '○'}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Quick Menu Dropdown (Finders, Theme, Route Stops) */}
          {showQuickMenu && (
            <View
              style={[
                styles.dropdownPanel,
                styles.quickPanel,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <ScrollView
                style={{ maxHeight: menuMaxHeight }}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                showsVerticalScrollIndicator
                persistentScrollbar
                contentContainerStyle={{ paddingBottom: 14 }}
              >
                <Text style={[styles.panelHeader, { color: theme.textMuted }]}>DRIVER MENU</Text>
                <Pressable style={styles.menuItem} onPress={openSearch}>
                  <Icon name="magnify" size={23} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    Find a destination
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.menuItem}
                  onPress={() => {
                    closeMenus();
                    onOpenTruckProfiles?.();
                  }}
                >
                  <Icon name="truck-outline" size={23} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>Truck profiles</Text>
                </Pressable>
                {destination && (
                  <>
                    <Pressable
                      onPress={() => {
                        setShowQuickMenu(false);
                        setShowLayersMenu(true);
                      }}
                      style={styles.menuItem}
                    >
                      <Icon name="map-outline" size={22} color={theme.link} />
                      <Text style={[styles.menuItemText, { color: theme.text }]}>
                        Map Layers ({activeLayers.length})
                      </Text>
                    </Pressable>
                    {activeTargetId && activeTargetLabel && (
                      <Pressable
                        onPress={() => {
                          setShowQuickMenu(false);
                          setArrivalPromptTarget({
                            id: activeTargetId,
                            label: activeTargetLabel,
                            isFinal: !activeNextStop,
                          });
                        }}
                        style={styles.menuItem}
                      >
                        <Icon name="check-circle-outline" size={22} color={theme.link} />
                        <Text style={[styles.menuItemText, { color: theme.positive }]}>
                          Confirm arrival
                        </Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => {
                        setShowQuickMenu(false);
                        const shareEtaAction = () => {
                          const msg = [
                            fleetSettings.fleetEnabled &&
                            (fleetSettings.companyName || fleetSettings.unitNumber)
                              ? `${[fleetSettings.companyName, fleetSettings.unitNumber].filter(Boolean).join(' · ')}`
                              : 'Truck Route Update',
                            `Destination: ${destination.label}`,
                            liveRouteProgress
                              ? `ETA: ${arrivalTimeLabel} (${liveRouteProgress.remainingDistanceMiles} mi · ${liveRouteProgress.remainingDurationMinutes} min)`
                              : null,
                            activeNextStop ? `Next Stop: ${activeNextStop.label}` : null,
                          ]
                            .filter(Boolean)
                            .join('\n');
                          void Share.share({ message: msg }).catch(() => {});
                        };
                        if (!canCommercial) {
                          setPaywallState({
                            feature: 'COMMERCIAL_TOOLS',
                            pendingAction: shareEtaAction,
                          });
                          return;
                        }
                        shareEtaAction();
                      }}
                      style={styles.menuItem}
                    >
                      <Icon name="share-outline" size={22} color={theme.link} />
                      <Text style={[styles.menuItemText, { color: theme.text }]}>
                        {canCommercial ? 'Share Live ETA' : 'Share Live ETA · Pro'}
                      </Text>
                    </Pressable>
                  </>
                )}
                {(!IS_OWNER_ADMIN_BUILD || authSession?.mode !== 'ADMIN') && (
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setShowAccountModal(true);
                    }}
                    style={[
                      styles.menuItem,
                      {
                        backgroundColor: theme.surfaceElevated,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    <Icon name="account-circle-outline" size={22} color={theme.link} />
                    <Text style={[styles.menuItemText, { color: theme.link }]}>
                      {authSession?.mode === 'FLEET_TRUCK'
                        ? `Truck #${authSession.truckNumber} · ${authSession.fleetCode}`
                        : authSession?.mode === 'USER'
                          ? `${authSession.displayName}`
                          : 'Sign in'}
                    </Text>
                  </Pressable>
                )}
                {IS_OWNER_ADMIN_BUILD && (
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setShowAdminModal(true);
                    }}
                    style={[
                      styles.menuItem,
                      {
                        backgroundColor: theme.surfaceElevated,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    <Icon name="shield-outline" size={22} color={theme.link} />
                    <Text style={[styles.menuItemText, { color: theme.link }]}>
                      Admin Controls{' '}
                      {authSession?.mode === 'ADMIN' ? `(${subscriptionTier})` : '· Login'}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    setPaywallState({ feature: null });
                  }}
                  style={[
                    styles.menuItem,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
                    },
                  ]}
                >
                  <Icon name="layers-triple-outline" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.link }]}>
                    Plan ·{' '}
                    {subscriptionTier === 'FREE'
                      ? 'Free Safety (Upgrade)'
                      : subscriptionTier === 'PRO_DRIVER'
                        ? 'Pro Driver ✓'
                        : 'Fleet Pro ✓'}
                  </Text>
                </Pressable>
                {onOpenFinder && (
                  <>
                    <Text style={[styles.panelHeader, { color: theme.textMuted, marginTop: 10 }]}>
                      TOOLS &amp; FINDERS
                    </Text>
                    <Pressable
                      onPress={() => {
                        setShowQuickMenu(false);
                        onOpenFinder('FUEL_FINDER');
                      }}
                      style={styles.menuItem}
                    >
                      <Icon name="gas-station-outline" size={22} color={theme.link} />
                      <Text style={[styles.menuItemText, { color: theme.text }]}>
                        Fuel &amp; parking
                      </Text>
                    </Pressable>
                    {canCommercial && (
                      <>
                        <Pressable
                          onPress={() => {
                            setShowQuickMenu(false);
                            onOpenFinder('FOOD_FINDER');
                          }}
                          style={styles.menuItem}
                        >
                          <Icon name="silverware-fork-knife" size={22} color={theme.link} />
                          <Text style={[styles.menuItemText, { color: theme.text }]}>
                            Food stops
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setShowQuickMenu(false);
                            onOpenFinder('DELIVERY_FINDER');
                          }}
                          style={styles.menuItem}
                        >
                          <Icon name="package-variant-closed" size={22} color={theme.link} />
                          <Text style={[styles.menuItemText, { color: theme.text }]}>
                            Delivery Docks
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setShowQuickMenu(false);
                            onOpenFinder?.('FLEET_SETTINGS');
                          }}
                          style={styles.menuItem}
                        >
                          <Icon name="truck-cargo-container" size={22} color={theme.link} />
                          <Text style={[styles.menuItemText, { color: theme.link }]}>
                            {canFleet
                              ? `Fleet Settings${
                                  fleetSettings.fleetEnabled
                                    ? ` (${fleetSettings.companyName || fleetSettings.unitNumber || 'ON'})`
                                    : ''
                                }`
                              : 'Speed, Governor & Policies'}
                          </Text>
                        </Pressable>
                      </>
                    )}
                    <Pressable
                      onPress={() => {
                        setShowQuickMenu(false);
                        onOpenFinder('SERVICES_FINDER');
                      }}
                      style={styles.menuItem}
                    >
                      <Icon name="tools" size={22} color={theme.link} />
                      <Text style={[styles.menuItemText, { color: theme.text }]}>Services</Text>
                    </Pressable>
                    {canIfta && (
                      <Pressable
                        onPress={() => {
                          setShowQuickMenu(false);
                          onOpenFinder('TRIP_LOG');
                        }}
                        style={styles.menuItem}
                      >
                        <Icon name="book-open-outline" size={22} color={theme.link} />
                        <Text style={[styles.menuItemText, { color: theme.text }]}>
                          Mileage &amp; IFTA{' '}
                          {liveMileageTracker.active
                            ? ' · ' +
                              formatDistanceLabel(liveMileageTracker.accumulatedMiles, unitMode)
                            : ''}
                        </Text>
                      </Pressable>
                    )}
                  </>
                )}

                <Text
                  style={[
                    styles.panelHeader,
                    {
                      color: theme.textMuted,
                      marginTop: 10,
                      borderTopWidth: 1,
                      borderTopColor: theme.border,
                      paddingTop: 10,
                    },
                  ]}
                >
                  PREFERENCES
                </Text>

                <Pressable
                  onPress={() => cycleThemePreference()}
                  onLongPress={() => toggleTheme()}
                  style={styles.menuItem}
                >
                  <Icon name="theme-light-dark" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    {themePreference === 'auto'
                      ? `Theme: Auto (${themeMode === 'day' ? 'Day' : 'Night'})`
                      : themeMode === 'night'
                        ? 'Theme: Night'
                        : 'Theme: Day'}
                  </Text>
                </Pressable>

                <Pressable onPress={() => toggleVoiceAlerts()} style={styles.menuItem}>
                  <Icon name="volume-high" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    {voiceAlertsEnabled ? 'Voice Alerts: ON' : 'Voice Alerts: OFF'}
                  </Text>
                </Pressable>

                <Pressable onPress={() => toggleUnitMode()} style={styles.menuItem}>
                  <Icon name="ruler" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    {unitMode === 'METRIC' ? 'Units: Metric (KM/H · km)' : 'Units: US (MPH · mi)'}
                  </Text>
                </Pressable>

                {destination && canMultiStop && (
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setOpenPlanMode(true);
                      setShowDestinationModal(true);
                    }}
                    style={styles.menuItem}
                  >
                    <Icon name="map-outline" size={22} color={theme.link} />
                    <Text style={[styles.menuItemText, { color: theme.positive }]}>
                      Plan Route &amp; Diesel Stops
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    setShowHosSettings(true);
                  }}
                  style={styles.menuItem}
                >
                  <Icon name="clock-outline" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    HOS Settings ({hosHours}h {hosMins}m)
                  </Text>
                </Pressable>

                {canOffline && (
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setShowOfflineZones(true);
                    }}
                    style={styles.menuItem}
                  >
                    <Icon name="map-marker-radius-outline" size={22} color={theme.link} />
                    <Text style={[styles.menuItemText, { color: theme.text }]}>
                      Offline Zones ({offlineZones.length})
                    </Text>
                  </Pressable>
                )}

                <Text
                  style={[
                    styles.panelHeader,
                    {
                      color: theme.textMuted,
                      marginTop: 10,
                      borderTopWidth: 1,
                      borderTopColor: theme.border,
                      paddingTop: 10,
                    },
                  ]}
                >
                  SUPPORT
                </Text>

                {authSession?.mode === 'ADMIN' && (
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setShowCloudSettings(true);
                    }}
                    style={styles.menuItem}
                  >
                    <Icon name="cloud-outline" size={22} color={theme.link} />
                    <Text style={[styles.menuItemText, { color: theme.link }]}>
                      API Keys &amp; Cloud Sync
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    setShowFeedbackModal(true);
                  }}
                  style={styles.menuItem}
                >
                  <Icon name="message-text-outline" size={22} color={theme.link} />
                  <Text style={[styles.menuItemText, { color: theme.link }]}>
                    App Feedback &amp; Bugs
                  </Text>
                </Pressable>

                <View style={[styles.stopsSection, { borderTopColor: theme.border }]}>
                  <Text style={[styles.panelHeader, { color: theme.textMuted }]}>
                    SYNC: {isFirebaseConfigured() ? 'CLOUD READY' : 'LOCAL ONLY'}
                    {pendingSyncCount > 0 ? ` (${pendingSyncCount} QUEUED)` : ''}
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: 12,
                      paddingTop: 10,
                      borderTopWidth: 1,
                      borderTopColor: theme.border,
                    }}
                  >
                    <Icon name="truck" color={theme.link} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontSize: 13, fontWeight: '900' }}>
                        Community Trucker
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                        KB Software Productions
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: theme.textMuted, padding: 10, fontSize: 12 }}>
                    OpenFreeMap · OpenMapTiles · © OpenStreetMap contributors
                  </Text>
                  {destination && (
                    <Pressable
                      onPress={() => {
                        setDestination(null);
                        setShowQuickMenu(false);
                      }}
                      style={styles.menuItem}
                    >
                      <Text style={[styles.menuItemText, { color: theme.negative }]}>
                        ✕ End Active Route
                      </Text>
                    </Pressable>
                  )}
                </View>

                {routeStops.length > 0 && (
                  <View style={[styles.stopsSection, { borderTopColor: theme.border }]}>
                    <Text style={[styles.panelHeader, { color: theme.textMuted }]}>
                      ROUTE STOPS (TAP TO REMOVE)
                    </Text>
                    {routeStops.map((stop) => (
                      <Pressable
                        key={stop.id}
                        onPress={() => removeRouteStop(stop.id)}
                        style={styles.menuItem}
                      >
                        <Text
                          numberOfLines={1}
                          style={[styles.menuItemText, { color: theme.text, flex: 1 }]}
                        >
                          {stop.label}
                        </Text>
                        <Text style={{ color: theme.negative, fontWeight: '900' }}>✕</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </View>
      )}

      {/* Unified Pin Detail Bottom Sheet */}
      <MapDetailSheet
        selected={
          selectedItem?.kind === 'FUEL'
            ? {
                kind: 'FUEL',
                item: fuelStations.find((f) => f.id === selectedItem.item.id) ?? selectedItem.item,
              }
            : selectedItem
        }
        theme={theme}
        onClose={() => setSelectedItem(null)}
      />

      {/* One-Tap Hazard Modal */}
      <HazardReportModal
        visible={showHazardModal}
        theme={theme}
        onSelectHazard={(type) => {
          const hazard = addHazard(type, currentLocation.latitude, currentLocation.longitude);
          logDiagnostic({
            severity: 'INFO',
            category: 'TRIP',
            event: 'HAZARD_REPORTED',
            message: `Driver reported ${type.replace(/_/g, ' ').toLowerCase()} — queued for all devices.`,
            truckName: activeProfile?.name,
            rigHeightInches: activeProfile?.heightInches,
            lat: currentLocation.latitude,
            lng: currentLocation.longitude,
          });
          speakAlert(`Reported ${type.replace(/_/g, ' ').toLowerCase()}`, voiceAlertsEnabled);
          void persistHazard(hazard).then(() => {
            setPendingSyncCount(getPendingSyncCount());
          });
        }}
        onReportBadRoad={() => {
          setActiveSafetySegment(null);
          setShowSafetyModal(true);
        }}
        onClose={() => setShowHazardModal(false)}
      />

      {/* Destination Search & Multi-Stop Route Planner */}
      <DestinationSearchModal
        visible={showDestinationModal}
        theme={theme}
        currentLocation={currentLocation}
        initialPlanTarget={openPlanMode ? destination : null}
        onOpenTruckProfiles={() => {
          setOpenPlanMode(false);
          setShowDestinationModal(false);
          onOpenTruckProfiles?.();
        }}
        onSelect={(dest, chosenRoute) => {
          if (chosenRoute) {
            const key = `${dest.label}|${dest.coordinate.latitude}|${dest.coordinate.longitude}`;
            chosenRouteOverrideRef.current = { destKey: key, route: chosenRoute };
          } else {
            chosenRouteOverrideRef.current = null;
          }
          setDestination(dest);
        }}
        onClose={() => {
          setOpenPlanMode(false);
          setShowDestinationModal(false);
        }}
      />

      {/* Custom Offline Zone Downloader */}
      {showOfflineZones && (
        <OfflineZonesScreen
          currentLocation={currentLocation}
          mapCenter={centerCoord}
          onClose={() => setShowOfflineZones(false)}
        />
      )}

      {/* Runtime HERE & Firebase API Credentials & Sync Status */}
      <CloudSettingsModal
        visible={showCloudSettings}
        theme={theme}
        onSyncUpdate={(cnt) => setPendingSyncCount(cnt)}
        onOpenFeedback={() => setShowFeedbackModal(true)}
        onOpenFleetSettings={() => onOpenFinder?.('FLEET_SETTINGS')}
        onClose={() => setShowCloudSettings(false)}
      />

      {/* In-App Driver Feedback & Bug Report Modal */}
      <AppFeedbackModal
        visible={showFeedbackModal}
        theme={theme}
        onSyncUpdate={(cnt) => setPendingSyncCount(cnt)}
        onClose={() => setShowFeedbackModal(false)}
      />

      {/* Admin Login Gate & QA Control Panel (owner-device builds only) */}
      {IS_OWNER_ADMIN_BUILD && (
        <AdminSettingsModal
          visible={showAdminModal}
          theme={theme}
          onSyncReset={() => setPendingSyncCount(getPendingSyncCount())}
          onClose={() => setShowAdminModal(false)}
        />
      )}

      {/* User Account & Direct Fleet + Truck # Sign-In Modal */}
      <AccountAuthModal
        visible={showAccountModal}
        initialTab="USER"
        theme={theme}
        onClose={() => setShowAccountModal(false)}
      />

      {/* Subscription / Paid Tiers Modal (Free safety vs Pro Driver vs Fleet Pro) */}
      <SubscriptionPaywallModal
        visible={paywallState !== null}
        lockedFeature={paywallState?.feature}
        theme={theme}
        onClose={() => setPaywallState(null)}
        onUnlocked={() => {
          const next = paywallState?.pendingAction;
          setPaywallState(null);
          next?.();
        }}
      />

      {/* Road Safety Feedback & Bad Truck Road Report Modal */}
      <HosSettingsModal
        visible={showHosSettings}
        theme={theme}
        onClose={() => setShowHosSettings(false)}
      />

      <LoadingZoneModal
        visible={showLoadingZoneModal}
        theme={theme}
        currentLocation={loadingZonePrompt?.coordinate ?? currentLocation}
        initialLocation={loadingZonePrompt?.existing ?? null}
        defaultLabel={loadingZonePrompt?.label}
        onSaved={() => setLoadingZonePrompt(null)}
        onClose={() => {
          setShowLoadingZoneModal(false);
          setLoadingZonePrompt(null);
        }}
      />

      <SafetyFeedbackModal
        visible={showSafetyModal}
        segment={activeSafetySegment}
        currentLocation={currentLocation}
        theme={theme}
        onSubmitVote={(segmentId, isSafe, tags) => {
          submitSafetyVote(segmentId, isSafe, tags);
          const updated = useSafetyStore.getState().segments[segmentId];
          if (updated) {
            void persistSafetySegment(updated).then(() => {
              setPendingSyncCount(getPendingSyncCount());
            });
          }
        }}
        onReportBadRoad={(input) => {
          const seg = reportBadRoad(input);
          if (
            typeof seg.reportedMaxHeightInches === 'number' &&
            seg.coordinates.length > 0
          ) {
            const mid = seg.coordinates[Math.floor(seg.coordinates.length / 2)];
            const bridgeRec = useCommunityBridgeStore.getState().upsertBridge({
              id: `cb-seg-${seg.segmentId}`,
              kind: 'LOW_CLEARANCE',
              label: formatInchesToFeetInches(seg.reportedMaxHeightInches),
              heightInches: seg.reportedMaxHeightInches,
              latitude: mid.latitude,
              longitude: mid.longitude,
              roadName: seg.roadName,
              reportedBy: activeProfile?.name ?? 'Driver',
            });
            void persistCommunityBridge(bridgeRec);
            logDiagnostic({
              severity: 'WARN',
              category: 'BRIDGE',
              event: 'BRIDGE_MARKED_BY_DRIVER',
              message: `Driver marked ${bridgeRec.label} bridge on ${seg.roadName} — synced to map & routing for all devices.`,
              truckName: activeProfile?.name,
              rigHeightInches: activeProfile?.heightInches,
              lat: mid.latitude,
              lng: mid.longitude,
            });
          } else {
            logDiagnostic({
              severity: 'INFO',
              category: 'TRIP',
              event: 'ROAD_CONDITION_REPORTED',
              message: `Driver flagged road condition on ${seg.roadName} (score ${seg.safetyScore}) — queued for all devices.`,
              truckName: activeProfile?.name,
              rigHeightInches: activeProfile?.heightInches,
              lat: currentLocation.latitude,
              lng: currentLocation.longitude,
            });
          }
          speakAlert(`Reported bad truck road: ${seg.roadName}`, voiceAlertsEnabled);
          void persistSafetySegment(seg).then(() => {
            setPendingSyncCount(getPendingSyncCount());
          });
        }}
        onClose={() => {
          setShowSafetyModal(false);
          setActiveSafetySegment(null);
        }}
      />

      {/* Full Turn-by-Turn Maneuver List Modal */}
      <Modal
        visible={showTurnsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowTurnsModal(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(26,26,22,0.6)',
            justifyContent: 'flex-end',
            paddingHorizontal: edge - 12,
          }}
        >
          <View
            style={{
              maxHeight: '78%',
              backgroundColor: theme.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 2,
              borderColor: theme.border,
              padding: 18,
              paddingBottom: insets.bottom + 12,
              gap: 12,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.link, fontSize: 11, fontWeight: '900' }}>
                  TURN-BY-TURN MANEUVERS
                </Text>
                <Text style={{ color: theme.text, fontSize: 19, fontWeight: '900' }}>
                  {destination?.label ?? 'Active Route'}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowTurnsModal(false)}
                style={{
                  backgroundColor: theme.surfaceElevated,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: theme.text, fontWeight: '800' }}>Close</Text>
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
            >
              {!routeResult?.steps?.length && (
                <Text style={{ color: theme.textMuted }}>
                  {routeResult ? 'No turn details available for this route.' : 'Calculating route…'}
                </Text>
              )}
              {(routeResult?.steps ?? []).map((st, idx) => (
                <View
                  key={`${idx}-${st.instruction}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 20, width: 28, textAlign: 'center', color: theme.text }}>
                    {st.arrow}
                  </Text>
                  <Text style={{ flex: 1, color: theme.text, fontSize: 14, fontWeight: '700' }}>
                    {st.instruction}
                  </Text>
                  <Text style={{ color: theme.link, fontSize: 13, fontWeight: '900' }}>
                    {formatDistanceLabel(st.distanceMiles, unitMode)}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: p.charcoal,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: p.ivory,
  },
  lanes: {
    flexDirection: 'row',
    backgroundColor: p.charcoal,
    padding: 8,
    gap: 12,
    borderRadius: 12,
    justifyContent: 'center',
  },
  clearanceBanner: { borderRadius: 12, padding: 10 },
  clearanceText: { fontSize: 14, fontWeight: '800', color: p.ivory },
  dropdownPanel: {
    width: '100%',
    maxWidth: 390,
    borderRadius: 18,
    borderWidth: 1,
    padding: 8,
    shadowColor: p.charcoal,
    shadowOpacity: 0.26,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  layersPanel: { alignSelf: 'flex-end' },
  quickPanel: { alignSelf: 'flex-start' },
  panelHeader: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 49,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 11,
    gap: 12,
  },
  menuItemText: { flex: 1, fontSize: 16, fontWeight: '700' },
  stopsSection: { borderTopWidth: 1, marginTop: 6, paddingTop: 8 },
});
