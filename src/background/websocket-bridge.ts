/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />
/// <reference path="../shared.ts" />
/// <reference path="../tab-state.ts" />
/// <reference path="../rule-values.ts" />

// Source text of the page-side wrapper, prepended to background.bundle.js by
// scripts/bundle.mjs (see src/injected/websocket-wrapper.ts).
declare const NETWORK_OVERRIDES_WS_WRAPPER: string;

namespace NetworkOverridesBackground {
  import TabState = NetworkOverridesTabState;
  type OverrideRule = NetworkOverridesShared.OverrideRule;

  export const WS_BINDING = '__nowsReport';
  const MAX_APPLIED_PER_REPORT = 1000;

  function command<T = unknown>(tabId: number, method: string, params: object): Promise<T> {
    return new Promise((resolve, reject) => {
      chrome.debugger.sendCommand({ tabId }, method, params, (result?: unknown) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(result as T);
      });
    });
  }

  function activeWebSocketRules(rules: OverrideRule[]): OverrideRule[] {
    return rules.filter(rule => rule.kind === 'websocket' && rule.enabled !== false);
  }

  /** What the page wrapper needs to know of an event-stream rule: which requests it may answer. */
  export interface StreamTarget {
    pattern: string;
    method?: string;
    matchQuery?: NetworkOverridesShared.MatchCondition[];
    // The rule needs a request body (body text or GraphQL operation), which
    // an EventSource request never has.
    needsBody?: boolean;
  }

  /**
   * The requests the page wrapper watches for event streams it can space
   * out: those of the enabled event-stream rules, variables filled in. The
   * background still decides which rule answers; this only spares every
   * other request the wrapper.
   */
  function activeStreamTargets(
    rules: OverrideRule[],
    variables: NetworkOverridesUtils.Variables
  ): StreamTarget[] {
    return rules
      .filter(rule => rule.mode === 'sse' && rule.kind !== 'websocket' && rule.enabled !== false)
      .map(rule => {
        const target: StreamTarget = {
          pattern: NetworkOverridesUtils.rulePattern(rule, variables),
        };
        if (rule.method) target.method = rule.method;
        if (Array.isArray(rule.matchQuery) && rule.matchQuery.length > 0) {
          target.matchQuery = rule.matchQuery;
        }
        if (rule.matchBody || rule.graphqlOperation?.trim()) target.needsBody = true;
        return target;
      });
  }

  function wrapperScript(rules: OverrideRule[], streams: StreamTarget[]): string {
    return `(${NETWORK_OVERRIDES_WS_WRAPPER})(${JSON.stringify(rules)}, ${JSON.stringify(streams)});`;
  }

  /**
   * Empties the rules of a wrapper already in the page, and installs nothing
   * where there is none. Runs without the binding, so it also works on a page
   * a previous debugger session left a wrapper in.
   */
  const CLEAR_SCRIPT =
    'window.__networkOverridesWsWrapper && window.__networkOverridesWsWrapper.setRules([]);';

  /**
   * A new or lost debugger session has no binding and none of our scripts.
   * `wsPageTouched` survives: the page itself may still hold a wrapper.
   */
  export function resetWebSocketBridge(tabId: number): void {
    const rt = TabState.runtime(tabId);
    rt.wsScriptId = undefined;
    rt.wsBindingReady = false;
  }

  async function sync(tabId: number): Promise<void> {
    const state = TabState.get(tabId);
    if (!state) return;
    const rt = TabState.runtime(tabId);
    // A detached tab has no session to send to; the next attach syncs again.
    if (!state.attached && !rt.attachPromise) return;
    const rules = state.enabled ? activeWebSocketRules(state.overrides) : [];
    const streams = state.enabled
      ? activeStreamTargets(state.overrides, state.variables || {})
      : [];

    if (rules.length === 0 && streams.length === 0) {
      if (rt.wsScriptId !== undefined) {
        const identifier = rt.wsScriptId;
        rt.wsScriptId = undefined;
        await command(tabId, 'Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(
          () => {}
        );
      }
      if (rt.wsPageTouched) {
        await command(tabId, 'Runtime.evaluate', { expression: CLEAR_SCRIPT });
        rt.wsPageTouched = false;
      }
      return;
    }

    if (!rt.wsBindingReady) {
      await command(tabId, 'Runtime.enable', {});
      // Scripts added with Page.addScriptToEvaluateOnNewDocument only run in
      // new documents once the Page domain is enabled for this session.
      await command(tabId, 'Page.enable', {});
      await command(tabId, 'Runtime.addBinding', { name: WS_BINDING });
      rt.wsBindingReady = true;
    }
    if (rt.wsScriptId !== undefined) {
      const identifier = rt.wsScriptId;
      rt.wsScriptId = undefined;
      await command(tabId, 'Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(
        () => {}
      );
    }
    const source = wrapperScript(rules, streams);
    const added = await command<{ identifier?: string }>(
      tabId,
      'Page.addScriptToEvaluateOnNewDocument',
      { source }
    );
    rt.wsScriptId = added?.identifier;
    rt.wsPageTouched = true;
    await command(tabId, 'Runtime.evaluate', { expression: source });
  }

  /**
   * Puts the tab's enabled WebSocket rules, and the addresses of its enabled
   * event-stream rules, into the page now and into every document it loads
   * next. Failures are logged, never thrown: HTTP interception must keep
   * working without the page part.
   */
  export function syncWebSocketRules(tabId: number): Promise<void> {
    const rt = TabState.runtime(tabId);
    rt.wsSync = rt.wsSync
      .then(() => sync(tabId))
      .catch(error => {
        console.error('[NetworkOverrides] WebSocket rules not applied for tab', tabId, error);
      });
    return rt.wsSync;
  }

  /**
   * Queued behind any sync still in flight, so a rule change made just before
   * turning interception off cannot re-arm the page after it was cleared.
   * Never rejects: detaching must go ahead regardless.
   */
  export function clearWebSocketRulesBeforeDetach(tabId: number): Promise<void> {
    const rt = TabState.runtime(tabId);
    rt.wsSync = rt.wsSync
      .then(async () => {
        if (!rt.wsPageTouched) return;
        await command(tabId, 'Runtime.evaluate', { expression: CLEAR_SCRIPT });
        rt.wsPageTouched = false;
      })
      .catch(error => {
        console.error('[NetworkOverrides] WebSocket rules not cleared for tab', tabId, error);
      });
    return rt.wsSync;
  }

  /**
   * Per-rule counts of an 'applied' report: places in the list the page was
   * given, which is the tab's enabled WebSocket rules in order. The page can
   * call the binding itself, so places and counts are only trusted in bounds.
   */
  function recordWebSocketRuleHits(tabId: number, perRule: unknown): void {
    const state = TabState.get(tabId);
    if (!state || !state.enabled || !perRule || typeof perRule !== 'object') return;
    const rules = activeWebSocketRules(state.overrides);
    rules.forEach((rule, index) => {
      const count = (perRule as Record<string, unknown>)[String(index)];
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) return;
      TabState.recordRuleHit(
        tabId,
        TabState.ruleHitKey(tabId, rule),
        undefined,
        Math.min(count, MAX_APPLIED_PER_REPORT)
      );
    });
  }

  export function handleWebSocketBinding(tabId: number, params: any): void {
    if (params?.name !== WS_BINDING || typeof params.payload !== 'string') return;
    let report: any;
    try {
      report = JSON.parse(params.payload);
    } catch {
      return;
    }
    if (report?.event === 'applied') {
      // The page can call the binding itself, so the count is only trusted
      // within bounds.
      const count = Number.isInteger(report.count) ? report.count : 1;
      TabState.recordOverrideStat(
        tabId,
        false,
        Math.min(Math.max(count, 1), MAX_APPLIED_PER_REPORT)
      );
      recordWebSocketRuleHits(tabId, report.rules);
    } else if (report?.event === 'error') {
      const message = {
        type: 'wsRuleError',
        tabId,
        pattern: String(report.pattern ?? ''),
        message: String(report.message ?? ''),
      };
      TabState.runtime(tabId).subscriberPorts.forEach(port => {
        try {
          port.postMessage(message);
        } catch {}
      });
    }
  }
}
