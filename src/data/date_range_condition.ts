import { TConditionMatchType } from '../types';

/**
 * Date-range conditions (in_date_range).
 *
 * The value is a user-configurable annually recurring range of
 * month-days, "MM-DD..MM-DD" (e.g. "12-01..01-06" spans the new
 * year), never a fixed period. Both bounds are inclusive; a start
 * after the end wraps across the new year. Unlike the schedule
 * start_date/end_date (the "Period" option), which are absolute
 * dates, this range recurs every year. There is no entity to compare
 * against, so the stored condition omits entity_id instead of
 * pointing at a placeholder entity; "date" below is only a UI entry
 * in the condition picker.
 *
 * Feb 29 is a valid bound: in non-leap years a range starting
 * "02-29" effectively starts Mar 1, a range ending "02-29"
 * effectively ends Feb 28, and "02-29..02-29" only passes in leap
 * years (the component compares (month, day) tuples).
 */
export const DATE_RANGE_CONDITION_DOMAIN = 'date';

export const DATE_RANGE_MATCH_TYPES = [TConditionMatchType.InDateRange];

export const isDateRangeMatchType = (matchType?: TConditionMatchType): boolean =>
  !!matchType && DATE_RANGE_MATCH_TYPES.includes(matchType);

export interface DateRangeParts {
  startMonth?: number;
  startDay?: number;
  endMonth?: number;
  endDay?: number;
}

// days per month in a leap year, so Feb 29 can be picked as a bound
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const daysInMonth = (month?: number): number =>
  month && month >= 1 && month <= 12 ? DAYS_IN_MONTH[month - 1] : 31;

const isValidMonthDay = (month: number, day: number): boolean =>
  month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(month);

const DATE_RANGE_VALUE_PATTERN = /^(\d{1,2})-(\d{1,2})\.\.(\d{1,2})-(\d{1,2})$/;

export const parseDateRangeValue = (value: string | number | undefined): DateRangeParts | undefined => {
  if (typeof value !== 'string') return undefined;
  const match = value.trim().match(DATE_RANGE_VALUE_PATTERN);
  if (!match) return undefined;
  const parts = {
    startMonth: Number(match[1]),
    startDay: Number(match[2]),
    endMonth: Number(match[3]),
    endDay: Number(match[4]),
  };
  if (!isValidMonthDay(parts.startMonth, parts.startDay) || !isValidMonthDay(parts.endMonth, parts.endDay))
    return undefined;
  return parts;
};

export const isValidDateRangeValue = (value: string | number | undefined): boolean =>
  parseDateRangeValue(value) !== undefined;

const pad = (value: number): string => String(value).padStart(2, '0');

/** Compose the stored "MM-DD..MM-DD" value, or undefined while incomplete/invalid. */
export const composeDateRangeValue = (parts: DateRangeParts): string | undefined => {
  const { startMonth, startDay, endMonth, endDay } = parts;
  if (!startMonth || !startDay || !endMonth || !endDay) return undefined;
  if (!isValidMonthDay(startMonth, startDay) || !isValidMonthDay(endMonth, endDay)) return undefined;
  return `${pad(startMonth)}-${pad(startDay)}..${pad(endMonth)}-${pad(endDay)}`;
};

/** Normalize to "MM-DD..MM-DD", as the component stores it. */
export const normalizeDateRangeValue = (value: string): string => {
  const parts = parseDateRangeValue(value);
  return parts ? composeDateRangeValue(parts)! : value;
};

const formatMonthDay = (month: number, day: number, language?: string): string =>
  new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    // leap year so Feb 29 formats as itself
    new Date(Date.UTC(2000, month - 1, day))
  );

/** Localized display of a stored value, e.g. "Dec 1 – Jan 6" / "1 dic – 6 gen". */
export const formatDateRangeDisplay = (value: string | number | undefined, language?: string): string => {
  const parts = parseDateRangeValue(value);
  if (!parts) return value === undefined ? '' : String(value);
  return `${formatMonthDay(parts.startMonth!, parts.startDay!, language)} – ${formatMonthDay(parts.endMonth!, parts.endDay!, language)}`;
};

/** Localized month options for the month selector. */
export const monthOptions = (language?: string): { value: string; label: string }[] =>
  Array.from({ length: 12 }, (_e, i) => ({
    value: String(i + 1),
    label: new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, i, 1))),
  }));

/** Day options for the day selector, limited to days existing in the month. */
export const dayOptions = (month?: number): { value: string; label: string }[] =>
  Array.from({ length: daysInMonth(month) }, (_e, i) => ({
    value: String(i + 1),
    label: String(i + 1),
  }));
