// Run with:
//   npm install --no-save --no-package-lock @home-assistant/webawesome@3.15.0-ha.1 esbuild playwright-core
//   node scripts/check_entity_checkbox.cjs   (uses your installed Google Chrome)
// One mouse click on an entity's checkbox in the entity picker must select that entity.
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { chromium } = require('playwright-core');

// The real dialog, with the checkbox that HA's <ha-checkbox> extends.
const bundle = buildSync({
  stdin: {
    contents: `
      import WaCheckbox from '@home-assistant/webawesome/dist/components/checkbox/checkbox.js';
      import './src/dialogs/dialog-select-entities';
      customElements.define('ha-checkbox', class extends WaCheckbox {});
    `,
    resolveDir: `${__dirname}/..`,
  },
  bundle: true,
  write: false,
  // The same import aliases as rollup.config.js.
  alias: { 'lit/decorators': 'lit/decorators.js', 'lit/directives/style-map': 'lit/directives/style-map.js' },
  logLevel: 'error',
}).outputFiles[0].text;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent('<dialog-select-entities></dialog-select-entities>');
    await page.addScriptTag({ content: bundle });
    await page.evaluate(async () => {
      const dialog = document.querySelector('dialog-select-entities');
      dialog.hass = {
        language: 'en',
        services: { switch: {} },
        states: { 'switch.fan': { entity_id: 'switch.fan', state: 'off', attributes: {} } },
        localize: () => '',
        callWS: async () => [],
      };
      await dialog.showDialog({
        domains: [],
        entities: [],
        cardConfig: {},
        confirm: (res) => (window.selected = res.entities),
      });
    });
    const selected = () =>
      page.evaluate(() => {
        const dialog = document.querySelector('dialog-select-entities');
        const params = { domains: [], entities: [], cardConfig: {}, confirm: (res) => (window.selected = res.entities) };
        dialog.closeDialog();
        const entities = window.selected;
        return dialog.showDialog({ ...params, entities }).then(() => entities);
      });

    await page.click('scheduler-list-item[key="switch"] .text');
    const checkbox = page.locator('scheduler-list-item[key="switch.fan"] ha-checkbox');
    await page.waitForTimeout(400); // group expand animation

    await checkbox.click({ force: true });
    assert.deepEqual(await selected(), ['switch.fan'], 'click on the checkbox must select the entity');
    await page.waitForTimeout(400);
    await checkbox.click({ force: true });
    assert.deepEqual(await selected(), [], 'second click on the checkbox must clear it');
    console.log('PASS: the entity checkbox selects and clears with one click each');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
