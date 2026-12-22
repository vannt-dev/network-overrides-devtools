/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */
/// <reference path="./types.ts" />
/// <reference path="./headers-editor.ts" />
/// <reference path="./modal.ts" />
/// <reference path="./notifications.ts" />
/// <reference path="./websocket-rule.ts" />
/// <reference path="./static-rule.ts" />
/// <reference path="./response-variants.ts" />
/// <reference path="./collection-rule.ts" />
/// <reference path="./sse-rule.ts" />

namespace NetworkOverridesUi {
  export interface ModalControllerOptions {
    elements: Elements;
    state: UiState;
    saveState: (rules: OverrideRule[]) => Promise<PersistenceResult>;
    renderRules: () => void;
  }

  function hasMalformedHeaderLine(value: string): boolean {
    return value.split('\n').some(line => {
      const trimmed = line.trim();
      return !!trimmed && trimmed.indexOf(':') <= 0;
    });
  }

  /**
   * Fills the script editor with the template picked in the picker. A script
   * already typed is replaced only once the user agrees; the picker goes back
   * to its prompt either way, so the same template can be picked again.
   */
  async function useScriptTemplate(elements: Elements): Promise<void> {
    const select = elements.modalScriptTemplate;
    if (!select) return;
    const template = NetworkOverridesScriptTemplates.findScriptTemplate(select.value);
    const label = select.selectedOptions[0]?.textContent?.trim() || select.value;
    select.value = '';
    if (!template) return;
    const current = elements.modalBody.value.trim();
    if (current && current !== template.code.trim()) {
      const replace = await showConfirmDialog(
        t('script_template_replace_title'),
        t('script_template_replace_message', label),
        t('script_template_replace_confirm')
      );
      if (replace !== true) return;
    }
    elements.modalBody.value = template.code;
    elements.modalBody.dispatchEvent(new Event('input', { bubbles: true }));
    elements.modalBody.focus();
  }

  export function showModalFeedback(
    elements: Elements,
    message: string,
    kind: 'error' | 'info',
    field?: HTMLElement
  ): void {
    elements.modalFeedback.textContent = message;
    elements.modalFeedback.className = `modal-feedback is-${kind}`;
    if (field) {
      revealField(field);
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      field.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }
  }

  function clearModalFeedback(elements: Elements): void {
    elements.modalFeedback.textContent = '';
    elements.modalFeedback.className = 'modal-feedback';
    elements.modal
      .querySelectorAll('[aria-invalid="true"]')
      .forEach(field => field.removeAttribute('aria-invalid'));
  }

  export function bindModalController(options: ModalControllerOptions): void {
    const { elements, state, saveState, renderRules } = options;

    elements.closeModal?.addEventListener('click', () => closeModal(elements));
    bindLocalFilePicker(elements);
    bindResponseVariants(elements);
    elements.modal?.addEventListener('click', event => {
      if (event.target === elements.modal) closeModal(elements);
    });
    elements.modal?.addEventListener('input', event => {
      (event.target as HTMLElement).removeAttribute?.('aria-invalid');
      if (elements.modalFeedback.classList.contains('is-error')) clearModalFeedback(elements);
      syncAdvancedGroups(elements);
    });
    // Counts follow every change, including header rows added or removed
    // with the table editor's buttons.
    elements.modal?.addEventListener('change', () => syncAdvancedGroups(elements));
    elements.modal?.addEventListener('click', () => syncAdvancedGroups(elements));
    elements.modalPresets?.addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest?.('[data-preset]') as HTMLElement | null;
      if (!button) return;
      applyPreset(elements, button.dataset.preset as PresetName);
    });
    elements.modal?.addEventListener('keydown', (event: KeyboardEvent) => {
      const isCtrlOrCmd = event.ctrlKey || event.metaKey;
      if (isCtrlOrCmd && event.key === 'Enter') {
        event.preventDefault();
        elements.saveOverrideBtn?.click();
      } else if (isCtrlOrCmd && event.shiftKey && (event.key === 'F' || event.key === 'f')) {
        event.preventDefault();
        elements.formatJsonBtn?.click();
      }
    });
    elements.modalMode?.addEventListener('change', () => {
      updateScriptHelp(elements);
      updateImagePreview(elements, elements.modalBody.value);
    });
    elements.modalScriptTemplate?.addEventListener('change', () => {
      void useScriptTemplate(elements);
    });
    elements.modalBody?.addEventListener('input', () => {
      updateBodyFormatAction(elements);
      updateImagePreview(elements, elements.modalBody.value);
    });
    elements.formatJsonBtn?.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(elements.modalBody.value);
        elements.modalBody.value = JSON.stringify(parsed, null, 2);
        updateBodyFormatAction(elements);
        updateImagePreview(elements, elements.modalBody.value);
      } catch {
        showModalFeedback(elements, t('error_body_not_json'), 'error', elements.modalBody);
      }
    });

    const typeRadios = elements.modal?.querySelectorAll('input[name="modal-override-type"]') || [];
    typeRadios.forEach(radio => {
      radio.addEventListener('change', event => {
        const value = (event.target as HTMLInputElement).value as ModalType;
        // The status is hidden for other types: a prefilled one must not be saved with them.
        if (value !== 'body') elements.modalStatus.value = '';
        updateModalVisibility(elements, value);
        // The error to simulate lives under Timing & failure: show it.
        if (value === 'fail') revealField(elements.modalFailReason);
        syncAdvancedGroups(elements);
      });
    });
    elements.modalWsAction?.addEventListener('change', () => {
      updateModalVisibility(elements, 'websocket');
      if (elements.modalWsAction.value === 'delay') revealField(elements.modalDelay);
      syncAdvancedGroups(elements);
    });

    elements.saveOverrideBtn?.addEventListener('click', async () => {
      clearModalFeedback(elements);
      const commit = async (rule: OverrideRule) => {
        const previousOverrides = state.overrides;
        const nextOverrides = [...state.overrides];
        if (state.currentEditIndex !== null) nextOverrides[state.currentEditIndex] = rule;
        else nextOverrides.push(rule);

        const originalButtonText = elements.saveOverrideBtn.textContent || t('modal_save');
        elements.saveOverrideBtn.disabled = true;
        elements.saveOverrideBtn.textContent = t('modal_saving_button');
        showModalFeedback(elements, t('modal_saving'), 'info');
        try {
          const result = await saveState(nextOverrides);
          renderRules();
          closeModal(elements);
          showPersistenceNotification(t('toast_override_saved'), result);
        } catch (error) {
          state.overrides = previousOverrides;
          const reason = error instanceof Error ? error.message : String(error);
          showModalFeedback(
            elements,
            reason ? t('error_save_override_reason', reason) : t('error_save_override'),
            'error'
          );
        } finally {
          elements.saveOverrideBtn.disabled = false;
          elements.saveOverrideBtn.textContent = originalButtonText;
        }
      };

      const pattern = elements.modalPattern.value.trim();
      if (!pattern) {
        showModalFeedback(elements, t('error_pattern_required'), 'error', elements.modalPattern);
        return;
      }
      const patternProblem = NetworkOverridesUtils.patternError(pattern);
      if (patternProblem) {
        showModalFeedback(
          elements,
          t('error_pattern_invalid', patternProblem),
          'error',
          elements.modalPattern
        );
        return;
      }

      const method = elements.modalMethod.value;
      const selectedType = elements.modal.querySelector(
        'input[name="modal-override-type"]:checked'
      ) as HTMLInputElement;
      const overrideType = selectedType ? selectedType.value : 'body';

      let body = '';
      let mode: OverrideMode = 'text';
      let redirectUrl: string | undefined;
      let patch: NetworkOverridesShared.PatchOperation[] | undefined;
      let sse: NetworkOverridesShared.SseStream | undefined;
      if (overrideType === 'body') {
        body = elements.modalBody.value;
        mode = elements.modalMode.value as OverrideMode;
        if (mode === 'patch') {
          const parsed = NetworkOverridesUtils.parsePatchText(body);
          if (!parsed.operations) {
            showModalFeedback(elements, parsed.error, 'error', elements.modalBody);
            return;
          }
          patch = parsed.operations;
          body = '';
        } else if (mode === 'passthrough') {
          // The real body is kept: nothing typed in the body box is saved.
          body = '';
        } else if (mode === 'sse') {
          // The events are the body; the body box is not saved.
          const read = readSseStream(elements);
          if ('error' in read) {
            showModalFeedback(elements, read.error, 'error', read.field);
            return;
          }
          sse = read.stream;
          body = '';
        }
      } else if (overrideType === 'collection') {
        body = elements.modalBody.value;
        mode = 'collection';
        const seedError = collectionSeedError(
          body,
          elements.modalProcessTemplates?.checked !== false
        );
        if (seedError) {
          showModalFeedback(elements, seedError, 'error', elements.modalBody);
          return;
        }
      } else if (overrideType === 'redirect') {
        redirectUrl = elements.modalRedirectUrl.value.trim();
        if (!redirectUrl) {
          showModalFeedback(
            elements,
            t('error_redirect_required'),
            'error',
            elements.modalRedirectUrl
          );
          return;
        }
      }

      let statusCode: number | undefined;
      // Hidden for WebSocket and collection rules, so a value left from another
      // type must not block saving.
      if (
        overrideType !== 'websocket' &&
        overrideType !== 'collection' &&
        elements.modalStatus.value.trim()
      ) {
        statusCode = parseInt(elements.modalStatus.value.trim(), 10);
        if (isNaN(statusCode) || statusCode < 100 || statusCode > 599) {
          showModalFeedback(elements, t('error_status_range'), 'error', elements.modalStatus);
          return;
        }
      }

      let delayMs: number | undefined;
      if (elements.modalDelay.value.trim()) {
        delayMs = parseInt(elements.modalDelay.value.trim(), 10);
        if (isNaN(delayMs) || delayMs < 0 || delayMs > 120000) {
          showModalFeedback(elements, t('error_delay_range'), 'error', elements.modalDelay);
          return;
        }
      }

      if (overrideType === 'inject') {
        const result = readInjectRule(elements, pattern);
        if ('error' in result) {
          showModalFeedback(elements, result.error, 'error', result.field);
          return;
        }
        await commit(result.rule);
        return;
      }

      if (overrideType === 'websocket') {
        const result = readWebSocketRule(elements, pattern, delayMs);
        if ('error' in result) {
          showModalFeedback(elements, result.error, 'error', result.field);
          return;
        }
        await commit(result.rule);
        return;
      }

      if (hasMalformedHeaderLine(elements.modalHeaders.value)) {
        showModalFeedback(elements, t('error_response_headers'), 'error', elements.modalHeaders);
        return;
      }
      if (
        elements.modalRequestHeaders &&
        hasMalformedHeaderLine(elements.modalRequestHeaders.value)
      ) {
        showModalFeedback(
          elements,
          t('error_request_headers'),
          'error',
          elements.modalRequestHeaders
        );
        return;
      }

      // An event stream always answers without the server: no request to
      // change, and no server headers to remove.
      const noServer = overrideType === 'collection' || mode === 'sse';
      let requestQuery: NetworkOverridesShared.QueryChange[] = [];
      if (elements.modalRequestQuery && !noServer) {
        const query = NetworkOverridesUtils.parseQueryChanges(elements.modalRequestQuery.value);
        if ('error' in query) {
          showModalFeedback(
            elements,
            t('error_request_query', query.error),
            'error',
            elements.modalRequestQuery
          );
          return;
        }
        requestQuery = query.changes;
      }
      let removeResponseHeaders: string[] = [];
      if (overrideType === 'body' && !noServer && elements.modalRemoveHeaders) {
        const removed = NetworkOverridesUtils.parseHeaderNames(elements.modalRemoveHeaders.value);
        if ('error' in removed) {
          showModalFeedback(
            elements,
            t('error_remove_header', removed.error),
            'error',
            elements.modalRemoveHeaders
          );
          return;
        }
        removeResponseHeaders = removed.names;
      }
      let variants: ReturnType<typeof readResponseVariants> = { responses: [] };
      if (overrideType === 'body' && (mode === 'text' || mode === 'file')) {
        variants = readResponseVariants(elements);
        if ('error' in variants) {
          showModalFeedback(elements, variants.error, 'error', variants.field);
          return;
        }
      }

      const isCollection = overrideType === 'collection';
      const responseHeaders = parseHeadersText(elements.modalHeaders.value);
      // A collection rule never calls the server, so it changes no request.
      const requestHeaders =
        elements.modalRequestHeaders && !noServer
          ? parseHeadersText(elements.modalRequestHeaders.value)
          : undefined;
      const rule: OverrideRule = { pattern, body, mode };
      const fileName = heldFileName(elements);
      if (overrideType === 'body' && fileName && (mode === 'text' || mode === 'file')) {
        rule.fileName = fileName;
      }
      if (patch) rule.patch = patch;
      if (sse) rule.sse = sse;
      if (redirectUrl) rule.redirectUrl = redirectUrl;
      if (method && method !== 'ANY') rule.method = method;
      if (elements.modalGraphqlOp?.value.trim()) {
        rule.graphqlOperation = elements.modalGraphqlOp.value.trim();
      }
      const matchQuery = NetworkOverridesUtils.parseQueryConditions(
        elements.modalMatchQuery?.value || ''
      );
      if (matchQuery.length > 0) rule.matchQuery = matchQuery;
      const matchHeaders = NetworkOverridesUtils.parseHeaderConditions(
        elements.modalMatchHeaders?.value || ''
      );
      if (matchHeaders.length > 0) rule.matchHeaders = matchHeaders;
      if (elements.modalMatchBody?.value) rule.matchBody = elements.modalMatchBody.value;
      if (elements.modalRequestBody?.value.trim() && !noServer) {
        rule.requestBody = elements.modalRequestBody.value;
      }
      if (isCollection) Object.assign(rule, readCollectionSettings(elements));
      const realResponse = mode === 'patch' || mode === 'passthrough';
      if (
        (overrideType === 'body' || isCollection) &&
        !realResponse &&
        elements.modalProcessTemplates?.checked === false
      ) {
        rule.processTemplates = false;
      }
      // A patch or pass-through rule needs the real response, so it never
      // answers without the server.
      if (
        overrideType === 'body' &&
        !realResponse &&
        !noServer &&
        elements.modalRespondAtRequest?.checked
      ) {
        rule.respondAtRequest = true;
      }
      if (removeResponseHeaders.length > 0) rule.removeResponseHeaders = removeResponseHeaders;
      if ('responses' in variants && variants.responses.length > 0) {
        rule.responses = variants.responses;
        if (variants.weight !== undefined) rule.weight = variants.weight;
        if (variants.randomSeed !== undefined) rule.randomSeed = variants.randomSeed;
      }
      if (elements.modalGlobalRule?.checked) {
        rule.isGlobal = true;
      }
      if (overrideType === 'fail') {
        rule.failReason = FAIL_REASONS.includes(elements.modalFailReason.value)
          ? elements.modalFailReason.value
          : 'Failed';
      }
      if (statusCode !== undefined) rule.statusCode = statusCode;
      if (delayMs !== undefined) rule.delayMs = delayMs;
      if (responseHeaders.length > 0) rule.responseHeaders = responseHeaders;
      if (requestHeaders && requestHeaders.length > 0) rule.requestHeaders = requestHeaders;
      if (requestQuery.length > 0) rule.requestQuery = requestQuery;

      await commit(rule);
    });
  }
}
