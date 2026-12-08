import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from './test-harness.mjs';
import { createBackgroundHarness } from './background-test-harness.mjs';
import { TEST_DOMAIN, TEST_API_URL } from './config.mjs';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const decode = body => Buffer.from(body, 'base64').toString('utf8');

const sseRule = fields => ({
  pattern: 'https://example.com/api/*',
  body: '',
  mode: 'sse',
  sse: {
    events: [
      { event: 'token', id: '1', data: 'Hello', delayMs: 0 },
      { data: 'line 1\nline 2', delayMs: 200 },
    ],
  },
  ...fields,
});

async function attachWith(overrides, variables) {
  const harness = createBackgroundHarness();
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides,
    variables,
  });
  for (let i = 0; i < 5; i += 1) await settle();
  return harness;
}

function pause(harness, requestId, extra = {}) {
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId,
    request: { url: TEST_API_URL, method: 'GET', headers: {} },
    resourceType: 'EventSource',
    ...extra,
  });
  return harness.commandLog.filter(({ params }) => params?.requestId === requestId);
}

const headerOf = (headers, name) =>
  headers.find(header => header.name.toLowerCase() === name.toLowerCase())?.value;

test('an event-stream rule answers at the request stage with the serialized events', async () => {
  const harness = await attachWith([sseRule({ sse: { ...sseRule().sse, repeat: 2 } })]);
  const commands = pause(harness, 'sse-1');
  assert.deepEqual(
    commands.map(({ method }) => method),
    ['Fetch.fulfillRequest']
  );
  const { params } = commands[0];
  assert.equal(params.responseCode, 200);
  const pass = 'event: token\nid: 1\ndata: Hello\n\ndata: line 1\ndata: line 2\n\n';
  assert.equal(decode(params.body), pass + pass);
  const headers = normalize(params.responseHeaders);
  assert.equal(headerOf(headers, 'content-type'), 'text/event-stream; charset=utf-8');
  assert.equal(headerOf(headers, 'cache-control'), 'no-cache');
  assert.equal(headerOf(headers, 'x-network-overrides-stream'), 'delays=0,200;loop=0;open=0');
  assert.equal(headerOf(headers, 'x-network-overrides'), 'true');
});

test('a cross-origin page may read the schedule header', async () => {
  const harness = await attachWith([
    sseRule({ responseHeaders: [{ name: 'Access-Control-Expose-Headers', value: 'X-Mine' }] }),
  ]);
  const [{ params }] = pause(harness, 'sse-cors', {
    request: {
      url: TEST_API_URL,
      method: 'GET',
      headers: { Origin: 'https://app.test' },
    },
  });
  const headers = normalize(params.responseHeaders);
  assert.equal(headerOf(headers, 'access-control-allow-origin'), 'https://app.test');
  assert.equal(
    headerOf(headers, 'access-control-expose-headers'),
    'X-Mine, x-network-overrides-stream'
  );
});

test('event data is filled with variables and placeholders; the rule status and headers apply', async () => {
  const harness = await attachWith(
    [
      sseRule({
        statusCode: 201,
        responseHeaders: [{ name: 'Content-Type', value: 'text/event-stream' }],
        sse: { events: [{ data: '{{greeting}} {{param:1}}' }], loop: true, keepOpen: true },
      }),
    ],
    { greeting: 'hi' }
  );
  const [{ params }] = pause(harness, 'sse-vars', {
    request: { url: 'https://example.com/api/chat', method: 'GET', headers: {} },
  });
  assert.equal(params.responseCode, 201);
  assert.equal(decode(params.body), 'data: hi chat\n\n');
  const headers = normalize(params.responseHeaders);
  assert.equal(headerOf(headers, 'content-type'), 'text/event-stream');
  assert.equal(headerOf(headers, 'x-network-overrides-stream'), 'delays=0;loop=1;open=1');
});

test('the schedule header of a rule cannot be replaced by the rule headers', async () => {
  const harness = await attachWith([
    sseRule({ responseHeaders: [{ name: 'X-Network-Overrides-Stream', value: 'delays=9' }] }),
  ]);
  const [{ params }] = pause(harness, 'sse-marker');
  const values = normalize(params.responseHeaders)
    .filter(header => header.name.toLowerCase() === 'x-network-overrides-stream')
    .map(header => header.value);
  assert.deepEqual(values, ['delays=0,200;loop=0;open=0']);
});

test('an event-stream rule leaves a request that reached the response stage alone', async () => {
  const harness = await attachWith([sseRule()]);
  const commands = pause(harness, 'sse-late', { responseStatusCode: 200, responseHeaders: [] });
  assert.deepEqual(
    commands.map(({ method }) => method),
    ['Fetch.continueRequest']
  );
});

test('the page wrapper gets the patterns of enabled event-stream rules, variables filled', async () => {
  const harness = await attachWith(
    [
      sseRule({ pattern: 'https://{{host}}/stream', method: 'GET' }),
      sseRule({ pattern: 'off', enabled: false }),
      sseRule({
        pattern: '/q',
        matchQuery: [{ name: 'stream' }],
        matchHeaders: [{ name: 'x-a' }],
        graphqlOperation: 'Chat',
      }),
      { pattern: 'users', body: '{}', mode: 'text' },
    ],
    { host: 'example.com' }
  );
  const add = harness.commandLog.find(
    ({ method }) => method === 'Page.addScriptToEvaluateOnNewDocument'
  );
  assert.ok(add, 'the wrapper is installed for an event-stream rule');
  const source = add.params.source;
  assert.ok(source.startsWith('((function (rules, streams)'));
  const targets = [
    { pattern: 'https://example.com/stream', method: 'GET' },
    // Query conditions go along; header conditions stay with the background.
    { pattern: '/q', matchQuery: [{ name: 'stream' }], needsBody: true },
  ];
  assert.ok(source.endsWith(`)([], ${JSON.stringify(targets)});`));
});

test('turning the last event-stream rule off clears the wrapper', async () => {
  const harness = await attachWith([sseRule()]);
  harness.commandLog.length = 0;
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides: [sseRule({ enabled: false })],
  });
  for (let i = 0; i < 5; i += 1) await settle();
  const methods = harness.commandLog.map(({ method }) => method);
  assert.ok(methods.includes('Page.removeScriptToEvaluateOnNewDocument'));
  const clear = harness.commandLog.find(({ method }) => method === 'Runtime.evaluate');
  assert.ok(clear.params.expression.includes('setRules([])'));
});
