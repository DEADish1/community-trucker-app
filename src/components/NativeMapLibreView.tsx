import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { fuelPinLabel } from '../services/stationPriceService';
import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Easing, StyleSheet, Text, View } from 'react-native';
import {
  declutterByZoom,
  getZoomDisplayTier,
} from '../services/mapDeclutterService';
import { mapStyles, OVERVIEW_ZOOM } from '../theme/mapStyle';
import { computeFollowCameraTarget } from '../services/routingService';
import type { LeafletMapHandle, LeafletMapProps } from './LeafletMap';

function buildCirclePolygon(
  lng: number,
  lat: number,
  radiusMeters: number,
): GeoJSON.FeatureCollection {
  const steps = 64;
  const coords: [number, number][] = [];
  const km = radiusMeters / 1000;
  const distX = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distY = km / 110.574;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([lng + distX * Math.cos(theta), lat + distY * Math.sin(theta)]);
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [coords] },
      },
    ],
  };
}

const NativeMapLibreView = React.forwardRef<LeafletMapHandle, LeafletMapProps>(
  (props, ref) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ml = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
    const { Map, Camera, GeoJSONSource, Layer, Marker, LayerAnnotation, Images } = ml;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pointerIcon = require('../assets/truck-pointer.png');

    const mapRef = useRef<import('@maplibre/maplibre-react-native').MapRef>(null);
    const cameraRef = useRef<import('@maplibre/maplibre-react-native').CameraRef>(null);
    const zoomRef = useRef<number>(OVERVIEW_ZOOM);
    const [mapZoom, setMapZoom] = useState<number>(OVERVIEW_ZOOM);
    const hasCenteredGpsRef = useRef<boolean>(false);
    const mapLoadedRef = useRef<boolean>(false);
    const prevFollowModeRef = useRef<boolean>(false);
    const zoomBiasRef = useRef<number>(0);
    const userGestureActiveRef = useRef<boolean>(false);
    const userGestureStartedAtRef = useRef<number>(0);
    const lastCameraUpdateAtRef = useRef<number>(0);
    const pendingCamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastSentCamRef = useRef<{
      center: [number, number];
      zoom: number;
      pitch: number;
      bearing: number;
    } | null>(null);
    const lastFollowCenterRef = useRef<[number, number] | null>(null);
    const lastMarkerPressAtRef = useRef<number>(0);

    const lerpAngleDeg = (from: number, to: number, alpha: number): number => {
      const delta = ((((to - from) % 360) + 540) % 360) - 180;
      return (from + delta * alpha + 360) % 360;
    };

    const [tilesReady,setTilesReady] = useState(false);
    useEffect(() => {
      if (!tilesReady || props.currentRoadLabel || !props.onRoadName) return;
      const map = mapRef.current;
      if (!map) return;
      let cancelled = false;
      const {longitude,latitude} = props.currentLocation;
      // Query at the actual truck, not the center of a manually panned map.
      map.project([longitude,latitude]).then(point =>
        map.queryRenderedFeatures(point,{layers:['road-lookup']})
      ).then(features=>{
        const name = features[0]?.properties?.name;
        if (!cancelled) props.onRoadName?.(typeof name==='string' ? name : null);
      }).catch(()=>{if(!cancelled) props.onRoadName?.(null);});
      return ()=>{cancelled=true;};
    }, [tilesReady,props.currentRoadLabel,props.onRoadName,props.currentLocation.latitude,props.currentLocation.longitude]);
    const syncZoomState = (rawZoom: number) => {
      zoomRef.current = rawZoom;
      const quantized = Math.round(rawZoom * 4) / 4;
      setMapZoom((prev) => (Math.abs(prev - quantized) >= 0.25 ? quantized : prev));
    };

    const selectMarker = (fn: () => void) => {
      lastMarkerPressAtRef.current = Date.now();
      fn();
    };

    const handleMapTap = (ev: {
      nativeEvent?: { lngLat?: [number, number] };
    }) => {
      if (Date.now() - lastMarkerPressAtRef.current < 350) return;
      const lngLat = ev?.nativeEvent?.lngLat;
      if (lngLat && Array.isArray(lngLat) && lngLat.length >= 2) {
        const [tapLng, tapLat] = lngLat;
        const thresholdDeg = 0.0024 * Math.pow(2, Math.max(0, 15 - zoomRef.current));
        let bestDist = thresholdDeg;
        let bestAction: (() => void) | null = null;

        const consider = (lat: number, lng: number, action: () => void) => {
          const d = Math.hypot(lat - tapLat, lng - tapLng);
          if (d < bestDist) {
            bestDist = d;
            bestAction = action;
          }
        };

        for (const f of props.fuelStations) {
          consider(f.latitude, f.longitude, () => props.onSelectFuel(f.id));
        }
        for (const r of props.restaurants) {
          consider(r.latitude, r.longitude, () => props.onSelectFood(r.id));
        }
        for (const d of props.deliveries) {
          consider(d.truckEntranceLat, d.truckEntranceLng, () =>
            props.onSelectDelivery(d.id),
          );
        }
        for (const s of props.services) {
          consider(s.latitude, s.longitude, () => props.onSelectService(s.id));
        }
        for (const h of props.hazards) {
          consider(h.latitude, h.longitude, () => props.onSelectHazard(h.id));
        }

        if (bestAction) {
          lastMarkerPressAtRef.current = Date.now();
          (bestAction as () => void)();
          return;
        }
      }
      props.onMapPress();
    };

    useImperativeHandle(ref, () => ({
      northUp: () => cameraRef.current?.easeTo({ center: [props.currentLocation.longitude,props.currentLocation.latitude], bearing: 0, pitch: 0, duration: 300 }),
      zoomIn: () => {
        if (props.followMode) {
          zoomBiasRef.current = Math.min(3.5, zoomBiasRef.current + 1);
          centerOnCurrentLocation(250, false);
          return;
        }
        const nextZoom = Math.min(20, zoomRef.current + 1);
        syncZoomState(nextZoom);
        cameraRef.current?.zoomTo(nextZoom, { duration: 250 });
      },
      zoomOut: () => {
        if (props.followMode) {
          zoomBiasRef.current = Math.max(-7.5, zoomBiasRef.current - 1);
          centerOnCurrentLocation(250, false);
          return;
        }
        const nextZoom = Math.max(3, zoomRef.current - 1);
        syncZoomState(nextZoom);
        cameraRef.current?.zoomTo(nextZoom, { duration: 250 });
      },
      recenter: () => {
        zoomBiasRef.current = 0;
        const cam = computeFollowCameraTarget({
          currentLocation: props.currentLocation,
          heading: props.heading,
          speedMph: props.speedMph,
          nextTurnDistanceMiles: props.nextTurnDistanceMiles,
          hasActiveRoute: props.hasActiveRoute,
          zoomBias: 0,
        });
        lastFollowCenterRef.current = cam.center;
        syncZoomState(cam.zoom);
        cameraRef.current?.easeTo({
          center: cam.center,
          zoom: cam.zoom,
          pitch: cam.pitch,
          bearing: cam.bearing,
          duration: 500,
        });
      },
    }));

    const centerOverviewOnLocation = (duration = 450) => {
      if (!cameraRef.current || !mapLoadedRef.current) return false;
      syncZoomState(OVERVIEW_ZOOM);
      cameraRef.current.easeTo({
        center: [props.currentLocation.longitude, props.currentLocation.latitude],
        zoom: OVERVIEW_ZOOM,
        pitch: 0,
        bearing: props.heading || 0,
        duration,
      });
      return true;
    };

    const centerOnCurrentLocation = (
      duration = 550,
      resetBias = true,
      easing: 'linear' | 'ease' = 'linear',
    ) => {
      if (!cameraRef.current || !mapLoadedRef.current) return false;
      if (resetBias) {
        zoomBiasRef.current = 0;
      }
      const rawCam = computeFollowCameraTarget({
        currentLocation: props.currentLocation,
        heading: props.heading,
        speedMph: props.speedMph,
        nextTurnDistanceMiles: props.nextTurnDistanceMiles,
        hasActiveRoute: props.hasActiveRoute,
        zoomBias: zoomBiasRef.current,
      });

      const prev = lastSentCamRef.current;
      const isMoving = (props.speedMph ?? 0) >= 2;
      const targetBearing =
        !resetBias && prev && !isMoving ? prev.bearing : rawCam.bearing;
      const smoothedBearing =
        !resetBias && prev
          ? lerpAngleDeg(prev.bearing, targetBearing, 0.35)
          : targetBearing;

      const cam =
        Math.abs(smoothedBearing - rawCam.bearing) > 0.5
          ? computeFollowCameraTarget({
              currentLocation: props.currentLocation,
              heading: smoothedBearing,
              speedMph: props.speedMph,
              nextTurnDistanceMiles: props.nextTurnDistanceMiles,
              hasActiveRoute: props.hasActiveRoute,
              zoomBias: zoomBiasRef.current,
            })
          : rawCam;

      // Deadband check: skip camera update if movement/rotation/zoom change is negligible
      if (!resetBias && prev) {
        const centerDiff = Math.hypot(
          cam.center[0] - prev.center[0],
          cam.center[1] - prev.center[1],
        );
        const bearingDiff = Math.abs(
          ((((cam.bearing - prev.bearing) % 360) + 540) % 360) - 180,
        );
        const zoomDiff = Math.abs(cam.zoom - prev.zoom);
        const pitchDiff = Math.abs(cam.pitch - prev.pitch);
        if (
          centerDiff < 0.00004 &&
          bearingDiff < 4 &&
          zoomDiff < 0.08 &&
          pitchDiff < 1
        ) {
          return false;
        }
      }

      lastSentCamRef.current = cam;
      lastFollowCenterRef.current = cam.center;
      lastCameraUpdateAtRef.current = Date.now();
      cameraRef.current.easeTo({
        center: cam.center,
        zoom: cam.zoom,
        pitch: cam.pitch,
        bearing: cam.bearing,
        duration,
        easing,
      });
      return true;
    };

    useEffect(() => {
      const followOn = Boolean(props.followMode);
      const justEnabled = followOn && !prevFollowModeRef.current;
      prevFollowModeRef.current = followOn;

      if (followOn) {
        if (
          userGestureActiveRef.current &&
          !justEnabled &&
          Date.now() - userGestureStartedAtRef.current < 1800
        ) {
          return;
        }
        userGestureActiveRef.current = false;
        if (pendingCamTimerRef.current) {
          clearTimeout(pendingCamTimerRef.current);
          pendingCamTimerRef.current = null;
        }
        // Strictly space camera updates so previous 550ms animation completes before starting the next
        const minIntervalMs = 700;
        const elapsed = Date.now() - lastCameraUpdateAtRef.current;
        if (!justEnabled && elapsed < minIntervalMs) {
          pendingCamTimerRef.current = setTimeout(() => {
            pendingCamTimerRef.current = null;
            centerOnCurrentLocation(550, false, 'linear');
          }, minIntervalMs - elapsed);
          return;
        }
        if (
          centerOnCurrentLocation(
            justEnabled ? 420 : 550,
            justEnabled,
            justEnabled ? 'ease' : 'linear',
          )
        ) {
          hasCenteredGpsRef.current = true;
        }
        return;
      }

      lastSentCamRef.current = null;
      zoomBiasRef.current = 0;
      if (hasCenteredGpsRef.current) return;
      const movedFromDefault =
        Math.abs(props.currentLocation.latitude - 39.8283) > 0.01 ||
        Math.abs(props.currentLocation.longitude - -98.5795) > 0.01;
      if (movedFromDefault && centerOverviewOnLocation(500)) {
        hasCenteredGpsRef.current = true;
      }
    }, [
      props.followMode,
      props.currentLocation.latitude,
      props.currentLocation.longitude,
      props.heading,
      props.speedMph,
      props.nextTurnDistanceMiles,
      props.hasActiveRoute,
    ]);

    const radiusData = useMemo(
      () =>
        buildCirclePolygon(
          props.currentLocation.longitude,
          props.currentLocation.latitude,
          1609.34,
        ),
      [props.currentLocation.longitude, props.currentLocation.latitude],
    );

    const routeData = useMemo<GeoJSON.FeatureCollection>(
      () => ({
        type: 'FeatureCollection',
        features:
          props.routePolyline.length > 1
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'LineString',
                    coordinates: props.routePolyline.map((p) => [p.longitude, p.latitude]),
                  },
                },
              ]
            : [],
      }),
      [props.routePolyline],
    );

    const safetyData = useMemo<GeoJSON.FeatureCollection>(
      () => ({
        type: 'FeatureCollection',
        features: props.safetySegments.map((seg) => ({
          type: 'Feature',
          properties: {
            segmentId: seg.segmentId,
            color:
              seg.safetyScore >= 75
                ? '#3E613B'
                : seg.safetyScore >= 40
                  ? '#FFBF32'
                  : '#A83224',
          },
          geometry: {
            type: 'LineString',
            coordinates: seg.coordinates.map((p) => [p.longitude, p.latitude]),
          },
        })),
      }),
      [props.safetySegments],
    );

    const zoomTier = getZoomDisplayTier(mapZoom);
    const rigH = props.activeTruckHeightInches ?? 162;

    const declutteredSigns = useMemo(() => {
      if (zoomTier === 'REGION' || zoomTier === 'METRO') return [];
      if (zoomTier === 'CORRIDOR') {
        const criticalClearances = props.roadSigns.filter(
          (sign) =>
            sign.kind === 'LOW_CLEARANCE' &&
            typeof sign.heightInches === 'number' &&
            sign.heightInches <= rigH,
        );
        return declutterByZoom(criticalClearances, mapZoom, (s) => s, 96, 40).slice(0, 3);
      }

      const seenShields = new Set<string>();
      let shieldCount = 0;
      let railCount = 0;
      const filtered = props.roadSigns.filter((sign) => {
        if (
          sign.kind === 'SPEED_LIMIT' ||
          sign.kind === 'TRAFFIC_SIGNAL' ||
          sign.kind === 'STOP_SIGN'
        ) {
          return false;
        }
        if (sign.kind === 'HIGHWAY_SHIELD') {
          const clean = String(sign.label || '').split(';')[0].trim();
          if (!clean || seenShields.has(clean) || shieldCount >= 2) return false;
          seenShields.add(clean);
          shieldCount += 1;
          return true;
        }
        if (sign.kind === 'RAIL_CROSSING') {
          if (railCount >= 1) return false;
          railCount += 1;
          return true;
        }
        return sign.kind === 'LOW_CLEARANCE' || sign.kind === 'WEIGHT_LIMIT';
      });
      return declutterByZoom(filtered, mapZoom, (s) => s, 82, 36);
    }, [props.roadSigns, mapZoom, zoomTier, rigH]);

    const visibleHazards = useMemo(() => {
      if (zoomTier === 'REGION') return [];
      const minX = zoomTier === 'METRO' ? 32 : 82;
      const minY = zoomTier === 'METRO' ? 32 : 38;
      return declutterByZoom(
        props.hazards,
        mapZoom,
        (h) => h,
        minX,
        minY,
        declutteredSigns,
      );
    }, [props.hazards, mapZoom, zoomTier, declutteredSigns]);

    const visibleFuel = useMemo(() => {
      if (zoomTier === 'REGION') return [];
      const minX = zoomTier === 'METRO' ? 32 : zoomTier === 'CORRIDOR' ? 96 : 88;
      const minY = zoomTier === 'METRO' ? 32 : 42;
      return declutterByZoom(
        props.fuelStations,
        mapZoom,
        (f) => f,
        minX,
        minY,
        [...declutteredSigns, ...visibleHazards],
      );
    }, [props.fuelStations, mapZoom, zoomTier, declutteredSigns, visibleHazards]);

    const visibleServices = useMemo(() => {
      if (zoomTier !== 'STREET') return [];
      return declutterByZoom(
        props.services,
        mapZoom,
        (s) => s,
        84,
        38,
        [...declutteredSigns, ...visibleHazards, ...visibleFuel],
      );
    }, [props.services, mapZoom, zoomTier, declutteredSigns, visibleHazards, visibleFuel]);

    const visibleRestaurants = useMemo(() => {
      if (zoomTier !== 'STREET') return [];
      return declutterByZoom(
        props.restaurants,
        mapZoom,
        (r) => r,
        84,
        38,
        [...declutteredSigns, ...visibleHazards, ...visibleFuel, ...visibleServices],
      );
    }, [props.restaurants, mapZoom, zoomTier, declutteredSigns, visibleHazards, visibleFuel, visibleServices]);

    const visibleDeliveries = useMemo(() => {
      if (zoomTier !== 'STREET') return [];
      return declutterByZoom(
        props.deliveries,
        mapZoom,
        (d) => ({ latitude: d.truckEntranceLat, longitude: d.truckEntranceLng }),
        82,
        38,
        [
          ...declutteredSigns,
          ...visibleHazards,
          ...visibleFuel,
          ...visibleServices,
          ...visibleRestaurants,
        ],
      );
    }, [
      props.deliveries,
      mapZoom,
      zoomTier,
      declutteredSigns,
      visibleHazards,
      visibleFuel,
      visibleServices,
      visibleRestaurants,
    ]);

    return (
      <View style={styles.container}>
        <Map
          ref={mapRef}
          style={styles.map}
          mapStyle={mapStyles[props.themeMode]}
          light={{
            anchor: 'viewport',
            color: '#CBC3B3',
            intensity: 0.35,
            position: [1.5, 210, 45],
          }}
          attribution={false}
          logo={false}
          compass={false}
          onPress={handleMapTap}
          onDidFinishLoadingMap={() => {
            mapLoadedRef.current = true;
            setTilesReady(true);
            if (props.followMode) {
              if (centerOnCurrentLocation(350, true)) {
                hasCenteredGpsRef.current = true;
              }
              return;
            }
            if (!hasCenteredGpsRef.current) {
              const movedFromDefault =
                Math.abs(props.currentLocation.latitude - 39.8283) > 0.01 ||
                Math.abs(props.currentLocation.longitude - -98.5795) > 0.01;
              if (movedFromDefault && centerOverviewOnLocation(350)) {
                hasCenteredGpsRef.current = true;
              }
            }
          }}
          onRegionWillChange={(ev) => {
            if (ev.nativeEvent.userInteraction) {
              userGestureActiveRef.current = true;
              userGestureStartedAtRef.current = Date.now();
            }
          }}
          onRegionIsChanging={(ev) => {
            if (ev.nativeEvent.userInteraction) {
              userGestureActiveRef.current = true;
              userGestureStartedAtRef.current = Date.now();
            }
            syncZoomState(ev.nativeEvent.zoom);
          }}
          onRegionDidChange={(ev) => {
            userGestureActiveRef.current = false;
            const c = ev.nativeEvent.center;
            syncZoomState(ev.nativeEvent.zoom);
            if (ev.nativeEvent.userInteraction && props.followMode) {
              const expected = lastFollowCenterRef.current ?? [
                props.currentLocation.longitude,
                props.currentLocation.latitude,
              ];
              const driftDeg = Math.hypot(c[1] - expected[1], c[0] - expected[0]);
              const panThresholdDeg =
                0.0022 * Math.pow(2, Math.max(0, 16 - ev.nativeEvent.zoom));
              if (driftDeg > panThresholdDeg) {
                props.onUserPan?.();
              } else {
                const baseCam = computeFollowCameraTarget({
                  currentLocation: props.currentLocation,
                  heading: props.heading,
                  speedMph: props.speedMph,
                  nextTurnDistanceMiles: props.nextTurnDistanceMiles,
                  hasActiveRoute: props.hasActiveRoute,
                  zoomBias: 0,
                });
                zoomBiasRef.current = Math.max(
                  -7.5,
                  Math.min(3.5, ev.nativeEvent.zoom - baseCam.zoom),
                );
              }
            }
            props.onCenterChange(c[1], c[0], ev.nativeEvent.bearing);
          }}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: [props.currentLocation.longitude, props.currentLocation.latitude],
              zoom: OVERVIEW_ZOOM,
              pitch: 0,
              bearing: props.heading || 0,
            }}
          />

          <Images images={{ 'truck-pointer': pointerIcon }} />

          <Layer
            id="native-3d-buildings"
            type="fill-extrusion"
            source="openmaptiles"
            source-layer="building"
            minzoom={14.85}
            paint={{
              'fill-extrusion-vertical-gradient': true,
              'fill-extrusion-color':
                props.themeMode === 'day'
                  ? [
                      'interpolate',
                      ['linear'],
                      ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
                      6,
                      '#CBC3B3',
                      20,
                      '#E3D6BA',
                      50,
                      '#E3D6BA',
                    ]
                  : [
                      'interpolate',
                      ['linear'],
                      ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
                      6,
                      '#2C2C26',
                      18,
                      '#2C2C26',
                      45,
                      '#2C2C26',
                    ],
              'fill-extrusion-height': [
                'coalesce',
                ['get', 'render_height'],
                ['get', 'height'],
                8.4,
              ],
              'fill-extrusion-base': [
                'coalesce',
                ['get', 'render_min_height'],
                ['get', 'min_height'],
                0,
              ],
              'fill-extrusion-opacity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                14.85,
                0.28,
                15.8,
                0.44,
                17,
                0.56,
              ],
            }}
          />

          <Layer
            id="native-vector-housenumbers"
            type="symbol"
            source="openmaptiles"
            source-layer="housenumber"
            minzoom={15.35}
            layout={{
              'text-font': ['Noto Sans Regular'],
              'text-field': ['get', 'housenumber'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 15.35, 9.5, 16.5, 11.5, 18, 13.5],
              'text-padding': 2,
              'text-allow-overlap': false,
              'text-pitch-alignment': 'viewport',
              'text-rotation-alignment': 'viewport',
              'text-offset': [0, -0.65],
            }}
            paint={{
              'text-color': props.themeMode === 'day' ? '#2C2C26' : '#CBC3B3',
              'text-halo-color': props.themeMode === 'day' ? '#F8F1E3' : '#1A1A16',
              'text-halo-width': 1.6,
              'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.35, 0.6, 16.2, 0.82],
            }}
          />

          {mapZoom >= 13.2 && (
            <GeoJSONSource id="native-radius-src" data={radiusData}>
              <Layer
                id="native-radius-fill"
                type="fill"
                paint={{ 'fill-color': '#FE6C16', 'fill-opacity': 0.015 }}
              />
              <Layer
                id="native-radius-line"
                type="line"
                paint={{
                  'line-color': '#FE6C16',
                  'line-width': 1.2,
                  'line-dasharray': [4, 6],
                  'line-opacity': 0.14,
                }}
              />
            </GeoJSONSource>
          )}

          <GeoJSONSource
            id="native-safety-src"
            data={safetyData}
            onPress={(ev) => {
              const segId = ev.nativeEvent.features?.[0]?.properties?.segmentId;
              if (typeof segId === 'string') {
                props.onSelectSegment(segId);
              }
            }}
          >
            <Layer
              id="native-safety-lines"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': 4,
                'line-opacity': 0.88,
              }}
            />
          </GeoJSONSource>

          <GeoJSONSource id="native-route-src" data={routeData}>
            <Layer
              id="native-route-glow"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#E3D6BA',
                'line-width': 20,
                'line-opacity': 0.25,
                'line-blur': 6,
              }}
            />
            <Layer
              id="native-route-casing"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#1A1A16',
                'line-width': 15,
                'line-opacity': 0.96,
              }}
            />
            <Layer
              id="native-route-core"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#FE6C16',
                'line-width': 9,
                'line-opacity': 1,
              }}
            />
          </GeoJSONSource>

          {props.hasActiveRoute && props.activeTurn?.coordinate && (
            <Marker
              id="native-turn-guide"
              lngLat={[
                props.activeTurn.coordinate.longitude,
                props.activeTurn.coordinate.latitude,
              ]}
            >
              <View style={styles.turnGuideArrowWrap}>
                <Text style={styles.turnGuideArrowText}>
                  {props.activeTurn.arrow}
                </Text>
              </View>
            </Marker>
          )}

          <LayerAnnotation
            id="native-truck-puck-src"
            animated
            animationDuration={700}
            animationEasingFunction={Easing.linear}
            lngLat={[props.currentLocation.longitude, props.currentLocation.latitude]}
          >
              <Layer
                key="chevron"
                id="native-truck-chevron"
                type="symbol"
                layout={{
                  'icon-image': 'truck-pointer',
                  'icon-size': 0.26,
                  'icon-rotate': props.heading || 0,
                  'icon-rotation-alignment': 'map',
                  'icon-pitch-alignment': 'map',
                  'icon-allow-overlap': true,
                  'icon-ignore-placement': true,
                }}
              />
          </LayerAnnotation>

          {props.routePolyline.length > 1 && (
            <Marker
              id="native-route-dest"
              lngLat={[
                props.routePolyline[props.routePolyline.length - 1].longitude,
                props.routePolyline[props.routePolyline.length - 1].latitude,
              ]}
            >
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 14,
                  backgroundColor: '#A73D09',
                  borderWidth: 2,
                  borderColor: '#F8F1E3',
                }}
              >
                <Text style={{ color: '#F8F1E3', fontSize: 12, fontWeight: '900' }}>
                  Destination
                </Text>
              </View>
            </Marker>
          )}

          {visibleFuel.map((f) => (
            <Marker
              key={f.id}
              id={f.id}
              lngLat={[f.longitude, f.latitude]}
              onPress={() => selectMarker(() => props.onSelectFuel(f.id))}
            >
              {zoomTier === 'METRO' ? (
                <View
                  style={[
                    styles.compactDot,
                    {
                      backgroundColor:
                        f.parkingStatus === 'OPEN'
                          ? '#3E613B'
                          : f.parkingStatus === 'FILLING_UP'
                            ? '#A73D09'
                            : '#A83224',
                    },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.pinPill,
                    {
                      backgroundColor:
                        f.parkingStatus === 'OPEN'
                          ? '#3E613B'
                          : f.parkingStatus === 'FILLING_UP'
                            ? '#A73D09'
                            : '#A83224',
                    },
                  ]}
                >
                  <Text style={styles.pinText}>
                    <Icon name="gas-station" size={15} color="#F8F1E3"/>{fuelPinLabel(f).replace('⛽','')}
                  </Text>
                </View>
              )}
            </Marker>
          ))}

          {visibleRestaurants.map((r) => (
            <Marker
              key={r.id}
              id={r.id}
              lngLat={[r.longitude, r.latitude]}
              onPress={() => selectMarker(() => props.onSelectFood(r.id))}
            >
              <View style={[styles.pinPill, { backgroundColor: '#A73D09' }]}>
                <Text style={styles.pinText}>
                  <Icon name="silverware-fork-knife" size={15} color="#F8F1E3"/>{r.driverRating>0 ? ' '+r.driverRating.toFixed(1)+'★' : ''}
                </Text>
              </View>
            </Marker>
          ))}

          {visibleDeliveries.map((d) => (
            <Marker
              key={d.id}
              id={d.id}
              lngLat={[d.truckEntranceLng, d.truckEntranceLat]}
              onPress={() => selectMarker(() => props.onSelectDelivery(d.id))}
            >
              <View style={[styles.pinPill, { backgroundColor: '#A73D09' }]}>
                <Text style={styles.pinText}>Dock · {d.avgWaitMinutes}m</Text>
              </View>
            </Marker>
          ))}

          {visibleServices.map((s) => (
            <Marker
              key={s.id}
              id={s.id}
              lngLat={[s.longitude, s.latitude]}
              onPress={() => selectMarker(() => props.onSelectService(s.id))}
            >
              <View
                style={[
                  styles.pinPill,
                  {
                    backgroundColor:
                      s.tier === 'FREE_BASIC' ? '#3E613B' : s.tier === 'FLEET' ? '#2C2C26' : '#A73D09',
                  },
                ]}
              >
                <Text style={styles.pinText}>
                  {s.tier === 'FREE_BASIC'
                    ? 'Free'
                    : s.tier === 'FLEET'
                      ? 'Fleet'
                      : String(s.priceLabel).split(' ')[0]}
                </Text>
              </View>
            </Marker>
          ))}

          {visibleHazards.map((h) => {
            const isClosed = h.type === 'WEIGH_STATION_CLOSED';
            const isOpen = h.type === 'WEIGH_STATION_OPEN';
            return (
              <Marker
                key={h.id}
                id={h.id}
                lngLat={[h.longitude, h.latitude]}
                onPress={() => selectMarker(() => props.onSelectHazard(h.id))}
              >
                {zoomTier === 'METRO' ? (
                  <View
                    style={[
                      styles.compactDot,
                      { backgroundColor: isClosed ? '#3E613B' : '#A83224' },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.pinPill,
                      { backgroundColor: isClosed ? '#3E613B' : '#A83224' },
                    ]}
                  >
                    <Text style={styles.pinText}>
                      <Icon name={isOpen || isClosed ? 'scale-balance':'alert-outline'} size={16} color="#F8F1E3"/>
                      {isOpen ? ' Open' : isClosed ? ' Closed' : ''}
                    </Text>
                  </View>
                )}
              </Marker>
            );
          })}

          {declutteredSigns.map((sign) => {
            const isLow = sign.kind === 'LOW_CLEARANCE';
            const danger = isLow && sign.heightInches && sign.heightInches <= rigH;
            return (
              <Marker
                key={sign.id}
                id={sign.id}
                lngLat={[sign.longitude, sign.latitude]}
              >
                <View
                  style={[
                    styles.signBadge,
                    {
                      backgroundColor:
                        sign.kind === 'HIGHWAY_SHIELD'
                          ? '#A73D09'
                          : sign.kind === 'WEIGHT_LIMIT'
                            ? '#F8F1E3'
                            : danger
                              ? '#A83224'
                              : '#FFBF32',
                      borderColor:
                        sign.kind === 'LOW_CLEARANCE' ||
                        sign.kind === 'WEIGHT_LIMIT'
                          ? '#1A1A16'
                          : '#F8F1E3',
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        sign.kind === 'HIGHWAY_SHIELD' || danger
                          ? '#F8F1E3'
                          : '#1A1A16',
                      fontSize: 10,
                      fontWeight: '900',
                    }}
                  >
                    {isLow
                      ? `${sign.label}`
                      : sign.kind === 'WEIGHT_LIMIT'
                        ? `WT ${sign.label}`
                        : sign.kind === 'RAIL_CROSSING'
                          ? '✖ RR'
                          : sign.label}
                  </Text>
                </View>
              </Marker>
            );
          })}
        </Map>
      </View>
    );
  },
);

export default NativeMapLibreView;

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  turnGuideArrowWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F8F1E3',
    borderWidth: 2.5,
    borderColor: '#1A1A16',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  turnGuideArrowText: {
    color: '#1A1A16',
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 17,
  },
  pinPill: {
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#F8F1E3',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  compactDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#F8F1E3',
  },
  pinText: {
    color: '#F8F1E3',
    fontSize: 11,
    fontWeight: '900',
  },
  signBadge: {
    borderRadius: 5,
    borderWidth: 1.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
