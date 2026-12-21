import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuthStore } from '../store/useAuthStore';
import { AppTheme } from '../theme/theme';
import { MODAL_TOP_PADDING } from './modalLayout';

type AuthTab = 'USER' | 'FLEET_TRUCK';

interface AccountAuthModalProps {
  visible: boolean;
  initialTab?: AuthTab;
  theme: AppTheme;
  onClose: () => void;
  onSignedIn?: (mode: 'USER' | 'FLEET_TRUCK') => void;
}

/**
 * Supports two independent sign-in paths:
 * 1) Personal Driver User Account (email/handle + password)
 * 2) Direct Fleet Account + Truck Number login (no individual user account needed)
 */
export default function AccountAuthModal({
  visible,
  initialTab = 'USER',
  theme,
  onClose,
  onSignedIn,
}: AccountAuthModalProps) {
  const session = useAuthStore((s) => s.session);
  const registerUserAccount = useAuthStore((s) => s.registerUserAccount);
  const signInUserAccount = useAuthStore((s) => s.signInUserAccount);
  const signInFleetTruck = useAuthStore((s) => s.signInFleetTruck);
  const switchFleetTruckNumber = useAuthStore((s) => s.switchFleetTruckNumber);
  const signOut = useAuthStore((s) => s.signOut);

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [creatingUser, setCreatingUser] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  const [fleetUserIdInput, setFleetUserIdInput] = useState('');
  const [fleetCodeInput, setFleetCodeInput] = useState('');
  const [truckNumberInput, setTruckNumberInput] = useState('');
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [fleetPinInput, setFleetPinInput] = useState('');
  const [newTruckInput, setNewTruckInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      setErrorText(null);
      if (session?.mode === 'FLEET_TRUCK') {
        setNewTruckInput(session.truckNumber);
      }
    }
  }, [visible, initialTab, session]);

  const handleUserSubmit = () => {
    Keyboard.dismiss();
    setErrorText(null);
    if (creatingUser && passwordInput.trim() !== confirmPasswordInput.trim()) {
      setErrorText('Passwords do not match.');
      return;
    }
    const res = creatingUser
      ? registerUserAccount({
          emailOrHandle: emailInput,
          displayName: displayNameInput,
          password: passwordInput,
        })
      : signInUserAccount({
          emailOrHandle: emailInput,
          password: passwordInput,
        });
    if (!res.ok) {
      setErrorText(res.error ?? 'Could not sign in.');
      return;
    }
    setPasswordInput('');
    setConfirmPasswordInput('');
    onSignedIn?.('USER');
    onClose();
  };

  const handleFleetSubmit = () => {
    Keyboard.dismiss();
    setErrorText(null);
    const res = signInFleetTruck({
      userId: fleetUserIdInput,
      fleetCode: fleetCodeInput,
      truckNumber: truckNumberInput,
      pin: fleetPinInput,
      companyName: companyNameInput,
    });
    if (!res.ok) {
      setErrorText(res.error ?? 'Could not sign into Fleet Truck.');
      return;
    }
    setFleetPinInput('');
    onSignedIn?.('FLEET_TRUCK');
    onClose();
  };

  const handleSwitchTruck = () => {
    setErrorText(null);
    const res = switchFleetTruckNumber(newTruckInput);
    if (!res.ok) {
      setErrorText(res.error ?? 'Invalid truck number.');
      return;
    }
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>
              Account & Fleet Sign-In
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
              Sign in as an individual driver or directly by Fleet + Truck #
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
          >
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14 }}>
              Close
            </Text>
          </Pressable>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {session ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.surface,
                  borderColor:
                    session.mode === 'FLEET_TRUCK' ? '#6366F1' : theme.success,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    session.mode === 'ADMIN'
                      ? '#F59E0B'
                      : session.mode === 'FLEET_TRUCK'
                        ? '#818CF8'
                        : theme.success,
                  fontWeight: '900',
                  fontSize: 12,
                  letterSpacing: 0.5,
                }}
              >
                {session.mode === 'ADMIN'
                  ? '👑 SIGNED IN · ADMIN / QA TESTING ACCOUNT'
                  : session.mode === 'FLEET_TRUCK'
                    ? '🚛 SIGNED IN · FLEET TRUCK SESSION (NO USER ACCOUNT)'
                    : '👤 SIGNED IN · PERSONAL USER ACCOUNT'}
              </Text>

              {session.mode === 'ADMIN' ? (
                <>
                  <Text style={[styles.sessionTitle, { color: theme.text }]}>
                    {session.displayName}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '600' }}>
                    Manage testing tiers and Admin settings from Settings → 🛡️ Admin Controls.
                  </Text>
                </>
              ) : session.mode === 'FLEET_TRUCK' ? (
                <>
                  <Text style={[styles.sessionTitle, { color: theme.text }]}>
                    {session.companyName} · Truck #{session.truckNumber}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '600' }}>
                    Fleet Code: {session.fleetCode} · Fleet Pro tools and unit dispatches are active for Truck #{session.truckNumber}.
                  </Text>

                  <Text style={[styles.fieldLabel, { color: theme.textMuted, marginTop: 6 }]}>
                    Slip-Seat / Switch Truck Number
                  </Text>
                  <View style={styles.inlineRow}>
                    <TextInput
                      value={newTruckInput}
                      onChangeText={setNewTruckInput}
                      placeholder="New Truck # (e.g. T-512)"
                      placeholderTextColor={theme.textMuted}
                      autoCapitalize="characters"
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
                      onPress={handleSwitchTruck}
                      style={[styles.inlineBtn, { backgroundColor: '#6366F1' }]}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                        Switch Truck
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text style={[styles.sessionTitle, { color: theme.text }]}>
                    {session.displayName}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '600' }}>
                    Account: {session.emailOrHandle}
                  </Text>
                </>
              )}

              {errorText && (
                <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>
                  {errorText}
                </Text>
              )}

              <Pressable
                onPress={() => {
                  signOut();
                  setErrorText(null);
                }}
                style={[
                  styles.signOutBtn,
                  { borderColor: theme.danger, backgroundColor: theme.bg },
                ]}
              >
                <Text style={{ color: theme.danger, fontWeight: '900', fontSize: 14 }}>
                  Sign Out
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* Account Mode Tabs: User Account vs Fleet + Truck # */}
              <View
                style={[
                  styles.tabBar,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Pressable
                  onPress={() => {
                    setTab('USER');
                    setErrorText(null);
                  }}
                  style={[
                    styles.tabBtn,
                    { backgroundColor: tab === 'USER' ? theme.primary : 'transparent' },
                  ]}
                >
                  <Text
                    style={{
                      color: tab === 'USER' ? '#FFFFFF' : theme.textMuted,
                      fontWeight: '900',
                      fontSize: 13,
                    }}
                  >
                    👤 User Account
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setTab('FLEET_TRUCK');
                    setErrorText(null);
                  }}
                  style={[
                    styles.tabBtn,
                    {
                      backgroundColor: tab === 'FLEET_TRUCK' ? '#6366F1' : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: tab === 'FLEET_TRUCK' ? '#FFFFFF' : theme.textMuted,
                      fontWeight: '900',
                      fontSize: 13,
                    }}
                  >
                    🚛 Fleet + Truck #
                  </Text>
                </Pressable>
              </View>

              {tab === 'USER' ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.tabBar,
                      { backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setCreatingUser(false);
                        setErrorText(null);
                      }}
                      style={[
                        styles.tabBtn,
                        { backgroundColor: !creatingUser ? theme.primary : 'transparent' },
                      ]}
                    >
                      <Text
                        style={{
                          color: !creatingUser ? '#FFFFFF' : theme.textMuted,
                          fontWeight: '900',
                          fontSize: 13,
                        }}
                      >
                        Sign In
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setCreatingUser(true);
                        setErrorText(null);
                      }}
                      style={[
                        styles.tabBtn,
                        { backgroundColor: creatingUser ? theme.success : 'transparent' },
                      ]}
                    >
                      <Text
                        style={{
                          color: creatingUser ? '#FFFFFF' : theme.textMuted,
                          fontWeight: '900',
                          fontSize: 13,
                        }}
                      >
                        Create Account
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    {creatingUser ? 'Create Driver User Account' : 'Driver User Sign-In'}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                    For individual drivers and owner-operators. Single-stop routing and safety features work free; upgrade anytime.
                  </Text>

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Email or Username
                  </Text>
                  <TextInput
                    value={emailInput}
                    onChangeText={setEmailInput}
                    placeholder="driver@example.com or handle"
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

                  {creatingUser && (
                    <>
                      <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                        Driver Display Name
                      </Text>
                      <TextInput
                        value={displayNameInput}
                        onChangeText={setDisplayNameInput}
                        placeholder="e.g. Mike Hauler"
                        placeholderTextColor={theme.textMuted}
                        style={[
                          styles.input,
                          { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                        ]}
                      />
                    </>
                  )}

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Password
                  </Text>
                  <TextInput
                    value={passwordInput}
                    onChangeText={setPasswordInput}
                    placeholder="Minimum 4 characters"
                    placeholderTextColor={theme.textMuted}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    autoComplete="off"
                    textContentType="none"
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  {creatingUser && (
                    <>
                      <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                        Confirm Password
                      </Text>
                      <TextInput
                        value={confirmPasswordInput}
                        onChangeText={setConfirmPasswordInput}
                        placeholder="Re-enter password"
                        placeholderTextColor={theme.textMuted}
                        secureTextEntry
                        autoCapitalize="none"
                        autoCorrect={false}
                        spellCheck={false}
                        autoComplete="off"
                        textContentType="none"
                        style={[
                          styles.input,
                          { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                        ]}
                      />
                    </>
                  )}

                  {errorText && (
                    <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>
                      {errorText}
                    </Text>
                  )}

                  <Pressable
                    onPress={handleUserSubmit}
                    style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {creatingUser ? 'Create Account & Sign In' : 'Sign In as Driver'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      setCreatingUser((v) => !v);
                      setErrorText(null);
                    }}
                    style={styles.switchLink}
                  >
                    <Text style={{ color: theme.info, fontWeight: '800', fontSize: 13 }}>
                      {creatingUser
                        ? 'Already have a driver account? Sign In'
                        : 'New driver? Create a User Account'}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.surface, borderColor: '#6366F1' },
                  ]}
                >
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    Fleet / Testing Sign-In (User ID + Truck #)
                  </Text>
                  <Text style={{ color: '#A5B4FC', fontSize: 12, fontWeight: '700' }}>
                    Testing Mode: enter your User ID and Truck # to join the test fleet (leave Fleet Code &amp; PIN blank). Company-specific codes will replace this after testing.
                  </Text>

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    User ID (For Testing)
                  </Text>
                  <TextInput
                    value={fleetUserIdInput}
                    onChangeText={setFleetUserIdInput}
                    placeholder="e.g. driver101 or your name"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Truck Number (Primary Rig ID)
                  </Text>
                  <TextInput
                    value={truckNumberInput}
                    onChangeText={setTruckNumberInput}
                    placeholder="e.g. T-408 or 104"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="characters"
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Fleet Account Code (Optional during testing)
                  </Text>
                  <TextInput
                    value={fleetCodeInput}
                    onChangeText={setFleetCodeInput}
                    placeholder="Leave blank for TEST-FLEET (or enter company code)"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="characters"
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Company Name (Optional)
                  </Text>
                  <TextInput
                    value={companyNameInput}
                    onChangeText={setCompanyNameInput}
                    placeholder="e.g. Northeast Freight LLC"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                    Fleet PIN (Optional during testing)
                  </Text>
                  <TextInput
                    value={fleetPinInput}
                    onChangeText={setFleetPinInput}
                    placeholder="Fleet PIN (demo for ACME-FLEET: 1234)"
                    placeholderTextColor={theme.textMuted}
                    secureTextEntry
                    style={[
                      styles.input,
                      { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
                    ]}
                  />

                  {errorText && (
                    <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>
                      {errorText}
                    </Text>
                  )}

                  <Pressable
                    onPress={handleFleetSubmit}
                    style={[styles.primaryBtn, { backgroundColor: '#6366F1' }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      🚛 Sign In with Fleet + Truck #
                    </Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>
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
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  title: { fontSize: 21, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 17, fontWeight: '900' },
  sessionTitle: { fontSize: 19, fontWeight: '900' },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
  },
  inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  inlineBtn: {
    paddingHorizontal: 14,
    minHeight: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  switchLink: { alignItems: 'center', paddingVertical: 6 },
  signOutBtn: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
});
