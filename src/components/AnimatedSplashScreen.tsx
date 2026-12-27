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

const BG_NATURAL_W = 756;
const BG_NATURAL_H = 1344;
const TRUCK_ASPECT = 716 / 619; // height / width (includes tire shadow + taillight road glow)
const TRUCK_TIRE_ANCHOR = 594 / 716; // tire contact line from top of padded sprite

// Exact right-hand lane centerline waypoints measured from splash-bg-highway.jpg
const ROAD_PATH = [
  { t: 0.0, nx: 0.77, ny: 0.80, scale: 1.0, tilt: '-2.5deg' },
  { t: 0.2, nx: 0.65, ny: 0.75, scale: 0.76, tilt: '-3deg' },
  { t: 0.42, nx: 0.50, ny: 0.70, scale: 0.56, tilt: '0deg' },
  { t: 0.62, nx: 0.55, ny: 0.66, scale: 0.40, tilt: '2.5deg' },
  { t: 0.78, nx: 0.64, ny: 0.64, scale: 0.30, tilt: '1.5deg' },
  { t: 0.9, nx: 0.56, ny: 0.62, scale: 0.22, tilt: '-2deg' },
  { t: 1.0, nx: 0.45, ny: 0.605, scale: 0.16, tilt: '-1deg' },
];

export default function AnimatedSplashScreen() {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.round(Math.min(width * 0.84, height * 0.40, 500));

  // Compute exact rendered bounds of resizeMode="cover" background image
  // so the semi truck stays dead-center in the right-hand lane on both iPhone & iPad.
  const coverScale = Math.max(width / BG_NATURAL_W, height / BG_NATURAL_H);
  const renderedW = BG_NATURAL_W * coverScale;
  const renderedH = BG_NATURAL_H * coverScale;
  const offsetX = (width - renderedW) / 2;
  const verticalBias = width / height > 0.6 ? 0.82 : 0.5;
  const offsetY = (height - renderedH) * verticalBias;

  const toScreenX = (nx: number) => offsetX + nx * renderedW;
  const toScreenY = (ny: number) => offsetY + ny * renderedH;

  const truckAnim = useRef(new Animated.Value(0)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const driveLoop = Animated.loop(
      Animated.timing(truckAnim, {
        toValue: 1,
        duration: 3600,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
    );
    const bounceLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, {
          toValue: -1.5,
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
    driveLoop.start();
    bounceLoop.start();
    return () => {
      driveLoop.stop();
      bounceLoop.stop();
    };
  }, [truckAnim, bounceAnim]);

  const baseTruckW = Math.round(Math.min(width * 0.30, renderedW * 0.26, 196));
  const baseTruckH = Math.round(baseTruckW * TRUCK_ASPECT);

  // Align scaled tire bottom cleanly onto the exact asphalt waypoint (ny)
  const inputRange = ROAD_PATH.map((wp) => wp.t);
  const translateX = truckAnim.interpolate({
    inputRange,
    outputRange: ROAD_PATH.map((wp) => toScreenX(wp.nx) - baseTruckW / 2),
  });
  const translateY = truckAnim.interpolate({
    inputRange,
    outputRange: ROAD_PATH.map(
      (wp) =>
        toScreenY(wp.ny) -
        baseTruckH / 2 -
        baseTruckH * (TRUCK_TIRE_ANCHOR - 0.5) * wp.scale,
    ),
  });
  const scale = truckAnim.interpolate({
    inputRange,
    outputRange: ROAD_PATH.map((wp) => wp.scale),
  });
  const rotate = truckAnim.interpolate({
    inputRange,
    outputRange: ROAD_PATH.map((wp) => wp.tilt),
  });
  const opacity = truckAnim.interpolate({
    inputRange: [0, 0.08, 0.88, 1],
    outputRange: [0, 1, 0.92, 0],
  });

  return (
    <View style={styles.container}>
      {/* Photorealistic curvy S-bend dusk highway */}
      <Image
        source={require('../assets/splash-bg-highway.jpg')}
        style={{
          position: 'absolute',
          left: offsetX,
          top: offsetY,
          width: renderedW,
          height: renderedH,
        }}
        resizeMode="stretch"
      />

      {/* Symmetrical dead-on rear view Class 8 semi truck driving smoothly along the S-bend lane */}
      <Animated.Image
        source={require('../assets/splash-semi-truck.png')}
        resizeMode="contain"
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: baseTruckW,
          height: baseTruckH,
          opacity,
          transform: [
            { translateX },
            { translateY: Animated.add(translateY, bounceAnim) },
            { scale },
            { rotate },
          ],
        }}
      />

      {/* Subtle bottom scrim so KB Software Productions always reads crisply */}
      <View style={styles.bottomScrim} pointerEvents="none" />

      {/* Large Community · Driven Together logo floating in the clean starry sky */}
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
    height: 150,
    backgroundColor: 'rgba(18, 17, 14, 0.45)',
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
