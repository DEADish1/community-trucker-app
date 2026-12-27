import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getPendingSyncCount,
  isFirebaseConfigured,
  persistAppFeedback,
} from '../services/firebaseService';
import { useAppStore } from '../store/useAppStore';
import { useFleetStore } from '../store/useFleetStore';
import { useLogStore } from '../store/useLogStore';
import { useTruckStore } from '../store/useTruckStore';
import { AppTheme } from '../theme/theme';
import { AppFeedbackCategory } from '../types/models';
import DriverPage from './DriverPage';

interface AppFeedbackModalProps {
  visible: boolean;
  theme: AppTheme;
  onSyncUpdate?: (pendingCount: number) => void;
  onClose: () => void;
}

const CATEGORIES: { key: AppFeedbackCategory; label: string }[] = [
  { key: 'IDEA', label: 'Feature Idea' },
  { key: 'BUG', label: 'Bug Report' },
  { key: 'MAP_ROUTE', label: 'Map / Route Issue' },
  { key: 'PRAISE', label: 'Love Something' },
];

export default function AppFeedbackModal({
  visible,
  theme,
  onSyncUpdate,
  onClose,
}: AppFeedbackModalProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const fleet = useFleetStore((s) => s.fleetSettings);
  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;
  const feedbacks = useLogStore((s) => s.feedbacks);
  const recordFeedback = useLogStore((s) => s.recordFeedback);

  const defaultHandle = fleet.fleetEnabled
    ? [fleet.driverId, fleet.unitNumber].filter(Boolean).join(' · ')
    : '';

  const [category, setCategory] = useState<AppFeedbackCategory>('IDEA');
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState('');
  const [contactHandle, setContactHandle] = useState(defaultHandle);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const deviceSummary = `v1.1.0 · ${Platform.OS} ${String(Platform.Version)} · Rig: ${activeProfile?.name ?? 'Default'} · ${themeMode}`;

  const handleSubmit = async () => {
    const clean = message.trim();
    if (!clean) {
      setStatusMsg('Please enter a quick note before submitting.');
      return;
    }
    const created = recordFeedback({
      category,
      rating,
      message: clean,
      contactHandle: contactHandle.trim() || defaultHandle || 'Driver',
      deviceSummary,
    });
    await persistAppFeedback(created);
    onSyncUpdate?.(getPendingSyncCount());
    setMessage('');
    setStatusMsg(
      isFirebaseConfigured()
        ? '✓ Feedback submitted to cloud!'
        : '✓ Saved locally & queued for cloud sync when connected.',
    );
  };

  const handleShare = async () => {
    const text = [
      `Community Trucker App Feedback (${category})`,
      `Rating: ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`,
      `From: ${contactHandle.trim() || defaultHandle || 'Driver'}`,
      `Device: ${deviceSummary}`,
      '',
      message.trim() || '(Write your feedback here)',
    ].join('\n');
    try {
      await Share.share({
        title: 'Community Trucker App Feedback',
        message: text,
      });
    } catch {
      // Dismissed share sheet
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <DriverPage theme={theme} title="Send feedback" icon="message-text-outline" onClose={onClose}>

        <ScrollView
          style={{ flex: 1 }}
          keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          persistentScrollbar
          contentContainerStyle={styles.content}
        >
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.sectionLabel, { color: theme.link }]}>
              FEEDBACK CATEGORY
            </Text>
            <View style={styles.chipWrap}>
              {CATEGORIES.map((c) => {
                const active = category === c.key;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => setCategory(c.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.bg,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? theme.primaryText : theme.text, fontWeight: '800', fontSize: 12 }}>
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.starsRow}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                APP RATING:
              </Text>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} onPress={() => setRating(n)} hitSlop={6}>
                  <Text style={{ fontSize: 22, color: n <= rating ? '#FFBF32' : theme.border }}>
                    ★
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={contactHandle}
              onChangeText={setContactHandle}
              placeholder="Driver handle / email (optional)"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
              ]}
            />

            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Share a bug, missing bridge height, UI glitch, or feature request..."
              placeholderTextColor={theme.textMuted}
              multiline
              numberOfLines={4}
              style={[
                styles.input,
                styles.textArea,
                { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border },
              ]}
            />

            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
              Diagnostics attached: {deviceSummary}
            </Text>

            {statusMsg && (
              <Text style={{ color: statusMsg.startsWith('✓') ? theme.positive : theme.link, fontWeight: '800', fontSize: 13 }}>
                {statusMsg}
              </Text>
            )}

            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => void handleSubmit()}
                style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.success }]}
              >
                <Text style={styles.primaryBtnText}>Submit Feedback</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleShare()}
                style={[styles.secondaryBtn, { borderColor: theme.info }]}
              >
                <Text style={{ color: theme.link, fontWeight: '900', fontSize: 13 }}>
                  Share / Email
                </Text>
              </Pressable>
            </View>
          </View>

          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
            YOUR SUBMITTED FEEDBACK ({feedbacks.length})
          </Text>
          {feedbacks.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>
              No feedback submitted from this device yet.
            </Text>
          ) : (
            feedbacks.map((fb) => (
              <View
                key={fb.id}
                style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, gap: 4 }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: theme.link, fontWeight: '900', fontSize: 11 }}>
                    {fb.category} · {'★'.repeat(fb.rating)}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                    {new Date(fb.createdAt).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={{ color: theme.text, fontSize: 13, lineHeight: 19 }}>
                  {fb.message}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
      </DriverPage>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 68 },
  card: { borderRadius: 16, borderWidth: 1, padding: 15, gap: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent:'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  textArea: { minHeight: 96, textAlignVertical: 'top' },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: { color: '#F8F1E3', fontSize: 15, fontWeight: '900' },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
});
