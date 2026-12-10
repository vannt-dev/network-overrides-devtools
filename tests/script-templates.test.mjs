import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createUiContext } from './test-harness.mjs';
import { createBackgroundHarness } from './background-test-harness.mjs';
import { TEST_DOMAIN, TEST_API_URL } from './config.mjs';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await tick();
};

const { SCRIPT_TEMPLATES, findScriptTemplate } = createUiContext().NetworkOverridesScriptTemplates;

const REAL_BODY = JSON.stringify({
  plan: 'free',
  count: 3,
  users: [{ id: 1, tags: ['a'] }],
  meta: { pages: [1, 2] },
});

/**
 * Runs a template as a script rule through the background's real script
 * runner: the request is paused at the response stage with REAL_BODY, the
 * script is evaluated "in the page" and the fulfilled response comes back.
 */
async function runTemplate(
  id,
  { method = 'GET', url = `${TEST_API_URL}?id=7`, globals = {}, fails = false } = {}
) {
  const template = findScriptTemplate(id);
  assert.ok(template, `template ${id} exists`);
  const harness = createBackgroundHarness();
  Object.assign(harness.page.globals, globals);
  harness.callMessage({
    type: 'update',
    tabId: 7,
    tabUrl: `${TEST_DOMAIN}/`,
    enabled: true,
    overrides: [{ pattern: `${TEST_DOMAIN}/api/*`, body: template.code, mode: 'script' }],
  });
  await tick();
  harness.responseBodies.set('req', {
    body: Buffer.from(REAL_BODY, 'utf8').toString('base64'),
    base64Encoded: true,
  });
  harness.emitDebuggerEvent('Fetch.requestPaused', {
    requestId: 'req',
    request: {
      url,
      method,
      headers: { 'Content-Type': 'application/json' },
      postData: method === 'POST' ? '{"name":"Bob"}' : undefined,
    },
    responseHeaders: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'X-Origin', value: 'real' },
    ],
    responseStatusCode: 202,
    resourceType: 'Fetch',
  });
  await settle();
  const command = harness.commandLog.find(
    ({ method: name, params }) => name === 'Fetch.fulfillRequest' && params.requestId === 'req'
  );
  assert.ok(command, `template ${id} answers the request`);
  const header = name =>
    command.params.responseHeaders.find(item => item.name.toLowerCase() === name.toLowerCase())
      ?.value;
  assert.equal(
    header('x-network-overrides-error'),
    fails ? 'script' : undefined,
    `template ${id} ${fails ? 'fails' : 'does not fail'}`
  );
  const text = Buffer.from(command.params.body, 'base64').toString('utf8');
  return { status: command.params.responseCode, header, text, json: () => JSON.parse(text) };
}

/** A Math whose random() gives the values listed, in turn. */
function mathWith(...values) {
  const fake = Object.create(Math);
  fake.random = () => values.shift();
  return fake;
}

// What each template does to the sample response. Every template must have one.
const EXPECTATIONS = {
  'add-header': async () => {
    const res = await runTemplate('add-header');
    assert.equal(res.status, 202);
    assert.equal(res.header('x-debug'), 'network-overrides');
    assert.equal(res.header('x-origin'), 'real');
    assert.equal(res.text, REAL_BODY);
  },
  'change-json-field': async () => {
    const res = await runTemplate('change-json-field');
    assert.equal(res.status, 202);
    assert.deepEqual(res.json(), { ...JSON.parse(REAL_BODY), plan: 'pro' });
  },
  delay: async () => {
    const waits = [];
    const res = await runTemplate('delay', {
      globals: {
        setTimeout: (callback, ms) => {
          waits.push(ms);
          return setTimeout(callback, 0);
        },
      },
    });
    assert.deepEqual(waits, [2000]);
    assert.equal(res.status, 202);
    assert.equal(res.text, REAL_BODY);
  },
  'error-status': async () => {
    const res = await runTemplate('error-status');
    assert.equal(res.status, 500);
    assert.deepEqual(res.json(), { error: 'Internal Server Error' });
    assert.match(res.header('content-type'), /application\/json/);
  },
  'empty-list': async () => {
    const res = await runTemplate('empty-list');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json(), { plan: 'free', count: 3, users: [], meta: { pages: [] } });
  },
  'other-url': async () => {
    const calls = [];
    const res = await runTemplate('other-url', {
      url: `${TEST_DOMAIN}/api/v1/users?id=7`,
      globals: {
        fetch: async (url, init) => {
          calls.push({ url, method: init.method, body: init.body });
          return {
            status: 201,
            headers: { get: name => (name === 'content-type' ? 'text/plain' : null) },
            text: async () => 'from v2',
          };
        },
      },
    });
    assert.deepEqual(calls, [
      { url: `${TEST_DOMAIN}/api/v2/users?id=7`, method: 'GET', body: undefined },
    ]);
    assert.equal(res.status, 201);
    assert.equal(res.text, 'from v2');
    assert.equal(res.header('content-type'), 'text/plain');

    // A URL with no /v1/ (such as the /v2/ request itself, when the rule also
    // matches it) stops with an error instead of fetching itself again.
    calls.length = 0;
    const stopped = await runTemplate('other-url', {
      url: `${TEST_DOMAIN}/api/v2/users`,
      globals: { fetch: async url => calls.push(url) },
      fails: true,
    });
    assert.deepEqual(calls, []);
    assert.equal(stopped.status, 500);
    assert.match(stopped.text, /No \/v1\/ in .*\/api\/v2\/users/);
  },
  randomise: async () => {
    const res = await runTemplate('randomise', { globals: { Math: mathWith(0.425, 0.5) } });
    assert.equal(res.status, 202);
    assert.deepEqual(res.json(), { ...JSON.parse(REAL_BODY), count: 42, state: 'pending' });
  },
  flaky: async () => {
    const failed = await runTemplate('flaky', { globals: { Math: mathWith(0.1) } });
    assert.equal(failed.status, 503);
    assert.equal(failed.header('retry-after'), '1');
    assert.deepEqual(failed.json(), { error: 'Service Unavailable' });

    const passed = await runTemplate('flaky', { globals: { Math: mathWith(0.9) } });
    assert.equal(passed.status, 202);
    assert.equal(passed.text, REAL_BODY);
  },
  'by-method': async () => {
    const created = await runTemplate('by-method', {
      method: 'POST',
      globals: { Date: { now: () => 99 } },
    });
    assert.equal(created.status, 201);
    assert.deepEqual(created.json(), { id: 99, name: 'Bob' });

    const removed = await runTemplate('by-method', { method: 'DELETE' });
    assert.equal(removed.status, 204);
    assert.equal(removed.text, '');

    const listed = await runTemplate('by-method');
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.json(), [{ id: 1, name: 'Ann' }]);
  },
  'from-request': async () => {
    const res = await runTemplate('from-request');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json(), { id: '7', method: 'GET', matched: ['users?id=7'] });
  },
};

test('the library has 8-10 short, commented templates with unique ids', () => {
  assert.ok(SCRIPT_TEMPLATES.length >= 8 && SCRIPT_TEMPLATES.length <= 10);
  const ids = SCRIPT_TEMPLATES.map(template => template.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const template of SCRIPT_TEMPLATES) {
    const lines = template.code.split('\n');
    assert.ok(lines.length <= 16, `${template.id} is short (${lines.length} lines)`);
    assert.match(lines[0], /^\/\/ /, `${template.id} starts with a comment saying what it does`);
    assert.match(template.code, /\breturn\b/, `${template.id} returns a response`);
    assert.ok(!template.code.endsWith('\n'), `${template.id} has no trailing newline`);
  }
  assert.equal(findScriptTemplate('no-such-template'), undefined);
});

test('every template has an expected result below, and nothing else does', () => {
  assert.deepEqual(
    [...SCRIPT_TEMPLATES.map(template => template.id)].sort(),
    Object.keys(EXPECTATIONS).sort()
  );
});

for (const [id, check] of Object.entries(EXPECTATIONS)) {
  test(
    `the "${id}" template runs through the script runner and gives the expected response`,
    check
  );
}

test('each template has a picker option in both pages', () => {
  for (const page of ['panel.html', 'popup.html']) {
    const html = fs.readFileSync(page, 'utf8');
    const select = html.match(/<select id="modal-script-template"[\s\S]*?<\/select>/)?.[0] || '';
    const values = [...select.matchAll(/<option value="([^"]*)"/g)].map(match => match[1]);
    assert.deepEqual(
      values,
      ['', ...SCRIPT_TEMPLATES.map(template => template.id)],
      `${page} lists the templates in order`
    );
  }
});
