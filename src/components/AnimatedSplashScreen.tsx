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
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

const BG_NATURAL_W = 756;
const BG_NATURAL_H = 1344;

const TWINKLE_STARS = [
  { x: 0.11, y: 0.08, r: 1.6 },
  { x: 0.24, y: 0.15, r: 1.2 },
  { x: 0.37, y: 0.06, r: 1.4 },
  { x: 0.64, y: 0.07, r: 1.5 },
  { x: 0.78, y: 0.13, r: 1.2 },
  { x: 0.89, y: 0.09, r: 1.7 },
  { x: 0.18, y: 0.26, r: 1.1 },
  { x: 0.83, y: 0.24, r: 1.3 },
];

export default function AnimatedSplashScreen() {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.round(Math.min(width * 0.84, height * 0.42, 520));

  // Keep curvy S-bend road beautifully framed on both iPhone and iPad Pro
  const coverScale = Math.max(width / BG_NATURAL_W, height / BG_NATURAL_H);
  const renderedW = BG_NATURAL_W * coverScale;
  const renderedH = BG_NATURAL_H * coverScale;
  const offsetX = (width - renderedW) / 2;
  const verticalBias = width / height > 0.6 ? 0.78 : 0.52;
  const offsetY = (height - renderedH) * verticalBias;

  // Cinematic 3-second choreography (all native-driver where possible for locked 60fps)
  const bgZoom = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const logoFade = useRef(new Animated.Value(0)).current;
  const logoRise = useRef(new Animated.Value(22)).current;
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const ringSpin = useRef(new Animated.Value(0)).current;
  const footerFade = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const twinkleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const composite = Animated.parallel([
      // Slow cinematic Ken Burns push-in across the dusk mountain highway
      Animated.timing(bgZoom, {
        toValue: 1,
        duration: 3000,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      // Warm burnt-orange glow blooms behind the emblem
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0.78,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
      // Staggered logo rise & scale reveal
      Animated.sequence([
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(logoFade, {
            toValue: 1,
            duration: 780,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(logoRise, {
            toValue: 0,
            duration: 860,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(logoScale, {
            toValue: 1,
            duration: 960,
            easing: Easing.out(Easing.back(1.12)),
            useNativeDriver: true,
          }),
        ]),
      ]),
      // Subtle GPS compass ring fades in and slowly rotates
      Animated.sequence([
        Animated.delay(300),
        Animated.timing(ringOpacity, {
          toValue: 0.65,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(ringSpin, {
        toValue: 1,
        duration: 3200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      // Footer fades in cleanly
      Animated.sequence([
        Animated.delay(280),
        Animated.timing(footerFade, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      // Smooth 2.85s progress bar sweep
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: 2850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      // Subtle star shimmer
      Animated.loop(
        Animated.sequence([
          Animated.timing(twinkleAnim, {
            toValue: 1,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(twinkleAnim, {
            toValue: 0,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
    ]);
    composite.start();
    return () => {
      composite.stop();
    };
  }, [
    bgZoom,
    glowAnim,
    logoFade,
    logoRise,
    logoScale,
    ringOpacity,
    ringSpin,
    footerFade,
    progressAnim,
    twinkleAnim,
  ]);

  const bgScale = bgZoom.interpolate({
    inputRange: [0, 1],
    outputRange: [1.0, 1.12],
  });
  const bgTranslateY = bgZoom.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -14],
  });
  const glowScale = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.75, 1.08],
  });
  const ringRotate = ringSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['-22deg', '14deg'],
  });
  const starOpacity = twinkleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.22, 0.78],
  });
  const barWidth = Math.round(Math.min(width * 0.42, 180));
  const barTranslateX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-barWidth, 0],
  });

  const logoTopPad = Math.max(24, Math.round(height * 0.055));
  const ringSize = Math.round(logoSize * 1.08);
  const glowSize = Math.round(logoSize * 1.25);

  return (
    <View style={styles.container}>
      {/* Ken Burns cinematic dusk curvy highway background */}
      <Animated.Image
        source={require('../assets/splash-bg-highway.jpg')}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          left: offsetX,
          top: offsetY,
          width: renderedW,
          height: renderedH,
          transform: [{ scale: bgScale }, { translateY: bgTranslateY }],
        }}
      />

      {/* Subtle twinkling stars in the upper dark sky */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { opacity: starOpacity }]}
      >
        <Svg width={width} height={height}>
          {TWINKLE_STARS.map((s, idx) => (
            <Circle
              key={idx}
              cx={s.x * width}
              cy={s.y * height}
              r={s.r}
              fill="#F8F1E3"
            />
          ))}
        </Svg>
      </Animated.View>

      {/* Subtle bottom scrim so KB Software Productions always reads crisply */}
      <View style={styles.bottomScrim} pointerEvents="none" />

      {/* Center-upper emblem: breathing orange glow + rotating compass arc + logo reveal */}
      <View style={[styles.logoWrap, { paddingTop: logoTopPad }]}>
        <View style={{ width: logoSize, height: logoSize, alignItems: 'center', justifyContent: 'center' }}>
          {/* Breathing warm orange radial glow */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: glowSize,
              height: glowSize,
              opacity: glowAnim,
              transform: [{ scale: glowScale }],
            }}
          >
            <Svg width={glowSize} height={glowSize}>
              <Defs>
                <RadialGradient id="emblemGlow" cx="50%" cy="46%" r="50%">
                  <Stop offset="0" stopColor="#FE6C16" stopOpacity="0.34" />
                  <Stop offset="0.52" stopColor="#A73D09" stopOpacity="0.14" />
                  <Stop offset="1" stopColor="#12110E" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={glowSize} height={glowSize} fill="url(#emblemGlow)" />
            </Svg>
          </Animated.View>

          {/* Rotating subtle GPS compass dial arc */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: ringSize,
              height: ringSize,
              opacity: ringOpacity,
              transform: [{ rotate: ringRotate }],
            }}
          >
            <Svg width={ringSize} height={ringSize} viewBox="0 0 200 200">
              <Circle
                cx={100}
                cy={100}
                r={94}
                stroke="#FE6C16"
                strokeWidth={1.2}
                strokeDasharray="68 28 18 28 42 40"
                strokeLinecap="round"
                fill="none"
                opacity={0.7}
              />
              <Circle
                cx={100}
                cy={100}
                r={86}
                stroke="#CBC3B3"
                strokeWidth={0.75}
                strokeDasharray="2 10"
                fill="none"
                opacity={0.35}
              />
            </Svg>
          </Animated.View>

          {/* Redesigned Community · Driven Together logo */}
          <Animated.Image
            source={require('../assets/community-logo.png')}
            resizeMode="contain"
            style={{
              width: logoSize,
              height: logoSize,
              opacity: logoFade,
              transform: [{ translateY: logoRise }, { scale: logoScale }],
            }}
          />
        </View>
      </View>

      {/* Pinned footer with animated orange progress bar + KB Software Productions */}
      <Animated.View style={[styles.footer, { opacity: footerFade }]}>
        <View style={[styles.progressTrack, { width: barWidth }]}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                width: barWidth,
                transform: [{ translateX: barTranslateX }],
              },
            ]}
          />
        </View>
        <Text style={styles.fromText}>from</Text>
        <Text style={styles.companyText}>KB Software Productions</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#12110E',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 48,
    overflow: 'hidden',
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 170,
    backgroundColor: 'rgba(18, 17, 14, 0.5)',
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
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(203, 195, 179, 0.22)',
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FE6C16',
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
