import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { AppTheme, palette as p } from '../theme/theme';

type Props = React.PropsWithChildren<{
  title: string;
  theme: AppTheme;
  icon: React.ComponentProps<typeof Icon>['name'];
  onClose?: () => void;
  action?: { label: string; press: () => void };
}>;

export default function DriverPage({ title, icon, onClose, action, theme, children }: Props) {
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <View style={styles.bar}>
        <Icon name={icon} color={p.orange} size={25} />
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          adjustsFontSizeToFit
          style={styles.title}
        >
          {title}
        </Text>
        {action && (
          <Pressable accessibilityRole="button" onPress={action.press} style={styles.action}>
            <Text maxFontSizeMultiplier={1.3} style={styles.actionText}>
              {action.label}
            </Text>
          </Pressable>
        )}
        {onClose && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.close}
            onPress={onClose}
          >
            <Icon name="close" color={p.ivory} size={23} />
          </Pressable>
        )}
      </View>
      <KeyboardAvoidingView
        style={[styles.body, { backgroundColor: theme.bg }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SafeAreaView style={[styles.body, styles.column]} edges={['bottom']}>
          {children}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: p.charcoal },
  bar: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 15,
  },
  title: { flex: 1, fontSize: 22, letterSpacing: -0.65, fontWeight: '900', color: p.ivory },
  action: {
    paddingHorizontal: 13,
    borderRadius: 11,
    backgroundColor: p.orange,
    minHeight: 44,
    justifyContent: 'center',
  },
  actionText: { fontSize: 15, fontWeight: '800', color: p.charcoal },
  close: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: p.graphite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  column: { width: '100%', maxWidth: 850, alignSelf: 'center' },
});
