import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MOCK_FUEL_STATIONS,
  MOCK_ROUTE_DESTINATION,
  MOCK_ROUTE_ORIGIN,
  MOCK_SAFETY_SEGMENTS,
  MOCK_SERVICES,
} from '../data/mockData';
import {
  getPendingSyncBreakdown,
  getPendingSyncCount,
  loadPendingSyncQueue,
  persistAppFeedback,
  persistCommunityReview,
  persistHazard,
  resetSyncQueue,
} from '../services/firebaseService';
import {
  getClosestFuelStations,
  getFuelStationsAlongRoute,
  isEnglishLatinLabel,
  scoreAddressRelevance,
} from '../services/localPoiService';
import {
  declutterByZoom,
  getZoomDisplayTier,
} from '../services/mapDeclutterService';
import { parseNwsAlerts } from '../services/weatherAlertService';
import {
  formatFuelPrice,
  getEiaRegionForCoordinate,
  parseEiaFuelResponse,
} from '../services/fuelPriceService';
import {
  computeZoneFromLine,
  getOfflineCorridorData,
} from '../services/offlineZoneService';
import {
  formatInchesToFeetInches,
  getFallbackSignsNear,
  inferSpeedLimitFromHighway,
  parseHeightToInches,
  parseSpeedToMph,
  resetOverpassState,
  selectBestRoadFromElements,
} from '../services/roadSignService';
import {
  adjustDurationForSpeedPolicy,
  buildBridgeDetourWaypoints,
  calculateTruckRoute,
  calculateTruckRouteOptions,
  computeBearingDegrees,
  computeFollowCameraTarget,
  decodeHerePolyline,
  findRouteLowBridgeSign,
  getActiveNavigationTurn,
  getLiveRouteProgress,
  getRouteTurnCount,
  isOffRoute,
  scanPolylineRestrictions,
  snapLocationToRoute,
} from '../services/routingService';
import {
  computeSolarThemeMode,
  summarizeFuelCardReports,
  useAppStore,
} from '../store/useAppStore';
import { useDiagnosticsStore } from '../store/useDiagnosticsStore';
import { useCommunityBridgeStore } from '../store/useCommunityBridgeStore';
import {
  computeLearnedPaceFactor,
  useRouteLearningStore,
} from '../store/useRouteLearningStore';
import {
  INITIAL_TEMP_ADMIN,
  SEED_ADMIN_CREDENTIALS,
  useAuthStore,
} from '../store/useAuthStore';
import {
  getRequiredTierForFeature,
  hasFeatureAccess,
  SUBSCRIPTION_PLANS,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { AVAILABLE_FLEET_CARDS } from '../types/models';
import {
  clampSpeedLimitOffsetMph,
  DEFAULT_FLEET_SETTINGS,
  getEffectiveClearanceHeightInches,
  getEffectiveCompanyGovernorMph,
  getEffectiveCompanySpeedOffsetMph,
  isFuelCanopyTooLow,
  isFuelStationInFleetNetwork,
  isOverGovernedSpeed,
  isServiceInFleetNetwork,
  useFleetStore,
} from '../store/useFleetStore';
import { useHazardStore } from '../store/useHazardStore';
import {
  formatTripLogCsv,
  summarizeStateMileage,
  useLogStore,
} from '../store/useLogStore';
import {
  getRecommendedPlacesNear,
  getReviewSummary,
  useReviewStore,
} from '../store/useReviewStore';
import {
  parseRegionStateCode,
  resolveFuelStationName,
} from '../services/localPoiService';
import {
  convertMilesToDisplay,
  convertMphToDisplay,
  formatDistanceLabel,
  getSpeedUnitLabel,
} from '../services/unitService';
import { useSafetyStore } from '../store/useSafetyStore';
import { useTruckStore } from '../store/useTruckStore';

test('useTruckStore manages profiles and active selection', () => {
  const initialCount = useTruckStore.getState().profiles.length;
  assert.equal(initialCount, 0);
  assert.equal(useTruckStore.getState().activeProfileId, null);
  useTruckStore.getState().addProfile({
    name: 'Volvo VNL 860 + Reefer',
    heightInches: 162,
    weightLbs: 79000,
    widthInches: 102,
    lengthFeet: 70,
    axleCount: 5,
    hazmatClass: 'None',
  });

  const stateAfterAdd = useTruckStore.getState();
  assert.equal(stateAfterAdd.profiles.length, initialCount + 1);
  const created = stateAfterAdd.profiles[stateAfterAdd.profiles.length - 1];
  assert.equal(stateAfterAdd.activeProfileId, created.id);

  useTruckStore.getState().deleteProfile(created.id);
  assert.equal(useTruckStore.getState().profiles.length, initialCount);
});

test('useHazardStore adds 2-hour hazards, upvotes, and prunes expired', () => {
  const created = useHazardStore
    .getState()
    .addHazard('DEBRIS', 41.55, -87.88);
  assert.ok(created.expiresAt - created.reportedAt >= 2 * 60 * 60 * 1000 - 100);

  useHazardStore.getState().upvoteHazard(created.id);
  const updated = useHazardStore
    .getState()
    .hazards.find((h) => h.id === created.id);
  assert.equal(updated?.upvotes, 2);

  // Inject an expired hazard and verify pruneExpired removes it
  const expired = {
    ...created,
    id: 'haz-expired-test',
    expiresAt: Date.now() - 1000,
  };
  useHazardStore
    .getState()
    .setHazards([expired, ...useHazardStore.getState().hazards]);
  useHazardStore.getState().pruneExpired();
  assert.equal(
    useHazardStore.getState().hazards.some((h) => h.id === 'haz-expired-test'),
    false,
  );
});

test('useSafetyStore updates segment scores and avoid list', () => {
  assert.equal(Object.keys(useSafetyStore.getState().segments).length, 0);
  useSafetyStore.getState().setSegments(MOCK_SAFETY_SEGMENTS);
  const segId = 'seg-i80-joliet';
  const before = useSafetyStore.getState().segments[segId].safetyScore;

  useSafetyStore
    .getState()
    .submitSafetyVote(segId, false, ['NARROW_LANES', 'BAD_SHOULDER']);
  const after = useSafetyStore.getState().segments[segId];
  assert.ok(after.safetyScore <= before);
  assert.ok(after.topTags.includes('NARROW_LANES'));

  const avoidIds = useSafetyStore.getState().getAvoidSegmentIds();
  assert.ok(avoidIds.includes('seg-i80-gary'));

  const reported = useSafetyStore.getState().reportBadRoad({
    roadName: 'Main St Low Bridge',
    latitude: 41.55,
    longitude: -87.9,
    tags: ['LOW_BRIDGE', 'TIGHT_TURN'],
    affectedVehicles: ['SEMI_53FT', 'BOX_TRUCK'],
    reportedMaxHeightInches: 150,
  });
  assert.equal(reported.safetyScore < 40, true);
  assert.equal(reported.reportedMaxHeightInches, 150);
  assert.ok(useSafetyStore.getState().getAvoidSegmentIds().includes(reported.segmentId));
});

test('useAppStore manages route stops, fuel updates, and theme toggle', () => {
  useAppStore.getState().mergeLivePois(MOCK_FUEL_STATIONS, [], MOCK_SERVICES);
  const initialTheme = useAppStore.getState().themeMode;
  useAppStore.getState().toggleTheme();
  assert.notEqual(useAppStore.getState().themeMode, initialTheme);

  useAppStore.getState().addRouteStop({
    id: 'fuel-1',
    label: "Love's #412",
    latitude: 41.531,
    longitude: -88.012,
    kind: 'FUEL',
  });
  // Duplicate add should be ignored
  useAppStore.getState().addRouteStop({
    id: 'fuel-1',
    label: "Love's #412",
    latitude: 41.531,
    longitude: -88.012,
    kind: 'FUEL',
  });
  assert.equal(useAppStore.getState().routeStops.length, 1);

  useAppStore.getState().updateFuelPrices('fuel-1', 3.69, 3.75, 3.39, 'OPEN');
  const fuel = useAppStore
    .getState()
    .fuelStations.find((f) => f.id === 'fuel-1');
  assert.equal(fuel?.dieselPriceCash, 3.69);

  useAppStore.getState().removeRouteStop('fuel-1');
  assert.equal(useAppStore.getState().routeStops.length, 0);

  const services = useAppStore.getState().services;
  assert.ok(services.some((s) => s.tier === 'FREE_BASIC'));
  assert.ok(services.some((s) => s.tier === 'FLEET'));
  assert.ok(services.some((s) => s.tier === 'PAID'));
  useAppStore.getState().setServiceTierFilter('FLEET');
  assert.equal(useAppStore.getState().serviceTierFilter, 'FLEET');

  const beforeHos = useAppStore.getState().hosRemainingMinutes;
  useAppStore.getState().tickHosMinute();
  assert.equal(useAppStore.getState().hosRemainingMinutes, beforeHos - 1);

  useAppStore.getState().setDestination({
    label: 'Hammond Industrial',
    coordinate: { latitude: 41.588, longitude: -87.495 },
  });
  assert.equal(useAppStore.getState().destination?.label, 'Hammond Industrial');
  assert.equal(useAppStore.getState().recentDestinations[0]?.label, 'Hammond Industrial');

  // Speed-aware HOS: parked (<5 mph) or SLEEPER does not consume driving time
  const hosBeforeParked = useAppStore.getState().hosRemainingMinutes;
  useAppStore.getState().tickHosMinute(0);
  assert.equal(useAppStore.getState().hosRemainingMinutes, hosBeforeParked);
  useAppStore.getState().setDutyStatus('SLEEPER');
  useAppStore.getState().tickHosMinute(65);
  assert.equal(useAppStore.getState().hosRemainingMinutes, hosBeforeParked);
  useAppStore.getState().setDutyStatus('DRIVING');

  // Free drive mode clears destination & route stops
  useAppStore.getState().setDestination(null);
  assert.equal(useAppStore.getState().destination, null);

  // Route planner stop sequencing and arrival confirmation per stop
  useAppStore.getState().setDestination({
    label: 'Final Warehouse',
    coordinate: { latitude: 41.6, longitude: -87.5 },
  });
  useAppStore.getState().setRouteStops([
    {
      id: 'fuel-mid',
      label: 'Pilot Diesel',
      latitude: 41.55,
      longitude: -87.8,
      kind: 'FUEL',
    },
    {
      id: 'scale-mid',
      label: 'CAT Scale',
      latitude: 41.57,
      longitude: -87.65,
      kind: 'SERVICE',
    },
  ]);
  useAppStore.getState().moveRouteStop('scale-mid', 'UP');
  assert.equal(useAppStore.getState().routeStops[0].id, 'scale-mid');
  const leg1 = useAppStore.getState().completeCurrentStop();
  assert.equal(leg1.routeCompleted, false);
  assert.equal(leg1.nextTargetLabel, 'Pilot Diesel');
  const leg2 = useAppStore.getState().completeCurrentStop();
  assert.equal(leg2.routeCompleted, false);
  assert.equal(leg2.nextTargetLabel, 'Final Warehouse');
  const legFinal = useAppStore.getState().completeCurrentStop();
  assert.equal(legFinal.routeCompleted, true);
  assert.equal(useAppStore.getState().destination, null);

  const initialVoice = useAppStore.getState().voiceAlertsEnabled;
  useAppStore.getState().toggleVoiceAlerts();
  assert.notEqual(useAppStore.getState().voiceAlertsEnabled, initialVoice);

  useAppStore.getState().addOfflineZone({
    id: 'zone-test-1',
    name: 'I-80 Corridor',
    center: { latitude: 41.542, longitude: -87.955 },
    radiusMiles: 15,
    downloadedAt: Date.now(),
    signCount: 6,
    sizeMbEstimate: 6.2,
    signs: [],
  });
  assert.equal(useAppStore.getState().offlineZones.length, 1);
  useAppStore.getState().removeOfflineZone('zone-test-1');
  assert.equal(useAppStore.getState().offlineZones.length, 0);

  const fuelCountBefore = useAppStore.getState().fuelStations.length;
  useAppStore.getState().mergeLivePois(
    [
      {
        id: 'osm-test-fuel',
        name: 'Real OSM Fuel',
        brand: 'Pilot',
        latitude: 41.55,
        longitude: -87.9,
        dieselPriceCash: 3.79,
        dieselPriceCredit: 3.86,
        defPrice: 3.49,
        priceUpdatedAt: Date.now(),
        truckerRating: 4.4,
        amenities: ['OVERNIGHT_PARKING'],
        parkingStatus: 'OPEN',
      },
    ],
    [],
    [],
  );
  assert.equal(useAppStore.getState().fuelStations.length, fuelCountBefore + 1);
});

test('routingService computes clearance warning for over-height rigs', async () => {
  const overHeightRoute = await calculateTruckRoute({
    origin: MOCK_ROUTE_ORIGIN,
    destination: MOCK_ROUTE_DESTINATION,
    destinationLabel: 'Gary, IN',
    truckProfile: {
      id: 'tall-rig',
      name: 'Tall Rig',
      heightInches: 168,
      weightLbs: 78000,
      widthInches: 102,
      lengthFeet: 70,
      axleCount: 5,
      hazmatClass: 'None',
    },
  });

  assert.ok(overHeightRoute.clearanceWarning?.includes('Over-height'));
  assert.ok((overHeightRoute.nextTurnInstruction ?? '').length > 0);
  assert.equal(overHeightRoute.truckSpeedLimitMph, 65);
});

test('roadSignService parses clearances, speed limits, and builds fallback signs', () => {
  assert.equal(parseHeightToInches(`13'6"`), 162);
  assert.equal(parseHeightToInches('13 ft 6 in'), 162);
  assert.equal(parseHeightToInches('4.0 m'), 157);
  assert.equal(parseHeightToInches('none'), undefined);
  assert.equal(formatInchesToFeetInches(162), `13'6"`);
  assert.equal(parseSpeedToMph('55 mph'), 55);
  assert.equal(parseSpeedToMph('80'), 50);

  const signs = getFallbackSignsNear({ latitude: 41.542, longitude: -87.955 });
  assert.ok(signs.some((s) => s.kind === 'LOW_CLEARANCE'));
  assert.ok(signs.some((s) => s.kind === 'WEIGHT_LIMIT'));
  assert.ok(signs.some((s) => s.kind === 'TRAFFIC_SIGNAL'));
});

test('routingService returns mock truck route and decodes HERE polyline', async () => {
  const route = await calculateTruckRoute({
    origin: MOCK_ROUTE_ORIGIN,
    destination: MOCK_ROUTE_DESTINATION,
    stops: [
      {
        id: 'stop-1',
        label: 'Fuel',
        latitude: 41.55,
        longitude: -87.8,
        kind: 'FUEL',
      },
    ],
    truckProfile: useTruckStore.getState().profiles[0] ?? null,
    avoidSegmentIds: ['seg-i80-gary'],
  });

  assert.ok(route.polyline.length >= 2);
  assert.deepEqual(route.avoidedSegmentIds, ['seg-i80-gary']);

  // Known HERE Flexible Polyline example: BFoz5xJ67i1B1B7PzIhaxL7Y
  const decoded = decodeHerePolyline('BFoz5xJ67i1B1B7PzIhaxL7Y');
  assert.equal(decoded.length, 4);
  assert.ok(Math.abs(decoded[0].latitude - 50.10228) < 0.001);
  assert.ok(Math.abs(decoded[0].longitude - 8.69821) < 0.001);
});

test('Track 1-5 helpers: off-route detection, polyline bridge warning, offline zone lookup, and local sync queue', async () => {
  useAppStore.getState().mergeLivePois(MOCK_FUEL_STATIONS, [], []);
  const line = [
    { latitude: 41.54, longitude: -87.95 },
    { latitude: 41.54, longitude: -87.85 },
  ];
  assert.equal(isOffRoute({ latitude: 41.5405, longitude: -87.9 }, line, 0.25), false);
  assert.equal(isOffRoute({ latitude: 41.58, longitude: -87.9 }, line, 0.25), true);

  const bridgeWarn = scanPolylineRestrictions(
    line,
    {
      id: 'std',
      name: 'Standard 13\'6"',
      heightInches: 162,
      weightLbs: 80000,
      widthInches: 102,
      lengthFeet: 70,
      axleCount: 5,
      hazmatClass: 'None',
    },
    [
      {
        id: 'br-1',
        kind: 'LOW_CLEARANCE',
        label: `12'4"`,
        heightInches: 148,
        latitude: 41.54,
        longitude: -87.9,
      },
    ],
    [],
  );
  assert.ok(bridgeWarn?.includes(`12'4"`));

  const zoneData = getOfflineCorridorData(
    { latitude: 41.542, longitude: -87.95 },
    [
      {
        id: 'z-1',
        name: 'Corridor',
        center: { latitude: 41.54, longitude: -87.95 },
        radiusMiles: 10,
        downloadedAt: Date.now(),
        signCount: 1,
        sizeMbEstimate: 4.3,
        signs: [
          {
            id: 'z-sign',
            kind: 'LOW_CLEARANCE',
            label: `13'0"`,
            heightInches: 156,
            latitude: 41.541,
            longitude: -87.95,
          },
        ],
        cachedRoadSpeedMph: 55,
      },
    ],
  );
  assert.equal(zoneData.signs.length, 1);
  assert.equal(zoneData.cachedSpeedMph, 55);

  resetSyncQueue();
  await persistHazard({
    id: 'haz-queue-1',
    type: 'DEBRIS',
    latitude: 41.54,
    longitude: -87.95,
    reportedAt: Date.now(),
    expiresAt: Date.now() + 3600_000,
    upvotes: 1,
  });
  assert.equal(getPendingSyncCount(), 1);
  resetOverpassState();

  const sampleStations = Array.from({ length: 7 }, (_, i) => ({
    id: `st-${i}`,
    name: `Station ${i}`,
    brand: 'Pilot' as const,
    latitude: 41.54 + (7 - i) * 0.05,
    longitude: -87.95,
    dieselPriceCash: 3.79,
    dieselPriceCredit: 3.85,
    defPrice: 3.49,
    priceUpdatedAt: Date.now(),
    truckerRating: 4.5,
    amenities: [] as ('SHOWERS')[],
    parkingStatus: 'OPEN' as const,
  }));
  const closest5 = getClosestFuelStations(
    sampleStations,
    { latitude: 41.54, longitude: -87.95 },
    5,
  );
  assert.equal(closest5.length, 5);
  assert.equal(closest5[0].station.id, 'st-6');
  assert.ok(closest5[0].distanceMiles <= closest5[1].distanceMiles);

  const along = getFuelStationsAlongRoute(
    sampleStations,
    { latitude: 41.54, longitude: -87.95 },
    { latitude: 41.8, longitude: -87.95 },
    3,
  );
  assert.equal(along.length, 3);
  assert.ok(along[0].detourMiles <= along[1].detourMiles);

  // Fuel station canopy height input, confirmation, and preservation on mergeLivePois
  useAppStore.getState().mergeLivePois(
    [
      {
        id: 'osm-test-fuel',
        name: 'Real OSM Fuel',
        brand: 'Pilot',
        latitude: 41.55,
        longitude: -87.9,
        dieselPriceCash: 0,
        dieselPriceCredit: 0,
        defPrice: 0,
        priceUpdatedAt: Date.now(),
        truckerRating: 0,
        amenities: ['OVERNIGHT_PARKING'],
        parkingStatus: 'OPEN',
      },
    ],
    [],
    [],
  );
  useAppStore.getState().setFuelCanopyHeight('osm-test-fuel', 166);
  let st = useAppStore.getState().fuelStations.find((f) => f.id === 'osm-test-fuel');
  assert.equal(st?.canopyHeightInches, 166);
  assert.equal(st?.canopyHeightConfirmedCount, 1);

  useAppStore.getState().confirmFuelCanopyHeight('osm-test-fuel');
  st = useAppStore.getState().fuelStations.find((f) => f.id === 'osm-test-fuel');
  assert.equal(st?.canopyHeightConfirmedCount, 2);

  // Incoming live refresh without canopy must NOT erase driver-confirmed height
  useAppStore.getState().mergeLivePois(
    [
      {
        id: 'osm-test-fuel',
        name: 'Real OSM Fuel',
        brand: 'Pilot',
        latitude: 41.55,
        longitude: -87.9,
        dieselPriceCash: 3.79,
        dieselPriceCredit: 3.86,
        defPrice: 3.49,
        priceUpdatedAt: Date.now(),
        truckerRating: 4.4,
        amenities: ['OVERNIGHT_PARKING'],
        parkingStatus: 'OPEN',
      },
    ],
    [],
    [],
  );
  st = useAppStore.getState().fuelStations.find((f) => f.id === 'osm-test-fuel');
  assert.equal(st?.canopyHeightInches, 166);
  assert.equal(st?.canopyHeightConfirmedCount, 2);
});

test('useReviewStore reviews, recommendations near origin, and offline queue', async () => {
  resetSyncQueue();
  // App is not public yet — starts with zero fake reviews
  useReviewStore.getState().setReviews([]);
  assert.equal(useReviewStore.getState().reviews.length, 0);

  const origin = { latitude: 41.8818, longitude: -87.6231 };

  const created = useReviewStore.getState().addReview({
    placeId: 'fuel-nearby-1',
    placeKind: 'FUEL',
    placeName: "Love's Travel Stop — South Loop",
    authorName: 'TestRig88',
    rating: 5,
    recommended: true,
    comment: 'Clean showers, wide diesel lanes, hot food.',
    tags: ['Easy Turn-In', 'Hot Food'],
  });
  await persistCommunityReview(created);
  assert.equal(getPendingSyncCount(), 1);

  const summary = getReviewSummary(
    'fuel-nearby-1',
    useReviewStore.getState().reviews,
  );
  assert.equal(summary.count, 1);
  assert.equal(summary.recommendPct, 100);
  assert.equal(summary.avgRating, 5);

  const { fuelStations } = useAppStore.getState();
  const sampleLocalRestaurants = [
    {
      id: 'osm-local-1',
      name: 'Local Truck Diner',
      latitude: origin.latitude + 0.01,
      longitude: origin.longitude + 0.01,
      truckAccess: 'SEMI_PARKING' as const,
      priceTier: '$$' as const,
      driverRating: 0,
      tags: ['Local'],
    },
  ];
  useReviewStore.getState().addReview({
    placeId: 'osm-local-1',
    placeKind: 'FOOD',
    placeName: 'Local Truck Diner',
    authorName: 'TestDriver',
    rating: 5,
    recommended: true,
    comment: 'Easy pull-in for 53ft semi.',
    tags: ['Semi Parking'],
    parkingTruckTypes: ["53' Semi"],
    entryDifficulty: 'Easy',
    overnightAllowed: true,
  });

  const recs = getRecommendedPlacesNear(
    fuelStations,
    sampleLocalRestaurants,
    useReviewStore.getState().reviews,
    origin,
    60,
    5,
  );
  assert.ok(recs.length >= 2);
  assert.ok(recs.every((r) => r.distanceMiles <= 60));
  assert.ok(recs.some((r) => r.kind === 'FUEL'));
  assert.ok(recs.some((r) => r.kind === 'FOOD'));
  resetSyncQueue();
});

test('useFleetStore policies, fuel/service matching, speed governor, and clearance margin', () => {
  useFleetStore.getState().resetFleetSettings();
  const initialFleet = useFleetStore.getState().fleetSettings;
  assert.equal(initialFleet.fleetEnabled, false);
  assert.deepEqual(initialFleet.preferredFuelBrands, DEFAULT_FLEET_SETTINGS.preferredFuelBrands);

  useFleetStore.getState().updateFleetSettings({
    fleetEnabled: true,
    companyName: 'Midwest Freight',
    governedSpeedMph: 65,
    minCanopyMarginInches: 6,
  });

  const activeFleet = useFleetStore.getState().fleetSettings;
  assert.equal(isOverGovernedSpeed(64, activeFleet), false);
  assert.equal(isOverGovernedSpeed(68, activeFleet), true);

  const profile = useTruckStore.getState().profiles[0] ?? null;
  const expectedHeight = (profile?.heightInches ?? 162) + 6;
  assert.equal(getEffectiveClearanceHeightInches(profile, activeFleet), expectedHeight);

  assert.equal(
    isFuelStationInFleetNetwork({ brand: "Love's" }, activeFleet),
    true,
  );
  assert.equal(
    isFuelStationInFleetNetwork({ brand: 'Independent' }, activeFleet),
    false,
  );

  assert.equal(
    isServiceInFleetNetwork(
      { tier: 'FLEET', fleetNetworks: ['Comdata', 'FleetNet'] },
      activeFleet,
    ),
    true,
  );
  assert.equal(
    isServiceInFleetNetwork(
      { tier: 'PAID', fleetNetworks: ['Visa'] },
      activeFleet,
    ),
    false,
  );

  useFleetStore.getState().togglePreferredFuelBrand('TA');
  assert.ok(useFleetStore.getState().fleetSettings.preferredFuelBrands.includes('TA'));
  useFleetStore.getState().toggleFleetCardNetwork('FleetOne');
  assert.ok(useFleetStore.getState().fleetSettings.fleetCardNetworks.includes('FleetOne'));
  useFleetStore.getState().resetFleetSettings();
});

test('stop arrival progression, fuel price update, profile deletion, and sync queue breakdown', async () => {
  resetSyncQueue();
  useAppStore.getState().mergeLivePois(MOCK_FUEL_STATIONS, [], []);

  // Multi-stop arrival progression
  useAppStore.getState().setDestination({
    label: 'Gary, IN',
    coordinate: MOCK_ROUTE_DESTINATION,
  });
  useAppStore.getState().setRouteStops([
    { id: 's1', label: 'Fuel Stop 1', latitude: 41.55, longitude: -87.9, kind: 'FUEL' },
  ]);
  const step1 = useAppStore.getState().completeCurrentStop();
  assert.equal(step1.routeCompleted, false);
  assert.equal(step1.nextTargetLabel, 'Gary, IN');
  assert.equal(useAppStore.getState().routeStops.length, 0);

  const step2 = useAppStore.getState().completeCurrentStop();
  assert.equal(step2.routeCompleted, true);
  assert.equal(useAppStore.getState().destination, null);

  // Fuel price & parking update
  const firstFuel = useAppStore.getState().fuelStations[0];
  assert.ok(firstFuel);
  useAppStore.getState().updateFuelPrices(firstFuel.id, 3.69, 3.77, 3.39, 'FILLING_UP');
  const updatedFuel = useAppStore.getState().fuelStations.find((f) => f.id === firstFuel.id);
  assert.equal(updatedFuel?.dieselPriceCash, 3.69);
  assert.equal(updatedFuel?.parkingStatus, 'FILLING_UP');

  // Truck profile deletion keeps valid activeProfileId
  const beforeCount = useTruckStore.getState().profiles.length;
  useTruckStore.getState().addProfile({
    name: 'Temp Verification Rig',
    heightInches: 158,
    weightLbs: 72000,
    widthInches: 96,
    lengthFeet: 53,
    axleCount: 4,
    hazmatClass: 'None',
  });
  const tempId = useTruckStore.getState().activeProfileId!;
  useTruckStore.getState().deleteProfile(tempId);
  assert.equal(useTruckStore.getState().profiles.length, beforeCount);
  assert.notEqual(useTruckStore.getState().activeProfileId, tempId);

  // Sync queue itemized breakdown
  await persistHazard({
    id: 'haz-sync-1',
    type: 'TRAFFIC',
    latitude: 41.5,
    longitude: -87.9,
    reportedAt: Date.now(),
    expiresAt: Date.now() + 3600_000,
    upvotes: 1,
  });
  await persistCommunityReview({
    id: 'rev-sync-1',
    placeId: firstFuel.id,
    placeKind: 'FUEL',
    placeName: firstFuel.name,
    authorName: 'T-408',
    rating: 5,
    recommended: true,
    comment: 'Clean entrance',
    tags: [],
    createdAt: Date.now(),
  });
  const bd = getPendingSyncBreakdown();
  assert.equal(bd.total, 2);
  assert.equal(bd.hazards, 1);
  assert.equal(bd.reviews, 1);
  resetSyncQueue();
});

test('mapDeclutterService gates label visibility by zoom tier and spaces close markers', () => {
  assert.equal(getZoomDisplayTier(7.2), 'REGION');
  assert.equal(getZoomDisplayTier(10.8), 'METRO');
  assert.equal(getZoomDisplayTier(12.9), 'CORRIDOR');
  assert.equal(getZoomDisplayTier(15.1), 'STREET');

  const closeStations = [
    { id: 'a', latitude: 42.584, longitude: -72.601 },
    { id: 'b', latitude: 42.5855, longitude: -72.6025 },
    { id: 'c', latitude: 42.61, longitude: -72.65 },
  ];

  // At metro/corridor zoom, very close stations collapse to avoid pill pile-ups
  const corridorKept = declutterByZoom(closeStations, 12.2, (s) => s, 84, 38);
  assert.equal(corridorKept.length, 2);

  // Deep zoom vs corridor zoom test
  const deepZoomKept = declutterByZoom(closeStations, 16.5, (s) => s, 84, 38);
  assert.equal(deepZoomKept.length, 3);
});

test('canopy check, solar auto theme, HOS break countdown, NWS alerts, IFTA log, and route steps', async () => {
  // Low canopy check with fleet margin
  useFleetStore.getState().updateFleetSettings({ fleetEnabled: true, minCanopyMarginInches: 6 });
  const prof = useTruckStore.getState().profiles[0] ?? null;
  const effH = getEffectiveClearanceHeightInches(prof, useFleetStore.getState().fleetSettings);
  assert.equal(isFuelCanopyTooLow(effH - 2, prof, useFleetStore.getState().fleetSettings), true);
  assert.equal(isFuelCanopyTooLow(effH + 6, prof, useFleetStore.getState().fleetSettings), false);
  useFleetStore.getState().resetFleetSettings();

  // Solar day vs night calculation (UTC 17:00 is ~noon in Illinois -> day; UTC 03:00 is ~22:00 -> night)
  const il = { latitude: 41.5, longitude: -88.0 };
  assert.equal(computeSolarThemeMode(il, new Date('2026-06-15T17:00:00Z')), 'day');
  assert.equal(computeSolarThemeMode(il, new Date('2026-06-15T03:00:00Z')), 'night');

  // Cycle theme preference includes 'auto'
  useAppStore.setState({ themeMode: 'night', themePreference: 'night' });
  useAppStore.getState().cycleThemePreference();
  assert.equal(useAppStore.getState().themePreference, 'day');
  useAppStore.getState().cycleThemePreference();
  assert.equal(useAppStore.getState().themePreference, 'auto');

  // HOS 30-min break countdown and reset
  const startBreak = useAppStore.getState().breakDueMinutesRemaining;
  useAppStore.getState().tickHosMinute(62);
  assert.equal(useAppStore.getState().breakDueMinutesRemaining, startBreak - 1);
  useAppStore.getState().takeThirtyMinBreak();
  assert.equal(useAppStore.getState().breakDueMinutesRemaining, 480);

  // NWS parser filters relevant truck advisories & ranks Severe above Moderate
  const parsedWeather = parseNwsAlerts([
    { properties: { event: 'Beach Hazards Statement', severity: 'Minor' } },
    { properties: { event: 'Wind Advisory', severity: 'Moderate', headline: 'Gusts up to 50 mph' } },
    { properties: { event: 'Winter Storm Warning', severity: 'Severe', headline: 'Heavy snow' } },
  ]);
  assert.equal(parsedWeather.length, 2);
  assert.equal(parsedWeather[0].event, 'Winter Storm Warning');
  assert.equal(parsedWeather[1].isWindOrChainHazard, true);

  // IFTA Trip + Fuel Log + CSV formatting
  const trip = useLogStore.getState().recordTrip({
    destinationLabel: 'Gary, IN',
    distanceMiles: 142.5,
    truckName: '2024 Freightliner',
  });
  const flog = useLogStore.getState().recordFuelPurchase({
    stationName: "Love's #412",
    stateCode: 'IL',
    gallons: 100,
    pricePerGallon: 3.79,
  });
  assert.equal(flog.totalUsd, 379);
  const csv = formatTripLogCsv([trip], [flog]);
  assert.ok(csv.includes('TRIP,'));
  assert.ok(csv.includes("FUEL,") && csv.includes('IL,') && csv.includes('379.00'));
  useLogStore.getState().deleteFuelEntry(flog.id);

  // Persisted sync queue load & app feedback queue test
  resetSyncQueue();
  const loaded = await loadPendingSyncQueue();
  assert.equal(loaded, 0);

  const fb = useLogStore.getState().recordFeedback({
    category: 'IDEA',
    rating: 5,
    message: 'Love the bridge clearance warnings!',
    contactHandle: 'T-408',
    deviceSummary: 'v1.1.0 · android',
  });
  await persistAppFeedback(fb);
  const fbBreakdown = getPendingSyncBreakdown();
  assert.equal(fbBreakdown.feedback, 1);
  assert.equal(fbBreakdown.total, 1);
  resetSyncQueue();

  // Route includes step-by-step maneuvers
  const route = await calculateTruckRoute({
    origin: MOCK_ROUTE_ORIGIN,
    destination: MOCK_ROUTE_DESTINATION,
    destinationLabel: 'Gary, IN',
    truckProfile: prof,
  });
  assert.ok(Array.isArray(route.steps) && route.steps.length >= 2);
});

test('in-app fleet roster & dispatch assignment lifecycle', () => {
  const initialCount = useFleetStore.getState().fleetDrivers.length;
  const newDrv = useFleetStore.getState().addFleetDriver({
    name: 'Sam Hauler',
    driverId: 'D-205',
    unitNumber: 'T-512',
    status: 'DRIVING',
  });
  assert.equal(useFleetStore.getState().fleetDrivers.length, initialCount + 1);
  assert.equal(useFleetStore.getState().activeFleetDriverId, newDrv.id);
  assert.equal(useFleetStore.getState().fleetSettings.unitNumber, 'T-512');

  const disp = useFleetStore.getState().addFleetDispatch({
    title: 'Detroit Steel Load #91',
    destinationLabel: 'Detroit, MI',
    latitude: 42.3314,
    longitude: -83.0458,
    assignedUnit: 'T-512',
    notes: 'Gate 2 receiving',
  });
  assert.equal(disp.completed, false);
  useFleetStore.getState().toggleDispatchCompleted(disp.id);
  const completedDisp = useFleetStore
    .getState()
    .dispatches.find((d) => d.id === disp.id);
  assert.equal(completedDisp?.completed, true);

  useFleetStore.getState().deleteFleetDispatch(disp.id);
  useFleetStore.getState().removeFleetDriver(newDrv.id);
  assert.equal(useFleetStore.getState().fleetDrivers.length, initialCount);

  // Address label script guard rejects overseas CJK/Japanese/Arabic hits cleanly
  assert.equal(isEnglishLatinLabel('487 Main St, Greenfield, MA'), true);
  assert.equal(isEnglishLatinLabel('小部明石線, 神戸市, 日本'), false);

  // Relevance scoring prioritizes exact street-number + town hits cleanly
  const exactScore = scoreAddressRelevance('497 nh-12 fitzwilliam', {
    label: '497 NH-12',
    subtitle: '497 NH-12, Fitzwilliam, New Hampshire, 03447',
    distanceMiles: 33.4,
    score: 124,
  });
  const partialScore = scoreAddressRelevance('497 nh-12 fitzwilliam', {
    label: 'NH Route 12 South',
    subtitle: 'NH Route 12 South, Cheshire County, NH',
    distanceMiles: 25,
    score: 72,
  });
  assert.ok(exactScore > partialScore);
});

test('fleet fuel card catalog and station compatibility reporting', () => {
  useAppStore.getState().mergeLivePois(MOCK_FUEL_STATIONS, [], []);
  assert.ok(AVAILABLE_FLEET_CARDS.length >= 20);
  for (const expected of [
    'Comdata',
    'EFS',
    'T-Chek',
    'FleetOne',
    'WEX',
    'TCS',
    'RTS Pro',
    'Mudflap',
    'NASTC',
    'Fuelman',
    'Voyager',
    'Multi Service',
    'Irving Fleet',
  ] as const) {
    assert.ok(AVAILABLE_FLEET_CARDS.includes(expected));
  }

  const targetStation = useAppStore.getState().fuelStations[0];
  assert.ok(targetStation);

  useAppStore.getState().addFuelCardReport(targetStation.id, 'Comdata', true);
  useAppStore.getState().addFuelCardReport(targetStation.id, 'Comdata', true);
  useAppStore.getState().addFuelCardReport(targetStation.id, 'Mudflap', false);

  // Re-merging live POI preserves persisted driver card reports cleanly
  useAppStore.getState().mergeLivePois([targetStation], [], []);
  const refreshed = useAppStore
    .getState()
    .fuelStations.find((f) => f.id === targetStation.id);
  const summary = summarizeFuelCardReports(refreshed?.fleetCardReports);
  const comdata = summary.find((s) => s.cardNetwork === 'Comdata');
  const mudflap = summary.find((s) => s.cardNetwork === 'Mudflap');
  assert.equal(comdata?.workedCount, 2);
  assert.equal(comdata?.declinedCount, 0);
  assert.equal(mudflap?.workedCount, 0);
  assert.equal(mudflap?.declinedCount, 1);
});

test('subscription tiers keep basic single-stop & safety free while gating multi-stop, fleet, and non-safety tools', () => {
  assert.equal(SUBSCRIPTION_PLANS.length, 3);
  assert.equal(hasFeatureAccess('FREE', 'MULTI_STOP_ROUTING'), false);
  assert.equal(hasFeatureAccess('FREE', 'FLEET_MANAGEMENT'), false);
  assert.equal(hasFeatureAccess('FREE', 'IFTA_LOG'), false);
  assert.equal(hasFeatureAccess('FREE', 'OFFLINE_ZONES'), false);
  assert.equal(hasFeatureAccess('FREE', 'COMMERCIAL_TOOLS'), false);

  assert.equal(hasFeatureAccess('PRO_DRIVER', 'MULTI_STOP_ROUTING'), true);
  assert.equal(hasFeatureAccess('PRO_DRIVER', 'IFTA_LOG'), true);
  assert.equal(hasFeatureAccess('PRO_DRIVER', 'OFFLINE_ZONES'), true);
  assert.equal(hasFeatureAccess('PRO_DRIVER', 'COMMERCIAL_TOOLS'), true);
  assert.equal(hasFeatureAccess('PRO_DRIVER', 'FLEET_MANAGEMENT'), false);

  assert.equal(hasFeatureAccess('FLEET_PRO', 'FLEET_MANAGEMENT'), true);
  assert.equal(hasFeatureAccess('FLEET_PRO', 'MULTI_STOP_ROUTING'), true);
  assert.equal(getRequiredTierForFeature('MULTI_STOP_ROUTING'), 'PRO_DRIVER');
  assert.equal(getRequiredTierForFeature('FLEET_MANAGEMENT'), 'FLEET_PRO');

  useSubscriptionStore.getState().resetSubscription();
  assert.equal(useSubscriptionStore.getState().tier, 'FREE');
  useSubscriptionStore.getState().activateTrialOrPlan('PRO_DRIVER');
  assert.equal(useSubscriptionStore.getState().tier, 'PRO_DRIVER');
  assert.equal(useSubscriptionStore.getState().trialActivated, true);
  useSubscriptionStore.getState().activateTrialOrPlan('FLEET_PRO');
  assert.equal(useSubscriptionStore.getState().tier, 'FLEET_PRO');
  useSubscriptionStore.getState().resetSubscription();
});

test('user account and fleet truck number sign-in flows', () => {
  useSubscriptionStore.getState().resetSubscription();
  useAuthStore.getState().signOut();

  // 1. Personal user account registration & sign-in
  const regBad = useAuthStore.getState().registerUserAccount({
    emailOrHandle: 'ab',
    password: '12',
  });
  assert.equal(regBad.ok, false);

  const regOk = useAuthStore.getState().registerUserAccount({
    emailOrHandle: 'driver@test.com',
    displayName: 'Sam Driver',
    password: 'pass1234',
  });
  assert.equal(regOk.ok, true);
  assert.equal(useAuthStore.getState().session?.mode, 'USER');
  assert.equal(useSubscriptionStore.getState().tier, 'FREE');

  useAuthStore.getState().signOut();
  const wrongPw = useAuthStore.getState().signInUserAccount({
    emailOrHandle: 'driver@test.com',
    password: 'wrong',
  });
  assert.equal(wrongPw.ok, false);

  // 2. Direct Fleet + Truck Number sign-in requires NO user account & unlocks Fleet Pro
  const fleetWrongPin = useAuthStore.getState().signInFleetTruck({
    fleetCode: 'ACME-FLEET',
    truckNumber: 't-715',
    pin: '0000',
  });
  assert.equal(fleetWrongPin.ok, false);

  const fleetOk = useAuthStore.getState().signInFleetTruck({
    fleetCode: 'ACME-FLEET',
    truckNumber: 't-715',
    pin: '1234',
  });
  assert.equal(fleetOk.ok, true);
  const fleetSession = useAuthStore.getState().session;
  assert.equal(fleetSession?.mode, 'FLEET_TRUCK');
  if (fleetSession?.mode === 'FLEET_TRUCK') {
    assert.equal(fleetSession.truckNumber, 'T-715');
    assert.equal(fleetSession.fleetCode, 'ACME-FLEET');
  }
  assert.equal(useFleetStore.getState().fleetSettings.unitNumber, 'T-715');
  assert.equal(useFleetStore.getState().fleetSettings.fleetEnabled, true);
  assert.equal(useSubscriptionStore.getState().tier, 'FLEET_PRO');
  assert.equal(hasFeatureAccess(useSubscriptionStore.getState().tier, 'FLEET_MANAGEMENT'), true);

  // 3. Slip-seat switch truck number & sign out restores personal Free tier
  const swOk = useAuthStore.getState().switchFleetTruckNumber('t-902');
  assert.equal(swOk.ok, true);
  assert.equal(useFleetStore.getState().fleetSettings.unitNumber, 'T-902');

  useAuthStore.getState().signOut();
  assert.equal(useAuthStore.getState().session, null);
  assert.equal(useFleetStore.getState().fleetSettings.fleetEnabled, false);
  assert.equal(useSubscriptionStore.getState().tier, 'FREE');

  // 4. Admin login requires strict Admin credentials (blocked from normal User login) & supports all tier switches
  const userScreenBlocked = useAuthStore.getState().signInUserAccount({
    emailOrHandle: SEED_ADMIN_CREDENTIALS.emailOrHandle,
    password: SEED_ADMIN_CREDENTIALS.password,
  });
  assert.equal(userScreenBlocked.ok, false);

  const adminBadPass = useAuthStore.getState().signInAdminAccount({
    username: 'admin',
    password: 'wrong-password',
  });
  assert.equal(adminBadPass.ok, false);
  assert.equal(useAuthStore.getState().session, null);

  const adminLogin = useAuthStore.getState().signInAdminAccount({
    username: SEED_ADMIN_CREDENTIALS.emailOrHandle,
    password: SEED_ADMIN_CREDENTIALS.password,
  });
  assert.equal(adminLogin.ok, true);
  assert.equal(useAuthStore.getState().session?.mode, 'ADMIN');
  assert.equal(useSubscriptionStore.getState().tier, 'FLEET_PRO');

  // Admin can freely switch between Free, Pro Driver, and Fleet Pro while remaining signed into Admin
  useSubscriptionStore.getState().setPlanTier('FREE');
  assert.equal(hasFeatureAccess(useSubscriptionStore.getState().tier, 'MULTI_STOP_ROUTING'), false);
  useSubscriptionStore.getState().setPlanTier('PRO_DRIVER');
  assert.equal(hasFeatureAccess(useSubscriptionStore.getState().tier, 'MULTI_STOP_ROUTING'), true);
  assert.equal(hasFeatureAccess(useSubscriptionStore.getState().tier, 'FLEET_MANAGEMENT'), false);
  useSubscriptionStore.getState().setPlanTier('FLEET_PRO');
  assert.equal(hasFeatureAccess(useSubscriptionStore.getState().tier, 'FLEET_MANAGEMENT'), true);
  assert.equal(useAuthStore.getState().session?.mode, 'ADMIN');

  assert.equal(SUBSCRIPTION_PLANS.find((p) => p.id === 'PRO_DRIVER')?.monthlyPrice, '$4.99 / mo');
  assert.equal(SUBSCRIPTION_PLANS.find((p) => p.id === 'FLEET_PRO')?.monthlyPrice, '$39.00 / mo');

  // 5. Temporary Admin login issuance, expiry enforcement, and revocation
  const baseTime = 1797261120000;
  const tempCred = useAuthStore.getState().createTempAdminLogin(24, baseTime);
  assert.ok(tempCred);
  useAuthStore.getState().signOut();

  const tempLoginOk = useAuthStore.getState().signInAdminAccount({
    username: tempCred.username,
    password: tempCred.password,
    now: baseTime + 60_000,
  });
  assert.equal(tempLoginOk.ok, true);
  const tempSess = useAuthStore.getState().session;
  assert.equal(tempSess?.mode, 'ADMIN');
  assert.equal(tempSess?.mode === 'ADMIN' ? tempSess.isTempAdmin : false, true);
  // Temp Admin cannot overwrite permanent Owner Admin password
  const blockedPassChange = useAuthStore.getState().updateAdminPassword({
    currentPassword: SEED_ADMIN_CREDENTIALS.password,
    newPassword: 'newpassword123',
  });
  assert.equal(blockedPassChange.ok, false);

  // Temp Admin auto-expires once past expiresAt
  const stillValid = useAuthStore.getState().pruneOrCheckAdminSession(baseTime + 25 * 3600 * 1000);
  assert.equal(stillValid, false);
  assert.equal(useAuthStore.getState().session, null);
  const expiredRetry = useAuthStore.getState().signInAdminAccount({
    username: tempCred.username,
    password: tempCred.password,
    now: baseTime + 25 * 3600 * 1000,
  });
  assert.equal(expiredRetry.ok, false);

  // 6. Seeded tempadmin QA login remains active cleanly through Dec 2026 QA window
  const seedTempLogin = useAuthStore.getState().signInAdminAccount({
    username: INITIAL_TEMP_ADMIN.username,
    password: INITIAL_TEMP_ADMIN.password,
    now: 1797469200000, // 2026-12-16T20:00:00Z
  });
  assert.equal(seedTempLogin.ok, true);
  assert.equal(useAuthStore.getState().session?.mode, 'ADMIN');
  assert.equal(useSubscriptionStore.getState().tier, 'FLEET_PRO');
  useAuthStore.getState().signOut();
  assert.equal(useAuthStore.getState().session, null);
});

test('getActiveNavigationTurn counts down distance and advances past passed maneuvers', () => {
  const sampleRoute = {
    polyline: [
      { latitude: 42.0, longitude: -72.0 },
      { latitude: 42.02, longitude: -72.0 },
      { latitude: 42.10, longitude: -72.0 },
    ],
    distanceMiles: 6.9,
    durationMinutes: 10,
    avoidedSegmentIds: [],
    isMocked: false,
    nextTurnInstruction: 'Turn right onto Route 12',
    nextTurnDistanceMiles: 1.4,
    nextTurnArrow: '↱',
    steps: [
      {
        instruction: 'Depart on Main St',
        distanceMiles: 1.4,
        arrow: '↑',
        coordinate: { latitude: 42.0, longitude: -72.0 },
      },
      {
        instruction: 'Turn right onto Route 12',
        distanceMiles: 5.5,
        arrow: '↱',
        coordinate: { latitude: 42.02, longitude: -72.0 },
      },
      {
        instruction: 'Arrive at Depot',
        distanceMiles: 0.1,
        arrow: '🎯',
        coordinate: { latitude: 42.10, longitude: -72.0 },
      },
    ],
  };

  const beforeTurn = getActiveNavigationTurn(
    { latitude: 42.01, longitude: -72.0 },
    sampleRoute,
  );
  assert.equal(beforeTurn?.instruction, 'Turn right onto Route 12');
  assert.equal(beforeTurn?.arrow, '↱');
  assert.ok((beforeTurn?.distanceMiles ?? 0) >= 0.6 && (beforeTurn?.distanceMiles ?? 0) <= 0.8);

  const afterTurn = getActiveNavigationTurn(
    { latitude: 42.04, longitude: -72.0 },
    sampleRoute,
  );
  assert.equal(afterTurn?.instruction, 'Arrive at Depot');
  assert.equal(afterTurn?.arrow, '🎯');
});

test('calculateTruckRoute stitches multi-section HERE routes and falls back to OSRM on HERE error', async () => {
  const originalFetch = globalThis.fetch;
  useAppStore.getState().setCredentials({ hereApiKey: 'test-here-key' });

  try {
    // 1. Two HERE sections for multi-stop via route should stitch both summaries & polylines
    (globalThis as any).fetch = async () => ({
      ok: true,
      json: async () => ({
        routes: [
          {
            sections: [
              {
                summary: { length: 1609.34 * 2, duration: 180 },
                polyline: 'BFoz5xJ67i1B1B7i1B',
                actions: [
                  { instruction: 'Head north', length: 3218.68, direction: 'straight', offset: 0 },
                ],
              },
              {
                summary: { length: 1609.34 * 3, duration: 240 },
                polyline: 'BFoz5xJ67i1B1B7i1B',
                actions: [
                  { instruction: 'Arrive at final dock', length: 4828.02, action: 'arrive', offset: 1 },
                ],
              },
            ],
          },
        ],
      }),
    });

    const stitched = await calculateTruckRoute({
      origin: { latitude: 42.0, longitude: -72.0 },
      destination: { latitude: 42.1, longitude: -72.0 },
      stops: [{ id: 's1', label: 'Fuel Stop', latitude: 42.05, longitude: -72.0, kind: 'FUEL' }],
      truckProfile: null,
    });
    assert.equal(stitched.isMocked, false);
    assert.equal(stitched.distanceMiles, 5.0);
    assert.equal(stitched.durationMinutes, 7);
    assert.equal(stitched.steps?.length, 2);

    // 2. HERE non-OK falls back to OSRM road route before straight-line mock
    (globalThis as any).fetch = async (url: string) => {
      if (url.includes('router.hereapi.com')) {
        return { ok: false, status: 403 };
      }
      return {
        ok: true,
        json: async () => ({
          routes: [
            {
              distance: 3218.68,
              duration: 300,
              geometry: {
                coordinates: [
                  [-72.0, 42.0],
                  [-72.01, 42.02],
                  [-72.0, 42.05],
                ],
              },
              legs: [
                {
                  steps: [
                    { name: 'Main St', distance: 1609.34, maneuver: { type: 'depart', location: [-72.0, 42.0] } },
                    { name: 'Depot Rd', distance: 1609.34, maneuver: { type: 'turn', modifier: 'right', location: [-72.01, 42.02] } },
                  ],
                },
              ],
            },
          ],
        }),
      };
    };

    const osrmFallback = await calculateTruckRoute({
      origin: { latitude: 42.0, longitude: -72.0 },
      destination: { latitude: 42.05, longitude: -72.0 },
      destinationLabel: 'Depot',
      truckProfile: null,
    });
    assert.equal(osrmFallback.isMocked, false);
    assert.equal(osrmFallback.polyline.length, 3);
    assert.equal(osrmFallback.nextTurnInstruction, 'Turn onto Depot Rd');
  } finally {
    useAppStore.getState().setCredentials({ hereApiKey: undefined });
    globalThis.fetch = originalFetch;
  }
});

test('mileage logger tracks live GPS delta, odometer entries, IFTA state summary, and CSV export', () => {
  useLogStore.setState({
    trips: [],
    fuelLogs: [],
    mileageLogs: [],
    odometerMiles: 100000,
    liveTracker: {
      active: false,
      label: 'Live GPS Trip',
      stateCode: 'MA',
      loaded: true,
      accumulatedMiles: 0,
      startedAt: null,
      lastCoord: null,
    },
  });

  // 1. Live GPS mileage tracking filters GPS jitter and accumulates real movement
  useLogStore.getState().startLiveMileageTracker({
    label: 'I-90 East Haul',
    stateCode: 'ma',
    loaded: true,
    initialCoord: { latitude: 42.0, longitude: -72.0 },
  });
  const jitterDelta = useLogStore.getState().recordLiveGpsDelta({ latitude: 42.00001, longitude: -72.0 });
  assert.equal(jitterDelta, 0);

  const realDelta = useLogStore.getState().recordLiveGpsDelta({ latitude: 42.02, longitude: -72.0 });
  assert.ok(realDelta > 1.3 && realDelta < 1.5);
  assert.ok(useLogStore.getState().liveTracker.accumulatedMiles > 1.3);

  const savedGps = useLogStore.getState().saveLiveMileageTracker('2024 Freightliner');
  assert.ok(savedGps);
  assert.equal(savedGps.source, 'GPS_TRACKER');
  assert.equal(savedGps.stateCode, 'MA');
  assert.equal(useLogStore.getState().liveTracker.active, false);

  // 2. Manual & Odometer mileage entries + validation
  const invalidOdo = useLogStore.getState().recordManualMileage({
    label: 'Bad Odo',
    stateCode: 'NH',
    startOdometer: 100500,
    endOdometer: 100400,
    loaded: true,
    truckName: '2024 Freightliner',
  });
  assert.equal(invalidOdo, null);

  const odoEntry = useLogStore.getState().recordManualMileage({
    label: 'Load #412 to Concord',
    stateCode: 'nh',
    startOdometer: 100000,
    endOdometer: 100125.5,
    loaded: false,
    truckName: '2024 Freightliner',
  });
  assert.ok(odoEntry);
  assert.equal(odoEntry.source, 'ODOMETER');
  assert.equal(odoEntry.miles, 125.5);
  assert.equal(odoEntry.loaded, false);
  assert.equal(useLogStore.getState().odometerMiles, 100125.5);

  const manualEntry = useLogStore.getState().recordManualMileage({
    label: 'Spur Drop',
    stateCode: 'MA',
    miles: 18.2,
    loaded: true,
    truckName: '2024 Freightliner',
  });
  assert.ok(manualEntry);

  // 3. Per-state IFTA breakdown and CSV export
  const breakdown = summarizeStateMileage(useLogStore.getState().mileageLogs);
  assert.equal(breakdown[0]?.stateCode, 'NH');
  assert.equal(breakdown[0]?.emptyMiles, 125.5);
  const maSummary = breakdown.find((b) => b.stateCode === 'MA');
  assert.ok(maSummary && maSummary.loadedMiles > 19.4);

  const csv = formatTripLogCsv([], [], useLogStore.getState().mileageLogs);
  assert.ok(csv.includes('MILEAGE,'));
  assert.ok(csv.includes('Load #412 to Concord (Deadhead [Odo 100000-100125.5])'));
});

test('auto IFTA state border splitting, US/Metric units, and fuel station fallback naming', () => {
  // 1. State-border crossing banks prior state leg and starts accumulating new state
  useLogStore.setState({
    mileageLogs: [],
    liveTracker: {
      active: true,
      label: 'New England Freight',
      stateCode: 'MA',
      loaded: true,
      accumulatedMiles: 44.6,
      startedAt: 1797400000000,
      lastCoord: { latitude: 42.77, longitude: -72.18 },
    },
  });
  const banked = useLogStore.getState().updateLiveTrackerState('NH', '2024 Freightliner');
  assert.ok(banked);
  assert.equal(banked.stateCode, 'MA');
  assert.equal(banked.miles, 44.6);
  assert.equal(useLogStore.getState().liveTracker.stateCode, 'NH');
  assert.equal(useLogStore.getState().liveTracker.accumulatedMiles, 0);

  // 2. Reverse region parsing for US & Canada
  assert.equal(parseRegionStateCode({ 'ISO3166-2-lvl4': 'US-MA', state: 'Massachusetts' }), 'MA');
  assert.equal(parseRegionStateCode({ 'ISO3166-2-lvl4': 'CA-ON', state: 'Ontario' }), 'ON');
  assert.equal(parseRegionStateCode({ state: 'New Hampshire' }), 'NH');

  // 3. US vs Metric unit conversions
  assert.equal(convertMphToDisplay(65, 'US'), 65);
  assert.equal(convertMphToDisplay(65, 'METRIC'), 105);
  assert.equal(getSpeedUnitLabel('METRIC'), 'KM/H');
  assert.equal(convertMilesToDisplay(10, 'METRIC', 1), 16.1);
  assert.equal(formatDistanceLabel(10, 'METRIC', 1), '16.1 km');

  // 4. Unnamed / brand-only OSM fuel station fallback naming
  assert.equal(resolveFuelStationName({ brand: 'Shell', 'addr:street': 'Bank Row' }), 'Shell — Bank Row');
  assert.equal(resolveFuelStationName({ 'addr:street': 'Route 2' }), 'Diesel Stop — Route 2');
  assert.equal(resolveFuelStationName({}), 'Truck Fuel Stop');

  // 5. Cross-layer decluttering suppresses lower-priority pins colliding with existing coordinates
  const fuelPins = [
    { id: 'f-near', latitude: 42.77001, longitude: -72.18001 },
    { id: 'f-far', latitude: 42.85, longitude: -72.18 },
  ];
  const keptFuel = declutterByZoom(
    fuelPins,
    14,
    (f) => f,
    84,
    40,
    [{ latitude: 42.77, longitude: -72.18 }],
  );
  assert.deepEqual(
    keptFuel.map((f) => f.id),
    ['f-far'],
  );
});

test('on-route low bridge filtering and 0.075 mi off-route reroute threshold', () => {
  const activeRoute = [
    { latitude: 42.77, longitude: -72.18 },
    { latitude: 42.77, longitude: -72.10 },
  ];

  const offRouteLowBridge = {
    id: 'br-off-route',
    kind: 'LOW_CLEARANCE' as const,
    label: `11'8"`,
    heightInches: 140,
    latitude: 42.7745, // ~0.31 miles north of the active route
    longitude: -72.14,
  };
  const onRouteHighBridge = {
    id: 'br-tall-ok',
    kind: 'LOW_CLEARANCE' as const,
    label: `14'6"`,
    heightInches: 174,
    latitude: 42.7702,
    longitude: -72.13,
  };
  const onRouteLowBridge = {
    id: 'br-on-route',
    kind: 'LOW_CLEARANCE' as const,
    label: `12'6"`,
    heightInches: 150,
    latitude: 42.7703, // ~0.02 miles from active route
    longitude: -72.12,
  };

  // Free drive (no route) ignores bridges
  assert.equal(findRouteLowBridgeSign([], 162, [onRouteLowBridge]), null);

  // Off-route low bridge + taller on-route bridge do NOT trigger an alert
  assert.equal(
    findRouteLowBridgeSign(activeRoute, 162, [offRouteLowBridge, onRouteHighBridge]),
    null,
  );

  // On-route low bridge <= 13'6" (162") DOES trigger with the exact bridge on the route
  const matched = findRouteLowBridgeSign(
    activeRoute,
    162,
    [offRouteLowBridge, onRouteHighBridge, onRouteLowBridge],
  );
  assert.equal(matched?.id, 'br-on-route');

  // scanPolylineRestrictions ignores the off-route low bridge and clears an untagged route
  assert.equal(
    scanPolylineRestrictions(activeRoute, null, [offRouteLowBridge, onRouteHighBridge], []),
    null,
  );

  // Tight 0.075 mi (~396 ft) off-route detection
  assert.equal(isOffRoute({ latitude: 42.7704, longitude: -72.14 }, activeRoute, 0.075), false);
  assert.equal(isOffRoute({ latitude: 42.7716, longitude: -72.14 }, activeRoute, 0.075), true);
});

test('company-specific speed governor policy and live route progress updates', () => {
  // 1. No company policy configured -> governor stays null even when fleetEnabled is toggled
  useFleetStore.getState().resetFleetSettings();
  useFleetStore.getState().updateFleetSettings({ fleetEnabled: true, governedSpeedMph: 65 });
  assert.equal(
    getEffectiveCompanyGovernorMph(useFleetStore.getState().fleetSettings, null),
    null,
  );
  assert.equal(
    isOverGovernedSpeed(72, useFleetStore.getState().fleetSettings, null),
    false,
  );

  // 2. Switching companies saves and enforces each company's independent speed governor
  useFleetStore.getState().applyCompanyPolicy({
    companyKey: 'ACME-FLEET',
    companyName: 'Acme Logistics',
  });
  assert.equal(useFleetStore.getState().fleetSettings.governedSpeedMph, 65);
  assert.equal(
    getEffectiveCompanyGovernorMph(useFleetStore.getState().fleetSettings, 'ACME-FLEET'),
    65,
  );

  useFleetStore.getState().applyCompanyPolicy({
    companyKey: 'NORTHERN-CARRIER',
    companyName: 'Northern Carrier',
  });
  useFleetStore.getState().updateFleetSettings({ fleetEnabled: true, governedSpeedMph: 63 });
  assert.equal(
    getEffectiveCompanyGovernorMph(useFleetStore.getState().fleetSettings, 'NORTHERN-CARRIER'),
    63,
  );
  assert.equal(
    isOverGovernedSpeed(64, useFleetStore.getState().fleetSettings, 'NORTHERN-CARRIER'),
    true,
  );

  // Switching back to ACME-FLEET restores Acme's 65 MPH policy
  useFleetStore.getState().applyCompanyPolicy({
    companyKey: 'ACME-FLEET',
    companyName: 'Acme Logistics',
  });
  assert.equal(useFleetStore.getState().fleetSettings.governedSpeedMph, 65);

  // 3. Live route progress counts down remaining distance, minutes, and updates arrival time as truck drives
  const sampleRoute = {
    source: 'MOCK' as const,
    polyline: [
      { latitude: 42.0, longitude: -72.0 },
      { latitude: 42.0, longitude: -71.0 },
    ],
    distanceMiles: 52.0,
    durationMinutes: 60,
    clearanceWarning: null,
    isMocked: true,
    avoidedSegmentIds: [],
  };
  const now0 = 1_800_000_000_000;
  const startProg = getLiveRouteProgress({ latitude: 42.0, longitude: -72.0 }, sampleRoute, 0, now0);
  assert.ok(startProg);
  assert.equal(startProg.remainingDistanceMiles, 52.0);
  assert.equal(startProg.remainingDurationMinutes, 60);

  const midProg = getLiveRouteProgress({ latitude: 42.0, longitude: -71.5 }, sampleRoute, 65, now0 + 1_800_000);
  assert.ok(midProg);
  assert.ok(Math.abs(midProg.remainingDistanceMiles - 26.0) < 0.5);
  assert.ok(midProg.traveledMiles > 25.0);
  assert.ok(midProg.remainingDurationMinutes < 30);
  assert.equal(
    midProg.arrivalTimestampMs,
    now0 + 1_800_000 + midProg.remainingDurationMinutes * 60_000,
  );

  // 4. Follow Mode continuous speed-based dynamic zoom & turn zoom-in
  const cityCam = computeFollowCameraTarget({
    currentLocation: { latitude: 42.0, longitude: -72.0 },
    heading: 0,
    speedMph: 20,
    nextTurnDistanceMiles: 5.0,
    hasActiveRoute: true,
  });
  const arterialCam = computeFollowCameraTarget({
    currentLocation: { latitude: 42.0, longitude: -72.0 },
    heading: 0,
    speedMph: 45,
    nextTurnDistanceMiles: 5.0,
    hasActiveRoute: true,
  });
  const highwayCam = computeFollowCameraTarget({
    currentLocation: { latitude: 42.0, longitude: -72.0 },
    heading: 90,
    speedMph: 65,
    nextTurnDistanceMiles: 5.0,
    hasActiveRoute: true,
  });
  assert.ok(cityCam.zoom > arterialCam.zoom);
  assert.ok(arterialCam.zoom > highwayCam.zoom);
  assert.ok(highwayCam.zoom < 15.6);
  assert.ok(highwayCam.center[0] > -72.0); // Look-ahead shifts center east on heading 90

  const nearTurnCam = computeFollowCameraTarget({
    currentLocation: { latitude: 42.0, longitude: -72.0 },
    heading: 0,
    speedMph: 45,
    nextTurnDistanceMiles: 0.1,
    hasActiveRoute: true,
  });
  assert.ok(nearTurnCam.zoom > arterialCam.zoom && nearTurnCam.zoom >= 17.2);
  assert.ok(nearTurnCam.pitch >= 65);
  assert.ok(nearTurnCam.center[1] > 42.0); // Look-ahead shifts center north on heading 0

  // 5. Fallback GPS course bearing calculation
  const eastBearing = computeBearingDegrees(
    { latitude: 42.0, longitude: -72.0 },
    { latitude: 42.0, longitude: -71.99 },
  );
  assert.ok(Math.abs(eastBearing - 90) < 1);

  // 6. Route selection turn count helper & 3 selectable route options + road snapping
  assert.equal(getRouteTurnCount(null), 0);
  assert.equal(
    getRouteTurnCount({
      ...sampleRoute,
      steps: [
        { instruction: 'Head east', distanceMiles: 1.2, arrow: '↑' },
        { instruction: 'Turn right onto Main St', distanceMiles: 0.4, arrow: '→' },
        { instruction: 'Arrive', distanceMiles: 0, arrow: '🎯' },
      ],
    }),
    3,
  );

  const snapped = snapLocationToRoute(
    { latitude: 42.0003, longitude: -71.5 },
    sampleRoute.polyline,
    0.065,
  );
  assert.ok(snapped);
  assert.ok(Math.abs(snapped.snappedCoord.latitude - 42.0) < 0.0001);
  assert.ok(Math.abs(snapped.roadBearingDeg - 90) < 1);
  assert.equal(
    snapLocationToRoute({ latitude: 42.1, longitude: -71.5 }, sampleRoute.polyline, 0.065),
    null,
  );
});

test('calculateTruckRouteOptions returns up to 3 selectable options with turn count, time, and distance', async () => {
  const opts = await calculateTruckRouteOptions({
    origin: MOCK_ROUTE_ORIGIN,
    destination: MOCK_ROUTE_DESTINATION,
    truckProfile: null,
  });
  assert.ok(opts.length === 3);
  for (const opt of opts) {
    assert.ok(opt.label.startsWith('Option '));
    assert.ok(getRouteTurnCount(opt.route) >= 1);
    assert.ok(opt.route.distanceMiles > 0);
    assert.ok(opt.route.durationMinutes > 0);
  }
});

test('company speed-limit offset (-12 to +12 MPH) adjusts drive time and ETA accurately', () => {
  assert.equal(clampSpeedLimitOffsetMph(-20), -12);
  assert.equal(clampSpeedLimitOffsetMph(18), 12);
  assert.equal(clampSpeedLimitOffsetMph(-5.4), -5);

  useFleetStore.getState().resetFleetSettings();
  useFleetStore.getState().updateFleetSettings({
    fleetEnabled: true,
    companyName: 'SafeHaul Freight',
    speedLimitOffsetMph: -5,
    governedSpeedMph: null,
  });
  assert.equal(
    getEffectiveCompanySpeedOffsetMph(useFleetStore.getState().fleetSettings, 'SafeHaul Freight'),
    -5,
  );

  // 60 mi @ 60 MPH base (60 min) with -5 MPH policy (55 MPH) -> ~65 min
  const slowerMins = adjustDurationForSpeedPolicy({
    distanceMiles: 60,
    baseDurationMinutes: 60,
    speedOffsetMph: -5,
    governedSpeedMph: null,
  });
  assert.equal(slowerMins, 65);

  // 60 mi @ 60 MPH base (60 min) with +5 MPH policy (65 MPH) -> ~55 min
  const fasterMins = adjustDurationForSpeedPolicy({
    distanceMiles: 60,
    baseDurationMinutes: 60,
    speedOffsetMph: 5,
    governedSpeedMph: null,
  });
  assert.equal(fasterMins, 55);

  // Governor cap overrides faster offset
  const cappedMins = adjustDurationForSpeedPolicy({
    distanceMiles: 60,
    baseDurationMinutes: 60,
    speedOffsetMph: 10,
    governedSpeedMph: 60,
  });
  assert.equal(cappedMins, 60);

  // Offline zone drawn corridor line helper
  const zone = computeZoneFromLine(
    [
      { latitude: 42.0, longitude: -72.0 },
      { latitude: 42.0, longitude: -71.5 },
    ],
    5,
  );
  assert.ok(zone);
  assert.ok(Math.abs(zone.center.longitude - -71.75) < 0.01);
  assert.ok(zone.lengthMiles > 20);
  assert.ok(zone.radiusMiles >= Math.round(zone.lengthMiles / 2 + 5));
});

test('selectBestRoadFromElements matches geometry + heading and infers fallback speed limits', () => {
  // Truck driving North (heading 0) at 60 MPH on a long Interstate whose centroid is far north
  const truckLoc = { latitude: 42.0, longitude: -72.0 };
  const match = selectBestRoadFromElements(
    truckLoc,
    [
      // Perpendicular residential cross-street whose centroid is very close
      {
        type: 'way',
        id: 1,
        center: { lat: 42.0001, lon: -72.0 },
        geometry: [
          { lat: 42.0001, lon: -72.001 },
          { lat: 42.0001, lon: -71.999 },
        ],
        tags: { highway: 'residential', name: 'Elm St', maxspeed: '25 mph' },
      },
      // Long north-south Interstate right underneath the truck
      {
        type: 'way',
        id: 2,
        center: { lat: 42.15, lon: -72.0 },
        geometry: [
          { lat: 41.95, lon: -72.0 },
          { lat: 42.35, lon: -72.0 },
        ],
        tags: { highway: 'motorway', ref: 'I-91', maxspeed: '65 mph' },
      },
    ],
    { heading: 0, speedMph: 60 },
  );
  assert.equal(match.roadRef, 'I-91');
  assert.equal(match.speedMph, 65);
  assert.equal(match.isEstimated, false);

  // Untagged road still returns a reliable highway-class estimate
  const untagged = selectBestRoadFromElements(truckLoc, [
    {
      type: 'way',
      id: 3,
      geometry: [
        { lat: 41.999, lon: -72.0 },
        { lat: 42.001, lon: -72.0 },
      ],
      tags: { highway: 'secondary', name: 'State Route 9' },
    },
  ]);
  assert.equal(untagged.speedMph, 45);
  assert.equal(untagged.isEstimated, true);

  assert.equal(inferSpeedLimitFromHighway('motorway'), 65);
  assert.equal(inferSpeedLimitFromHighway('trunk'), 55);
  assert.equal(inferSpeedLimitFromHighway('secondary'), 45);
  assert.equal(inferSpeedLimitFromHighway('tertiary'), 35);
  assert.equal(inferSpeedLimitFromHighway('residential'), 25);
  assert.equal(inferSpeedLimitFromHighway('service'), 15);
});

test('fuelPriceService maps U.S. PADD regions, formats prices, and parses EIA responses', () => {
  assert.equal(formatFuelPrice(3.599), '$3.60');
  assert.equal(formatFuelPrice(0), '--');
  assert.equal(formatFuelPrice(null), '--');

  assert.equal(getEiaRegionForCoordinate({ latitude: 42.9, longitude: -72.3 }).code, 'R1X');
  assert.equal(getEiaRegionForCoordinate({ latitude: 40.7, longitude: -74.0 }).code, 'R1Y');
  assert.equal(getEiaRegionForCoordinate({ latitude: 33.7, longitude: -84.4 }).code, 'R1Z');
  assert.equal(getEiaRegionForCoordinate({ latitude: 41.8, longitude: -87.6 }).code, 'R20');
  assert.equal(getEiaRegionForCoordinate({ latitude: 29.7, longitude: -95.4 }).code, 'R30');
  assert.equal(getEiaRegionForCoordinate({ latitude: 39.7, longitude: -104.9 }).code, 'R40');
  assert.equal(getEiaRegionForCoordinate({ latitude: 34.0, longitude: -118.2 }).code, 'R50');

  const parsed = parseEiaFuelResponse(
    {
      response: {
        data: [
          { period: '2026-12-21', product: 'EPMR', value: '3.095' },
          { period: '2026-12-21', product: 'EPD2D', value: '3.782' },
        ],
      },
    },
    { code: 'R1X', label: 'New England' },
    123456,
  );
  assert.ok(parsed);
  assert.equal(parsed.gasAvg, 3.095);
  assert.equal(parsed.dieselAvg, 3.782);
  assert.equal(parsed.period, '2026-12-21');
  assert.equal(parsed.source, 'EIA');
});

test('low-bridge detour generator and diagnostics store record & export safety events', () => {
  const bridge = {
    id: 'osms-way-957012340-mh',
    kind: 'LOW_CLEARANCE' as const,
    label: `10'6"`,
    heightInches: 126,
    latitude: 42.2544134,
    longitude: -72.3895033,
  };
  const bypasses = buildBridgeDetourWaypoints(
    bridge,
    { latitude: 42.23, longitude: -72.42 },
    { latitude: 42.29, longitude: -72.36 },
  );
  assert.equal(bypasses.length, 6);
  assert.ok(bypasses.every((b) => b.label.includes(`10'6"`)));
  assert.ok(bypasses.every((b) => b.latitude !== bridge.latitude || b.longitude !== bridge.longitude));

  useDiagnosticsStore.getState().clearLogs();
  useDiagnosticsStore.getState().logEvent({
    severity: 'CRITICAL',
    category: 'BRIDGE',
    event: 'LOW_BRIDGE_NO_BYPASS_FOUND',
    message: `Avoid 10'6" bridge for Hino Box`,
    truckName: 'Hino Box',
    rigHeightInches: 157,
    lat: 42.2544134,
    lng: -72.3895033,
  });
  const report = useDiagnosticsStore.getState().exportReportText();
  assert.ok(report.includes('LOW_BRIDGE_NO_BYPASS_FOUND'));
  assert.ok(report.includes('Hino Box'));
  assert.ok(report.includes(`13'1"`));

  // Shared community bridge store increments confirmations & merges synced updates across devices
  const marked = useCommunityBridgeStore.getState().upsertBridge({
    kind: 'LOW_CLEARANCE',
    label: `11'4"`,
    heightInches: 136,
    latitude: 42.31,
    longitude: -72.52,
    reportedBy: 'Hino Box',
  });
  assert.equal(marked.confirmedCount, 1);
  const confirmed = useCommunityBridgeStore.getState().confirmBridge(marked.id);
  assert.equal(confirmed?.confirmedCount, 2);
  assert.ok(useCommunityBridgeStore.getState().getAllBridgeSigns().some((s) => s.id === marked.id));

  // Route-deviation learning store clusters repeated deviations and exports JSON
  useRouteLearningStore.getState().clearDeviations();
  const d1 = useRouteLearningStore.getState().recordDeviation({
    lat: 42.4828,
    lng: -72.6137,
    destinationLabel: 'Sample Dest',
    kind: 'CORRIDOR_DETOUR',
    distanceToDestMiles: 10.5,
    truckName: 'Hino Box',
    rigHeightInches: 157,
  });
  const d2 = useRouteLearningStore.getState().recordDeviation({
    lat: 42.4829,
    lng: -72.6136,
    destinationLabel: 'Sample Dest',
    kind: 'CORRIDOR_DETOUR',
    distanceToDestMiles: 10.4,
    truckName: 'Hino Box',
    rigHeightInches: 157,
  });
  assert.equal(d1.id, d2.id);
  assert.equal(d2.hitCount, 2);
  assert.ok(useRouteLearningStore.getState().exportDeviationsJson().includes('CORRIDOR_DETOUR'));

  // ETA pace learning uses valid completed drives, rejects overnight outliers, and tunes ETA
  const store = useRouteLearningStore.getState();
  assert.equal(computeLearnedPaceFactor([]), 1.0);
  // Overnight outlier ignored
  assert.equal(
    store.recordEtaSample({
      destinationLabel: 'Overnight Yard',
      distanceMiles: 20,
      estimatedMinutes: 30,
      actualMinutes: 480,
    }),
    null,
  );
  // Valid real-world truck drives (~1.25x car estimate)
  const samples = [
    { destinationLabel: 'Hadley', distanceMiles: 28, estimatedMinutes: 51, actualMinutes: 63 },
    { destinationLabel: 'Troy NH', distanceMiles: 22.6, estimatedMinutes: 49, actualMinutes: 56 },
    { destinationLabel: 'Northfield', distanceMiles: 25.3, estimatedMinutes: 52, actualMinutes: 70 },
    { destinationLabel: 'Athol', distanceMiles: 15, estimatedMinutes: 28, actualMinutes: 35 },
    { destinationLabel: 'Keene', distanceMiles: 30, estimatedMinutes: 40, actualMinutes: 50 },
  ];
  const recorded = samples.map((s) => store.recordEtaSample(s)!);
  const factor = computeLearnedPaceFactor(recorded);
  assert.ok(factor > 1.15 && factor <= 1.45, `Expected realistic truck factor >1.15, got ${factor}`);

  const baseProg = getLiveRouteProgress(
    { latitude: 42.0, longitude: -72.0 },
    {
      polyline: [
        { latitude: 42.0, longitude: -72.0 },
        { latitude: 42.0, longitude: -71.0 },
      ],
      distanceMiles: 60,
      durationMinutes: 60,
      avoidedSegmentIds: [],
      isMocked: true,
    },
    0,
    1_800_000_000_000,
    0,
    null,
    1.0,
  );
  const tunedProg = getLiveRouteProgress(
    { latitude: 42.0, longitude: -72.0 },
    {
      polyline: [
        { latitude: 42.0, longitude: -72.0 },
        { latitude: 42.0, longitude: -71.0 },
      ],
      distanceMiles: 60,
      durationMinutes: 60,
      avoidedSegmentIds: [],
      isMocked: true,
    },
    0,
    1_800_000_000_000,
    0,
    null,
    factor,
  );
  assert.ok(baseProg && tunedProg);
  assert.ok(tunedProg.remainingDurationMinutes > baseProg.remainingDurationMinutes);
});
