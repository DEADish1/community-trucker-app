import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import React, { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import AnimatedSplashScreen from './src/components/AnimatedSplashScreen';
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
import { logDiagnostic } from './src/store/useDiagnosticsStore';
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
    logDiagnostic({
      severity: 'INFO',
      category: 'SYSTEM',
      event: 'APP_COLD_LAUNCH',
      message: 'Community Trucker launched from closed state.',
    });
    const errorUtils = (globalThis as { ErrorUtils?: { getGlobalHandler?: () => (e: unknown, isFatal?: boolean) => void; setGlobalHandler?: (h: (e: unknown, isFatal?: boolean) => void) => void } }).ErrorUtils;
    const prevHandler = errorUtils?.getGlobalHandler?.();
    if (errorUtils?.setGlobalHandler) {
      errorUtils.setGlobalHandler((err, isFatal) => {
        logDiagnostic({
          severity: isFatal ? 'CRITICAL' : 'ERROR',
          category: 'SYSTEM',
          event: isFatal ? 'FATAL_JS_ERROR' : 'UNCAUGHT_JS_ERROR',
          message: err instanceof Error ? err.message : String(err),
        });
        prevHandler?.(err, isFatal);
      });
    }
    const timer = setTimeout(() => {
      if (active) setShowSplash(false);
    }, 3000);
    // Check & download any new EAS Update bundle completely inside the app on cold launch
    void checkAndDownloadAppUpdate().then((info) => {
      if (active && info.status === 'READY') {
        setUpdateInfo(info);
      }
    });
    // Lifecycle breadcrumbs so silent iOS background/CarPlay kills show exact state & timestamp
    let lastAppState = AppState.currentState;
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === lastAppState) return;
      lastAppState = nextState;
      logDiagnostic({
        severity: 'INFO',
        category: 'SYSTEM',
        event:
          nextState === 'active'
            ? 'APP_ACTIVE'
            : nextState === 'background'
              ? 'APP_BACKGROUND'
              : 'APP_INACTIVE',
        message: `App transitioned to ${nextState}.`,
      });
    });
    const memSub = AppState.addEventListener('memoryWarning', () => {
      logDiagnostic({
        severity: 'WARN',
        category: 'SYSTEM',
        event: 'APP_MEMORY_WARNING',
        message: 'iOS reported a low-memory warning.',
      });
    });
    return () => {
      active = false;
      clearTimeout(timer);
      appStateSub.remove();
      memSub.remove();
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
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View style={[styles.root, { backgroundColor: theme.bg }]}>
        <StatusBar hidden barStyle={themeMode === 'night' ? 'light-content' : 'dark-content'} />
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
        {activeScreen === 'TRIP_LOG' && <TripLogScreen onClose={() => setActiveScreen(null)} />}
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
        {!showSplash &&
          !activeScreen &&
          !paywallRequest &&
          !hasActiveRoute &&
          updateInfo &&
          updateInfo.status === 'READY' && (
            <Modal
              transparent
              animationType="fade"
              visible
              onRequestClose={() => setUpdateInfo(null)}
            >
              <View style={styles.updateBackdrop}>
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
              </View>
            </Modal>
          )}
        <Modal
          visible={showSplash}
          transparent={false}
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setShowSplash(false)}
        >
          <AnimatedSplashScreen />
        </Modal>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  updateBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
    backgroundColor: 'rgba(26,26,22,0.55)',
  },
  updateBanner: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#1A1A16',
    borderColor: '#FE6C16',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 900,
  },
  updateTitle: {
    color: '#F8F1E3',
    fontSize: 13,
    fontWeight: '900',
  },
  updateSub: {
    color: '#CBC3B3',
    fontSize: 13,
    fontWeight: '600',
  },
  updateBtn: {
    backgroundColor: '#A73D09',
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 9,
  },
  updateBtnText: {
    color: '#F8F1E3',
    fontSize: 12,
    fontWeight: '900',
  },
  updateDismiss: {
    paddingHorizontal: 6,
    minHeight: 44,
    justifyContent: 'center',
  },
  updateDismissText: {
    color: '#CBC3B3',
    fontSize: 12,
    fontWeight: '700',
  },
});
