import { Dimensions, Platform, useWindowDimensions } from 'react-native';

function isIosNotchOrIslandPhone(): boolean {
  if (Platform.OS !== 'ios' || Platform.isPad) return false;
  const { width, height } = Dimensions.get('window');
  return Math.max(width, height) >= 812;
}

/**
 * Reactive safe top offset that recalculates dynamically on rotation and iPad Split View / Stage Manager resizes.
 */
export function useModalTopPadding(): number {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'ios') return 0;
  if (Platform.isPad) return 20;
  if (Math.max(width, height) >= 812) {
    return width > height ? 14 : 54;
  }
  return 20;
}

/**
 * Shared safe top offset so full-screen modals clear the iPhone Dynamic Island / notch
 * as well as iPadOS status bars and rounded display corners.
 */
export const MODAL_TOP_PADDING =
  Platform.OS === 'ios' ? (isIosNotchOrIslandPhone() ? 54 : 20) : 0;

/**
 * Default top offset for floating map HUD controls over the full-bleed map canvas.
 */
export const MAP_HUD_TOP_OFFSET =
  Platform.OS === 'ios' ? (isIosNotchOrIslandPhone() ? 62 : 24) : 12;

/**
 * Returns live orientation-aware insets so the top navigation banner clears
 * the iPhone Dynamic Island in portrait (top) and landscape (left/right).
 */
export function getMapHudSafeInsets(width: number, height: number): {
  top: number;
  horizontal: number;
} {
  if (Platform.OS !== 'ios') {
    return { top: 12, horizontal: 0 };
  }
  if (Platform.isPad) {
    return { top: 24, horizontal: 0 };
  }
  const isIslandPhone = Math.max(width, height) >= 812;
  if (!isIslandPhone) {
    return { top: 24, horizontal: 0 };
  }
  if (width > height) {
    return { top: 14, horizontal: 44 };
  }
  return { top: 62, horizontal: 0 };
}
