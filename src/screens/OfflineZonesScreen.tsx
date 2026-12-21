import React, { useState } from 'react';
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
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import OfflineZoneMapPicker, {
  OfflineDrawMode,
} from '../components/OfflineZoneMapPicker';
import {
  deleteNativeOfflineTilePack,
  isNativeMapLibreAvailable,
} from '../services/nativeMapLibreBridge';
import {
  computeZoneFromLine,
  downloadCustomZone,
} from '../services/offlineZoneService';
import { useAppStore } from '../store/useAppStore';
import { getTheme } from '../theme/theme';
import { LatLng } from '../types/models';

interface OfflineZonesScreenProps {
  currentLocation: LatLng;
  mapCenter: LatLng;
  onClose?: () => void;
}

const RADIUS_OPTIONS = [5, 15, 25, 50];

export default function OfflineZonesScreen({
  currentLocation,
  mapCenter,
  onClose,
}: OfflineZonesScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const destination = useAppStore((s) => s.destination);
  const setDestination = useAppStore((s) => s.setDestination);
  const offlineZones = useAppStore((s) => s.offlineZones);
  const addOfflineZone = useAppStore((s) => s.addOfflineZone);
  const removeOfflineZone = useAppStore((s) => s.removeOfflineZone);

  const [zoneName, setZoneName] = useState('');
  const [drawMode, setDrawMode] = useState<OfflineDrawMode>('CIRCLE');
  const [centerMode, setCenterMode] = useState<'GPS' | 'MAP' | 'DEST' | 'CUSTOM'>('GPS');
  const [customCenter, setCustomCenter] = useState<LatLng>(currentLocation);
  const [linePoints, setLinePoints] = useState<LatLng[]>([]);
  const [radiusMiles, setRadiusMiles] = useState(15);
  const [downloading, setDownloading] = useState(false);
  const [tilePct, setTilePct] = useState<number | null>(null);

  const selectedCircleCenter: LatLng =
    centerMode === 'CUSTOM'
      ? customCenter
      : centerMode === 'GPS'
        ? currentLocation
        : centerMode === 'MAP'
          ? mapCenter
          : (destination?.coordinate ?? mapCenter);

  const lineZone =
    drawMode === 'LINE' && linePoints.length > 0
      ? computeZoneFromLine(linePoints, Math.min(10, Math.max(3, Math.round(radiusMiles / 2))))
      : null;

  const effectiveCenter = lineZone ? lineZone.center : selectedCircleCenter;
  const effectiveRadiusMiles = lineZone ? lineZone.radiusMiles : radiusMiles;

  const handleDownload = async () => {
    setDownloading(true);
    setTilePct(isNativeMapLibreAvailable() ? 0 : null);
    try {
      const defaultName =
        drawMode === 'LINE' && lineZone
          ? `Corridor Line (${lineZone.lengthMiles} mi)`
          : centerMode === 'DEST' && destination
            ? `${destination.label} (${effectiveRadiusMiles} mi)`
            : centerMode === 'CUSTOM'
              ? `Selected Area (${effectiveRadiusMiles} mi)`
              : centerMode === 'MAP'
                ? `Map Area (${effectiveRadiusMiles} mi)`
                : `Current Corridor (${effectiveRadiusMiles} mi)`;

      const zone = await downloadCustomZone({
        name: zoneName.trim() || defaultName,
        center: effectiveCenter,
        radiusMiles: effectiveRadiusMiles,
        onTileProgress: (pct) => setTilePct(pct),
      });
      addOfflineZone(zone);
      setZoneName('');
      setLinePoints([]);
    } finally {
      setDownloading(false);
      setTilePct(null);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Offline Zones
          </Text>
          {onClose && (
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
            </Pressable>
          )}
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          persistentScrollbar
          contentContainerStyle={styles.content}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Create Custom Zone
            </Text>

            <TextInput
              value={zoneName}
              onChangeText={setZoneName}
              placeholder="Zone name (e.g., I-80 Corridor)"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            />

            <Text style={[styles.subLabel, { color: theme.textMuted }]}>
              Draw Mode (Pinch or use + / − to Zoom)
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  { key: 'CIRCLE' as const, label: '⭕ Circle Zone' },
                  { key: 'LINE' as const, label: '〰️ Draw Line / Corridor' },
                ]
              ).map((mode) => {
                const active = drawMode === mode.key;
                return (
                  <Pressable
                    key={mode.key}
                    onPress={() => setDrawMode(mode.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? mode.key === 'LINE'
                            ? '#15803D'
                            : theme.primary
                          : theme.surfaceElevated,
                        borderColor: active
                          ? mode.key === 'LINE'
                            ? '#22C55E'
                            : theme.primary
                          : theme.border,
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
                      {mode.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <OfflineZoneMapPicker
              initialCenter={selectedCircleCenter}
              drawMode={drawMode}
              circleCenter={selectedCircleCenter}
              radiusMiles={radiusMiles}
              linePoints={linePoints}
              themeMode={themeMode}
              theme={theme}
              onCircleCenterChange={(coord) => {
                setCenterMode('CUSTOM');
                setCustomCenter(coord);
              }}
              onAddLinePoint={(coord) => setLinePoints((prev) => [...prev, coord])}
              onUndoLinePoint={() => setLinePoints((prev) => prev.slice(0, -1))}
              onClearLine={() => setLinePoints([])}
            />

            {drawMode === 'CIRCLE' && (
              <>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>
                  Quick Center Point
                </Text>
                <View style={styles.chipRow}>
                  {[
                    { key: 'GPS' as const, label: '📍 My GPS' },
                    { key: 'MAP' as const, label: '🗺️ Map Center' },
                    ...(destination
                      ? [{ key: 'DEST' as const, label: `🎯 ${destination.label}` }]
                      : []),
                  ].map((opt) => {
                    const active = centerMode === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setCenterMode(opt.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? theme.primary
                              : theme.surfaceElevated,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            color: active ? '#FFFFFF' : theme.text,
                            fontWeight: '800',
                            fontSize: 12,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            <Text style={[styles.subLabel, { color: theme.textMuted }]}>
              {drawMode === 'LINE' ? 'Corridor Buffer Width' : 'Radius'}
            </Text>
            <View style={styles.chipRow}>
              {RADIUS_OPTIONS.map((r) => {
                const active = radiusMiles === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setRadiusMiles(r)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.primary
                          : theme.surfaceElevated,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.text,
                        fontWeight: '800',
                        fontSize: 13,
                      }}
                    >
                      {r} mi
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => void handleDownload()}
              disabled={downloading || (drawMode === 'LINE' && linePoints.length < 2)}
              style={[
                styles.downloadBtn,
                {
                  backgroundColor:
                    drawMode === 'LINE' && linePoints.length < 2
                      ? theme.surfaceElevated
                      : theme.success,
                },
              ]}
            >
              {downloading ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  {tilePct !== null && (
                    <Text style={styles.downloadBtnText}>
                      Caching Map Tiles ({tilePct}%)
                    </Text>
                  )}
                </View>
              ) : (
                <Text style={styles.downloadBtnText}>
                  {drawMode === 'LINE' && linePoints.length < 2
                    ? 'Tap 2+ points on map to draw line'
                    : isNativeMapLibreAvailable()
                      ? `⬇️ Download Tiles + Data (${effectiveRadiusMiles} mi)`
                      : `⬇️ Download Zone (${effectiveRadiusMiles} mi)`}
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
            Downloaded Zones ({offlineZones.length})
          </Text>

          {offlineZones.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No offline zones downloaded yet. Download a zone above to cache
              clearances, speed limits, and highway signs for dead-zone driving.
            </Text>
          ) : (
            offlineZones.map((zone) => (
              <View
                key={zone.id}
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={styles.zoneHeader}>
                  <Text style={[styles.zoneName, { color: theme.text }]}>
                    📥 {zone.name}
                  </Text>
                  <Text style={[styles.zoneSize, { color: theme.info }]}>
                    {zone.sizeMbEstimate} MB
                  </Text>
                </View>
                <Text style={[styles.zoneMeta, { color: theme.textMuted }]}>
                  {zone.radiusMiles} mi radius · {zone.signCount} signs ·{' '}
                  {(zone.fuelStations?.length ?? 0) + (zone.services?.length ?? 0)} POIs ·{' '}
                  {zone.offlineTilesReady ? 'Map Tiles ✓' : 'Signs/POIs Only'} ·{' '}
                  {zone.center.latitude.toFixed(3)}, {zone.center.longitude.toFixed(3)}
                </Text>
                <View style={styles.zoneActions}>
                  <Pressable
                    onPress={() => {
                      setDestination({ label: zone.name, coordinate: zone.center });
                      onClose?.();
                    }}
                    style={[styles.smallBtn, { borderColor: theme.primary }]}
                  >
                    <Text style={[styles.smallBtnText, { color: theme.primary }]}>
                      Route Here
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void deleteNativeOfflineTilePack(zone.offlinePackId);
                      removeOfflineZone(zone.id);
                    }}
                    style={[styles.smallBtn, { borderColor: theme.danger }]}
                  >
                    <Text style={[styles.smallBtnText, { color: theme.danger }]}>
                      Delete
                    </Text>
                  </Pressable>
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
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  title: { fontSize: 21, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  closeText: { fontSize: 15, fontWeight: '800' },
  content: { padding: 16, gap: 14 },
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    maxWidth: '48%',
  },
  downloadBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  downloadBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 20,
  },
  zoneHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  zoneName: { fontSize: 16, fontWeight: '800', flex: 1 },
  zoneSize: { fontSize: 13, fontWeight: '900' },
  zoneMeta: { fontSize: 12, fontWeight: '600' },
  zoneActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  smallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  smallBtnText: { fontSize: 13, fontWeight: '800' },
});
