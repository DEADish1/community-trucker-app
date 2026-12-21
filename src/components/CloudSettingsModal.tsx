import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { isHereRoutingConfigured } from '../services/configService';
import {
  flushPendingSync,
  getPendingSyncBreakdown,
  getPendingSyncCount,
  isFirebaseConfigured,
} from '../services/firebaseService';
import { useAppStore } from '../store/useAppStore';
import { useFleetStore } from '../store/useFleetStore';
import {
  hasFeatureAccess,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { AppTheme } from '../theme/theme';
import { MODAL_TOP_PADDING } from './modalLayout';
import SubscriptionPaywallModal from './SubscriptionPaywallModal';

interface CloudSettingsModalProps {
  visible: boolean;
  theme: AppTheme;
  onSyncUpdate?: (pendingCount: number) => void;
  onOpenFeedback?: () => void;
  onOpenFleetSettings?: () => void;
  onClose: () => void;
}

export default function CloudSettingsModal({
  visible,
  theme,
  onSyncUpdate,
  onOpenFeedback,
  onOpenFleetSettings,
  onClose,
}: CloudSettingsModalProps) {
  const credentials = useAppStore((s) => s.credentials);
  const setCredentials = useAppStore((s) => s.setCredentials);
  const fleet = useFleetStore((s) => s.fleetSettings);
  const updateFleet = useFleetStore((s) => s.updateFleetSettings);
  const fleetDrivers = useFleetStore((s) => s.fleetDrivers);
  const dispatches = useFleetStore((s) => s.dispatches);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canFleet = hasFeatureAccess(subscriptionTier, 'FLEET_MANAGEMENT');

  const [showDevKeys, setShowDevKeys] = useState(false);
  const [showFleetPaywall, setShowFleetPaywall] = useState(false);

  const [hereKey, setHereKey] = useState(credentials.hereApiKey ?? '');
  const [fbApiKey, setFbApiKey] = useState(credentials.firebaseApiKey ?? '');
  const [fbProjectId, setFbProjectId] = useState(credentials.firebaseProjectId ?? '');
  const [fbBucket, setFbBucket] = useState(credentials.firebaseStorageBucket ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setHereKey(credentials.hereApiKey ?? '');
      setFbApiKey(credentials.firebaseApiKey ?? '');
      setFbProjectId(credentials.firebaseProjectId ?? '');
      setFbBucket(credentials.firebaseStorageBucket ?? '');
      setStatusMsg(null);
    }
  }, [visible, credentials]);

  const handleSave = async () => {
    setCredentials({
      hereApiKey: hereKey.trim() || undefined,
      firebaseApiKey: fbApiKey.trim() || undefined,
      firebaseProjectId: fbProjectId.trim() || undefined,
      firebaseStorageBucket: fbBucket.trim() || undefined,
    });
    const flushed = await flushPendingSync();
    const remaining = getPendingSyncCount();
    onSyncUpdate?.(remaining);
    setStatusMsg(
      flushed > 0
        ? `Saved. Flushed ${flushed} queued cloud update(s).`
        : 'Saved API & Cloud Sync credentials.',
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Truck Routing & Cloud Sync
          </Text>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
          >
            <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          persistentScrollbar
          contentContainerStyle={[styles.content, { paddingBottom: 68 }]}
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              CURRENT CONNECTION STATUS
            </Text>
            <Text style={[styles.statusLine, { color: theme.text }]}>
              • HERE Commercial Truck Routing:{' '}
              <Text
                style={{
                  color: isHereRoutingConfigured() ? theme.success : theme.warning,
                  fontWeight: '900',
                }}
              >
                {isHereRoutingConfigured() ? 'ACTIVE' : 'OSRM / Fallbacks'}
              </Text>
            </Text>
            <Text style={[styles.statusLine, { color: theme.text }]}>
              • Firebase Cloud Sync:{' '}
              <Text
                style={{
                  color: isFirebaseConfigured() ? theme.success : theme.warning,
                  fontWeight: '900',
                }}
              >
                {isFirebaseConfigured()
                  ? `CONNECTED (${getPendingSyncCount()} queued)`
                  : `LOCAL QUEUE (${getPendingSyncCount()} pending)`}
              </Text>
            </Text>
            {(() => {
              const bd = getPendingSyncBreakdown();
              if (bd.total === 0) return null;
              return (
                <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textMuted }}>
                  Queued items: {bd.hazards} hazard · {bd.safety} road safety · {bd.fuel} fuel · {bd.reviews} review · {bd.feedback} feedback
                </Text>
              );
            })()}
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: fleet.fleetEnabled && canFleet ? '#6366F1' : theme.border,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: '#818CF8', fontSize: 11, fontWeight: '900' }}>
                  IN-APP FLEET ENGINE
                </Text>
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: '900' }}>
                  🏢 Built-In Fleet Management {!canFleet ? '🔒 FLEET' : ''}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  {fleet.fleetEnabled && canFleet
                    ? `Active${fleet.companyName ? ` · ${fleet.companyName}` : ''} · ${fleetDrivers.length} drivers · ${dispatches.filter((d) => !d.completed).length} open dispatches`
                    : !canFleet
                      ? 'Requires Fleet Pro plan — manage rigs, drivers, speed limits & dispatch routes inside the app'
                      : 'Turn on to manage rigs, drivers, speed limits & dispatch routes completely inside the app'}
                </Text>
              </View>
              <Switch
                value={fleet.fleetEnabled && canFleet}
                onValueChange={(nextEnabled) => {
                  if (nextEnabled && !canFleet) {
                    setShowFleetPaywall(true);
                    return;
                  }
                  updateFleet({ fleetEnabled: nextEnabled });
                }}
                trackColor={{ false: theme.border, true: '#6366F1' }}
                thumbColor="#FFFFFF"
              />
            </View>
            {onOpenFleetSettings && (
              <Pressable
                onPress={() => {
                  onClose();
                  onOpenFleetSettings();
                }}
                style={[styles.saveBtn, { backgroundColor: '#4F46E5', marginTop: 4 }]}
              >
                <Text style={styles.saveBtnText}>
                  🏢 Open In-App Fleet Manager
                </Text>
              </Pressable>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => setShowDevKeys((v) => !v)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  DEVELOPER / EXTERNAL API KEYS (OPTIONAL)
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                  Only needed if linking external HERE Truck API or Firebase
                </Text>
              </View>
              <Text style={{ color: theme.info, fontWeight: '900', fontSize: 14 }}>
                {showDevKeys ? '▲ Hide' : '▼ Configure'}
              </Text>
            </Pressable>

            {showDevKeys && (
              <>
            <View
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.info,
                borderWidth: 1,
                borderRadius: 12,
                padding: 10,
                gap: 4,
                marginTop: 6,
              }}
            >
              <Text style={{ color: theme.info, fontWeight: '900', fontSize: 11 }}>
                QUICK SETUP GUIDE (OPTIONAL UPGRADE)
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 16 }}>
                1. Commercial Truck Weight/Hazmat Routing: create a free key at developer.here.com and paste it below.{'\n'}
                2. Fleet Cross-Device Sync: paste your Firebase Web API key, Project ID, and Storage Bucket below, then tap Save to flush queued updates.
              </Text>
            </View>

            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 8 }]}>
              HERE ROUTING v8 API KEY
            </Text>
            <TextInput
              value={hereKey}
              onChangeText={setHereKey}
              placeholder="Paste HERE API key (or set EXPO_PUBLIC_HERE_API_KEY)"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            />

            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 8 }]}>
              FIREBASE API KEY
            </Text>
            <TextInput
              value={fbApiKey}
              onChangeText={setFbApiKey}
              placeholder="EXPO_PUBLIC_FIREBASE_API_KEY"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            />

            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              FIREBASE PROJECT ID
            </Text>
            <TextInput
              value={fbProjectId}
              onChangeText={setFbProjectId}
              placeholder="e.g., community-trucker-app"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            />

            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              FIREBASE STORAGE BUCKET
            </Text>
            <TextInput
              value={fbBucket}
              onChangeText={setFbBucket}
              placeholder="e.g., community-trucker-app.appspot.com"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            />

            {statusMsg && (
              <Text style={{ color: theme.success, fontWeight: '800', fontSize: 13 }}>
                ✓ {statusMsg}
              </Text>
            )}

            <Pressable
              onPress={() => void handleSave()}
              style={[styles.saveBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.saveBtnText}>Save & Connect Cloud Sync</Text>
            </Pressable>
              </>
            )}
          </View>

          {onOpenFeedback && (
            <Pressable
              onPress={() => {
                onClose();
                onOpenFeedback();
              }}
              style={[
                styles.card,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.info,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: theme.info, fontWeight: '900', fontSize: 15 }}>
                  💬 App Feedback & Bug Report
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  Share feature ideas, route fixes, or report issues
                </Text>
              </View>
              <Text style={{ color: theme.info, fontWeight: '900', fontSize: 16 }}>
                ›
              </Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
      <SubscriptionPaywallModal
        visible={showFleetPaywall}
        lockedFeature="FLEET_MANAGEMENT"
        theme={theme}
        onClose={() => setShowFleetPaywall(false)}
        onUnlocked={() => updateFleet({ fleetEnabled: true })}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: MODAL_TOP_PADDING },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  title: { fontSize: 20, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  closeText: { fontSize: 15, fontWeight: '800' },
  content: { padding: 16, gap: 14 },
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  statusLine: { fontSize: 14, fontWeight: '700' },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
