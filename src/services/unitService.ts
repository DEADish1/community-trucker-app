import { DistanceUnitMode } from '../types/models';

export function convertMphToDisplay(mph: number, unitMode: DistanceUnitMode): number {
  if (!Number.isFinite(mph) || mph <= 0) return 0;
  return unitMode === 'METRIC' ? Math.round(mph * 1.60934) : Math.round(mph);
}

export function convertMilesToDisplay(
  miles: number,
  unitMode: DistanceUnitMode,
  decimals = 1,
): number {
  if (!Number.isFinite(miles)) return 0;
  const raw = unitMode === 'METRIC' ? miles * 1.60934 : miles;
  const factor = Math.pow(10, decimals);
  return Math.round(raw * factor) / factor;
}

export function getSpeedUnitLabel(unitMode: DistanceUnitMode): 'MPH' | 'KM/H' {
  return unitMode === 'METRIC' ? 'KM/H' : 'MPH';
}

export function getDistanceUnitLabel(unitMode: DistanceUnitMode): 'mi' | 'km' {
  return unitMode === 'METRIC' ? 'km' : 'mi';
}

export function formatDistanceLabel(
  miles: number,
  unitMode: DistanceUnitMode,
  decimals = 1,
): string {
  const val = convertMilesToDisplay(miles, unitMode, decimals);
  return `${val} ${getDistanceUnitLabel(unitMode)}`;
}
