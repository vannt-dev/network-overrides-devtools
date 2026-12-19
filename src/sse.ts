/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference path="./shared.ts" />

// Server-Sent Events for event-stream rules: writing and reading the
// `text/event-stream` format, and playing events over time. Shared by the
// background (which answers the request), the editor (which imports pasted
// text) and the page-side wrapper (which spaces the events out), so nothing
// here may touch extension or DOM APIs.
namespace NetworkOverridesSse {
  type SseEvent = NetworkOverridesShared.SseEvent;
  type SseStream = NetworkOverridesShared.SseStream;

  export const MAX_EVENTS = 1000;
  export const MAX_REPEAT = 100;
  export const MAX_DELAY_MS = 120000;
  /** The wait between passes of a loop whose events have no delay, so the page is not flooded. */
  export const LOOP_FLOOR_MS = 1000;
  /** Response header telling the page wrapper how to space the events of the body. */
  export const SCHEDULE_HEADER = 'x-network-overrides-stream';
  export const CONTENT_TYPE = 'text/event-stream; charset=utf-8';

  const LINE_BREAK = /\r\n|\r|\n/;

  function oneLine(text: string): string {
    return text.replace(/\r\n|\r|\n/g, ' ');
  }

  function validRetry(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
  }

  /**
   * One event as `text/event-stream` text, ending with its blank line. An
   * event with no data but an id or retry is a control block: no data line
   * is written, so the page gets no message for it.
   */
  export function serializeEvent(event: SseEvent): string {
    const lines: string[] = [];
    if (event.event) lines.push(`event: ${oneLine(event.event)}`);
    if (typeof event.id === 'string' && event.id !== '') lines.push(`id: ${oneLine(event.id)}`);
    if (validRetry(event.retry)) lines.push(`retry: ${event.retry}`);
    const data = typeof event.data === 'string' ? event.data : '';
    const control = data === '' && !event.event && lines.length > 0;
    if (!control) {
      for (const line of data.split(LINE_BREAK))
        lines.push(line === '' ? 'data:' : `data: ${line}`);
    }
    return `${lines.join('\n')}\n\n`;
  }

  function repeatOf(stream: SseStream): number {
    const repeat = stream.repeat;
    return typeof repeat === 'number' && Number.isInteger(repeat) && repeat >= 1
      ? Math.min(repeat, MAX_REPEAT)
      : 1;
  }

  /**
   * The whole body of a response: the events once per repeat, each with its
   * data put through `fill` (variables and placeholders). A loop is played
   * by the page, so its body holds one pass.
   */
  export function responseBody(stream: SseStream, fill: (text: string) => string = t => t): string {
    const events = Array.isArray(stream?.events) ? stream.events : [];
    const passes = stream.loop ? 1 : repeatOf(stream);
    let body = '';
    for (let pass = 0; pass < passes; pass++) {
      for (const event of events) {
        body += serializeEvent({
          ...event,
          data: fill(typeof event.data === 'string' ? event.data : ''),
        });
      }
    }
    return body;
  }

  /** The blocks of a body written by `responseBody`, one per event, each with its blank line. */
  export function splitBlocks(body: string): string[] {
    if (!body) return [];
    return body
      .split('\n\n')
      .filter(block => block !== '')
      .map(block => `${block}\n\n`);
  }

  // ---- reading ---------------------------------------------------------------------

  /** One block of fields up to a blank line; `data` is absent when no data line came. */
  export interface Block {
    event?: string;
    data?: string;
    id?: string;
    retry?: number;
  }

  /**
   * Reads `text/event-stream` text as it arrives, in chunks split anywhere,
   * and hands over each block at its blank line. Follows the HTML parsing
   * rules: CRLF, LF or CR end a line, `:` lines are comments, one space after
   * the colon is dropped, a retry must be digits and an id holding NUL is
   * ignored. `end(true)` also hands over a last block with no blank line.
   */
  export function createParser(onBlock: (block: Block) => void): {
    push: (text: string) => void;
    end: (keepLast: boolean) => void;
  } {
    let buffer = '';
    let skipLf = false;
    let first = true;
    let block: Block = {};
    let dataLines: string[] | null = null;
    let fields = 0;

    const dispatch = () => {
      if (dataLines) block.data = dataLines.join('\n');
      if (fields > 0) onBlock(block);
      block = {};
      dataLines = null;
      fields = 0;
    };

    const line = (text: string) => {
      if (text === '') {
        dispatch();
        return;
      }
      if (text.startsWith(':')) return;
      const colon = text.indexOf(':');
      const name = colon === -1 ? text : text.slice(0, colon);
      let value = colon === -1 ? '' : text.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (name === 'event') {
        block.event = value;
        fields++;
      } else if (name === 'data') {
        (dataLines ||= []).push(value);
        fields++;
      } else if (name === 'id') {
        if (!value.includes('\u0000')) {
          block.id = value;
          fields++;
        }
      } else if (name === 'retry') {
        if (/^[0-9]+$/.test(value)) {
          block.retry = Number(value);
          fields++;
        }
      }
    };

    return {
      push(text: string) {
        if (first && text.length > 0) {
          first = false;
          if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
        }
        buffer += text;
        let start = 0;
        for (let i = 0; i < buffer.length; i++) {
          const char = buffer[i];
          if (skipLf) {
            skipLf = false;
            if (char === '\n') {
              start = i + 1;
              continue;
            }
          }
          if (char === '\n' || char === '\r') {
            line(buffer.slice(start, i));
            skipLf = char === '\r';
            start = i + 1;
          }
        }
        buffer = buffer.slice(start);
      },
      end(keepLast: boolean) {
        if (!keepLast) return;
        if (buffer !== '') line(buffer);
        buffer = '';
        dispatch();
      },
    };
  }

  /** The events of pasted or captured `text/event-stream` text, without delays. */
  export function parseEventStream(text: string): SseEvent[] {
    const events: SseEvent[] = [];
    const parser = createParser(block => {
      const event: SseEvent = { data: block.data ?? '' };
      if (block.event !== undefined && block.event !== '') event.event = block.event;
      if (block.id !== undefined) event.id = block.id;
      if (block.retry !== undefined) event.retry = block.retry;
      events.push(event);
    });
    parser.push(typeof text === 'string' ? text : '');
    parser.end(true);
    return events;
  }

  // ---- schedule ----------------------------------------------------------------------

  export interface Schedule {
    delays: number[]; // the wait before each event of one pass
    loop: boolean;
    keepOpen: boolean;
  }

  function delayOf(event: SseEvent): number {
    const delay = event?.delayMs;
    return typeof delay === 'number' && Number.isFinite(delay)
      ? Math.min(Math.max(Math.round(delay), 0), MAX_DELAY_MS)
      : 0;
  }

  /** The value of the schedule header: `delays=0,250;loop=0;open=0`. */
  export function scheduleHeader(stream: SseStream): string {
    const events = Array.isArray(stream?.events) ? stream.events : [];
    return `delays=${events.map(delayOf).join(',')};loop=${stream.loop ? 1 : 0};open=${stream.keepOpen ? 1 : 0}`;
  }

  /** The schedule a header gives, or null when there is none or it is not one of ours. */
  export function parseScheduleHeader(value: string | null | undefined): Schedule | null {
    if (typeof value !== 'string') return null;
    const parts: Record<string, string> = {};
    for (const part of value.split(';')) {
      const eq = part.indexOf('=');
      if (eq > 0) parts[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
    }
    if (parts.delays === undefined) return null;
    const delays = parts.delays === '' ? [] : parts.delays.split(',');
    if (delays.length > MAX_EVENTS || delays.some(d => !/^[0-9]+$/.test(d))) return null;
    const numbers = delays.map(Number);
    if (numbers.some(d => d > MAX_DELAY_MS)) return null;
    return { delays: numbers, loop: parts.loop === '1', keepOpen: parts.open === '1' };
  }

  // ---- checking ----------------------------------------------------------------------

  /** Why a stored or imported stream cannot be used, or null when it can. */
  export function streamError(value: unknown): string | null {
    if (!value || typeof value !== 'object' || !Array.isArray((value as SseStream).events)) {
      return 'the stream needs a list of events';
    }
    const stream = value as SseStream;
    if (stream.events.length === 0) return 'the stream needs at least one event';
    if (stream.events.length > MAX_EVENTS) return `the stream holds more than ${MAX_EVENTS} events`;
    for (let i = 0; i < stream.events.length; i++) {
      const event = stream.events[i];
      const where = `event ${i + 1}`;
      if (!event || typeof event !== 'object') return `${where} is not an object`;
      if (typeof event.data !== 'string') return `${where}: data must be text`;
      if (event.event !== undefined && typeof event.event !== 'string') {
        return `${where}: the name must be text`;
      }
      if (event.id !== undefined && typeof event.id !== 'string')
        return `${where}: the id must be text`;
      if (event.retry !== undefined && !validRetry(event.retry)) {
        return `${where}: retry must be a whole number of milliseconds`;
      }
      if (
        event.delayMs !== undefined &&
        !(
          typeof event.delayMs === 'number' &&
          Number.isInteger(event.delayMs) &&
          event.delayMs >= 0 &&
          event.delayMs <= MAX_DELAY_MS
        )
      ) {
        return `${where}: the delay must be 0–${MAX_DELAY_MS} ms`;
      }
    }
    if (
      stream.repeat !== undefined &&
      !(
        typeof stream.repeat === 'number' &&
        Number.isInteger(stream.repeat) &&
        stream.repeat >= 1 &&
        stream.repeat <= MAX_REPEAT
      )
    ) {
      return `repeat must be 1–${MAX_REPEAT}`;
    }
    if (stream.loop !== undefined && typeof stream.loop !== 'boolean')
      return 'loop must be true or false';
    if (stream.keepOpen !== undefined && typeof stream.keepOpen !== 'boolean') {
      return 'keepOpen must be true or false';
    }
    return null;
  }

  /** A copy of a valid stream holding only the fields a stream has. */
  export function cleanStream(stream: SseStream): SseStream {
    const clean: SseStream = {
      events: stream.events.map(event => {
        const copy: SseEvent = { data: event.data };
        if (event.event) copy.event = event.event;
        if (event.id !== undefined) copy.id = event.id;
        if (event.retry !== undefined) copy.retry = event.retry;
        if (event.delayMs) copy.delayMs = event.delayMs;
        return copy;
      }),
    };
    if (stream.repeat !== undefined && stream.repeat !== 1) clean.repeat = stream.repeat;
    if (stream.loop) clean.loop = true;
    if (stream.keepOpen) clean.keepOpen = true;
    return clean;
  }

  // ---- pacing ------------------------------------------------------------------------

  export interface PacerOptions {
    blocks: string[];
    delays: number[];
    loop: boolean;
    keepOpen: boolean;
    send: (block: string) => void;
    end: () => void;
    timers: {
      setTimeout: (run: () => void, ms: number) => unknown;
      clearTimeout: (id: any) => void;
    };
  }

  /**
   * Sends the blocks one by one, each after the delay of its place in a pass
   * (`delays` holds one pass; repeats reuse it). Events without a delay go
   * out together. A loop starts over forever, waiting LOOP_FLOOR_MS between
   * passes when its events have no delay at all. `stop` ends it for good.
   */
  export function createPacer(options: PacerOptions): { start: () => void; stop: () => void } {
    const { blocks, delays, loop, keepOpen, send, end, timers } = options;
    const passLength = delays.length || 1;
    const passDelay = delays.reduce((sum, delay) => sum + delay, 0);
    let index = 0;
    let timer: unknown;
    let stopped = false;

    const waitBefore = (i: number): number => {
      if (loop && passDelay === 0 && i > 0 && i % blocks.length === 0) return LOOP_FLOOR_MS;
      return delays[i % passLength] || 0;
    };

    // `waited` is true when the wait before the event at `index` is over.
    const step = (waited: boolean) => {
      timer = undefined;
      while (!stopped) {
        if (!loop && index >= blocks.length) {
          if (!keepOpen) end();
          return;
        }
        const wait = waitBefore(index);
        if (wait > 0 && !waited) {
          timer = timers.setTimeout(() => step(true), wait);
          return;
        }
        waited = false;
        send(blocks[index % blocks.length]);
        index++;
      }
    };

    return {
      start() {
        if (blocks.length === 0) {
          if (!keepOpen) end();
          return;
        }
        step(false);
      },
      stop() {
        stopped = true;
        if (timer !== undefined) timers.clearTimeout(timer);
        timer = undefined;
      },
    };
  }
}
