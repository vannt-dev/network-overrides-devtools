/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference path="./types.ts" />
/// <reference path="./primitives.ts" />
/// <reference path="../sse.ts" />

// The "Event stream" body type of the rule editor: a list of Server-Sent
// Events, each with its wait, how the list plays, and an import from pasted
// or captured `text/event-stream` text.
namespace NetworkOverridesUi {
  type SseEvent = NetworkOverridesShared.SseEvent;
  type SseStream = NetworkOverridesShared.SseStream;

  /** The gap put between imported events when the editor says nothing else. */
  export const SSE_IMPORT_GAP_MS = 100;

  /** What the "Event stream" preset starts from: a short LLM-style token stream. */
  export const SSE_STARTER_EVENTS: SseEvent[] = [
    { event: 'token', data: '{"text":"Hello"}', delayMs: 0 },
    { event: 'token', data: '{"text":" from"}', delayMs: 300 },
    { event: 'token', data: '{"text":" a mock stream"}', delayMs: 300 },
    { event: 'done', data: '[DONE]', delayMs: 300 },
  ];

  function eventRows(elements: Elements): HTMLElement[] {
    return Array.from(elements.modalSseEvents?.querySelectorAll<HTMLElement>('.sse-event') || []);
  }

  /** How many events the editor holds. */
  export function countSseEvents(elements: Elements): number {
    return eventRows(elements).length;
  }

  function renumber(elements: Elements): void {
    eventRows(elements).forEach((row, index) => {
      const number = row.querySelector('.sse-event-number');
      if (number) number.textContent = t('sse_event_number', index + 1);
    });
  }

  function labelled(text: string, control: HTMLElement, className = 'sse-field'): HTMLLabelElement {
    const label = document.createElement('label');
    label.className = className;
    const span = document.createElement('span');
    span.textContent = text;
    label.append(span, control);
    return label;
  }

  function numberInput(className: string, value: number | undefined, label: string) {
    const input = createUiInput({
      className,
      type: 'number',
      value: typeof value === 'number' ? String(value) : '',
      ariaLabel: label,
    });
    input.min = '0';
    return input;
  }

  /** Adds one event row at the end, filled from `event` when given. */
  export function addSseEventRow(
    elements: Elements,
    event: Partial<SseEvent> | null = null
  ): HTMLElement | null {
    const container = elements.modalSseEvents;
    if (!container) return null;
    const row = document.createElement('div');
    row.className = 'sse-event';
    row.setAttribute('role', 'listitem');

    const head = document.createElement('div');
    head.className = 'sse-event-head';
    const number = document.createElement('span');
    number.className = 'sse-event-number';
    const delay = numberInput('sse-event-delay', event?.delayMs, t('sse_event_delay'));
    delay.max = String(NetworkOverridesSse.MAX_DELAY_MS);
    delay.placeholder = '0';
    const name = createUiInput({
      className: 'sse-event-name',
      value: event?.event || '',
      placeholder: 'message',
      ariaLabel: t('sse_event_name'),
    });
    const id = createUiInput({
      className: 'sse-event-id',
      value: typeof event?.id === 'string' ? event.id : '',
      ariaLabel: t('sse_event_id'),
    });
    const retry = numberInput('sse-event-retry', event?.retry, t('sse_event_retry'));
    const move = (offset: number) => {
      const rows = eventRows(elements);
      const at = rows.indexOf(row);
      const to = at + offset;
      if (at < 0 || to < 0 || to >= rows.length) return;
      if (offset < 0) rows[to].before(row);
      else rows[to].after(row);
      renumber(elements);
    };
    const up = createUiButton('↑', {
      className: 'sse-event-up',
      size: 'small',
      title: t('sse_event_up'),
      ariaLabel: t('sse_event_up'),
    });
    up.addEventListener('click', () => move(-1));
    const down = createUiButton('↓', {
      className: 'sse-event-down',
      size: 'small',
      title: t('sse_event_down'),
      ariaLabel: t('sse_event_down'),
    });
    down.addEventListener('click', () => move(1));
    const remove = createUiButton('×', {
      className: 'sse-event-remove header-row-delete',
      variant: 'danger',
      size: 'small',
      title: t('sse_event_remove'),
      ariaLabel: t('sse_event_remove'),
    });
    remove.addEventListener('click', () => {
      row.remove();
      renumber(elements);
    });
    head.append(
      number,
      labelled(t('sse_event_delay'), delay),
      labelled(t('sse_event_name'), name),
      labelled(t('sse_event_id'), id),
      labelled(t('sse_event_retry'), retry),
      up,
      down,
      remove
    );

    const data = document.createElement('textarea');
    data.className = 'sse-event-data ui-control';
    data.rows = 2;
    data.placeholder = t('sse_event_data_placeholder');
    data.setAttribute('aria-label', t('sse_event_data'));
    data.value = typeof event?.data === 'string' ? event.data : '';

    row.append(head, data);
    container.appendChild(row);
    renumber(elements);
    return row;
  }

  function setEvents(elements: Elements, events: SseEvent[]): void {
    elements.modalSseEvents?.replaceChildren();
    for (const event of events) addSseEventRow(elements, event);
  }

  /** Fills the editor from a rule, or empties it for a new one. */
  export function prefillSseFields(elements: Elements, rule: OverrideRule | null): void {
    const stream = rule?.mode === 'sse' ? rule.sse : undefined;
    setEvents(elements, Array.isArray(stream?.events) ? stream.events : []);
    if (elements.modalSseRepeat) {
      elements.modalSseRepeat.value =
        typeof stream?.repeat === 'number' ? String(stream.repeat) : '1';
    }
    if (elements.modalSseLoop) elements.modalSseLoop.checked = stream?.loop === true;
    if (elements.modalSseClose) elements.modalSseClose.checked = stream?.keepOpen !== true;
    if (elements.modalSseRaw) elements.modalSseRaw.value = '';
    updateSseRepeat(elements);
  }

  /** A loop plays forever, so its repeat count does not apply. */
  function updateSseRepeat(elements: Elements): void {
    if (elements.modalSseRepeat)
      elements.modalSseRepeat.disabled = !!elements.modalSseLoop?.checked;
  }

  function wholeNumber(text: string, max: number): number | null {
    if (!/^\d+$/.test(text)) return null;
    const value = Number(text);
    return value <= max ? value : null;
  }

  /** The stream the editor holds, or the field that is wrong. */
  export function readSseStream(
    elements: Elements
  ): { stream: SseStream } | { error: string; field: HTMLElement } {
    const rows = eventRows(elements);
    const field = (elements.modalSseEvents || elements.modalSseAdd) as HTMLElement;
    if (rows.length === 0) return { error: t('error_sse_no_events'), field };
    if (rows.length > NetworkOverridesSse.MAX_EVENTS) {
      return { error: t('error_sse_too_many', NetworkOverridesSse.MAX_EVENTS), field };
    }
    const events: SseEvent[] = [];
    for (const row of rows) {
      const delayInput = row.querySelector('.sse-event-delay') as HTMLInputElement;
      const retryInput = row.querySelector('.sse-event-retry') as HTMLInputElement;
      const event: SseEvent = {
        data: (row.querySelector('.sse-event-data') as HTMLTextAreaElement).value,
      };
      const name = (row.querySelector('.sse-event-name') as HTMLInputElement).value.trim();
      if (name) event.event = name;
      const id = (row.querySelector('.sse-event-id') as HTMLInputElement).value;
      if (id) event.id = id;
      const delayText = delayInput.value.trim();
      if (delayText) {
        const delay = wholeNumber(delayText, NetworkOverridesSse.MAX_DELAY_MS);
        if (delay === null) {
          return {
            error: t('error_sse_delay', NetworkOverridesSse.MAX_DELAY_MS),
            field: delayInput,
          };
        }
        if (delay > 0) event.delayMs = delay;
      }
      const retryText = retryInput.value.trim();
      if (retryText) {
        const retry = wholeNumber(retryText, Number.MAX_SAFE_INTEGER);
        if (retry === null) return { error: t('error_sse_retry'), field: retryInput };
        event.retry = retry;
      }
      events.push(event);
    }
    const stream: SseStream = { events };
    if (elements.modalSseLoop?.checked) {
      stream.loop = true;
    } else {
      const repeatInput = elements.modalSseRepeat;
      const repeatText = repeatInput?.value.trim() || '';
      if (repeatText) {
        const repeat = wholeNumber(repeatText, NetworkOverridesSse.MAX_REPEAT);
        if (repeat === null || repeat < 1) {
          return {
            error: t('error_sse_repeat', NetworkOverridesSse.MAX_REPEAT),
            field: repeatInput as HTMLElement,
          };
        }
        if (repeat > 1) stream.repeat = repeat;
      }
    }
    if (elements.modalSseClose && !elements.modalSseClose.checked) stream.keepOpen = true;
    return { stream };
  }

  function importGap(elements: Elements): number | null {
    const text = elements.modalSseImportGap?.value.trim() || '';
    if (!text) return SSE_IMPORT_GAP_MS;
    return wholeNumber(text, NetworkOverridesSse.MAX_DELAY_MS);
  }

  /**
   * Replaces the events with those of `text/event-stream` text, the first
   * at once and the others `gap` ms apart. Returns how many were found.
   */
  export function importSseText(elements: Elements, text: string, gap: number): number {
    const events = NetworkOverridesSse.parseEventStream(text)
      .slice(0, NetworkOverridesSse.MAX_EVENTS)
      .map((event, index) => (index > 0 && gap > 0 ? { ...event, delayMs: gap } : event));
    if (events.length > 0) setEvents(elements, events);
    return events.length;
  }

  /** Switches the editor to an event stream, starting from `events` when it holds none. */
  export function useEventStream(elements: Elements, events: SseEvent[]): void {
    elements.modalMode.value = 'sse';
    if (countSseEvents(elements) === 0) setEvents(elements, events);
  }

  export interface SseEditorOptions {
    elements: Elements;
    tabId: () => number | null;
    capturedApis: () => UiApi[];
    variables: () => NetworkOverridesUtils.Variables;
  }

  /** Wires the event list, the play options and the two imports. */
  export function bindSseEditor(options: SseEditorOptions): void {
    const { elements } = options;
    const say = (message: string, kind: 'info' | 'error', field?: HTMLElement) =>
      showModalFeedback(elements, message, kind, field);

    elements.modalSseAdd?.addEventListener('click', () => {
      const rows = eventRows(elements);
      const row = addSseEventRow(elements, {
        data: '',
        delayMs: rows.length ? SSE_IMPORT_GAP_MS : 0,
      });
      (row?.querySelector('.sse-event-data') as HTMLTextAreaElement | null)?.focus();
    });
    elements.modalSseLoop?.addEventListener('change', () => updateSseRepeat(elements));

    // Switching to an event stream with a captured or pasted stream in the
    // body box starts from its events; otherwise from one empty event.
    elements.modalMode?.addEventListener('change', () => {
      if (elements.modalMode.value !== 'sse' || countSseEvents(elements) > 0) return;
      if (importSseText(elements, elements.modalBody.value, SSE_IMPORT_GAP_MS) === 0) {
        addSseEventRow(elements, { data: '' });
      }
    });

    elements.modalSseRawImport?.addEventListener('click', () => {
      const gap = importGap(elements);
      if (gap === null) {
        say(
          t('error_sse_delay', NetworkOverridesSse.MAX_DELAY_MS),
          'error',
          elements.modalSseImportGap
        );
        return;
      }
      const count = importSseText(elements, elements.modalSseRaw?.value || '', gap);
      if (count === 0) {
        say(t('sse_import_empty'), 'error', elements.modalSseRaw);
        return;
      }
      say(t('sse_imported', count), 'info');
    });

    elements.modalSseCaptured?.addEventListener('click', async () => {
      const gap = importGap(elements);
      if (gap === null) {
        say(
          t('error_sse_delay', NetworkOverridesSse.MAX_DELAY_MS),
          'error',
          elements.modalSseImportGap
        );
        return;
      }
      const tabId = options.tabId();
      const pattern = NetworkOverridesUtils.fillVariables(
        elements.modalPattern.value.trim(),
        options.variables()
      );
      // The latest captured request the rule's address matches.
      const api = pattern
        ? [...options.capturedApis()]
            .reverse()
            .find(entry => NetworkOverridesUtils.matchPattern(pattern, entry.url) !== null)
        : undefined;
      if (tabId === null || !api) {
        say(t('sse_captured_none'), 'error');
        return;
      }
      const response = await new Promise<any>(resolve => {
        chrome.runtime.sendMessage({ type: 'getApiData', tabId, url: api.url }, resolve);
      });
      const body = typeof response?.body === 'string' ? response.body : '';
      const count = body ? importSseText(elements, body, gap) : 0;
      if (count === 0) {
        say(t('sse_captured_empty', api.url), 'error');
        return;
      }
      say(t('sse_imported', count), 'info');
    });
  }
}
