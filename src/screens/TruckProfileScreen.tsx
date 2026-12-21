import React, { useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MODAL_TOP_PADDING } from '../components/modalLayout';
import TruckSpecsForm, { TruckSpecsFormHandle } from '../components/TruckSpecsForm';
import { useAppStore } from '../store/useAppStore';
import { useTruckStore } from '../store/useTruckStore';
import { getTheme } from '../theme/theme';
import { TRUCK_CLASS_LABELS, TruckProfile } from '../types/models';

interface TruckProfileScreenProps {
  onClose: () => void;
  onOpenFleetSettings?: () => void;
}

function formatHeight(inches: number): string {
  const ft = Math.floor(inches / 12);
  const rem = inches % 12;
  return `${ft}'${rem}"`;
}

export default function TruckProfileScreen({
  onClose,
  onOpenFleetSettings,
}: TruckProfileScreenProps) {
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = getTheme(themeMode);

  const profiles = useTruckStore((s) => s.profiles);
  const activeProfileId = useTruckStore((s) => s.activeProfileId);
  const setActiveProfile = useTruckStore((s) => s.setActiveProfile);
  const addProfile = useTruckStore((s) => s.addProfile);
  const updateProfile = useTruckStore((s) => s.updateProfile);
  const deleteProfile = useTruckStore((s) => s.deleteProfile);

  const [editing, setEditing] = useState<TruckProfile | 'new' | null>(() =>
    profiles.length === 0 ? 'new' : null,
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const formRef = useRef<TruckSpecsFormHandle | null>(null);
  const isFormOpen = editing !== null || profiles.length === 0;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>Truck Profiles</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {onOpenFleetSettings && (
              <Pressable
                onPress={onOpenFleetSettings}
                style={[styles.closeBtn, { backgroundColor: '#4F46E5' }]}
              >
                <Text style={[styles.closeText, { color: '#FFFFFF' }]}>
                  🏢 Fleet Settings
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                if (isFormOpen && formRef.current) {
                  // Auto-save the active form when tapping Done / Save so edits are never lost
                  formRef.current.submit();
                  return;
                }
                onClose();
              }}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: isFormOpen ? theme.primary : theme.surfaceElevated,
                },
              ]}
            >
              <Text
                style={[
                  styles.closeText,
                  { color: isFormOpen ? theme.primaryText : theme.text },
                ]}
              >
                {isFormOpen ? 'Save' : 'Done'}
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
          persistentScrollbar
          contentContainerStyle={styles.content}
        >
          {editing !== null || profiles.length === 0 ? (
            <View style={{ gap: 12 }}>
              {profiles.length === 0 && (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: '#78350F',
                      borderColor: '#F59E0B',
                    },
                  ]}
                >
                  <Text style={[styles.rigName, { color: '#FFFFFF' }]}>
                    Enter Your Truck Details
                  </Text>
                  <Text style={[styles.specs, { color: '#FEF3C7' }]}>
                    Add your rig height, weight, width, length, axles, and hazmat class so routing, low-bridge alerts, and fuel canopy checks match your actual truck.
                  </Text>
                </View>
              )}
              <TruckSpecsForm
                formRef={formRef}
                initialProfile={editing === 'new' || editing === null ? undefined : editing}
                theme={theme}
                onCancel={() => {
                  if (profiles.length === 0) {
                    onClose();
                  } else {
                    setEditing(null);
                  }
                }}
                onSave={(data) => {
                  if (editing === 'new' || editing === null) {
                    addProfile(data);
                    setSavedNotice(`Saved "${data.name}" — routing & alerts updated.`);
                  } else {
                    updateProfile({ ...data, id: editing.id });
                    setSavedNotice(`Updated "${data.name}".`);
                  }
                  setEditing(null);
                }}
              />
            </View>
          ) : (
            <>
              {savedNotice && (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: '#14532D',
                      borderColor: '#22C55E',
                      paddingVertical: 12,
                    },
                  ]}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>
                    ✓ {savedNotice}
                  </Text>
                </View>
              )}
              {profiles.map((p) => {
                const isActive = p.id === activeProfileId;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setActiveProfile(p.id)}
                    style={[
                      styles.card,
                      {
                        backgroundColor: theme.surface,
                        borderColor: isActive ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <Text style={[styles.rigName, { color: theme.text }]}>
                        {p.name}
                      </Text>
                      {isActive && (
                        <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                          <Text style={[styles.badgeText, { color: theme.primaryText }]}>
                            ACTIVE
                          </Text>
                        </View>
                      )}
                    </View>

                    <Text style={[styles.specs, { color: theme.textMuted }]}>
                      {p.truckClass ? `${TRUCK_CLASS_LABELS[p.truckClass]} · ` : ''}
                      {formatHeight(p.heightInches)} H · {formatHeight(p.widthInches)} W ·{' '}
                      {(p.weightLbs / 1000).toFixed(1)}k lbs · {p.lengthFeet}ft ·{' '}
                      {p.axleCount} axles · Hazmat: {p.hazmatClass}
                      {p.hazmatClass !== 'None' && p.tunnelCategory && p.tunnelCategory !== 'None'
                        ? ` (Tunnel ${p.tunnelCategory})`
                        : ''}
                    </Text>

                    <View style={styles.cardActions}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setSavedNotice(null);
                          setEditing(p);
                        }}
                        style={[
                          styles.smallBtn,
                          {
                            borderColor: theme.primary,
                            backgroundColor: theme.surfaceElevated,
                          },
                        ]}
                      >
                        <Text style={[styles.smallBtnText, { color: theme.primary }]}>
                          ✏️ Edit
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setSavedNotice(null);
                          deleteProfile(p.id);
                        }}
                        style={[styles.smallBtn, { borderColor: theme.danger }]}
                      >
                        <Text style={[styles.smallBtnText, { color: theme.danger }]}>
                          Delete
                        </Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => setEditing('new')}
                style={[styles.addBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={[styles.addBtnText, { color: theme.primaryText }]}>
                  + Add New Truck Profile
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: MODAL_TOP_PADDING,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
  },
  closeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  closeText: {
    fontSize: 15,
    fontWeight: '800',
  },
  content: {
    padding: 16,
    paddingBottom: 80,
    gap: 14,
  },
  card: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 16,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rigName: {
    fontSize: 17,
    fontWeight: '800',
    flex: 1,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900',
  },
  specs: {
    fontSize: 14,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  smallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  smallBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  addBtn: {
    minHeight: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  addBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
