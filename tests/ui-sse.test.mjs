import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUiContext,
  createUiHarness,
  flushUi,
  closeAllUiHarnessWindows,
  normalize,
} from './test-harness.mjs';
import { TEST_DOMAIN } from './config.mjs';

after(() => {
  closeAllUiHarnessWindows();
});

const ui = createUiContext().NetworkOverridesUi;
const KEY = `overrides_${TEST_DOMAIN}`;

const $ = (harness, selector) => harness.document.querySelector(selector);
const $$ = (harness, selector) => Array.from(harness.document.querySelectorAll(selector));
const shown = el => {
  for (let node = el; node; node = node.parentElement) {
    if (node.style?.display === 'none' || node.hidden) return false;
  }
  return true;
};
const savedRules = harness => normalize(harness.localState[KEY] || []);

function click(harness, element) {
  element.dispatchEvent(new harness.window.MouseEvent('click', { bubbles: true }));
}

function setValue(harness, element, value) {
  element.value = value;
  element.dispatchEvent(new harness.window.Event('input', { bubbles: true }));
}

function setMode(harness, value) {
  const select = $(harness, '#modal-mode');
  select.value = value;
  select.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
}

async function panel(options = {}) {
  const harness = createUiHarness({ page: 'panel.html', tabUrl: `${TEST_DOMAIN}/`, ...options });
  await flushUi(harness.window);
  return harness;
}

async function openNewRule(harness, pattern = '/api/chat') {
  click(harness, $(harness, '#add-api-btn'));
  await flushUi(harness.window);
  setValue(harness, $(harness, '#modal-pattern'), pattern);
}

async function openFirstRule(harness) {
  click(harness, $(harness, '.tab-btn[data-tab="overrides"]'));
  await flushUi(harness.window);
  click(harness, $(harness, '#list .edit-btn'));
  await flushUi(harness.window, 6);
}

async function save(harness) {
  click(harness, $(harness, '#save-override'));
  await flushUi(harness.window, 6);
}

const rowValues = harness =>
  $$(harness, '#modal-sse-events .sse-event').map(row => ({
    delay: row.querySelector('.sse-event-delay').value,
    event: row.querySelector('.sse-event-name').value,
    id: row.querySelector('.sse-event-id').value,
    retry: row.querySelector('.sse-event-retry').value,
    data: row.querySelector('.sse-event-data').value,
  }));

test('the Event stream preset turns the body into a list of events and saves it', async () => {
  const harness = await panel();
  await openNewRule(harness);
  assert.equal(shown($(harness, '#modal-sse-fields')), false);
  click(harness, $(harness, '.preset-btn[data-preset="event-stream"]'));
  await flushUi(harness.window);

  assert.equal($(harness, '#modal-mode').value, 'sse');
  assert.equal(shown($(harness, '#modal-sse-fields')), true);
  assert.equal(shown($(harness, '#modal-body')), false, 'the body box is put away');
  assert.equal(shown($(harness, '#modal-respond-at-request')), false);
  assert.equal(shown($(harness, '#modal-request-body')), false);
  assert.equal(rowValues(harness).length, 4);

  await save(harness);
  const [rule] = savedRules(harness);
  assert.equal(rule.mode, 'sse');
  assert.equal(rule.body, '');
  assert.equal(rule.respondAtRequest, undefined);
  assert.deepEqual(rule.sse, {
    events: [
      { event: 'token', data: '{"text":"Hello"}' },
      { event: 'token', data: '{"text":" from"}', delayMs: 300 },
      { event: 'token', data: '{"text":" a mock stream"}', delayMs: 300 },
      { event: 'done', data: '[DONE]', delayMs: 300 },
    ],
  });
});

test('events are added, edited, moved and removed, with the play options', async () => {
  const harness = await panel();
  await openNewRule(harness);
  setMode(harness, 'sse');
  await flushUi(harness.window);
  // One empty event to start from.
  assert.equal(rowValues(harness).length, 1);
  click(harness, $(harness, '#modal-sse-add'));
  click(harness, $(harness, '#modal-sse-add'));
  const rows = $$(harness, '#modal-sse-events .sse-event');
  assert.equal(rows.length, 3);
  assert.equal(rows[2].querySelector('.sse-event-number').textContent, '#3');
  setValue(harness, rows[0].querySelector('.sse-event-data'), 'first\nsecond line');
  setValue(harness, rows[0].querySelector('.sse-event-id'), 'a1');
  setValue(harness, rows[1].querySelector('.sse-event-name'), 'update');
  setValue(harness, rows[1].querySelector('.sse-event-retry'), '5000');
  setValue(harness, rows[1].querySelector('.sse-event-delay'), '250');
  setValue(harness, rows[2].querySelector('.sse-event-data'), 'gone');
  click(harness, rows[2].querySelector('.sse-event-remove'));
  click(harness, rows[1].querySelector('.sse-event-up'));
  setValue(harness, $(harness, '#modal-sse-repeat'), '3');
  $(harness, '#modal-sse-close').checked = false;

  await save(harness);
  assert.deepEqual(savedRules(harness)[0].sse, {
    events: [
      { event: 'update', data: '', retry: 5000, delayMs: 250 },
      { data: 'first\nsecond line', id: 'a1' },
    ],
    repeat: 3,
    keepOpen: true,
  });
});

test('a saved event stream fills the editor again; loop turns repeat off', async () => {
  const harness = await panel({
    storageState: {
      [KEY]: [
        {
          pattern: '/api/live',
          body: '',
          mode: 'sse',
          sse: {
            events: [{ event: 'tick', id: '7', retry: 100, data: 'x', delayMs: 40 }],
            loop: true,
          },
        },
      ],
    },
  });
  await openFirstRule(harness);
  assert.equal($(harness, '#modal-mode').value, 'sse');
  assert.equal(shown($(harness, '#modal-sse-fields')), true);
  assert.deepEqual(rowValues(harness), [
    { delay: '40', event: 'tick', id: '7', retry: '100', data: 'x' },
  ]);
  assert.equal($(harness, '#modal-sse-loop').checked, true);
  assert.equal($(harness, '#modal-sse-repeat').disabled, true);
  assert.equal($(harness, '#modal-sse-close').checked, true);
  await save(harness);
  assert.deepEqual(savedRules(harness)[0].sse, {
    events: [{ event: 'tick', id: '7', retry: 100, data: 'x', delayMs: 40 }],
    loop: true,
  });
});

test('pasted text/event-stream text replaces the events, spaced by the chosen wait', async () => {
  const harness = await panel();
  await openNewRule(harness);
  setMode(harness, 'sse');
  setValue(
    harness,
    $(harness, '#modal-sse-raw'),
    ': comment\r\nevent: token\r\ndata: Hel\r\n\r\ndata: lo\r\nid: 2\r\n\r\ndata: [DONE]'
  );
  setValue(harness, $(harness, '#modal-sse-import-gap'), '50');
  click(harness, $(harness, '#modal-sse-raw-import'));
  await flushUi(harness.window);
  assert.match($(harness, '#modal-feedback').textContent, /Imported 3 event/);
  await save(harness);
  assert.deepEqual(savedRules(harness)[0].sse.events, [
    { event: 'token', data: 'Hel' },
    { data: 'lo', id: '2', delayMs: 50 },
    { data: '[DONE]', delayMs: 50 },
  ]);
});

test('text with no event is refused and keeps the events', async () => {
  const harness = await panel();
  await openNewRule(harness);
  setMode(harness, 'sse');
  setValue(harness, $(harness, '#modal-sse-raw'), ': only a comment');
  click(harness, $(harness, '#modal-sse-raw-import'));
  await flushUi(harness.window);
  assert.match($(harness, '#modal-feedback').textContent, /No event found/);
  assert.equal(rowValues(harness).length, 1);
});

test('"Import from captured stream" reads the latest captured body the pattern matches', async () => {
  const url = `${TEST_DOMAIN}/api/chat?q=1`;
  const harness = await panel({
    apis: [{ url, type: 'fetch', method: 'GET' }],
    apiBodies: { [url]: 'data: {"t":"a"}\n\ndata: {"t":"b"}\n\n' },
  });
  await openNewRule(harness, '/api/chat');
  setMode(harness, 'sse');
  click(harness, $(harness, '#modal-sse-captured'));
  await flushUi(harness.window, 6);
  assert.deepEqual(
    rowValues(harness).map(row => [row.delay, row.data]),
    [
      ['', '{"t":"a"}'],
      ['100', '{"t":"b"}'],
    ]
  );

  setValue(harness, $(harness, '#modal-pattern'), '/nothing-here');
  click(harness, $(harness, '#modal-sse-captured'));
  await flushUi(harness.window, 6);
  assert.match($(harness, '#modal-feedback').textContent, /No captured request matches/);
});

test('switching to an event stream starts from a stream already in the body box', async () => {
  const harness = await panel();
  await openNewRule(harness);
  setValue(harness, $(harness, '#modal-body'), 'event: a\ndata: 1\n\nevent: b\ndata: 2\n\n');
  setMode(harness, 'sse');
  await flushUi(harness.window);
  assert.deepEqual(
    rowValues(harness).map(row => [row.event, row.data]),
    [
      ['a', '1'],
      ['b', '2'],
    ]
  );
});

test('an event stream needs an event and sane numbers to save', async () => {
  const harness = await panel();
  await openNewRule(harness);
  setMode(harness, 'sse');
  click(harness, $(harness, '#modal-sse-events .sse-event-remove'));
  await save(harness);
  assert.match($(harness, '#modal-feedback').textContent, /at least one event/);

  click(harness, $(harness, '#modal-sse-add'));
  setValue(harness, $(harness, '.sse-event-delay'), '200000');
  await save(harness);
  assert.match($(harness, '#modal-feedback').textContent, /from 0 to 120000/);

  setValue(harness, $(harness, '.sse-event-delay'), '0');
  setValue(harness, $(harness, '#modal-sse-repeat'), '0');
  await save(harness);
  assert.match($(harness, '#modal-feedback').textContent, /from 1 to 100 times/);
  assert.deepEqual(savedRules(harness), []);
});

test('an event-stream rule reads as one line in the rule list', () => {
  const rule = {
    pattern: '/api/chat',
    body: '',
    mode: 'sse',
    sse: { events: [{ data: 'a' }, { data: 'b' }], repeat: 2 },
  };
  assert.equal(ui.summarizeRule(rule), '/api/chat → 2 events · ×2');
  assert.equal(
    ui.summarizeRule({ ...rule, sse: { events: [{ data: 'a' }], loop: true } }),
    '/api/chat → 1 event · loop'
  );
});

test('rule files keep event streams and refuse broken ones', async () => {
  const harness = await panel();
  click(harness, $(harness, '[data-tab="overrides"]'));
  await flushUi(harness.window);
  const good = {
    pattern: '/api/chat',
    body: 'ignored',
    mode: 'sse',
    respondAtRequest: true,
    sse: { events: [{ data: 'a', delayMs: 5, extra: 1 }], repeat: 1, loop: false },
  };
  const importRules = overrides => {
    const file = new harness.window.File(
      [JSON.stringify({ version: 1, domain: TEST_DOMAIN, overrides })],
      'rules.json',
      { type: 'application/json' }
    );
    const input = harness.document.getElementById('import-rules-input');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new harness.window.Event('change', { bubbles: true }));
  };
  importRules([good, { ...good, pattern: 'bad', sse: { events: [] } }]);
  await flushUi(harness.window, 6);
  assert.deepEqual(savedRules(harness), []);
  importRules([{ pattern: 'stray', body: '', mode: 'text', sse: good.sse }]);
  await flushUi(harness.window, 6);
  assert.deepEqual(savedRules(harness), []);
  importRules([good]);
  await flushUi(harness.window, 6);
  assert.deepEqual(savedRules(harness), [
    { pattern: '/api/chat', mode: 'sse', body: '', sse: { events: [{ data: 'a', delayMs: 5 }] } },
  ]);
});

test('a new rule opened after an event-stream rule starts empty, as a text body', async () => {
  const harness = await panel({
    storageState: {
      [KEY]: [{ pattern: '/api/live', body: '', mode: 'sse', sse: { events: [{ data: 'x' }] } }],
    },
  });
  await openFirstRule(harness);
  assert.equal(rowValues(harness).length, 1);
  click(harness, $(harness, '#override-modal .modal-close'));
  await openNewRule(harness, '/api/other');
  assert.equal($(harness, '#modal-mode').value, 'text');
  assert.equal(shown($(harness, '#modal-sse-fields')), false);
  assert.equal(shown($(harness, '#modal-body')), true);
  assert.equal(rowValues(harness).length, 0);
  assert.equal($(harness, '#modal-sse-close').checked, true);
});
