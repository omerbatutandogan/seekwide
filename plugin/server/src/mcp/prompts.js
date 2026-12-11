// The prompts an MCP server offers (`prompts/list`, `prompts/get`). A server
// without a prompt source does not advertise the capability, and the methods
// stay unknown to its clients.

import { ERROR, RpcError, supportsToolTitle } from './protocol.js';
import { isPlainObject } from './schema.js';

/** @import { Era } from './protocol.js' */

/**
 * @typedef {Object} PromptDef
 * @property {string} name
 * @property {string} title
 * @property {string} description
 * @property {{name: string, description: string, required: boolean}[]} arguments
 * @property {(args: Record<string, string>) => string} get  The text of the prompt's one user message.
 */

/** The longest argument value accepted, in characters. */
const MAX_ARGUMENT_CHARS = 10_000;

/**
 * The prompt registry of one server.
 *
 * Guarantees: `source` is called on every request, so the prompts follow the
 * files they are built from; `get` accepts only string arguments the prompt
 * declares, of at most 10,000 characters, and answers an unknown prompt with
 * -32602.
 *
 * @param {(() => PromptDef[]) | null} source  Null when the server offers no prompts.
 */
export function createPromptRegistry(source) {
  /** @param {Era} era */
  function list(era) {
    return (source?.() ?? []).map((prompt) => ({
      name: prompt.name,
      ...(supportsToolTitle(era) ? { title: prompt.title } : {}),
      description: prompt.description,
      arguments: prompt.arguments,
    }));
  }

  /** @param {unknown} params */
  function get(params) {
    if (!isPlainObject(params) || typeof params.name !== 'string') {
      throw new RpcError(ERROR.INVALID_PARAMS, 'Invalid params: prompts/get needs a string "name".');
    }
    const prompt = (source?.() ?? []).find((entry) => entry.name === params.name);
    if (!prompt) throw new RpcError(ERROR.INVALID_PARAMS, `Unknown prompt: ${params.name.slice(0, 100)}. Call prompts/list to see the available prompts.`);
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isPlainObject(args)) throw new RpcError(ERROR.INVALID_PARAMS, 'Invalid params: "arguments" must be an object.');
    /** @type {Record<string, string>} */
    const values = {};
    for (const [name, value] of Object.entries(args)) {
      if (!prompt.arguments.some((argument) => argument.name === name)) {
        throw new RpcError(ERROR.INVALID_PARAMS, `Invalid params: ${prompt.name} has no argument ${name.slice(0, 100)}.`);
      }
      if (typeof value !== 'string' || value.length > MAX_ARGUMENT_CHARS) {
        throw new RpcError(ERROR.INVALID_PARAMS, `Invalid params: ${name.slice(0, 100)} must be a string of at most ${MAX_ARGUMENT_CHARS} characters.`);
      }
      values[name] = value;
    }
    return {
      description: prompt.description,
      messages: [{ role: 'user', content: { type: 'text', text: prompt.get(values) } }],
    };
  }

  return { list, get, enabled: source !== null };
}
