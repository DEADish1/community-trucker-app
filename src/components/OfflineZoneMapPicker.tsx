import React, { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  isNativeMapLibreAvailable,
  OPENFREEMAP_STYLE_DAY,
  OPENFREEMAP_STYLE_NIGHT,
} from '../services/nativeMapLibreBridge';
import { computeZoneFromLine } from '../services/offlineZoneService';
import { AppTheme, ThemeMode } from '../theme/theme';
import { LatLng } from '../types/models';

export type OfflineDrawMode = 'CIRCLE' | 'LINE';

interface OfflineZoneMapPickerProps {
  initialCenter: LatLng;
  drawMode: OfflineDrawMode;
  circleCenter: LatLng;
  radiusMiles: number;
  linePoints: LatLng[];
  themeMode: ThemeMode;
  theme: AppTheme;
  onCircleCenterChange: (coord: LatLng) => void;
  onAddLinePoint: (coord: LatLng) => void;
  onUndoLinePoint: () => void;
  onClearLine: () => void;
}

function buildCircleGeoJson(center: LatLng, radiusMiles: number): GeoJSON.FeatureCollection {
  const steps = 64;
  const km = Math.max(1, radiusMiles) * 1.60934;
  const cosLat = Math.max(0.2, Math.cos((center.latitude * Math.PI) / 180));
  const distX = km / (111.32 * cosLat);
  const distY = km / 110.574;
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([
      center.longitude + distX * Math.cos(theta),
      center.latitude + distY * Math.sin(theta),
    ]);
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

export default function OfflineZoneMapPicker({
  initialCenter,
  drawMode,
  circleCenter,
  radiusMiles,
  linePoints,
  themeMode,
  theme,
  onCircleCenterChange,
  onAddLinePoint,
  onUndoLinePoint,
  onClearLine,
}: OfflineZoneMapPickerProps) {
  const cameraRef = useRef<import('@maplibre/maplibre-react-native').CameraRef | null>(null);
  const zoomRef = useRef(8.5);
  const nativeReady = isNativeMapLibreAvailable();

  const lineSummary = useMemo(
    () => (linePoints.length > 0 ? computeZoneFromLine(linePoints, Math.min(10, Math.max(3, Math.round(radiusMiles / 2)))) : null),
    [linePoints, radiusMiles],
  );

  const previewCircleData = useMemo(() => {
    if (drawMode === 'LINE' && lineSummary) {
      return buildCircleGeoJson(lineSummary.center, lineSummary.radiusMiles);
    }
    return buildCircleGeoJson(circleCenter, radiusMiles);
  }, [drawMode, lineSummary, circleCenter, radiusMiles]);

  const lineData = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    if (linePoints.length >= 2) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: linePoints.map((p) => [p.longitude, p.latitude]),
        },
      });
    }
    for (const p of linePoints) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Point',
          coordinates: [p.longitude, p.latitude],
        },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [linePoints]);

  if (!nativeReady) {
    return (
      <View
        style={[
          styles.fallbackBox,
          { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
        ]}
      >
        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
          Interactive map picker requires native MapLibre build
        </Text>
        <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center' }}>
          Current selection: {circleCenter.latitude.toFixed(3)}, {circleCenter.longitude.toFixed(3)} · {radiusMiles} mi
        </Text>
      </View>
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ml = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
  const { Map, Camera, GeoJSONSource, Layer } = ml;

  return (
    <View style={[styles.mapWrap, { borderColor: theme.border }]}>
      <Map
        style={styles.map}
        mapStyle={themeMode === 'night' ? OPENFREEMAP_STYLE_NIGHT : OPENFREEMAP_STYLE_DAY}
        attribution={false}
        logo={false}
        compass={false}
        onRegionDidChange={(ev) => {
          zoomRef.current = ev.nativeEvent.zoom;
        }}
        onPress={(ev) => {
          const lngLat = ev?.nativeEvent?.lngLat;
          if (!lngLat || lngLat.length < 2) return;
          const coord: LatLng = { latitude: lngLat[1], longitude: lngLat[0] };
          if (drawMode === 'CIRCLE') {
            onCircleCenterChange(coord);
          } else {
            onAddLinePoint(coord);
          }
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: [initialCenter.longitude, initialCenter.latitude],
            zoom: 8.5,
            pitch: 0,
            bearing: 0,
          }}
        />

        <GeoJSONSource id="offline-zone-circle-src" data={previewCircleData}>
          <Layer
            id="offline-zone-circle-fill"
            type="fill"
            paint={{
              'fill-color': drawMode === 'LINE' ? '#22C55E' : '#0EA5E9',
              'fill-opacity': 0.18,
            }}
          />
          <Layer
            id="offline-zone-circle-line"
            type="line"
            paint={{
              'line-color': drawMode === 'LINE' ? '#16A34A' : '#0284C7',
              'line-width': 2.5,
              'line-dasharray': [3, 2],
            }}
          />
        </GeoJSONSource>

        {drawMode === 'LINE' && (
          <GeoJSONSource id="offline-zone-line-src" data={lineData}>
            <Layer
              id="offline-zone-line-core"
              type="line"
              filter={['==', ['geometry-type'], 'LineString']}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#22C55E',
                'line-width': 4,
              }}
            />
            <Layer
              id="offline-zone-line-pts"
              type="circle"
              filter={['==', ['geometry-type'], 'Point']}
              paint={{
                'circle-radius': 6,
                'circle-color': '#FFFFFF',
                'circle-stroke-width': 2.5,
                'circle-stroke-color': '#16A34A',
              }}
            />
          </GeoJSONSource>
        )}
      </Map>

      {/* Hint badge */}
      <View style={styles.hintBadge}>
        <Text style={styles.hintText}>
          {drawMode === 'CIRCLE'
            ? `Tap map to move circle · ${radiusMiles} mi`
            : lineSummary
              ? `Tap to extend line · ${linePoints.length} pts · ${lineSummary.lengthMiles} mi (~${lineSummary.radiusMiles} mi area)`
              : 'Tap points on the map to draw a corridor line'}
        </Text>
      </View>

      {/* Zoom In / Out controls */}
      <View style={styles.zoomControls}>
        <Pressable
          onPress={() => {
            const next = Math.min(18, zoomRef.current + 1);
            zoomRef.current = next;
            cameraRef.current?.zoomTo(next, { duration: 220 });
          }}
          accessibilityLabel="Zoom in offline zone map"
          style={[styles.zoomBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>+</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            const next = Math.max(3, zoomRef.current - 1);
            zoomRef.current = next;
            cameraRef.current?.zoomTo(next, { duration: 220 });
          }}
          accessibilityLabel="Zoom out offline zone map"
          style={[styles.zoomBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>−</Text>
        </Pressable>
      </View>

      {/* Undo / Clear controls for Line mode */}
      {drawMode === 'LINE' && linePoints.length > 0 && (
        <View style={styles.lineActions}>
          <Pressable
            onPress={onUndoLinePoint}
            style={[styles.lineBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800' }}>↩ Undo</Text>
          </Pressable>
          <Pressable
            onPress={onClearLine}
            style={[styles.lineBtn, { backgroundColor: theme.surface, borderColor: theme.danger }]}
          >
            <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>Clear</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mapWrap: {
    height: 290,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  fallbackBox: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  hintBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 60,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  hintText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  zoomControls: {
    position: 'absolute',
    right: 10,
    top: 10,
    gap: 6,
  },
  zoomBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 22,
  },
  lineActions: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    gap: 6,
  },
  lineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1.5,
  },
});
