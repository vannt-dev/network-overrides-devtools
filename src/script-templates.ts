/*! SPDX-License-Identifier: LicenseRef-PolyForm-Shield-1.0.0 | Copyright (c) 2025 Van Nguyen | github.com/vannt-dev/network-overrides-devtools */

// Ready-made scripts for script rules, picked in the rule editor. They ship
// with the extension (no remote code) and use only what a script rule gets:
// `request` with its original `response`, and what the page itself offers.
// Each starts with a comment saying what it does; the picker's labels are the
// `script_template_*` messages in _locales.
namespace NetworkOverridesScriptTemplates {
  export interface ScriptTemplate {
    id: string;
    code: string;
  }

  const lines = (...text: string[]): string => text.join('\n');

  export const SCRIPT_TEMPLATES: ScriptTemplate[] = [
    {
      id: 'add-header',
      code: lines(
        '// Keep the real response and add a header (or change one it already has).',
        '// The real headers you do not name here stay as they are.',
        'return {',
        '  status: request.response.status ?? 200,',
        "  headers: { 'X-Debug': 'network-overrides' },",
        "  body: request.response.body ?? '',",
        '};'
      ),
    },
    {
      id: 'change-json-field',
      code: lines(
        '// Change one field of the real JSON response.',
        "const data = JSON.parse(request.response.body || '{}');",
        "data.plan = 'pro'; // any path works: data.user.name = 'Ann'",
        'return { status: request.response.status ?? 200, body: data };'
      ),
    },
    {
      id: 'delay',
      code: lines(
        '// Answer the real response after a pause of 2 seconds.',
        '// A script has 5 seconds in all: for longer waits use the rule\'s "Delay" field.',
        'await new Promise(resolve => setTimeout(resolve, 2000));',
        "return { status: request.response.status ?? 200, body: request.response.body ?? '' };"
      ),
    },
    {
      id: 'error-status',
      code: lines(
        '// Answer with a server error instead of the real response.',
        '// Try other statuses too: 400, 401, 403, 404, 429, 503...',
        'return {',
        '  status: 500,',
        "  headers: { 'Content-Type': 'application/json' },",
        "  body: { error: 'Internal Server Error' },",
        '};'
      ),
    },
    {
      id: 'empty-list',
      code: lines(
        '// Empty every list in the real JSON response, to see the "no results" state.',
        'const empty = value =>',
        '  Array.isArray(value)',
        '    ? []',
        "    : value && typeof value === 'object'",
        '      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, empty(item)]))',
        '      : value;',
        "return { status: 200, body: empty(JSON.parse(request.response.body || '[]')) };"
      ),
    },
    {
      id: 'other-url',
      code: lines(
        '// Answer with the response of another URL: here /v1/ becomes /v2/.',
        "// The page's fetch makes the call. Keep the pattern to /v1/: a URL with no /v1/",
        '// (such as the /v2/ call itself) stops at the check, so the rule never loops.',
        "const url = request.url.replace('/v1/', '/v2/');",
        "if (url === request.url) throw new Error('No /v1/ in ' + request.url);",
        "const hasBody = !['GET', 'HEAD'].includes(request.method);",
        'const response = await fetch(url, {',
        '  method: request.method,',
        "  headers: { 'Content-Type': request.headers['content-type'] || 'application/json' },",
        '  body: hasBody ? request.body : undefined,',
        '});',
        'return {',
        '  status: response.status,',
        "  headers: { 'Content-Type': response.headers.get('content-type') || 'text/plain' },",
        '  body: await response.text(),',
        '};'
      ),
    },
    {
      id: 'randomise',
      code: lines(
        '// Put random values in the real JSON response, new ones on every request.',
        "const data = JSON.parse(request.response.body || '{}');",
        'data.count = Math.floor(Math.random() * 100); // a whole number from 0 to 99',
        "const states = ['active', 'pending', 'closed'];",
        'data.state = states[Math.floor(Math.random() * states.length)];',
        'return { status: request.response.status ?? 200, body: data };'
      ),
    },
    {
      id: 'flaky',
      code: lines(
        '// Fail about one request in three with 503, to try retries and error states.',
        '// The other requests get the real response unchanged.',
        'if (Math.random() < 0.3) {',
        "  const error = { error: 'Service Unavailable' };",
        "  return { status: 503, headers: { 'Retry-After': '1' }, body: error };",
        '}',
        "return { status: request.response.status ?? 200, body: request.response.body ?? '' };"
      ),
    },
    {
      id: 'by-method',
      code: lines(
        '// Answer each method its own way: the sent item for POST, nothing for DELETE,',
        '// a list for everything else.',
        "if (request.method === 'POST') {",
        "  const item = JSON.parse(request.body || '{}');",
        '  return { status: 201, body: { id: Date.now(), ...item } };',
        '}',
        "if (request.method === 'DELETE') return { status: 204, body: '' };",
        "return { status: 200, body: [{ id: 1, name: 'Ann' }] };"
      ),
    },
    {
      id: 'from-request',
      code: lines(
        '// Build the answer from the request: ?id=7 gives "id": "7".',
        "// request.params holds what the pattern's * wildcards matched.",
        'return {',
        '  status: 200,',
        '  body: { id: request.query.id ?? null, method: request.method, matched: request.params },',
        '};'
      ),
    },
  ];

  export function findScriptTemplate(id: string): ScriptTemplate | undefined {
    return SCRIPT_TEMPLATES.find(template => template.id === id);
  }
}
