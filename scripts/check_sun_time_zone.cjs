// Run with: node scripts/check_sun_time_zone.cjs
// The editor must use the sunrise and sunset time of the server, also when the browser is in another time zone.
process.env.TZ = 'Europe/Rome'; // browser
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');

// Load the real code in Node, with the same Lit alias as rollup.config.js.
require.extensions['.ts'] = (module, filename) => {
  const source = readFileSync(filename, 'utf8').replace("'lit/decorators'", "'lit/decorators.js'");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, experimentalDecorators: true },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const { SchedulerTimePicker } = require('../src/components/scheduler-time-picker.ts');
const { insertTimeslot } = require('../src/data/schedule/insert_timeslot.ts');
const { parseTimeBar } = require('../src/data/time/parse_time_bar.ts');
const { timeToString } = require('../src/data/time/time_to_string.ts');

// Sunrise is at 05:37 and sunset at 20:06 on the server, 09:37 and 00:06 in the browser.
const sun = { next_rising: '2026-12-21T08:37:12+00:00', next_setting: '2026-12-21T23:05:44+00:00' };
const hass = { config: { time_zone: 'America/Argentina/Buenos_Aires' }, states: { 'sun.sun': { attributes: sun } } };

const schedule = (start, stop) => ({ entries: [{ slots: [{ start, stop, actions: [{}], conditions: {} }] }] });
const starts = ({ entries }) => entries[0].slots.map((slot) => slot.start).join(' ');
const open = (start, stop) => starts(parseTimeBar(schedule(start, stop), hass));
assert.equal(open('sunrise+00:00:00', '08:00:00'), '00:00:00 sunrise+00:00:00 08:00:00');
assert.equal(open('07:00:00', 'sunset+00:00:00'), '00:00:00 07:00:00 sunset+00:00:00');
assert.equal(starts(insertTimeslot(schedule('sunset+00:00:00', '23:30:00'), 0, 0, hass)), 'sunset+00:00:00 21:45:00');

const picker = new SchedulerTimePicker();
picker.hass = hass;
const convert = (time, mode) => {
  picker.time = time;
  return timeToString(picker._convertTimeMode(mode));
};
assert.equal(convert('sunrise+00:00:00', 'fixed'), '05:37:00');
assert.equal(convert('sunset+00:00:00', 'fixed'), '20:06:00');
assert.equal(convert('06:00:00', 'sunrise'), 'sunrise+00:23:00');
assert.equal(convert('20:00:00', 'sunset'), 'sunset-00:06:00');

hass.config.time_zone = 'Europe/Unknown'; // the browser time zone is used
assert.equal(convert('sunset+00:00:00', 'fixed'), '00:06:00');
console.log('PASS: the editor uses the sunrise and sunset time of the server');
