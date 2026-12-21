import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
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
import {
  getMapHudSafeInsets,
  MAP_HUD_TOP_OFFSET,
} from '../components/modalLayout';
import SafetyFeedbackModal from '../components/SafetyFeedbackModal';
import SpeedLimitHUD from '../components/SpeedLimitHUD';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import OfflineZonesScreen from './OfflineZonesScreen';
import {
  INITIAL_MAP_REGION,
} from '../data/mockData';
import {
  flushPendingSync,
  getPendingSyncCount,
  isFirebaseConfigured,
  loadPendingSyncQueue,
  persistHazard,
  persistSafetySegment,
  subscribeHazards,
  subscribeReviews,
  subscribeSafetySegments,
} from '../services/firebaseService';
import { setNavigationKeepAwake } from '../services/keepAwakeService';
import {
  fetchCurrentRegionStateCode,
  fetchLivePoisNear,
} from '../services/localPoiService';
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
import {
  convertMilesToDisplay,
  formatDistanceLabel,
  getDistanceUnitLabel,
} from '../services/unitService';
import { speakAlert } from '../services/voiceAlertService';
import {
  fetchNearbyWeatherAlerts,
  WeatherAdvisory,
} from '../services/weatherAlertService';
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
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';
import {
  DutyStatus,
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

const FILTER_CHIPS: { key: MapLayerFilter; label: string }[] = [
  { key: 'FUEL', label: '⛽ Fuel' },
  { key: 'FOOD', label: '🍔 Food' },
  { key: 'PARKING', label: '🅿️ Parking' },
  { key: 'WEIGH_STATIONS', label: '⚖️ Weigh Stations' },
  { key: 'HAZARDS', label: '⚠️ Hazards' },
  { key: 'DELIVERIES', label: '📦 Deliveries' },
  { key: 'SERVICES', label: '🛠️ Services (Free/Fleet/Paid)' },
  { key: 'SIGNS', label: '🪧 Street & Hwy Signs' },
  { key: 'SAFETY', label: '🛡️ Safety Alerts' },
];

function isWeighStationHazard(h: RoadHazard): boolean {
  return h.type === 'WEIGH_STATION_OPEN' || h.type === 'WEIGH_STATION_CLOSED';
}

function getSafetyColor(score: number): string {
  if (score >= 75) return '#22C55E';
  if (score >= 40) return '#F59E0B';
  return '#EF4444';
}

export default function MapScreen({
  onOpenTruckProfiles,
  onOpenFinder,
}: MapScreenProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const hudInsets = getMapHudSafeInsets(windowWidth, windowHeight);
  const menuMaxHeight = Math.max(220, Math.round(windowHeight * 0.42));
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
  const recentDestinations = useAppStore((s) => s.recentDestinations);
  const setDestination = useAppStore((s) => s.setDestination);
  const hosRemainingMinutes = useAppStore((s) => s.hosRemainingMinutes);
  const breakDueMinutesRemaining = useAppStore((s) => s.breakDueMinutesRemaining);
  const hosSettings = useAppStore((s) => s.hosSettings);
  const takeThirtyMinBreak = useAppStore((s) => s.takeThirtyMinBreak);
  const dutyStatus = useAppStore((s) => s.dutyStatus);
  const setDutyStatus = useAppStore((s) => s.setDutyStatus);
  const tickHosMinute = useAppStore((s) => s.tickHosMinute);
  const serviceTierFilter = useAppStore((s) => s.serviceTierFilter);
  const voiceAlertsEnabled = useAppStore((s) => s.voiceAlertsEnabled);
  const toggleVoiceAlerts = useAppStore((s) => s.toggleVoiceAlerts);
  const unitMode = useAppStore((s) => s.unitMode);
  const toggleUnitMode = useAppStore((s) => s.toggleUnitMode);
  const offlineZones = useAppStore((s) => s.offlineZones);
  const mergeLivePois = useAppStore((s) => s.mergeLivePois);
  const setLastGpsLocation = useAppStore((s) => s.setLastGpsLocation);
  const fuelStations = useAppStore((s) => s.fuelStations);
  const restaurants = useAppStore((s) => s.restaurants);
  const deliveries = useAppStore((s) => s.deliveries);
  const services = useAppStore((s) => s.services);

  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const setActiveProfile = useTruckStore((s) => s.setActiveProfile);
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
  const [activeSafetySegment, setActiveSafetySegment] =
    useState<RoadSafetySegment | null>(null);
  const [routeResult, setRouteResult] = useState<TruckRouteResult | null>(null);
  const [roadSigns, setRoadSigns] = useState<RoadSign[]>([]);
  const [liveRoadSpeedLimit, setLiveRoadSpeedLimit] = useState<number | null>(null);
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
  const roadSignsRef = useRef(roadSigns);
  roadSignsRef.current = roadSigns;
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
      if (urgent && (urgent.severity === 'Extreme' || urgent.severity === 'Severe' || urgent.isWindOrChainHazard)) {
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

  // Auto-detect US state / Canadian province border crossings while live GPS mileage tracking is active
  useEffect(() => {
    if (!liveMileageTracker.active) return;
    let cancelled = false;
    void fetchCurrentRegionStateCode(currentLocation).then((regionCode) => {
      if (!cancelled && regionCode) {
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
    Math.round(currentLocation.latitude * 50),
    Math.round(currentLocation.longitude * 50),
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

  // Fetch nearby real road signs (wider 0.6 mi hysteresis) & rely on MapLibre vector tiles for house numbers
  useEffect(() => {
    let cancelled = false;
    fetchNearbyRoadSigns(currentLocation).then((signs) => {
      if (!cancelled) setRoadSigns(signs);
    });
    return () => {
      cancelled = true;
    };
  }, [
    Math.round(currentLocation.latitude * 120),
    Math.round(currentLocation.longitude * 120),
  ]);

  // Fetch current-road name & speed limit (~0.18 mi hysteresis) with heading alignment
  useEffect(() => {
    let cancelled = false;
    fetchCurrentRoadInfo(currentLocation, {
      heading,
      speedMph: speedRef.current,
    }).then((info) => {
      if (!cancelled) {
        if (info.speedMph !== null) {
          setLiveRoadSpeedLimit(info.speedMph);
        }
        if (info.roadRef ?? info.roadName) {
          setLiveRoadName(info.roadRef ?? info.roadName);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    Math.round(currentLocation.latitude * 400),
    Math.round(currentLocation.longitude * 400),
  ]);

  // Fetch real nearby Fuel, Rest Areas, Weigh Stations, and Food around live GPS
  useEffect(() => {
    let cancelled = false;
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
    return () => {
      cancelled = true;
    };
  }, [
    Math.round(currentLocation.latitude * 50),
    Math.round(currentLocation.longitude * 50),
    mergeLivePois,
  ]);

  // Prune expired hazards, tick HOS when driving, sync auto solar theme, and flush queued cloud syncs every 60s
  useEffect(() => {
    syncAutoTheme(currentLocation);
    const timer = setInterval(() => {
      pruneExpired();
      tickHosMinute(speedRef.current);
      syncAutoTheme(currentLocation);
      void flushPendingSync().then(() => {
        setPendingSyncCount(getPendingSyncCount());
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, [pruneExpired, tickHosMinute, syncAutoTheme, currentLocation.latitude, currentLocation.longitude]);

  // Subscribe to Firestore real-time updates when configured
  useEffect(() => {
    const unsubHazards = subscribeHazards(setHazards);
    const unsubSafety = subscribeSafetySegments((incoming) => {
      if (Object.keys(incoming).length > 0) setSegments(incoming);
    });
    const unsubReviews = subscribeReviews(useReviewStore.getState().setReviews);
    return () => {
      unsubHazards();
      unsubSafety();
      unsubReviews();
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

        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 700,
            distanceInterval: 1,
          },
          (loc) => {
            if (!active) return;
            const coords = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
            };
            const prevGps = prevGpsCoordRef.current;
            const movedMiles = haversineMiles(prevGps, coords);
            const parsedMph = parseGpsSpeedMph(loc.coords.speed);
            setCurrentLocation(coords);
            setLastGpsLocation(coords);
            setCurrentSpeedMph(parsedMph);

            if (typeof loc.coords.heading === 'number' && loc.coords.heading >= 0) {
              setHeading(loc.coords.heading);
            } else if (movedMiles >= 0.0018) {
              setHeading(computeBearingDegrees(prevGps, coords));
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
      !paramsChanged &&
      hasPolyline &&
      isOffRoute(currentLocation, routePolylineRef.current, 0.075);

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
      lastRerouteAtRef.current = now;
      setIsRerouting(true);
      speakAlert('Off route, rerouting', voiceAlertsEnabledRef.current);
    }

    calculateTruckRoute({
      origin: currentLocation,
      destination: destination.coordinate,
      destinationLabel: destination.label,
      stops: effectiveStops,
      truckProfile: effectiveProfile,
      avoidSegmentIds: avoidIds,
      roadSigns: roadSignsRef.current,
      safetySegments: Object.values(segmentsRef.current),
    })
      .then((res) => {
        if (requestId !== inFlightRequestIdRef.current || !destinationRef.current || !res) {
          return;
        }
        const isFirstRouteForDest = routePolylineRef.current.length === 0;
        lastRouteKeyRef.current = routeKey;
        lastDestinationKeyRef.current = destKey;
        routePolylineRef.current = res.polyline;
        setRouteResult(res);
        if (isFirstRouteForDest) {
          setFollowMode(true);
          mapRef.current?.recenter();
        }
        const isActualRouteAlert =
          res.clearanceWarning &&
          !res.clearanceWarning.startsWith('Over-height');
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
  }, [currentLocation, activeProfile, effectiveRigHeight, fleetSettings.fleetEnabled, fleetSettings.autoAvoidFlaggedRoads, routeStops, canMultiStop, destination, segments]);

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

  const activeTurnLanes = useMemo(() => {
    if (!destination) return [];
    return (
      activeNavigationTurn?.lanes ??
      routeResult?.lanes ?? [
        { valid: false, arrow: '↑' },
        { valid: true, arrow: '↑' },
        {
          valid: true,
          arrow:
            activeNavigationTurn?.arrow ?? routeResult?.nextTurnArrow ?? '↗',
        },
      ]
    );
  }, [destination, activeNavigationTurn, routeResult]);

  const activeHighwayShield = useMemo(() => {
    const instr =
      activeNavigationTurn?.instruction ?? routeResult?.nextTurnInstruction ?? '';
    const match =
      instr.match(/\b(I-\d+|US-\d+|SR-\d+|RT-\d+|NH-\d+|MA-\d+|\d{2,4})\b/i) ??
      liveRoadName?.match(/\b(I-\d+|US-\d+|SR-\d+|RT-\d+|NH-\d+|MA-\d+)\b/i);
    return match ? match[1].toUpperCase() : null;
  }, [activeNavigationTurn?.instruction, routeResult?.nextTurnInstruction, liveRoadName]);

  const activeTurnDistanceMiles =
    activeNavigationTurn?.distanceMiles ??
    routeResult?.nextTurnDistanceMiles ??
    99;

  // Direction/lane modal appears ONLY when approaching an intersection (<= 0.35 mi) and renders inside the top green bar
  const isApproachingIntersection = Boolean(
    destination &&
      activeTurnDistanceMiles <= 0.35 &&
      activeTurnLanes.length > 0,
  );

  // Arrival detection for current stop or final destination (requires confirmation before advancing)
  const activeNextStop = canMultiStop ? (routeStops[0] ?? null) : null;
  const activeTargetId = activeNextStop
    ? activeNextStop.id
    : destination
      ? `dest-${destination.label}`
      : null;
  const activeTargetLabel = activeNextStop
    ? activeNextStop.label
    : destination?.label ?? null;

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
    } else if (distMiles > 0.35 && dismissedArrivalId === activeTargetId) {
      setDismissedArrivalId(null);
    }
  }, [currentLocation, destination, activeNextStop, activeTargetId, activeTargetLabel, dismissedArrivalId]);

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
    const byId = new Map<string, typeof fuelStations[number]>();
    for (const f of offlineCorridor.fuelStations) byId.set(f.id, f);
    for (const f of fuelStations) byId.set(f.id, f);
    const nearby = Array.from(byId.values()).filter(
      (f) => haversineMiles(currentLocation, { latitude: f.latitude, longitude: f.longitude }) <= 75,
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
        (r) => haversineMiles(currentLocation, { latitude: r.latitude, longitude: r.longitude }) <= 50,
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
    const byId = new Map<string, typeof services[number]>();
    for (const s of offlineCorridor.services) byId.set(s.id, s);
    for (const s of services) byId.set(s.id, s);
    const nearby = Array.from(byId.values()).filter(
      (s) => haversineMiles(currentLocation, { latitude: s.latitude, longitude: s.longitude }) <= 75,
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
  }, [offlineCorridor.signs, roadSigns, segments, currentLocation]);

  const nearbySpeedLimit = useMemo(() => {
    if (liveRoadSpeedLimit !== null) return liveRoadSpeedLimit;
    if (offlineCorridor.cachedSpeedMph !== null) return offlineCorridor.cachedSpeedMph;

    // Pick the closest mapped SPEED_LIMIT sign within ~0.5 mi of currentLocation
    let closest: { speedMph: number; distMi: number } | null = null;
    for (const s of mergedSigns) {
      if (s.kind !== 'SPEED_LIMIT' || typeof s.speedMph !== 'number') continue;
      const distMi = haversineMiles(currentLocation, {
        latitude: s.latitude,
        longitude: s.longitude,
      });
      if (distMi <= 0.5 && (!closest || distMi < closest.distMi)) {
        closest = { speedMph: s.speedMph, distMi };
      }
    }
    if (closest) return closest.speedMph;

    if (typeof routeResult?.truckSpeedLimitMph === 'number') {
      return routeResult.truckSpeedLimitMph;
    }

    // Never leave the speed limit sign blank — use a sensible speed-aware default
    if (currentSpeedMph >= 60) return 65;
    if (currentSpeedMph >= 48) return 55;
    return 35;
  }, [
    liveRoadSpeedLimit,
    offlineCorridor.cachedSpeedMph,
    mergedSigns,
    currentLocation,
    routeResult?.truckSpeedLimitMph,
    currentSpeedMph,
  ]);

  const onRouteLowBridgeSign = useMemo(() => {
    if (!destination || !routeResult || routeResult.polyline.length < 2) {
      return null;
    }
    return findRouteLowBridgeSign(
      routeResult.polyline,
      effectiveRigHeight,
      mergedSigns,
      0.08,
    );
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

  return (
    <View style={styles.container}>
      <LeafletMap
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
            ? (activeNavigationTurn?.distanceMiles ??
              routeResult?.nextTurnDistanceMiles ??
              null)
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
          const item = fuelStations.find((f) => f.id === id);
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
        onCenterChange={(latitude, longitude) =>
          setCenterCoord({ latitude, longitude })
        }
        onMapPress={() => {
          setSelectedItem(null);
          setShowLayersMenu(false);
          setShowQuickMenu(false);
        }}
      />

      {/* Garmin-style Highway-Green Top Navigation Bar (Driving Mode) / Teal Bar (Free Drive) */}
      <View
        style={[
          styles.topOverlay,
          {
            top: hudInsets.top,
            left: hudInsets.horizontal,
            right: hudInsets.horizontal,
          },
        ]}
        pointerEvents="box-none"
      >
        <View
          style={[
            styles.navCard,
            {
              backgroundColor: destination ? '#2E7D32' : '#0F766E',
              borderColor: destination
                ? 'rgba(255, 255, 255, 0.32)'
                : 'rgba(255, 255, 255, 0.22)',
            },
          ]}
        >
          <View style={styles.navMainRow}>
            {destination && (
              <Pressable
                onPress={() => {
                  setShowLayersMenu(false);
                  setShowQuickMenu(false);
                  setOpenPlanMode(false);
                  setShowDestinationModal(true);
                }}
                accessibilityLabel="Search or change destination"
                style={styles.garminTopIconBtn}
              >
                <Text style={{ fontSize: 16 }}>🔍</Text>
              </Pressable>
            )}
            <View
              style={[
                styles.turnIconBox,
                { backgroundColor: destination ? '#1B5E20' : '#064E3B' },
              ]}
            >
              <Text style={styles.turnArrow}>
                {activeNavigationTurn?.arrow ?? routeResult?.nextTurnArrow ?? '↑'}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setShowLayersMenu(false);
                setShowQuickMenu(false);
                if (destination && routeResult?.steps && routeResult.steps.length > 0) {
                  setShowTurnsModal(true);
                  return;
                }
                setOpenPlanMode(false);
                setShowDestinationModal(true);
              }}
              style={styles.navTextBlock}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.navDistance, { color: '#FFFFFF' }]}>
                  {destination
                    ? formatDistanceLabel(activeTurnDistanceMiles, unitMode)
                    : liveRoadName ?? 'Free Drive'}
                </Text>
                {destination && activeHighwayShield && (
                  <View
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: 5,
                      borderWidth: 1.5,
                      borderColor: '#0F172A',
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                    }}
                  >
                    <Text
                      style={{
                        color: '#0F172A',
                        fontSize: 11,
                        fontWeight: '900',
                      }}
                    >
                      {activeHighwayShield}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.navInstruction,
                  { color: destination ? '#ECFDF5' : '#CCFBF1' },
                ]}
              >
                {destination
                  ? activeNavigationTurn?.instruction ??
                    routeResult?.nextTurnInstruction ??
                    `Toward ${activeTargetLabel}`
                  : 'Tap to search destination or plan diesel'}
              </Text>
            </Pressable>

            {destination && (
              <Pressable
                onPress={() => {
                  setShowLayersMenu(false);
                  setShowQuickMenu((v) => !v);
                }}
                accessibilityLabel="Open navigation menu"
                style={[
                  styles.garminTopIconBtn,
                  showQuickMenu && { backgroundColor: '#14B8A6' },
                ]}
              >
                <View style={styles.hamburger}>
                  <View style={styles.hamburgerBar} />
                  <View style={styles.hamburgerBar} />
                  <View style={styles.hamburgerBar} />
                </View>
              </Pressable>
            )}
          </View>

          {/* Intersection-only Direction & Lane Modal embedded inside the bottom of the top green bar */}
          {isApproachingIntersection && (
            <View style={styles.intersectionBarStrip}>
              <View style={styles.intersectionLanesRow}>
                {activeTurnLanes.slice(0, 4).map((ln, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.intersectionLaneCell,
                      ln.valid && styles.intersectionLaneActive,
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: '900',
                        color: ln.valid ? '#FFFFFF' : '#A7F3D0',
                        opacity: ln.valid ? 1 : 0.42,
                      }}
                    >
                      {ln.arrow}
                    </Text>
                  </View>
                ))}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  color: '#ECFDF5',
                  fontSize: 11,
                  fontWeight: '800',
                  flexShrink: 1,
                }}
              >
                {activeHighwayShield ? `${activeHighwayShield} ` : ''}
                {activeNavigationTurn?.instruction ?? `Turn ${activeNavigationTurn?.arrow ?? '↗'}`}
              </Text>
            </View>
          )}

          {/* Compact rig bar only in Free Drive */}
          {!destination && (
            <View
              style={[
                styles.laneStrip,
                {
                  backgroundColor: '#115E59',
                  borderTopColor: 'rgba(255,255,255,0.14)',
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  if (!activeProfile) {
                    onOpenTruckProfiles?.();
                    return;
                  }
                  if (profiles.length > 1) {
                    const idx = profiles.findIndex((p) => p.id === activeProfile?.id);
                    const next = profiles[(idx + 1) % profiles.length];
                    setActiveProfile(next.id);
                    speakAlert(`Active rig: ${next.name}`, voiceAlertsEnabled);
                  } else {
                    onOpenTruckProfiles?.();
                  }
                }}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={[styles.thenText, { color: activeProfile ? '#99F6E4' : '#FDE68A' }]}>
                  {activeProfile?.name ?? '⚠️ No Truck Set'}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.thenText, { color: activeProfile ? '#CCFBF1' : '#FFFFFF', flexShrink: 1 }]}
                >
                  {activeProfile
                    ? `${formatInchesToFeetInches(activeProfile.heightInches)} · ${(activeProfile.weightLbs / 1000).toFixed(0)}k lbs${profiles.length > 1 ? ' · ⇄ Swap' : ''}`
                    : 'Tap to add your rig'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {!destination && (
          <View style={styles.subBar} pointerEvents="box-none">
            <View style={styles.subLeft}>
              <Pressable
                onPress={() => {
                  setShowLayersMenu(false);
                  setShowQuickMenu((v) => !v);
                }}
                accessibilityLabel="Open quick menu"
                style={[
                  styles.menuBtn,
                  {
                    backgroundColor: showQuickMenu
                      ? '#14B8A6'
                      : 'rgba(15, 23, 42, 0.88)',
                    borderColor: 'rgba(255, 255, 255, 0.25)',
                  },
                ]}
              >
                <View style={styles.hamburger}>
                  <View style={styles.hamburgerBar} />
                  <View style={styles.hamburgerBar} />
                  <View style={styles.hamburgerBar} />
                </View>
              </Pressable>

              <Pressable
                onPress={() => {
                  setShowQuickMenu(false);
                  setShowLayersMenu((v) => !v);
                }}
                style={[
                  styles.glassPill,
                  {
                    backgroundColor: showLayersMenu
                      ? theme.primary
                      : themeMode === 'night'
                        ? 'rgba(15, 23, 42, 0.88)'
                        : 'rgba(255, 255, 255, 0.92)',
                    borderColor: showLayersMenu
                      ? theme.primary
                      : 'rgba(255,255,255,0.16)',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dropdownTriggerText,
                    { color: showLayersMenu ? '#FFFFFF' : theme.text },
                  ]}
                >
                  🗺️ Layers ({activeLayers.length}) {showLayersMenu ? '▲' : '▼'}
                </Text>
              </Pressable>
            </View>

            {(liveMileageTracker.active || liveMileageTracker.accumulatedMiles > 0) && (
              <Pressable
                onPress={() => onOpenFinder?.('TRIP_LOG')}
                accessibilityLabel="Open live mileage logger"
                style={[
                  styles.glassPill,
                  {
                    backgroundColor: liveMileageTracker.active
                      ? 'rgba(6, 78, 59, 0.92)'
                      : 'rgba(15, 23, 42, 0.88)',
                    borderColor: liveMileageTracker.active ? '#34D399' : 'rgba(255,255,255,0.2)',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dropdownTriggerText,
                    { color: liveMileageTracker.active ? '#6EE7B7' : '#CBD5E1' },
                  ]}
                >
                  {liveMileageTracker.active ? '● ' : '📏 '}
                  {formatDistanceLabel(liveMileageTracker.accumulatedMiles, unitMode)}
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                const order: DutyStatus[] = ['DRIVING', 'ON_DUTY', 'SLEEPER', 'OFF_DUTY'];
                const next = order[(order.indexOf(dutyStatus) + 1) % order.length];
                setDutyStatus(next);
              }}
              accessibilityLabel="Cycle HOS duty status"
              style={[
                styles.glassPill,
                {
                  backgroundColor:
                    themeMode === 'night'
                      ? 'rgba(15, 23, 42, 0.88)'
                      : 'rgba(255, 255, 255, 0.92)',
                  borderColor:
                    hosRemainingMinutes < 120
                      ? theme.warning
                      : 'rgba(255,255,255,0.16)',
                },
              ]}
            >
              <Text style={[styles.dropdownTriggerText, { color: theme.text }]}>
                {dutyStatus === 'DRIVING' ? '⏱️' : dutyStatus === 'ON_DUTY' ? '📋' : dutyStatus === 'SLEEPER' ? '🛏️' : '☕'}{' '}
                {dutyStatus === 'DRIVING' ? `HOS ${hosHours}h ${hosMins}m` : `${dutyStatus.replace('_', ' ')}`}
              </Text>
            </Pressable>
          </View>
        )}

        {arrivalPromptTarget && (
          <View
            style={[
              styles.clearanceBanner,
              {
                backgroundColor: '#064E3B',
                borderWidth: 1.5,
                borderColor: '#34D399',
                gap: 8,
              },
            ]}
          >
            <Text style={styles.clearanceText}>
              📍 Arrived at {arrivalPromptTarget.label}?
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              <Pressable
                onPress={() => {
                  const arrivedLabel = arrivalPromptTarget.label;
                  const matchedStop = routeStops.find((s) => s.id === arrivalPromptTarget.id);
                  const arrivedCoord =
                    matchedStop ??
                    destination?.coordinate ??
                    currentLocation;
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
                  backgroundColor: '#16A34A',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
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
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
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
                backgroundColor: '#1E293B',
                borderWidth: 1.5,
                borderColor: '#38BDF8',
                gap: 8,
              },
            ]}
          >
            <Text style={styles.clearanceText}>
              🏭 Is {loadingZonePrompt.label} a loading zone / dock?
            </Text>
            <Text style={{ color: '#CBD5E1', fontSize: 12, textAlign: 'center', fontWeight: '600' }}>
              {loadingZonePrompt.existing
                ? `Dock info exists${loadingZonePrompt.existing.dockNumbers ? ` (${loadingZonePrompt.existing.dockNumbers})` : ''} — update if needed.`
                : 'Add dock doors, lot entry directions, and check-in notes for drivers.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              <Pressable
                onPress={() => setShowLoadingZoneModal(true)}
                style={{
                  backgroundColor: '#0284C7',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                  {loadingZonePrompt.existing ? '✏️ Edit Dock Info' : '➕ Add Dock Info'}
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
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                  {loadingZonePrompt.existing ? 'Done' : 'No, Skip'}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {isRerouting && destination && (
          <View
            style={[
              styles.clearanceBanner,
              { backgroundColor: '#1D4ED8', borderColor: '#60A5FA', borderWidth: 1 },
            ]}
          >
            <Text style={styles.clearanceText}>
              🔄 Off route — recalculating truck route...
            </Text>
          </View>
        )}

        {activeClearanceAlert && (
          <View style={[styles.clearanceBanner, { backgroundColor: theme.danger }]}>
            <Text style={styles.clearanceText}>
              ⚠️ {activeClearanceAlert}
            </Text>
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
                    ? '#991B1B'
                    : '#78350F',
                borderColor: '#F59E0B',
                borderWidth: 1,
                gap: 6,
              },
            ]}
          >
            <Text style={styles.clearanceText}>
              ⏰{' '}
              {hosRemainingMinutes <= hosSettings.lowDriveAlertMinutes
                ? `Low HOS drive time (${hosRemainingMinutes}m left)`
                : `FMCSA 30-min break due in ${breakDueMinutesRemaining}m`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              <Pressable
                onPress={() => onOpenFinder?.('FUEL_FINDER')}
                style={{ backgroundColor: '#D97706', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 12 }}>
                  🅿 Find Parking
                </Text>
              </Pressable>
              <Pressable
                onPress={() => takeThirtyMinBreak()}
                style={{ backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>
                  ☕ Log 30m Break
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {weatherAlerts[0] &&
          dismissedWeatherKey !== `${weatherAlerts[0].event}|${weatherAlerts[0].headline}` && (
            <View
              style={[
                styles.clearanceBanner,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor:
                    weatherAlerts[0].severity === 'Extreme' || weatherAlerts[0].severity === 'Severe'
                      ? '#7C2D12'
                      : '#1E3A8A',
                },
              ]}
            >
              <Text numberOfLines={2} style={[styles.clearanceText, { flex: 1, textAlign: 'left' }]}>
                {weatherAlerts[0].isWindOrChainHazard ? '🌬️' : '🌩️'} {weatherAlerts[0].event}: {weatherAlerts[0].headline}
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
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 12 }}>✕</Text>
              </Pressable>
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
              <Text style={[styles.panelHeader, { color: theme.textMuted }]}>
                MAP LAYERS
              </Text>
              {FILTER_CHIPS.map((chip) => {
                const active = activeLayers.includes(chip.key);
                return (
                  <Pressable
                    key={chip.key}
                    onPress={() => toggleLayer(chip.key)}
                    style={[
                      styles.menuItem,
                      {
                        backgroundColor: active
                          ? theme.surfaceElevated
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.menuItemText, { color: theme.text }]}>
                      {chip.label}
                    </Text>
                    <Text
                      style={{
                        color: active ? theme.success : theme.textMuted,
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
              <Text style={[styles.panelHeader, { color: theme.textMuted }]}>
                SETTINGS & TOOLS (SCROLL)
              </Text>
              {destination && (
                <>
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      setShowLayersMenu(true);
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={[styles.menuItemText, { color: theme.text }]}>
                      🗺️ Map Layers ({activeLayers.length})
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
                      <Text style={[styles.menuItemText, { color: theme.success }]}>
                        ✓ Confirm Stop Arrival
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => {
                      setShowQuickMenu(false);
                      const shareEtaAction = () => {
                        const msg = [
                          fleetSettings.fleetEnabled && (fleetSettings.companyName || fleetSettings.unitNumber)
                            ? `🚛 ${[fleetSettings.companyName, fleetSettings.unitNumber].filter(Boolean).join(' · ')}`
                            : '🚛 Truck Route Update',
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
                        setPaywallState({ feature: 'COMMERCIAL_TOOLS', pendingAction: shareEtaAction });
                        return;
                      }
                      shareEtaAction();
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={[styles.menuItemText, { color: '#93C5FD' }]}>
                      {canCommercial ? '📤 Share Live ETA' : '📤 Share Live ETA 🔒'}
                    </Text>
                  </Pressable>
                </>
              )}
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
                <Text style={[styles.menuItemText, { color: theme.info }]}>
                  {authSession?.mode === 'ADMIN'
                    ? `🛡️ Admin Signed In (${subscriptionTier})`
                    : authSession?.mode === 'FLEET_TRUCK'
                      ? `🚛 Truck #${authSession.truckNumber} · ${authSession.fleetCode}`
                      : authSession?.mode === 'USER'
                        ? `👤 ${authSession.displayName}`
                        : '🔐 Sign In (User or Fleet #)'}
                </Text>
              </Pressable>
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
                <Text style={[styles.menuItemText, { color: theme.primary }]}>
                  💎 Plan:{' '}
                  {subscriptionTier === 'FREE'
                    ? 'Free Safety (Upgrade)'
                    : subscriptionTier === 'PRO_DRIVER'
                      ? 'Pro Driver ✓'
                      : 'Fleet Pro ✓'}
                </Text>
              </Pressable>
            {onOpenFinder && (
              <>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder('FUEL_FINDER');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    ⛽ Fuel & Parking List
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder('FOOD_FINDER');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    🍔 Truckers Recommendations {!canCommercial ? '🔒 PRO' : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder('DELIVERY_FINDER');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    📦 Delivery Docks {!canCommercial ? '🔒 PRO' : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder?.('FLEET_SETTINGS');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.info }]}>
                    🏢 Fleet Settings
                    {!canFleet
                      ? ' 🔒 FLEET'
                      : fleetSettings.fleetEnabled
                        ? ` (${fleetSettings.companyName || fleetSettings.unitNumber || 'ON'})`
                        : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder('SERVICES_FINDER');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    🛠️ Services (Free / Fleet / Paid)
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setShowQuickMenu(false);
                    onOpenFinder('TRIP_LOG');
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.text }]}>
                    📒 Mileage Logger & IFTA {!canIfta ? '🔒 PRO' : ''}
                  </Text>
                </Pressable>
              </>
            )}

            <Pressable
              onPress={() => cycleThemePreference()}
              onLongPress={() => toggleTheme()}
              style={[styles.menuItem, { borderTopWidth: 1, borderTopColor: theme.border }]}
            >
              <Text style={[styles.menuItemText, { color: theme.text }]}>
                {themePreference === 'auto'
                  ? `🌅 Theme: Auto Solar (${themeMode === 'day' ? 'Day' : 'Night'})`
                  : themeMode === 'night'
                    ? '🌙 Theme: Night (Tap for Day / Auto)'
                    : '☀️ Theme: Day (Tap for Auto)'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => toggleVoiceAlerts()}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.text }]}>
                {voiceAlertsEnabled ? '🔊 Voice Alerts: ON' : '🔇 Voice Alerts: OFF'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => toggleUnitMode()}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.text }]}>
                {unitMode === 'METRIC'
                  ? '🍁 Units: Canada (KM/H · km)'
                  : '🇺🇸 Units: US (MPH · mi)'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                setOpenPlanMode(false);
                setShowDestinationModal(true);
              }}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.info }]}>
                🔍 Search Destination / Diesel...
              </Text>
            </Pressable>

            {destination && (
              <Pressable
                onPress={() => {
                  setShowQuickMenu(false);
                  const openPlanner = () => {
                    setOpenPlanMode(true);
                    setShowDestinationModal(true);
                  };
                  if (!canMultiStop) {
                    setPaywallState({ feature: 'MULTI_STOP_ROUTING', pendingAction: openPlanner });
                    return;
                  }
                  openPlanner();
                }}
                style={styles.menuItem}
              >
                <Text style={[styles.menuItemText, { color: theme.success }]}>
                  🗺️ Plan Route & Diesel Stops {!canMultiStop ? '🔒 PRO' : ''}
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
              <Text style={[styles.menuItemText, { color: theme.text }]}>
                ⏱️ HOS Settings &amp; Clocks ({hosHours}h {hosMins}m)
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                if (!canOffline) {
                  setPaywallState({
                    feature: 'OFFLINE_ZONES',
                    pendingAction: () => setShowOfflineZones(true),
                  });
                  return;
                }
                setShowOfflineZones(true);
              }}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.text }]}>
                📥 Offline Zones ({offlineZones.length}) {!canOffline ? '🔒 PRO' : ''}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                setShowCloudSettings(true);
              }}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.info }]}>
                🔑 API Keys & Cloud Sync
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                setShowFeedbackModal(true);
              }}
              style={styles.menuItem}
            >
              <Text style={[styles.menuItemText, { color: theme.info }]}>
                💬 App Feedback & Bugs
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                setShowAdminModal(true);
              }}
              style={[
                styles.menuItem,
                { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <Text style={[styles.menuItemText, { color: '#F59E0B' }]}>
                🛡️ Admin Controls{' '}
                {authSession?.mode === 'ADMIN' ? `(${subscriptionTier})` : '· 🔒 Login'}
              </Text>
            </Pressable>

            <View style={[styles.stopsSection, { borderTopColor: theme.border }]}>
              <Text style={[styles.panelHeader, { color: theme.textMuted }]}>
                SYNC: {isFirebaseConfigured() ? 'CLOUD READY' : 'LOCAL ONLY'}
                {pendingSyncCount > 0 ? ` (${pendingSyncCount} QUEUED)` : ''}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }}>
                <Image
                  source={require('../assets/community-logo.png')}
                  style={{ width: 42, height: 42 }}
                  resizeMode="contain"
                />
                <View>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '900' }}>
                    Community Trucker
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                    KB Software · v1.1.0
                  </Text>
                </View>
              </View>
              <Text style={[styles.panelHeader, { color: theme.textMuted, marginTop: 4 }]}>
                RECENT DESTINATIONS
              </Text>
              {recentDestinations.map((dest) => {
                const active = destination?.label === dest.label;
                return (
                  <Pressable
                    key={dest.label}
                    onPress={() => {
                      setDestination(dest);
                      setShowQuickMenu(false);
                    }}
                    style={styles.menuItem}
                  >
                    <Text style={[styles.menuItemText, { color: theme.text }]}>
                      🎯 {dest.label}
                    </Text>
                    {active && (
                      <Text style={{ color: theme.success, fontWeight: '900' }}>
                        ✓
                      </Text>
                    )}
                  </Pressable>
                );
              })}
              {destination && (
                <Pressable
                  onPress={() => {
                    setDestination(null);
                    setShowQuickMenu(false);
                  }}
                  style={styles.menuItem}
                >
                  <Text style={[styles.menuItemText, { color: theme.danger }]}>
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
                      📍 {stop.label}
                    </Text>
                    <Text style={{ color: theme.danger, fontWeight: '900' }}>✕</Text>
                  </Pressable>
                ))}
              </View>
            )}
            </ScrollView>
          </View>
        )}
      </View>

      {/* Map Zoom, Follow & Layers Rail (Left edge when routing like Garmin; Right edge in Free Drive) */}
      {!selectedItem && !showQuickMenu && !showLayersMenu && (
        <View
          style={[
            styles.mapControls,
            destination
              ? {
                  left: Math.max(10, hudInsets.horizontal),
                  right: undefined,
                  bottom: windowWidth >= 560 ? 100 : 154,
                  gap: 6,
                }
              : { right: Math.max(14, hudInsets.horizontal + 6) },
          ]}
          pointerEvents="box-none"
        >
          <Pressable
            onPress={() => mapRef.current?.zoomIn()}
            accessibilityLabel="Zoom in"
            style={[
              destination ? styles.garminRailBtn : styles.controlBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.controlText, destination && { fontSize: 18 }, { color: theme.text }]}>+</Text>
          </Pressable>
          <Pressable
            onPress={() => mapRef.current?.zoomOut()}
            accessibilityLabel="Zoom out"
            style={[
              destination ? styles.garminRailBtn : styles.controlBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.controlText, destination && { fontSize: 18 }, { color: theme.text }]}>−</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setFollowMode(true);
              mapRef.current?.recenter();
            }}
            accessibilityLabel={
              followMode ? 'Following vehicle (tap to recenter)' : 'Resume vehicle follow mode'
            }
            style={[
              destination ? styles.garminRailBtn : styles.controlBtn,
              {
                backgroundColor: followMode ? '#2E7D32' : theme.surface,
                borderColor: followMode ? '#4ADE80' : theme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.controlText,
                destination && { fontSize: 16 },
                { color: followMode ? '#FFFFFF' : theme.info },
              ]}
            >
              {followMode ? '🧭' : '⌖'}
            </Text>
          </Pressable>
          {destination && (
            <Pressable
              onPress={() => {
                setShowQuickMenu(false);
                setShowLayersMenu((v) => !v);
              }}
              accessibilityLabel="Toggle map layers"
              style={[
                styles.garminRailBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={{ fontSize: 15 }}>🗺️</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Garmin Bottom Driving Strip (when routing) */}
      {!selectedItem && destination && (
        <View
          style={[
            styles.garminBottomWrap,
            {
              left: Math.max(10, hudInsets.horizontal),
              right: Math.max(10, hudInsets.horizontal),
            },
          ]}
          pointerEvents="box-none"
        >
          {/* Compact hazard / road shield report buttons right above bottom-right card */}
          <View style={styles.garminQuickReportRow} pointerEvents="box-none">
            <Pressable
              onPress={() => {
                setActiveSafetySegment(null);
                setShowSafetyModal(true);
              }}
              accessibilityLabel="Report bad truck road"
              style={[
                styles.garminMiniFab,
                {
                  backgroundColor:
                    themeMode === 'night'
                      ? 'rgba(17, 24, 39, 0.92)'
                      : theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 16 }}>🛡️</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowHazardModal(true)}
              accessibilityLabel="Report road hazard"
              style={[
                styles.garminMiniFab,
                { backgroundColor: '#F59E0B', borderColor: '#FFFFFF' },
              ]}
            >
              <Text style={{ fontSize: 16 }}>⚠️</Text>
            </Pressable>
          </View>

          {windowWidth < 560 && (
            <View style={{ alignItems: 'center', marginBottom: 6 }} pointerEvents="box-none">
              <View
                style={[
                  styles.roadNameCenterPill,
                  {
                    backgroundColor:
                      themeMode === 'night'
                        ? 'rgba(15, 23, 42, 0.94)'
                        : 'rgba(255, 255, 255, 0.96)',
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.roadNameCenterText, { color: theme.text }]}
                >
                  {liveRoadName || activeTargetLabel}
                </Text>
              </View>
            </View>
          )}

          <View style={styles.garminBottomRow} pointerEvents="box-none">
            <Pressable
              accessibilityLabel="Open truck profiles"
              onPress={() => {
                setShowLayersMenu(false);
                setShowQuickMenu(false);
                onOpenTruckProfiles?.();
              }}
            >
              <SpeedLimitHUD
                currentSpeedMph={currentSpeedMph}
                truckSpeedLimitMph={nearbySpeedLimit}
                governedSpeedMph={activeCompanyGovernorMph}
                unitMode={unitMode}
                garminStyle
                theme={theme}
              />
            </Pressable>

            {windowWidth >= 560 && (
              <View
                style={[
                  styles.roadNameCenterPill,
                  {
                    backgroundColor:
                      themeMode === 'night'
                        ? 'rgba(15, 23, 42, 0.94)'
                        : 'rgba(255, 255, 255, 0.96)',
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.roadNameCenterText, { color: theme.text }]}
                >
                  {liveRoadName || activeTargetLabel}
                </Text>
              </View>
            )}

            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 6 }}>
              <Pressable
                accessibilityLabel="Open route turn list"
                onPress={() => {
                  if (routeResult?.steps && routeResult.steps.length > 0) {
                    setShowTurnsModal(true);
                  } else {
                    setShowDestinationModal(true);
                  }
                }}
                style={[
                  styles.garminRightDock,
                  {
                    backgroundColor:
                      themeMode === 'night'
                        ? 'rgba(15, 23, 42, 0.95)'
                        : 'rgba(255, 255, 255, 0.97)',
                    borderColor:
                      themeMode === 'night'
                        ? 'rgba(255,255,255,0.18)'
                        : theme.border,
                  },
                ]}
              >
                <View style={styles.etaGrid}>
                  <View style={styles.etaCol}>
                    <Text style={[styles.garminMetricVal, { color: theme.text }]}>
                      {liveRouteProgress
                        ? convertMilesToDisplay(
                            liveRouteProgress.remainingDistanceMiles,
                            unitMode,
                            1,
                          )
                        : '--'}
                    </Text>
                    <Text style={[styles.garminMetricLbl, { color: theme.textMuted }]}>
                      {getDistanceUnitLabel(unitMode)}
                    </Text>
                  </View>
                  <View style={styles.etaCol}>
                    <Text style={[styles.garminMetricVal, { color: '#22C55E' }]}>
                      {liveRouteProgress
                        ? `${liveRouteProgress.remainingDurationMinutes}m`
                        : '--'}
                    </Text>
                    <Text style={[styles.garminMetricLbl, { color: theme.textMuted }]}>
                      Arrive In
                    </Text>
                  </View>
                  <View style={styles.etaCol}>
                    <Text style={[styles.garminMetricVal, { color: theme.text }]}>
                      {arrivalTimeLabel}
                    </Text>
                    <Text style={[styles.garminMetricLbl, { color: theme.textMuted }]}>
                      Arrival
                    </Text>
                  </View>
                </View>
              </Pressable>

              <Pressable
                onPress={() => setDestination(null)}
                accessibilityLabel="End route"
                style={[
                  styles.garminEndBtn,
                  {
                    backgroundColor:
                      themeMode === 'night'
                        ? 'rgba(15, 23, 42, 0.95)'
                        : 'rgba(255, 255, 255, 0.97)',
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ color: theme.text, fontWeight: '900', fontSize: 15 }}>✕</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Free Drive Bottom-Left Speedometer + Dock */}
      {!selectedItem && !destination && (
        <View style={styles.bottomStack} pointerEvents="box-none">
          <View style={styles.speedRow} pointerEvents="box-none">
            <SpeedLimitHUD
              currentSpeedMph={currentSpeedMph}
              truckSpeedLimitMph={nearbySpeedLimit}
              governedSpeedMph={activeCompanyGovernorMph}
              unitMode={unitMode}
              theme={theme}
            />
          </View>

          <View style={styles.fabRow} pointerEvents="box-none">
            <Pressable
              accessibilityLabel="Open truck profiles"
              onPress={() => {
                setShowLayersMenu(false);
                setShowQuickMenu(false);
                onOpenTruckProfiles?.();
              }}
              style={[
                styles.etaDock,
                {
                  backgroundColor:
                    themeMode === 'night'
                      ? 'rgba(15, 23, 42, 0.94)'
                      : 'rgba(255, 255, 255, 0.96)',
                  borderColor:
                    themeMode === 'night'
                      ? 'rgba(255,255,255,0.16)'
                      : theme.border,
                },
              ]}
            >
              <View style={styles.etaGrid}>
                <View style={styles.etaCol}>
                  <Text style={[styles.etaBig, { color: theme.text }]}>
                    {destination ? arrivalTimeLabel : 'Free'}
                  </Text>
                  <Text style={[styles.etaLabel, { color: theme.textMuted }]}>
                    {destination ? 'arrival' : 'drive'}
                  </Text>
                </View>
                <View style={styles.etaCol}>
                  <Text style={[styles.etaBig, { color: '#4ADE80' }]}>
                    {destination && liveRouteProgress
                      ? liveRouteProgress.remainingDurationMinutes
                      : `${hosHours}h`}
                  </Text>
                  <Text style={[styles.etaLabel, { color: theme.textMuted }]}>
                    {destination ? 'min.' : 'HOS left'}
                  </Text>
                </View>
                <View style={styles.etaCol}>
                  <Text style={[styles.etaBig, { color: theme.text }]}>
                    {destination && liveRouteProgress
                      ? convertMilesToDisplay(liveRouteProgress.remainingDistanceMiles, unitMode, 1)
                      : liveMileageTracker.active || liveMileageTracker.accumulatedMiles > 0
                        ? convertMilesToDisplay(liveMileageTracker.accumulatedMiles, unitMode, 1)
                        : activeProfile
                          ? formatInchesToFeetInches(activeProfile.heightInches)
                          : 'Rig'}
                  </Text>
                  <Text style={[styles.etaLabel, { color: theme.textMuted }]}>
                    {destination
                      ? `${getDistanceUnitLabel(unitMode)} left`
                      : liveMileageTracker.active || liveMileageTracker.accumulatedMiles > 0
                        ? `live ${getDistanceUnitLabel(unitMode)}`
                        : 'height'}
                  </Text>
                </View>
              </View>
            </Pressable>

            <View style={styles.bottomActions}>
              <Pressable
                onPress={() => {
                  setActiveSafetySegment(null);
                  setShowSafetyModal(true);
                }}
                accessibilityLabel="Report bad truck road"
                style={[
                  styles.roundActionBtn,
                  {
                    backgroundColor:
                      themeMode === 'night'
                        ? 'rgba(17, 24, 39, 0.94)'
                        : theme.surface,
                    borderColor: 'rgba(255,255,255,0.18)',
                  },
                ]}
              >
                <Text style={styles.roundActionIcon}>🛡️</Text>
              </Pressable>

              <Pressable
                onPress={() => setShowHazardModal(true)}
                accessibilityLabel="Report road hazard"
                style={[styles.wazeReportFab, { backgroundColor: '#F59E0B' }]}
              >
                <Text style={styles.wazeReportIcon}>⚠️</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Unified Pin Detail Bottom Sheet */}
      <MapDetailSheet
        selected={selectedItem}
        theme={theme}
        onClose={() => setSelectedItem(null)}
      />

      {/* One-Tap Hazard Modal */}
      <HazardReportModal
        visible={showHazardModal}
        theme={theme}
        onSelectHazard={(type) => {
          const hazard = addHazard(
            type,
            centerCoord.latitude,
            centerCoord.longitude,
          );
          speakAlert(
            `Reported ${type.replace(/_/g, ' ').toLowerCase()}`,
            voiceAlertsEnabled,
          );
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

      {/* Admin Login Gate & QA Control Panel (Settings -> Admin Controls) */}
      <AdminSettingsModal
        visible={showAdminModal}
        theme={theme}
        onSyncReset={() => setPendingSyncCount(getPendingSyncCount())}
        onClose={() => setShowAdminModal(false)}
      />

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
          speakAlert(
            `Reported bad truck road: ${seg.roadName}`,
            voiceAlertsEnabled,
          );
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
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
          <View
            style={{
              maxHeight: '78%',
              backgroundColor: theme.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 2,
              borderColor: theme.border,
              padding: 18,
              paddingBottom: 56,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ color: theme.info, fontSize: 11, fontWeight: '900' }}>
                  TURN-BY-TURN MANEUVERS
                </Text>
                <Text style={{ color: theme.text, fontSize: 19, fontWeight: '900' }}>
                  {destination?.label ?? 'Active Route'}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowTurnsModal(false)}
                style={{ backgroundColor: theme.surfaceElevated, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 }}
              >
                <Text style={{ color: theme.text, fontWeight: '800' }}>Close</Text>
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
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
                  <Text style={{ color: theme.info, fontSize: 13, fontWeight: '900' }}>
                    {st.distanceMiles.toFixed(1)} mi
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
  map: {
    flex: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: MAP_HUD_TOP_OFFSET,
    left: 0,
    right: 0,
    gap: 10,
  },
  navCard: {
    marginHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  navMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
  },
  laneStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderTopWidth: 1,
  },
  laneArrows: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  laneArrow: {
    fontSize: 16,
    fontWeight: '900',
  },
  thenText: {
    fontSize: 12,
    fontWeight: '700',
  },
  turnIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  turnArrow: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 28,
  },
  navTextBlock: {
    flex: 1,
    gap: 1,
  },
  navDistance: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
  },
  navInstruction: {
    fontSize: 13,
    fontWeight: '700',
  },
  menuBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hamburger: {
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hamburgerBar: {
    width: 18,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  subBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 8,
  },
  subLeft: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  subRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  glassPill: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  dropdownTriggerText: {
    fontSize: 13,
    fontWeight: '800',
  },
  clearanceBanner: {
    marginHorizontal: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  clearanceText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  dropdownPanel: {
    width: 245,
    borderRadius: 16,
    borderWidth: 2,
    padding: 8,
    gap: 2,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 14,
  },
  layersPanel: {
    alignSelf: 'flex-start',
    marginLeft: 12,
  },
  quickPanel: {
    alignSelf: 'flex-start',
    marginLeft: 12,
  },
  panelHeader: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 10,
    gap: 8,
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: '700',
  },
  stopsSection: {
    borderTopWidth: 1,
    marginTop: 4,
    paddingTop: 6,
  },
  mapControls: {
    position: 'absolute',
    right: 14,
    bottom: 148,
    gap: 8,
  },
  controlBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  controlText: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 24,
  },
  bottomStack: {
    position: 'absolute',
    bottom: 56,
    left: 12,
    right: 12,
    gap: 10,
  },
  speedRow: {
    alignItems: 'flex-start',
  },
  fabRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  etaDock: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  etaGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  etaCol: {
    alignItems: 'center',
  },
  etaBig: {
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 21,
  },
  etaLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  bottomActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roundActionBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  roundActionIcon: {
    fontSize: 22,
  },
  wazeReportFab: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 12,
  },
  wazeReportIcon: {
    fontSize: 26,
  },
  garminTopIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#1B5E20',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  intersectionBarStrip: {
    backgroundColor: '#1B5E20',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  intersectionLanesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  intersectionLaneCell: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  intersectionLaneActive: {
    backgroundColor: '#EC4899',
    borderColor: '#FFFFFF',
  },
  garminRailBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  garminBottomWrap: {
    position: 'absolute',
    bottom: 28,
  },
  garminQuickReportRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
    marginBottom: 6,
  },
  garminMiniFab: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  garminBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  roadNameCenterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1.5,
    maxWidth: 180,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
  },
  roadNameCenterText: {
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
  },
  garminRightDock: {
    flex: 1,
    maxWidth: 230,
    borderRadius: 15,
    borderWidth: 1.5,
    paddingHorizontal: 7,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  garminEndBtn: {
    width: 38,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
  },
  garminMetricVal: {
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 18,
  },
  garminMetricLbl: {
    fontSize: 9,
    fontWeight: '800',
  },
});
