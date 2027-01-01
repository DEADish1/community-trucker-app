import { stationPrice, stationPriceText } from '../services/stationPriceService';
import { usePricedFuelStations } from '../store/useFuelMarket';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { INITIAL_MAP_REGION } from '../data/mockData';
import { getEffectiveHereApiKey } from '../services/configService';
import {
  fetchDieselStationsAlongRoute,
  fetchLivePoisNear,
  getClosestFuelStations,
  getFuelStationsAlongRoute,
  searchLocalAddresses,
  searchLocalFoodAndFuel,
} from '../services/localPoiService';
import { formatInchesToFeetInches } from '../services/roadSignService';
import {
  adjustDurationForSpeedPolicy,
  calculateTruckRouteOptions,
  getRouteTurnCount,
  haversineMiles,
  TruckRouteOption,
} from '../services/routingService';
import {
  convertMilesToDisplay,
  getDistanceUnitLabel,
} from '../services/unitService';
import { useAppStore } from '../store/useAppStore';
import { useCommunityBridgeStore } from '../store/useCommunityBridgeStore';
import {
  computeLearnedPaceFactor,
  useRouteLearningStore,
} from '../store/useRouteLearningStore';
import { useSafetyStore } from '../store/useSafetyStore';
import {
  getEffectiveCompanyGovernorMph,
  getEffectiveCompanySpeedOffsetMph,
  isFuelCanopyTooLow,
  useFleetStore,
} from '../store/useFleetStore';
import {
  getRecommendedPlacesNear,
  getReviewSummary,
  useReviewStore,
} from '../store/useReviewStore';
import {
  hasFeatureAccess,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { useTruckStore } from '../store/useTruckStore';
import { AppTheme } from '../theme/theme';
import { LatLng, RouteStop, TruckRouteResult } from '../types/models';
import DriverPage from './DriverPage';
import RouteDieselMapPreview from './RouteDieselMapPreview';
import SubscriptionPaywallModal from './SubscriptionPaywallModal';

interface DestinationSearchModalProps {
  visible: boolean;
  theme: AppTheme;
  currentLocation?: LatLng;
  initialPlanTarget?: { label: string; coordinate: LatLng } | null;
  onSelect: (
    dest: { label: string; coordinate: LatLng },
    selectedRoute?: TruckRouteResult | null,
  ) => void;
  onOpenTruckProfiles?: () => void;
  onClose: () => void;
}

interface SearchCandidate {
  label: string;
  subtitle: string;
  coordinate: LatLng;
  kind?: RouteStop['kind'];
  id?: string;
}

export default function DestinationSearchModal({
  visible,
  theme,
  currentLocation,
  initialPlanTarget = null,
  onSelect,
  onOpenTruckProfiles,
  onClose,
}: DestinationSearchModalProps) {
  const deliveries = useAppStore((s) => s.deliveries);
  const fuelStations = usePricedFuelStations();
  const restaurants = useAppStore((s) => s.restaurants);
  const reviews = useReviewStore((s) => s.reviews);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;
  const recentDestinations = useAppStore((s) => s.recentDestinations);
  const routeStops = useAppStore((s) => s.routeStops);
  const offlineZones = useAppStore((s) => s.offlineZones);
  const communityBridges = useCommunityBridgeStore((s) => s.bridges);
  const etaSamples = useRouteLearningStore((s) => s.etaSamples);
  const safetySegments = useSafetyStore((s) => s.segments);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const unitMode = useAppStore((s) => s.unitMode);
  const themeMode = useAppStore((s) => s.themeMode);
  const mergeLivePois = useAppStore((s) => s.mergeLivePois);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [remoteResults, setRemoteResults] = useState<SearchCandidate[]>([]);
  const [plannedDest, setPlannedDest] = useState<{ label: string; coordinate: LatLng } | null>(null);
  const [draftStops, setDraftStops] = useState<RouteStop[]>([]);
  const [needDiesel, setNeedDiesel] = useState(false);
  const [fuelSearchMode, setFuelSearchMode] = useState<'NEAR_STOP' | 'ALONG_ROUTE'>('ALONG_ROUTE');
  const [loadingRouteDiesel, setLoadingRouteDiesel] = useState(false);
  const [pickingExtraStop, setPickingExtraStop] = useState(false);
  const [routeOptions, setRouteOptions] = useState<TruckRouteOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');
  const activeCompanySpeedOffsetMph = getEffectiveCompanySpeedOffsetMph(fleetSettings);
  const activeCompanyGovernorMph = getEffectiveCompanyGovernorMph(fleetSettings);
  const searchSeqRef = useRef(0);
  const lastPreviewKeyRef = useRef<string>('');
  const lastPreviewOriginRef = useRef<LatLng | null>(null);
  const lastDieselKeyRef = useRef<string>('');
  const lastDieselOriginRef = useRef<LatLng | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery('');
      setRemoteResults([]);
      setSearchError(null);
      setPlannedDest(initialPlanTarget);
      setDraftStops(useAppStore.getState().routeStops);
      setNeedDiesel(false);
      setFuelSearchMode('ALONG_ROUTE');
      setPickingExtraStop(false);
      setRouteOptions([]);
      setSelectedOptionId('');
      setLoadingPreview(false);
      lastPreviewKeyRef.current = '';
      lastPreviewOriginRef.current = null;
      lastDieselKeyRef.current = '';
      lastDieselOriginRef.current = null;
    }
  }, [visible, initialPlanTarget]);

  const searchOrigin: LatLng = currentLocation ?? {
    latitude: INITIAL_MAP_REGION.latitude,
    longitude: INITIAL_MAP_REGION.longitude,
  };
  const isDieselQuery = /\bdiesel\b/i.test(query.trim());
  const isFoodQuery = /\b(food|restaurant|diner|eat|coffee|breakfast|lunch|dinner|pizza|burger)\b/i.test(
    query.trim(),
  );

  const recommendedNear = useMemo(
    () => {
      const nearby = getRecommendedPlacesNear(fuelStations, restaurants, reviews, searchOrigin, 50, 12);
      // The same stop may be mapped as both a building and a fuel pump.
      return nearby.filter((place, index) => !nearby.slice(0, index).some(other =>
        other.kind === place.kind && other.name === place.name &&
        haversineMiles(other, place) < 0.03
      )).slice(0, 5);
    },
    [fuelStations, restaurants, reviews, searchOrigin],
  );

  const localCandidates = useMemo(() => {
    if (isDieselQuery) {
      const anchor =
        pickingExtraStop && plannedDest
          ? (draftStops.length > 0
              ? {
                  latitude: draftStops[draftStops.length - 1].latitude,
                  longitude: draftStops[draftStops.length - 1].longitude,
                }
              : plannedDest.coordinate)
          : searchOrigin;
      const distLabel = pickingExtraStop && plannedDest ? ' from stop' : '';
      return getClosestFuelStations(fuelStations, anchor, 5).map(
        ({ station, distanceMiles }) => {
          const rev = getReviewSummary(station.id, reviews);
          const revPart =
            rev.count > 0 ? ` · ${rev.recommendPct}% (${rev.count})` : '';
          return {
            id: station.id,
            kind: 'FUEL' as const,
            label: station.name,
            subtitle: `${distanceMiles.toFixed(1)} mi${distLabel} · ${stationPriceText(station, 'diesel')} · ${
              station.canopyHeightInches
                ? `Canopy ${formatInchesToFeetInches(station.canopyHeightInches)}`
                : 'Canopy ?'
            }${revPart}`,
            coordinate: { latitude: station.latitude, longitude: station.longitude },
          };
        },
      );
    }

    // When tapping "+ Add Stop" with empty query, prioritize closest fuel stations near the planned stop/destination
    if (pickingExtraStop && plannedDest && !query.trim()) {
      const stopAnchor =
        draftStops.length > 0
          ? {
              latitude: draftStops[draftStops.length - 1].latitude,
              longitude: draftStops[draftStops.length - 1].longitude,
            }
          : plannedDest.coordinate;
      const stopName =
        draftStops.length > 0
          ? draftStops[draftStops.length - 1].label.split(',')[0]
          : plannedDest.label.split(',')[0];
      return getClosestFuelStations(fuelStations, stopAnchor, 6).map(
        ({ station, distanceMiles }) => {
          const rev = getReviewSummary(station.id, reviews);
          const revPart =
            rev.count > 0 ? ` · ${rev.recommendPct}% (${rev.count})` : '';
          return {
            id: station.id,
            kind: 'FUEL' as const,
            label: station.name,
            subtitle: `${distanceMiles.toFixed(1)} mi from ${stopName} · ${stationPriceText(station, 'diesel')} · ${
              station.canopyHeightInches
                ? `Canopy ${formatInchesToFeetInches(station.canopyHeightInches)}`
                : 'Canopy ?'
            }${revPart}`,
            coordinate: { latitude: station.latitude, longitude: station.longitude },
          };
        },
      );
    }

    const sortedCommon = [...recentDestinations].sort(
      (a, b) =>
        (b.visitCount ?? 1) - (a.visitCount ?? 1) ||
        (b.lastVisitedAt ?? 0) - (a.lastVisitedAt ?? 0),
    );
    const recent: SearchCandidate[] = sortedCommon.map((r) => ({
      label: r.label,
      subtitle:
        (r.visitCount ?? 1) > 1
          ? `Most Common Destination · ${r.visitCount} trips`
          : 'Common Destination',
      coordinate: r.coordinate,
    }));
    const seen = new Set(recent.map((r) => r.label));
    const foodItems: SearchCandidate[] = restaurants
      .filter((r) => !seen.has(r.name))
      .map((r) => {
        const dist = haversineMiles(searchOrigin, {
          latitude: r.latitude,
          longitude: r.longitude,
        });
        const rev = getReviewSummary(r.id, reviews);
        const recText =
          rev.count > 0
            ? `${rev.recommendPct}% (${rev.count})`
            : 'No user ratings yet';
        return {
          id: r.id,
          kind: 'FOOD' as const,
          label: r.name,
          subtitle: `${dist.toFixed(1)} mi · ${recText} · ${r.truckAccess.replace(/_/g, ' ')} · ${r.tags.join(', ')}`,
          coordinate: { latitude: r.latitude, longitude: r.longitude },
        };
      });
    const fuelItems: SearchCandidate[] = fuelStations
      .filter((f) => !seen.has(f.name))
      .map((f) => {
        const dist = haversineMiles(searchOrigin, {
          latitude: f.latitude,
          longitude: f.longitude,
        });
        const rev = getReviewSummary(f.id, reviews);
        const recText =
          rev.count > 0
            ? `${rev.recommendPct}% (${rev.count}) · `
            : '';
        return {
          id: f.id,
          kind: 'FUEL' as const,
          label: f.name,
          subtitle: `${dist.toFixed(1)} mi · ${recText}Diesel ${stationPriceText(f, 'diesel')} · ${f.parkingStatus}`,
          coordinate: { latitude: f.latitude, longitude: f.longitude },
        };
      });
    const deliveryItems: SearchCandidate[] = deliveries
      .filter((d) => !seen.has(d.name))
      .map((d) => ({
        id: d.id,
        kind: 'DELIVERY' as const,
        label: d.name,
        subtitle: d.address,
        coordinate: {
          latitude: d.truckEntranceLat,
          longitude: d.truckEntranceLng,
        },
      }));

    const q = query.trim().toLowerCase();
    if (!q) return [...recent, ...foodItems, ...fuelItems, ...deliveryItems];
    if (isFoodQuery) {
      return [...foodItems]
        .sort(
          (a, b) =>
            parseFloat(a.subtitle) - parseFloat(b.subtitle),
        )
        .slice(0, 12);
    }
    const pool = [...recent, ...foodItems, ...fuelItems, ...deliveryItems];
    return pool.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q),
    );
  }, [
    deliveries,
    fuelStations,
    isDieselQuery,
    isFoodQuery,
    query,
    recentDestinations,
    restaurants,
    reviews,
    searchOrigin,
  ]);

  const performAddressSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    const seq = ++searchSeqRef.current;
    if (q.length < 3) {
      setRemoteResults([]);
      setSearchError(null);
      setLoading(false);
      return;
    }

    if (/\bdiesel\b/i.test(q)) {
      setRemoteResults([]);
      setSearchError(null);
      const nearbyCount = getClosestFuelStations(fuelStations, searchOrigin, 5).filter(
        (x) => x.distanceMiles <= 50,
      ).length;
      if (nearbyCount < 5) {
        setLoading(true);
        try {
          const bundle = await fetchLivePoisNear(searchOrigin);
          if (seq !== searchSeqRef.current) return;
          if (bundle.fuelStations.length > 0 || bundle.restaurants.length > 0) {
            mergeLivePois(bundle.fuelStations, bundle.restaurants, bundle.services);
          }
        } finally {
          if (seq === searchSeqRef.current) setLoading(false);
        }
      }
      return;
    }

    if (isFoodQuery) {
      setLoading(true);
      setSearchError(null);
      try {
        const local = await searchLocalFoodAndFuel(searchOrigin, q);
        if (seq !== searchSeqRef.current) return;
        if (local.fuelStations.length > 0 || local.restaurants.length > 0) {
          mergeLivePois(local.fuelStations, local.restaurants, []);
        }
      } finally {
        if (seq === searchSeqRef.current) setLoading(false);
      }
      return;
    }

    setLoading(true);
    setSearchError(null);

    try {
      const apiKey = getEffectiveHereApiKey();
      if (apiKey) {
        const res = await fetch(
          `https://geocode.search.hereapi.com/v1/geocode?q=${encodeURIComponent(q)}&at=${searchOrigin.latitude},${searchOrigin.longitude}&in=countryCode:USA,CAN&lang=en-US&limit=6&apiKey=${apiKey}`,
        );
        if (seq !== searchSeqRef.current) return;
        if (res.ok) {
          const data = await res.json();
          const items: SearchCandidate[] = (data?.items ?? [])
            .filter((it: { position?: { lat?: number; lng?: number } }) => it.position)
            .map((it: { title: string; address?: { label?: string }; position: { lat: number; lng: number } }) => {
              const coord = { latitude: it.position.lat, longitude: it.position.lng };
              const dist = haversineMiles(searchOrigin, coord);
              return {
                label: it.title,
                subtitle: `${dist.toFixed(1)} mi · ${it.address?.label ?? 'HERE Geocoding Result'}`,
                coordinate: coord,
              };
            });
          if (items.length > 0) {
            setRemoteResults(items);
            setLoading(false);
            return;
          }
        }
      }

      // Free multi-provider lookup (ArcGIS World + Photon + Nominatim/Overpass)
      const localHits = await searchLocalAddresses(searchOrigin, q);
      if (seq !== searchSeqRef.current) return;
      const mapped: SearchCandidate[] = localHits.map((hit) => ({
        label: hit.label,
        subtitle: `${hit.distanceMiles.toFixed(1)} mi · ${hit.subtitle}`,
        coordinate: hit.coordinate,
      }));

      setRemoteResults(mapped);
      if (mapped.length === 0 && localCandidates.length === 0) {
        setSearchError(
          /^\d+$/.test(q)
            ? `No nearby "${q}" street numbers cached — keep typing the street name.`
            : 'No matching US/Canada addresses or stops found.',
        );
      }
    } catch {
      if (seq === searchSeqRef.current) {
        setSearchError('Network error looking up address.');
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Debounced live address lookup as user types
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setRemoteResults([]);
      setSearchError(null);
      return;
    }
    const timer = setTimeout(() => {
      void performAddressSearch(q);
    }, 450);
    return () => clearTimeout(timer);
  }, [query]);

  const results =
    !isDieselQuery && query.trim().length >= 3 && remoteResults.length > 0
      ? [...remoteResults, ...localCandidates]
      : localCandidates;

  const fuelAnchorStop = useMemo(() => {
    if (!plannedDest) return null;
    if (draftStops.length > 0) {
      const last = draftStops[draftStops.length - 1];
      return {
        label: last.label.split(',')[0],
        coordinate: { latitude: last.latitude, longitude: last.longitude },
      };
    }
    return {
      label: plannedDest.label.split(',')[0],
      coordinate: plannedDest.coordinate,
    };
  }, [plannedDest, draftStops]);

  const corridorDieselOptions = useMemo(() => {
    if (!plannedDest || !needDiesel) return [];
    if (fuelSearchMode === 'NEAR_STOP' && fuelAnchorStop) {
      return getClosestFuelStations(fuelStations, fuelAnchorStop.coordinate, 6).map(
        ({ station, distanceMiles }) => ({
          station,
          detourMiles: distanceMiles,
          originMiles: haversineMiles(searchOrigin, {
            latitude: station.latitude,
            longitude: station.longitude,
          }),
        }),
      );
    }
    const activeOpt =
      routeOptions.find((o) => o.id === selectedOptionId) ?? routeOptions[0];
    return getFuelStationsAlongRoute(
      fuelStations,
      searchOrigin,
      plannedDest.coordinate,
      5,
      activeOpt?.route.polyline,
    );
  }, [
    fuelStations,
    needDiesel,
    fuelSearchMode,
    fuelAnchorStop,
    plannedDest,
    searchOrigin,
    routeOptions,
    selectedOptionId,
  ]);

  useEffect(() => {
    if (!plannedDest || (!needDiesel && !pickingExtraStop)) return;
    const anchorCoord = fuelAnchorStop?.coordinate ?? plannedDest.coordinate;
    const dieselKey = `${plannedDest.label}|${anchorCoord.latitude.toFixed(3)}|${anchorCoord.longitude.toFixed(3)}|${fuelSearchMode}`;
    const movedFar =
      !lastDieselOriginRef.current ||
      haversineMiles(lastDieselOriginRef.current, searchOrigin) >= 0.5;
    if (dieselKey === lastDieselKeyRef.current && !movedFar) return;
    lastDieselKeyRef.current = dieselKey;
    lastDieselOriginRef.current = searchOrigin;

    let cancelled = false;
    setLoadingRouteDiesel(true);
    const fetcher =
      fuelSearchMode === 'NEAR_STOP' || pickingExtraStop
        ? fetchLivePoisNear(anchorCoord).then((res) => res.fuelStations)
        : fetchDieselStationsAlongRoute(searchOrigin, plannedDest.coordinate);
    void fetcher
      .then((found) => {
        if (!cancelled && found.length > 0) {
          mergeLivePois(found, [], []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRouteDiesel(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    needDiesel,
    pickingExtraStop,
    fuelSearchMode,
    fuelAnchorStop,
    plannedDest,
    searchOrigin.latitude,
    searchOrigin.longitude,
    mergeLivePois,
  ]);

  // Calculate up to 3 selectable route options (turn count, time, distance) before starting.
  // Hysteresis (>= 0.25 mi) prevents slight phone/GPS jitter from refreshing the options list.
  useEffect(() => {
    if (!visible || !plannedDest || pickingExtraStop) {
      if (!visible || !plannedDest) {
        setRouteOptions([]);
        setSelectedOptionId('');
        setLoadingPreview(false);
        lastPreviewKeyRef.current = '';
        lastPreviewOriginRef.current = null;
      }
      return;
    }

    const effectiveStops = canMultiStop ? draftStops : [];
    const previewKey = JSON.stringify([
      plannedDest.label,
      plannedDest.coordinate.latitude,
      plannedDest.coordinate.longitude,
      effectiveStops.map((s) => s.id),
      activeProfile?.id ?? '',
      activeProfile?.heightInches ?? 162,
    ]);
    const movedEnough =
      !lastPreviewOriginRef.current ||
      haversineMiles(lastPreviewOriginRef.current, searchOrigin) >= 0.25;

    if (previewKey === lastPreviewKeyRef.current && !movedEnough) {
      return;
    }
    lastPreviewKeyRef.current = previewKey;
    lastPreviewOriginRef.current = searchOrigin;

    const offlineSigns = [
      ...offlineZones.flatMap((z) => z.signs ?? []),
      ...Object.values(communityBridges),
    ];
    let cancelled = false;
    setLoadingPreview(true);
    void calculateTruckRouteOptions({
      origin: searchOrigin,
      destination: plannedDest.coordinate,
      destinationLabel: plannedDest.label,
      stops: effectiveStops,
      truckProfile: activeProfile,
      roadSigns: offlineSigns,
      safetySegments: Object.values(safetySegments),
    })
      .then((opts) => {
        if (!cancelled) {
          const pace = computeLearnedPaceFactor(etaSamples ?? []);
          const tunedOpts =
            Math.abs(pace - 1.0) >= 0.02
              ? opts.map((opt) => {
                  const tunedMins = Math.max(1, Math.round(opt.route.durationMinutes * pace));
                  return {
                    ...opt,
                    summaryTag: opt.summaryTag.replace(
                      `${opt.route.durationMinutes} min`,
                      `${tunedMins} min`,
                    ),
                    route: {
                      ...opt.route,
                      durationMinutes: tunedMins,
                    },
                  };
                })
              : opts;
          setRouteOptions(tunedOpts);
          setSelectedOptionId((prev) =>
            tunedOpts.some((o) => o.id === prev) ? prev : (tunedOpts[0]?.id ?? ''),
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRouteOptions([]);
          setSelectedOptionId('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    plannedDest,
    pickingExtraStop,
    searchOrigin.latitude,
    searchOrigin.longitude,
    canMultiStop,
    draftStops,
    activeProfile,
  ]);

  const selectedRouteOption =
    routeOptions.find((o) => o.id === selectedOptionId) ?? routeOptions[0] ?? null;

  const moveDraftStop = (id: string, dir: 'UP' | 'DOWN') => {
    const idx = draftStops.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const swapIdx = dir === 'UP' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= draftStops.length) return;
    const next = [...draftStops];
    const tmp = next[idx];
    next[idx] = next[swapIdx];
    next[swapIdx] = tmp;
    setDraftStops(next);
  };

  const handleCandidateSelect = (item: SearchCandidate) => {
    if (pickingExtraStop && plannedDest) {
      const id = item.id ?? `stop-${Date.now()}`;
      if (!draftStops.some((s) => s.id === id)) {
        setDraftStops([
          ...draftStops,
          {
            id,
            label: item.label,
            latitude: item.coordinate.latitude,
            longitude: item.coordinate.longitude,
            kind: item.kind ?? (isDieselQuery ? 'FUEL' : 'WAYPOINT'),
          },
        ]);
      }
      setPickingExtraStop(false);
      setQuery('');
      return;
    }
    setPlannedDest({ label: item.label, coordinate: item.coordinate });
    setQuery('');
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <DriverPage theme={theme} title={plannedDest && !pickingExtraStop ? 'Plan route' : pickingExtraStop ? 'Add a stop' : 'Where to?'} icon="magnify" onClose={onClose}>

        {plannedDest && !pickingExtraStop ? (
          <View style={{ flex: 1 }}>
            <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
            <View
              style={[
                styles.rowCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.planHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionTag, { color: theme.textMuted }]}>
                    FINAL DESTINATION
                  </Text>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>
                    {plannedDest.label}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setPlannedDest(null)}
                  style={[styles.smallBtn, { borderColor: theme.border }]}
                >
                  <Text style={{ color: theme.link, fontWeight: '800', fontSize: 12 }}>
                    Change
                  </Text>
                </Pressable>
              </View>
              {!activeProfile && (
                <Pressable
                  onPress={() => onOpenTruckProfiles?.()}
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: '#FFBF32',
                    backgroundColor: '#2C2C26',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <Text style={{ color: '#F8F1E3', fontWeight: '800', fontSize: 12, flex: 1 }}>
                    Add your truck height, weight, length & hazmat so routing matches your rig
                  </Text>
                  <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 12 }}>
                    Set Truck →
                  </Text>
                </Pressable>
              )}
              <View
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                  gap: 8,
                }}
              >
                <Text style={[styles.sectionTag, { color: theme.link }]}>
                  CHOOSE ROUTE ({routeOptions.length > 0 ? routeOptions.length : '3'} OPTIONS · TURN COUNT, TIME & DISTANCE)
                </Text>
                {loadingPreview ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
                    <ActivityIndicator size="small" color={theme.link} />
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Finding fastest, shortest & alternate truck routes...
                    </Text>
                  </View>
                ) : routeOptions.length > 0 ? (
                  routeOptions.map((opt) => {
                    const selected = opt.id === selectedRouteOption?.id;
                    const turns = getRouteTurnCount(opt.route);
                    const policyDurationMins = adjustDurationForSpeedPolicy({
                      distanceMiles: opt.route.distanceMiles,
                      baseDurationMinutes: opt.route.durationMinutes,
                      speedOffsetMph: activeCompanySpeedOffsetMph,
                      governedSpeedMph: activeCompanyGovernorMph,
                    });
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => setSelectedOptionId(opt.id)}
                        style={{
                          padding: 10,
                          borderRadius: 12,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? theme.success : theme.border,
                          backgroundColor: selected
                            ? theme.surfaceElevated
                            : theme.bg,
                          gap: 4,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={{ color: selected ? theme.positive : theme.text, fontWeight: '900', fontSize: 13 }}>
                            {selected ? '✓ ' : ''}
                            {opt.label}
                          </Text>
                          <Text style={{ color: theme.link, fontWeight: '900', fontSize: 12 }}>
                            {turns} {turns === 1 ? 'turn' : 'turns'}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 12 }}>
                            {policyDurationMins} min
                            {activeCompanySpeedOffsetMph !== 0
                              ? ` (${activeCompanySpeedOffsetMph > 0 ? `+${activeCompanySpeedOffsetMph}` : activeCompanySpeedOffsetMph} mph)`
                              : ''}
                          </Text>
                          <Text style={{ color: theme.text, fontWeight: '900', fontSize: 13 }}>
                            {convertMilesToDisplay(opt.route.distanceMiles, unitMode, 1)}{' '}
                            {getDistanceUnitLabel(unitMode)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })
                ) : (
                  <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                    Direct distance ~{convertMilesToDisplay(haversineMiles(searchOrigin, plannedDest.coordinate), unitMode, 1)}{' '}
                    {getDistanceUnitLabel(unitMode)}
                  </Text>
                )}
              </View>
            </View>

            {/* Need Diesel Toggle Card (Paid Multi-Stop Feature) */}
            <Pressable
              onPress={() => {
                if (!canMultiStop) {
                  setShowPaywall(true);
                  return;
                }
                setNeedDiesel((v) => !v);
              }}
              style={[
                styles.rowCard,
                {
                  backgroundColor: needDiesel && canMultiStop ? '#2C2C26' : theme.surface,
                  borderColor: needDiesel && canMultiStop ? theme.success : theme.border,
                },
              ]}
            >
              <View style={styles.planHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: needDiesel && canMultiStop ? '#F8F1E3' : theme.text }]}>
                    Need Diesel Along Route? {!canMultiStop ? '· Pro' : ''}
                  </Text>
                  <Text
                    style={[
                      styles.rowSub,
                      { color: needDiesel && canMultiStop ? '#C9C59D' : theme.textMuted },
                    ]}
                  >
                    {!canMultiStop
                      ? 'Single-stop routes are free — unlock Pro Driver to add diesel stops along route'
                      : needDiesel
                        ? 'Showing stations near your route corridor'
                        : 'Tap to add a diesel stop before reaching destination'}
                  </Text>
                </View>
                <Text
                  style={{
                    color: needDiesel ? '#C9C59D' : theme.textMuted,
                    fontWeight: '900',
                    fontSize: 13,
                  }}
                >
                  {needDiesel ? 'YES ✓' : 'OFF'}
                </Text>
              </View>
            </Pressable>

            {needDiesel && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(
                    [
                      {
                        key: 'ALONG_ROUTE' as const,
                        label: 'Along Route Corridor',
                      },
                      {
                        key: 'NEAR_STOP' as const,
                        label: `Closest to ${fuelAnchorStop?.label ?? 'Stop'}`,
                      },
                    ]
                  ).map((opt) => {
                    const active = fuelSearchMode === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setFuelSearchMode(opt.key)}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: active ? theme.success : theme.border,
                          backgroundColor: active ? '#2C2C26' : theme.surface,
                          alignItems: 'center',
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            color: active ? '#F8F1E3' : theme.textMuted,
                            fontSize: 12,
                            fontWeight: '800',
                          }}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <RouteDieselMapPreview
                  origin={searchOrigin}
                  destination={plannedDest}
                  polyline={
                    (routeOptions.find((o) => o.id === selectedOptionId) ?? routeOptions[0])
                      ?.route.polyline ?? []
                  }
                  stations={corridorDieselOptions.map((o) => o.station)}
                  addedStationIds={new Set(draftStops.map((s) => s.id))}
                  themeMode={themeMode}
                  theme={theme}
                  onToggleStation={(station) => {
                    const exists = draftStops.some((s) => s.id === station.id);
                    if (exists) {
                      setDraftStops(draftStops.filter((s) => s.id !== station.id));
                    } else {
                      setDraftStops([
                        ...draftStops,
                        {
                          id: station.id,
                          label: station.name,
                          latitude: station.latitude,
                          longitude: station.longitude,
                          kind: 'FUEL',
                        },
                      ]);
                    }
                  }}
                />

                {loadingRouteDiesel && (
                  <View style={styles.statusRow}>
                    <ActivityIndicator color={theme.success} size="small" />
                    <Text style={[styles.statusText, { color: theme.textMuted }]}>
                      {fuelSearchMode === 'NEAR_STOP'
                        ? `Finding diesel stations closest to ${fuelAnchorStop?.label ?? 'stop'}...`
                        : 'Finding diesel stations along route...'}
                    </Text>
                  </View>
                )}
                {corridorDieselOptions.map(({ station, detourMiles, originMiles }, idx) => {
                  const added = draftStops.some((s) => s.id === station.id);
                  const rev = getReviewSummary(station.id, reviews);
                  const lowCanopy = isFuelCanopyTooLow(
                    station.canopyHeightInches,
                    activeProfile,
                    fleetSettings,
                  );
                  return (
                    <Pressable
                      key={station.id}
                      onPress={() => {
                        if (added) {
                          setDraftStops(draftStops.filter((s) => s.id !== station.id));
                        } else {
                          setDraftStops([
                            ...draftStops,
                            {
                              id: station.id,
                              label: station.name,
                              latitude: station.latitude,
                              longitude: station.longitude,
                              kind: 'FUEL',
                            },
                          ]);
                        }
                      }}
                      style={[
                        styles.rowCard,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: lowCanopy
                            ? theme.danger
                            : added
                              ? theme.success
                              : theme.border,
                        },
                      ]}
                    >
                      <View style={styles.planHeaderRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowTitle, { color: theme.text }]}>
                            {idx + 1}. {station.name}
                          </Text>
                          <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                            {fuelSearchMode === 'NEAR_STOP'
                              ? `${detourMiles.toFixed(1)} mi from ${fuelAnchorStop?.label ?? 'stop'}`
                              : `+${detourMiles.toFixed(1)} mi off route`}{' '}
                            · {originMiles.toFixed(1)} mi ahead ·{' '}
                            <Text style={{ color: theme.positive, fontWeight: '900' }}>
                              DSL {stationPriceText(station, 'diesel')}
                            </Text>
                            {stationPrice(station, 'gas') || station.areaAverage ? (
                              <Text style={{ color: theme.negative, fontWeight: '900' }}>
                                {' '}· GAS {stationPriceText(station, 'gas')}
                              </Text>
                            ) : null}
                            {rev.count > 0 ? ` · ${rev.recommendPct}% (${rev.count})` : ''}
                            {' · '}
                            {station.canopyHeightInches
                              ? `Canopy ${formatInchesToFeetInches(station.canopyHeightInches)}`
                              : 'Canopy unverified'}
                          </Text>
                          {lowCanopy && (
                            <Text style={{ color: theme.negative, fontSize: 11, fontWeight: '900', marginTop: 2 }}>
                              LOW CANOPY FOR ACTIVE RIG
                            </Text>
                          )}
                        </View>
                        <Text
                          style={{
                            color: added ? theme.positive : theme.link,
                            fontWeight: '900',
                            fontSize: 13,
                          }}
                        >
                          {added ? '✓ Added' : '+ Add'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Multi-Stop Route Plan Order */}
            <View
              style={[
                styles.rowCard,
                { backgroundColor: theme.surface, borderColor: theme.border, gap: 8 },
              ]}
            >
              <View style={styles.planHeaderRow}>
                <Text style={[styles.sectionTag, { color: theme.textMuted }]}>
                  PLANNED STOPS ({draftStops.length}) · CONFIRM ARRIVAL PER STOP
                </Text>
                <Pressable
                  onPress={() => {
                    if (!canMultiStop) {
                      setShowPaywall(true);
                      return;
                    }
                    setPickingExtraStop(true);
                  }}
                  style={[styles.smallBtn, { borderColor: theme.primary }]}
                >
                  <Text style={{ color: theme.link, fontWeight: '800', fontSize: 12 }}>
                    {canMultiStop ? '+ Add Stop' : '+ Add stop · Pro'}
                  </Text>
                </Pressable>
              </View>

              {!canMultiStop || draftStops.length === 0 ? (
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  Direct single-stop route to {plannedDest.label} (Free).
                  {!canMultiStop ? ' Multi-stop routing requires Pro Driver.' : ''}
                </Text>
              ) : (
                draftStops.map((stop, idx) => (
                  <View
                    key={stop.id}
                    style={[
                      styles.stopOrderRow,
                      { borderTopColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }}>
                      {idx + 1}.{' '}
                      {stop.label}
                    </Text>
                    <Pressable onPress={() => moveDraftStop(stop.id, 'UP')} style={styles.tinyBtn}>
                      <Text style={{ color: theme.textMuted, fontWeight: '900' }}>▲</Text>
                    </Pressable>
                    <Pressable onPress={() => moveDraftStop(stop.id, 'DOWN')} style={styles.tinyBtn}>
                      <Text style={{ color: theme.textMuted, fontWeight: '900' }}>▼</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setDraftStops(draftStops.filter((s) => s.id !== stop.id))}
                      style={styles.tinyBtn}
                    >
                      <Text style={{ color: theme.negative, fontWeight: '900' }}>✕</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            </ScrollView>
            <View
              style={[
                styles.planFooter,
                { backgroundColor: theme.bg, borderTopColor: theme.border },
              ]}
            >
              <Pressable
                onPress={() => {
                  setRouteStops(canMultiStop ? draftStops : []);
                  onSelect(plannedDest, selectedRouteOption?.route ?? null);
                  onClose();
                }}
                style={[styles.startRouteBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.startRouteText,{color:theme.primaryText}]}>
                  Start{' '}
                  {canMultiStop && draftStops.length > 0
                    ? `Planned Route (${draftStops.length} stop + dest)`
                    : selectedRouteOption
                      ? selectedRouteOption.label.replace(/^Option \d+ · /, '')
                      : 'Direct Route'}
                  {selectedRouteOption
                    ? ` · ${getRouteTurnCount(selectedRouteOption.route)}t · ${selectedRouteOption.route.durationMinutes}m · ${convertMilesToDisplay(selectedRouteOption.route.distanceMiles, unitMode, 1)}${getDistanceUnitLabel(unitMode)}`
                    : ''}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.searchRow}>
              <View
                style={[
                  styles.searchInputWrap,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={() => void performAddressSearch(query)}
                  placeholder="Address, food or diesel"
                  placeholderTextColor={theme.textMuted}
                  returnKeyType="search"
                  autoCorrect={false}
                  style={[styles.inputInner, { color: theme.text }]}
                />
                {query.length > 0 && (
                  <Pressable
                    onPress={() => {
                      searchSeqRef.current += 1;
                      setQuery('');
                      setRemoteResults([]);
                      setSearchError(null);
                      setLoading(false);
                    }}
                    accessibilityLabel="Clear search"
                    style={[styles.clearChip, { backgroundColor: theme.surfaceElevated }]}
                  >
                    <Text style={{ color: theme.textMuted, fontWeight: '900', fontSize: 13 }}>
                      ✕
                    </Text>
                  </Pressable>
                )}
              </View>
              <Pressable
                onPress={() => void performAddressSearch(query)}
                style={[styles.goBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.goText,{color:theme.primaryText}]}>Go</Text>
              </Pressable>
            </View>

            {pickingExtraStop && (
              <Pressable
                onPress={() => setPickingExtraStop(false)}
                style={{ paddingHorizontal: 18, paddingTop: 10 }}
              >
                <Text style={{ color: theme.link, fontWeight: '800', fontSize: 13 }}>
                  ← Back to Planned Route
                </Text>
              </Pressable>
            )}

            {loading && (
              <View style={styles.statusRow}>
                <ActivityIndicator color={theme.primary} size="small" />
                <Text style={[styles.statusText, { color: theme.textMuted }]}>
                  Looking up address...
                </Text>
              </View>
            )}

            {searchError && !loading && (
              <Text style={[styles.errorText, { color: theme.link }]}>
                {searchError}
              </Text>
            )}

            <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
              {query.trim().length === 0 && recommendedNear.length > 0 && (
                <View style={{ gap: 8, marginBottom: 6 }}>
                  <Text style={[styles.sectionTag, { color: theme.positive }]}>
                    NEARBY STOPS
                  </Text>
                  {recommendedNear.map((rec) => (
                    <Pressable
                      key={`rec-${rec.id}`}
                      onPress={() =>
                        handleCandidateSelect({
                          id: rec.id,
                          kind: rec.kind,
                          label: rec.name,
                          subtitle: rec.subtitle,
                          coordinate: {
                            latitude: rec.latitude,
                            longitude: rec.longitude,
                          },
                        })
                      }
                      style={[
                        styles.rowCard,
                        {
                          backgroundColor: theme.surfaceElevated,
                          borderColor: theme.success,
                        },
                      ]}
                    >
                      <Text style={[styles.rowTitle, { color: theme.text }]}>
                        {rec.kind === 'FUEL' ? 'Fuel · ' : 'Food · '}
                        {rec.name}
                      </Text>
                      <Text
                        numberOfLines={2}
                        style={[styles.rowSub, { color: theme.textMuted }]}
                      >
                        {rec.subtitle}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {results.filter(item => query.trim() || !recommendedNear.some(place => place.id === item.id)).map((item, idx) => (
                <Pressable
                  key={`${item.id ?? item.label}-${idx}`}
                  onPress={() => handleCandidateSelect(item)}
                  style={[
                    styles.rowCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.rowTitle, { color: theme.text }]}>
                    {item.label}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[styles.rowSub, { color: theme.textMuted }]}
                  >
                    {item.subtitle?.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
      </DriverPage>
      <SubscriptionPaywallModal
        visible={showPaywall}
        lockedFeature="MULTI_STOP_ROUTING"
        theme={theme}
        onClose={() => setShowPaywall(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 8,
    gap: 6,
  },
  inputInner: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
  clearChip: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtn: {
    minWidth: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { color: '#F8F1E3', fontSize: 15, fontWeight: '900' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  statusText: { fontSize: 13, fontWeight: '700' },
  errorText: {
    paddingHorizontal: 18,
    paddingTop: 10,
    fontSize: 13,
    fontWeight: '700',
  },
  list: { padding: 16, gap: 10, paddingBottom: 40 },
  planFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 56,
    borderTopWidth: 1,
  },
  rowCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  rowTitle: { fontSize: 16, fontWeight: '800' },
  rowSub: { fontSize: 13, fontWeight: '600' },
  planHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionTag: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  smallBtn: { minHeight: 44, justifyContent:'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  stopOrderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  tinyBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  startRouteBtn: {
    minHeight: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  startRouteText: {
    color: '#F8F1E3',
    fontSize: 16,
    fontWeight: '900',
  },
});
