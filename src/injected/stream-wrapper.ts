/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference path="../shared.ts" />
/// <reference path="../utils.ts" />
/// <reference path="../sse.ts" />

// Runs in the page's main world with websocket-wrapper.ts. The background
// answers an event-stream rule's request with every event at once (the
// debugger can only fulfil a request with its whole body) and a header with
// the delays. Here `fetch` and `EventSource` read that answer and hand the
// events to the page one by one, at their times. A request the background did
// not answer with a stream is given back untouched; nothing else is wrapped.
namespace NetworkOverridesInjected {
  export interface StreamTarget {
    pattern: string;
    method?: string;
    matchQuery?: NetworkOverridesShared.MatchCondition[];
    needsBody?: boolean; // the rule cannot match a request without a body
  }

  const Sse = NetworkOverridesSse;
  /** The wait before EventSource connects again when no `retry:` says otherwise. */
  const DEFAULT_RECONNECT_MS = 3000;
  const NULL_BODY_STATUSES = [101, 103, 204, 205, 304];

  function cleanTargets(value: unknown): StreamTarget[] {
    if (!Array.isArray(value)) return [];
    return value.filter(
      target => target && typeof target === 'object' && typeof target.pattern === 'string'
    );
  }

  export function installStreams(
    win: any,
    initialTargets: StreamTarget[]
  ): { setTargets: (targets: StreamTarget[]) => void } {
    let targets = cleanTargets(initialTargets);
    let patched = false;
    const timers = {
      setTimeout: (run: () => void, ms: number) => win.setTimeout(run, ms),
      clearTimeout: (id: any) => win.clearTimeout(id),
    };

    const absolute = (url: unknown): string | null => {
      try {
        return new win.URL(String(url), win.location?.href).href;
      } catch {
        return null;
      }
    };

    // Only requests an event-stream rule may answer are read here, so a real
    // stream the rules leave alone keeps its own path (an EventSource read
    // through fetch is captured as a fetch).
    const watched = (url: string | null, method: string, hasBody: boolean): boolean =>
      !!url &&
      targets.some(
        target =>
          (hasBody || !target.needsBody) &&
          NetworkOverridesUtils.matchesMethod(target.method, method) &&
          NetworkOverridesUtils.matchesQuery(target.matchQuery, url) &&
          NetworkOverridesUtils.matchPattern(target.pattern, url) !== null
      );

    const abortReason = (signal: any) =>
      signal?.reason ?? new win.DOMException('The operation was aborted.', 'AbortError');

    /**
     * A response with its events spaced out, or the response itself when the
     * background did not answer it with a stream.
     */
    const paceResponse = (response: any, signal: any): Promise<any> => {
      let schedule: NetworkOverridesSse.Schedule | null = null;
      try {
        schedule = Sse.parseScheduleHeader(response?.headers?.get(Sse.SCHEDULE_HEADER));
      } catch {}
      if (
        !schedule ||
        !response.body ||
        response.status < 200 ||
        NULL_BODY_STATUSES.includes(response.status)
      ) {
        return Promise.resolve(response);
      }
      const plan = schedule;
      return response.text().then((text: string) => {
        const encoder = new win.TextEncoder();
        let pacer: { start: () => void; stop: () => void } | undefined;
        const body = new win.ReadableStream({
          start(controller: any) {
            pacer = Sse.createPacer({
              blocks: Sse.splitBlocks(text),
              delays: plan.delays,
              loop: plan.loop,
              keepOpen: plan.keepOpen,
              send: block => {
                try {
                  controller.enqueue(encoder.encode(block));
                } catch {
                  pacer?.stop();
                }
              },
              end: () => {
                try {
                  controller.close();
                } catch {}
              },
              timers,
            });
            // "Stop generating": the page aborts, and no more events come.
            signal?.addEventListener?.(
              'abort',
              () => {
                pacer?.stop();
                try {
                  controller.error(abortReason(signal));
                } catch {}
              },
              { once: true }
            );
            if (signal?.aborted) {
              controller.error(abortReason(signal));
              return;
            }
            pacer.start();
          },
          cancel() {
            pacer?.stop();
          },
        });
        const paced = new win.Response(body, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
        for (const name of ['url', 'redirected', 'type']) {
          try {
            Object.defineProperty(paced, name, { value: response[name] });
          } catch {}
        }
        return paced;
      });
    };

    let nativeFetch: any;
    /** The page's own fetch, with the answer of an event-stream rule spaced out. */
    const pacedFetch = (args: any[], signal: any): Promise<any> =>
      nativeFetch.apply(win, args).then((response: any) => paceResponse(response, signal));

    function patchFetch(): void {
      nativeFetch = win.fetch;
      if (typeof nativeFetch !== 'function') return;
      const fetch = function fetch(this: unknown, input: any, init?: any): Promise<any> {
        // eslint-disable-next-line prefer-rest-params
        const args = Array.prototype.slice.call(arguments);
        let watch: boolean;
        let signal: any;
        try {
          const isRequest = typeof win.Request === 'function' && input instanceof win.Request;
          const method = init?.method || (isRequest ? input.method : 'GET');
          signal = init?.signal || (isRequest ? input.signal : undefined);
          const hasBody = init?.body != null || (isRequest && input.body != null);
          watch = watched(
            absolute(isRequest ? input.url : input),
            String(method).toUpperCase(),
            hasBody
          );
        } catch {
          // Fail open: a request the wrapper cannot read goes out untouched.
          watch = false;
        }
        if (!watch) return nativeFetch.apply(win, args);
        return pacedFetch(args, signal);
      };
      win.fetch = fetch;
    }

    function patchEventSource(): void {
      const Native = win.EventSource;
      if (typeof Native !== 'function' || typeof win.EventTarget !== 'function') return;
      if (typeof nativeFetch !== 'function') return;

      /**
       * An EventSource that reads its stream with fetch, so the events of an
       * event-stream rule arrive at their times. It follows the EventSource
       * rules: `open`, one event per block with data, `id:` kept as
       * lastEventId, and at the end `error` and a new connection after the
       * reconnection time, unless the page calls close().
       */
      class PacedEventSource extends win.EventTarget {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSED = 2;
        readonly CONNECTING = 0;
        readonly OPEN = 1;
        readonly CLOSED = 2;
        readonly url: string;
        readonly withCredentials: boolean;
        readyState = 0;
        private handlers: Record<string, any> = {};
        private lastEventId = '';
        private reconnectMs = DEFAULT_RECONNECT_MS;
        private controller: any = null;
        private timer: any = undefined;

        constructor(url: string, init?: any) {
          super();
          this.url = url;
          this.withCredentials = !!init?.withCredentials;
          this.connect();
        }

        get onopen() {
          return this.handlers.open ?? null;
        }
        set onopen(fn: any) {
          this.setHandler('open', fn);
        }
        get onmessage() {
          return this.handlers.message ?? null;
        }
        set onmessage(fn: any) {
          this.setHandler('message', fn);
        }
        get onerror() {
          return this.handlers.error ?? null;
        }
        set onerror(fn: any) {
          this.setHandler('error', fn);
        }

        close(): void {
          this.readyState = 2;
          if (this.timer !== undefined) win.clearTimeout(this.timer);
          this.timer = undefined;
          try {
            this.controller?.abort();
          } catch {}
        }

        private setHandler(type: string, fn: any): void {
          // Like an event handler attribute: one listener, added the first time.
          if (!(type in this.handlers)) {
            (this as any).addEventListener(type, (event: any) => {
              const handler = this.handlers[type];
              if (typeof handler === 'function') handler.call(this, event);
            });
          }
          this.handlers[type] = typeof fn === 'function' ? fn : null;
        }

        private fire(event: any): void {
          (this as any).dispatchEvent(event);
        }

        private connect(): void {
          this.timer = undefined;
          if (this.readyState === 2) return;
          const controller = new win.AbortController();
          this.controller = controller;
          const headers: Record<string, string> = { Accept: 'text/event-stream' };
          // Sent to the page's own origin only: on another origin the header
          // would need a preflight that EventSource itself never makes.
          let origin = '';
          try {
            origin = new win.URL(this.url).origin;
            if (this.lastEventId && origin === win.location?.origin) {
              headers['Last-Event-ID'] = this.lastEventId;
            }
          } catch {}
          const init = {
            headers,
            cache: 'no-store',
            credentials: this.withCredentials ? 'include' : 'same-origin',
            signal: controller.signal,
          };
          pacedFetch([this.url, init], controller.signal)
            .then((response: any) => {
              if (this.readyState === 2) return;
              const type = String(response.headers.get('content-type') || '')
                .split(';')[0]
                .trim()
                .toLowerCase();
              if (response.status !== 200 || type !== 'text/event-stream' || !response.body) {
                this.failConnection();
                return;
              }
              this.readyState = 1;
              this.fire(new win.Event('open'));
              const reader = response.body.getReader();
              const decoder = new win.TextDecoder();
              const parser = Sse.createParser(block => this.onBlock(block, origin));
              const pump = (): Promise<void> =>
                reader.read().then(({ done, value }: { done: boolean; value: any }) => {
                  if (this.readyState === 2) return;
                  if (done) {
                    parser.push(decoder.decode());
                    this.reconnect();
                    return;
                  }
                  parser.push(decoder.decode(value, { stream: true }));
                  return pump();
                });
              return pump();
            })
            .catch(() => {
              if (this.readyState !== 2) this.reconnect();
            });
        }

        private onBlock(block: NetworkOverridesSse.Block, origin: string): void {
          if (this.readyState === 2) return;
          if (block.id !== undefined) this.lastEventId = block.id;
          if (block.retry !== undefined) this.reconnectMs = block.retry;
          if (block.data === undefined) return;
          this.fire(
            new win.MessageEvent(block.event || 'message', {
              data: block.data,
              lastEventId: this.lastEventId,
              origin,
            })
          );
        }

        private reconnect(): void {
          if (this.readyState === 2) return;
          this.readyState = 0;
          this.fire(new win.Event('error'));
          if ((this.readyState as number) === 2) return;
          this.timer = win.setTimeout(() => this.connect(), this.reconnectMs);
        }

        private failConnection(): void {
          this.readyState = 2;
          this.fire(new win.Event('error'));
        }
      }

      Object.defineProperty(PacedEventSource, 'name', { value: 'EventSource' });

      const Wrapper = function EventSource(this: unknown, url: unknown, init?: unknown): any {
        if (!new.target) {
          throw new TypeError(
            "Failed to construct 'EventSource': Please use the 'new' operator, this DOM object constructor cannot be called as a function."
          );
        }
        const target = absolute(url);
        if (target && watched(target, 'GET', false)) return new PacedEventSource(target, init);
        return new Native(url, init);
      } as any;
      Wrapper.prototype = Native.prototype;
      for (const [name, value] of [
        ['CONNECTING', 0],
        ['OPEN', 1],
        ['CLOSED', 2],
      ] as const) {
        Object.defineProperty(Wrapper, name, { value, enumerable: true });
      }
      Object.defineProperty(Wrapper, Symbol.hasInstance, {
        value: (object: unknown) => object instanceof Native || object instanceof PacedEventSource,
      });
      win.EventSource = Wrapper;
    }

    // Nothing is wrapped until a rule needs it.
    const patch = () => {
      if (patched || targets.length === 0) return;
      patched = true;
      try {
        patchFetch();
      } catch {}
      try {
        patchEventSource();
      } catch {}
    };
    patch();

    return {
      setTargets(next: StreamTarget[]) {
        targets = cleanTargets(next);
        patch();
      },
    };
  }
}
