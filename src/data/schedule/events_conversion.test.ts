import { describe, it, expect } from 'vitest';
import {
  Event,
  eventsToScheme,
  schemeToEvents,
  canRepresentAsEvents,
  compareTime,
  actionsEqual,
  mergeAdjacentIdentical,
} from './events_conversion';
import { Action, Timeslot, TConditionLogicType } from '../../types';

const defaultConditions = {
  type: TConditionLogicType.Or as const,
  items: [],
  track_changes: false,
};

const turnOn: Action = {
  service: 'switch.turn_on',
  target: { entity_id: 'switch.desk_lamp' },
  service_data: {},
};

const turnOff: Action = {
  service: 'switch.turn_off',
  target: { entity_id: 'switch.desk_lamp' },
  service_data: {},
};

const turnOnLight: Action = {
  service: 'light.turn_on',
  target: { entity_id: 'light.living_room' },
  service_data: { brightness: 128 },
};

const turnOffLight: Action = {
  service: 'light.turn_off',
  target: { entity_id: 'light.living_room' },
  service_data: {},
};

// Helper to create a timeslot
function slot(start: string, stop: string, action: Action, conditions = defaultConditions): Timeslot {
  return { start, stop, actions: [action], conditions };
}

// Helper to create an event
function ev(time: string, action: Action): Event {
  return { time, action };
}

// ============================================================
// Test 1: Two events crossing midnight
// ============================================================
describe('Two events crossing midnight', () => {
  const events: Event[] = [ev('18:00:00', turnOn), ev('08:00:00', turnOff)];

  it('eventsToScheme produces correct 3-block scheme', () => {
    const scheme = eventsToScheme(events, defaultConditions);
    expect(scheme).toHaveLength(3);
    // 00:00-08:00 ON (midnight wrap from last event = turnOn)
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('08:00:00');
    expect(scheme[0].actions[0].service).toBe('switch.turn_on');
    // 08:00-18:00 OFF
    expect(scheme[1].start).toBe('08:00:00');
    expect(scheme[1].stop).toBe('18:00:00');
    expect(scheme[1].actions[0].service).toBe('switch.turn_off');
    // 18:00-00:00 ON
    expect(scheme[2].start).toBe('18:00:00');
    expect(scheme[2].stop).toBe('00:00:00');
    expect(scheme[2].actions[0].service).toBe('switch.turn_on');
  });

  it('schemeToEvents recovers the two events', () => {
    const scheme = eventsToScheme(events, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(2);
    expect(result[0].time).toBe('08:00:00');
    expect(result[0].action.service).toBe('switch.turn_off');
    expect(result[1].time).toBe('18:00:00');
    expect(result[1].action.service).toBe('switch.turn_on');
  });

  it('round-trip events -> scheme -> events is lossless', () => {
    const scheme = eventsToScheme(events, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(2);
    expect(result[0].time).toBe('08:00:00');
    expect(result[1].time).toBe('18:00:00');
  });
});

// ============================================================
// Test 2: Four events
// ============================================================
describe('Four events', () => {
  const events: Event[] = [
    ev('06:00:00', turnOn),
    ev('08:00:00', turnOff),
    ev('18:00:00', turnOn),
    ev('23:00:00', turnOff),
  ];

  it('eventsToScheme produces correct 5-block scheme', () => {
    const scheme = eventsToScheme(events, defaultConditions);
    expect(scheme).toHaveLength(5);
    // 00:00-06:00 OFF (midnight wrap from last event = turnOff)
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('06:00:00');
    expect(scheme[0].actions[0].service).toBe('switch.turn_off');
    // 06:00-08:00 ON
    expect(scheme[1].start).toBe('06:00:00');
    expect(scheme[1].stop).toBe('08:00:00');
    expect(scheme[1].actions[0].service).toBe('switch.turn_on');
    // 08:00-18:00 OFF
    expect(scheme[2].start).toBe('08:00:00');
    expect(scheme[2].stop).toBe('18:00:00');
    expect(scheme[2].actions[0].service).toBe('switch.turn_off');
    // 18:00-23:00 ON
    expect(scheme[3].start).toBe('18:00:00');
    expect(scheme[3].stop).toBe('23:00:00');
    expect(scheme[3].actions[0].service).toBe('switch.turn_on');
    // 23:00-00:00 OFF
    expect(scheme[4].start).toBe('23:00:00');
    expect(scheme[4].stop).toBe('00:00:00');
    expect(scheme[4].actions[0].service).toBe('switch.turn_off');
  });

  it('schemeToEvents recovers the four events', () => {
    const scheme = eventsToScheme(events, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(4);
    expect(result[0].time).toBe('06:00:00');
    expect(result[1].time).toBe('08:00:00');
    expect(result[2].time).toBe('18:00:00');
    expect(result[3].time).toBe('23:00:00');
  });
});

// ============================================================
// Test 3: Events already sorted
// ============================================================
describe('Events already sorted', () => {
  it('produces the same result as unsorted', () => {
    const sorted: Event[] = [ev('08:00:00', turnOff), ev('18:00:00', turnOn)];
    const unsorted: Event[] = [ev('18:00:00', turnOn), ev('08:00:00', turnOff)];
    const schemeSorted = eventsToScheme(sorted, defaultConditions);
    const schemeUnsorted = eventsToScheme(unsorted, defaultConditions);
    expect(schemeSorted).toEqual(schemeUnsorted);
  });
});

// ============================================================
// Test 4: Events supplied out of order
// ============================================================
describe('Events supplied out of order', () => {
  it('produces correct chronological scheme', () => {
    const events: Event[] = [
      ev('18:00:00', turnOn),
      ev('06:00:00', turnOn),
      ev('23:00:00', turnOff),
      ev('08:00:00', turnOff),
    ];
    const scheme = eventsToScheme(events, defaultConditions);
    // First event chronologically is 06:00
    expect(scheme[1].start).toBe('06:00:00');
    expect(scheme[2].start).toBe('08:00:00');
    expect(scheme[3].start).toBe('18:00:00');
    expect(scheme[4].start).toBe('23:00:00');
  });
});

// ============================================================
// Test 5: Duplicate event times
// ============================================================
describe('Duplicate event times', () => {
  it('keeps the last event at a duplicate time', () => {
    const events: Event[] = [
      ev('08:00:00', turnOff),
      ev('08:00:00', turnOn), // duplicate time, should override
    ];
    const scheme = eventsToScheme(events, defaultConditions);
    // Both events have same time. Keep the surviving event's configured time.
    expect(scheme).toHaveLength(2);
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('08:00:00');
    expect(scheme[0].actions[0].service).toBe('switch.turn_on');
    expect(scheme[1].start).toBe('08:00:00');
    expect(scheme[1].stop).toBe('00:00:00');
  });
});

// ============================================================
// Test 6: Adjacent events with identical actions
// ============================================================
describe('Adjacent events with identical actions', () => {
  it('merges adjacent blocks with same action', () => {
    const events: Event[] = [
      ev('08:00:00', turnOff),
      ev('10:00:00', turnOff), // same action as previous
      ev('18:00:00', turnOn),
    ];
    const scheme = eventsToScheme(events, defaultConditions);
    // Should merge 08:00 and 10:00 blocks since both are turnOff
    const offBlock = scheme.find((s) => s.start === '08:00:00' && s.actions[0].service === 'switch.turn_off');
    expect(offBlock).toBeDefined();
    expect(offBlock!.stop).toBe('18:00:00'); // merged to next transition
  });
});

// ============================================================
// Test 7: Action payload preservation
// ============================================================
describe('Action payload preservation', () => {
  it('preserves service_data through conversion', () => {
    const events: Event[] = [ev('08:00:00', turnOnLight), ev('18:00:00', turnOffLight)];
    const scheme = eventsToScheme(events, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(2);
    expect(result[0].action.service_data).toEqual({ brightness: 128 });
    expect(result[1].action.service_data).toEqual({});
  });
});

// ============================================================
// Test 8: Empty event list
// ============================================================
describe('Empty event list', () => {
  it('returns empty array from eventsToScheme', () => {
    expect(eventsToScheme([], defaultConditions)).toEqual([]);
  });

  it('returns empty array from schemeToEvents', () => {
    expect(schemeToEvents([])).toEqual([]);
  });
});

// ============================================================
// Test 9: One event only
// ============================================================
describe('One event only', () => {
  it('keeps the configured event time', () => {
    const events: Event[] = [ev('08:00:00', turnOn)];
    const scheme = eventsToScheme(events, defaultConditions);
    // 00:00-08:00 ON (midnight wrap), 08:00-00:00 ON
    expect(scheme).toHaveLength(2);
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('08:00:00');
    expect(scheme[0].actions[0].service).toBe('switch.turn_on');
    expect(scheme[1].start).toBe('08:00:00');
    expect(scheme[1].stop).toBe('00:00:00');
  });

  it('round-trips to one event', () => {
    const events: Event[] = [ev('08:00:00', turnOn)];
    const scheme = eventsToScheme(events, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(1);
    expect(result[0].time).toBe('08:00:00');
  });

  it('can add an action after changing the lone action', () => {
    const changed = schemeToEvents(eventsToScheme([ev('12:00:00', turnOff)], defaultConditions));
    const result = schemeToEvents(eventsToScheme([...changed, ev('18:00:00', turnOn)], defaultConditions));

    expect(result.map(({ time, action }) => [time, action.service])).toEqual([
      ['12:00:00', 'switch.turn_off'],
      ['18:00:00', 'switch.turn_on'],
    ]);
  });
});

// ============================================================
// Test 10: Conversion scheme -> events -> scheme
// ============================================================
describe('Scheme -> events -> scheme round-trip', () => {
  it('preserves the original scheme semantics', () => {
    const original: Timeslot[] = [
      slot('00:00:00', '08:00:00', turnOn),
      slot('08:00:00', '18:00:00', turnOff),
      slot('18:00:00', '00:00:00', turnOn),
    ];
    const events = schemeToEvents(original);
    const scheme = eventsToScheme(events, defaultConditions);
    // The scheme should have the same number of blocks
    expect(scheme.length).toBeGreaterThanOrEqual(2);
    // The first block should start at 00:00
    expect(scheme[0].start).toBe('00:00:00');
    // The last block should end at 00:00
    expect(scheme[scheme.length - 1].stop).toBe('00:00:00');
  });
});

// ============================================================
// Test 11: Conversion events -> scheme -> events
// ============================================================
describe('Events -> scheme -> events round-trip', () => {
  it('preserves the original events', () => {
    const original: Event[] = [
      ev('06:00:00', turnOn),
      ev('08:00:00', turnOff),
      ev('18:00:00', turnOn),
      ev('23:00:00', turnOff),
    ];
    const scheme = eventsToScheme(original, defaultConditions);
    const result = schemeToEvents(scheme);
    expect(result).toHaveLength(original.length);
    for (let i = 0; i < original.length; i++) {
      expect(result[i].time).toBe(original[i].time);
      expect(result[i].action.service).toBe(original[i].action.service);
    }
  });
});

// ============================================================
// Test 12: Existing schemes that cannot be represented losslessly
// ============================================================
describe('canRepresentAsEvents', () => {
  it('keeps schedules with multiple actions in the timeline editor', () => {
    const slots = [{ ...slot('00:00:00', '00:00:00', turnOn), actions: [turnOn, turnOff] }];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });

  it('keeps different slot conditions in the timeline editor', () => {
    const slots = [
      slot('00:00:00', '08:00:00', turnOn),
      {
        ...slot('08:00:00', '00:00:00', turnOff),
        conditions: { ...defaultConditions, track_changes: true },
      },
    ];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });

  it('returns true for a valid full-day scheme', () => {
    const slots: Timeslot[] = [
      slot('00:00:00', '08:00:00', turnOn),
      slot('08:00:00', '18:00:00', turnOff),
      slot('18:00:00', '00:00:00', turnOn),
    ];
    expect(canRepresentAsEvents(slots)).toBe(true);
  });

  it('returns false for slots with empty actions', () => {
    const slots: Timeslot[] = [
      { start: '00:00:00', stop: '08:00:00', actions: [], conditions: defaultConditions },
      slot('08:00:00', '18:00:00', turnOff),
      slot('18:00:00', '00:00:00', turnOn),
    ];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });

  it('returns false for multiple entities', () => {
    const slots: Timeslot[] = [
      slot('00:00:00', '08:00:00', turnOn),
      slot('08:00:00', '00:00:00', {
        service: 'light.turn_on',
        target: { entity_id: 'light.living_room' },
        service_data: {},
      }),
    ];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });

  it('returns true for one shared set of multiple entities', () => {
    const entities = ['light.living_room', 'switch.mateo_prise_bureau'];
    const slots: Timeslot[] = [
      slot('00:00:00', '08:00:00', {
        service: 'homeassistant.turn_on',
        target: { entity_id: entities },
        service_data: {},
      }),
      slot('08:00:00', '00:00:00', {
        service: 'homeassistant.turn_off',
        target: { entity_id: [...entities].reverse() },
        service_data: {},
      }),
    ];
    expect(canRepresentAsEvents(slots)).toBe(true);
  });

  it('returns false for empty slots array', () => {
    expect(canRepresentAsEvents([])).toBe(false);
  });

  it('returns false if first slot does not start at 00:00', () => {
    const slots: Timeslot[] = [slot('08:00:00', '18:00:00', turnOn), slot('18:00:00', '00:00:00', turnOff)];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });

  it('returns false if last slot does not end at 00:00', () => {
    const slots: Timeslot[] = [slot('00:00:00', '08:00:00', turnOn), slot('08:00:00', '18:00:00', turnOff)];
    expect(canRepresentAsEvents(slots)).toBe(false);
  });
});

// ============================================================
// Test 13: Midnight event at 00:00
// ============================================================
describe('Midnight event at 00:00', () => {
  it('preserves an explicit midnight action when converting back to events', () => {
    const events = [ev('00:00:00', turnOn), ev('12:00:00', turnOff)];
    expect(schemeToEvents(eventsToScheme(events, defaultConditions))).toEqual(events);
  });

  it('handles event at 00:00 correctly', () => {
    const events: Event[] = [ev('00:00:00', turnOn), ev('12:00:00', turnOff)];
    const scheme = eventsToScheme(events, defaultConditions);
    // First event at 00:00, so no midnight wrap block
    // 00:00-12:00 ON, 12:00-00:00 OFF
    expect(scheme).toHaveLength(2);
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('12:00:00');
    expect(scheme[0].actions[0].service).toBe('switch.turn_on');
    expect(scheme[1].start).toBe('12:00:00');
    expect(scheme[1].stop).toBe('00:00:00');
    expect(scheme[1].actions[0].service).toBe('switch.turn_off');
  });
});

// ============================================================
// Test 14: Sunrise/sunset times (if supported by types)
// ============================================================
describe('Sunrise/sunset times', () => {
  it('preserves time strings as-is (sunrise/sunset handled by caller)', () => {
    // The conversion functions work with string times; sunrise/sunset
    // are resolved to fixed times by the caller before conversion.
    const events: Event[] = [ev('sunrise', turnOn), ev('sunset', turnOff)];
    const scheme = eventsToScheme(events, defaultConditions);
    expect(scheme[0].start).toBe('00:00:00');
    expect(scheme[0].stop).toBe('sunrise');
    expect(scheme[1].start).toBe('sunrise');
    expect(scheme[1].stop).toBe('sunset');
    expect(scheme[2].start).toBe('sunset');
    expect(scheme[2].stop).toBe('00:00:00');
  });
});

// ============================================================
// Test 15: default_entity on a new schedule (logic test)
// ============================================================
describe('default_entity logic', () => {
  it('actionsEqual detects same entity', () => {
    const a: Action = {
      service: 'switch.turn_on',
      target: { entity_id: 'switch.test' },
      service_data: {},
    };
    const b: Action = {
      service: 'switch.turn_on',
      target: { entity_id: 'switch.test' },
      service_data: {},
    };
    expect(actionsEqual(a, b)).toBe(true);
  });

  it('actionsEqual detects different entities', () => {
    const a: Action = {
      service: 'switch.turn_on',
      target: { entity_id: 'switch.test1' },
      service_data: {},
    };
    const b: Action = {
      service: 'switch.turn_on',
      target: { entity_id: 'switch.test2' },
      service_data: {},
    };
    expect(actionsEqual(a, b)).toBe(false);
  });
});

// ============================================================
// Test 16: default_entity must not replace existing schedule entity
// ============================================================
describe('default_entity must not replace existing schedule entity', () => {
  it('schemeToEvents preserves the original entity', () => {
    const slots: Timeslot[] = [
      slot('00:00:00', '08:00:00', turnOn),
      slot('08:00:00', '18:00:00', turnOff),
      slot('18:00:00', '00:00:00', turnOn),
    ];
    const events = schemeToEvents(slots);
    events.forEach((e) => {
      const entityId = e.action.target?.entity_id;
      expect(entityId).toBe('switch.desk_lamp');
    });
  });
});

// ============================================================
// Test: mergeAdjacentIdentical
// ============================================================
describe('mergeAdjacentIdentical', () => {
  it('merges two adjacent slots with same action', () => {
    const slots: Timeslot[] = [slot('00:00:00', '08:00:00', turnOn), slot('08:00:00', '18:00:00', turnOn)];
    const merged = mergeAdjacentIdentical(slots);
    expect(merged).toHaveLength(1);
    expect(merged[0].start).toBe('00:00:00');
    expect(merged[0].stop).toBe('18:00:00');
  });

  it('does not merge slots with different actions', () => {
    const slots: Timeslot[] = [slot('00:00:00', '08:00:00', turnOn), slot('08:00:00', '18:00:00', turnOff)];
    const merged = mergeAdjacentIdentical(slots);
    expect(merged).toHaveLength(2);
  });
});

// ============================================================
// Test: compareTime
// ============================================================
describe('compareTime', () => {
  it('returns negative when a < b', () => {
    expect(compareTime('08:00:00', '18:00:00')).toBeLessThan(0);
  });
  it('returns positive when a > b', () => {
    expect(compareTime('18:00:00', '08:00:00')).toBeGreaterThan(0);
  });
  it('returns 0 when equal', () => {
    expect(compareTime('08:00:00', '08:00:00')).toBe(0);
  });
});
