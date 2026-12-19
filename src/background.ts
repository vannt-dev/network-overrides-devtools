/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />
/// <reference path="./shared.ts" />
/// <reference path="./utils.ts" />
/// <reference path="./tab-state.ts" />
declare function importScripts(...urls: string[]): void;

// The service worker is a small bootstrap; each classic script owns one
// background responsibility and contributes to the shared namespace.
importScripts(
  'utils.js',
  'static-files.js',
  'rule-values.js',
  'collection.js',
  'tab-state.js',
  'background/encoding.js',
  'background/api-capture.js',
  'background/response-script.js',
  'background/collection-store.js',
  'background/interceptor.js',
  'background/debugger-controller.js',
  'background/message-router.js'
);
