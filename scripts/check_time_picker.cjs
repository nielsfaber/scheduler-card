// Run with: node scripts/check_time_picker.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');

// Load the picker in Node with the same Lit alias as rollup.config.js.
require.extensions['.ts'] = (module, filename) => {
  const source = readFileSync(filename, 'utf8').replace("'lit/decorators'", "'lit/decorators.js'");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, experimentalDecorators: true },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const { SchedulerTimePicker } = require('../src/components/scheduler-time-picker.ts');
const { timeToString } = require('../src/data/time/time_to_string.ts');

function check(start, hours, minutes, expected, useAmPm = false) {
  const picker = new SchedulerTimePicker();
  picker.useAmPm = useAmPm;
  picker.time = start;
  let stored;
  picker.addEventListener('value-changed', ({ detail }) => {
    stored = timeToString(detail.value);
    picker.time = stored; // The main panel sets the stored time after every field change.
  });
  if (hours !== null) picker._hoursChanged({ target: { value: hours } });
  if (minutes !== null) picker._minutesChanged({ target: { value: minutes } });
  assert.equal(stored, expected);
}

check('sunset+00:15:00', '-0', null, 'sunset-00:15:00');
check('sunset+00:00:00', '-0', '15', 'sunset-00:15:00');
check('sunrise-00:15:00', null, '40', 'sunrise-00:40:00');
check('sunset-00:40:00', '+0', null, 'sunset+00:40:00');
check('sunrise+01:30:00', '-1', '15', 'sunrise-01:15:00', true);
check('sunset-01:15:00', '+1', null, 'sunset+01:15:00');
check('sunset+00:10:00', '0', '0', 'sunset+00:00:00');
check('sunset-00:15:00', '', null, 'sunset+00:15:00');
check('sunset-00:15:00', null, '', 'sunset-00:00:00');
check('sunset-00:00:00', null, '15', 'sunset-00:15:00');
check('13:15:00', '2', '25', '14:25:00', true);

const large = new SchedulerTimePicker();
large.large = true;
large.addEventListener('value-changed', ({ detail }) => {
  large.time = timeToString(detail.value);
});
large.time = 'sunset+00:00:00';
large._toggleBeforeAfter();
assert.equal(timeToString(large), 'sunset-00:00:00');
large._hoursChanged({ target: { value: '1' } });
assert.equal(timeToString(large), 'sunset-01:00:00');
large._minutesChanged({ target: { value: '15' } });
large._toggleBeforeAfter();
assert.equal(timeToString(large), 'sunset+01:15:00');
large._toggleBeforeAfter();
assert.equal(timeToString(large), 'sunset-01:15:00');
console.log('PASS: time picker offset and clock edits');
