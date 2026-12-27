import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Circle, G, Path, Line } from 'react-native-svg';
import { AppTheme, palette as p } from '../theme/theme';
import { TruckProfile } from '../types/models';
import { formatInchesToFeetInches } from '../services/roadSignService';
import { RigIllustration } from './RigIllustration';

type Action = () => void;
interface BarProps {
  theme: AppTheme;
  onMenu: Action;
  onSearch: Action;
  onLayers: Action;
  menu: boolean;
  layers: boolean;
  count: number;
  instruction?: string;
  turn?: string;
  distance?: string;
}

export function DriveBar({
  theme,
  onMenu,
  onSearch,
  onLayers,
  menu,
  layers,
  count,
  instruction,
  turn,
  distance,
}: BarProps) {
  return (
    <View
      style={[styles.bar, styles.shadow, { backgroundColor: theme.bg, borderColor: theme.surface }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Main menu"
        onPress={onMenu}
        style={styles.side}
      >
        <Icon name={menu ? 'close' : 'menu'} color={theme.text} size={34} />
      </Pressable>
      <View style={{ height: 28, width: 1, backgroundColor: theme.textMuted }} />
      <Pressable onPress={onSearch} accessibilityRole="button" style={styles.search}>
        {instruction ? (
          <>
            <Text style={{ fontSize: 28, color: theme.link }}>{turn}</Text>
            <View style={{ flex: 1 }}>
              {!!distance && (
                <Text style={{ color: theme.link, fontSize: 16, fontWeight: '900' }}>
                  {distance}
                </Text>
              )}
              <Text
                numberOfLines={2}
                style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}
              >
                {instruction}
              </Text>
            </View>
          </>
        ) : (
          <>
            <Icon name="magnify" color={theme.text} size={30} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.question, { color: theme.text }]}
            >
              Where to?
            </Text>
          </>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Layers, ${count} active`}
        onPress={onLayers}
        style={styles.side}
      >
        <Icon name={layers ? 'close' : 'layers-triple-outline'} color={theme.text} size={30} />
        {!layers && (
          <View style={styles.badge}>
            <Text maxFontSizeMultiplier={1.1} style={styles.count}>
              {count}
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

export function Compass({ bearing, reset }: { bearing: number; reset: Action }) {
  return (
    <Pressable
      onPress={reset}
      accessibilityLabel="Face north"
      accessibilityRole="button"
      style={[styles.compass, styles.shadow]}
    >
      <Svg width={54} height={54} viewBox="0 0 54 54">
        <Circle cx="27" cy="27" r="26" fill={p.charcoal} stroke={p.ivory} strokeWidth="2" />
        {Array.from({ length: 32 }, (_, i) => (
          <Line
            key={i}
            transform={`rotate(${i * 11.25} 27 27)`}
            x1="27"
            x2="27"
            y1="4"
            y2={i % 4 ? 6 : 8}
            stroke={p.linen}
          />
        ))}
        <G rotation={-bearing} origin="27,27">
          <Path d="M27 18L34 36L27 32L20 36Z" fill={p.orange} />
          <Path d="M24 15V8L30 15V8" stroke={p.ivory} strokeWidth="2" fill="none" />
        </G>
      </Svg>
    </Pressable>
  );
}

export function ZoomRail({
  theme,
  compact,
  following,
  zoomIn,
  zoomOut,
  recenter,
}: {
  theme: AppTheme;
  compact: boolean;
  following: boolean;
  zoomIn: Action;
  zoomOut: Action;
  recenter: Action;
}) {
  const panel = [
    styles.shadow,
    styles.rocker,
    { backgroundColor: theme.bg, borderColor: theme.textMuted },
  ];
  return (
    <View style={{ gap: 8, flexDirection: compact ? 'row' : 'column' }}>
      <View style={[...panel, { flexDirection: compact ? 'row' : 'column' }]}>
        <Pressable
          accessibilityLabel="Zoom in"
          accessibilityRole="button"
          onPress={zoomIn}
          style={styles.control}
        >
          <Icon name="plus" size={26} color={theme.text} />
        </Pressable>
        <View
          style={{
            width: compact ? 1 : 28,
            height: compact ? 28 : 1,
            backgroundColor: theme.border,
          }}
        />
        <Pressable
          accessibilityLabel="Zoom out"
          accessibilityRole="button"
          onPress={zoomOut}
          style={styles.control}
        >
          <Icon name="minus" size={26} color={theme.text} />
        </Pressable>
      </View>
      <Pressable
        accessibilityLabel="Follow truck"
        accessibilityRole="button"
        onPress={recenter}
        style={[...panel, styles.control, following && { backgroundColor: p.orange }]}
      >
        <Icon name="crosshairs-gps" size={26} color={following ? p.charcoal : theme.text} />
      </Pressable>
    </View>
  );
}

export function DriveDock({
  speed,
  road,
  mode,
  profile,
  hos,
  low,
  openProfile,
  openHos,
  report,
  openRoad,
  trip,
}: {
  speed: React.ReactNode;
  road: string;
  mode: string;
  profile: TruckProfile | null;
  hos: string;
  low: boolean;
  openProfile: Action;
  openHos: Action;
  report: Action;
  openRoad: Action;
  trip?: { eta: string; distance: string; duration: string; end: Action };
}) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 640 && height < 530;
  const small = width < 380 || (wide && width < 790);
  return (
    <View style={[styles.dock, wide && styles.wide]}>
      <View style={[styles.row, wide && { flex: 1.6 }]}>
        {speed}
        <Pressable
          onPress={openRoad}
          style={[
            styles.road,
            { marginHorizontal: small ? 6 : 12, paddingHorizontal: small ? 6 : 10 },
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={styles.roadLabel}
          >
            {road}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={styles.dot} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={styles.mode}>
              {mode}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={report}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.report,
            { width: small ? 58 : 68, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Icon name="alert-outline" color={p.charcoal} size={32} />
          <Text maxFontSizeMultiplier={1.12} style={styles.reportLabel}>
            Report
          </Text>
        </Pressable>
      </View>
      <View style={wide ? styles.divider : styles.line} />
      <View style={[styles.row, wide && { flex: 1 }]}>
        {trip ? (
          <>
            <Pressable onPress={openRoad} style={{ flex: 1 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.rig}>
                {trip.eta}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.spec}>
                {trip.distance} · {trip.duration}
              </Text>
            </Pressable>
            <Pressable onPress={trip.end} style={styles.end}>
              <Text style={styles.endLabel}>End</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityLabel="Truck profiles"
            onPress={openProfile}
            style={[styles.row, { flex: 1, gap: 9 }]}
          >
            <RigIllustration width={wide ? (small ? 45 : 74) : Math.min(160, width * 0.32)} />
            <View style={{ flex: 1 }}>
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.72}
                numberOfLines={1}
                style={styles.rig}
              >
                {profile?.name.split(' / ')[0] || 'Add truck'}
              </Text>
              <Text adjustsFontSizeToFit numberOfLines={1} style={styles.spec}>
                {profile
                  ? `${formatInchesToFeetInches(profile.heightInches)} · ${profile.weightLbs / 1000}k lbs`
                  : 'Set up profile'}
              </Text>
            </View>
          </Pressable>
        )}
        <View style={[styles.divider, { marginHorizontal: small ? 8 : 12 }]} />
        <Pressable
          onPress={openHos}
          accessibilityLabel={`Hours of service, ${hos} left`}
          style={[styles.row, { gap: 5, maxWidth: '37%' }]}
        >
          {!small && (
            <View>
              <Svg width={36} height={40}>
                <Path
                  d="M2 24 A16 16 0 1 1 34 24"
                  fill="none"
                  stroke={low ? p.amber : p.orange}
                  strokeWidth={4}
                  strokeDasharray="5 2"
                />
              </Svg>
              <Icon
                name="clock-outline"
                color={p.ivory}
                size={25}
                style={{ position: 'absolute', top: 12, left: 6 }}
              />
            </View>
          )}
          <View style={{ flexShrink: 1 }}>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.rig, low && { color: p.amber }]}
            >
              {hos}
            </Text>
            <Text maxFontSizeMultiplier={1.2} style={styles.spec}>
              HOS left
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    shadowColor: p.charcoal,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.32,
    shadowRadius: 5,
    elevation: 6,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
  },
  side: { width: 55, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  search: {
    flex: 1,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 7,
  },
  question: { flexShrink: 1, fontSize: 24, fontWeight: '900', letterSpacing: -0.7 },
  badge: {
    position: 'absolute',
    top: 3,
    right: 4,
    backgroundColor: p.orange,
    borderRadius: 10,
    width: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { color: p.charcoal, fontWeight: '900', fontSize: 12 },
  compass: { alignSelf: 'flex-start', borderRadius: 30, backgroundColor: p.charcoal },
  rocker: { borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dock: { paddingHorizontal: 13, paddingTop: 13, paddingBottom: 10, gap: 11 },
  wide: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { height: StyleSheet.hairlineWidth, backgroundColor: p.linen },
  divider: { width: StyleSheet.hairlineWidth, height: 40, backgroundColor: p.linen },
  road: {
    flex: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: p.linen,
    gap: 3,
  },
  roadLabel: { fontWeight: '900', fontSize: 25, color: p.ivory, letterSpacing: -0.7 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: p.orange },
  mode: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: p.ivory },
  report: {
    height: 64,
    borderRadius: 11,
    backgroundColor: p.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportLabel: { fontSize: 15, fontWeight: '900', color: p.charcoal },
  rig: { fontSize: 18, fontWeight: '900', color: p.ivory, letterSpacing: -0.4 },
  spec: { fontSize: 13, fontWeight: '600', color: p.ivory, marginTop: 2 },
  end: {
    backgroundColor: p.hazard,
    borderRadius: 10,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  endLabel: { fontWeight: '900', fontSize: 16, color: p.ivory },
});
