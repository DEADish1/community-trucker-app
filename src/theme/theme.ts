export const palette = {
  charcoal: '#1A1A16',
  ivory: '#F8F1E3',
  orange: '#FE6C16',
  graphite: '#2C2C26',
  stone: '#625D51',
  linen: '#CBC3B3',
  paper: '#FFFDF7',
  rust: '#A73D09',
  sand: '#E3D6BA',
  sage: '#C9C59D',
  olive: '#72774C',
  highway: '#FAE484',
  umber: '#786341',
  amber: '#FFBF32',
  hazard: '#A83224',
  confirmed: '#3E613B',
} as const;

export type ThemeMode = 'day' | 'night';
const p = palette;
const shared = {
  primary: p.orange,
  primaryText: p.charcoal,
  danger: p.hazard,
  warning: p.amber,
  success: p.confirmed,
  info: p.graphite,
};

export const DAY_THEME = {
  ...shared,
  mode: 'day',
  mapStyle: 'light',
  bg: p.ivory,
  surface: p.paper,
  surfaceElevated: p.ivory,
  text: p.charcoal,
  textMuted: p.stone,
  border: p.linen,
  link: p.rust,
  positive: p.confirmed,
  negative: p.hazard,
  chipBg: p.paper,
  chipActiveBg: p.charcoal,
  chipActiveText: p.ivory,
} as const;

export const NIGHT_THEME = {
  ...shared,
  mode: 'night',
  mapStyle: 'dark',
  bg: p.charcoal,
  surface: p.graphite,
  surfaceElevated: p.charcoal,
  text: p.ivory,
  textMuted: p.linen,
  border: p.stone,
  link: p.orange,
  positive: p.sage,
  negative: p.amber,
  chipBg: p.graphite,
  chipActiveBg: p.orange,
  chipActiveText: p.charcoal,
} as const;

export type AppTheme = typeof DAY_THEME | typeof NIGHT_THEME;
export const getTheme = (mode: ThemeMode): AppTheme => (mode === 'night' ? NIGHT_THEME : DAY_THEME);
