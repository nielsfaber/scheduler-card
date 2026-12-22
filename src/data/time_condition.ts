import { TConditionMatchType } from '../types';
import { Selector } from '../lib/selector';

/**
 * Time-of-day conditions (before_time / after_time).
 *
 * The value is a user-configurable local time ("HH:MM", optionally with
 * seconds when set through the service), never a fixed time. Unlike
 * sun-relative conditions there is no entity to compare against, so the
 * stored condition omits entity_id instead of pointing at a placeholder
 * entity; "time" below is only a UI entry in the condition picker.
 * Semantics are complementary: after_time passes at and after the
 * configured time, before_time passes strictly before it.
 */
export const TIME_CONDITION_DOMAIN = 'time';

export const TIME_MATCH_TYPES = [TConditionMatchType.BeforeTime, TConditionMatchType.AfterTime];

export const isTimeMatchType = (matchType?: TConditionMatchType): boolean =>
  !!matchType && TIME_MATCH_TYPES.includes(matchType);

/** Time-of-day selector: user-chosen time, never hard-coded. */
export const timeSelector = (): Selector => ({ text: { type: 'time' } });

const TIME_VALUE_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export const isValidTimeValue = (value: string | number | undefined): boolean =>
  typeof value === 'string' && TIME_VALUE_PATTERN.test(value.trim());

/** Normalize to "HH:MM" (or "HH:MM:SS" when seconds are non-zero), as the component stores it. */
export const normalizeTimeValue = (value: string): string => {
  const match = value.trim().match(TIME_VALUE_PATTERN);
  if (!match) return value;
  return match[3] && match[3] !== '00' ? `${match[1]}:${match[2]}:${match[3]}` : `${match[1]}:${match[2]}`;
};
