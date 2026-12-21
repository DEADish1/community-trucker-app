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
import {
  HosRuleSet,
  HosSettings,
  useAppStore,
} from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { DutyStatus } from '../types/models';
import { MODAL_TOP_PADDING } from './modalLayout';

interface HosSettingsModalProps {
  visible: boolean;
  theme: AppTheme;
  onClose: () => void;
}

type RuleCategory = 'ALL' | 'FEDERAL' | 'STATE' | 'CANADA';

const RULE_PRESETS: {
  key: HosRuleSet;
  category: Exclude<RuleCategory, 'ALL'> | 'CUSTOM';
  code: string;
  label: string;
  sub: string;
  patch: Partial<HosSettings>;
}[] = [
  {
    key: 'US_70_8',
    category: 'FEDERAL',
    code: '49 CFR § 395.3(b)(2)',
    label: 'Federal Property · 70hr / 8-Day',
    sub: '11h drive · 14h shift · 8h/30m break · 70h/8d',
    patch: {
      ruleSet: 'US_70_8',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'US_60_7',
    category: 'FEDERAL',
    code: '49 CFR § 395.3(b)(1)',
    label: 'Federal Property · 60hr / 7-Day',
    sub: '11h drive · 14h shift · 8h/30m break · 60h/7d',
    patch: {
      ruleSet: 'US_60_7',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 60 * 60,
    },
  },
  {
    key: 'PASSENGER_10',
    category: 'FEDERAL',
    code: '49 CFR § 395.5(a)',
    label: 'Federal Passenger · 10hr / 15hr',
    sub: '10h drive · 15h on-duty · 70h/8d (no 30m break req.)',
    patch: {
      ruleSet: 'PASSENGER_10',
      dailyDriveLimitMinutes: 10 * 60,
      breakIntervalMinutes: 10 * 60,
      shiftWindowMinutes: 15 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'US_SHORTHAUL',
    category: 'FEDERAL',
    code: '49 CFR § 395.1(e)(1)',
    label: 'Federal Short-Haul (150 Air-Mi)',
    sub: '11h drive · 14h shift · Same work reporting location',
    patch: {
      ruleSet: 'US_SHORTHAUL',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 14 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'US_OILFIELD',
    category: 'FEDERAL',
    code: '49 CFR § 395.1(d)',
    label: 'Federal Oilfield (24-Hr Restart)',
    sub: '11h drive · 14h shift · Wait time excluded · 70h/8d',
    patch: {
      ruleSet: 'US_OILFIELD',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'US_AG_EXEMPT',
    category: 'FEDERAL',
    code: '49 CFR § 395.1(k)',
    label: 'Federal Agricultural (150 Air-Mi)',
    sub: 'Planting/harvest ag exemption · 11h base outside zone',
    patch: {
      ruleSet: 'US_AG_EXEMPT',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'CA_INTRASTATE',
    category: 'STATE',
    code: 'CA · 13 CCR § 1212.5',
    label: 'California Intrastate',
    sub: '12h drive · 16h shift · 80h/8d (10h off-duty)',
    patch: {
      ruleSet: 'CA_INTRASTATE',
      dailyDriveLimitMinutes: 12 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 16 * 60,
      cycleLimitMinutes: 80 * 60,
    },
  },
  {
    key: 'TX_INTRASTATE',
    category: 'STATE',
    code: 'TX · 37 TAC § 4.12',
    label: 'Texas Intrastate',
    sub: '12h drive · 15h shift · 70h/7d (8h off-duty)',
    patch: {
      ruleSet: 'TX_INTRASTATE',
      dailyDriveLimitMinutes: 12 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 15 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'FL_INTRASTATE',
    category: 'STATE',
    code: 'FL · FS § 316.302',
    label: 'Florida Intrastate',
    sub: '12h drive · 16h shift · 70h/7d (10h off-duty)',
    patch: {
      ruleSet: 'FL_INTRASTATE',
      dailyDriveLimitMinutes: 12 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 16 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'AK_INTRASTATE',
    category: 'STATE',
    code: 'AK · 49 CFR § 395.1(h)',
    label: 'Alaska Intrastate',
    sub: '15h drive · 20h shift · 70h/7d (or 80h/8d)',
    patch: {
      ruleSet: 'AK_INTRASTATE',
      dailyDriveLimitMinutes: 15 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 20 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'WA_INTRASTATE',
    category: 'STATE',
    code: 'WA · WAC 480-30 / 446-65',
    label: 'Washington Intrastate',
    sub: '11h drive · 14h shift · 60h/7d',
    patch: {
      ruleSet: 'WA_INTRASTATE',
      dailyDriveLimitMinutes: 11 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 60 * 60,
    },
  },
  {
    key: 'CA_70_7',
    category: 'CANADA',
    code: 'SOR/2005-313 § 26',
    label: 'Canada Cycle 1 (South of 60°N)',
    sub: '13h drive · 14h on-duty · 70h/7d',
    patch: {
      ruleSet: 'CA_70_7',
      dailyDriveLimitMinutes: 13 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 70 * 60,
    },
  },
  {
    key: 'CA_120_14',
    category: 'CANADA',
    code: 'SOR/2005-313 § 27',
    label: 'Canada Cycle 2 (South of 60°N)',
    sub: '13h drive · 14h on-duty · 120h/14d',
    patch: {
      ruleSet: 'CA_120_14',
      dailyDriveLimitMinutes: 13 * 60,
      breakIntervalMinutes: 8 * 60,
      shiftWindowMinutes: 14 * 60,
      cycleLimitMinutes: 120 * 60,
    },
  },
  {
    key: 'CUSTOM',
    category: 'CUSTOM',
    code: 'Manual',
    label: 'Custom Rules / Carrier Override',
    sub: 'Set your own drive, break & cycle limits below',
    patch: { ruleSet: 'CUSTOM' },
  },
];

const DUTY_OPTIONS: { key: DutyStatus; label: string }[] = [
  { key: 'DRIVING', label: '⏱️ Driving' },
  { key: 'ON_DUTY', label: '📋 On Duty' },
  { key: 'SLEEPER', label: '🛏️ Sleeper' },
  { key: 'OFF_DUTY', label: '☕ Off Duty' },
];

const LOW_DRIVE_OPTIONS = [30, 45, 60, 90, 120];
const LOW_BREAK_OPTIONS = [15, 30, 45, 60];

export default function HosSettingsModal({
  visible,
  theme,
  onClose,
}: HosSettingsModalProps) {
  const hosSettings = useAppStore((s) => s.hosSettings);
  const hosRemainingMinutes = useAppStore((s) => s.hosRemainingMinutes);
  const breakDueMinutesRemaining = useAppStore((s) => s.breakDueMinutesRemaining);
  const dutyStatus = useAppStore((s) => s.dutyStatus);
  const setDutyStatus = useAppStore((s) => s.setDutyStatus);
  const updateHosSettings = useAppStore((s) => s.updateHosSettings);
  const setHosClocks = useAppStore((s) => s.setHosClocks);
  const takeThirtyMinBreak = useAppStore((s) => s.takeThirtyMinBreak);
  const resetHosShift = useAppStore((s) => s.resetHosShift);

  const [ruleSet, setRuleSet] = useState<HosRuleSet>(hosSettings.ruleSet);
  const [ruleFilter, setRuleFilter] = useState<RuleCategory>('ALL');
  const [driveLimitHrs, setDriveLimitHrs] = useState('');
  const [breakIntervalHrs, setBreakIntervalHrs] = useState('');
  const [driveHrs, setDriveHrs] = useState('');
  const [driveMins, setDriveMins] = useState('');
  const [breakHrs, setBreakHrs] = useState('');
  const [breakMins, setBreakMins] = useState('');
  const [cycleHrs, setCycleHrs] = useState('');
  const [lowDriveAlert, setLowDriveAlert] = useState(hosSettings.lowDriveAlertMinutes);
  const [lowBreakAlert, setLowBreakAlert] = useState(hosSettings.lowBreakAlertMinutes);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setRuleSet(hosSettings.ruleSet);
    setDriveLimitHrs(String(Math.round((hosSettings.dailyDriveLimitMinutes / 60) * 10) / 10));
    setBreakIntervalHrs(String(Math.round((hosSettings.breakIntervalMinutes / 60) * 10) / 10));
    setDriveHrs(String(Math.floor(hosRemainingMinutes / 60)));
    setDriveMins(String(hosRemainingMinutes % 60));
    setBreakHrs(String(Math.floor(breakDueMinutesRemaining / 60)));
    setBreakMins(String(breakDueMinutesRemaining % 60));
    setCycleHrs(String(Math.round((hosSettings.cycleRemainingMinutes / 60) * 10) / 10));
    setLowDriveAlert(hosSettings.lowDriveAlertMinutes);
    setLowBreakAlert(hosSettings.lowBreakAlertMinutes);
    setNotice(null);
  }, [visible, hosSettings, hosRemainingMinutes, breakDueMinutesRemaining]);

  const applyPreset = (preset: (typeof RULE_PRESETS)[number]) => {
    setRuleSet(preset.key);
    if (preset.patch.dailyDriveLimitMinutes) {
      setDriveLimitHrs(String(preset.patch.dailyDriveLimitMinutes / 60));
    }
    if (preset.patch.breakIntervalMinutes) {
      setBreakIntervalHrs(String(preset.patch.breakIntervalMinutes / 60));
    }
    setNotice(null);
  };

  const handleSave = () => {
    Keyboard.dismiss();
    const dLimitMin = Math.max(60, Math.round((parseFloat(driveLimitHrs) || 11) * 60));
    const bIntervalMin = Math.max(60, Math.round((parseFloat(breakIntervalHrs) || 8) * 60));
    const dMin =
      Math.max(0, parseInt(driveHrs, 10) || 0) * 60 +
      Math.max(0, Math.min(59, parseInt(driveMins, 10) || 0));
    const bMin =
      Math.max(0, parseInt(breakHrs, 10) || 0) * 60 +
      Math.max(0, Math.min(59, parseInt(breakMins, 10) || 0));
    const cMin = Math.max(0, Math.round((parseFloat(cycleHrs) || 0) * 60));

    updateHosSettings({
      ruleSet,
      dailyDriveLimitMinutes: dLimitMin,
      breakIntervalMinutes: bIntervalMin,
      lowDriveAlertMinutes: lowDriveAlert,
      lowBreakAlertMinutes: lowBreakAlert,
      cycleRemainingMinutes: cMin,
    });
    setHosClocks({
      driveMinutes: dMin,
      breakMinutes: bMin,
      cycleMinutes: cMin,
    });
    setNotice('HOS settings & clocks saved.');
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>HOS Settings & Clocks</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={onClose}
              style={[styles.headerBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.headerBtnText, { color: theme.text }]}>Done</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              style={[styles.headerBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={[styles.headerBtnText, { color: theme.primaryText }]}>Save</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          {notice && (
            <View style={[styles.card, { backgroundColor: '#052E16', borderColor: '#22C55E' }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                ✓ {notice}
              </Text>
            </View>
          )}

          {/* Duty Status */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Current Duty Status</Text>
            <View style={styles.chipRow}>
              {DUTY_OPTIONS.map((opt) => {
                const active = dutyStatus === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setDutyStatus(opt.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceElevated,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Rule Set Presets */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              HOS Rule Set (Federal &amp; State DOT Codes)
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  { key: 'ALL' as const, label: 'All' },
                  { key: 'FEDERAL' as const, label: 'Federal DOT' },
                  { key: 'STATE' as const, label: 'State' },
                  { key: 'CANADA' as const, label: 'Canada' },
                ]
              ).map((f) => {
                const active = ruleFilter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setRuleFilter(f.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceElevated,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 11 }}>
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {RULE_PRESETS.filter(
              (p) => ruleFilter === 'ALL' || p.category === ruleFilter || p.category === 'CUSTOM',
            ).map((preset) => {
              const active = ruleSet === preset.key;
              return (
                <Pressable
                  key={preset.key}
                  onPress={() => applyPreset(preset)}
                  style={[
                    styles.presetRow,
                    {
                      backgroundColor: active ? '#1E3A8A' : theme.surfaceElevated,
                      borderColor: active ? '#38BDF8' : theme.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 13, flex: 1 }}>
                      {active ? '✓ ' : ''}
                      {preset.label}
                    </Text>
                    <Text style={{ color: active ? '#7DD3FC' : theme.info, fontSize: 10, fontWeight: '900' }}>
                      {preset.code}
                    </Text>
                  </View>
                  <Text style={{ color: active ? '#BFDBFE' : theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                    {preset.sub}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Match Your ELD Clocks */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>
              Sync Clocks to Your ELD
            </Text>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Drive Left (h)</Text>
                <TextInput
                  value={driveHrs}
                  onChangeText={setDriveHrs}
                  keyboardType="numeric"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Drive Left (m)</Text>
                <TextInput
                  value={driveMins}
                  onChangeText={setDriveMins}
                  keyboardType="numeric"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Break Due (h)</Text>
                <TextInput
                  value={breakHrs}
                  onChangeText={setBreakHrs}
                  keyboardType="numeric"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Break Due (m)</Text>
                <TextInput
                  value={breakMins}
                  onChangeText={setBreakMins}
                  keyboardType="numeric"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
            </View>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Cycle Remaining (hrs)</Text>
                <TextInput
                  value={cycleHrs}
                  onChangeText={setCycleHrs}
                  keyboardType="decimal-pad"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
            </View>
          </View>

          {/* Custom Limits & Alerts */}
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Custom Limits & Alerts</Text>
            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Daily Drive Limit (hrs)</Text>
                <TextInput
                  value={driveLimitHrs}
                  onChangeText={(v) => {
                    setRuleSet('CUSTOM');
                    setDriveLimitHrs(v);
                  }}
                  keyboardType="decimal-pad"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
              <View style={styles.col}>
                <Text style={[styles.subLabel, { color: theme.textMuted }]}>Break Interval (hrs)</Text>
                <TextInput
                  value={breakIntervalHrs}
                  onChangeText={(v) => {
                    setRuleSet('CUSTOM');
                    setBreakIntervalHrs(v);
                  }}
                  keyboardType="decimal-pad"
                  style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]}
                />
              </View>
            </View>

            <Text style={[styles.subLabel, { color: theme.textMuted, marginTop: 4 }]}>
              Low Drive Time Warning (minutes remaining)
            </Text>
            <View style={styles.chipRow}>
              {LOW_DRIVE_OPTIONS.map((m) => {
                const active = lowDriveAlert === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setLowDriveAlert(m)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.warning : theme.surfaceElevated,
                        borderColor: active ? theme.warning : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#0F172A' : theme.text, fontWeight: '900', fontSize: 12 }}>
                      {m}m
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.subLabel, { color: theme.textMuted, marginTop: 4 }]}>
              Break Reminder Warning (minutes remaining)
            </Text>
            <View style={styles.chipRow}>
              {LOW_BREAK_OPTIONS.map((m) => {
                const active = lowBreakAlert === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setLowBreakAlert(m)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.warning : theme.surfaceElevated,
                        borderColor: active ? theme.warning : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#0F172A' : theme.text, fontWeight: '900', fontSize: 12 }}>
                      {m}m
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Quick Reset Actions */}
          <View style={styles.row}>
            <Pressable
              onPress={() => {
                takeThirtyMinBreak();
                setNotice('Logged 30-min break — break clock reset.');
              }}
              style={[styles.actionBtn, { backgroundColor: '#065F46', borderColor: '#22C55E' }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                ☕ Log 30m Break
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                resetHosShift();
                setNotice('Full shift reset (10h rest).');
              }}
              style={[styles.actionBtn, { backgroundColor: '#1E293B', borderColor: '#38BDF8' }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 13 }}>
                🔄 Full Shift Reset
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleSave}
            style={[styles.saveBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={{ color: theme.primaryText, fontSize: 16, fontWeight: '900' }}>
              Save HOS Settings
            </Text>
          </Pressable>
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 8,
  },
  title: { fontSize: 19, fontWeight: '900', flex: 1 },
  headerBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  headerBtnText: { fontSize: 14, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 80, gap: 12 },
  card: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  presetRow: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  row: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 4 },
  input: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    fontWeight: '700',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1.5,
  },
  actionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
