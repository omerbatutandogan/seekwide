// The tools an MCP server offers: their definitions, checked once, and how a
// call is validated and answered.

import { log } from '../log.js';
import { ERROR, RpcError, supportsToolTitle } from './protocol.js';
import { assertSupportedSchema, isPlainObject, validate } from './schema.js';

/** @import { Client } from './protocol.js' */
/** @import { JsonSchema } from './schema.js' */

/**
 * @typedef {Object} ToolDef
 * @property {string} name
 * @property {string} title
 * @property {string} description
 * @property {JsonSchema & {type: 'object'}} inputSchema
 * @property {(args: Record<string, any>, context: ToolContext) => Promise<unknown>} handler
 *   Its value is sent as one text block of compact JSON; a `ToolOutput` sets the text and the structured
 *   result itself.
 * @property {{resourceUri: string}} [ui]  The MCP Apps panel that shows this tool's results. Listed as
 *   `_meta.ui.resourceUri` only to a client that declared the MCP Apps extension.
 * @property {(value: Record<string, unknown>, args: Record<string, any>) => Promise<Record<string, unknown>>} [structured]
 *   The structured result for a client that declared the MCP Apps extension, built from the handler's plain
 *   value after it returned; the text stays the value's compact JSON. Called for no other client. When it
 *   fails, the result goes out without `structuredContent` and the failure is logged.
 */

/**
 * What a handler gets besides its arguments.
 * @typedef {Object} ToolContext
 * @property {AbortSignal} signal  Fires when the client cancels the call (`notifications/cancelled`). A handler
 *   that sends requests stops sending them, and saves nothing, once it fires.
 */

/**
 * An error a tool handler throws on purpose. Its message reaches the client
 * unchanged, so it must say what was wrong and what to do next.
 */
export class ToolError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'ToolError';
  }
}

/**
 * What a handler returns when the client that shows panels should also get a
 * structured result. `text` is the text block every client gets, so a tool that
 * returns one keeps its text as it was: `JSON.stringify` of its value.
 * `structured` is sent as `structuredContent`, and only to a client that
 * declared the MCP Apps extension: a client without it may hand
 * `structuredContent` to the model in place of the text.
 */
export class ToolOutput {
  /** @param {{text: string, structured: Record<string, unknown>}} output */
  constructor({ text, structured }) {
    if (typeof text !== 'string') throw new TypeError('ToolOutput needs a string "text".');
    if (!isPlainObject(structured)) throw new TypeError('ToolOutput needs a plain object "structured".');
    this.text = text;
    this.structured = structured;
  }

  /**
   * The usual case: the text is the compact JSON of the value, as for any other
   * handler, and the structured result is the value itself.
   * @param {Record<string, unknown>} value
   */
  static of(value) {
    return new ToolOutput({ text: JSON.stringify(value), structured: value });
  }
}

const GENERIC_TOOL_ERROR =
  'The tool failed because of an internal error. The details were written to the server log. Try again; if it keeps failing, report the problem.';

/** @param {string} text */
function toolErrorResult(text) {
  return { content: [{ type: 'text', text }], isError: true };
}

/**
 * The tool registry of one server.
 *
 * Guarantees: every definition is checked before the server starts (name,
 * handler, a supported `inputSchema` of type object, no duplicate names);
 * `call` validates the arguments against the tool's `inputSchema` before the
 * handler runs, passes the call's AbortSignal to it, sends a `ToolError`'s
 * message unchanged and replaces any other exception with a generic message,
 * logging the detail; an exception after the call was cancelled is not logged
 * as a fault (the client gets no answer for a cancelled call).
 *
 * @param {ToolDef[]} tools
 * @throws {TypeError} when a tool definition is invalid or uses an unsupported schema keyword.
 */
export function createToolRegistry(tools) {
  /** @type {Map<string, ToolDef>} */
  const toolMap = new Map();
  for (const tool of tools) {
    if (typeof tool.name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(tool.name)) {
      throw new TypeError(`Invalid tool name ${JSON.stringify(tool.name)}`);
    }
    if (toolMap.has(tool.name)) throw new TypeError(`Duplicate tool name ${tool.name}`);
    if (typeof tool.handler !== 'function') throw new TypeError(`Tool ${tool.name} has no handler`);
    assertSupportedSchema(tool.inputSchema, `${tool.name}.inputSchema`);
    if (tool.inputSchema.type !== 'object') throw new TypeError(`${tool.name}.inputSchema must have type "object"`);
    if (tool.structured !== undefined && typeof tool.structured !== 'function') throw new TypeError(`${tool.name}.structured must be a function`);
    if (tool.ui !== undefined && (!isPlainObject(tool.ui) || typeof tool.ui.resourceUri !== 'string' || !tool.ui.resourceUri.startsWith('ui://'))) {
      throw new TypeError(`${tool.name}.ui.resourceUri must be a ui:// URI`);
    }
    toolMap.set(tool.name, tool);
  }

  /** @param {Client} client */
  function list(client) {
    return [...toolMap.values()].map((tool) => ({
      name: tool.name,
      ...(supportsToolTitle(client.era) && tool.title ? { title: tool.title } : {}),
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(client.ui && tool.ui ? { _meta: { ui: { resourceUri: tool.ui.resourceUri } } } : {}),
    }));
  }

  /** Whether the list differs between clients that show panels and clients that do not. */
  const listDependsOnClient = [...toolMap.values()].some((tool) => tool.ui !== undefined);

  /** The `ui://` URIs the tools link to. */
  const linkedResources = () => [...new Set([...toolMap.values()].flatMap((tool) => (tool.ui ? [tool.ui.resourceUri] : [])))];

  /**
   * @param {unknown} params
   * @param {Client} client  Who called; a structured result goes only to a client that shows panels.
   * @param {AbortSignal} [signal]  Fires when the client cancels the call.
   */
  async function call(params, client, signal = new AbortController().signal) {
    if (!isPlainObject(params) || typeof params.name !== 'string') {
      throw new RpcError(ERROR.INVALID_PARAMS, 'Invalid params: tools/call needs a string "name".');
    }
    const tool = toolMap.get(params.name);
    if (!tool) {
      throw new RpcError(ERROR.INVALID_PARAMS, `Unknown tool: ${params.name}. Call tools/list to see the available tools.`);
    }
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isPlainObject(args)) throw new RpcError(ERROR.INVALID_PARAMS, 'Invalid params: "arguments" must be an object.');

    const problems = validate(tool.inputSchema, args);
    if (problems.length > 0) {
      return toolErrorResult(`Invalid arguments for ${tool.name}: ${problems.join('; ')}. Fix the arguments and call ${tool.name} again.`);
    }
    try {
      const value = await tool.handler(args, { signal });
      if (value instanceof ToolOutput) {
        return { content: [{ type: 'text', text: value.text }], ...(client.ui ? { structuredContent: value.structured } : {}) };
      }
      const text = JSON.stringify(value ?? null);
      if (client.ui && tool.structured && isPlainObject(value)) {
        try {
          return { content: [{ type: 'text', text }], structuredContent: await tool.structured(value, args) };
        } catch (error) {
          log.error('structured result failed', { tool: tool.name, error: error instanceof Error ? (error.stack ?? error.message) : String(error) });
        }
      }
      return { content: [{ type: 'text', text }] };
    } catch (error) {
      if (error instanceof ToolError) return toolErrorResult(error.message);
      if (signal.aborted) {
        log.debug('tool call stopped after it was cancelled', { tool: tool.name });
        return toolErrorResult('The call was cancelled.');
      }
      log.error('tool handler failed', { tool: tool.name, error: error instanceof Error ? (error.stack ?? error.message) : String(error) });
      return toolErrorResult(GENERIC_TOOL_ERROR);
    }
  }

  return { list, call, listDependsOnClient, linkedResources };
}
