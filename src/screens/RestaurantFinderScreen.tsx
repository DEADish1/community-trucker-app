import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import CommunityReviewsSection from '../components/CommunityReviewsSection';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import SubscriptionPaywallModal from '../components/SubscriptionPaywallModal';
import { haversineMiles } from '../services/routingService';
import { useAppStore } from '../store/useAppStore';
import { getReviewSummary, useReviewStore } from '../store/useReviewStore';
import {
  hasFeatureAccess,
  PaidFeatureKey,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { getTheme } from '../theme/theme';
import { DriverRestaurant } from '../types/models';

interface RestaurantFinderScreenProps {
  onClose?: () => void;
}

export default function RestaurantFinderScreen({
  onClose,
}: RestaurantFinderScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);
  const restaurants = useAppStore((s) => s.restaurants);
  const routeStops = useAppStore((s) => s.routeStops);
  const addRouteStop = useAppStore((s) => s.addRouteStop);
  const setRouteStops = useAppStore((s) => s.setRouteStops);
  const destination = useAppStore((s) => s.destination);
  const lastGpsLocation = useAppStore((s) => s.lastGpsLocation);
  const setDestination = useAppStore((s) => s.setDestination);
  const setSelectedItem = useAppStore((s) => s.setSelectedItem);
  const reviews = useReviewStore((s) => s.reviews);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canMultiStop = hasFeatureAccess(subscriptionTier, 'MULTI_STOP_ROUTING');

  const [searchQuery, setSearchQuery] = useState('');
  const [semiOnly, setSemiOnly] = useState(false);
  const [sortRecommended, setSortRecommended] = useState(true);
  const [expandedReviewsId, setExpandedReviewsId] = useState<string | null>(null);
  const [paywallFeature, setPaywallFeature] = useState<PaidFeatureKey | null>(null);

  const visibleRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const routeAnchors = [
      ...(destination ? [destination.coordinate] : []),
      ...routeStops.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
    ];
    const filtered = restaurants.filter((r) => {
      const coord = { latitude: r.latitude, longitude: r.longitude };
      const isLocal = haversineMiles(lastGpsLocation, coord) <= 35;
      const isOnRoute = routeAnchors.some((anchor) => haversineMiles(anchor, coord) <= 10);
      if (!isLocal && !isOnRoute) return false;
      if (semiOnly && r.truckAccess !== 'SEMI_PARKING') return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q)) ||
        r.truckAccess.toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      const ra = getReviewSummary(a.id, reviews);
      const rb = getReviewSummary(b.id, reviews);
      if (sortRecommended && rb.recommendCount !== ra.recommendCount) {
        return rb.recommendCount - ra.recommendCount;
      }
      const distA = haversineMiles(lastGpsLocation, { latitude: a.latitude, longitude: a.longitude });
      const distB = haversineMiles(lastGpsLocation, { latitude: b.latitude, longitude: b.longitude });
      const ratingDiff = (rb.avgRating ?? 0) - (ra.avgRating ?? 0);
      return ratingDiff !== 0 ? ratingDiff : distA - distB;
    });
  }, [restaurants, reviews, searchQuery, semiOnly, sortRecommended, lastGpsLocation, destination, routeStops]);

  const handleRouteDirect = (rest: DriverRestaurant) => {
    setRouteStops([]);
    setDestination({
      label: rest.name,
      coordinate: { latitude: rest.latitude, longitude: rest.longitude },
    });
    onClose?.();
  };

  const handleAddStop = (rest: DriverRestaurant) => {
    if (!canMultiStop) {
      setPaywallFeature('MULTI_STOP_ROUTING');
      return;
    }
    addRouteStop({
      id: rest.id,
      label: rest.name,
      latitude: rest.latitude,
      longitude: rest.longitude,
      kind: 'FOOD',
    });
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            Truckers Recommendations
          </Text>
          {onClose && (
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: theme.text }]}>Done</Text>
            </Pressable>
          )}
        </View>

        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search restaurants, diner, coffee, semi parking..."
            placeholderTextColor={theme.textMuted}
            style={[
              styles.searchInput,
              {
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          />
          <View style={styles.filterRow}>
            <Pressable
              onPress={() => setSortRecommended((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: sortRecommended ? theme.success : theme.surface,
                  borderColor: sortRecommended ? theme.success : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: sortRecommended ? '#FFFFFF' : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {sortRecommended ? '👍 Trucker Recommended' : 'Sort: Top Rated'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSemiOnly((v) => !v)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: semiOnly ? theme.primary : theme.surface,
                  borderColor: semiOnly ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: semiOnly ? '#FFFFFF' : theme.text,
                  fontWeight: '800',
                  fontSize: 13,
                }}
              >
                {semiOnly ? '✓ Semi Parking Only' : 'Semi Parking Only'}
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {visibleRestaurants.length === 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border, alignItems: 'center' },
              ]}
            >
              <Text style={[styles.name, { color: theme.text, textAlign: 'center' }]}>
                No local or on-route restaurants found yet
              </Text>
              <Text style={[styles.meta, { color: theme.textMuted, textAlign: 'center' }]}>
                Only restaurants near your GPS (35 mi) or along your active route are shown here.
              </Text>
            </View>
          )}
          {visibleRestaurants.map((rest) => {
            const added = routeStops.some((s) => s.id === rest.id);
            const rev = getReviewSummary(rest.id, reviews);
            const isExpanded = expandedReviewsId === rest.id;
            const toggleExpanded = () =>
              setExpandedReviewsId(isExpanded ? null : rest.id);
            return (
              <View
                key={rest.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.surface,
                    borderColor: isExpanded ? theme.primary : theme.border,
                  },
                ]}
              >
                <Pressable onPress={toggleExpanded} style={{ gap: 6 }}>
                  <View style={styles.cardHeader}>
                    <Text style={[styles.name, { color: theme.text }]}>
                      {rest.name}
                    </Text>
                    <Text
                      style={[
                        styles.rating,
                        { color: rev.avgRating !== null ? theme.warning : theme.textMuted },
                      ]}
                    >
                      {rev.avgRating !== null ? `★ ${rev.avgRating.toFixed(1)}` : 'No ratings yet'}
                    </Text>
                  </View>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {rest.truckAccess.replace(/_/g, ' ')} · {rest.priceTier} ·{' '}
                    {rest.tags.join(', ')}
                  </Text>
                  <View style={styles.reviewsBar}>
                    <Text
                      style={{
                        color: rev.count > 0 ? theme.success : theme.textMuted,
                        fontWeight: '700',
                        fontSize: 12,
                        flex: 1,
                      }}
                    >
                      {rev.count > 0
                        ? `👍 ${rev.recommendPct}% Recommended (${rev.count} review${rev.count > 1 ? 's' : ''})`
                        : 'No trucker reviews yet'}
                    </Text>
                    <View style={[styles.revChip, { borderColor: isExpanded ? theme.primary : theme.info }]}>
                      <Text style={{ color: isExpanded ? theme.primary : theme.info, fontWeight: '800', fontSize: 11 }}>
                        {isExpanded ? 'Hide Details' : 'Details & Review ›'}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                {isExpanded && (
                  <View style={{ gap: 10 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingTop: 6,
                        borderTopWidth: 1,
                        borderTopColor: theme.border,
                      }}
                    >
                      <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                        📍 {rest.latitude.toFixed(4)}, {rest.longitude.toFixed(4)}
                      </Text>
                      <Pressable
                        onPress={() => {
                          setSelectedItem({ kind: 'FOOD', item: rest });
                          onClose?.();
                        }}
                        style={[styles.revChip, { borderColor: theme.primary }]}
                      >
                        <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 11 }}>
                          🗺️ Open on Map
                        </Text>
                      </Pressable>
                    </View>
                    <CommunityReviewsSection
                      placeId={rest.id}
                      placeKind="FOOD"
                      placeName={rest.name}
                      theme={theme}
                    />
                  </View>
                )}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => handleRouteDirect(rest)}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: theme.success },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      🚛 Route Here (Free)
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleAddStop(rest)}
                    disabled={added}
                    style={[
                      styles.addBtn,
                      { flex: 1, backgroundColor: added ? theme.success : theme.primary },
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      {added
                        ? '✓ Added Stop'
                        : canMultiStop
                          ? '+ Add Food Stop'
                          : '+ Add Stop 🔒'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
      <SubscriptionPaywallModal
        visible={paywallFeature !== null}
        lockedFeature={paywallFeature}
        theme={theme}
        onClose={() => setPaywallFeature(null)}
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
  title: { fontSize: 21, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  closeText: { fontSize: 15, fontWeight: '800' },
  searchInput: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  reviewsBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  revChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  filterChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  list: { padding: 16, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1.5, padding: 14, gap: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 17, fontWeight: '800', flex: 1 },
  rating: { fontSize: 16, fontWeight: '900' },
  meta: { fontSize: 13, fontWeight: '600' },
  addBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
