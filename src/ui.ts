/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />
/// <reference path="./shared.ts" />
/// <reference path="./utils.ts" />
/// <reference path="./ui/i18n.ts" />
/// <reference path="./ui/types.ts" />
/// <reference path="./ui/view-utils.ts" />
/// <reference path="./ui/primitives.ts" />
/// <reference path="./ui/notifications.ts" />
/// <reference path="./ui/dialogs.ts" />
/// <reference path="./ui/persistence.ts" />
/// <reference path="./ui/attach-status.ts" />
/// <reference path="./ui/headers-editor.ts" />
/// <reference path="./ui/curl.ts" />
/// <reference path="./ui/swagger.ts" />
/// <reference path="./ui/har.ts" />
/// <reference path="./ui/modal.ts" />
/// <reference path="./ui/rules-list.ts" />
/// <reference path="./ui/api-list.ts" />
/// <reference path="./ui/profiles.ts" />
/// <reference path="./ui/modal-controller.ts" />
/// <reference path="./ui/rules-io-controller.ts" />
/// <reference path="./ui/toolbar-controller.ts" />
/// <reference path="./ui/variables.ts" />
/// <reference path="./ui/response-variants.ts" />
/// <reference path="./rule-values.ts" />

namespace NetworkOverridesUi {
  let currentDomain = '';
  const GLOBAL_OVERRIDES_KEY = 'overrides_global';

  export function matchPattern(pattern: string, url: string): string[] | null {
    return NetworkOverridesUtils.matchPattern(pattern, url);
  }

  export function substituteWildcards(template: string, captures: string[]): string {
    return NetworkOverridesUtils.substituteWildcards(template, captures);
  }

  export function patternMatches(pattern: string, url: string): boolean {
    return NetworkOverridesUtils.patternMatches(pattern, url);
  }

  export function getStorageKey(suffix: string): string {
    return currentDomain ? `${suffix}_${currentDomain}` : suffix;
  }

  function getElements(): Elements {
    return {
      enableCheckbox: document.getElementById('enable') as HTMLInputElement,
      attachStatus: document.getElementById('attach-status') as HTMLElement,
      throttleSelect: document.getElementById('throttle-preset') as HTMLSelectElement,
      trafficStats: document.getElementById('traffic-stats') as HTMLElement,
      patternInput: document.getElementById('pattern') as HTMLInputElement,
      bodyInput: document.getElementById('body') as HTMLTextAreaElement,
      addBtn: document.getElementById('add') as HTMLButtonElement,
      listEl: document.getElementById('list') as HTMLUListElement,
      modeSelect: document.getElementById('mode') as HTMLSelectElement,
      apisSection: document.getElementById('apis-section') as HTMLDivElement,
      apiSearchInput: document.getElementById('api-search') as HTMLInputElement,
      apisList: document.getElementById('apis-list') as HTMLDivElement,
      tabsContainer: document.querySelector('.tabs') as HTMLDivElement,
      overridesSection: document.getElementById('overrides-section') as HTMLDivElement,
      modal: document.getElementById('override-modal') as HTMLDivElement,
      modalUrl: document.getElementById('modal-url') as HTMLElement,
      modalTitleText: document.getElementById('modal-title-text') as HTMLElement,
      modalPattern: document.getElementById('modal-pattern') as HTMLInputElement,
      modalMethod: document.getElementById('modal-method') as HTMLSelectElement,
      modalMode: document.getElementById('modal-mode') as HTMLSelectElement,
      modalBody: document.getElementById('modal-body') as HTMLTextAreaElement,
      modalRedirectUrl: document.getElementById('modal-redirect-url') as HTMLInputElement,
      modalBodyFields: document.getElementById('modal-body-fields') as HTMLDivElement,
      modalRedirectFields: document.getElementById('modal-redirect-fields') as HTMLDivElement,
      modalStatus: document.getElementById('modal-status') as HTMLInputElement,
      modalDelay: document.getElementById('modal-delay') as HTMLInputElement,
      modalHeaders: document.getElementById('modal-headers') as HTMLTextAreaElement,
      modalFailFields: document.getElementById('modal-fail-fields') as HTMLDivElement,
      modalFailReason: document.getElementById('modal-fail-reason') as HTMLSelectElement,
      modalAdvancedFields: document.getElementById('modal-advanced-fields') as HTMLDetailsElement,
      modalWsFields: document.getElementById('modal-ws-fields') as HTMLDivElement,
      modalWsDirection: document.getElementById('modal-ws-direction') as HTMLSelectElement,
      modalWsMatch: document.getElementById('modal-ws-match') as HTMLInputElement,
      modalWsRegex: document.getElementById('modal-ws-regex') as HTMLInputElement,
      modalWsAction: document.getElementById('modal-ws-action') as HTMLSelectElement,
      modalStatusField: document.getElementById('modal-status-field') as HTMLElement,
      modalHeadersField: document.getElementById('modal-headers-field') as HTMLElement,
      modalFeedback: document.getElementById('modal-feedback') as HTMLElement,
      saveOverrideBtn: document.getElementById('save-override') as HTMLButtonElement,
      formatJsonBtn: document.getElementById('format-json-btn') as HTMLButtonElement,
      closeModal: document.querySelector('.close') as HTMLElement,
      newRow: document.getElementById('new-row') as HTMLDivElement,
      refreshBtn: document.getElementById('refresh-apis') as HTMLButtonElement,
      infoBtn: document.getElementById('info-btn') as HTMLButtonElement,
      redirectUrlInput: document.getElementById('redirect-url') as HTMLInputElement,
      addApiBtn: document.getElementById('add-api-btn') as HTMLButtonElement,
      exportHarBtn: document.getElementById('export-har-btn') as HTMLButtonElement,
      exportRulesBtn: document.getElementById('export-rules-btn') as HTMLButtonElement,
      resetRuleHitsBtn: document.getElementById('reset-rule-hits-btn') as HTMLButtonElement,
      importRulesBtn: document.getElementById('import-rules-btn') as HTMLButtonElement,
      importRulesInput: document.getElementById('import-rules-input') as HTMLInputElement,
      modalRequestHeaders: document.getElementById('modal-request-headers') as HTMLTextAreaElement,
      modalRequestHeadersField: document.getElementById(
        'modal-request-headers-field'
      ) as HTMLElement,
      modalRequestBody: document.getElementById('modal-request-body') as HTMLTextAreaElement,
      modalRequestBodyField: document.getElementById('modal-request-body-field') as HTMLElement,
      modalRequestQuery: document.getElementById('modal-request-query') as HTMLTextAreaElement,
      modalRequestQueryField: document.getElementById('modal-request-query-field') as HTMLElement,
      modalProcessTemplates: document.getElementById('modal-process-templates') as HTMLInputElement,
      modalScriptTemplates: document.getElementById('modal-script-templates') as HTMLElement,
      modalScriptTemplate: document.getElementById('modal-script-template') as HTMLSelectElement,
      modalRespondAtRequest: document.getElementById(
        'modal-respond-at-request'
      ) as HTMLInputElement,
      modalGlobalRule: document.getElementById('modal-global-rule') as HTMLInputElement,
      modalGraphqlOp: document.getElementById('modal-graphql-op') as HTMLInputElement,
      modalMatchFields: document.getElementById('modal-match-fields') as HTMLDetailsElement,
      modalMatchQuery: document.getElementById('modal-match-query') as HTMLInputElement,
      modalMatchHeaders: document.getElementById('modal-match-headers') as HTMLTextAreaElement,
      modalMatchBody: document.getElementById('modal-match-body') as HTMLInputElement,
      modalPreviewContainer: document.getElementById('modal-preview-container') as HTMLDivElement,
      profilesSelect: document.getElementById('profiles-select') as HTMLSelectElement,
      saveProfileBtn: document.getElementById('save-profile-btn') as HTMLButtonElement,
      deleteProfileBtn: document.getElementById('delete-profile-btn') as HTMLButtonElement,
      importCurlSwaggerBtn: document.getElementById('import-curl-swagger-btn') as HTMLButtonElement,
      curlSwaggerModal: document.getElementById('curl-swagger-modal') as HTMLDivElement,
      curlSwaggerTextarea: document.getElementById('curl-swagger-textarea') as HTMLTextAreaElement,
      curlSwaggerFileInput: document.getElementById('curl-swagger-file-input') as HTMLInputElement,
      curlSwaggerImportBtn: document.getElementById('curl-swagger-import-btn') as HTMLButtonElement,
      curlSwaggerCloseModal: document.getElementById('curl-swagger-close') as HTMLElement,
      importMenuBtn: document.getElementById('import-menu-btn') as HTMLButtonElement,
      importMenu: document.getElementById('import-menu') as HTMLElement,
      modalPresets: document.getElementById('modal-presets') as HTMLElement,
      modalInjectFields: document.getElementById('modal-inject-fields') as HTMLDivElement,
      modalInjectScript: document.getElementById('modal-inject-script') as HTMLTextAreaElement,
      modalInjectStyle: document.getElementById('modal-inject-style') as HTMLTextAreaElement,
      modalInjectRelaxCsp: document.getElementById('modal-inject-relax-csp') as HTMLInputElement,
      modalBodyFile: document.getElementById('modal-body-file') as HTMLInputElement,
      modalBodyFileBtn: document.getElementById('modal-body-file-btn') as HTMLButtonElement,
      modalBodyFileInfo: document.getElementById('modal-body-file-info') as HTMLElement,
      modalBodyFileName: document.getElementById('modal-body-file-name') as HTMLElement,
      modalBodyFileClear: document.getElementById('modal-body-file-clear') as HTMLButtonElement,
      modalPassthroughHelp: document.getElementById('modal-passthrough-help') as HTMLElement,
      modalRemoveHeaders: document.getElementById('modal-remove-headers') as HTMLTextAreaElement,
      modalRemoveHeadersField: document.getElementById('modal-remove-headers-field') as HTMLElement,
      modalResponsesGroup: document.getElementById('modal-group-responses') as HTMLDetailsElement,
      modalResponseOrder: document.getElementById('modal-response-order') as HTMLSelectElement,
      modalWeight: document.getElementById('modal-weight') as HTMLInputElement,
      modalVariants: document.getElementById('modal-variants') as HTMLElement,
      modalAddVariant: document.getElementById('modal-add-variant') as HTMLButtonElement,
      modalAfterLast: document.getElementById('modal-after-last') as HTMLSelectElement,
      modalRandomSeed: document.getElementById('modal-random-seed') as HTMLInputElement,
      variablesBtn: document.getElementById('variables-btn') as HTMLButtonElement,
      variablesModal: document.getElementById('variables-modal') as HTMLDivElement,
      variablesClose: document.getElementById('variables-close') as HTMLElement,
      variablesSite: document.getElementById('variables-site') as HTMLTextAreaElement,
      variablesSiteTable: document.getElementById('variables-site-table') as HTMLDivElement,
      variablesSiteName: document.getElementById('variables-site-name') as HTMLElement,
      variablesGlobal: document.getElementById('variables-global') as HTMLTextAreaElement,
      variablesGlobalTable: document.getElementById('variables-global-table') as HTMLDivElement,
      variablesFeedback: document.getElementById('variables-feedback') as HTMLElement,
      variablesSaveBtn: document.getElementById('variables-save') as HTMLButtonElement,
      modalCollectionFields: document.getElementById('modal-collection-fields') as HTMLDivElement,
      modalCollectionHelp: document.getElementById('modal-collection-help') as HTMLElement,
      modalCollectionIdField: document.getElementById(
        'modal-collection-id-field'
      ) as HTMLInputElement,
      modalCollectionIdType: document.getElementById(
        'modal-collection-id-type'
      ) as HTMLSelectElement,
      modalCollectionData: document.getElementById('modal-collection-data') as HTMLTextAreaElement,
      modalCollectionDataField: document.getElementById(
        'modal-collection-data-field'
      ) as HTMLElement,
      modalCollectionReload: document.getElementById(
        'modal-collection-reload'
      ) as HTMLButtonElement,
      modalCollectionSave: document.getElementById('modal-collection-save') as HTMLButtonElement,
      modalCollectionReset: document.getElementById('modal-collection-reset') as HTMLButtonElement,
      modalCollectionNote: document.getElementById('modal-collection-note') as HTMLElement,
      modalSseFields: document.getElementById('modal-sse-fields') as HTMLDivElement,
      modalSseEvents: document.getElementById('modal-sse-events') as HTMLDivElement,
      modalSseAdd: document.getElementById('modal-sse-add') as HTMLButtonElement,
      modalSseRepeat: document.getElementById('modal-sse-repeat') as HTMLInputElement,
      modalSseLoop: document.getElementById('modal-sse-loop') as HTMLInputElement,
      modalSseClose: document.getElementById('modal-sse-close') as HTMLInputElement,
      modalSseRaw: document.getElementById('modal-sse-raw') as HTMLTextAreaElement,
      modalSseImportGap: document.getElementById('modal-sse-import-gap') as HTMLInputElement,
      modalSseRawImport: document.getElementById('modal-sse-raw-import') as HTMLButtonElement,
      modalSseCaptured: document.getElementById('modal-sse-captured') as HTMLButtonElement,
      modalRequestHeadersTable: document.getElementById(
        'modal-request-headers-table'
      ) as HTMLDivElement,
      modalResponseHeadersTable: document.getElementById(
        'modal-response-headers-table'
      ) as HTMLDivElement,
    };
  }

  export function init(options: AppOptions = { autoFillOnOpen: true, showManualEditor: false }): {
    addApis: (apis: ApiEntry[]) => void;
  } {
    const elements = getElements();
    applyI18n(document);
    upgradeUiPrimitives();
    const state: UiState = {
      overrides: [],
      currentEditIndex: null,
      capturedApis: [],
      apiFilter: '',
      activeTab: 'other',
      attached: false,
      enabled: false,
      attachError: null,
      stats: { totalOverridden: 0, totalFailed: 0 },
      throttlePreset: 'none',
      ruleHits: {},
      trafficSeen: false,
      variables: { global: [], site: [] },
    };

    let activeTabId: number | null = null;
    let activeTabUrl = '';
    let port: chrome.runtime.Port | null = null;

    if (elements.newRow) {
      elements.newRow.style.display = options.showManualEditor ? '' : 'none';
    }
    elements.apisSection.style.display = 'block';
    elements.overridesSection.style.display = 'none';

    function renderRules(): void {
      renderRulesList(
        elements,
        state,
        index => openEditModal(index),
        (index, enabled) => toggleRule(index, enabled),
        index => deleteRule(index),
        index => duplicateRule(index),
        (from, target, placement) => reorderRule(from, target, placement)
      );
      renderApis();
    }

    function renderApis(): void {
      renderCapturedApis(elements, state, api => handleApiClick(api));
    }

    function renderRuntimeState(): void {
      elements.trafficStats.textContent = t(
        'traffic_stats',
        state.stats.totalOverridden,
        state.stats.totalFailed
      );
      elements.throttleSelect.value = state.throttlePreset;
    }

    function setRuleHits(hits: unknown, live = false): void {
      state.ruleHits = hits && typeof hits === 'object' ? (hits as Record<string, RuleHit>) : {};
      // A live message with no counts is a reset: the "requests went by"
      // hint starts over with it.
      if (live && Object.keys(state.ruleHits).length === 0) state.trafficSeen = false;
      updateRuleHitBadges(elements, state);
    }

    function updateRuntimeState(message: any): void {
      if (message?.stats && typeof message.stats === 'object') {
        state.stats = {
          totalOverridden:
            typeof message.stats.totalOverridden === 'number' ? message.stats.totalOverridden : 0,
          totalFailed:
            typeof message.stats.totalFailed === 'number' ? message.stats.totalFailed : 0,
        };
      }
      if (['none', 'fast3g', 'slow3g', 'offline'].includes(message?.throttlePreset)) {
        state.throttlePreset = message.throttlePreset;
      }
      renderRuntimeState();
    }

    let persistenceQueue: Promise<void> = Promise.resolve();

    function saveState(newOverrides: OverrideRule[]): Promise<PersistenceResult> {
      const previousOverrides = state.overrides;
      const snapshot = newOverrides.map(rule => ({ ...rule }));
      state.overrides = snapshot;
      // Requests seen before this change say nothing about the new rules.
      state.trafficSeen = false;

      const operation = persistenceQueue.then(async () => {
        const overridesKey = getStorageKey('overrides');
        const localRules = snapshot.filter(rule => rule.isGlobal !== true);
        const globalRules = snapshot.filter(rule => rule.isGlobal === true);
        try {
          await Promise.resolve(
            chrome.storage.local.set({
              [overridesKey]: localRules,
              [GLOBAL_OVERRIDES_KEY]: globalRules,
            })
          );
        } catch (error) {
          if (state.overrides === snapshot) state.overrides = previousOverrides;
          throw error;
        }
        try {
          await notifyBackground(snapshot);
          return { applied: true };
        } catch (error) {
          return {
            applied: false,
            warning: errorMessage(error),
            retry: () => notifyBackground(),
          };
        }
      });
      persistenceQueue = operation.then(
        () => undefined,
        () => undefined
      );
      return operation;
    }

    function notifyBackground(overrides = state.overrides, isRetry = false): Promise<void> {
      if (activeTabId === null) return Promise.reject(new Error(t('error_no_active_tab')));
      return new Promise((resolve, reject) => {
        try {
          chrome.runtime.sendMessage(
            {
              type: 'update',
              tabId: activeTabId,
              tabUrl: activeTabUrl,
              enabled: state.enabled,
              overrides,
              variables: uiVariables(state),
            },
            (response: { success?: boolean; error?: string } | undefined) => {
              if (chrome.runtime.lastError) {
                const lastErrMsg = chrome.runtime.lastError.message || '';
                if (
                  !isRetry &&
                  (lastErrMsg.includes('message port closed') ||
                    lastErrMsg.includes('Could not establish connection'))
                ) {
                  window.setTimeout(() => {
                    notifyBackground(overrides, true).then(resolve, reject);
                  }, 150);
                  return;
                }
                reject(new Error(lastErrMsg));
                return;
              }
              if (!response || response.success === false) {
                reject(new Error(response?.error || t('error_background_no_confirm')));
                return;
              }
              resolve();
            }
          );
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    }

    function toggleRule(index: number, enabled: boolean): void {
      if (index < 0 || index >= state.overrides.length) return;
      const nextOverrides = state.overrides.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, enabled } : rule
      );
      void persistRuleChange(
        saveState,
        nextOverrides,
        enabled ? t('toast_rule_enabled') : t('toast_rule_disabled'),
        renderRules
      );
    }

    function deleteRule(index: number): void {
      if (index < 0 || index >= state.overrides.length) return;
      const nextOverrides = state.overrides.filter((_, ruleIndex) => ruleIndex !== index);
      void persistRuleChange(saveState, nextOverrides, t('toast_rule_deleted'), renderRules);
    }

    function duplicateRule(index: number): void {
      if (index < 0 || index >= state.overrides.length) return;
      const copy = JSON.parse(JSON.stringify(state.overrides[index]));
      const nextOverrides = [...state.overrides];
      nextOverrides.splice(index + 1, 0, copy);
      void persistRuleChange(saveState, nextOverrides, t('toast_rule_duplicated'), renderRules);
    }

    function reorderRule(from: number, target: number, placement: RulePlacement): void {
      const moved = state.overrides[from];
      const nextOverrides = moveRule(state.overrides, from, target, placement);
      if (!nextOverrides) return;
      const newIndex = nextOverrides.indexOf(moved);
      void persistRuleChange(saveState, nextOverrides, t('toast_rule_moved'), () => {
        renderRules();
        // The list is rebuilt on every render; keep the keyboard on the rule that moved.
        elements.listEl.querySelectorAll<HTMLElement>('.rule-drag-handle')[newIndex]?.focus();
      });
    }

    function openEditModal(index: number): void {
      const rule = state.overrides[index];
      if (!rule) return;

      state.currentEditIndex = index;
      elements.modalTitleText.textContent = t('modal_title_edit');
      elements.modalUrl.textContent = rule.pattern;
      elements.modalPattern.value = rule.pattern;
      const storedMethod = (rule.method || 'ANY').toUpperCase();
      elements.modalMethod.value = KNOWN_METHODS.includes(storedMethod) ? storedMethod : 'ANY';

      let type: ModalType = 'body';
      if (rule.kind === 'websocket') type = 'websocket';
      else if (rule.kind === 'inject') type = 'inject';
      else if (rule.mode === 'collection') type = 'collection';
      else if (rule.failReason) type = 'fail';
      else if (rule.redirectUrl) type = 'redirect';

      const typeRadio = elements.modal.querySelector(
        `input[name="modal-override-type"][value="${type}"]`
      ) as HTMLInputElement;
      if (typeRadio) typeRadio.checked = true;

      prefillWebSocketFields(elements, rule);
      updateModalVisibility(elements, type);
      // The mode list holds the body types only; a collection keeps its own.
      elements.modalMode.value = rule.mode && rule.mode !== 'collection' ? rule.mode : 'text';
      updateScriptHelp(elements);
      elements.modalBody.value =
        rule.mode === 'patch'
          ? NetworkOverridesUtils.formatPatchOperations(rule.patch)
          : formatJsonIfPossible(rule.body || '');
      elements.modalRedirectUrl.value = rule.redirectUrl || '';

      prefillAdvancedFields(elements, rule);
      prefillStaticFields(elements, rule);
      updateBodyFormatAction(elements);
      updateImagePreview(elements, elements.modalBody.value);
      openModal(elements);
      if (type === 'collection') void collectionEditor.load();
    }

    async function fillModalBody(url: string): Promise<void> {
      if (!options.autoFillOnOpen || activeTabId === null) return;
      // A script or a patch is not a response body, and a pass-through rule
      // has none: keep what the rule holds.
      const mode = elements.modalMode.value;
      if (mode === 'script' || mode === 'patch' || mode === 'passthrough') return;
      // Nor is a file loaded from disk or an inject rule's code.
      if (mode === 'file' || heldFileName(elements)) return;
      // A collection's seed is its own data, not the last response.
      const editing =
        state.currentEditIndex !== null ? state.overrides[state.currentEditIndex] : null;
      if (editing?.kind === 'inject' || editing?.mode === 'collection') return;
      const response = await new Promise<any>(resolve => {
        chrome.runtime.sendMessage({ type: 'getApiData', tabId: activeTabId, url }, resolve);
      });
      if (typeof response?.body === 'string' && response.body) {
        elements.modalBody.value = formatJsonIfPossible(response.body);
        updateBodyFormatAction(elements);
        updateImagePreview(elements, elements.modalBody.value);
      }
    }

    function handleApiClick(api: UiApi): void {
      const match = getMatchingRuleStatus(api, state.overrides, uiVariables(state));
      if (match) {
        openEditModal(match.index);
        void fillModalBody(api.url);
        return;
      }

      if (api.type.toLowerCase() === 'websocket') {
        state.currentEditIndex = null;
        elements.modalTitleText.textContent = t('modal_title_add');
        elements.modalUrl.textContent = api.url;
        elements.modalPattern.value = api.url;
        const wsRadio = elements.modal.querySelector(
          'input[name="modal-override-type"][value="websocket"]'
        ) as HTMLInputElement;
        if (wsRadio) wsRadio.checked = true;
        elements.modalBody.value = '';
        elements.modalRedirectUrl.value = '';
        prefillAdvancedFields(elements, null);
        prefillWebSocketFields(elements, null);
        prefillStaticFields(elements, null);
        updateModalVisibility(elements, 'websocket');
        updateBodyFormatAction(elements);
        openModal(elements);
        return;
      }

      state.currentEditIndex = null;
      elements.modalTitleText.textContent = t('modal_title_add');
      elements.modalUrl.textContent = api.url;

      try {
        const u = new URL(api.url);
        elements.modalPattern.value = u.pathname + u.search;
      } catch {
        elements.modalPattern.value = api.url;
      }

      elements.modalMethod.value = (api.method || 'ANY').toUpperCase();
      const bodyRadio = elements.modal.querySelector(
        'input[name="modal-override-type"][value="body"]'
      ) as HTMLInputElement;
      if (bodyRadio) bodyRadio.checked = true;

      updateModalVisibility(elements, 'body');
      elements.modalMode.value = 'text';
      updateScriptHelp(elements);
      elements.modalBody.value = formatJsonIfPossible(api.body || '');
      elements.modalRedirectUrl.value = '';

      prefillAdvancedFields(elements, null);
      prefillStaticFields(elements, null);
      // Start from the real status, unless it cannot carry the mocked body.
      const status = api.statusCode;
      if (typeof status === 'number' && status >= 200 && status <= 599) {
        if (status !== 204 && (status < 300 || status >= 400)) {
          elements.modalStatus.value = String(status);
        }
      }
      updateBodyFormatAction(elements);
      updateImagePreview(elements, elements.modalBody.value);
      openModal(elements);
      void fillModalBody(api.url);
    }

    bindModalController({ elements, state, saveState, renderRules });
    const collectionEditor = bindCollectionEditor({
      elements,
      tabId: () => activeTabId,
      savedRule: () => {
        const rule =
          state.currentEditIndex !== null ? state.overrides[state.currentEditIndex] : null;
        return rule?.mode === 'collection' ? rule : null;
      },
    });
    elements.modal
      ?.querySelector('input[name="modal-override-type"][value="collection"]')
      ?.addEventListener('change', () => void collectionEditor.load());
    bindSseEditor({
      elements,
      tabId: () => activeTabId,
      capturedApis: () => state.capturedApis,
      variables: () => uiVariables(state),
    });
    bindVariablesDialog({
      elements,
      state,
      getSiteKey: () => getStorageKey('variables'),
      getDomain: () => currentDomain,
      apply: () => notifyBackground(),
      renderRules,
    });
    bindRulesIoController({
      elements,
      state,
      getCurrentDomain: () => currentDomain,
      saveState,
      renderRules,
    });
    bindToolbarController({
      elements,
      state,
      getStorageKey,
      saveState,
      renderRules,
      renderApis,
      loadApis: () => loadApisWithRetry(),
      notifyBackground,
      setThrottle: preset => {
        if (activeTabId === null) return Promise.reject(new Error(t('error_no_active_tab')));
        return new Promise((resolve, reject) => {
          chrome.runtime.sendMessage(
            { type: 'setThrottle', tabId: activeTabId, preset },
            response => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else if (!response?.success) {
                reject(new Error(response?.error || t('error_throttle_failed')));
              } else {
                state.throttlePreset = preset;
                renderRuntimeState();
                resolve();
              }
            }
          );
        });
      },
    });

    async function loadApisWithRetry(attempt = 0): Promise<void> {
      if (activeTabId === null) return;
      const response = await new Promise<any>(resolve => {
        chrome.runtime.sendMessage({ type: 'getApis', tabId: activeTabId }, resolve);
      });
      const apis = Array.isArray(response?.apis) ? response.apis : [];
      state.capturedApis = apis.map((api: ApiEntry) => ({
        ...api,
        type: normalizeApiType(api.type),
      }));
      renderApis();
      if (apis.length === 0 && attempt < 4) {
        window.setTimeout(() => void loadApisWithRetry(attempt + 1), 200);
      }
    }

    /** Downloads every request captured for the active tab as a HAR 1.2 file. */
    async function exportHar(): Promise<void> {
      if (activeTabId === null) {
        showNotification(t('toast_har_no_tab'), 'error');
        return;
      }
      try {
        const response = await new Promise<any>(resolve => {
          chrome.runtime.sendMessage(
            { type: 'getApis', tabId: activeTabId, includeBodies: true },
            resolve
          );
        });
        const apis: UiApi[] = Array.isArray(response?.apis) ? response.apis : [];
        if (apis.length === 0) {
          showNotification(t('toast_har_empty'), 'error');
          return;
        }
        const har = buildHar(apis, {
          creatorVersion: chrome.runtime.getManifest().version,
          exportedAt: new Date(),
        });
        const blob = new Blob([JSON.stringify(har, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const safeDomain = currentDomain.replace(/[^a-z0-9.-]+/gi, '_') || 'capture';
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `network-overrides-${safeDomain}-${Date.now()}.har`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        const withBody = apis.filter(api => typeof api.body === 'string').length;
        showNotification(t('toast_har_exported', apis.length, withBody), 'success');
      } catch (error) {
        showNotification(t('toast_har_failed', errorMessage(error)), 'error');
      }
    }
    elements.exportHarBtn?.addEventListener('click', () => void exportHar());

    elements.resetRuleHitsBtn?.addEventListener('click', () => {
      // Shown at once; the background confirms with an empty 'ruleHits' message.
      setRuleHits({}, true);
      if (activeTabId === null) return;
      chrome.runtime.sendMessage({ type: 'resetRuleHits', tabId: activeTabId }, () => {
        void chrome.runtime.lastError;
      });
    });

    async function handleActiveTab(tab: chrome.tabs.Tab | undefined): Promise<void> {
      if (!tab || typeof tab.id !== 'number') return;
      activeTabId = tab.id;
      activeTabUrl = tab.url || '';

      if (tab.url) {
        try {
          currentDomain = NetworkOverridesUtils.getOrigin(tab.url);
        } catch {}
      }

      const overridesKey = getStorageKey('overrides');
      const enabledKey = getStorageKey('enabled');

      const variablesKey = getStorageKey('variables');
      const data = await chrome.storage.local.get([
        overridesKey,
        enabledKey,
        GLOBAL_OVERRIDES_KEY,
        'overrides',
        'enabled',
        variablesKey,
        NetworkOverridesUtils.GLOBAL_VARIABLES_KEY,
      ]);
      state.variables = {
        global: NetworkOverridesUtils.cleanVariables(
          data[NetworkOverridesUtils.GLOBAL_VARIABLES_KEY]
        ),
        site: NetworkOverridesUtils.cleanVariables(data[variablesKey]),
      };
      const domainRules = Array.isArray(data[overridesKey])
        ? data[overridesKey]
        : Array.isArray(data.overrides)
          ? data.overrides
          : [];
      const globalRules = Array.isArray(data[GLOBAL_OVERRIDES_KEY])
        ? data[GLOBAL_OVERRIDES_KEY].filter((rule: OverrideRule) => rule?.isGlobal === true)
        : [];
      const seenGlobals = new Set<string>();
      const uniqueGlobals = [
        ...domainRules.filter((rule: OverrideRule) => rule?.isGlobal === true),
        ...globalRules,
      ].filter((rule: OverrideRule) => {
        const signature = JSON.stringify(rule);
        if (seenGlobals.has(signature)) return false;
        seenGlobals.add(signature);
        return true;
      });
      // Domain-specific rules take precedence over broader global rules.
      state.overrides = domainRules
        .filter((rule: OverrideRule) => rule?.isGlobal !== true)
        .concat(uniqueGlobals);
      state.enabled =
        typeof data[enabledKey] === 'boolean'
          ? data[enabledKey]
          : typeof data.enabled === 'boolean'
            ? data.enabled
            : false;
      elements.enableCheckbox.checked = state.enabled;
      renderRules();
      void notifyBackground().catch(() => {
        // Startup sync: if port closes during worker startup, ignore silently;
        // getStatus will report the real debugger attachment status.
      });

      if (!port) {
        port = chrome.runtime.connect({ name: 'network-overrides-ui' });
        port.onMessage.addListener((msg: any) => {
          if (msg.type === 'apis' && Array.isArray(msg.apis)) {
            state.capturedApis = msg.apis.map((api: ApiEntry) => ({
              ...api,
              type: normalizeApiType(api.type),
            }));
            renderApis();
            updateRuntimeState(msg);
            setRuleHits(msg.ruleHits);
          } else if (msg.type === 'apisDelta' && Array.isArray(msg.apis)) {
            const byUrl = new Map(state.capturedApis.map(api => [api.url, api]));
            msg.apis.forEach((api: ApiEntry) => {
              byUrl.set(api.url, { ...api, type: normalizeApiType(api.type) });
            });
            state.capturedApis = Array.from(byUrl.values());
            renderApis();
            if (!state.trafficSeen && msg.apis.length > 0) {
              state.trafficSeen = true;
              updateRuleHitBadges(elements, state);
            }
          } else if (msg.type === 'ruleHits') {
            setRuleHits(msg.hits, true);
          } else if (msg.type === 'stats') {
            updateRuntimeState(msg);
          } else if (msg.type === 'wsRuleError') {
            showNotification(t('toast_ws_rule_skipped', msg.pattern, msg.message), 'error');
          } else if (msg.type === 'patchRuleSkipped') {
            showNotification(t('toast_patch_rule_skipped', msg.pattern, msg.message), 'warning');
          } else if (msg.type === 'headersRuleSkipped') {
            showNotification(t('toast_headers_rule_skipped', msg.pattern, msg.message), 'warning');
          } else if (msg.type === 'injectRuleNotice') {
            showNotification(
              msg.code === 'csp'
                ? t('toast_inject_csp', msg.pattern)
                : t('toast_inject_not_utf8', msg.pattern),
              'warning'
            );
          } else if (msg.type === 'throttle') {
            updateRuntimeState(msg);
          } else if (msg.type === 'status') {
            updateAttachStatus(
              elements,
              state,
              getStorageKey('enabled'),
              !!msg.attached,
              msg.error
            );
          }
        });
        port.onDisconnect.addListener(() => {
          port = null;
          window.setTimeout(() => {
            if (activeTabId === null) return;
            void handleActiveTab({ id: activeTabId, url: activeTabUrl } as chrome.tabs.Tab);
          }, 100);
        });
      }
      port.postMessage({ type: 'subscribe', tabId: activeTabId });

      chrome.runtime.sendMessage({ type: 'getStatus', tabId: activeTabId }, resp => {
        if (resp) {
          updateRuntimeState(resp);
          updateAttachStatus(
            elements,
            state,
            getStorageKey('enabled'),
            !!resp.attached,
            resp.error
          );
        }
      });
      void loadApisWithRetry();
      loadProfiles(elements.profilesSelect, currentDomain);
    }

    function refreshActiveTab(): Promise<void> {
      return new Promise(resolve => {
        const finish = (tab: chrome.tabs.Tab | undefined) => {
          if (
            tab?.url?.startsWith('chrome-extension://') &&
            activeTabUrl &&
            !activeTabUrl.startsWith('chrome-extension://')
          ) {
            resolve();
            return;
          }
          void handleActiveTab(tab).finally(resolve);
        };
        // DevTools must target the inspected tab, which is not necessarily the
        // browser window's active tab.
        if (typeof chrome.devtools !== 'undefined' && chrome.devtools?.inspectedWindow?.tabId) {
          chrome.tabs.get(chrome.devtools.inspectedWindow.tabId, finish);
        } else {
          chrome.tabs.query({ active: true, currentWindow: true }, tabs => finish(tabs[0]));
        }
      });
    }

    void refreshActiveTab();
    renderRuntimeState();
    // A language picked in the switch redraws the text drawn from code.
    initLanguageSwitch(() => {
      renderRules();
      renderRuntimeState();
      if (elements.attachStatus.style.display !== 'none') {
        elements.attachStatus.textContent = attachStatusText(state);
      }
    });
    window.addEventListener('focus', () => void refreshActiveTab());

    function addApis(newApis: ApiEntry[]): void {
      state.capturedApis.push(
        ...newApis.map(a => ({
          url: a.url,
          type: normalizeApiType(a.type),
          method: a.method,
          headers: a.headers,
          postData: a.postData,
          body: a.body,
          statusCode: a.statusCode,
        }))
      );
      renderApis();
    }

    return { addApis };
  }
}
