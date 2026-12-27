import { stationPriceText } from '../services/stationPriceService';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { haversineMiles } from '../services/routingService';
import {
  CommunityReview,
  DriverRestaurant,
  FuelStation,
  LatLng,
  RecommendedPlace,
} from '../types/models';
import { safeStorage } from './storage';

export interface AddReviewInput {
  placeId: string;
  placeKind: 'FUEL' | 'FOOD';
  placeName: string;
  authorName: string;
  rating: number;
  recommended: boolean;
  comment: string;
  tags: string[];
  parkingTruckTypes?: string[];
  entryDifficulty?: 'Easy' | 'Tight' | 'Backing Req.' | 'No Entry';
  lotSurface?: 'Paved' | 'Gravel' | 'Dirt';
  overnightAllowed?: boolean;
}

export interface PlaceReviewSummary {
  count: number;
  recommendCount: number;
  recommendPct: number;
  avgRating: number | null;
}

export function getReviewSummary(
  placeId: string,
  reviews: CommunityReview[],
): PlaceReviewSummary {
  const matching = reviews.filter((r) => r.placeId === placeId);
  if (matching.length === 0) {
    return { count: 0, recommendCount: 0, recommendPct: 0, avgRating: null };
  }
  const recommendCount = matching.filter((r) => r.recommended).length;
  const totalRating = matching.reduce((sum, r) => sum + r.rating, 0);
  return {
    count: matching.length,
    recommendCount,
    recommendPct: Math.round((recommendCount / matching.length) * 100),
    avgRating: Math.round((totalRating / matching.length) * 10) / 10,
  };
}

/**
 * Ranks nearby fuel stations and restaurants around `origin` based on user reviews,
 * trucker recommendations, base ratings, and proximity.
 */
export function getRecommendedPlacesNear(
  fuelStations: FuelStation[],
  restaurants: DriverRestaurant[],
  reviews: CommunityReview[],
  origin: LatLng,
  radiusMiles = 50,
  limit = 6,
): RecommendedPlace[] {
  const candidates: (RecommendedPlace & { score: number })[] = [];

  for (const station of fuelStations) {
    const dist = haversineMiles(origin, {
      latitude: station.latitude,
      longitude: station.longitude,
    });
    if (dist > radiusMiles) continue;
    const summary = getReviewSummary(station.id, reviews);
    const effectiveRating = summary.avgRating ?? station.truckerRating;
    // Boost community-reviewed & recommended places strongly while staying local
    const score =
      effectiveRating * 10 +
      summary.recommendCount * 14 +
      summary.count * 4 -
      dist * 0.4;

    const recLabel =
      summary.count > 0
        ? `${summary.recommendPct}% recommended (${summary.count} review${summary.count > 1 ? 's' : ''})`
        : effectiveRating > 0 ? `★ ${effectiveRating.toFixed(1)}` : 'No ratings yet';

    candidates.push({
      id: station.id,
      kind: 'FUEL',
      name: station.name,
      latitude: station.latitude,
      longitude: station.longitude,
      distanceMiles: dist,
      avgRating: effectiveRating,
      reviewCount: summary.count,
      recommendCount: summary.recommendCount,
      subtitle: `${dist.toFixed(1)} mi · ${stationPriceText(station, 'diesel')} · ${recLabel}`,
      fuelStation: station,
      score,
    });
  }

  for (const rest of restaurants) {
    const dist = haversineMiles(origin, {
      latitude: rest.latitude,
      longitude: rest.longitude,
    });
    if (dist > radiusMiles) continue;
    const summary = getReviewSummary(rest.id, reviews);
    const effectiveRating = summary.avgRating ?? 0;
    const score =
      effectiveRating * 10 +
      summary.recommendCount * 14 +
      summary.count * 4 -
      dist * 0.4;

    const recLabel =
      summary.count > 0
        ? `${summary.recommendPct}% recommended (${summary.count} review${summary.count > 1 ? 's' : ''})`
        : `No user ratings yet · ${rest.truckAccess.replace(/_/g, ' ')}`;

    candidates.push({
      id: rest.id,
      kind: 'FOOD',
      name: rest.name,
      latitude: rest.latitude,
      longitude: rest.longitude,
      distanceMiles: dist,
      avgRating: effectiveRating,
      reviewCount: summary.count,
      recommendCount: summary.recommendCount,
      subtitle: `${dist.toFixed(1)} mi · ${rest.priceTier} · ${recLabel}`,
      restaurant: rest,
      score,
    });
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...place }) => place);
}

interface ReviewState {
  reviews: CommunityReview[];
  addReview: (input: AddReviewInput) => CommunityReview;
  setReviews: (reviews: CommunityReview[]) => void;
}

export const useReviewStore = create<ReviewState>()(
  persist(
    (set) => ({
      reviews: [],

      addReview: (input) => {
        const created: CommunityReview = {
          id: `rev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          placeId: input.placeId,
          placeKind: input.placeKind,
          placeName: input.placeName,
          authorName: input.authorName.trim() || 'Driver',
          rating: Math.max(1, Math.min(5, Math.round(input.rating))),
          recommended: input.recommended,
          comment: input.comment.trim(),
          tags: input.tags,
          parkingTruckTypes: input.parkingTruckTypes,
          entryDifficulty: input.entryDifficulty,
          lotSurface: input.lotSurface,
          overnightAllowed: input.overnightAllowed,
          createdAt: Date.now(),
        };
        set((state) => ({
          reviews: [created, ...state.reviews],
        }));
        return created;
      },

      setReviews: (incoming) =>
        set((state) => {
          const map = new Map<string, CommunityReview>();
          for (const r of state.reviews) map.set(r.id, r);
          for (const r of incoming) map.set(r.id, r);
          return {
            reviews: Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt),
          };
        }),
    }),
    {
      name: 'community-trucker-reviews',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState) => {
        const persisted = (persistedState as Partial<ReviewState>) ?? {};
        // Strip legacy seeded mock reviews (short IDs like rev-1, rev-2) before public launch
        const cleaned = Array.isArray(persisted.reviews)
          ? persisted.reviews.filter((r) => !/^rev-\d+$/.test(r.id))
          : [];
        return { reviews: cleaned };
      },
    },
  ),
);
