import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, StatusBar, StyleSheet, Text, View } from 'react-native';
import SubscriptionPaywallModal from './src/components/SubscriptionPaywallModal';
import DeliveryDetailScreen from './src/screens/DeliveryDetailScreen';
import FleetSettingsScreen from './src/screens/FleetSettingsScreen';
import FuelStationFinderScreen from './src/screens/FuelStationFinderScreen';
import MapScreen from './src/screens/MapScreen';
import RestaurantFinderScreen from './src/screens/RestaurantFinderScreen';
import ServicesScreen from './src/screens/ServicesScreen';
import TripLogScreen from './src/screens/TripLogScreen';
import TruckProfileScreen from './src/screens/TruckProfileScreen';
import { useAppStore } from './src/store/useAppStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from './src/store/useSubscriptionStore';
import { getTheme } from './src/theme/theme';

export type ActiveModalScreen =
  | null
  | 'TRUCK_PROFILES'
  | 'FLEET_SETTINGS'
  | 'FUEL_FINDER'
  | 'FOOD_FINDER'
  | 'DELIVERY_FINDER'
  | 'SERVICES_FINDER'
  | 'TRIP_LOG';

const SCREEN_FEATURE_GATES: Partial<Record<Exclude<ActiveModalScreen, null>, PaidFeatureKey>> = {
  FLEET_SETTINGS: 'FLEET_MANAGEMENT',
  FOOD_FINDER: 'COMMERCIAL_TOOLS',
  DELIVERY_FINDER: 'COMMERCIAL_TOOLS',
  TRIP_LOG: 'IFTA_LOG',
};

export default function App() {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const [activeScreen, setActiveScreen] = useState<ActiveModalScreen>(null);
  const [paywallRequest, setPaywallRequest] = useState<{
    feature: PaidFeatureKey;
    targetScreen: ActiveModalScreen;
  } | null>(null);

  const [showSplash, setShowSplash] = useState(true);
  const splashOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => setShowSplash(false));
    }, 1500);
    return () => clearTimeout(timer);
  }, [splashOpacity]);

  const openModalScreen = (screen: Exclude<ActiveModalScreen, null>) => {
    const gate = SCREEN_FEATURE_GATES[screen];
    if (gate && !hasFeatureAccess(subscriptionTier, gate)) {
      setPaywallRequest({ feature: gate, targetScreen: screen });
      return;
    }
    setActiveScreen(screen);
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <StatusBar
        hidden
        barStyle={themeMode === 'night' ? 'light-content' : 'dark-content'}
      />
      <MapScreen
        onOpenTruckProfiles={() => openModalScreen('TRUCK_PROFILES')}
        onOpenFinder={(screen) => openModalScreen(screen)}
      />
      {activeScreen === 'TRUCK_PROFILES' && (
        <TruckProfileScreen
          onClose={() => setActiveScreen(null)}
          onOpenFleetSettings={() => openModalScreen('FLEET_SETTINGS')}
        />
      )}
      {activeScreen === 'FLEET_SETTINGS' && (
        <FleetSettingsScreen onClose={() => setActiveScreen(null)} />
      )}
      {activeScreen === 'FUEL_FINDER' && (
        <FuelStationFinderScreen onClose={() => setActiveScreen(null)} />
      )}
      {activeScreen === 'FOOD_FINDER' && (
        <RestaurantFinderScreen onClose={() => setActiveScreen(null)} />
      )}
      {activeScreen === 'DELIVERY_FINDER' && (
        <DeliveryDetailScreen onClose={() => setActiveScreen(null)} />
      )}
      {activeScreen === 'SERVICES_FINDER' && (
        <ServicesScreen onClose={() => setActiveScreen(null)} />
      )}
      {activeScreen === 'TRIP_LOG' && (
        <TripLogScreen onClose={() => setActiveScreen(null)} />
      )}
      <SubscriptionPaywallModal
        visible={paywallRequest !== null}
        lockedFeature={paywallRequest?.feature}
        theme={theme}
        onClose={() => setPaywallRequest(null)}
        onUnlocked={() => {
          const target = paywallRequest?.targetScreen ?? null;
          setPaywallRequest(null);
          if (target) setActiveScreen(target);
        }}
      />
      {showSplash && (
        <Animated.View
          pointerEvents="none"
          style={[styles.splash, { opacity: splashOpacity }]}
        >
          <View style={styles.splashCenter}>
            <Image
              source={require('./src/assets/community-logo.png')}
              style={styles.splashLogo}
              resizeMode="contain"
            />
          </View>
          <View style={styles.splashFooter}>
            <Text style={styles.splashFrom}>from</Text>
            <Text style={styles.splashCompany}>KB Software</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 56,
    zIndex: 9999,
  },
  splashCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: {
    width: 260,
    height: 260,
  },
  splashFooter: {
    alignItems: 'center',
    gap: 2,
  },
  splashFrom: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  splashCompany: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
});
