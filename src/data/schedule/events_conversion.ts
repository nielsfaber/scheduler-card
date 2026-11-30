import { Action, ConditionConfig, Timeslot, TConditionLogicType } from '../../types';
import { deepCompare } from '../../lib/deep_compare';

/**
 * Represents a single user-facing event: at a given time, apply an action.
 */
export interface Event {
  /** Time in "HH:MM:SS" format */
  time: string;
  /** The action to apply at this time */
  action: Action;
}

/**
 * Parse a time string "HH:MM:SS" into total seconds since midnight.
 */
function timeToSeconds(time: string): number {
  const parts = time.split(':').map(Number);
  return parts[0] * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
}

/**
 * Format total seconds since midnight into "HH:MM:SS" string.
 */
function secondsToTime(seconds: number): string {
  const h = Math.floor(seconds / 3600) % 24;
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Compare two time strings. Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareTime(a: string, b: string): number {
  return timeToSeconds(a) - timeToSeconds(b);
}

/**
 * Check if two actions are functionally identical (same service, same target, same service_data).
 */
function flattenEntityIds(entity_id: string | string[] | undefined): string[] {
  if (!entity_id) return [];
  if (Array.isArray(entity_id)) return entity_id.slice().sort();
  return [entity_id];
}

export function actionsEqual(a: Action, b: Action): boolean {
  if (a.service !== b.service) return false;

  const aTarget = flattenEntityIds(a.target?.entity_id);
  const bTarget = flattenEntityIds(b.target?.entity_id);
  if (JSON.stringify(aTarget) !== JSON.stringify(bTarget)) return false;

  return JSON.stringify(a.service_data || {}) === JSON.stringify(b.service_data || {});
}

/**
 * Merge adjacent timeslots that have identical actions.
 */
export function mergeAdjacentIdentical(slots: Timeslot[]): Timeslot[] {
  if (slots.length <= 1) return slots;

  const result: Timeslot[] = [slots[0]];
  for (let i = 1; i < slots.length; i++) {
    const prev = result[result.length - 1];
    const curr = slots[i];
    if (
      prev.actions.length === curr.actions.length &&
      prev.actions.every((a, idx) => actionsEqual(a, curr.actions[idx]))
    ) {
      // Merge: extend previous slot's stop to current slot's stop
      result[result.length - 1] = { ...prev, stop: curr.stop };
    } else {
      result.push(curr);
    }
  }
  return result;
}

/**
 * Convert a list of user-facing events into the internal 24-hour scheme representation.
 *
 * Each event means: "At this time, apply this action and keep that resulting state
 * until the next event." The state from the final event of the day continues through
 * midnight until the first event of the next day.
 *
 * @param events - The user-facing events (unsorted, may contain duplicates).
 * @param conditions - The conditions to apply to all generated timeslots.
 * @returns A full-day scheme of timeslots covering 00:00:00 to 00:00:00 (end of day).
 */
export function eventsToScheme(
  events: Event[],
  conditions: ConditionConfig = { type: TConditionLogicType.Or, items: [], track_changes: false }
): Timeslot[] {
  if (events.length === 0) return [];

  // Sort events chronologically
  const sorted = [...events].sort((a, b) => compareTime(a.time, b.time));

  // Remove duplicate times: keep the last event at each time
  const deduped: Event[] = [];
  for (const ev of sorted) {
    while (deduped.length > 0 && deduped[deduped.length - 1].time === ev.time) {
      deduped.pop();
    }
    deduped.push(ev);
  }

  if (deduped.length === 0) return [];

  const slots: Timeslot[] = [];
  const dayEnd = '00:00:00'; // represents 24:00 (end of day)

  // Block from 00:00 to first event time, using the LAST event's action (midnight wrap)
  // Skip if the first event is at 00:00 (no gap to fill)
  const lastAction = deduped[deduped.length - 1].action;
  if (deduped[0].time !== '00:00:00') {
    slots.push({
      start: '00:00:00',
      stop: deduped[0].time,
      actions: [lastAction],
      conditions,
    });
  }

  // Blocks for each event: from event time to next event time
  for (let i = 0; i < deduped.length; i++) {
    const nextTime = i < deduped.length - 1 ? deduped[i + 1].time : dayEnd;
    slots.push({
      start: deduped[i].time,
      stop: nextTime,
      actions: [deduped[i].action],
      conditions,
    });
  }

  // Keep the configured time of a lone event. Merging its two equal blocks
  // would normalize it to midnight, so a later second event appears to vanish.
  if (deduped.length === 1) return slots;

  // Merge adjacent blocks with identical actions
  return mergeAdjacentIdentical(slots);
}

/**
 * Convert a full-day scheme of timeslots back into user-facing events.
 *
 * The first slot (starting at 00:00) represents the state carried over from the
 * previous day and is NOT converted to an event. Only state transitions (changes)
 * produce events.
 *
 * @param slots - The timeslots from a schedule entry, expected to cover 00:00-24:00.
 * @returns The user-facing events, sorted chronologically.
 */
export function schemeToEvents(slots: Timeslot[]): Event[] {
  if (slots.length === 0) return [];

  // Filter to slots that have actions
  const activeSlots = slots.filter((s) => s.actions.length > 0);

  if (activeSlots.length === 0) return [];

  // Sort by start time
  const sorted = [...activeSlots].sort((a, b) => compareTime(a.start, b.start));

  const events: Event[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const slot = sorted[i];
    // Skip the first slot if it starts at 00:00 (it's the midnight wrap state),
    // UNLESS there is only one slot (the whole day is one action)
    if (
      i === 0 &&
      slot.start === '00:00:00' &&
      sorted.length > 1 &&
      actionsEqual(slot.actions[0], sorted[sorted.length - 1].actions[0])
    ) {
      continue;
    }
    events.push({
      time: slot.start,
      action: slot.actions[0],
    });
  }

  // Remove consecutive events with identical actions
  const deduped: Event[] = [];
  for (const ev of events) {
    if (deduped.length > 0 && actionsEqual(deduped[deduped.length - 1].action, ev.action)) {
      continue;
    }
    deduped.push(ev);
  }

  return deduped;
}

/**
 * Check if a schedule entry's timeslots can be losslessly represented as events.
 *
 * A scheme is representable as events if:
 * 1. All timeslots have at least one action (no empty filler slots).
 * 2. All actions target the same entity (or no entity).
 * 3. The scheme covers the full 24-hour day without gaps.
 *
 * @param slots - The timeslots to check.
 * @returns True if the scheme can be represented as events without information loss.
 */
export function canRepresentAsEvents(slots: Timeslot[]): boolean {
  if (slots.length === 0) return false;

  const fixedTime = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
  if (
    !slots.every(
      ({ actions, conditions, start, stop }) =>
        actions.length === 1 &&
        flattenEntityIds(actions[0].target?.entity_id).length <= 1 &&
        deepCompare(conditions, slots[0].conditions) &&
        fixedTime.test(start) &&
        stop !== undefined &&
        fixedTime.test(stop)
    )
  )
    return false;

  // All actions must target the same entity
  const entityIds: string[] = [];
  for (const s of slots) {
    for (const a of s.actions) {
      const ids = a.target?.entity_id;
      const idStr = ids ? flattenEntityIds(ids).join(',') : '';
      if (idStr.length > 0) entityIds.push(idStr);
    }
  }

  if (entityIds.length > 0) {
    const uniqueEntities = [...new Set(entityIds)];
    if (uniqueEntities.length > 1) return false;
  }

  // Check that the scheme covers the full day (first slot starts at 00:00, last ends at 00:00)
  const sorted = [...slots].sort((a, b) => compareTime(a.start, b.start));
  if (sorted[0].start !== '00:00:00') return false;

  const lastSlot = sorted[sorted.length - 1];
  if (lastSlot.stop !== '00:00:00') return false;

  // Check for gaps between slots
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].stop !== sorted[i + 1].start) return false;
  }

  return true;
}
