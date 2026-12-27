import React, { useImperativeHandle, useState } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppTheme } from '../theme/theme';
import {
  HAZMAT_CLASS_LABELS,
  HazmatClass,
  TRUCK_CLASS_LABELS,
  TruckClassification,
  TruckProfile,
  TunnelCategory,
} from '../types/models';

const TRUCK_CLASS_OPTIONS: TruckClassification[] = [
  'TRACTOR_TRAILER_53',
  'REEFER',
  'FLATBED',
  'TANKER',
  'DOUBLES_TRIPLES',
  'BOX_TRUCK',
  'DUMP_TRUCK',
  'CAR_HAULER',
  'LOWBOY_OVERSIZE',
  'DAY_CAB',
  'OTHER',
];

const HAZMAT_OPTIONS: HazmatClass[] = [
  'None',
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Harmful to Water',
  'Other',
];

const TUNNEL_OPTIONS: TunnelCategory[] = ['None', 'B', 'C', 'D', 'E'];

export interface TruckSpecsFormHandle {
  submit: () => boolean;
}

interface TruckSpecsFormProps {
  initialProfile?: TruckProfile;
  theme: AppTheme;
  onSave: (data: Omit<TruckProfile, 'id'>) => void;
  onCancel: () => void;
  formRef?: React.RefObject<TruckSpecsFormHandle | null>;
}

function parseCleanNumber(raw: string, fallback = 0): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return fallback;
  const num = Number(cleaned);
  return Number.isNaN(num) ? NaN : num;
}

export default function TruckSpecsForm({
  initialProfile,
  theme,
  onSave,
  onCancel,
  formRef,
}: TruckSpecsFormProps) {
  const initialTotalInches = Math.round(initialProfile?.heightInches ?? 162);
  const initialTotalWidthInches = Math.round(initialProfile?.widthInches ?? 102);
  const [name, setName] = useState(initialProfile?.name ?? '');
  const [truckClass, setTruckClass] = useState<TruckClassification>(
    initialProfile?.truckClass ?? 'TRACTOR_TRAILER_53',
  );
  const [heightFeet, setHeightFeet] = useState(
    String(Math.floor(initialTotalInches / 12)),
  );
  const [heightInchesPart, setHeightInchesPart] = useState(
    String(initialTotalInches % 12),
  );
  const [weightLbs, setWeightLbs] = useState(
    String(initialProfile?.weightLbs ?? 80000),
  );
  const [widthFeet, setWidthFeet] = useState(
    String(Math.floor(initialTotalWidthInches / 12)),
  );
  const [widthInchesPart, setWidthInchesPart] = useState(
    String(initialTotalWidthInches % 12),
  );
  const [lengthFeet, setLengthFeet] = useState(
    String(initialProfile?.lengthFeet ?? 70),
  );
  const [axleCount, setAxleCount] = useState(
    String(initialProfile?.axleCount ?? 5),
  );
  const [hazmatClass, setHazmatClass] = useState<HazmatClass>(
    initialProfile?.hazmatClass ?? 'None',
  );
  const [tunnelCategory, setTunnelCategory] = useState<TunnelCategory>(
    initialProfile?.tunnelCategory ?? 'None',
  );
  const [error, setError] = useState<string | null>(null);

  const parsedFt = parseCleanNumber(heightFeet, 0);
  const parsedIn = parseCleanNumber(heightInchesPart, 0);
  const previewTotalInches =
    !Number.isNaN(parsedFt) && !Number.isNaN(parsedIn)
      ? Math.round(parsedFt * 12 + parsedIn)
      : null;

  const parsedWidthFt = parseCleanNumber(widthFeet, 0);
  const parsedWidthIn = parseCleanNumber(widthInchesPart, 0);
  const previewTotalWidthInches =
    !Number.isNaN(parsedWidthFt) && !Number.isNaN(parsedWidthIn)
      ? Math.round(parsedWidthFt * 12 + parsedWidthIn)
      : null;

  const handleSubmit = (): boolean => {
    Keyboard.dismiss();
    const ft = parseCleanNumber(heightFeet, 0);
    const inc = parseCleanNumber(heightInchesPart, 0);
    const h = Math.round(ft * 12 + inc);
    const wft = parseCleanNumber(widthFeet, 0);
    const winc = parseCleanNumber(widthInchesPart, 0);
    const wi = Math.round(wft * 12 + winc);
    const w = Math.round(parseCleanNumber(weightLbs, 0));
    const l = parseCleanNumber(lengthFeet, 0);
    const a = Math.round(parseCleanNumber(axleCount, 0));

    if (Number.isNaN(ft) || Number.isNaN(inc) || ft < 0 || inc < 0 || h <= 0) {
      setError('Enter a valid height (ft and in must be positive).');
      return false;
    }
    if (Number.isNaN(wft) || Number.isNaN(winc) || wft < 0 || winc < 0 || wi <= 0) {
      setError('Enter a valid width (ft and in must be positive).');
      return false;
    }
    if ([w, l, a].some((n) => Number.isNaN(n) || n <= 0)) {
      setError('Weight, length, and axles must be positive numbers.');
      return false;
    }

    const resolvedName = name.trim() || TRUCK_CLASS_LABELS[truckClass];

    setError(null);
    onSave({
      name: resolvedName,
      truckClass,
      heightInches: h,
      weightLbs: w,
      widthInches: wi,
      lengthFeet: l,
      axleCount: a,
      trailerCount: truckClass === 'DOUBLES_TRIPLES' ? 2 : undefined,
      hazmatClass,
      tunnelCategory: hazmatClass === 'None' ? 'None' : tunnelCategory,
    });
    return true;
  };

  useImperativeHandle(formRef, () => ({
    submit: handleSubmit,
  }));

  return (
    <View style={[styles.form, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
      <Text style={[styles.label, { color: theme.textMuted }]}>Rig Name</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="2024 Freightliner + 53ft Dry Van"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
      />

      <Text style={[styles.label, { color: theme.textMuted }]}>Truck Classification</Text>
      <View style={styles.hazmatRow}>
        {TRUCK_CLASS_OPTIONS.map((opt) => {
          const active = truckClass === opt;
          return (
            <Pressable
              key={opt}
              onPress={() => setTruckClass(opt)}
              style={[
                styles.hazmatChip,
                {
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? theme.primaryText : theme.text,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {TRUCK_CLASS_LABELS[opt]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: theme.textMuted }]}>Height (ft & in)</Text>
        {previewTotalInches !== null && previewTotalInches > 0 && (
          <Text style={[styles.heightPreview, { color: theme.link }]}>
            {Math.floor(previewTotalInches / 12)}&apos; {previewTotalInches % 12}&quot; ({previewTotalInches} in)
          </Text>
        )}
      </View>
      <View style={styles.row}>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Feet (ft)</Text>
          <TextInput
            value={heightFeet}
            onChangeText={setHeightFeet}
            keyboardType="numeric"
            placeholder="13"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Inches (in)</Text>
          <TextInput
            value={heightInchesPart}
            onChangeText={setHeightInchesPart}
            keyboardType="numeric"
            placeholder="6"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
      </View>

      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: theme.textMuted }]}>Width (ft & in)</Text>
        {previewTotalWidthInches !== null && previewTotalWidthInches > 0 && (
          <Text style={[styles.heightPreview, { color: theme.link }]}>
            {Math.floor(previewTotalWidthInches / 12)}&apos; {previewTotalWidthInches % 12}&quot; ({previewTotalWidthInches} in)
          </Text>
        )}
      </View>
      <View style={styles.row}>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Feet (ft)</Text>
          <TextInput
            value={widthFeet}
            onChangeText={setWidthFeet}
            keyboardType="numeric"
            placeholder="8"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Inches (in)</Text>
          <TextInput
            value={widthInchesPart}
            onChangeText={setWidthInchesPart}
            keyboardType="numeric"
            placeholder="6"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Weight (lbs)</Text>
          <TextInput
            value={weightLbs}
            onChangeText={setWeightLbs}
            keyboardType="numeric"
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Length (ft)</Text>
          <TextInput
            value={lengthFeet}
            onChangeText={setLengthFeet}
            keyboardType="numeric"
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
        <View style={styles.col}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Axles</Text>
          <TextInput
            value={axleCount}
            onChangeText={setAxleCount}
            keyboardType="numeric"
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          />
        </View>
      </View>

      <Text style={[styles.label, { color: theme.textMuted }]}>
        Hazardous Materials (Hazmat Class)
      </Text>
      <View style={styles.hazmatRow}>
        {HAZMAT_OPTIONS.map((opt) => {
          const active = hazmatClass === opt;
          return (
            <Pressable
              key={opt}
              onPress={() => setHazmatClass(opt)}
              style={[
                styles.hazmatChip,
                {
                  backgroundColor: active ? (opt === 'None' ? theme.primary : theme.danger) : theme.surface,
                  borderColor: active ? (opt === 'None' ? theme.primary : theme.danger) : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? (opt==='None' ? theme.primaryText : '#F8F1E3') : theme.text,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {HAZMAT_CLASS_LABELS[opt]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {hazmatClass !== 'None' && (
        <>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            Hazmat Tunnel Restriction Category
          </Text>
          <View style={styles.hazmatRow}>
            {TUNNEL_OPTIONS.map((opt) => {
              const active = tunnelCategory === opt;
              return (
                <Pressable
                  key={opt}
                  onPress={() => setTunnelCategory(opt)}
                  style={[
                    styles.hazmatChip,
                    {
                      backgroundColor: active ? theme.danger : theme.surface,
                      borderColor: active ? theme.danger : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? (opt==='None' ? theme.primaryText : '#F8F1E3') : theme.text,
                      fontWeight: '800',
                      fontSize: 12,
                    }}
                  >
                    {opt === 'None' ? 'No Tunnel Code' : `Tunnel ${opt}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {error && <Text style={[styles.error, { color: theme.negative }]}>{error}</Text>}

      <View style={styles.actions}>
        <Pressable
          onPress={onCancel}
          style={[styles.btn, { borderColor: theme.border, borderWidth: 1 }]}
        >
          <Text style={[styles.btnText, { color: theme.text }]}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={handleSubmit}
          style={[styles.btn, { backgroundColor: theme.primary }]}
        >
          <Text style={[styles.btnText, { color: theme.primaryText }]}>
            {initialProfile ? 'Save Changes' : 'Save Truck'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  heightPreview: {
    fontSize: 12,
    fontWeight: '800',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: { minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  col: {
    flex: 1,
    gap: 4,
  },
  hazmatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hazmatChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  error: {
    fontSize: 13,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
