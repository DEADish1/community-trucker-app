export type ThemeMode = 'day' | 'night';

export interface AppTheme {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceElevated: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryText: string;
  danger: string;
  warning: string;
  success: string;
  info: string;
  chipBg: string;
  chipActiveBg: string;
  chipActiveText: string;
  mapStyle: 'light' | 'dark';
}

export const DAY_THEME: AppTheme = {
  mode: 'day',
  bg: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FAFC',
  text: '#0F172A',
  textMuted: '#475569',
  border: '#CBD5E1',
  primary: '#1D4ED8',
  primaryText: '#FFFFFF',
  danger: '#DC2626',
  warning: '#D97706',
  success: '#15803D',
  info: '#0284C7',
  chipBg: '#FFFFFF',
  chipActiveBg: '#0F172A',
  chipActiveText: '#FFFFFF',
  mapStyle: 'light',
};

export const NIGHT_THEME: AppTheme = {
  mode: 'night',
  bg: '#090D16',
  surface: '#111827',
  surfaceElevated: '#1F2937',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  border: '#334155',
  primary: '#3B82F6',
  primaryText: '#FFFFFF',
  danger: '#EF4444',
  warning: '#F59E0B',
  success: '#22C55E',
  info: '#38BDF8',
  chipBg: '#1E293B',
  chipActiveBg: '#FACC15',
  chipActiveText: '#0F172A',
  mapStyle: 'dark',
};

export const getTheme = (mode: ThemeMode): AppTheme =>
  mode === 'night' ? NIGHT_THEME : DAY_THEME;
