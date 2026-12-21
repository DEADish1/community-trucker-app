import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { persistFuelPriceUpdate } from '../services/firebaseService';
import {
  summarizeFuelCardReports,
  useAppStore,
} from '../store/useAppStore';
import { useFleetStore } from '../store/useFleetStore';
import {
  hasFeatureAccess,
  useSubscriptionStore,
} from '../store/useSubscriptionStore';
import { AppTheme } from '../theme/theme';
import {
  AVAILABLE_FLEET_CARDS,
  FleetCardNetwork,
  FuelCardReport,
} from '../types/models';
import DropdownSelect, { DropdownOption } from './DropdownSelect';
import SubscriptionPaywallModal from './SubscriptionPaywallModal';

export { summarizeFuelCardReports, type FuelCardSummaryEntry } from '../store/useAppStore';

type CardOutcomeValue = 'WORKED' | 'DECLINED';

const CARD_OUTCOME_OPTIONS: readonly DropdownOption<CardOutcomeValue>[] = [
  {
    value: 'WORKED',
    label: '✅ Yes — Fleet Card Worked',
    subtitle: 'Authorized at fuel island or cashier desk',
  },
  {
    value: 'DECLINED',
    label: '❌ No — Card Did Not Work / Declined',
    subtitle: 'Not accepted or pump/system rejected card',
  },
];

interface FuelCardReportSectionProps {
  stationId: string;
  reports?: FuelCardReport[];
  theme: AppTheme;
  onReportSaved?: (nextReports: FuelCardReport[]) => void;
}

const EMPTY_CARD_REPORTS: FuelCardReport[] = [];

/**
 * Displays reported fleet card acceptance at a fuel station and lets drivers log
 * whether their fleet card worked plus which fuel card they used via dropdown menus.
 */
export default function FuelCardReportSection({
  stationId,
  reports,
  theme,
  onReportSaved,
}: FuelCardReportSectionProps) {
  const addFuelCardReport = useAppStore((s) => s.addFuelCardReport);
  const overrideReports = useAppStore((s) => s.fuelCardOverrides[stationId]);
  const storeStationReports = overrideReports ?? reports ?? EMPTY_CARD_REPORTS;
  const myFleetCards = useFleetStore((s) => s.fleetSettings.fleetCardNetworks);
  const subscriptionTier = useSubscriptionStore((s) => s.tier);
  const canUseCardReports = hasFeatureAccess(subscriptionTier, 'COMMERCIAL_TOOLS');

  const [cardOutcome, setCardOutcome] = useState<CardOutcomeValue | null>(null);
  const [selectedCard, setSelectedCard] = useState<FleetCardNetwork | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [showPaywall, setShowPaywall] = useState(false);

  const cardOptions = useMemo<DropdownOption<FleetCardNetwork>[]>(
    () =>
      AVAILABLE_FLEET_CARDS.map((card) => ({
        value: card,
        label: card,
        subtitle: myFleetCards.includes(card) ? 'Configured in your Fleet Settings' : undefined,
      })),
    [myFleetCards],
  );

  const summary = useMemo(
    () => summarizeFuelCardReports(storeStationReports),
    [storeStationReports],
  );

  const canSubmit = cardOutcome !== null && selectedCard !== null;

  const handleSaveReport = () => {
    if (!cardOutcome || !selectedCard) return;
    const worked = cardOutcome === 'WORKED';
    addFuelCardReport(stationId, selectedCard, worked);
    const updatedReports =
      useAppStore.getState().fuelCardOverrides[stationId] ?? storeStationReports;
    void persistFuelPriceUpdate(stationId, {
      fleetCardReports: updatedReports,
    }).catch(() => {});
    onReportSaved?.(updatedReports);
    setSavedBanner(
      worked
        ? `Saved: ${selectedCard} worked at this station.`
        : `Saved: ${selectedCard} did not work here.`,
    );
    setCardOutcome(null);
    setSelectedCard(null);
  };

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
      ]}
    >
      <Text style={[styles.eyebrow, { color: theme.textMuted }]}>
        FLEET FUEL CARD REPORTS
      </Text>

      {summary.length > 0 ? (
        <View style={styles.badgeWrap}>
          {summary.map((entry) => {
            const mostlyWorked = entry.workedCount >= entry.declinedCount;
            const badgeColor = mostlyWorked ? theme.success : theme.danger;
            return (
              <View
                key={entry.cardNetwork}
                style={[
                  styles.badge,
                  { backgroundColor: theme.surface, borderColor: badgeColor },
                ]}
              >
                <Text style={{ color: badgeColor, fontWeight: '900', fontSize: 12 }}>
                  {mostlyWorked ? '✓' : '✕'} {entry.cardNetwork} (
                  {entry.workedCount > 0 ? `${entry.workedCount} worked` : ''}
                  {entry.workedCount > 0 && entry.declinedCount > 0 ? ' / ' : ''}
                  {entry.declinedCount > 0 ? `${entry.declinedCount} declined` : ''})
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
          No fleet card reports yet — share whether your fuel card worked here.
        </Text>
      )}

      {canUseCardReports ? (
        <>
          <View style={styles.dropdownGroup}>
            <DropdownSelect
              label="Did your fleet card work?"
              placeholder="Select Worked or Did Not Work..."
              value={cardOutcome}
              options={CARD_OUTCOME_OPTIONS}
              onChange={(val) => {
                setCardOutcome(val);
                setSavedBanner(null);
              }}
              theme={theme}
              searchable={false}
            />

            <DropdownSelect
              label={`Fuel Card Type (${AVAILABLE_FLEET_CARDS.length} available)`}
              placeholder="Select fleet fuel card..."
              value={selectedCard}
              options={cardOptions}
              onChange={(val) => {
                setSelectedCard(val);
                setSavedBanner(null);
              }}
              theme={theme}
              searchable
            />
          </View>

          <Pressable
            disabled={!canSubmit}
            onPress={handleSaveReport}
            style={[
              styles.submitBtn,
              {
                backgroundColor: canSubmit ? theme.primary : theme.surface,
                borderColor: canSubmit ? theme.primary : theme.border,
              },
            ]}
          >
            <Text
              style={{
                color: canSubmit ? '#FFFFFF' : theme.textMuted,
                fontWeight: '900',
                fontSize: 13,
              }}
            >
              💳 Log Fleet Card Result
            </Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          onPress={() => setShowPaywall(true)}
          style={[
            styles.submitBtn,
            { backgroundColor: theme.surface, borderColor: theme.primary },
          ]}
        >
          <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 13 }}>
            🔒 Unlock Fleet Card Logging (Pro Driver)
          </Text>
        </Pressable>
      )}

      {savedBanner && (
        <Text style={{ color: theme.success, fontSize: 12, fontWeight: '800' }}>
          ✓ {savedBanner}
        </Text>
      )}

      <SubscriptionPaywallModal
        visible={showPaywall}
        lockedFeature="COMMERCIAL_TOOLS"
        theme={theme}
        onClose={() => setShowPaywall(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  dropdownGroup: {
    gap: 8,
  },
  submitBtn: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
