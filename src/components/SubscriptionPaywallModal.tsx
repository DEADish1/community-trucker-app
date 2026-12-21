import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getFeatureTitle,
  getRequiredTierForFeature,
  PaidFeatureKey,
  SUBSCRIPTION_PLANS,
  SubscriptionTier,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { AppTheme } from '../theme/theme';
import AccountAuthModal from './AccountAuthModal';
import { MODAL_TOP_PADDING } from './modalLayout';

interface SubscriptionPaywallModalProps {
  visible: boolean;
  lockedFeature?: PaidFeatureKey | null;
  theme: AppTheme;
  onClose: () => void;
  onUnlocked?: () => void;
}

/**
 * Presents Free (single-stop & safety), Pro Driver, and Fleet Pro plan options
 * whenever a driver opens Plans or taps a non-safety / multi-stop / fleet feature.
 */
export default function SubscriptionPaywallModal({
  visible,
  lockedFeature,
  theme,
  onClose,
  onUnlocked,
}: SubscriptionPaywallModalProps) {
  const tier = useSubscriptionStore((s) => s.tier);
  const billingCycle = useSubscriptionStore((s) => s.billingCycle);
  const trialActivated = useSubscriptionStore((s) => s.trialActivated);
  const setPlanTier = useSubscriptionStore((s) => s.setPlanTier);
  const setBillingCycle = useSubscriptionStore((s) => s.setBillingCycle);
  const activateTrialOrPlan = useSubscriptionStore((s) => s.activateTrialOrPlan);
  const [showFleetLogin, setShowFleetLogin] = useState(false);

  const recommendedTier: SubscriptionTier | null = lockedFeature
    ? getRequiredTierForFeature(lockedFeature)
    : null;

  const handleSelectPlan = (planId: SubscriptionTier) => {
    if (planId === 'FREE') {
      setPlanTier('FREE');
      onClose();
      return;
    }
    activateTrialOrPlan(planId);
    onClose();
    onUnlocked?.();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>
              Plans & Upgrades
            </Text>
            <Text style={{ color: theme.success, fontSize: 12, fontWeight: '800' }}>
              Safety & single-stop routing are always free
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
          {lockedFeature && (
            <View
              style={[
                styles.lockBanner,
                { backgroundColor: '#1E293B', borderColor: theme.primary },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14 }}>
                🔒 {getFeatureTitle(lockedFeature)}
              </Text>
              <Text style={{ color: '#CBD5E1', fontSize: 12, fontWeight: '600' }}>
                Basic single-stop routing and all safety tools remain free. Unlock{' '}
                {recommendedTier === 'FLEET_PRO' ? 'Fleet Pro' : 'Pro Driver or Fleet Pro'}{' '}
                to use this feature.
              </Text>
              <Pressable
                onPress={() => setShowFleetLogin(true)}
                style={{
                  marginTop: 6,
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 9,
                  backgroundColor: '#4F46E5',
                  alignSelf: 'flex-start',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 12 }}>
                  🚛 Fleet Driver? Sign In with Fleet + Truck #
                </Text>
              </Pressable>
            </View>
          )}

          {/* Monthly / Annual Billing Toggle */}
          <View
            style={[
              styles.billingRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {(['MONTHLY', 'ANNUAL'] as const).map((cycle) => {
              const active = billingCycle === cycle;
              return (
                <Pressable
                  key={cycle}
                  onPress={() => setBillingCycle(cycle)}
                  style={[
                    styles.billingBtn,
                    {
                      backgroundColor: active ? theme.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : theme.textMuted,
                      fontWeight: '900',
                      fontSize: 13,
                    }}
                  >
                    {cycle === 'MONTHLY' ? 'Monthly Billing' : 'Annual (Save 25%)'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrent = tier === plan.id;
            const isRecommended = recommendedTier === plan.id;
            const priceText =
              billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
            const actionLabel = isCurrent
              ? '✓ Current Plan'
              : plan.id === 'FREE'
                ? 'Switch to Free'
                : !trialActivated
                  ? `Start 7-Day Free Trial · ${plan.name}`
                  : `Upgrade to ${plan.name}`;

            return (
              <View
                key={plan.id}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: isCurrent
                      ? theme.success
                      : isRecommended
                        ? plan.badgeColor
                        : theme.border,
                  },
                ]}
              >
                <View style={styles.planTopRow}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.badgeRow}>
                      <Text style={[styles.planName, { color: theme.text }]}>
                        {plan.name}
                      </Text>
                      {isRecommended && !isCurrent && (
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: plan.badgeColor },
                          ]}
                        >
                          <Text style={styles.badgeText}>NEEDED</Text>
                        </View>
                      )}
                      {isCurrent && (
                        <View
                          style={[styles.badge, { backgroundColor: theme.success }]}
                        >
                          <Text style={styles.badgeText}>ACTIVE</Text>
                        </View>
                      )}
                    </View>
                    <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
                      {plan.tagline}
                    </Text>
                  </View>
                  <Text style={[styles.price, { color: plan.badgeColor }]}>
                    {priceText}
                  </Text>
                </View>

                <View style={{ gap: 5 }}>
                  {plan.highlights.map((item) => (
                    <Text
                      key={item}
                      style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}
                    >
                      • {item}
                    </Text>
                  ))}
                </View>

                <Pressable
                  disabled={isCurrent}
                  onPress={() => handleSelectPlan(plan.id)}
                  style={[
                    styles.selectBtn,
                    {
                      backgroundColor: isCurrent
                        ? theme.surfaceElevated
                        : plan.id === 'FREE'
                          ? theme.surfaceElevated
                          : plan.badgeColor,
                      borderColor: isCurrent ? theme.success : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        isCurrent || plan.id === 'FREE' ? theme.text : '#FFFFFF',
                      fontWeight: '900',
                      fontSize: 14,
                    }}
                  >
                    {actionLabel}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      </View>
      <AccountAuthModal
        visible={showFleetLogin}
        initialTab="FLEET_TRUCK"
        theme={theme}
        onClose={() => setShowFleetLogin(false)}
        onSignedIn={(mode) => {
          setShowFleetLogin(false);
          if (mode === 'FLEET_TRUCK') {
            onClose();
            onUnlocked?.();
          }
        }}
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
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  title: { fontSize: 21, fontWeight: '900' },
  closeBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  lockBanner: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    gap: 4,
  },
  billingRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  billingBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 15,
    gap: 10,
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  planName: { fontSize: 17, fontWeight: '900' },
  price: { fontSize: 18, fontWeight: '900' },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  selectBtn: {
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
