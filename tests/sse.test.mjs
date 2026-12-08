import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackgroundContext, normalize } from './test-harness.mjs';

const Sse = createBackgroundContext().NetworkOverridesSse;

// ---- serializer ------------------------------------------------------------------

test('serializes an event with a name, id, retry and multi-line data', () => {
  assert.equal(
    Sse.serializeEvent({ event: 'token', id: '7', retry: 2500, data: 'Hello\nworld' }),
    'event: token\nid: 7\nretry: 2500\ndata: Hello\ndata: world\n\n'
  );
});

test('every line ending in data starts a new data line, and empty lines stay', () => {
  assert.equal(
    Sse.serializeEvent({ data: 'a\r\nb\rc\n\nd' }),
    'data: a\ndata: b\ndata: c\ndata:\ndata: d\n\n'
  );
  assert.equal(Sse.serializeEvent({ data: '' }), 'data:\n\n');
  // A leading space survives: the reader drops only the one after the colon.
  assert.equal(Sse.serializeEvent({ data: ' x' }), 'data:  x\n\n');
});

test('an event with only an id or retry and no data is sent as a control block', () => {
  assert.equal(Sse.serializeEvent({ retry: 1000, data: '' }), 'retry: 1000\n\n');
  assert.equal(Sse.serializeEvent({ id: '9', data: '' }), 'id: 9\n\n');
});

test('line breaks in a name or id cannot start a new field', () => {
  assert.equal(
    Sse.serializeEvent({ event: 'a\nb', id: 'x\r\ny', data: 'd' }),
    'event: a b\nid: x y\ndata: d\n\n'
  );
});

test('the response body plays the events as many times as the stream repeats', () => {
  const stream = { events: [{ data: 'a' }, { data: 'b' }], repeat: 2 };
  assert.equal(Sse.responseBody(stream), 'data: a\n\ndata: b\n\ndata: a\n\ndata: b\n\n');
  // A loop is played by the page; the body holds one pass.
  assert.equal(Sse.responseBody({ ...stream, loop: true }), 'data: a\n\ndata: b\n\n');
  // The data goes through the fill function (variables and templates).
  assert.equal(
    Sse.responseBody({ events: [{ data: 'hi {{name}}' }] }, text =>
      text.replace('{{name}}', 'Ann')
    ),
    'data: hi Ann\n\n'
  );
});

test('a body splits back into one block per event', () => {
  const body = Sse.responseBody({
    events: [{ event: 'x', data: 'a\nb' }, { data: '' }, { retry: 5, data: '' }],
  });
  assert.deepEqual(normalize(Sse.splitBlocks(body)), [
    'event: x\ndata: a\ndata: b\n\n',
    'data:\n\n',
    'retry: 5\n\n',
  ]);
  assert.deepEqual(normalize(Sse.splitBlocks('')), []);
});

// ---- parser ----------------------------------------------------------------------

test('parses names, ids, retry and multi-line data, skipping comments', () => {
  const text =
    ': a comment\n' +
    'event: token\nid: 1\ndata: Hello\ndata: world\n\n' +
    ':keep-alive\n\n' +
    'retry: 3000\ndata:{"done":true}\n\n';
  assert.deepEqual(normalize(Sse.parseEventStream(text)), [
    { event: 'token', id: '1', data: 'Hello\nworld' },
    { retry: 3000, data: '{"done":true}' },
  ]);
});

test('parses CRLF and lone CR line endings and a leading byte order mark', () => {
  const text = '﻿data: a\r\ndata: b\r\n\r\nevent: e\rdata: c\r\r';
  assert.deepEqual(normalize(Sse.parseEventStream(text)), [
    { data: 'a\nb' },
    { event: 'e', data: 'c' },
  ]);
});

test('follows the field rules: one space dropped, bad retry and NUL ids ignored', () => {
  const text =
    'data:  two spaces\nretry: 12a\nid: a\u0000b\n\n' +
    'data\nfoo: bar\n\n' +
    'id: 5\nretry: 0\n\n';
  assert.deepEqual(normalize(Sse.parseEventStream(text)), [
    { data: ' two spaces' },
    { data: '' },
    { id: '5', retry: 0, data: '' },
  ]);
});

test('a last event without the closing blank line is kept for pasted text', () => {
  assert.deepEqual(normalize(Sse.parseEventStream('data: a\n\ndata: b')), [
    { data: 'a' },
    { data: 'b' },
  ]);
  assert.deepEqual(normalize(Sse.parseEventStream('')), []);
  assert.deepEqual(normalize(Sse.parseEventStream(': only a comment\n')), []);
});

test('the incremental parser joins lines split across chunks, CRLF included', () => {
  const blocks = [];
  const parser = Sse.createParser(block => blocks.push(block));
  for (const chunk of ['da', 'ta: he', 'llo\r', '\n', '\r\nid: 2\ndata: x\n', '\n', 'data: tail']) {
    parser.push(chunk);
  }
  assert.deepEqual(normalize(blocks), [{ data: 'hello' }, { id: '2', data: 'x' }]);
  // A stream that ends mid-event drops it, as EventSource does.
  parser.end(false);
  assert.equal(blocks.length, 2);
});

test('serializing parsed events gives back the same events', () => {
  const events = [
    { event: 'delta', id: 'a1', data: '{"t":"Hel"}' },
    { data: 'line 1\nline 2\n' },
    { retry: 1500, data: '' },
    { event: 'done', data: '[DONE]' },
  ];
  const text = events.map(event => Sse.serializeEvent(event)).join('');
  assert.deepEqual(normalize(Sse.parseEventStream(text)), events);
});

// ---- schedule header -------------------------------------------------------------

test('the schedule header carries the delays and the loop and keep-open choices', () => {
  const stream = {
    events: [{ data: 'a', delayMs: 0 }, { data: 'b', delayMs: 250 }, { data: 'c' }],
    loop: true,
    keepOpen: true,
  };
  const header = Sse.scheduleHeader(stream);
  assert.equal(header, 'delays=0,250,0;loop=1;open=1');
  assert.deepEqual(normalize(Sse.parseScheduleHeader(header)), {
    delays: [0, 250, 0],
    loop: true,
    keepOpen: true,
  });
  assert.deepEqual(normalize(Sse.parseScheduleHeader('delays=5;loop=0;open=0')), {
    delays: [5],
    loop: false,
    keepOpen: false,
  });
  assert.equal(Sse.parseScheduleHeader(null), null);
  assert.equal(Sse.parseScheduleHeader('nonsense'), null);
  assert.equal(Sse.parseScheduleHeader('delays=1,x'), null);
  assert.equal(Sse.parseScheduleHeader('delays=999999'), null);
});

// ---- validation ------------------------------------------------------------------

test('streamError accepts a valid stream and names what is wrong otherwise', () => {
  assert.equal(Sse.streamError({ events: [{ data: 'a', delayMs: 10 }], repeat: 3 }), null);
  assert.equal(Sse.streamError({ events: [{ data: 'a' }], loop: true, keepOpen: true }), null);
  assert.match(Sse.streamError(null), /events/);
  assert.match(Sse.streamError({ events: [] }), /at least one event/);
  assert.match(Sse.streamError({ events: [{ data: 1 }] }), /data/);
  assert.match(Sse.streamError({ events: [{ data: 'a', delayMs: -1 }] }), /delay/);
  assert.match(Sse.streamError({ events: [{ data: 'a', delayMs: 120001 }] }), /delay/);
  assert.match(Sse.streamError({ events: [{ data: 'a', retry: 1.5 }] }), /retry/);
  assert.match(Sse.streamError({ events: [{ data: 'a', event: 3 }] }), /name/);
  assert.match(Sse.streamError({ events: [{ data: 'a', id: {} }] }), /id/);
  assert.match(Sse.streamError({ events: [{ data: 'a' }], repeat: 0 }), /repeat/);
  assert.match(Sse.streamError({ events: [{ data: 'a' }], repeat: 101 }), /repeat/);
  assert.match(Sse.streamError({ events: [{ data: 'a' }], loop: 'yes' }), /loop/);
  const many = Array.from({ length: Sse.MAX_EVENTS + 1 }, () => ({ data: 'a' }));
  assert.match(Sse.streamError({ events: many }), /events/);
});

// ---- pacing (fake timers) --------------------------------------------------------

function pace(t, options) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  let ended = 0;
  const pacer = Sse.createPacer({
    ...options,
    send: block => sent.push(block),
    end: () => ended++,
    timers: { setTimeout, clearTimeout },
  });
  return { pacer, sent, ended: () => ended };
}

test('the pacer waits each delay before its event, then closes', t => {
  const { pacer, sent, ended } = pace(t, {
    blocks: ['a', 'b', 'c'],
    delays: [0, 100, 50],
    loop: false,
    keepOpen: false,
  });
  pacer.start();
  assert.deepEqual(sent, ['a']);
  t.mock.timers.tick(99);
  assert.deepEqual(sent, ['a']);
  t.mock.timers.tick(1);
  assert.deepEqual(sent, ['a', 'b']);
  assert.equal(ended(), 0);
  t.mock.timers.tick(50);
  assert.deepEqual(sent, ['a', 'b', 'c']);
  assert.equal(ended(), 1);
});

test('repeated passes reuse the delays of one pass', t => {
  const { pacer, sent } = pace(t, {
    blocks: ['a', 'b', 'a', 'b'],
    delays: [10, 20],
    loop: false,
    keepOpen: true,
  });
  pacer.start();
  t.mock.timers.tick(10);
  t.mock.timers.tick(20);
  t.mock.timers.tick(10);
  assert.deepEqual(sent, ['a', 'b', 'a']);
  t.mock.timers.tick(20);
  assert.deepEqual(sent, ['a', 'b', 'a', 'b']);
});

test('a kept-open stream does not end after the last event', t => {
  const { pacer, sent, ended } = pace(t, {
    blocks: ['a'],
    delays: [0],
    loop: false,
    keepOpen: true,
  });
  pacer.start();
  t.mock.timers.tick(60000);
  assert.deepEqual(sent, ['a']);
  assert.equal(ended(), 0);
});

test('a loop plays forever and a zero-delay loop waits a second between passes', t => {
  const { pacer, sent, ended } = pace(t, {
    blocks: ['a', 'b'],
    delays: [0, 0],
    loop: true,
    keepOpen: false,
  });
  pacer.start();
  assert.deepEqual(sent, ['a', 'b']);
  t.mock.timers.tick(Sse.LOOP_FLOOR_MS - 1);
  assert.deepEqual(sent, ['a', 'b']);
  t.mock.timers.tick(1);
  assert.deepEqual(sent, ['a', 'b', 'a', 'b']);
  // The mocked clock runs one timer per tick, so a pass is ticked at a time.
  for (let i = 0; i < 3; i++) t.mock.timers.tick(Sse.LOOP_FLOOR_MS);
  assert.equal(sent.length, 10);
  assert.equal(ended(), 0);
  pacer.stop();
  t.mock.timers.tick(Sse.LOOP_FLOOR_MS);
  assert.equal(sent.length, 10);
});

test('a loop with delays keeps them and needs no extra wait', t => {
  const { pacer, sent } = pace(t, {
    blocks: ['a', 'b'],
    delays: [100, 100],
    loop: true,
    keepOpen: false,
  });
  pacer.start();
  for (let i = 0; i < 4; i++) t.mock.timers.tick(100);
  assert.deepEqual(sent, ['a', 'b', 'a', 'b']);
});

test('stop clears the pending event and nothing more is sent or ended', t => {
  const { pacer, sent, ended } = pace(t, {
    blocks: ['a', 'b'],
    delays: [0, 500],
    loop: false,
    keepOpen: false,
  });
  pacer.start();
  pacer.stop();
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, ['a']);
  assert.equal(ended(), 0);
});

test('an empty stream ends at once unless it is kept open', t => {
  const closed = pace(t, { blocks: [], delays: [], loop: true, keepOpen: false });
  closed.pacer.start();
  assert.equal(closed.ended(), 1);
});
