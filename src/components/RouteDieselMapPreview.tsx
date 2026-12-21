import React, { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  isNativeMapLibreAvailable,
  OPENFREEMAP_STYLE_DAY,
  OPENFREEMAP_STYLE_NIGHT,
} from '../services/nativeMapLibreBridge';
import { AppTheme, ThemeMode } from '../theme/theme';
import { FuelStation, LatLng } from '../types/models';

interface RouteDieselMapPreviewProps {
  origin: LatLng;
  destination: { label: string; coordinate: LatLng };
  polyline: LatLng[];
  stations: FuelStation[];
  addedStationIds: Set<string>;
  themeMode: ThemeMode;
  theme: AppTheme;
  onToggleStation: (station: FuelStation) => void;
}

function computeBounds(points: LatLng[]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
  }
  if (!Number.isFinite(minLng)) {
    return [-72.1, 41.9, -71.9, 42.1];
  }
  // Ensure minimum span so fitBounds doesn't zoom in excessively on single point
  if (maxLng - minLng < 0.02) {
    minLng -= 0.01;
    maxLng += 0.01;
  }
  if (maxLat - minLat < 0.02) {
    minLat -= 0.01;
    maxLat += 0.01;
  }
  return [minLng, minLat, maxLng, maxLat];
}

export default function RouteDieselMapPreview({
  origin,
  destination,
  polyline,
  stations,
  addedStationIds,
  themeMode,
  theme,
  onToggleStation,
}: RouteDieselMapPreviewProps) {
  const cameraRef = useRef<import('@maplibre/maplibre-react-native').CameraRef | null>(null);
  const zoomRef = useRef(9.5);
  const nativeReady = isNativeMapLibreAvailable();

  const lineCoords = useMemo<LatLng[]>(
    () => (polyline.length >= 2 ? polyline : [origin, destination.coordinate]),
    [polyline, origin, destination.coordinate],
  );

  const bounds = useMemo(
    () =>
      computeBounds([
        origin,
        destination.coordinate,
        ...stations.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
        ...lineCoords.filter((_, i) => i % Math.max(1, Math.floor(lineCoords.length / 25)) === 0),
      ]),
    [origin, destination.coordinate, stations, lineCoords],
  );

  const routeGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: lineCoords.map((p) => [p.longitude, p.latitude]),
          },
        },
      ],
    }),
    [lineCoords],
  );

  if (!nativeReady) {
    return (
      <View
        style={[
          styles.fallback,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
        ]}
      >
        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
          Route diesel map requires native MapLibre build
        </Text>
      </View>
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ml = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
  const { Map, Camera, GeoJSONSource, Layer, Marker } = ml;

  return (
    <View style={[styles.wrap, { borderColor: theme.border }]}>
      <Map
        style={styles.map}
        mapStyle={themeMode === 'night' ? OPENFREEMAP_STYLE_NIGHT : OPENFREEMAP_STYLE_DAY}
        attribution={false}
        logo={false}
        compass={false}
        onRegionDidChange={(ev) => {
          zoomRef.current = ev.nativeEvent.zoom;
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            bounds,
            padding: { top: 36, right: 36, bottom: 36, left: 36 },
          }}
        />

        <GeoJSONSource id="diesel-preview-route-src" data={routeGeoJson}>
          <Layer
            id="diesel-preview-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': '#1E3A8A',
              'line-width': 7,
              'line-opacity': 0.85,
            }}
          />
          <Layer
            id="diesel-preview-route-core"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': '#38BDF8',
              'line-width': 4,
            }}
          />
        </GeoJSONSource>

        <Marker id="diesel-preview-origin" lngLat={[origin.longitude, origin.latitude]}>
          <View style={styles.originDot} />
        </Marker>

        <Marker
          id="diesel-preview-dest"
          lngLat={[destination.coordinate.longitude, destination.coordinate.latitude]}
        >
          <View style={styles.destPin}>
            <Text style={styles.pinText}>🏁</Text>
          </View>
        </Marker>

        {stations.map((station, idx) => {
          const added = addedStationIds.has(station.id);
          return (
            <Marker
              key={station.id}
              id={`diesel-preview-${station.id}`}
              lngLat={[station.longitude, station.latitude]}
              onPress={() => onToggleStation(station)}
            >
              <View
                style={[
                  styles.stationPin,
                  {
                    backgroundColor: added ? '#15803D' : '#0F172A',
                    borderColor: added ? '#4ADE80' : '#38BDF8',
                  },
                ]}
              >
                <Text style={styles.stationPinText}>
                  {added ? '✓' : idx + 1} ⛽
                </Text>
              </View>
            </Marker>
          );
        })}
      </Map>

      <View style={styles.hintBadge}>
        <Text style={styles.hintText}>
          Tap a numbered pin on the route to add/remove diesel
        </Text>
      </View>

      <View style={styles.zoomControls}>
        <Pressable
          onPress={() => {
            const next = Math.min(18, zoomRef.current + 1);
            zoomRef.current = next;
            cameraRef.current?.zoomTo(next, { duration: 200 });
          }}
          style={[styles.zoomBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>+</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            const next = Math.max(3, zoomRef.current - 1);
            zoomRef.current = next;
            cameraRef.current?.zoomTo(next, { duration: 200 });
          }}
          style={[styles.zoomBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>−</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 220,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  fallback: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  originDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#22C55E',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  destPin: {
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  stationPin: {
    borderRadius: 10,
    borderWidth: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  stationPinText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  pinText: {
    fontSize: 12,
  },
  hintBadge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  hintText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  zoomControls: {
    position: 'absolute',
    right: 8,
    top: 8,
    gap: 5,
  },
  zoomBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 20,
  },
});
