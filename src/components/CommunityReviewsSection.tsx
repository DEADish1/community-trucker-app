import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { persistCommunityReview } from '../services/firebaseService';
import { useFleetStore } from '../store/useFleetStore';
import { getReviewSummary, useReviewStore } from '../store/useReviewStore';
import { AppTheme } from '../theme/theme';

interface CommunityReviewsSectionProps {
  placeId: string;
  placeKind: 'FUEL' | 'FOOD';
  placeName: string;
  theme: AppTheme;
  onReviewPosted?: () => void;
}

const FUEL_TAGS = ['High Canopy', 'Big Rig Parking', 'Clean Showers', 'Fast Pumps', 'Tight Lot'];
const FOOD_TAGS = [
  'Semi Parking',
  'Good Food',
  'Clean Restrooms',
  'Fast Service',
  '24/7',
  'Lit Lot',
  'Good Coffee',
];

const PARKING_TRUCK_OPTIONS = [
  "53' Semi",
  'Bobtail',
  'Box Truck',
  'Flatbed / Oversize',
  'Doubles / Triples',
  'No Truck Lot',
];

const ENTRY_OPTIONS: { key: 'Easy' | 'Tight' | 'Backing Req.' | 'No Entry'; label: string }[] = [
  { key: 'Easy', label: 'Easy Pull-In' },
  { key: 'Tight', label: 'Tight Turns' },
  { key: 'Backing Req.', label: 'Backing Req.' },
  { key: 'No Entry', label: 'No Truck Entry' },
];

const SURFACE_OPTIONS: ('Paved' | 'Gravel' | 'Dirt')[] = ['Paved', 'Gravel', 'Dirt'];

export default function CommunityReviewsSection({
  placeId,
  placeKind,
  placeName,
  theme,
  onReviewPosted,
}: CommunityReviewsSectionProps) {
  const allReviews = useReviewStore((s) => s.reviews);
  const addReview = useReviewStore((s) => s.addReview);
  const fleetSettings = useFleetStore((s) => s.fleetSettings);
  const fleetDefaultHandle = fleetSettings.fleetEnabled
    ? [fleetSettings.driverId, fleetSettings.unitNumber].filter(Boolean).join(' · ')
    : '';

  const [composing, setComposing] = useState(false);
  const [authorName, setAuthorName] = useState('');
  const [rating, setRating] = useState(5);
  const [recommended, setRecommended] = useState(true);
  const [comment, setComment] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [parkingTruckTypes, setParkingTruckTypes] = useState<string[]>([]);
  const [entryDifficulty, setEntryDifficulty] = useState<
    'Easy' | 'Tight' | 'Backing Req.' | 'No Entry' | undefined
  >(undefined);
  const [lotSurface, setLotSurface] = useState<'Paved' | 'Gravel' | 'Dirt' | undefined>(
    undefined,
  );
  const [overnightAllowed, setOvernightAllowed] = useState<boolean | undefined>(undefined);

  const placeReviews = useMemo(
    () => allReviews.filter((r) => r.placeId === placeId),
    [allReviews, placeId],
  );
  const summary = useMemo(
    () => getReviewSummary(placeId, allReviews),
    [allReviews, placeId],
  );

  const tagOptions = placeKind === 'FUEL' ? FUEL_TAGS : FOOD_TAGS;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const toggleParkingTruck = (opt: string) => {
    setParkingTruckTypes((prev) =>
      prev.includes(opt) ? prev.filter((t) => t !== opt) : [...prev, opt],
    );
  };

  const handleSubmit = () => {
    const cleanComment = comment.trim();
    const hasTruckAnswers =
      parkingTruckTypes.length > 0 ||
      entryDifficulty !== undefined ||
      lotSurface !== undefined ||
      overnightAllowed !== undefined;
    if (!cleanComment && !hasTruckAnswers && selectedTags.length === 0) return;

    const autoParts: string[] = [];
    if (parkingTruckTypes.length > 0) autoParts.push(`Fits: ${parkingTruckTypes.join(', ')}`);
    if (entryDifficulty) autoParts.push(`Entry: ${entryDifficulty}`);
    if (lotSurface) autoParts.push(`Lot: ${lotSurface}`);
    if (overnightAllowed !== undefined) {
      autoParts.push(`Overnight: ${overnightAllowed ? 'Yes' : 'No'}`);
    }

    const created = addReview({
      placeId,
      placeKind,
      placeName,
      authorName: authorName.trim() || fleetDefaultHandle || 'RoadDriver',
      rating,
      recommended,
      comment: cleanComment || autoParts.join(' · ') || 'Driver review submitted.',
      tags: selectedTags,
      ...(placeKind === 'FOOD' || hasTruckAnswers
        ? {
            parkingTruckTypes: parkingTruckTypes.length > 0 ? parkingTruckTypes : undefined,
            entryDifficulty,
            lotSurface,
            overnightAllowed,
          }
        : {}),
    });
    void persistCommunityReview(created).catch(() => {});
    setComment('');
    setSelectedTags([]);
    setParkingTruckTypes([]);
    setEntryDifficulty(undefined);
    setLotSurface(undefined);
    setOvernightAllowed(undefined);
    setComposing(false);
    onReviewPosted?.();
  };

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.eyebrow, { color: theme.textMuted }]}>
            COMMUNITY TRUCKER REVIEWS
          </Text>
          {summary.count > 0 ? (
            <Text style={{ color: theme.positive, fontWeight: '900', fontSize: 13 }}>
              {summary.recommendPct}% Recommended · ★ {summary.avgRating?.toFixed(1)} (
              {summary.count} {summary.count === 1 ? 'review' : 'reviews'})
            </Text>
          ) : (
            <Text style={{ color: theme.textMuted, fontWeight: '700', fontSize: 12 }}>
              No driver reviews yet — be the first to review!
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => setComposing((v) => !v)}
          style={[
            styles.writeChip,
            { backgroundColor: theme.surface, borderColor: theme.primary },
          ]}
        >
          <Text style={{ color: theme.link, fontWeight: '800', fontSize: 12 }}>
            {composing ? 'Cancel' : 'Review'}
          </Text>
        </Pressable>
      </View>

      {composing && (
        <View style={[styles.form, { borderTopColor: theme.border }]}>
          <View style={styles.rowGap}>
            <Pressable
              onPress={() => setRecommended(true)}
              style={[
                styles.choiceBtn,
                {
                  backgroundColor: recommended ? theme.success : theme.surface,
                  borderColor: recommended ? theme.success : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: recommended ? '#F8F1E3' : theme.text,
                  fontWeight: '900',
                  fontSize: 12,
                }}
              >
                Recommend
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setRecommended(false)}
              style={[
                styles.choiceBtn,
                {
                  backgroundColor: !recommended ? theme.danger : theme.surface,
                  borderColor: !recommended ? theme.danger : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: !recommended ? '#F8F1E3' : theme.text,
                  fontWeight: '900',
                  fontSize: 12,
                }}
              >
                Caution
              </Text>
            </Pressable>
          </View>

          <View style={styles.starsRow}>
            <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
              Rating:
            </Text>
            {[1, 2, 3, 4, 5].map((star) => (
              <Pressable key={star} onPress={() => setRating(star)}>
                <Text
                  style={{
                    fontSize: 20,
                    color: star <= rating ? '#FFBF32' : theme.border,
                  }}
                >
                  ★
                </Text>
              </Pressable>
            ))}
          </View>

          {placeKind === 'FOOD' && (
            <View style={{ gap: 8, marginTop: 2 }}>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' }}>
                Which trucks fit for parking?
              </Text>
              <View style={styles.tagsWrap}>
                {PARKING_TRUCK_OPTIONS.map((opt) => {
                  const active = parkingTruckTypes.includes(opt);
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => toggleParkingTruck(opt)}
                      style={[
                        styles.tagChip,
                        {
                          backgroundColor: active ? '#3E613B' : theme.surface,
                          borderColor: active ? '#3E613B' : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#F8F1E3' : theme.text,
                          fontSize: 11,
                          fontWeight: '800',
                        }}
                      >
                        {opt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' }}>
                Entry & Turnaround
              </Text>
              <View style={styles.tagsWrap}>
                {ENTRY_OPTIONS.map((opt) => {
                  const active = entryDifficulty === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() =>
                        setEntryDifficulty((prev) => (prev === opt.key ? undefined : opt.key))
                      }
                      style={[
                        styles.tagChip,
                        {
                          backgroundColor: active
                            ? opt.key === 'No Entry'
                              ? theme.danger
                              : theme.primary
                            : theme.surface,
                          borderColor: active
                            ? opt.key === 'No Entry'
                              ? theme.danger
                              : theme.primary
                            : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? (opt.key==='No Entry' ? '#F8F1E3' : theme.primaryText) : theme.text, fontSize: 11, fontWeight:'800',
                        }}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                <View style={{ gap: 4 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' }}>
                    Lot Surface
                  </Text>
                  <View style={styles.tagsWrap}>
                    {SURFACE_OPTIONS.map((opt) => {
                      const active = lotSurface === opt;
                      return (
                        <Pressable
                          key={opt}
                          onPress={() =>
                            setLotSurface((prev) => (prev === opt ? undefined : opt))
                          }
                          style={[
                            styles.tagChip,
                            {
                              backgroundColor: active ? theme.primary : theme.surface,
                              borderColor: active ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? theme.primaryText : theme.text,
                              fontSize: 11,
                              fontWeight: '700',
                            }}
                          >
                            {opt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '900', textTransform: 'uppercase' }}>
                    Overnight OK?
                  </Text>
                  <View style={styles.tagsWrap}>
                    {([true, false] as const).map((val) => {
                      const active = overnightAllowed === val;
                      return (
                        <Pressable
                          key={String(val)}
                          onPress={() =>
                            setOvernightAllowed((prev) => (prev === val ? undefined : val))
                          }
                          style={[
                            styles.tagChip,
                            {
                              backgroundColor: active
                                ? val
                                  ? theme.success
                                  : theme.danger
                                : theme.surface,
                              borderColor: active
                                ? val
                                  ? theme.success
                                  : theme.danger
                                : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? '#F8F1E3' : theme.text,
                              fontSize: 11,
                              fontWeight: '800',
                            }}
                          >
                            {val ? 'Yes' : 'No'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            </View>
          )}

          <View style={styles.tagsWrap}>
            {tagOptions.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <Pressable
                  key={tag}
                  onPress={() => toggleTag(tag)}
                  style={[
                    styles.tagChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? theme.primaryText : theme.text,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    {tag}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={authorName}
            onChangeText={setAuthorName}
            placeholder="Driver handle (optional)"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          />

          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Share parking space, canopy fit, food quality, or access notes..."
            placeholderTextColor={theme.textMuted}
            multiline
            style={[
              styles.input,
              {
                minHeight: 62,
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          />

          <Pressable
            onPress={handleSubmit}
            style={[styles.postBtn, { backgroundColor: theme.success }]}
          >
            <Text style={{ color: '#F8F1E3', fontWeight: '900', fontSize: 13 }}>
              Post Trucker Review
            </Text>
          </Pressable>
        </View>
      )}

      {placeReviews.slice(0, 3).map((rev) => (
        <View
          key={rev.id}
          style={[styles.reviewItem, { borderTopColor: theme.border }]}
        >
          <View style={styles.headerRow}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>
              {rev.recommended ? 'Recommended ·' : 'Caution ·'} {rev.authorName}
            </Text>
            <Text style={{ color: '#FFBF32', fontWeight: '900', fontSize: 12 }}>
              {'★'.repeat(rev.rating)}
            </Text>
          </View>
          <Text style={{ color: theme.text, fontSize: 13, lineHeight: 18 }}>
            {rev.comment}
          </Text>
          {(rev.parkingTruckTypes?.length ||
            rev.entryDifficulty ||
            rev.lotSurface ||
            rev.overnightAllowed !== undefined) && (
            <Text style={{ color: theme.positive, fontSize: 11, fontWeight: '800' }}>
              {' '}
              {[
                rev.parkingTruckTypes?.length
                  ? `Fits: ${rev.parkingTruckTypes.join(', ')}`
                  : null,
                rev.entryDifficulty ? `Entry: ${rev.entryDifficulty}` : null,
                rev.lotSurface ? `${rev.lotSurface} lot` : null,
                rev.overnightAllowed !== undefined
                  ? `Overnight: ${rev.overnightAllowed ? 'Yes' : 'No'}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {rev.tags.length > 0 && (
            <Text style={{ color: theme.link, fontSize: 11, fontWeight: '700' }}>
              {rev.tags.join(' · ')}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  writeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  form: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
  choiceBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  input: { minHeight: 46,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '600',
  },
  postBtn: {
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewItem: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 3,
  },
});
