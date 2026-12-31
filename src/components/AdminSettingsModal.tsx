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
import {
  getPendingSyncCount,
  resetSyncQueue,
} from '../services/firebaseService';
import { useAuthStore } from '../store/useAuthStore';
import { useFleetStore } from '../store/useFleetStore';
import {
  getFeatureTitle,
  hasFeatureAccess,
  PaidFeatureKey,
  SUBSCRIPTION_PLANS,
  SubscriptionTier,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { AppTheme } from '../theme/theme';
import DriverPage from './DriverPage';
import DiagnosticsLogsModal from './DiagnosticsLogsModal';

interface AdminSettingsModalProps {
  visible: boolean;
  theme: AppTheme;
  onSyncReset?: () => void;
  onClose: () => void;
}

const FEATURE_KEYS: PaidFeatureKey[] = [
  'MULTI_STOP_ROUTING',
  'FLEET_MANAGEMENT',
  'IFTA_LOG',
  'OFFLINE_ZONES',
  'COMMERCIAL_TOOLS',
];

/**
 * Admin Settings & QA Control Panel accessible from Settings.
 * Requires explicit Admin credentials before showing plan switchers or admin controls.
 */
export default function AdminSettingsModal({
  visible,
  theme,
  onSyncReset,
  onClose,
}: AdminSettingsModalProps) {
  const session = useAuthStore((s) => s.session);
  const tempAdminLogins = useAuthStore((s) => s.tempAdminLogins);
  const signInAdminAccount = useAuthStore((s) => s.signInAdminAccount);
  const createTempAdminLogin = useAuthStore((s) => s.createTempAdminLogin);
  const revokeTempAdminLogin = useAuthStore((s) => s.revokeTempAdminLogin);
  const pruneOrCheckAdminSession = useAuthStore((s) => s.pruneOrCheckAdminSession);
  const updateAdminPassword = useAuthStore((s) => s.updateAdminPassword);
  const signOut = useAuthStore((s) => s.signOut);

  const tier = useSubscriptionStore((s) => s.tier);
  const billingCycle = useSubscriptionStore((s) => s.billingCycle);
  const trialActivated = useSubscriptionStore((s) => s.trialActivated);
  const setPlanTier = useSubscriptionStore((s) => s.setPlanTier);
  const setBillingCycle = useSubscriptionStore((s) => s.setBillingCycle);
  const resetSubscription = useSubscriptionStore((s) => s.resetSubscription);

  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const updateFleetSettings = useFleetStore((s) => s.updateFleetSettings);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [currPassInput, setCurrPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [pendingSync, setPendingSync] = useState(0);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const isAdmin = session?.mode === 'ADMIN';
  const isTempSession = session?.mode === 'ADMIN' && Boolean(session.isTempAdmin);
  const tempRemainingHours =
    session?.mode === 'ADMIN' && session.tempExpiresAt
      ? Math.max(0, Math.ceil((session.tempExpiresAt - Date.now()) / (60 * 60 * 1000)))
      : 0;
  const activeTempLogins = tempAdminLogins.filter(
    (t) => !t.revoked && t.expiresAt > Date.now(),
  );

  useEffect(() => {
    if (visible) {
      pruneOrCheckAdminSession();
      setLoginError(null);
      setStatusBanner(null);
      setPassword('');
      setCurrPassInput('');
      setNewPassInput('');
      setPendingSync(getPendingSyncCount());
    }
  }, [visible, pruneOrCheckAdminSession]);

  const handleAdminSignIn = () => {
    setLoginError(null);
    const res = signInAdminAccount({ username, password });
    if (!res.ok) {
      setLoginError(res.error ?? 'Invalid Admin credentials.');
      return;
    }
    setPassword('');
    setUsername('');
  };

  const handleSelectTestTier = (nextTier: SubscriptionTier) => {
    setPlanTier(nextTier);
    setStatusBanner(`Testing tier switched to ${nextTier}.`);
  };

  const handleChangePassword = () => {
    setStatusBanner(null);
    const res = updateAdminPassword({
      currentPassword: currPassInput,
      newPassword: newPassInput,
    });
    if (!res.ok) {
      setStatusBanner(`Error: ${res.error ?? 'Could not update password.'}`);
      return;
    }
    setCurrPassInput('');
    setNewPassInput('');
    setStatusBanner('Admin password updated.');
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <DriverPage theme={theme} title="Admin controls" icon="shield-account-outline" onClose={onClose}>
        {isAdmin && isTempSession && <Text style={{color:theme.link,padding:12}}>Temporary admin session · {tempRemainingHours}h left</Text>}

        <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!isAdmin ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: '#FFBF32' },
              ]}
            >
              <Text style={[styles.eyebrow, { color: theme.link }]}>
                Admin login required
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '600' }}>
                Enter your Admin username and password to access plan switching and testing controls.
              </Text>

              <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                Admin Username
              </Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder="Enter admin username"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                textContentType="none"
                keyboardType="ascii-capable"
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                Admin Password
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter admin password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                textContentType="none"
                onSubmitEditing={handleAdminSignIn}
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                ]}
              />

              {loginError && (
                <Text style={{ color: theme.negative, fontSize: 12, fontWeight: '800' }}>
                  {loginError}
                </Text>
              )}

              <Pressable
                onPress={handleAdminSignIn}
                style={[styles.primaryBtn, { backgroundColor: '#FFBF32' }]}
              >
                <Text style={{ color: '#1A1A16', fontWeight: '900', fontSize: 15 }}>
                  Sign In to Admin Panel
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* Error & Trip Diagnostics */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.primary },
                ]}
              >
                <Text style={[styles.eyebrow, { color: theme.primary }]}>
                  ERROR & TRIP DIAGNOSTICS
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                  Inspect routing engine decisions, low-bridge detours, API fallbacks, trips, and runtime errors.
                </Text>
                <Pressable
                  onPress={() => setShowDiagnostics(true)}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.primary },
                  ]}
                >
                  <Text style={{ color: theme.primaryText, fontSize: 14, fontWeight: '800' }}>
                    Open Error & Trip Logs
                  </Text>
                </Pressable>
              </View>

              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: '#FFBF32' },
                ]}
              >
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  TESTING PLAN SWITCHER (FREE & PAID TIERS)
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                  Switch live between Free, Pro Driver, and Fleet Pro to test paywalls and unlocked workflows while staying signed in as Admin.
                </Text>

                <View style={styles.tierList}>
                  {SUBSCRIPTION_PLANS.map((plan) => {
                    const active = tier === plan.id;
                    const price =
                      billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
                    return (
                      <Pressable
                        key={plan.id}
                        accessibilityLabel={`Select tier ${plan.id}`}
                        onPress={() => handleSelectTestTier(plan.id)}
                        style={[
                          styles.tierOption,
                          {
                            backgroundColor: active ? theme.surfaceElevated : theme.bg,
                            borderColor: active ? plan.badgeColor : theme.border,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: theme.text, fontWeight: '900', fontSize: 14 }}>
                            {plan.name}
                          </Text>
                          <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                            {price} · {plan.tagline}
                          </Text>
                        </View>
                        <Text
                          style={{
                            color: active ? plan.badgeColor : theme.textMuted,
                            fontWeight: '900',
                            fontSize: 13,
                          }}
                        >
                          {active ? '✓ ACTIVE' : 'Select'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.inlineRow}>
                  <Pressable
                    onPress={() =>
                      setBillingCycle(billingCycle === 'MONTHLY' ? 'ANNUAL' : 'MONTHLY')
                    }
                    style={[
                      styles.secondaryBtn,
                      { flex: 1, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
                      Cycle: {billingCycle === 'MONTHLY' ? 'Monthly' : 'Annual'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      resetSubscription();
                      setStatusBanner('Reset to Free tier & trial flag cleared.');
                    }}
                    style={[
                      styles.secondaryBtn,
                      { flex: 1, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  >
                    <Text style={{ color: theme.link, fontWeight: '800', fontSize: 12 }}>
                      Reset Trial ({trialActivated ? 'Used' : 'Unused'})
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* Feature Access Matrix Preview */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.eyebrow, { color: theme.link }]}>
                  LIVE FEATURE ACCESS MATRIX ({tier})
                </Text>
                <View style={styles.matrixRow}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, flex: 1 }}>
                    Single-Stop Routing & All Safety Alerts
                  </Text>
                  <Text style={{ color: theme.positive, fontWeight: '900', fontSize: 12 }}>
                    ✓ FREE
                  </Text>
                </View>
                {FEATURE_KEYS.map((feat) => {
                  const unlocked = hasFeatureAccess(tier, feat);
                  return (
                    <View key={feat} style={styles.matrixRow}>
                      <Text style={{ color: theme.text, fontWeight: '600', fontSize: 12, flex: 1 }}>
                        {getFeatureTitle(feat)}
                      </Text>
                      <Text
                        style={{
                          color: unlocked ? theme.positive : theme.negative,
                          fontWeight: '900',
                          fontSize: 12,
                        }}
                      >
                        {unlocked ? '✓ UNLOCKED' : 'LOCKED'}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {/* Admin QA Controls & Security */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.eyebrow, { color: theme.textMuted }]}>
                  ADMIN QA & SECURITY CONTROLS
                </Text>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14 }}>
                      Fleet Policy Active ({fleetSettings.unitNumber || 'ADMIN-01'})
                    </Text>
                    <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                      Toggle active fleet overlay & governor banner during QA
                    </Text>
                  </View>
                  <Switch
                    value={fleetSettings.fleetEnabled}
                    onValueChange={(fleetEnabled) => updateFleetSettings({ fleetEnabled })}
                    trackColor={{ false: theme.border, true: theme.primary }}
                    thumbColor="#F8F1E3"
                  />
                </View>

                <Pressable
                  onPress={() => {
                    resetSyncQueue();
                    setPendingSync(0);
                    onSyncReset?.();
                    setStatusBanner('Cleared local offline sync queue.');
                  }}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.bg, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
                    Clear Offline Sync Queue ({pendingSync} queued)
                  </Text>
                </Pressable>

                {!isTempSession && (
                  <>
                    <Text style={[styles.fieldLabel, { color: theme.textMuted, marginTop: 6 }]}>
                      Temporary Admin Logins (For Testers)
                    </Text>
                    <View style={styles.inlineRow}>
                      {[
                        { hrs: 1, label: '+ 1 Hour' },
                        { hrs: 24, label: '+ 24 Hours' },
                        { hrs: 168, label: '+ 7 Days' },
                      ].map((dur) => (
                        <Pressable
                          key={dur.hrs}
                          onPress={() => {
                            const created = createTempAdminLogin(dur.hrs);
                            if (created) {
                              setStatusBanner(
                                `Temp Admin issued: ${created.username} / ${created.password} (${dur.hrs}h)`,
                              );
                            }
                          }}
                          style={[
                            styles.secondaryBtn,
                            { flex: 1, backgroundColor: theme.bg, borderColor: theme.info },
                          ]}
                        >
                          <Text style={{ color: theme.link, fontWeight: '800', fontSize: 12 }}>
                            {dur.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {activeTempLogins.map((t) => {
                      const hrsLeft = Math.max(
                        1,
                        Math.ceil((t.expiresAt - Date.now()) / (60 * 60 * 1000)),
                      );
                      return (
                        <View
                          key={t.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: 9,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: theme.border,
                            backgroundColor: theme.bg,
                            gap: 8,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
                              {t.username} · {t.password}
                            </Text>
                            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                              Expires in ~{hrsLeft}h
                            </Text>
                          </View>
                          <Pressable
                            onPress={() => revokeTempAdminLogin(t.id)}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 5,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: theme.danger,
                            }}
                          >
                            <Text style={{ color: theme.negative, fontWeight: '800', fontSize: 11 }}>
                              Revoke
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })}

                    <Text style={[styles.fieldLabel, { color: theme.textMuted, marginTop: 6 }]}>
                      Change Owner Admin Password
                    </Text>
                    <TextInput
                      value={currPassInput}
                      onChangeText={setCurrPassInput}
                      placeholder="Current admin password"
                      placeholderTextColor={theme.textMuted}
                      secureTextEntry
                      style={[
                        styles.input,
                        { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                      ]}
                    />
                    <View style={styles.inlineRow}>
                      <TextInput
                        value={newPassInput}
                        onChangeText={setNewPassInput}
                        placeholder="New password (6+ chars)"
                        placeholderTextColor={theme.textMuted}
                        secureTextEntry
                        style={[
                          styles.input,
                          {
                            flex: 1,
                            color: theme.text,
                            backgroundColor: theme.bg,
                            borderColor: theme.border,
                          },
                        ]}
                      />
                      <Pressable
                        onPress={handleChangePassword}
                        style={[
                          styles.secondaryBtn,
                          { paddingHorizontal: 14, backgroundColor: theme.primary, borderColor: theme.primary },
                        ]}
                      >
                        <Text style={{ color: theme.primaryText, fontWeight: '900', fontSize: 13 }}>
                          Update
                        </Text>
                      </Pressable>
                    </View>
                  </>
                )}

                {statusBanner && (
                  <Text
                    style={{
                      color: statusBanner.startsWith('Error:') ? theme.negative : theme.positive,
                      fontSize: 12,
                      fontWeight: '800',
                    }}
                  >
                    {statusBanner}
                  </Text>
                )}

                <Pressable
                  onPress={() => {
                    signOut();
                    setStatusBanner(null);
                  }}
                  style={[
                    styles.secondaryBtn,
                    { borderColor: theme.danger, backgroundColor: theme.bg, marginTop: 6 },
                  ]}
                >
                  <Text style={{ color: theme.negative, fontWeight: '900', fontSize: 14 }}>
                    Sign out of admin
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </DriverPage>
      <DiagnosticsLogsModal
        visible={showDiagnostics}
        theme={theme}
        onClose={() => setShowDiagnostics(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 34 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  input: { minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  secondaryBtn: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tierList: { gap: 8 },
  tierOption: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
