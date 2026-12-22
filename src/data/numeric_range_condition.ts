import { TConditionMatchType } from '../types';

/**
 * Numeric-range conditions (between / not_between).
 *
 * The value is a user-configurable "min..max" range (e.g. "18..22",
 * "-5.5..2.5"), chosen per condition and never hard-coded, mirroring
 * the component. A single string value reuses the existing condition
 * shape (entity_id / value / match_type / attribute), like the
 * "MM-DD..MM-DD" date-range value. Both bounds are inclusive for
 * "between"; "not_between" is its complement (strictly below min or
 * strictly above max). Unlike date ranges there is no wrap-around:
 * min must not exceed max, and an inverted range is invalid instead
 * of being silently swapped.
 */
export const NUMERIC_RANGE_MATCH_TYPES = [TConditionMatchType.Between, TConditionMatchType.NotBetween];

export const isNumericRangeMatchType = (matchType?: TConditionMatchType): boolean =>
  !!matchType && NUMERIC_RANGE_MATCH_TYPES.includes(matchType);

export interface NumericRangeParts {
  min?: number;
  max?: number;
}

const NUMERIC_BOUND_PATTERN = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const NUMERIC_RANGE_VALUE_PATTERN = new RegExp(
  `^\\s*(${NUMERIC_BOUND_PATTERN})\\s*\\.\\.\\s*(${NUMERIC_BOUND_PATTERN})\\s*$`
);

export const parseNumericRangeValue = (value: string | number | undefined): NumericRangeParts | undefined => {
  if (typeof value !== 'string') return undefined;
  const match = value.trim().match(NUMERIC_RANGE_VALUE_PATTERN);
  if (!match) return undefined;
  const parts = { min: Number(match[1]), max: Number(match[2]) };
  if (!Number.isFinite(parts.min) || !Number.isFinite(parts.max) || parts.min > parts.max) return undefined;
  return parts;
};

export const isValidNumericRangeValue = (value: string | number | undefined): boolean =>
  parseNumericRangeValue(value) !== undefined;

const formatBound = (value: number): string => (value === 0 ? '0' : String(value));

/** Compose the stored "min..max" value, or undefined while incomplete/invalid (min > max included). */
export const composeNumericRangeValue = (parts: NumericRangeParts): string | undefined => {
  const { min, max } = parts;
  if (min === undefined || max === undefined) return undefined;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return undefined;
  return `${formatBound(min)}..${formatBound(max)}`;
};

/** Normalize to "min..max", as the component stores it. */
export const normalizeNumericRangeValue = (value: string): string => {
  const parts = parseNumericRangeValue(value);
  return parts ? composeNumericRangeValue(parts)! : value;
};

/**
 * Display of a stored value, e.g. "18°C – 22°C". The caller formats
 * each bound (unit/step) through the entity selector, like the
 * single value of an above/below condition.
 */
export const formatNumericRangeDisplay = (
  value: string | number | undefined,
  formatBoundDisplay: (bound: number) => string = (bound) => formatBound(bound)
): string => {
  const parts = parseNumericRangeValue(value);
  if (!parts) return value === undefined ? '' : String(value);
  return `${formatBoundDisplay(parts.min!)} – ${formatBoundDisplay(parts.max!)}`;
};
