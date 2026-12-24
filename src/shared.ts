/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />

declare namespace NetworkOverridesShared {
  // 'passthrough' keeps the real body (and status, unless the rule sets one): only headers change.
  // 'collection' answers a small REST API from a list kept for the session; body = the seed list.
  // 'sse' answers with the Server-Sent Events of `sse`; body stays ''.
  type OverrideMode = 'text' | 'file' | 'script' | 'patch' | 'passthrough' | 'collection' | 'sse';
  type CollectionIdType = 'number' | 'uuid';
  type ThrottlePreset = 'none' | 'fast3g' | 'slow3g' | 'offline';
  type WsDirection = 'send' | 'receive' | 'both';
  type WsAction = 'replace' | 'substitute' | 'block' | 'delay';
  type ResponseOrder = 'random' | 'sequence';
  type AfterLastResponse = 'repeat' | 'restart' | 'passthrough';
  interface OverrideRule {
    pattern: string;
    body: string; // the response body; for mode 'script', the source of the function that returns it
    mode: OverrideMode; // 'patch' edits the real JSON response with `patch`; body stays ''
    patch?: PatchOperation[]; // mode 'patch': applied in order to the parsed real response
    redirectUrl?: string;
    enabled?: boolean; // undefined/true = enabled, false = disabled
    method?: string; // undefined/'ANY' = any method, or 'GET'|'POST'|'PUT'|'PATCH'|'DELETE'
    statusCode?: number; // integer 100–599; body rules only
    responseHeaders?: FetchHeader[]; // extra/override response headers; body rules only
    removeResponseHeaders?: string[]; // body rules: server headers to drop; a trailing * is a prefix
    responses?: ResponseVariant[]; // text/file body rules: other answers, picked by `responseOrder`
    weight?: number; // with `responses` or an order: the weight of the rule's own answer; undefined = 1
    responseOrder?: ResponseOrder; // undefined = 'random'; 'sequence' = by call number, a weight = calls in a row
    afterLastResponse?: AfterLastResponse; // with 'sequence'; undefined = 'repeat' the last response
    randomSeed?: number; // with `responses`: picks follow a repeatable order from this seed
    requestHeaders?: FetchHeader[]; // extra/override request headers; applied at request stage
    requestQuery?: QueryChange[]; // query parameters set, added or removed before the request is sent
    graphqlOperation?: string; // optional GraphQL operationName to match against request payload
    matchQuery?: MatchCondition[]; // every query parameter must be present (and equal, with a value)
    matchHeaders?: MatchCondition[]; // every request header must be present (and equal); names ignore case
    matchBody?: string; // the request body must contain this text; no body sent = no match
    processTemplates?: boolean; // whether to process dynamic template tokens {{now}}, {{uuid}}, etc.
    delayMs?: number; // 0–120000 ms; body and fail rules
    failReason?: string; // presence makes this a fail rule (CDP Network.ErrorReason)
    isGlobal?: boolean; // applies across all domains if true
    requestBody?: string; // override outgoing request payload
    respondAtRequest?: boolean; // body rules: answer at the request stage, the server is never called
    kind?: 'http' | 'websocket' | 'inject'; // undefined = 'http'
    fileName?: string; // body rules: the name of the local file the body was loaded from
    injectScript?: string; // inject rules: JavaScript added at the end of <body>
    injectStyle?: string; // inject rules: CSS added at the end of <head>
    relaxCsp?: boolean; // inject rules: drop the page's Content-Security-Policy; default off
    wsDirection?: WsDirection; // websocket rules; undefined = 'receive'
    wsMatch?: string; // websocket rules; empty/undefined = every text frame
    wsMatchRegex?: boolean; // wsMatch is a regular expression
    wsAction?: WsAction; // websocket rules
    collectionIdField?: string; // collection rules: the field holding the id; undefined = 'id'
    collectionIdType?: CollectionIdType; // mode 'collection': new ids; undefined = 'number'
    sse?: SseStream; // mode 'sse': the events the rule answers with
  }
  /** One Server-Sent Event of an event-stream rule. */
  interface SseEvent {
    event?: string; // the `event:` name; undefined = 'message'
    data: string; // each line becomes one `data:` line
    id?: string;
    retry?: number; // reconnection time in ms
    delayMs?: number; // 0–120000 ms waited before this event is sent; undefined = 0
  }
  /** The events of an event-stream rule and how they are played. */
  interface SseStream {
    events: SseEvent[];
    repeat?: number; // how many times the list plays, 1–100; undefined = 1
    loop?: boolean; // plays the list until the page closes the stream
    keepOpen?: boolean; // leaves the stream open after the last event; undefined = closed
  }
  /** One more answer of a rule with several responses; unset fields come from the rule. */
  interface ResponseVariant {
    weight: number; // integer 0–1000; 0 = never given; with an order: how many calls in a row get it
    statusCode?: number;
    body: string; // text, with {{...}} filled in like the rule's own body
    responseHeaders?: FetchHeader[]; // merged over the rule's own response headers
  }
  /** A user-defined value written as {{name}} in rules. */
  interface RuleVariable {
    name: string;
    value: string;
  }
  interface RuleProfile {
    id: string;
    name: string;
    createdAt: number;
    rules: OverrideRule[];
  }
  /** How often a rule was applied in this session; never stored with the rule. */
  interface RuleHit {
    count: number;
    lastAt: number; // epoch ms of the last time the rule was applied
    lastUrl?: string; // the request it was last applied to; absent for WebSocket rules
  }
  interface OverrideState {
    enabled: boolean;
    overrides: OverrideRule[];
  }
  interface ApiEntry {
    url: string;
    type: string;
    method?: string;
    headers?: FetchHeader[];
    postData?: string;
    body?: string;
    statusCode?: number;
  }
  interface FetchHeader {
    name: string;
    value: string;
  }
  /** One change to the real JSON response; `path` is dot/bracket (`a.b[0]`) or a JSON Pointer. */
  interface PatchOperation {
    op: 'set' | 'remove';
    path: string;
    value?: unknown; // 'set' only: any JSON value
  }
  /** A request condition: a name alone asks for presence, a value asks for equality. */
  interface MatchCondition {
    name: string;
    value?: string;
  }
  type QueryChangeAction = 'set' | 'add' | 'remove';
  /** One change to the query string of a request before it is sent. */
  interface QueryChange {
    name: string; // decoded, as the server reads it
    value?: string; // set/add; a set without a value writes a bare `name`; unused by remove
    action?: QueryChangeAction; // undefined = 'set'
  }
}
