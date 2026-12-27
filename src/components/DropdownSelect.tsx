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
import { AppTheme } from '../theme/theme';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
}

interface DropdownSelectProps<T extends string = string> {
  label: string;
  placeholder: string;
  value: T | null;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  theme: AppTheme;
  searchable?: boolean;
}

/**
 * Reusable accessible dropdown menu that renders an inline selector trigger
 * paired with a scrollable modal menu list for touch devices.
 */
export default function DropdownSelect<T extends string = string>({
  label,
  placeholder,
  value,
  options,
  onChange,
  theme,
  searchable,
}: DropdownSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState('');

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const showSearch = searchable ?? options.length > 8;
  const visibleOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle ?? '').toLowerCase().includes(q),
    );
  }, [filterText, options]);

  const handleOpen = () => {
    setFilterText('');
    setOpen(true);
  };

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      <Pressable
        onPress={handleOpen}
        style={[
          styles.trigger,
          {
            backgroundColor: theme.surface,
            borderColor: selectedOption ? theme.primary : theme.border,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.triggerText,
            { color: selectedOption ? theme.text : theme.textMuted },
          ]}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </Text>
        <Text style={[styles.chevron, { color: theme.textMuted }]}>▾</Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.menuCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.menuHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.menuTitle, { color: theme.text }]}>{label}</Text>
              <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
                <Text style={{ color: theme.link, fontWeight: '800', fontSize: 13 }}>
                  Close
                </Text>
              </Pressable>
            </View>

            {showSearch && (
              <TextInput
                value={filterText}
                onChangeText={setFilterText}
                placeholder="Filter fuel cards..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.searchInput,
                  {
                    color: theme.text,
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                  },
                ]}
              />
            )}

            <ScrollView style={styles.optionList}>
              {visibleOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    style={[
                      styles.optionRow,
                      {
                        borderBottomColor: theme.border,
                        backgroundColor: isSelected ? theme.surfaceElevated : 'transparent',
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: isSelected ? theme.link : theme.text,
                          fontWeight: isSelected ? '900' : '700',
                          fontSize: 14,
                        }}
                      >
                        {opt.label}
                      </Text>
                      {opt.subtitle && (
                        <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 1 }}>
                          {opt.subtitle}
                        </Text>
                      )}
                    </View>
                    {isSelected && (
                      <Text style={{ color: theme.link, fontWeight: '900', fontSize: 15 }}>
                        ✓
                      </Text>
                    )}
                  </Pressable>
                );
              })}
              {visibleOptions.length === 0 && (
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  No matching options.
                </Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 5,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  trigger: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  triggerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  chevron: {
    fontSize: 15,
    fontWeight: '900',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  menuCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '78%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  searchInput: { minHeight: 44, justifyContent:'center',
    margin: 12,
    marginBottom: 4,
    height: 40,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  optionList: {
    maxHeight: 360,
  },
  optionRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    textAlign: 'center',
    padding: 18,
    fontSize: 13,
    fontWeight: '600',
  },
});
