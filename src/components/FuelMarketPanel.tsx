import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchRegionalFuelBenchmark, getEiaRegionForCoordinate, RegionalFuelBenchmark } from '../services/fuelPriceService';
import { Grade, postedTime } from '../services/stationPriceService';
import { useFuelMarket } from '../store/useFuelMarket';
import { AppTheme } from '../theme/theme';
import { LatLng } from '../types/models';

export default function FuelMarketPanel({ location, theme }: { location: LatLng; theme: AppTheme }) {
  const { market, loading, retry } = useFuelMarket();
  const [grade, setGrade] = useState<Grade>('gas');
  const [expanded, setExpanded] = useState(false);
  const [regional, setRegional] = useState<RegionalFuelBenchmark | null>(null);
  const region = getEiaRegionForCoordinate(location).code;
  const average = market?.averages[market.state];
  useEffect(() => {
    if (loading || average) return;
    let active = true;
    void fetchRegionalFuelBenchmark(location).then(result => {
      if (active) setRegional(result);
    });
    return () => { active = false; };
  }, [average, loading, region]);

  const fallback = regional?.regionCode === region ? regional : null;
  const rows = (market?.quotes ?? [])
    .flatMap(q => q[grade] ? [{ ...q, ...q[grade] }] : [])
    .sort((a, b) => a.price - b.price);
  const muted = { color: theme.textMuted };
  const heading = { color: theme.text, fontWeight: '800' as const };
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.title, heading]}>
        {average ? average.state + ' average' : fallback ? fallback.regionLabel + ' average' : 'Fuel prices'}
        {'  ·  $/gal'}
      </Text>
      <Text style={[styles.caption, muted]}>
        {average ? 'AAA via Gas Tracker · ' + average.date
          : fallback ? 'EIA weekly · ' + fallback.period
          : loading ? 'Checking prices…' : 'Average unavailable'}
      </Text>
      <View style={styles.grades}>
        {(['gas', 'diesel'] as const).map(key => {
          const selected = grade === key;
          const price = average?.[key] ?? (key === 'gas' ? fallback?.gasAvg : fallback?.dieselAvg);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => { setGrade(key); setExpanded(false); }}
              style={[styles.grade, {
                backgroundColor: selected ? theme.chipActiveBg : theme.surfaceElevated,
                borderColor: selected ? theme.chipActiveBg : theme.border,
              }]}
            >
              <Text style={[styles.caption, { color: selected ? theme.chipActiveText : theme.textMuted }]}>
                {key === 'gas' ? 'Regular gas' : 'Diesel #2'}
              </Text>
              <Text style={[styles.value, { color: selected ? theme.chipActiveText : theme.text }]}>
                {price ? '$' + price.toFixed(3) : '—'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {market && (
        <Text style={[heading, { fontSize: 14 }]}>
          {market.state} station prices · {grade === 'gas' ? 'Regular gas' : 'Diesel #2'}
        </Text>
      )}
      {rows.slice(0, expanded ? rows.length : 3).map(row => (
        <View key={row.id} style={[styles.row, { borderColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={heading}>{row.name}</Text>
            <Text style={[styles.caption, muted]}>{row.city} · {postedTime(row.reportedAt)}</Text>
          </View>
          <Text style={[styles.stationPrice, { color: theme.success }]}>${row.price.toFixed(3)}</Text>
        </View>
      ))}
      {rows.length > 3 && (
        <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} style={styles.action}>
          <Text style={[heading, { color: theme.info }]}>{expanded ? 'Show fewer' : 'Show all ' + rows.length + ' prices'}</Text>
        </Pressable>
      )}
      {rows.length > 0 && <Text style={[styles.caption, muted]}>Fuel Intel by Rootz · Selected stops statewide</Text>}
      {!loading && (!market || market.unavailable || !rows.length) && (
        <Text style={[styles.caption, muted]}>
          {!market || market.unavailable ? 'Some U.S. prices are unavailable.' : 'No recent reports for this grade.'}
        </Text>
      )}
      {!loading && (!market || market.unavailable || !average) && (
        <Pressable accessibilityRole="button" onPress={retry} style={styles.action}>
          <Text style={[heading, { color: theme.info }]}>Retry prices</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 5 },
  title: { fontSize: 17 },
  caption: { fontSize: 12, fontWeight: '600' },
  grades: { flexDirection: 'row', gap: 10, marginVertical: 8 },
  grade: { flex: 1, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1 },
  value: { fontSize: 23, fontWeight: '900', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth },
  stationPrice: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  action: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
});
