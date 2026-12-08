import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createBackgroundContext } from './test-harness.mjs';

const background = createBackgroundContext();
const WRAPPER = background.NETWORK_OVERRIDES_WS_WRAPPER;
const Sse = background.NetworkOverridesSse;

class FakeWebSocket extends EventTarget {
  send() {}
}

class NativeEventSource extends EventTarget {
  constructor(url, init) {
    super();
    this.url = url;
    this.init = init;
    this.native = true;
  }
}

/** A page with the wrapper installed; `respond` plays the network (and the background). */
function setup(streams, respond) {
  const calls = [];
  const nativeFetch = async (input, init) => {
    calls.push({ input, init });
    return respond(input, init);
  };
  const window = {
    fetch: nativeFetch,
    EventSource: NativeEventSource,
    WebSocket: FakeWebSocket,
    EventTarget,
    Event,
    MessageEvent,
    Response,
    Request,
    Headers,
    ReadableStream,
    TextEncoder,
    TextDecoder,
    AbortController,
    DOMException,
    URL,
    location: { href: 'https://example.com/page', origin: 'https://example.com' },
    // Looked up at call time, so a test's mocked timers are the ones used.
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: id => clearTimeout(id),
    __nowsReport: () => {},
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(`(${WRAPPER})([], ${JSON.stringify(streams)});`, window);
  return { window, calls, nativeFetch };
}

/** What the background answers an event-stream rule with. */
function streamAnswer(stream, { status = 200, headers = {} } = {}) {
  return new Response(Sse.responseBody(stream), {
    status,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'x-network-overrides-stream': Sse.scheduleHeader(stream),
      ...headers,
    },
  });
}

const target = { pattern: 'https://example.com/api/*' };
// Lets the promises of fetch, text() and the stream reader run.
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve));
};
const text = value => new TextDecoder().decode(value);

test('fetch hands over the events of a stream answer one by one, at their delays', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = {
    events: [
      { data: 'a', delayMs: 0 },
      { data: 'b', delayMs: 100 },
      { data: 'c', delayMs: 50 },
    ],
  };
  const { window } = setup([target], () => streamAnswer(stream));
  const response = await window.fetch('/api/chat');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = response.body.getReader();
  assert.equal(text((await reader.read()).value), 'data: a\n\n');

  let next = null;
  reader.read().then(result => (next = result));
  t.mock.timers.tick(99);
  await flush();
  assert.equal(next, null, 'b waits for its delay');
  t.mock.timers.tick(1);
  await flush();
  assert.equal(text(next.value), 'data: b\n\n');

  next = null;
  reader.read().then(result => (next = result));
  t.mock.timers.tick(50);
  await flush();
  assert.equal(text(next.value), 'data: c\n\n');
  assert.equal((await reader.read()).done, true, 'the stream closes after the last event');
});

test('a kept-open stream stays open after its last event', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { window } = setup([target], () =>
    streamAnswer({ events: [{ data: 'only' }], keepOpen: true })
  );
  const reader = (await window.fetch('https://example.com/api/x')).body.getReader();
  assert.equal(text((await reader.read()).value), 'data: only\n\n');
  let next = null;
  reader.read().then(result => (next = result));
  t.mock.timers.tick(60000);
  await flush();
  assert.equal(next, null);
  await reader.cancel();
});

test('aborting the request stops the events ("stop generating")', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = { events: [{ data: 'a' }, { data: 'b', delayMs: 100 }], loop: true };
  const { window } = setup([target], () => streamAnswer(stream));
  const controller = new AbortController();
  const response = await window.fetch('/api/chat', { signal: controller.signal });
  const reader = response.body.getReader();
  await reader.read();
  controller.abort();
  await assert.rejects(reader.read(), error => error.name === 'AbortError');
  t.mock.timers.tick(1000);
  await flush();
});

test('a watched request the background did not answer with a stream is handed back untouched', async () => {
  const real = new Response('{"real":true}', { headers: { 'Content-Type': 'application/json' } });
  const { window, calls } = setup([target], () => real);
  assert.equal(await window.fetch('/api/chat', { method: 'POST' }), real);
  assert.equal(calls.length, 1);
});

test('requests no event-stream rule watches are not touched, even with the header', async () => {
  const answer = streamAnswer({ events: [{ data: 'a' }] });
  const { window } = setup(
    [{ pattern: 'https://example.com/api/*', method: 'POST' }],
    () => answer
  );
  // GET is not the rule's method, and /other is not its address.
  assert.equal(await window.fetch('/api/chat'), answer);
  assert.equal(await window.fetch(new Request('https://example.com/other')), answer);
});

test('nothing is wrapped while no event-stream rule is on', () => {
  const { window, nativeFetch } = setup([], () => new Response(''));
  assert.equal(window.EventSource, NativeEventSource);
  assert.equal(window.fetch, nativeFetch);
  // A rule turned on later wraps them.
  vm.runInContext(
    `window.__networkOverridesWsWrapper.setRules([], ${JSON.stringify([target])})`,
    window
  );
  assert.notEqual(window.EventSource, NativeEventSource);
  assert.notEqual(window.fetch, nativeFetch);
});

test('EventSource gets open, its named events in order with ids, then reconnects', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = {
    events: [
      { event: 'token', id: '1', data: 'Hel' },
      { event: 'token', data: 'lo\nworld', delayMs: 100 },
      { retry: 2000, data: '' },
      { data: '[DONE]', delayMs: 50 },
    ],
  };
  const { window, calls } = setup([target], () => streamAnswer(stream));
  const source = new window.EventSource('/api/stream');
  assert.ok(source instanceof window.EventSource);
  assert.equal(source.url, 'https://example.com/api/stream');
  assert.equal(source.readyState, 0);
  const seen = [];
  source.onopen = () => seen.push('open');
  source.addEventListener('token', e => seen.push(`token:${e.data}:${e.lastEventId}`));
  source.onmessage = e => seen.push(`message:${e.data}:${e.lastEventId}`);
  source.onerror = () => seen.push(`error:${source.readyState}`);
  await flush();
  assert.equal(source.readyState, 1);
  assert.deepEqual(seen, ['open', 'token:Hel:1']);
  assert.equal(calls[0].init.headers.Accept, 'text/event-stream');

  t.mock.timers.tick(100);
  await flush();
  assert.deepEqual(seen.at(-1), 'token:lo\nworld:1');
  t.mock.timers.tick(50);
  await flush();
  assert.deepEqual(seen.slice(2), ['token:lo\nworld:1', 'message:[DONE]:1', 'error:0']);

  // The end of the stream reconnects after `retry`, telling the last id.
  t.mock.timers.tick(1999);
  await flush();
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.headers['Last-Event-ID'], '1');
  assert.equal(seen.filter(entry => entry === 'open').length, 2);

  source.close();
  assert.equal(source.readyState, 2);
  t.mock.timers.tick(10000);
  await flush();
  assert.equal(calls.length, 2);
});

test('EventSource fails for good on an answer that is not a 200 event stream', async () => {
  const { window } = setup([target], () => new Response('nope', { status: 404 }));
  const source = new window.EventSource('https://example.com/api/stream');
  const errors = [];
  source.addEventListener('error', () => errors.push(source.readyState));
  await flush();
  assert.deepEqual(errors, [2]);
  assert.equal(source.readyState, window.EventSource.CLOSED);
});

test('EventSource for an address no rule watches is the page own one', () => {
  const { window } = setup([target], () => new Response(''));
  const source = new window.EventSource('https://example.com/other', { withCredentials: true });
  assert.equal(source.native, true);
  assert.ok(source instanceof window.EventSource);
  assert.throws(() => window.EventSource('https://example.com/api/x'), { name: 'TypeError' });
});

test('a rule with query conditions or a body condition watches only requests it can answer', async () => {
  // A fresh answer each time: the paced EventSource reads the one it gets.
  let answer = null;
  const { window } = setup(
    [
      { pattern: 'https://example.com/api/q', matchQuery: [{ name: 'stream', value: '1' }] },
      { pattern: 'https://example.com/api/b', needsBody: true },
    ],
    () => (answer = streamAnswer({ events: [{ data: 'a' }] }))
  );
  // The query condition decides, for EventSource and fetch alike.
  assert.equal(new window.EventSource('/api/q?stream=0').native, true);
  const paced = new window.EventSource('/api/q?stream=1');
  assert.equal(paced.native, undefined);
  paced.close();
  let response = await window.fetch('/api/q');
  assert.equal(response, answer);
  // An EventSource has no body, so a rule that needs one never answers it.
  assert.equal(new window.EventSource('/api/b').native, true);
  response = await window.fetch('/api/b');
  assert.equal(response, answer);
  const posted = await window.fetch('/api/b', { method: 'POST', body: '{"stream":true}' });
  assert.notEqual(posted, answer);
  assert.equal(await posted.text(), 'data: a\n\n');
});
