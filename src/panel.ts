/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />
// Runtime typing relies on ambient NetworkOverridesShared declarations; use inline shape for runtime casts

namespace NetworkOverridesPanel {
  const ui = NetworkOverridesUi.init({
    autoFillOnOpen: true,
    showManualEditor: true,
  });

  if (chrome.devtools && chrome.devtools.network) {
    chrome.devtools.network.getHAR(harLog => {
      if (harLog && harLog.entries) {
        const initialApis = harLog.entries
          .map(entry => ({
            url: entry.request?.url,
            type: entry._resourceType || 'other',
            method: entry.request?.method,
            headers: entry.request?.headers,
            postData: entry.request?.postData?.text,
            body: entry.response?.content?.text || undefined,
            statusCode: entry.response?.status,
          }))
          .filter(api => !!api.url) as NetworkOverridesShared.ApiEntry[];

        ui.addApis(initialApis);
      }
    });

    chrome.devtools.network.onRequestFinished.addListener(request => {
      if (request && request.request && request.request.url) {
        request.getContent((content: string, _encoding: string) => {
          ui.addApis([
            {
              url: request.request.url,
              type: request._resourceType || 'other',
              method: request.request.method,
              headers: request.request.headers,
              postData: request.request.postData?.text,
              body: content || undefined,
              statusCode: request.response?.status,
            },
          ]);
        });
      }
    });
  }
}
