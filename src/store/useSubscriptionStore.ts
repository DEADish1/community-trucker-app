import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './storage';

export type SubscriptionTier = 'FREE' | 'PRO_DRIVER' | 'FLEET_PRO';

export type PaidFeatureKey =
  | 'MULTI_STOP_ROUTING'
  | 'FLEET_MANAGEMENT'
  | 'IFTA_LOG'
  | 'OFFLINE_ZONES'
  | 'COMMERCIAL_TOOLS';

export interface SubscriptionPlanSpec {
  id: SubscriptionTier;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  tagline: string;
  badgeColor: string;
  highlights: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanSpec[] = [
  {
    id: 'FREE',
    name: 'Free Safety & Single-Stop',
    monthlyPrice: '$0 / mo',
    annualPrice: '$0 / yr',
    tagline: 'All safety features & direct single-destination routing',
    badgeColor: '#0D9488',
    highlights: [
      'Basic single-stop A-to-B truck routing',
      'Low bridge & clearance height alerts',
      'Diesel canopy height checks & hazard reports',
      'Speed limit, GOV, HOS, weather & road sign HUD',
      'Weigh stations & Free Basic services',
    ],
  },
  {
    id: 'PRO_DRIVER',
    name: 'Pro Driver',
    monthlyPrice: '$4.99 / mo',
    annualPrice: '$49.99 / yr',
    tagline: '50% off competitor GPS — Multi-stop & non-safety owner-op tools',
    badgeColor: '#2563EB',
    highlights: [
      'Everything in Free Safety +',
      'Speed governor, ±12 MPH offset & driving policies',
      'Multi-stop route planner & diesel-along-route stops',
      'IFTA trip & fuel mileage log + CSV export',
      'Offline corridor map & road sign packs',
      'Fleet card compatibility reports, food/dock finders & ETA share',
    ],
  },
  {
    id: 'FLEET_PRO',
    name: 'Fleet Pro',
    monthlyPrice: '$39.00 / mo',
    annualPrice: '$379 / yr',
    tagline: '50% off competitor fleets · Up to 5 trucks (+$7.50/extra truck)',
    badgeColor: '#6366F1',
    highlights: [
      'Everything in Pro Driver + Direct Fleet + Truck # Sign-In',
      'Built-in driver roster & slip-seat unit switching',
      'In-app load dispatch & destination assignments',
      'Company fuel chain & fleet card policy enforcement',
      'Fleet speed governor, safety margins & Paid/Fleet services',
    ],
  },
];

const FEATURE_LABELS: Record<PaidFeatureKey, string> = {
  MULTI_STOP_ROUTING: 'Multi-Stop Route Planner & Along-Route Diesel',
  FLEET_MANAGEMENT: 'Fleet Management, Policy & Dispatch',
  IFTA_LOG: 'IFTA Trip & Fuel Mileage Log',
  OFFLINE_ZONES: 'Offline Corridor Downloads',
  COMMERCIAL_TOOLS: 'Commercial Finders, Fleet Card Logs & ETA Share',
};

export function getFeatureTitle(feature: PaidFeatureKey): string {
  return FEATURE_LABELS[feature];
}

export function getRequiredTierForFeature(
  feature: PaidFeatureKey,
): 'PRO_DRIVER' | 'FLEET_PRO' {
  return feature === 'FLEET_MANAGEMENT' ? 'FLEET_PRO' : 'PRO_DRIVER';
}

/**
 * Basic single-stop routing and every safety feature remain free forever.
 * Non-safety convenience tools, multi-stop routing, and fleet features require Pro Driver or Fleet Pro.
 */
export function hasFeatureAccess(
  tier: SubscriptionTier,
  feature: PaidFeatureKey,
): boolean {
  if (tier === 'FLEET_PRO') return true;
  if (tier === 'PRO_DRIVER') {
    return feature !== 'FLEET_MANAGEMENT';
  }
  return false;
}

interface SubscriptionState {
  tier: SubscriptionTier;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  trialActivated: boolean;
  setPlanTier: (tier: SubscriptionTier) => void;
  setBillingCycle: (cycle: 'MONTHLY' | 'ANNUAL') => void;
  activateTrialOrPlan: (targetTier: 'PRO_DRIVER' | 'FLEET_PRO') => void;
  resetSubscription: () => void;
}

export const useSubscriptionStore = create<SubscriptionState>()(
  persist(
    (set) => ({
      tier: 'FREE',
      billingCycle: 'MONTHLY',
      trialActivated: false,
      setPlanTier: (tier) => set({ tier }),
      setBillingCycle: (billingCycle) => set({ billingCycle }),
      activateTrialOrPlan: (targetTier) =>
        set({
          tier: targetTier,
          trialActivated: true,
        }),
      resetSubscription: () =>
        set({
          tier: 'FREE',
          billingCycle: 'MONTHLY',
          trialActivated: false,
        }),
    }),
    {
      name: 'community-subscription-v1',
      storage: createJSONStorage(() => safeStorage),
    },
  ),
);
