// Run with: node scripts/check_dialog_closed.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2017,
      experimentalDecorators: true,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  // Resolve the same Lit entry points as the card's Rollup configuration.
  const load = module.require.bind(module);
  module.require = (id) => load(/^lit\/(decorators|directives\/(style-map|unsafe-html))$/.test(id) ? id + '.js' : id);
  module._compile(outputText, filename);
};

const { DialogSchedulerEditor } = require('../src/dialogs/dialog-scheduler-editor.ts');
const { DialogSelectAction } = require('../src/dialogs/dialog-select-action.ts');
const { DialogSelectCondition } = require('../src/dialogs/dialog-select-condition.ts');
const { DialogSelectEntities } = require('../src/dialogs/dialog-select-entities.ts');
const { DialogSelectWeekdays } = require('../src/dialogs/dialog-select-weekdays.ts');
const { GenericDialog } = require('../src/dialogs/generic-dialog.ts');

const action = { service: 'light.turn_on' };
const entities = { domains: ['light'], entities: ['light.kitchen'] };
const cases = [
  ['dialog-scheduler-editor', DialogSchedulerEditor, 'closeDialog', [], []],
  ['dialog-select-action', DialogSelectAction, 'closeDialog', [], [['cancel']]],
  ['dialog-select-action', DialogSelectAction, '_handleActionClick', [{ action }], [['confirm', action]]],
  ['dialog-select-condition', DialogSelectCondition, 'closeDialog', [], [['cancel']]],
  ['dialog-select-condition', DialogSelectCondition, '_handleDomainClick', ['light'], [['confirm', 'light']]],
  ['dialog-select-entities', DialogSelectEntities, 'closeDialog', [], [['confirm', entities]]],
  ['dialog-select-weekdays', DialogSelectWeekdays, 'closeDialog', [], [['cancel']]],
  ['scheduler-generic-dialog', GenericDialog, 'closeDialog', [], [['cancel']]],
];

for (const [tag, Dialog, method, args, expectedCallbacks] of cases) {
  test(`${tag} ${method} announces the close once`, async () => {
    const dialog = new Dialog();
    const events = [];
    const callbacks = [];
    dialog.addEventListener('dialog-closed', (event) => events.push(event));

    // Seed the open state without rendering a Home Assistant frontend.
    dialog._params = {
      ...entities,
      cancel: () => callbacks.push(['cancel']),
      confirm: (result) => callbacks.push(['confirm', result]),
    };
    await dialog[method](...args);
    await dialog.closeDialog();

    assert.equal(dialog._params, undefined);
    assert.deepEqual(callbacks, expectedCallbacks);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].detail, { dialog: tag });
    assert.equal(events[0].bubbles, true);
    assert.equal(events[0].composed, true);
  });
}
