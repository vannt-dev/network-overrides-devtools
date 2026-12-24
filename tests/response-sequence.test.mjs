import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUiContext,
  createUiHarness,
  flushUi,
  closeAllUiHarnessWindows,
  normalize,
} from './test-harness.mjs';
import { createBackgroundHarness } from './background-test-harness.mjs';
import { TEST_DOMAIN, TEST_API_URL } from './config.mjs';

after(() => {
  closeAllUiHarnessWindows();
});

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

// ---- which response a call gets --------------------------------------------------

test('responseInOrder walks the responses by call number, then does what the rule says', () => {
  const { responseInOrder } = createUiContext().NetworkOverridesUtils;
  const walk = (weights, after, calls = 8) =>
    Array.from({ length: calls }, (_, given) => responseInOrder(weights, given, after));

  assert.deepEqual(walk([1, 1, 1], undefined), [0, 1, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(walk([1, 1, 1], 'repeat'), [0, 1, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(walk([1, 1, 1], 'restart'), [0, 1, 2, 0, 1, 2, 0, 1]);
  assert.deepEqual(walk([1, 1, 1], 'passthrough', 5), [0, 1, 2, null, null]);
  // A response can answer several calls in a row, or none.
  assert.deepEqual(walk([2, 1], 'repeat', 5), [0, 0, 1, 1, 1]);
  assert.deepEqual(walk([1, 0, 2, 0], 'repeat', 6), [0, 2, 2, 2, 2, 2]);
  assert.deepEqual(walk([2, 0, 1], 'restart', 7), [0, 0, 2, 0, 0, 2, 0]);
  // Every count 0 cannot be saved in the editor; the rule's own answer is used.
  assert.deepEqual(walk([0, 0], 'passthrough', 3), [0, 0, 0]);
  assert.equal(responseInOrder([1, 1], 1e9, 'restart'), 0);
});

// ---- background ------------------------------------------------------------------

/** 500 twice, then 200. */
const retryRule = {
  pattern: '/api/users',
  body: '{"try":1}',
  mode: 'text',
  statusCode: 500,
  responseOrder: 'sequence',
  responses: [
    { weight: 1, body: '{"try":2}' },
    { weight: 1, statusCode: 200, body: '{"ok":true}' },
  ],
};

function sendRules(harness, overrides) {
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides,
  });
}

async function backgroundWith(overrides, options) {
  const harness = createBackgroundHarness(options);
  sendRules(harness, overrides);
  await tick();
  return harness;
}

let requestCounter = 0;

function pause(harness, requestId, extra = {}, request = {}) {
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId,
    request: { url: TEST_API_URL, method: 'GET', headers: {}, ...request },
    resourceType: 'Fetch',
    ...extra,
  });
  return harness.commandLog.filter(({ params }) => params?.requestId === requestId).at(-1);
}

/**
 * One request through both stages, as Chrome reports it. Gives the mocked
 * status, `server` when the server was reached untouched, and the number of
 * the response from its marker header.
 */
function call(harness, request = {}) {
  const requestId = `call-${++requestCounter}`;
  const early = pause(harness, requestId, {}, request);
  const last =
    early.method === 'Fetch.fulfillRequest'
      ? early
      : pause(harness, requestId, { responseStatusCode: 299, responseHeaders: [] }, request);
  if (last.method !== 'Fetch.fulfillRequest') return { status: 'server', early };
  return {
    status: last.params.responseCode,
    body: Buffer.from(last.params.body, 'base64').toString('utf8'),
    response: last.params.responseHeaders.find(
      header => header.name === 'x-network-overrides-response'
    )?.value,
    early,
  };
}

const statuses = (harness, count, request) =>
  Array.from({ length: count }, () => call(harness, request).status);

test('an in-order rule gives its responses one call after the other, then repeats the last', async () => {
  const harness = await backgroundWith([retryRule]);
  const answers = Array.from({ length: 5 }, () => call(harness));
  assert.deepEqual(
    answers.map(({ status, body, response }) => [status, body, response]),
    [
      [500, '{"try":1}', '1'],
      [500, '{"try":2}', '2'],
      [200, '{"ok":true}', '3'],
      [200, '{"ok":true}', '3'],
      [200, '{"ok":true}', '3'],
    ]
  );
});

test('an in-order rule can start over after the last response', async () => {
  const harness = await backgroundWith([{ ...retryRule, afterLastResponse: 'restart' }]);
  assert.deepEqual(statuses(harness, 7), [500, 500, 200, 500, 500, 200, 500]);
});

test('an in-order rule can let requests through after the last response, and counts no more', async () => {
  const rule = {
    ...retryRule,
    afterLastResponse: 'passthrough',
    requestHeaders: [{ name: 'X-Debug', value: '1' }],
  };
  const harness = await backgroundWith([rule]);
  assert.deepEqual(statuses(harness, 6), [500, 500, 200, 'server', 'server', 'server']);

  const store = harness.context.NetworkOverridesTabState;
  const [key] = harness.context.NetworkOverridesUtils.ruleHitKeys([rule]);
  assert.equal(store.ruleHitsSnapshot(7)[key].count, 3);
  // The rule is out of the way altogether: it no longer changes the request either.
  assert.equal(call(harness).early.params.headers, undefined);
});

test('once an in-order rule lets requests through, the next rule that matches applies', async () => {
  const harness = await backgroundWith([
    { ...retryRule, afterLastResponse: 'passthrough' },
    { pattern: `${TEST_DOMAIN}/api/*`, body: 'next rule', mode: 'text', statusCode: 203 },
  ]);
  assert.deepEqual(statuses(harness, 5), [500, 500, 200, 203, 203]);
});

test('the rule alone can answer the first calls and leave the rest to the server', async () => {
  const harness = await backgroundWith([
    {
      pattern: '/api/users',
      body: '',
      mode: 'text',
      statusCode: 503,
      responseOrder: 'sequence',
      weight: 2,
      afterLastResponse: 'passthrough',
    },
  ]);
  assert.deepEqual(statuses(harness, 4), [503, 503, 'server', 'server']);
});

test('requests made together each get their own response, also when the answers are delayed', async () => {
  const harness = await backgroundWith([{ ...retryRule, delayMs: 20 }]);
  for (const id of ['a', 'b', 'c']) {
    pause(harness, `together-${id}`, { responseStatusCode: 200, responseHeaders: [] });
  }
  await tick(60);
  assert.deepEqual(
    ['a', 'b', 'c'].map(
      id =>
        harness.commandLog.find(({ params }) => params?.requestId === `together-${id}`).params
          .responseCode
    ),
    [500, 500, 200]
  );
});

test('answering without the server follows the order, and its preflights are not calls', async () => {
  const harness = await backgroundWith([
    { ...retryRule, respondAtRequest: true, afterLastResponse: 'passthrough' },
  ]);
  const preflight = {
    method: 'OPTIONS',
    headers: { Origin: 'https://page.test', 'Access-Control-Request-Method': 'POST' },
  };
  const post = { method: 'POST', headers: { Origin: 'https://page.test' } };
  const seen = [];
  for (let i = 0; i < 4; i++)
    seen.push(call(harness, preflight).status, call(harness, post).status);
  // The server gets the preflight of a request that will reach it.
  assert.deepEqual(seen, [204, 500, 204, 500, 204, 200, 'server', 'server']);
});

test('a preflight that reaches the server neither uses up a response nor gets one', async () => {
  const harness = await backgroundWith([retryRule]);
  const preflight = {
    method: 'OPTIONS',
    headers: { Origin: 'https://page.test', 'Access-Control-Request-Method': 'PUT' },
  };
  assert.equal(call(harness, preflight).status, 'server');
  assert.equal(call(harness, { method: 'PUT' }).status, 500);
  assert.equal(call(harness, preflight).status, 'server');
  assert.deepEqual(statuses(harness, 2, { method: 'PUT' }), [500, 200]);

  // A rule written for OPTIONS itself does answer it.
  const options = await backgroundWith([{ ...retryRule, method: 'OPTIONS' }]);
  assert.deepEqual(statuses(options, 3, preflight), [500, 500, 200]);
});

test('Reset counts and an edit start the order over; the same rules sent again do not', async () => {
  const harness = await backgroundWith([retryRule]);
  assert.deepEqual(statuses(harness, 2), [500, 500]);

  // The panel sends the rules again on every focus; switching a rule off and on is no edit.
  sendRules(harness, [{ ...retryRule, enabled: true }]);
  await tick();
  assert.deepEqual(statuses(harness, 2), [200, 200]);

  harness.callMessage({ type: 'resetRuleHits', tabId: 7 });
  assert.deepEqual(statuses(harness, 3), [500, 500, 200]);

  sendRules(harness, [{ ...retryRule, body: 'edited' }]);
  await tick();
  assert.deepEqual(statuses(harness, 3), [500, 500, 200]);
});

test('two in-order rules keep their own place', async () => {
  const orders = { ...retryRule, pattern: '/api/orders' };
  const harness = await backgroundWith([retryRule, orders]);
  const url = `${TEST_DOMAIN}/api/orders`;
  assert.deepEqual(statuses(harness, 2), [500, 500]);
  assert.deepEqual(statuses(harness, 1, { url }), [500]);
  assert.deepEqual(statuses(harness, 1), [200]);
  assert.deepEqual(statuses(harness, 2, { url }), [500, 200]);
});

test('the order goes on after the worker stopped and started again', async () => {
  const rule = { ...retryRule, afterLastResponse: 'passthrough' };
  const first = await backgroundWith([rule]);
  assert.deepEqual(statuses(first, 2), [500, 500]);
  await tick(600);

  const second = createBackgroundHarness({ sessionState: first.sessionState });
  await second.context.NetworkOverridesBackground.ready;
  assert.deepEqual(statuses(second, 3), [200, 'server', 'server']);
  await tick(600);

  // Once everything was given it stays so after another restart.
  const third = createBackgroundHarness({ sessionState: second.sessionState });
  await third.context.NetworkOverridesBackground.ready;
  assert.deepEqual(statuses(third, 2), ['server', 'server']);
});

test('a panel that wakes the worker does not make it forget how far the order got', async () => {
  const first = await backgroundWith([retryRule]);
  assert.deepEqual(statuses(first, 2), [500, 500]);
  await tick(600);

  // The panel's message is handled before the stored state is read back.
  const second = createBackgroundHarness({ sessionState: first.sessionState });
  sendRules(second, [retryRule]);
  await second.context.NetworkOverridesBackground.ready;
  await tick();
  assert.deepEqual(statuses(second, 2), [200, 200]);
});

test('Reset counts works when it is the message that wakes the worker', async () => {
  const first = await backgroundWith([retryRule]);
  assert.deepEqual(statuses(first, 2), [500, 500]);
  await tick(600);

  const second = createBackgroundHarness({ sessionState: first.sessionState });
  second.callMessage({ type: 'resetRuleHits', tabId: 7 });
  await second.context.NetworkOverridesBackground.ready;
  await tick();
  assert.deepEqual(statuses(second, 3), [500, 500, 200]);
});

test('a rule without an order still picks by weight', async () => {
  const harness = await backgroundWith([
    { ...retryRule, responseOrder: undefined, weight: 0, responses: [{ weight: 1, body: 'b' }] },
  ]);
  assert.deepEqual(
    Array.from({ length: 5 }, () => call(harness).response),
    ['2', '2', '2', '2', '2']
  );
});

// ---- editor ----------------------------------------------------------------------

const $ = (harness, selector) => harness.document.querySelector(selector);
const savedRules = harness => normalize(harness.localState[`overrides_${TEST_DOMAIN}`] || []);

function click(harness, element) {
  element.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
}

function input(harness, element, value) {
  element.value = value;
  element.dispatchEvent(new harness.window.Event('input', { bubbles: true }));
}

function change(harness, element, value) {
  element.value = value;
  element.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

/** Whether an element and everything around it inside the group is shown. */
function shown(element) {
  for (let node = element; node; node = node.parentElement) {
    if (node.style?.display === 'none') return false;
  }
  return true;
}

/** The label text a user sees for a field: hidden wordings left out. */
function labelOf(field) {
  const label = field.closest('label') || field.ownerDocument.querySelector(`[for="${field.id}"]`);
  return [...label.querySelectorAll('span')]
    .filter(span => span.children.length === 0 && shown(span))
    .map(span => span.textContent.trim())
    .join(' ');
}

async function panelHarness(options = {}) {
  const harness = createUiHarness({ page: 'panel.html', tabUrl: `${TEST_DOMAIN}/`, ...options });
  await flushUi(harness.window);
  return harness;
}

async function newRule(harness, pattern) {
  click(harness, $(harness, '#add-api-btn'));
  await flushUi(harness.window);
  input(harness, $(harness, '#modal-pattern'), pattern);
}

async function save(harness) {
  click(harness, $(harness, '#save-override'));
  await flushUi(harness.window, 6);
}

async function editFirstRule(harness) {
  click(harness, $(harness, '.tab-btn[data-tab="overrides"]'));
  await flushUi(harness.window);
  click(harness, $(harness, '#list .edit-btn'));
  await flushUi(harness.window);
}

function addResponse(harness, { calls, status, body }) {
  click(harness, $(harness, '#modal-add-variant'));
  const row = [...harness.document.querySelectorAll('#modal-variants .variant-row')].at(-1);
  if (calls !== undefined) input(harness, row.querySelector('.variant-weight'), calls);
  if (status !== undefined) input(harness, row.querySelector('.variant-status'), status);
  input(harness, row.querySelector('.variant-body'), body);
  return row;
}

test('the editor saves responses given in order, and shows them again', async () => {
  const harness = await panelHarness();
  await newRule(harness, '/api/retry');
  input(harness, $(harness, '#modal-body'), 'down');
  input(harness, $(harness, '#modal-status'), '500');

  // Random by default: weights and a seed, nothing about calls.
  assert.equal($(harness, '#modal-response-order').value, 'random');
  assert.equal(labelOf($(harness, '#modal-weight')), 'Weight of the response above');
  assert.equal(shown($(harness, '#modal-random-seed')), true);
  assert.equal(shown($(harness, '#modal-after-last')), false);

  change(harness, $(harness, '#modal-response-order'), 'sequence');
  assert.equal(labelOf($(harness, '#modal-weight')), 'Calls the response above answers');
  assert.equal(shown($(harness, '#modal-random-seed')), false);
  assert.equal(shown($(harness, '#modal-after-last')), true);
  assert.equal($(harness, '#modal-after-last').value, 'repeat');

  input(harness, $(harness, '#modal-weight'), '2');
  const row = addResponse(harness, { status: '200', body: 'up' });
  assert.equal(labelOf(row.querySelector('.variant-weight')), 'Calls');
  assert.equal(row.querySelector('.variant-weight').value, '1');
  // A seed typed before the order was changed is left out.
  $(harness, '#modal-random-seed').value = '42';
  await save(harness);

  const rule = {
    pattern: '/api/retry',
    body: 'down',
    mode: 'text',
    responses: [{ weight: 1, body: 'up', statusCode: 200 }],
    weight: 2,
    responseOrder: 'sequence',
    statusCode: 500,
  };
  assert.deepEqual(savedRules(harness), [rule]);
  assert.match($(harness, '#list').textContent, /500 · in order: 2 responses/);

  await editFirstRule(harness);
  assert.equal($(harness, '#modal-group-responses').open, true);
  assert.equal($(harness, '#modal-response-order').value, 'sequence');
  assert.equal($(harness, '#modal-weight').value, '2');
  assert.equal(shown($(harness, '#modal-random-seed')), false);
  assert.equal(labelOf($(harness, '#modal-variants .variant-weight')), 'Calls');
  change(harness, $(harness, '#modal-after-last'), 'restart');
  await save(harness);
  assert.deepEqual(savedRules(harness), [{ ...rule, afterLastResponse: 'restart' }]);

  // Back to random: nothing of the order is left in the rule.
  await editFirstRule(harness);
  assert.equal($(harness, '#modal-after-last').value, 'restart');
  change(harness, $(harness, '#modal-response-order'), 'random');
  assert.equal(labelOf($(harness, '#modal-variants .variant-weight')), 'Weight');
  await save(harness);
  const { responseOrder: _, ...random } = rule;
  assert.deepEqual(savedRules(harness), [random]);

  // A new rule starts at random again.
  await newRule(harness, '/api/other');
  assert.equal($(harness, '#modal-response-order').value, 'random');
  assert.equal(shown($(harness, '#modal-after-last')), false);
});

test('the editor saves a rule that answers the first calls and then lets requests through', async () => {
  const harness = await panelHarness();
  await newRule(harness, '/api/warmup');
  input(harness, $(harness, '#modal-body'), 'warming up');
  input(harness, $(harness, '#modal-status'), '503');
  change(harness, $(harness, '#modal-response-order'), 'sequence');
  input(harness, $(harness, '#modal-weight'), '3');
  change(harness, $(harness, '#modal-after-last'), 'passthrough');
  // The order is a setting of its own, so the group is not shown as empty.
  assert.equal($(harness, '#modal-group-responses .modal-group-count').textContent, '1');
  await save(harness);

  const rule = {
    pattern: '/api/warmup',
    body: 'warming up',
    mode: 'text',
    weight: 3,
    responseOrder: 'sequence',
    afterLastResponse: 'passthrough',
    statusCode: 503,
  };
  assert.deepEqual(savedRules(harness), [rule]);
  await editFirstRule(harness);
  assert.equal($(harness, '#modal-group-responses').open, true);
  assert.equal($(harness, '#modal-weight').value, '3');
  await save(harness);
  assert.deepEqual(savedRules(harness), [rule]);
});

test('bad numbers of calls are refused in the words of calls', async () => {
  const harness = await panelHarness();
  await newRule(harness, '/api/retry');
  change(harness, $(harness, '#modal-response-order'), 'sequence');
  const row = addResponse(harness, { calls: '1.5', body: 'x' });
  await save(harness);
  assert.match($(harness, '#modal-feedback').textContent, /calls.*whole number from 0 to 1000/i);

  input(harness, row.querySelector('.variant-weight'), '0');
  input(harness, $(harness, '#modal-weight'), '0');
  await save(harness);
  assert.match($(harness, '#modal-feedback').textContent, /at least one call/i);
  assert.deepEqual(savedRules(harness), []);

  // An order is about a typed or loaded body: other body types do not keep it.
  change(harness, $(harness, '#modal-mode'), 'script');
  input(harness, $(harness, '#modal-body'), 'return 1;');
  await save(harness);
  assert.deepEqual(savedRules(harness), [
    { pattern: '/api/retry', body: 'return 1;', mode: 'script' },
  ]);
});

// ---- export, import, list ----------------------------------------------------------

function selectImportFile(harness, jsonText) {
  const file = new harness.window.File([jsonText], 'rules.json', { type: 'application/json' });
  const element = harness.document.getElementById('import-rules-input');
  Object.defineProperty(element, 'files', { value: [file], configurable: true });
  element.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

test('an exported in-order rule imports as it was', async () => {
  const rules = [
    { ...retryRule, weight: 2, afterLastResponse: 'passthrough' },
    { ...retryRule, pattern: '/api/loop', afterLastResponse: 'restart' },
    {
      pattern: '/api/first',
      body: 'x',
      mode: 'text',
      responseOrder: 'sequence',
      afterLastResponse: 'passthrough',
    },
  ];
  const source = await panelHarness({ storageState: { overrides: rules } });
  let exported;
  source.window.Blob = class {
    constructor(parts) {
      exported = parts.join('');
    }
  };
  click(source, $(source, '#export-rules-btn'));
  await flushUi(source.window);
  assert.equal(JSON.parse(exported).overrides[0].responseOrder, 'sequence');

  const target = await panelHarness();
  selectImportFile(target, exported);
  await flushUi(target.window, 6);
  assert.deepEqual(savedRules(target), rules);
});

test('an import with an unknown order, or with settings of the other order, is refused', async () => {
  const base = { pattern: 'a', body: '', mode: 'text', responses: [{ weight: 1, body: 'x' }] };
  for (const [name, rule] of Object.entries({
    'unknown order': { ...base, responseOrder: 'shuffle' },
    'unknown end': { ...base, responseOrder: 'sequence', afterLastResponse: 'stop' },
    'an end without an order': { ...base, afterLastResponse: 'repeat' },
    'a seed with an order': { ...base, responseOrder: 'sequence', randomSeed: 1 },
    'an order on a script': { pattern: 'a', body: '', mode: 'script', responseOrder: 'sequence' },
    'an order on a redirect': {
      ...base,
      responseOrder: 'sequence',
      redirectUrl: 'https://b.test/',
    },
    'an order on a network error': { ...base, responseOrder: 'sequence', failReason: 'Failed' },
    'a bad number of calls': { ...base, responseOrder: 'sequence', weight: 1.5 },
  })) {
    const harness = await panelHarness();
    selectImportFile(harness, JSON.stringify({ version: 1, overrides: [rule] }));
    await flushUi(harness.window, 6);
    assert.deepEqual(savedRules(harness), [], name);
    assert.match($(harness, '.notification-toast--error').textContent, /rule/i, name);
  }
});

test('the rule list says when a rule answers in order and what comes after', () => {
  const ui = createUiContext().NetworkOverridesUi;
  assert.equal(ui.summarizeRule(retryRule), '/api/users → 500 · in order: 3 responses');
  assert.equal(
    ui.summarizeRule({ ...retryRule, afterLastResponse: 'restart' }),
    '/api/users → 500 · in order: 3 responses, then starts over'
  );
  assert.equal(
    ui.summarizeRule({ ...retryRule, responses: undefined, afterLastResponse: 'passthrough' }),
    '/api/users → 500 · in order: 1 response, then lets requests through'
  );
});
