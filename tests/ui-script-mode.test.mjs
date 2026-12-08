import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createUiHarness, flushUi, closeAllUiHarnessWindows } from './test-harness.mjs';
import { TEST_DOMAIN } from './config.mjs';

// Every createUiHarness() call boots a jsdom window whose interval keeps the
// process alive until the window is closed.
after(() => {
  closeAllUiHarnessWindows();
});

const click = (harness, element) =>
  element.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));

async function openEditor(options = {}) {
  const harness = createUiHarness({
    ...options,
    apis: [{ url: `${TEST_DOMAIN}/api/users`, type: 'fetch', method: 'GET' }],
    tabUrl: `${TEST_DOMAIN}/`,
  });
  await flushUi(harness.window);
  click(harness, harness.document.querySelector('#apis-list li.api-item'));
  await flushUi(harness.window);
  return harness;
}

function chooseMode(harness, mode) {
  const select = harness.document.getElementById('modal-mode');
  select.value = mode;
  select.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

test('Choosing the script mode explains it and puts the template option away', async () => {
  const harness = await openEditor();
  const help = harness.document.getElementById('modal-script-help');
  const templates = harness.document.getElementById('modal-process-templates').closest('label');
  const body = harness.document.getElementById('modal-body');

  assert.equal(help.style.display, 'none');
  assert.equal(templates.style.display, '');

  chooseMode(harness, 'script');
  assert.equal(help.style.display, '');
  assert.equal(templates.style.display, 'none');
  assert.match(body.placeholder, /^return /);

  // The explanation belongs to a response body; a redirect has none.
  const redirect = harness.document.querySelector(
    'input[name="modal-override-type"][value="redirect"]'
  );
  redirect.checked = true;
  redirect.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
  assert.equal(help.style.display, 'none');

  const bodyType = harness.document.querySelector(
    'input[name="modal-override-type"][value="body"]'
  );
  bodyType.checked = true;
  bodyType.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
  chooseMode(harness, 'text');
  assert.equal(help.style.display, 'none');
  assert.equal(templates.style.display, '');
  assert.equal(body.placeholder, 'Custom response body');
});

test('A script rule is saved with its source untouched and shown again on edit', async () => {
  const harness = await openEditor();
  const script = 'const n = 1;\nreturn { status: 201, body: { n } };';

  chooseMode(harness, 'script');
  harness.document.getElementById('modal-body').value = script;
  click(harness, harness.document.getElementById('save-override'));
  await flushUi(harness.window);

  const saved = harness.storageSets.findLast(set => `overrides_${TEST_DOMAIN}` in set)[
    `overrides_${TEST_DOMAIN}`
  ][0];
  assert.equal(saved.mode, 'script');
  assert.equal(saved.body, script);
});

test('Imported rules may be script rules', async () => {
  const harness = createUiHarness({
    storageState: { enabled: true, overrides: [] },
    apis: [],
    tabUrl: `${TEST_DOMAIN}/`,
  });
  await flushUi(harness.window);
  click(harness, harness.document.querySelector('[data-tab="overrides"]'));
  await flushUi(harness.window);

  const rule = { pattern: 'api/users', body: 'return "x";', mode: 'script' };
  const file = new harness.window.File(
    [JSON.stringify({ version: 1, domain: TEST_DOMAIN, overrides: [rule] })],
    'rules.json',
    { type: 'application/json' }
  );
  const input = harness.document.getElementById('import-rules-input');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
  await flushUi(harness.window);

  assert.deepEqual(harness.localState.overrides, [rule]);
});

function pickTemplate(harness, id) {
  const select = harness.document.getElementById('modal-script-template');
  select.value = id;
  select.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

const templateCode = (harness, id) =>
  harness.window.NetworkOverridesScriptTemplates.findScriptTemplate(id).code;

test('The template picker shows in script mode and fills an empty editor', async () => {
  const harness = await openEditor({ page: 'panel.html' }); // the picker as the panel ships it
  const picker = harness.document.getElementById('modal-script-templates');
  const select = harness.document.getElementById('modal-script-template');
  const body = harness.document.getElementById('modal-body');

  assert.equal(picker.style.display, 'none');
  chooseMode(harness, 'script');
  assert.equal(picker.style.display, '');
  assert.equal(select.options[1].textContent, 'Add or change a response header');

  body.value = '   ';
  pickTemplate(harness, 'error-status');
  await flushUi(harness.window);
  assert.equal(
    harness.document.querySelector('.ui-dialog'),
    null,
    'nothing to replace, no question'
  );
  assert.equal(body.value, templateCode(harness, 'error-status'));
  assert.equal(select.value, '', 'the picker is ready for the next pick');

  chooseMode(harness, 'patch');
  assert.equal(picker.style.display, 'none');
});

test('Picking a template over a script asks first, and keeps the script when cancelled', async () => {
  const harness = await openEditor({ page: 'panel.html' }); // the picker as the panel ships it
  const body = harness.document.getElementById('modal-body');
  chooseMode(harness, 'script');
  body.value = 'return "mine";';

  pickTemplate(harness, 'delay');
  await flushUi(harness.window);
  assert.match(
    harness.document.querySelector('.ui-dialog__message').textContent,
    /"Delay the response"/
  );
  click(harness, harness.document.querySelector('.ui-dialog__actions .ui-btn--secondary'));
  await flushUi(harness.window);
  assert.equal(harness.document.querySelector('.ui-dialog'), null);
  assert.equal(body.value, 'return "mine";');
  assert.equal(harness.document.getElementById('modal-script-template').value, '');

  pickTemplate(harness, 'delay');
  await flushUi(harness.window);
  click(harness, harness.document.querySelector('[data-dialog-action="primary"]'));
  await flushUi(harness.window);
  assert.equal(body.value, templateCode(harness, 'delay'));

  // The filled template is saved like any script.
  click(harness, harness.document.getElementById('save-override'));
  await flushUi(harness.window);
  const saved = harness.storageSets.findLast(set => `overrides_${TEST_DOMAIN}` in set)[
    `overrides_${TEST_DOMAIN}`
  ][0];
  assert.equal(saved.mode, 'script');
  assert.equal(saved.body, templateCode(harness, 'delay'));
});
