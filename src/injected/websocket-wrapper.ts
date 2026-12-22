/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference path="../shared.ts" />
/// <reference path="../utils.ts" />
/// <reference path="./stream-wrapper.ts" />

// Runs in the page's main world, wrapped in `(function (rules, streams) { … })`
// by scripts/bundle.mjs together with utils.js, sse.js and stream-wrapper.js.
// Nothing here may touch extension APIs: the page talks back only through the
// `__nowsReport` CDP binding.
namespace NetworkOverridesInjected {
  type OverrideRule = NetworkOverridesShared.OverrideRule;
  type Direction = 'send' | 'receive';

  export type Outcome =
    { kind: 'pass' } | { kind: 'drop' } | { kind: 'deliver'; data: string; delayMs: number };

  const INSTALLED = '__networkOverridesWsWrapper';
  /** How long 'applied' reports are gathered before one report goes out. */
  const REPORT_INTERVAL_MS = 250;

  const regexCache = new Map<string, RegExp | null>();

  function compile(
    rule: OverrideRule,
    flags: string,
    onRegexError: (rule: OverrideRule, message: string) => void
  ): RegExp | null {
    const source = rule.wsMatchRegex
      ? rule.wsMatch || ''
      : NetworkOverridesUtils.escapeRegex(rule.wsMatch || '');
    const key = `${flags}/${source}`;
    if (regexCache.has(key)) return regexCache.get(key) as RegExp | null;
    let regex: RegExp | null = null;
    try {
      regex = new RegExp(source, flags);
    } catch (error) {
      onRegexError(rule, error instanceof Error ? error.message : String(error));
    }
    regexCache.set(key, regex);
    return regex;
  }

  export function applyRules(
    rules: OverrideRule[],
    url: string,
    direction: Direction,
    data: string,
    onRegexError: (rule: OverrideRule, message: string) => void,
    onApplied?: (ruleIndex: number) => void
  ): Outcome {
    for (let index = 0; index < rules.length; index++) {
      const rule = rules[index];
      if (rule.kind !== 'websocket' || rule.enabled === false) continue;
      const ruleDirection = rule.wsDirection || 'receive';
      if (ruleDirection !== 'both' && ruleDirection !== direction) continue;
      const captures = NetworkOverridesUtils.matchPattern(rule.pattern, url);
      if (captures === null) continue;
      if (rule.wsMatch) {
        const matcher = compile(rule, '', onRegexError);
        if (!matcher || !matcher.test(data)) continue;
      }

      const template = (text: string) =>
        rule.processTemplates === false
          ? text
          : NetworkOverridesUtils.processResponseTemplate(text, captures, url);

      switch (rule.wsAction) {
        case 'block':
          onApplied?.(index);
          return { kind: 'drop' };
        case 'delay':
          onApplied?.(index);
          return { kind: 'deliver', data, delayMs: Math.max(0, rule.delayMs || 0) };
        case 'substitute': {
          const global = compile(rule, 'g', onRegexError);
          if (!global) continue;
          onApplied?.(index);
          return {
            kind: 'deliver',
            data: data.replace(global, template(rule.body || '')),
            delayMs: 0,
          };
        }
        case 'replace':
        default:
          onApplied?.(index);
          return { kind: 'deliver', data: template(rule.body || ''), delayMs: 0 };
      }
    }
    return { kind: 'pass' };
  }

  /** Runs frames one after another so a delayed frame holds back the ones behind it. */
  class FrameQueue {
    private items: { delayMs: number; run: () => void }[] = [];
    private busy = false;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private closed = false;

    get idle(): boolean {
      return !this.busy && this.items.length === 0;
    }

    push(delayMs: number, run: () => void): void {
      if (this.closed) return;
      this.items.push({ delayMs, run });
      if (!this.busy) this.next();
    }

    close(): void {
      this.closed = true;
      this.items = [];
      if (this.timer !== undefined) clearTimeout(this.timer);
      this.busy = false;
    }

    private next(): void {
      const item = this.items.shift();
      if (!item) {
        this.busy = false;
        return;
      }
      this.busy = true;
      const step = () => {
        this.timer = undefined;
        try {
          item.run();
        } finally {
          this.next();
        }
      };
      if (item.delayMs > 0) this.timer = setTimeout(step, item.delayMs);
      else step();
    }
  }

  export function install(
    win: any,
    initialRules: OverrideRule[],
    initialStreams: StreamTarget[] = []
  ): void {
    const existing = win[INSTALLED];
    if (existing) {
      existing.setRules(initialRules, initialStreams);
      return;
    }
    // Event streams are wrapped apart, so a page without WebSocket keeps them.
    let streams: { setTargets: (targets: StreamTarget[]) => void } | null = null;
    try {
      streams = installStreams(win, initialStreams);
    } catch {}

    let rules: OverrideRule[] = Array.isArray(initialRules) ? initialRules : [];
    const reportedErrors = new Set<string>();
    // Kept off the sockets and events themselves so the page cannot see them.
    const sendQueues = new WeakMap<object, FrameQueue>();
    const redispatched = new WeakSet<object>();
    const report = (payload: object) => {
      try {
        if (typeof win.__nowsReport === 'function') win.__nowsReport(JSON.stringify(payload));
      } catch {}
    };
    const onRegexError = (rule: OverrideRule, message: string) => {
      const key = `${rule.pattern}\u0000${rule.wsMatch}`;
      if (reportedErrors.has(key)) return;
      reportedErrors.add(key);
      report({ event: 'error', pattern: rule.pattern, message });
    };
    let applied = 0;
    // Frames changed per rule, by the rule's place in the list the page was given.
    let appliedByRule: Record<number, number> = {};
    const countApplied = (ruleIndex: number) => {
      appliedByRule[ruleIndex] = (appliedByRule[ruleIndex] || 0) + 1;
      applied++;
      if (applied > 1) return;
      win.setTimeout(() => {
        const count = applied;
        const rulesApplied = appliedByRule;
        applied = 0;
        appliedByRule = {};
        report({ event: 'applied', count, rules: rulesApplied });
      }, REPORT_INTERVAL_MS);
    };
    const decide = (url: string, direction: Direction, data: unknown): Outcome => {
      if (typeof data !== 'string' || rules.length === 0) return { kind: 'pass' };
      try {
        return applyRules(rules, url, direction, data, onRegexError, countApplied);
      } catch {
        // Fail open: a broken rule must never break the page's socket.
        return { kind: 'pass' };
      }
    };

    const Native = win.WebSocket;
    const nativeSend = Native.prototype.send;
    const nativeAddEventListener = Native.prototype.addEventListener;

    class WebSocket extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        const socket = this as any;
        const receiveQueue = new FrameQueue();
        const sendQueue = new FrameQueue();
        sendQueues.set(socket, sendQueue);

        nativeAddEventListener.call(
          socket,
          'message',
          (event: any) => {
            if (redispatched.has(event)) return;
            const outcome = decide(socket.url, 'receive', event.data);
            if (outcome.kind === 'pass' && receiveQueue.idle) return;
            event.stopImmediatePropagation();
            if (outcome.kind === 'drop') return;
            const data = outcome.kind === 'deliver' ? outcome.data : event.data;
            const delayMs = outcome.kind === 'deliver' ? outcome.delayMs : 0;
            receiveQueue.push(delayMs, () => {
              const replay = new win.MessageEvent('message', {
                data,
                origin: event.origin,
                lastEventId: event.lastEventId,
              });
              redispatched.add(replay);
              socket.dispatchEvent(replay);
            });
          },
          true
        );
        nativeAddEventListener.call(
          socket,
          'close',
          (event: any) => {
            if (redispatched.has(event)) return;
            sendQueue.close();
            if (receiveQueue.idle || typeof win.CloseEvent !== 'function') {
              receiveQueue.close();
              return;
            }
            // Frames still waiting were received before the close: hand them
            // to the page first, then the close.
            event.stopImmediatePropagation();
            receiveQueue.push(0, () => {
              receiveQueue.close();
              const replay = new win.CloseEvent('close', {
                code: event.code,
                reason: event.reason,
                wasClean: event.wasClean,
              });
              redispatched.add(replay);
              socket.dispatchEvent(replay);
            });
          },
          true
        );
      }

      send(data: any): void {
        const socket = this as any;
        const sendQueue = sendQueues.get(socket);
        const outcome = decide(socket.url, 'send', data);
        if (!sendQueue || (outcome.kind === 'pass' && sendQueue.idle)) {
          nativeSend.call(socket, data);
          return;
        }
        if (outcome.kind === 'drop') return;
        const payload = outcome.kind === 'deliver' ? outcome.data : data;
        const delayMs = outcome.kind === 'deliver' ? outcome.delayMs : 0;
        sendQueue.push(delayMs, () => {
          if (socket.readyState === Native.OPEN) nativeSend.call(socket, payload);
        });
      }
    }

    Object.defineProperty(WebSocket, 'name', { value: 'WebSocket' });
    // Not enumerable, so the page does not meet it when listing `window`.
    Object.defineProperty(win, INSTALLED, {
      value: {
        setRules(next: OverrideRule[], nextStreams?: StreamTarget[]) {
          rules = Array.isArray(next) ? next : [];
          // Counts gathered so far belong to the places of the old list.
          appliedByRule = {};
          streams?.setTargets(Array.isArray(nextStreams) ? nextStreams : []);
        },
      },
    });
    win.WebSocket = WebSocket;
  }
}
