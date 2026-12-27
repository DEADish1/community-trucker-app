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
const TRUCK_ASPECT = 440 / 900; // height / width

export default function AnimatedSplashScreen() {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.round(Math.min(width * 0.84, height * 0.40, 500));

  // Compute exact rendered bounds of resizeMode="cover" background image
  // so the semi truck stays aligned with the curving asphalt lane on both iPhone & iPad.
  const coverScale = Math.max(width / BG_NATURAL_W, height / BG_NATURAL_H);
  const renderedW = BG_NATURAL_W * coverScale;
  const renderedH = BG_NATURAL_H * coverScale;
  const offsetX = (width - renderedW) / 2;
  // Anchor slightly lower (0.62) on wider screens like iPad so the curvy road is always fully visible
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
        duration: 3400,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    );
    const bounceLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, {
          toValue: -2,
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

  const baseTruckW = Math.round(Math.min(width * 0.44, renderedW * 0.36, 300));
  const baseTruckH = Math.round(baseTruckW * TRUCK_ASPECT);

  // Follow the actual right-hand lane of the curvy S-bend road in splash-bg-highway.jpg
  const translateX = truckAnim.interpolate({
    inputRange: [0, 0.3, 0.65, 1],
    outputRange: [
      toScreenX(0.68) - baseTruckW / 2,
      toScreenX(0.50) - baseTruckW / 2,
      toScreenX(0.61) - baseTruckW / 2,
      toScreenX(0.47) - baseTruckW / 2,
    ],
  });
  const translateY = truckAnim.interpolate({
    inputRange: [0, 0.3, 0.65, 1],
    outputRange: [
      toScreenY(0.80) - baseTruckH * 0.78,
      toScreenY(0.71) - baseTruckH * 0.78,
      toScreenY(0.66) - baseTruckH * 0.78,
      toScreenY(0.61) - baseTruckH * 0.78,
    ],
  });
  const scale = truckAnim.interpolate({
    inputRange: [0, 0.3, 0.65, 1],
    outputRange: [1.0, 0.62, 0.40, 0.22],
  });
  const rotate = truckAnim.interpolate({
    inputRange: [0, 0.3, 0.65, 1],
    outputRange: ['-6deg', '8deg', '-4deg', '6deg'],
  });
  const opacity = truckAnim.interpolate({
    inputRange: [0, 0.1, 0.86, 1],
    outputRange: [0, 1, 0.9, 0],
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

      {/* Realistic Class 8 sleeper semi truck cruising along the S-bend curve */}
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
