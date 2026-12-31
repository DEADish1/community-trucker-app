import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useModalTopPadding } from './modalLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DiagnosticCategory,
  DiagnosticSeverity,
  useDiagnosticsStore,
} from '../store/useDiagnosticsStore';
import { AppTheme } from '../theme/theme';

interface DiagnosticsLogsModalProps {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
}

type FilterKey = 'ALL' | 'ERRORS' | 'BRIDGE' | 'ROUTING' | 'TRIP';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'ERRORS', label: 'Errors' },
  { key: 'BRIDGE', label: 'Bridges' },
  { key: 'ROUTING', label: 'Routing' },
  { key: 'TRIP', label: 'Trips' },
];

function severityColor(sev: DiagnosticSeverity, theme: AppTheme): string {
  switch (sev) {
    case 'CRITICAL':
    case 'ERROR':
      return theme.danger;
    case 'WARN':
      return theme.warning;
    case 'INFO':
    default:
      return theme.positive;
  }
}

function matchesFilter(
  category: DiagnosticCategory,
  severity: DiagnosticSeverity,
  filter: FilterKey,
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'ERRORS') return severity === 'ERROR' || severity === 'CRITICAL' || severity === 'WARN';
  return category === filter;
}

export default function DiagnosticsLogsModal({
  visible,
  theme,
  onClose,
}: DiagnosticsLogsModalProps) {
  const logs = useDiagnosticsStore((s) => s.logs);
  const insets = useSafeAreaInsets();
  const modalTopPad = useModalTopPadding();
  const clearLogs = useDiagnosticsStore((s) => s.clearLogs);
  const exportReportText = useDiagnosticsStore((s) => s.exportReportText);
  const [filter, setFilter] = useState<FilterKey>('ALL');

  const counts = useMemo(() => {
    let errors = 0;
    let bridges = 0;
    let routes = 0;
    let trips = 0;
    for (const l of logs) {
      if (l.severity === 'ERROR' || l.severity === 'CRITICAL') errors++;
      if (l.category === 'BRIDGE') bridges++;
      if (l.category === 'ROUTING') routes++;
      if (l.category === 'TRIP') trips++;
    }
    return { errors, bridges, routes, trips };
  }, [logs]);

  const filtered = useMemo(
    () => logs.filter((l) => matchesFilter(l.category, l.severity, filter)),
    [logs, filter],
  );

  const handleShare = async () => {
    const report = exportReportText();
    await Share.share({
      title: 'Community Trucker Diagnostics Report',
      message: report,
    }).catch(() => {});
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg, paddingTop: Math.max(insets.top, modalTopPad) }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Error & Trip Diagnostics
          </Text>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
          >
            <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
          </Pressable>
        </View>

        {/* Summary KPI Strip */}
        <View style={styles.kpiRow}>
          {[
            { label: 'Errors', value: counts.errors, color: theme.danger },
            { label: 'Bridges', value: counts.bridges, color: theme.warning },
            { label: 'Routes', value: counts.routes, color: theme.primary },
            { label: 'Trips', value: counts.trips, color: theme.positive },
          ].map((k) => (
            <View
              key={k.label}
              style={[
                styles.kpiCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.kpiValue, { color: k.color }]}>{k.value}</Text>
              <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>
                {k.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Action buttons */}
        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => void handleShare()}
            style={[styles.actionBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={[styles.actionText, { color: theme.primaryText }]}>
              Export / Share Report
            </Text>
          </Pressable>
          <Pressable
            onPress={clearLogs}
            style={[
              styles.actionBtn,
              { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 },
            ]}
          >
            <Text style={[styles.actionText, { color: theme.text }]}>
              Clear ({logs.length})
            </Text>
          </Pressable>
        </View>

        {/* Category Filters */}
        <View style={styles.filterRow}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.chipActiveBg : theme.chipBg,
                    borderColor: active ? theme.chipActiveBg : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? theme.chipActiveText : theme.text,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={styles.list}>
          {filtered.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No events recorded yet
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                Routing choices, low-bridge detours, API fallbacks, trips, and runtime errors are logged automatically here.
              </Text>
            </View>
          ) : (
            filtered.map((entry) => {
              const color = severityColor(entry.severity, theme);
              const ts = new Date(entry.timestamp).toLocaleString();
              return (
                <View
                  key={entry.id}
                  style={[
                    styles.logCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.logHeader}>
                    <Text style={[styles.badge, { color }]}>
                      {entry.severity} · {entry.category}
                    </Text>
                    <Text style={[styles.time, { color: theme.textMuted }]}>
                      {ts}
                    </Text>
                  </View>
                  <Text style={[styles.event, { color: theme.text }]}>
                    {entry.event}
                  </Text>
                  <Text style={[styles.message, { color: theme.textMuted }]}>
                    {entry.message}
                  </Text>
                  {(entry.truckName || typeof entry.lat === 'number') && (
                    <Text style={[styles.meta, { color: theme.textMuted }]}>
                      {entry.truckName ? `Rig: ${entry.truckName}` : ''}
                      {entry.rigHeightInches
                        ? ` (${Math.floor(entry.rigHeightInches / 12)}'${entry.rigHeightInches % 12}")`
                        : ''}
                      {typeof entry.lat === 'number' && typeof entry.lng === 'number'
                        ? `  ·  ${entry.lat.toFixed(4)}, ${entry.lng.toFixed(4)}`
                        : ''}
                    </Text>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 19, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  closeText: { fontSize: 14, fontWeight: '800' },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  kpiValue: { fontSize: 18, fontWeight: '900' },
  kpiLabel: { fontSize: 11, fontWeight: '700' },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  actionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 13, fontWeight: '800' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  list: { padding: 16, gap: 10 },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
  emptySub: { fontSize: 13, fontWeight: '600', textAlign: 'center', lineHeight: 19 },
  logCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badge: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  time: { fontSize: 11, fontWeight: '600' },
  event: { fontSize: 14, fontWeight: '800' },
  message: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  meta: { fontSize: 11, fontWeight: '600', marginTop: 2 },
});
