import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Line,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

const STARS = [
  { x: 0.08, y: 0.07, r: 1.4, a: 0.55 },
  { x: 0.16, y: 0.14, r: 1.1, a: 0.42 },
  { x: 0.24, y: 0.05, r: 1.6, a: 0.65 },
  { x: 0.36, y: 0.11, r: 1.0, a: 0.38 },
  { x: 0.49, y: 0.04, r: 1.3, a: 0.5 },
  { x: 0.61, y: 0.09, r: 1.5, a: 0.6 },
  { x: 0.72, y: 0.05, r: 1.1, a: 0.4 },
  { x: 0.84, y: 0.12, r: 1.7, a: 0.7 },
  { x: 0.91, y: 0.06, r: 1.2, a: 0.45 },
  { x: 0.12, y: 0.23, r: 1.2, a: 0.35 },
  { x: 0.88, y: 0.21, r: 1.4, a: 0.45 },
  { x: 0.79, y: 0.29, r: 1.0, a: 0.35 },
  { x: 0.21, y: 0.31, r: 1.1, a: 0.3 },
];

export default function AnimatedSplashScreen() {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.round(Math.min(width * 0.84, height * 0.40, 500));

  // Road dash scroll progress (0 -> 1 loop)
  const dashAnim = useRef(new Animated.Value(0)).current;
  // Truck drive progress along the road toward the horizon (0 -> 1 loop)
  const truckAnim = useRef(new Animated.Value(0)).current;
  // Gentle suspension bounce while cruising
  const bounceAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const dashLoop = Animated.loop(
      Animated.timing(dashAnim, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const truckLoop = Animated.loop(
      Animated.timing(truckAnim, {
        toValue: 1,
        duration: 3000,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    const bounceLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, {
          toValue: -3,
          duration: 180,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bounceAnim, {
          toValue: 0,
          duration: 180,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    dashLoop.start();
    truckLoop.start();
    bounceLoop.start();
    return () => {
      dashLoop.stop();
      truckLoop.stop();
      bounceLoop.stop();
    };
  }, [dashAnim, truckAnim, bounceAnim]);

  const hzY = height * 0.60;
  const vpX = width / 2;
  const vpY = hzY + 24;
  const roadLen = height - vpY;
  const roadTopHalf = Math.max(12, width * 0.028);
  const roadBotHalf = width * 0.56;

  // Truck cruises smoothly from near bottom road up toward the vanishing point
  const truckY = truckAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [roadLen * 0.62, roadLen * 0.16],
  });
  const truckScale = truckAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1.05, 0.42],
  });
  const truckOpacity = truckAnim.interpolate({
    inputRange: [0, 0.12, 0.85, 1],
    outputRange: [0.25, 1, 0.95, 0.2],
  });

  // Animated dashed center-line markers streaming toward the viewer
  const dashOffsets = [0, 0.25, 0.5, 0.75];

  return (
    <View style={styles.container}>
      {/* Vector night sky, warm amber horizon haze, mountains & perspective highway */}
      <Svg
        width={width}
        height={height}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#12110E" stopOpacity="1" />
            <Stop offset="0.45" stopColor="#1C1813" stopOpacity="1" />
            <Stop offset="0.60" stopColor="#4F2C14" stopOpacity="1" />
            <Stop offset="0.68" stopColor="#1C1914" stopOpacity="1" />
            <Stop offset="1" stopColor="#12110E" stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="horizonGlow" cx="50%" cy="56%" r="48%">
            <Stop offset="0" stopColor="#FE6C16" stopOpacity="0.34" />
            <Stop offset="0.45" stopColor="#A73D09" stopOpacity="0.18" />
            <Stop offset="1" stopColor="#1A1A16" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="bottomScrim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#12110E" stopOpacity="0" />
            <Stop offset="0.65" stopColor="#12110E" stopOpacity="0.82" />
            <Stop offset="1" stopColor="#12110E" stopOpacity="0.98" />
          </LinearGradient>
        </Defs>

        <Rect x={0} y={0} width={width} height={height} fill="url(#skyGrad)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#horizonGlow)" />

        {STARS.map((s, idx) => (
          <Circle
            key={idx}
            cx={s.x * width}
            cy={s.y * height}
            r={s.r}
            fill="#F8F1E3"
            opacity={s.a}
          />
        ))}

        {/* Far mountain ridge */}
        <Polygon
          points={`0,${hzY + 12} ${width * 0.14},${hzY - 36} ${width * 0.28},${hzY - 8} ${width * 0.44},${hzY - 58} ${width * 0.62},${hzY - 16} ${width * 0.78},${hzY - 48} ${width * 0.92},${hzY - 14} ${width},${hzY + 10} ${width},${height} 0,${height}`}
          fill="#221E18"
          opacity={0.96}
        />

        {/* Near mountain ridge */}
        <Polygon
          points={`0,${hzY + 34} ${width * 0.18},${hzY + 2} ${width * 0.36},${hzY + 24} ${width * 0.54},${hzY - 10} ${width * 0.72},${hzY + 22} ${width * 0.88},${hzY} ${width},${hzY + 28} ${width},${height} 0,${height}`}
          fill="#171511"
        />

        {/* Perspective highway road */}
        <Polygon
          points={`${vpX - roadTopHalf},${vpY} ${vpX + roadTopHalf},${vpY} ${vpX + roadBotHalf},${height} ${vpX - roadBotHalf},${height}`}
          fill="#23211C"
        />
        {/* Crisp road shoulder lines */}
        <Line
          x1={vpX - roadTopHalf}
          y1={vpY}
          x2={vpX - roadBotHalf}
          y2={height}
          stroke="#786341"
          strokeWidth={2.5}
          opacity={0.75}
        />
        <Line
          x1={vpX + roadTopHalf}
          y1={vpY}
          x2={vpX + roadBotHalf}
          y2={height}
          stroke="#786341"
          strokeWidth={2.5}
          opacity={0.75}
        />

        {/* Subtle dark scrim behind footer */}
        <Rect
          x={0}
          y={height * 0.79}
          width={width}
          height={height * 0.21}
          fill="url(#bottomScrim)"
        />
      </Svg>

      {/* Animated dashed highway center line streaming toward the viewer */}
      <View
        style={[
          styles.roadOverlay,
          { top: vpY, height: roadLen, left: 0, right: 0 },
        ]}
        pointerEvents="none"
      >
        {dashOffsets.map((offset, idx) => {
          const progress = Animated.modulo(
            Animated.add(dashAnim, offset),
            1,
          );
          const translateY = progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, roadLen * 0.84],
          });
          const scaleY = progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.35, 1.85],
          });
          const scaleX = progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.45, 1.35],
          });
          const opacity = progress.interpolate({
            inputRange: [0, 0.15, 0.72, 1],
            outputRange: [0, 0.85, 0.65, 0],
          });
          return (
            <Animated.View
              key={idx}
              style={[
                styles.roadDash,
                {
                  left: vpX - 3,
                  opacity,
                  transform: [{ translateY }, { scaleX }, { scaleY }],
                },
              ]}
            />
          );
        })}

        {/* Animated semi truck cruising down the highway */}
        <Animated.View
          style={[
            styles.truckWrap,
            {
              left: vpX - 44,
              opacity: truckOpacity,
              transform: [
                { translateY: Animated.add(truckY, bounceAnim) },
                { scale: truckScale },
              ],
            },
          ]}
        >
          <Svg width={88} height={96} viewBox="0 0 88 96">
            {/* Warm headlight beams ahead on the road */}
            <Path
              d="M28 28 L12 0 L76 0 L60 28 Z"
              fill="#FFBF32"
              opacity={0.18}
            />
            {/* Shadow under truck */}
            <Polygon
              points="18,86 70,86 78,94 10,94"
              fill="#000000"
              opacity={0.45}
            />
            {/* Trailer body (rear 3/4 view driving forward into the horizon) */}
            <Rect
              x={20}
              y={18}
              width={48}
              height={54}
              rx={5}
              fill="#F8F1E3"
              stroke="#625D51"
              strokeWidth={2}
            />
            {/* Subtle rear trailer door split & emblem stripe */}
            <Line x1={44} y1={20} x2={44} y2={70} stroke="#CBC3B3" strokeWidth={1.6} />
            <Rect x={22} y={24} width={44} height={6} fill="#FE6C16" opacity={0.9} />
            <Rect x={22} y={32} width={44} height={2.5} fill="#FFBF32" opacity={0.85} />
            {/* Mudflaps & tires */}
            <Rect x={22} y={70} width={11} height={18} rx={3} fill="#1A1A16" stroke="#464137" strokeWidth={1.2} />
            <Rect x={55} y={70} width={11} height={18} rx={3} fill="#1A1A16" stroke="#464137" strokeWidth={1.2} />
            {/* Rear bumper bar */}
            <Rect x={20} y={72} width={48} height={5} rx={1.5} fill="#2C2C26" stroke="#625D51" strokeWidth={1} />
            {/* Glowing amber marker lights on roof */}
            <Circle cx={27} cy={21} r={2} fill="#FFBF32" />
            <Circle cx={38} cy={21} r={1.8} fill="#FFBF32" />
            <Circle cx={44} cy={21} r={1.8} fill="#FFBF32" />
            <Circle cx={50} cy={21} r={1.8} fill="#FFBF32" />
            <Circle cx={61} cy={21} r={2} fill="#FFBF32" />
            {/* Glowing red/orange taillights */}
            <Rect x={23} y={73} width={7} height={3} rx={1} fill="#EF4444" />
            <Rect x={58} y={73} width={7} height={3} rx={1} fill="#EF4444" />
          </Svg>
        </Animated.View>
      </View>

      {/* Redesigned Community Logo positioned high & large in the sky */}
      <View
        style={[
          styles.logoWrap,
          { paddingTop: Math.max(24, Math.round(height * 0.05)) },
        ]}
      >
        <Image
          source={require('../assets/community-logo.png')}
          style={{ width: logoSize, height: logoSize }}
          resizeMode="contain"
        />
      </View>

      {/* Pinned KB Software Productions footer */}
      <View style={styles.footer}>
        <View style={styles.accentBar} />
        <Text style={styles.fromText}>from</Text>
        <Text style={styles.companyText}>KB Software Productions</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1A1A16',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 48,
  },
  roadOverlay: {
    position: 'absolute',
    overflow: 'hidden',
  },
  roadDash: {
    position: 'absolute',
    top: 0,
    width: 6,
    height: 22,
    borderRadius: 3,
    backgroundColor: '#FE6C16',
  },
  truckWrap: {
    position: 'absolute',
    top: 0,
    width: 88,
    height: 96,
    alignItems: 'center',
  },
  logoWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    zIndex: 3,
  },
  footer: {
    alignItems: 'center',
    gap: 3,
    zIndex: 3,
  },
  accentBar: {
    width: 64,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FE6C16',
    marginBottom: 10,
  },
  fromText: {
    color: '#FE6C16',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  companyText: {
    color: '#F8F1E3',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
});
