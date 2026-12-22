import { TConditionMatchType } from '../types';
import { numericSelector } from './selectors/numeric_selector';
import { Selector } from '../lib/selector';

export const SUN_MATCH_TYPES = [
  TConditionMatchType.BeforeSunrise,
  TConditionMatchType.AfterSunrise,
  TConditionMatchType.BeforeSunset,
  TConditionMatchType.AfterSunset,
];

export const isSunMatchType = (matchType?: TConditionMatchType): boolean =>
  !!matchType && SUN_MATCH_TYPES.includes(matchType);

/** Offset selector: user-chosen minutes, never hard-coded. */
export const sunOffsetSelector = (): Selector => numericSelector({ min: 0, step: 1, mode: 'box', unit: 'min' });

/** Component accepts minutes (16) or "HH:MM" ("00:16"); normalize to minutes for display/editing. */
export const sunOffsetToMinutes = (value: string | number | undefined): number | undefined => {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'number') return value >= 0 ? value : undefined;
  const match = String(value).match(/^(\d+):([0-5]\d)$/);
  if (match) return Number(match[1]) * 60 + Number(match[2]);
  const num = Number(value);
  return !isNaN(num) && num >= 0 ? num : undefined;
};
