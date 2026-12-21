import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatInchesToFeetInches } from '../services/roadSignService';
import { ReportBadRoadInput } from '../store/useSafetyStore';
import { AppTheme } from '../theme/theme';
import {
  LatLng,
  RoadSafetySegment,
  SafetyIssueTag,
  TruckRestrictionVehicle,
} from '../types/models';

const VEHICLE_TYPES: { key: TruckRestrictionVehicle; label: string }[] = [
  { key: 'SEMI_53FT', label: '🚛 Semi / 53ft' },
  { key: 'BOX_TRUCK', label: '📦 Box Truck' },
  { key: 'OVERSIZE', label: '🚧 Oversize' },
  { key: 'ALL_TRUCKS', label: '🚫 All Trucks' },
];

const ISSUE_TAGS: { tag: SafetyIssueTag; label: string }[] = [
  { tag: 'LOW_BRIDGE', label: 'Low Bridge / Height' },
  { tag: 'WEIGHT_LIMIT', label: 'Weight Limit' },
  { tag: 'TIGHT_TURN', label: 'Tight Turn' },
  { tag: 'NO_TRUCKS_POSTED', label: 'No Trucks Posted' },
  { tag: 'NARROW_LANES', label: 'Narrow Lanes' },
  { tag: 'STEEP_GRADE', label: 'Steep Grade' },
  { tag: 'BAD_SHOULDER', label: 'Bad Shoulder' },
  { tag: 'UNMARKED_CLEARANCE', label: 'Unmarked Clearance' },
  { tag: 'POOR_LIGHTING', label: 'Poor Lighting' },
  { tag: 'WINTER_ICE_RISK', label: 'Winter Ice Risk' },
];

const MIN_CLEARANCE_INCHES = 84; // 7'0"
const MAX_CLEARANCE_INCHES = 192; // 16'0"
const DEFAULT_CLEARANCE_INCHES = 144; // 12'0"

function clampInches(val: number): number {
  return Math.max(MIN_CLEARANCE_INCHES, Math.min(MAX_CLEARANCE_INCHES, Math.round(val)));
}

interface SafetyFeedbackModalProps {
  visible: boolean;
  segment: RoadSafetySegment | null;
  currentLocation: LatLng;
  theme: AppTheme;
  onSubmitVote: (segmentId: string, isSafe: boolean, tags: SafetyIssueTag[]) => void;
  onReportBadRoad: (input: ReportBadRoadInput) => void;
  onClose: () => void;
}

export default function SafetyFeedbackModal({
  visible,
  segment,
  currentLocation,
  theme,
  onSubmitVote,
  onReportBadRoad,
  onClose,
}: SafetyFeedbackModalProps) {
  const [roadName, setRoadName] = useState('');
  const [selectedTags, setSelectedTags] = useState<SafetyIssueTag[]>([]);
  const [selectedVehicles, setSelectedVehicles] = useState<TruckRestrictionVehicle[]>([
    'SEMI_53FT',
  ]);
  const [hasClearanceLimit, setHasClearanceLimit] = useState(false);
  const [clearanceInches, setClearanceInches] = useState(DEFAULT_CLEARANCE_INCHES);
  const [trackWidth, setTrackWidth] = useState(280);
  const trackWidthRef = useRef(280);
  const startXRef = useRef(0);

  const inchesFromX = (x: number) => {
    const w = Math.max(1, trackWidthRef.current);
    const ratio = Math.max(0, Math.min(1, x / w));
    return clampInches(MIN_CLEARANCE_INCHES + ratio * (MAX_CLEARANCE_INCHES - MIN_CLEARANCE_INCHES));
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const x = evt.nativeEvent.locationX;
          startXRef.current = x;
          setHasClearanceLimit(true);
          setClearanceInches(inchesFromX(x));
        },
        onPanResponderMove: (_evt, gestureState) => {
          const x = startXRef.current + gestureState.dx;
          setHasClearanceLimit(true);
          setClearanceInches(inchesFromX(x));
        },
      }),
    [],
  );

  if (!visible) return null;

  const isReportMode = segment === null;

  const toggleTag = (tag: SafetyIssueTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleVehicle = (v: TruckRestrictionVehicle) => {
    setSelectedVehicles((prev) =>
      prev.includes(v)
        ? prev.length > 1
          ? prev.filter((item) => item !== v)
          : prev
        : [...prev, v],
    );
  };

  const resetAndClose = () => {
    setRoadName('');
    setSelectedTags([]);
    setSelectedVehicles(['SEMI_53FT']);
    setHasClearanceLimit(false);
    setClearanceInches(DEFAULT_CLEARANCE_INCHES);
    onClose();
  };

  const handleReportSubmit = () => {
    const defaultTag: SafetyIssueTag = hasClearanceLimit ? 'LOW_BRIDGE' : 'NARROW_LANES';
    onReportBadRoad({
      roadName: roadName.trim() || 'Reported Bad Truck Road',
      latitude: currentLocation.latitude,
      longitude: currentLocation.longitude,
      tags: selectedTags.length > 0 ? selectedTags : [defaultTag],
      affectedVehicles: selectedVehicles,
      reportedMaxHeightInches: hasClearanceLimit ? clearanceInches : undefined,
    });
    resetAndClose();
  };

  const clearanceRatio =
    (clearanceInches - MIN_CLEARANCE_INCHES) /
    (MAX_CLEARANCE_INCHES - MIN_CLEARANCE_INCHES);
  const thumbLeft = Math.max(0, Math.min(trackWidth - 26, clearanceRatio * (trackWidth - 26)));
  const sliderAccent = !hasClearanceLimit
    ? theme.textMuted
    : clearanceInches <= 144
      ? theme.danger
      : clearanceInches <= 162
        ? theme.warning
        : theme.success;

  const scoreColor = segment
    ? segment.safetyScore >= 75
      ? theme.success
      : segment.safetyScore >= 40
        ? theme.warning
        : theme.danger
    : theme.danger;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={resetAndClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {isReportMode ? (
              <>
                <View style={styles.modalHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.eyebrow, { color: theme.danger }]}>
                      REPORT BAD ROAD FOR TRUCKS
                    </Text>
                    <Text style={[styles.title, { color: theme.text }]}>
                      Flag Road / Clearance Hazard
                    </Text>
                  </View>
                  <Pressable
                    onPress={resetAndClose}
                    style={[styles.topCloseBtn, { backgroundColor: theme.surfaceElevated }]}
                  >
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
                      Close
                    </Text>
                  </Pressable>
                </View>

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  Road or Intersection Name
                </Text>
                <TextInput
                  value={roadName}
                  onChangeText={setRoadName}
                  placeholder="e.g., Main St Bridge or Exit 140 Ramp"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    {
                      color: theme.text,
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                />

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  Affected Vehicles
                </Text>
                <View style={styles.tagsWrap}>
                  {VEHICLE_TYPES.map(({ key, label }) => {
                    const active = selectedVehicles.includes(key);
                    return (
                      <Pressable
                        key={key}
                        onPress={() => toggleVehicle(key)}
                        style={[
                          styles.tagChip,
                          {
                            backgroundColor: active ? theme.primary : theme.surfaceElevated,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? '#FFFFFF' : theme.text,
                            fontWeight: '800',
                            fontSize: 13,
                          }}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.clearanceHeader}>
                  <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 0 }]}>
                    Posted Bridge Clearance
                  </Text>
                  <Pressable
                    onPress={() => setHasClearanceLimit((v) => !v)}
                    style={[
                      styles.clearToggleChip,
                      {
                        backgroundColor: hasClearanceLimit
                          ? theme.surfaceElevated
                          : 'transparent',
                        borderColor: hasClearanceLimit ? sliderAccent : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: hasClearanceLimit ? sliderAccent : theme.textMuted, fontWeight: '900', fontSize: 12 }}>
                      {hasClearanceLimit ? 'Clear' : 'Optional · Slide to Set'}
                    </Text>
                  </Pressable>
                </View>

                <View
                  style={[
                    styles.sliderCard,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: hasClearanceLimit ? sliderAccent : theme.border,
                    },
                  ]}
                >
                  <View style={styles.sliderValueRow}>
                    <View>
                      <Text style={{ color: sliderAccent, fontSize: 22, fontWeight: '900' }}>
                        {hasClearanceLimit
                          ? `↕ ${formatInchesToFeetInches(clearanceInches)}`
                          : `No height set (Tap or drag slider)`}
                      </Text>
                      {hasClearanceLimit && (
                        <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
                          {clearanceInches} in ·{' '}
                          {clearanceInches <= 132
                            ? 'Very Low Bridge / Underpass'
                            : clearanceInches <= 162
                              ? `Low for 13'6" semi`
                              : 'Standard highway clearance'}
                        </Text>
                      )}
                    </View>
                    <View style={styles.stepperRow}>
                      <Pressable
                        onPress={() => {
                          setHasClearanceLimit(true);
                          setClearanceInches((h) => clampInches(h - 1));
                        }}
                        accessibilityLabel="Decrease bridge clearance by 1 inch"
                        style={[styles.stepBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
                      >
                        <Text style={{ color: theme.text, fontWeight: '900', fontSize: 16 }}>−</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setHasClearanceLimit(true);
                          setClearanceInches((h) => clampInches(h + 1));
                        }}
                        accessibilityLabel="Increase bridge clearance by 1 inch"
                        style={[styles.stepBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
                      >
                        <Text style={{ color: theme.text, fontWeight: '900', fontSize: 16 }}>+</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View
                    onLayout={(e) => {
                      const w = e.nativeEvent.layout.width;
                      trackWidthRef.current = w;
                      setTrackWidth(w);
                    }}
                    {...panResponder.panHandlers}
                    style={styles.sliderTouchArea}
                  >
                    <View
                      pointerEvents="none"
                      style={[styles.sliderTrack, { backgroundColor: theme.border }]}
                    >
                      <View
                        style={[
                          styles.sliderFill,
                          {
                            width: `${Math.round(clearanceRatio * 100)}%`,
                            backgroundColor: sliderAccent,
                          },
                        ]}
                      />
                    </View>
                    <View
                      pointerEvents="none"
                      style={[
                        styles.sliderThumb,
                        {
                          left: thumbLeft,
                          backgroundColor: hasClearanceLimit ? sliderAccent : theme.surface,
                          borderColor: '#FFFFFF',
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.tickRow}>
                    {[`7'0"`, `9'6"`, `11'6"`, `13'6"`, `16'0"`].map((lbl) => (
                      <Text key={lbl} style={[styles.tickLabel, { color: theme.textMuted }]}>
                        {lbl}
                      </Text>
                    ))}
                  </View>
                </View>
              </>
            ) : (
              <>
                <View style={styles.header}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.eyebrow, { color: theme.textMuted }]}>
                      ROAD SAFETY RATING
                    </Text>
                    <Text style={[styles.title, { color: theme.text }]}>
                      {segment.roadName}
                    </Text>
                  </View>
                  <View style={[styles.scoreBadge, { backgroundColor: scoreColor }]}>
                    <Text style={styles.scoreText}>{segment.safetyScore}</Text>
                  </View>
                </View>

                <Text style={[styles.votesMeta, { color: theme.textMuted }]}>
                  {segment.safeVotes} Safe · {segment.unsafeVotes} Unsafe
                  {segment.safetyScore < 40 ? ' · Avoided in Truck Routing' : ''}
                  {segment.reportedMaxHeightInches
                    ? ` · Max ${formatInchesToFeetInches(segment.reportedMaxHeightInches)}`
                    : ''}
                </Text>
              </>
            )}

            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Road Issues
            </Text>
            <View style={styles.tagsWrap}>
              {ISSUE_TAGS.map(({ tag, label }) => {
                const active = selectedTags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    onPress={() => toggleTag(tag)}
                    style={[
                      styles.tagChip,
                      {
                        backgroundColor: active ? theme.danger : theme.surfaceElevated,
                        borderColor: active ? theme.danger : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.text,
                        fontWeight: '700',
                        fontSize: 13,
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {isReportMode ? (
            <Pressable
              onPress={handleReportSubmit}
              style={[styles.voteBtn, { backgroundColor: theme.danger }]}
            >
              <Text style={styles.voteBtnText}>🚫 Report Bad Road (Avoid)</Text>
            </Pressable>
          ) : (
            <View style={styles.voteRow}>
              <Pressable
                onPress={() => {
                  onSubmitVote(segment.segmentId, true, []);
                  resetAndClose();
                }}
                style={[styles.voteBtn, { backgroundColor: theme.success }]}
              >
                <Text style={styles.voteBtnText}>👍 SAFE</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  onSubmitVote(segment.segmentId, false, selectedTags);
                  resetAndClose();
                }}
                style={[styles.voteBtn, { backgroundColor: theme.danger }]}
              >
                <Text style={styles.voteBtnText}>👎 UNSAFE</Text>
              </Pressable>
            </View>
          )}

          <Pressable
            onPress={resetAndClose}
            style={[styles.cancelBtn, { borderColor: theme.border }]}
          >
            <Text style={[styles.cancelText, { color: theme.text }]}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  card: {
    maxHeight: '86%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 2,
    padding: 18,
    paddingBottom: 56,
    gap: 12,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  topCloseBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  scoreBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  votesMeta: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginTop: 4,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
  },
  clearanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  clearToggleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  sliderCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    gap: 10,
  },
  sliderValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderTouchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    borderRadius: 4,
  },
  sliderThumb: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.5,
    top: 5,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  tickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tickLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  voteRow: {
    flexDirection: 'row',
    gap: 12,
  },
  voteBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voteBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  cancelBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
