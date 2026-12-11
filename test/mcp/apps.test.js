import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { ToolOutput, createStdioServer } from '../../plugin/server/src/mcp/stdio.js';
import { declaresUi } from '../../plugin/server/src/mcp/protocol.js';
import { mcpHarness } from '../helpers/mcp-harness.js';

// MCP Apps: panels, the tool links to them and structured results go only to a
// client that declared the extension; every other client sees the server as before.

const UI_CAPABILITIES = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } };
const MIME = 'text/html;profile=mcp-app';

/** @param {object} capabilities */
const meta = (capabilities) => ({
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': capabilities,
  'io.modelcontextprotocol/clientInfo': { name: 'test-client', version: '1.0.0' },
});
const UI_META = meta(UI_CAPABILITIES);
const PLAIN_META = meta({});

/** @type {import('../../plugin/server/src/mcp/stdio.js').ToolDef[]} */
const TOOLS = [
  {
    name: 'show',
    title: 'Show',
    description: 'Return a value with a panel.',
    inputSchema: { type: 'object', additionalProperties: false },
    ui: { resourceUri: 'ui://test/panel' },
    handler: async () => ToolOutput.of({ shown: true, items: [1, 2] }),
  },
  {
    name: 'plain',
    title: 'Plain',
    description: 'Return a plain value.',
    inputSchema: { type: 'object', additionalProperties: false },
    handler: async () => ({ plain: true }),
  },
];

/** @type {import('../../plugin/server/src/mcp/stdio.js').ResourceDef[]} */
const RESOURCES = [
  { uri: 'ui://test/panel', name: 'panel', title: 'Panel', description: 'The test panel.', html: () => '<!doctype html><p>panel</p>' },
];

const harness = () => mcpHarness({ tools: TOOLS, resources: RESOURCES });

/**
 * @param {ReturnType<typeof harness>} h
 * @param {object} capabilities
 */
async function initialize(h, capabilities) {
  const response = await h.request({
    jsonrpc: '2.0', id: 'init', method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities, clientInfo: { name: 'c', version: '1' } },
  });
  h.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return response;
}

describe('declaresUi', () => {
  it('needs the extension with the panel MIME type', () => {
    assert.equal(declaresUi(UI_CAPABILITIES), true);
    assert.equal(declaresUi({}), false);
    assert.equal(declaresUi({ roots: {} }), false);
    assert.equal(declaresUi({ extensions: { 'io.modelcontextprotocol/ui': {} } }), false);
    assert.equal(declaresUi({ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html'] } } }), false);
    assert.equal(declaresUi({ extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: 'text/html;profile=mcp-app' } } }), false);
    assert.equal(declaresUi(null), false);
  });
});

describe('MCP Apps, legacy era (initialize)', () => {
  it('shows a client without the extension nothing new, as Claude Code sends it', async () => {
    const h = harness();
    const init = await initialize(h, { roots: {} });
    assert.deepEqual(init.result.capabilities, { tools: {} });
    const list = await h.request({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.deepEqual(list.result.tools.map((/** @type {any} */ t) => Object.keys(t)), [
      ['name', 'title', 'description', 'inputSchema'],
      ['name', 'title', 'description', 'inputSchema'],
    ]);
    const shown = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'show', arguments: {} } });
    assert.deepEqual(shown.result, { content: [{ type: 'text', text: '{"shown":true,"items":[1,2]}' }] });
    const resources = await h.request({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
    assert.deepEqual(resources.error, { code: -32601, message: 'Method not found: resources/list' });
    const read = await h.request({ jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: 'ui://test/panel' } });
    assert.equal(read.error.code, -32601);
  });

  it('offers panels, tool links and structured results to a client with the extension', async () => {
    const h = harness();
    const init = await initialize(h, UI_CAPABILITIES);
    assert.deepEqual(init.result.capabilities, { tools: {}, resources: {} });

    const list = await h.request({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.deepEqual(list.result.tools[0]._meta, { ui: { resourceUri: 'ui://test/panel' } });
    assert.equal(list.result.tools[1]._meta, undefined);
    assert.equal(list.result.ttlMs, undefined, 'legacy results carry no caching hints');

    const shown = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'show', arguments: {} } });
    assert.deepEqual(shown.result, {
      content: [{ type: 'text', text: '{"shown":true,"items":[1,2]}' }],
      structuredContent: { shown: true, items: [1, 2] },
    });
    const plain = await h.request({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'plain', arguments: {} } });
    assert.deepEqual(plain.result, { content: [{ type: 'text', text: '{"plain":true}' }] });

    const resources = await h.request({ jsonrpc: '2.0', id: 4, method: 'resources/list' });
    assert.deepEqual(resources.result, {
      resources: [{ uri: 'ui://test/panel', name: 'panel', title: 'Panel', description: 'The test panel.', mimeType: MIME }],
    });
    const read = await h.request({ jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'ui://test/panel' } });
    assert.deepEqual(read.result, {
      contents: [{ uri: 'ui://test/panel', mimeType: MIME, text: '<!doctype html><p>panel</p>', _meta: { ui: { prefersBorder: false } } }],
    });
  });

  it('answers an unknown panel with Resource not found and a malformed read with -32602', async () => {
    const h = harness();
    await initialize(h, UI_CAPABILITIES);
    const missing = await h.request({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'ui://test/other' } });
    assert.deepEqual(missing.error, { code: -32002, message: 'Resource not found', data: { uri: 'ui://test/other' } });
    const malformed = await h.request({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: {} });
    assert.equal(malformed.error.code, -32602);
  });

  it('does not treat a resources request before initialize as anything but unknown', async () => {
    const h = harness();
    const response = await h.request({ jsonrpc: '2.0', id: 1, method: 'resources/list' });
    assert.deepEqual(response.error, { code: -32601, message: 'Method not found: resources/list' });
  });
});

describe('MCP Apps, modern era (per-request _meta)', () => {
  it('serves a client with the extension, with resultType and private caching hints', async () => {
    const h = harness();
    const discover = await h.request({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: UI_META } });
    assert.deepEqual(discover.result.capabilities, { tools: {}, resources: {} });
    assert.equal(discover.result.cacheScope, 'private');

    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: UI_META } });
    assert.equal(list.result.resultType, 'complete');
    assert.equal(list.result.cacheScope, 'private');
    assert.equal(typeof list.result.ttlMs, 'number');
    assert.deepEqual(list.result.tools[0]._meta, { ui: { resourceUri: 'ui://test/panel' } });

    const shown = await h.request({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { _meta: UI_META, name: 'show', arguments: {} } });
    assert.equal(shown.result.resultType, 'complete');
    assert.deepEqual(shown.result.structuredContent, { shown: true, items: [1, 2] });
    assert.equal(shown.result.content[0].text, '{"shown":true,"items":[1,2]}');
    assert.equal(shown.result.ttlMs, undefined);

    for (const [id, method, params] of /** @type {const} */ ([[4, 'resources/list', {}], [5, 'resources/read', { uri: 'ui://test/panel' }]])) {
      const response = await h.request({ jsonrpc: '2.0', id, method, params: { ...params, _meta: UI_META } });
      assert.equal(response.result.resultType, 'complete', method);
      assert.equal(typeof response.result.ttlMs, 'number', method);
      assert.equal(response.result.cacheScope, 'private', method);
      assert.ok(response.result._meta['io.modelcontextprotocol/serverInfo'], method);
    }
  });

  it('serves a client without the extension as before, but marks the tool list private', async () => {
    const h = harness();
    const discover = await h.request({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: PLAIN_META } });
    assert.deepEqual(discover.result.capabilities, { tools: {} });
    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: PLAIN_META } });
    assert.equal(list.result.tools[0]._meta, undefined);
    assert.equal(list.result.cacheScope, 'private', 'the list differs between clients');
    const shown = await h.request({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { _meta: PLAIN_META, name: 'show', arguments: {} } });
    assert.equal(shown.result.structuredContent, undefined);
    const resources = await h.request({ jsonrpc: '2.0', id: 4, method: 'resources/list', params: { _meta: PLAIN_META } });
    assert.equal(resources.error.code, -32601);
  });

  it('decides per request, whatever a legacy initialize on the same stream declared', async () => {
    const h = harness();
    await initialize(h, UI_CAPABILITIES);
    const list = await h.request({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: PLAIN_META } });
    assert.equal(list.result.tools[0]._meta, undefined);
    const resources = await h.request({ jsonrpc: '2.0', id: 2, method: 'resources/list', params: { _meta: PLAIN_META } });
    assert.equal(resources.error.code, -32601);
  });

  it('answers a resources request with an unsupported version as such', async () => {
    const h = harness();
    const response = await h.request({
      jsonrpc: '2.0', id: 1, method: 'resources/list',
      params: { _meta: { ...UI_META, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } },
    });
    assert.equal(response.error.code, -32022);
  });
});

describe('MCP Apps, a server without panels', () => {
  it('offers a client with the extension tools only, with a public tool list', async () => {
    const h = mcpHarness({ tools: [TOOLS[1]] });
    const discover = await h.request({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: UI_META } });
    assert.deepEqual(discover.result.capabilities, { tools: {} });
    assert.equal(discover.result.cacheScope, 'public');
    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: UI_META } });
    assert.equal(list.result.cacheScope, 'public');
    const resources = await h.request({ jsonrpc: '2.0', id: 3, method: 'resources/list', params: { _meta: UI_META } });
    assert.equal(resources.error.code, -32601);
  });
});

describe('MCP Apps configuration', () => {
  const base = { name: 'x', version: '1', input: new PassThrough(), output: new PassThrough() };

  it('refuses a tool that links to a panel the server does not have', () => {
    assert.throws(() => createStdioServer({ ...base, tools: [TOOLS[0]] }), /ui:\/\/test\/panel, which is not among the resources/);
  });

  it('refuses a link or a resource that is not a ui:// URI, and duplicate resources', () => {
    assert.throws(() => createStdioServer({ ...base, tools: [{ ...TOOLS[0], ui: { resourceUri: 'https://example.com/' } }] }), /ui:\/\/ URI/);
    assert.throws(() => createStdioServer({ ...base, tools: [], resources: [{ ...RESOURCES[0], uri: 'file:///etc/passwd' }] }), /Invalid resource URI/);
    assert.throws(() => createStdioServer({ ...base, tools: [], resources: [RESOURCES[0], RESOURCES[0]] }), /Duplicate resource URI/);
  });

  it('checks what a ToolOutput holds', () => {
    assert.throws(() => new ToolOutput(/** @type {any} */ ({ text: 1, structured: {} })), /string "text"/);
    assert.throws(() => new ToolOutput(/** @type {any} */ ({ text: '', structured: [] })), /plain object/);
    const output = ToolOutput.of({ a: 1 });
    assert.equal(output.text, '{"a":1}');
    assert.deepEqual(output.structured, { a: 1 });
  });
});

describe('the structured hook of a tool', () => {
  /** @param {(value: any) => Promise<any>} structured */
  const tools = (structured) => [{ ...TOOLS[1], ui: { resourceUri: 'ui://test/panel' }, structured }];

  it('is called only for a client with the extension, and keeps the text', async () => {
    let calls = 0;
    const h = mcpHarness({ tools: tools(async (value) => { calls += 1; return { ...value, extra: 1 }; }), resources: RESOURCES });
    const plain = await h.request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { _meta: PLAIN_META, name: 'plain', arguments: {} } });
    assert.equal(plain.result.structuredContent, undefined);
    assert.equal(calls, 0);
    const ui = await h.request({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { _meta: UI_META, name: 'plain', arguments: {} } });
    assert.deepEqual(ui.result.structuredContent, { plain: true, extra: 1 });
    assert.equal(ui.result.content[0].text, '{"plain":true}');
  });

  it('leaves the structured result out when it fails', async () => {
    const h = mcpHarness({ tools: tools(async () => { throw new Error('no run'); }), resources: RESOURCES });
    const ui = await h.request({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { _meta: UI_META, name: 'plain', arguments: {} } });
    assert.deepEqual(ui.result, { resultType: 'complete', content: [{ type: 'text', text: '{"plain":true}' }], _meta: ui.result._meta });
  });
});
