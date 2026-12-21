import { create } from 'zustand';
import { MOCK_SAFETY_SEGMENTS } from '../data/mockData';
import {
  RoadSafetySegment,
  SafetyIssueTag,
  TruckRestrictionVehicle,
} from '../types/models';

export interface ReportBadRoadInput {
  roadName: string;
  latitude: number;
  longitude: number;
  tags: SafetyIssueTag[];
  affectedVehicles: TruckRestrictionVehicle[];
  reportedMaxHeightInches?: number;
}

interface SafetyState {
  segments: Record<string, RoadSafetySegment>;
  submitSafetyVote: (segmentId: string, isSafe: boolean, tags?: SafetyIssueTag[]) => void;
  reportBadRoad: (input: ReportBadRoadInput) => RoadSafetySegment;
  getAvoidSegmentIds: () => string[];
  setSegments: (segments: Record<string, RoadSafetySegment>) => void;
}

function computeSafetyScore(safeVotes: number, unsafeVotes: number): number {
  const total = safeVotes + unsafeVotes;
  if (total === 0) return 80;
  // Weighted toward 80 baseline for small sample sizes, then converges to safe ratio
  const priorWeight = 5;
  const weightedSafe = safeVotes + priorWeight * 0.8;
  const weightedTotal = total + priorWeight;
  return Math.max(0, Math.min(100, Math.round((weightedSafe / weightedTotal) * 100)));
}

export const useSafetyStore = create<SafetyState>((set, get) => ({
  segments: MOCK_SAFETY_SEGMENTS,

  submitSafetyVote: (segmentId, isSafe, tags = []) =>
    set((state) => {
      const existing = state.segments[segmentId];
      if (!existing) return state;

      const safeVotes = existing.safeVotes + (isSafe ? 1 : 0);
      const unsafeVotes = existing.unsafeVotes + (isSafe ? 0 : 1);
      const safetyScore = computeSafetyScore(safeVotes, unsafeVotes);

      const mergedTags = isSafe
        ? existing.topTags
        : Array.from(new Set([...tags, ...existing.topTags])).slice(0, 4);

      return {
        segments: {
          ...state.segments,
          [segmentId]: {
            ...existing,
            safeVotes,
            unsafeVotes,
            safetyScore,
            topTags: mergedTags,
            lastUpdatedAt: Date.now(),
          },
        },
      };
    }),

  reportBadRoad: (input) => {
    const id = `seg-reported-${Date.now()}`;
    const newSeg: RoadSafetySegment = {
      segmentId: id,
      roadName: input.roadName.trim() || 'Reported Truck Hazard Road',
      safetyScore: 25, // Immediately marked red / avoided in truck routing
      safeVotes: 0,
      unsafeVotes: 3,
      topTags: input.tags,
      affectedVehicles: input.affectedVehicles,
      reportedMaxHeightInches: input.reportedMaxHeightInches,
      lastUpdatedAt: Date.now(),
      coordinates: [
        { latitude: input.latitude - 0.0025, longitude: input.longitude - 0.0025 },
        { latitude: input.latitude, longitude: input.longitude },
        { latitude: input.latitude + 0.0025, longitude: input.longitude + 0.0025 },
      ],
    };

    set((state) => ({
      segments: {
        ...state.segments,
        [id]: newSeg,
      },
    }));

    return newSeg;
  },

  getAvoidSegmentIds: () =>
    Object.values(get().segments)
      .filter((seg) => seg.safetyScore < 40)
      .map((seg) => seg.segmentId),

  setSegments: (segments) => set({ segments }),
}));
