// The MCP Apps panels a server offers as resources (`ui://` URIs, MIME type
// `text/html;profile=mcp-app`). They are listed and read only by a client that
// declared the MCP Apps extension; any other client is told the methods do not
// exist, as before.

import { ERROR, RpcError, UI_MIME_TYPE } from './protocol.js';
import { isPlainObject } from './schema.js';

/**
 * @typedef {Object} ResourceDef
 * @property {string} uri          A `ui://` URI.
 * @property {string} name
 * @property {string} title
 * @property {string} description
 * @property {() => string} html    The panel: one self-contained HTML document.
 * @property {boolean} [prefersBorder]  Asks the host to draw a border around the panel.
 * @property {{clipboardWrite?: {}}} [permissions]  Sandbox permissions the panel asks for (MCP Apps `_meta.ui.permissions`).
 */

/**
 * The resource registry of one server.
 *
 * Guarantees: every definition is checked before the server starts (a `ui://`
 * URI, no duplicates, an `html` function); `read` answers an unknown URI with
 * "Resource not found" (-32002); a panel's document is built on every read, so
 * a read never returns a stale copy.
 *
 * @param {ResourceDef[]} resources
 * @throws {TypeError} when a definition is invalid.
 */
export function createResourceRegistry(resources) {
  /** @type {Map<string, ResourceDef>} */
  const byUri = new Map();
  for (const resource of resources) {
    if (typeof resource.uri !== 'string' || !/^ui:\/\/[A-Za-z0-9._~/-]{1,200}$/.test(resource.uri)) {
      throw new TypeError(`Invalid resource URI ${JSON.stringify(resource.uri)}`);
    }
    if (byUri.has(resource.uri)) throw new TypeError(`Duplicate resource URI ${resource.uri}`);
    if (typeof resource.html !== 'function') throw new TypeError(`Resource ${resource.uri} has no html function`);
    byUri.set(resource.uri, resource);
  }

  function list() {
    return [...byUri.values()].map((resource) => ({
      uri: resource.uri,
      name: resource.name,
      title: resource.title,
      description: resource.description,
      mimeType: UI_MIME_TYPE,
    }));
  }

  /** @param {unknown} params */
  function read(params) {
    if (!isPlainObject(params) || typeof params.uri !== 'string') {
      throw new RpcError(ERROR.INVALID_PARAMS, 'Invalid params: resources/read needs a string "uri".');
    }
    const resource = byUri.get(params.uri);
    if (!resource) throw new RpcError(ERROR.RESOURCE_NOT_FOUND, 'Resource not found', { uri: params.uri.slice(0, 200) });
    return {
      contents: [
        {
          uri: resource.uri,
          mimeType: UI_MIME_TYPE,
          text: resource.html(),
          // No network: the panel loads nothing, so it asks for no CSP domains.
          _meta: { ui: { prefersBorder: resource.prefersBorder ?? false, ...(resource.permissions ? { permissions: resource.permissions } : {}) } },
        },
      ],
    };
  }

  return { list, read, has: (/** @type {string} */ uri) => byUri.has(uri), size: byUri.size };
}
