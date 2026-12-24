/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference types="chrome" />
/// <reference path="../shared.ts" />
/// <reference path="../utils.ts" />

namespace NetworkOverridesUi {
  export type ModalType = 'body' | 'redirect' | 'fail' | 'websocket' | 'inject' | 'collection';

  export const KNOWN_METHODS = ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
  export type OverrideMode = NetworkOverridesShared.OverrideMode;
  export type ThrottlePreset = NetworkOverridesShared.ThrottlePreset;
  export type OverrideRule = NetworkOverridesShared.OverrideRule;
  export type ApiEntry = NetworkOverridesShared.ApiEntry;
  export type FetchHeader = NetworkOverridesShared.FetchHeader;
  export type RuleHit = NetworkOverridesShared.RuleHit;
  export type HeaderField = NetworkOverridesShared.FetchHeader;

  export interface PersistenceResult {
    applied: boolean;
    warning?: string;
    retry?: () => Promise<void>;
  }

  export interface Elements {
    enableCheckbox: HTMLInputElement;
    attachStatus: HTMLElement;
    throttleSelect: HTMLSelectElement;
    trafficStats: HTMLElement;
    patternInput: HTMLInputElement;
    bodyInput: HTMLTextAreaElement;
    addBtn: HTMLButtonElement;
    listEl: HTMLUListElement;
    modeSelect: HTMLSelectElement;
    apisSection: HTMLDivElement;
    apiSearchInput: HTMLInputElement;
    apisList: HTMLDivElement;
    tabsContainer: HTMLDivElement;
    overridesSection: HTMLDivElement;
    modal: HTMLDivElement;
    modalUrl: HTMLElement;
    modalTitleText: HTMLElement;
    modalPattern: HTMLInputElement;
    modalMethod: HTMLSelectElement;
    modalMode: HTMLSelectElement;
    modalBody: HTMLTextAreaElement;
    modalRedirectUrl: HTMLInputElement;
    modalBodyFields: HTMLDivElement;
    modalRedirectFields: HTMLDivElement;
    modalStatus: HTMLInputElement;
    modalDelay: HTMLInputElement;
    modalHeaders: HTMLTextAreaElement;
    modalFailFields: HTMLDivElement;
    modalFailReason: HTMLSelectElement;
    modalAdvancedFields: HTMLDetailsElement;
    modalWsFields: HTMLDivElement;
    modalWsDirection: HTMLSelectElement;
    modalWsMatch: HTMLInputElement;
    modalWsRegex: HTMLInputElement;
    modalWsAction: HTMLSelectElement;
    modalStatusField: HTMLElement;
    modalHeadersField: HTMLElement;
    modalFeedback: HTMLElement;
    saveOverrideBtn: HTMLButtonElement;
    formatJsonBtn: HTMLButtonElement;
    closeModal: HTMLElement;
    newRow: HTMLDivElement;
    refreshBtn: HTMLButtonElement;
    infoBtn: HTMLButtonElement;
    redirectUrlInput: HTMLInputElement;
    addApiBtn: HTMLButtonElement;
    exportHarBtn: HTMLButtonElement;
    exportRulesBtn: HTMLButtonElement;
    importRulesBtn: HTMLButtonElement;
    importRulesInput: HTMLInputElement;
    resetRuleHitsBtn?: HTMLButtonElement;
    modalRequestHeaders?: HTMLTextAreaElement;
    modalRequestHeadersField?: HTMLElement;
    modalRequestBody?: HTMLTextAreaElement;
    modalRequestBodyField?: HTMLElement;
    modalRequestQuery?: HTMLTextAreaElement;
    modalRequestQueryField?: HTMLElement;
    modalProcessTemplates?: HTMLInputElement;
    modalScriptTemplates?: HTMLElement;
    modalScriptTemplate?: HTMLSelectElement;
    modalRespondAtRequest?: HTMLInputElement;
    modalGlobalRule?: HTMLInputElement;
    modalGraphqlOp?: HTMLInputElement;
    modalMatchFields?: HTMLDetailsElement;
    modalMatchQuery?: HTMLInputElement;
    modalMatchHeaders?: HTMLTextAreaElement;
    modalMatchBody?: HTMLInputElement;
    modalPreviewContainer?: HTMLDivElement;
    profilesSelect?: HTMLSelectElement;
    saveProfileBtn?: HTMLButtonElement;
    deleteProfileBtn?: HTMLButtonElement;
    // New Visual Table & cURL/Swagger elements
    modalRequestHeadersTable?: HTMLDivElement;
    modalResponseHeadersTable?: HTMLDivElement;
    importCurlSwaggerBtn?: HTMLButtonElement;
    curlSwaggerModal?: HTMLDivElement;
    curlSwaggerTextarea?: HTMLTextAreaElement;
    curlSwaggerFileInput?: HTMLInputElement;
    curlSwaggerImportBtn?: HTMLButtonElement;
    curlSwaggerCloseModal?: HTMLElement;
    importMenuBtn?: HTMLButtonElement;
    importMenu?: HTMLElement;
    modalPresets?: HTMLElement;
    modalInjectFields?: HTMLDivElement;
    modalInjectScript?: HTMLTextAreaElement;
    modalInjectStyle?: HTMLTextAreaElement;
    modalInjectRelaxCsp?: HTMLInputElement;
    modalBodyFile?: HTMLInputElement;
    modalBodyFileBtn?: HTMLButtonElement;
    modalBodyFileInfo?: HTMLElement;
    modalBodyFileName?: HTMLElement;
    modalBodyFileClear?: HTMLButtonElement;
    modalPassthroughHelp?: HTMLElement;
    modalRemoveHeaders?: HTMLTextAreaElement;
    modalRemoveHeadersField?: HTMLElement;
    modalResponsesGroup?: HTMLDetailsElement;
    modalResponseOrder?: HTMLSelectElement;
    modalWeight?: HTMLInputElement;
    modalVariants?: HTMLElement;
    modalAddVariant?: HTMLButtonElement;
    modalAfterLast?: HTMLSelectElement;
    modalRandomSeed?: HTMLInputElement;
    variablesBtn?: HTMLButtonElement;
    variablesModal?: HTMLDivElement;
    variablesClose?: HTMLElement;
    variablesSite?: HTMLTextAreaElement;
    variablesSiteTable?: HTMLDivElement;
    variablesSiteName?: HTMLElement;
    variablesGlobal?: HTMLTextAreaElement;
    variablesGlobalTable?: HTMLDivElement;
    variablesFeedback?: HTMLElement;
    variablesSaveBtn?: HTMLButtonElement;
    modalCollectionFields?: HTMLDivElement;
    modalCollectionHelp?: HTMLElement;
    modalCollectionIdField?: HTMLInputElement;
    modalCollectionIdType?: HTMLSelectElement;
    modalCollectionData?: HTMLTextAreaElement;
    modalCollectionDataField?: HTMLElement;
    modalCollectionReload?: HTMLButtonElement;
    modalCollectionSave?: HTMLButtonElement;
    modalCollectionReset?: HTMLButtonElement;
    modalCollectionNote?: HTMLElement;
    modalSseFields?: HTMLDivElement;
    modalSseEvents?: HTMLDivElement;
    modalSseAdd?: HTMLButtonElement;
    modalSseRepeat?: HTMLInputElement;
    modalSseLoop?: HTMLInputElement;
    modalSseClose?: HTMLInputElement;
    modalSseRaw?: HTMLTextAreaElement;
    modalSseImportGap?: HTMLInputElement;
    modalSseRawImport?: HTMLButtonElement;
    modalSseCaptured?: HTMLButtonElement;
  }

  export interface AppOptions {
    autoFillOnOpen: boolean;
    showManualEditor: boolean;
  }

  export interface UiApi {
    url: string;
    type: string;
    method?: string;
    headers?: HeaderField[];
    postData?: string;
    hasBody?: boolean;
    body?: string;
    statusCode?: number;
    ruleCount?: number;
    isDisabledOnly?: boolean;
  }

  export interface UiState {
    overrides: OverrideRule[];
    currentEditIndex: number | null;
    capturedApis: UiApi[];
    apiFilter: string;
    activeTab: string;
    attached: boolean;
    enabled: boolean;
    attachError: string | null;
    stats: { totalOverridden: number; totalFailed: number };
    throttlePreset: ThrottlePreset;
    // Session-only: how often each rule was applied, by ruleHitKeys key.
    ruleHits: Record<string, RuleHit>;
    // Requests went through the interceptor since the rules last changed.
    trafficSeen: boolean;
    // {{name}} values: for every site, and for the site of the inspected tab.
    variables: {
      global: NetworkOverridesShared.RuleVariable[];
      site: NetworkOverridesShared.RuleVariable[];
    };
  }
}
