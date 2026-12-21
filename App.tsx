import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import SubscriptionPaywallModal from './src/components/SubscriptionPaywallModal';
import {
  applyDownloadedUpdate,
  AppUpdateResult,
  checkAndDownloadAppUpdate,
} from './src/services/updateService';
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
  FLEET_SETTINGS: 'COMMERCIAL_TOOLS',
  FOOD_FINDER: 'COMMERCIAL_TOOLS',
  DELIVERY_FINDER: 'COMMERCIAL_TOOLS',
  TRIP_LOG: 'IFTA_LOG',
};

export default function App() {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const destination = useAppStore((s) => s.destination);
  const routeStops = useAppStore((s) => s.routeStops);
  const hasActiveRoute = destination !== null || routeStops.length > 0;
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const [activeScreen, setActiveScreen] = useState<ActiveModalScreen>(null);
  const [paywallRequest, setPaywallRequest] = useState<{
    feature: PaidFeatureKey;
    targetScreen: ActiveModalScreen;
  } | null>(null);

  const [showSplash, setShowSplash] = useState(true);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateResult | null>(null);
  const [isRestartingUpdate, setIsRestartingUpdate] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) setShowSplash(false);
    }, 3000);
    // Check & download any new EAS Update bundle completely inside the app on cold launch
    void checkAndDownloadAppUpdate().then((info) => {
      if (active && info.status === 'READY') {
        setUpdateInfo(info);
      }
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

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
      {!showSplash && !hasActiveRoute && updateInfo && updateInfo.status === 'READY' && (
        <View style={styles.updateBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.updateTitle}>Update Ready</Text>
            <Text style={styles.updateSub}>
              The latest update has been downloaded. Restart now to apply it.
            </Text>
          </View>
          <Pressable
            disabled={isRestartingUpdate}
            onPress={() => {
              if (hasActiveRoute) return;
              setIsRestartingUpdate(true);
              void applyDownloadedUpdate().then((ok) => {
                if (!ok) setIsRestartingUpdate(false);
              });
            }}
            style={[styles.updateBtn, isRestartingUpdate && { opacity: 0.7 }]}
          >
            <Text style={styles.updateBtnText}>
              {isRestartingUpdate ? 'Restarting…' : 'Restart'}
            </Text>
          </Pressable>
          <Pressable
            disabled={isRestartingUpdate}
            onPress={() => setUpdateInfo(null)}
            style={styles.updateDismiss}
          >
            <Text style={styles.updateDismissText}>Later</Text>
          </Pressable>
        </View>
      )}
      <Modal
        visible={showSplash}
        transparent={false}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowSplash(false)}
      >
        <View style={styles.splash}>
          <View style={styles.splashCenter}>
            <Image
              source={require('./src/assets/community-logo.png')}
              style={styles.splashLogo}
              resizeMode="contain"
            />
          </View>
          <View style={styles.splashFooter}>
            <Text style={styles.splashFrom}>from</Text>
            <Text style={styles.splashCompany}>KB Software Productions</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 56,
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
  updateBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 28,
    backgroundColor: '#0F172A',
    borderColor: '#38BDF8',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 900,
  },
  updateTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '900',
  },
  updateSub: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  updateBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  updateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  updateDismiss: {
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  updateDismissText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
});
