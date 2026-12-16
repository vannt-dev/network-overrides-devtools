import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUiContext,
  createUiHarness,
  flushUi,
  closeAllUiHarnessWindows,
} from './test-harness.mjs';
import { createBackgroundHarness } from './background-test-harness.mjs';
import { TEST_DOMAIN } from './config.mjs';

after(() => {
  closeAllUiHarnessWindows();
});

const plain = value => JSON.parse(JSON.stringify(value));

// ---- applying query changes to a URL ----------------------------------------

test('applyQueryChanges: set replaces the value in place and adds a missing parameter', () => {
  const { NetworkOverridesUtils: u } = createUiContext();
  assert.equal(
    u.applyQueryChanges('https://a.test/x?page=1&size=10', [{ name: 'page', value: '2' }]),
    'https://a.test/x?page=2&size=10'
  );
  assert.equal(
    u.applyQueryChanges('https://a.test/x?size=10', [{ name: 'page', value: '2', action: 'set' }]),
    'https://a.test/x?size=10&page=2'
  );
  assert.equal(
    u.applyQueryChanges('https://a.test/x', [{ name: 'page', value: '2' }]),
    'https://a.test/x?page=2'
  );
  // Repeated keys collapse to the one value set.
  assert.equal(
    u.applyQueryChanges('https://a.test/x?tag=a&b=1&tag=b', [{ name: 'tag', value: 'c' }]),
    'https://a.test/x?tag=c&b=1'
  );
  // A set without a value writes a bare flag.
  assert.equal(
    u.applyQueryChanges('https://a.test/x?a=1', [{ name: 'debug' }]),
    'https://a.test/x?a=1&debug'
  );
});

test('applyQueryChanges: add appends another value, remove drops every value', () => {
  const { NetworkOverridesUtils: u } = createUiContext();
  assert.equal(
    u.applyQueryChanges('https://a.test/x?tag=a', [{ name: 'tag', value: 'b', action: 'add' }]),
    'https://a.test/x?tag=a&tag=b'
  );
  assert.equal(
    u.applyQueryChanges('https://a.test/x?debug=1&a=1&debug', [
      { name: 'debug', action: 'remove' },
    ]),
    'https://a.test/x?a=1'
  );
  // Removing the last parameter drops the "?" too.
  assert.equal(
    u.applyQueryChanges('https://a.test/x?debug=1', [{ name: 'debug', action: 'remove' }]),
    'https://a.test/x'
  );
  // Changes apply in order.
  assert.equal(
    u.applyQueryChanges('https://a.test/x?a=1', [
      { name: 'a', action: 'remove' },
      { name: 'a', value: '2', action: 'add' },
    ]),
    'https://a.test/x?a=2'
  );
});

test('applyQueryChanges: untouched parameters and the fragment stay byte for byte', () => {
  const { NetworkOverridesUtils: u } = createUiContext();
  assert.equal(
    u.applyQueryChanges('https://a.test/x?q=a%20b&flag&sig=AB%2Bc+d#top', [
      { name: 'page', value: 'two words&more' },
    ]),
    'https://a.test/x?q=a%20b&flag&sig=AB%2Bc+d&page=two%20words%26more#top'
  );
  // Names are compared decoded.
  assert.equal(
    u.applyQueryChanges('https://a.test/x?my%20key=1&b=2', [{ name: 'my key', action: 'remove' }]),
    'https://a.test/x?b=2'
  );
  // No change leaves the URL as it is.
  assert.equal(u.applyQueryChanges('https://a.test/x?a=1', []), 'https://a.test/x?a=1');
});

test('applyQueryChanges: values go through the fill function before encoding', () => {
  const { NetworkOverridesUtils: u } = createUiContext();
  assert.equal(
    u.applyQueryChanges('https://a.test/x', [{ name: 'token', value: '{{t}}' }], value =>
      value.replace('{{t}}', 'a b')
    ),
    'https://a.test/x?token=a%20b'
  );
});

test('query change text round-trips and rejects lines it cannot read', () => {
  const { NetworkOverridesUtils: u } = createUiContext();
  const text = 'page=2\n+tag=new value\n-debug\nflag\n  \nempty=';
  const parsed = u.parseQueryChanges(text);
  assert.deepEqual(plain(parsed), {
    changes: [
      { name: 'page', value: '2', action: 'set' },
      { name: 'tag', value: 'new value', action: 'add' },
      { name: 'debug', action: 'remove' },
      { name: 'flag', action: 'set' },
      { name: 'empty', value: '', action: 'set' },
    ],
  });
  assert.equal(
    u.formatQueryChanges(parsed.changes),
    'page=2\n+tag=new value\n-debug\nflag\nempty='
  );
  assert.deepEqual(plain(u.parseQueryChanges('-debug=1')), { error: '-debug=1' });
  assert.deepEqual(plain(u.parseQueryChanges('=1')), { error: '=1' });
  assert.deepEqual(plain(u.parseQueryChanges('+tag')), { error: '+tag' });
  assert.deepEqual(plain(u.parseQueryChanges('')), { changes: [] });
});

// ---- background: the request is sent with the new URL ------------------------

function continueFor(harness, requestId) {
  return harness.commandLog.find(
    ({ method, params }) => method === 'Fetch.continueRequest' && params.requestId === requestId
  );
}

test('Background sends the request with the changed query, with headers and variables', async () => {
  const harness = createBackgroundHarness();
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    variables: { env: 'staging' },
    overrides: [
      {
        pattern: '/api/list',
        body: '',
        mode: 'passthrough',
        requestQuery: [
          { name: 'page', value: '2', action: 'set' },
          { name: 'env', value: '{{env}}', action: 'add' },
          { name: 'debug', action: 'remove' },
        ],
        requestHeaders: [{ name: 'X-Debug', value: '1' }],
      },
    ],
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId: 'q-1',
    request: { url: `${TEST_DOMAIN}/api/list?page=1&debug=true`, method: 'GET', headers: {} },
    resourceType: 'Fetch',
  });

  const cmd = continueFor(harness, 'q-1');
  assert.ok(cmd, 'the request is continued');
  assert.equal(cmd.params.url, `${TEST_DOMAIN}/api/list?page=2&env=staging`);
  assert.ok(cmd.params.headers.some(h => h.name === 'x-debug' && h.value === '1'));
});

test('Background leaves the URL alone when the query changes change nothing', async () => {
  const harness = createBackgroundHarness();
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides: [
      {
        pattern: '/api/list',
        body: '',
        mode: 'passthrough',
        requestQuery: [{ name: 'debug', action: 'remove' }],
      },
    ],
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId: 'q-2',
    request: { url: `${TEST_DOMAIN}/api/list?page=1`, method: 'GET', headers: {} },
    resourceType: 'Fetch',
  });
  const cmd = continueFor(harness, 'q-2');
  assert.ok(cmd);
  assert.equal('url' in cmd.params, false);
});

test('Background matches the response of a changed request by the URL the page sent', async () => {
  const harness = createBackgroundHarness();
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides: [
      {
        pattern: '/qp/mock',
        body: '{"mocked":"query"}',
        mode: 'text',
        matchQuery: [{ name: 'debug' }],
        requestQuery: [{ name: 'debug', action: 'remove' }],
      },
    ],
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId: 'q-3',
    request: { url: `${TEST_DOMAIN}/qp/mock?debug=1`, method: 'GET', headers: {} },
    resourceType: 'Fetch',
  });
  assert.equal(continueFor(harness, 'q-3')?.params.url, `${TEST_DOMAIN}/qp/mock`);
  // Chrome reports the response with the address the server got.
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId: 'q-3',
    request: { url: `${TEST_DOMAIN}/qp/mock`, method: 'GET', headers: {} },
    responseStatusCode: 200,
    responseHeaders: [],
    resourceType: 'Fetch',
  });
  await new Promise(resolve => setTimeout(resolve, 20));
  const fulfill = harness.commandLog.find(
    ({ method, params }) => method === 'Fetch.fulfillRequest' && params.requestId === 'q-3'
  );
  assert.ok(fulfill, 'the rule still answers the response');
});

// ---- rule editor, summary and import ------------------------------------------

function click(harness, selector) {
  harness.document
    .querySelector(selector)
    .dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
}

test('Rule editor saves query changes and shows them again when editing', async () => {
  const harness = createUiHarness({
    storageState: { enabled: true, overrides: [] },
    apis: [{ url: `${TEST_DOMAIN}/api/orders?page=1`, type: 'fetch' }],
  });
  await flushUi(harness.window);
  click(harness, '.api-item');
  await flushUi(harness.window);

  const field = harness.document.getElementById('modal-request-query');
  assert.ok(field, 'the editor has a query change field');
  field.value = 'page=2\n+tag=new\n-debug';
  click(harness, '#save-override');
  await flushUi(harness.window);

  const saved = harness.localState.overrides[0];
  assert.deepEqual(plain(saved.requestQuery), [
    { name: 'page', value: '2', action: 'set' },
    { name: 'tag', value: 'new', action: 'add' },
    { name: 'debug', action: 'remove' },
  ]);

  click(harness, '[data-tab="overrides"]');
  await flushUi(harness.window);
  assert.match(harness.document.querySelector('.rule-summary').textContent, /3 query changes/);

  click(harness, '.edit-btn');
  await flushUi(harness.window);
  assert.equal(
    harness.document.getElementById('modal-request-query').value,
    'page=2\n+tag=new\n-debug'
  );
});

test('Rule editor refuses a query change line it cannot read', async () => {
  const harness = createUiHarness({
    storageState: { enabled: true, overrides: [] },
    apis: [{ url: `${TEST_DOMAIN}/api/orders`, type: 'fetch' }],
  });
  await flushUi(harness.window);
  click(harness, '.api-item');
  await flushUi(harness.window);
  harness.document.getElementById('modal-request-query').value = '-debug=1';
  click(harness, '#save-override');
  await flushUi(harness.window);
  assert.equal((harness.localState.overrides || []).length, 0);
  assert.match(harness.document.getElementById('modal-feedback').textContent, /-debug=1/);
});

test('Rule editor saves no requestQuery when the field is empty', async () => {
  const harness = createUiHarness({
    storageState: { enabled: true, overrides: [] },
    apis: [{ url: `${TEST_DOMAIN}/api/orders`, type: 'fetch' }],
  });
  await flushUi(harness.window);
  click(harness, '.api-item');
  await flushUi(harness.window);
  click(harness, '#save-override');
  await flushUi(harness.window);
  assert.equal('requestQuery' in harness.localState.overrides[0], false);
});

test('Rule summary counts query changes', () => {
  const ui = createUiContext().NetworkOverridesUi;
  assert.equal(
    ui.summarizeRule({
      pattern: '/api/list',
      body: '',
      mode: 'passthrough',
      requestQuery: [{ name: 'debug', action: 'remove' }],
    }),
    '/api/list → real response · 1 query change'
  );
});

function selectImportFile(harness, jsonText) {
  const file = new harness.window.File([jsonText], 'rules.json', { type: 'application/json' });
  const input = harness.document.getElementById('import-rules-input');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

test('Import keeps query changes and drops unknown keys inside them', async () => {
  const harness = createUiHarness({ apis: [], tabUrl: `${TEST_DOMAIN}/` });
  await flushUi(harness.window);
  selectImportFile(
    harness,
    JSON.stringify({
      version: 1,
      domain: TEST_DOMAIN,
      overrides: [
        {
          pattern: '/api/list',
          mode: 'passthrough',
          body: '',
          requestQuery: [
            { name: 'page', value: '2', action: 'set', extra: 1 },
            { name: 'debug', action: 'remove' },
          ],
        },
      ],
    })
  );
  await flushUi(harness.window);
  const saved = harness.localState[`overrides_${TEST_DOMAIN}`] || harness.localState.overrides;
  assert.deepEqual(plain(saved[0].requestQuery), [
    { name: 'page', value: '2', action: 'set' },
    { name: 'debug', action: 'remove' },
  ]);
});

test('Import rejects malformed query changes', async () => {
  const harness = createUiHarness({ apis: [], tabUrl: `${TEST_DOMAIN}/` });
  await flushUi(harness.window);
  for (const bad of [
    { requestQuery: 'page=2' },
    { requestQuery: [{ name: '' }] },
    { requestQuery: [{ name: 'a', value: 2 }] },
    { requestQuery: [{ name: 'a', action: 'rename' }] },
  ]) {
    selectImportFile(
      harness,
      JSON.stringify({
        version: 1,
        domain: TEST_DOMAIN,
        overrides: [{ pattern: 'x', mode: 'text', body: '', ...bad }],
      })
    );
    await flushUi(harness.window);
    assert.match(
      harness.document.querySelector('.notification-toast--error').textContent,
      /invalid/i,
      JSON.stringify(bad)
    );
    assert.equal(harness.localState[`overrides_${TEST_DOMAIN}`], undefined);
  }
});
