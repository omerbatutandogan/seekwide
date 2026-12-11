// An MCP server on in-memory streams, and a client that sends it lines and
// reads its answers in order.

import { PassThrough } from 'node:stream';
import { createStdioServer } from '../../plugin/server/src/mcp/stdio.js';

/** @typedef {import('../../plugin/server/src/mcp/stdio.js').ToolDef} ToolDef */
/** @typedef {import('../../plugin/server/src/mcp/stdio.js').ResourceDef} ResourceDef */
/** @typedef {import('../../plugin/server/src/mcp/stdio.js').PromptDef} PromptDef */

/**
 * @param {{tools: ToolDef[], resources?: ResourceDef[], prompts?: () => PromptDef[], instructions?: string}} options
 */
export function mcpHarness({ tools, resources, prompts, instructions = 'Use the tools.' }) {
  const input = new PassThrough();
  const output = new PassThrough();
  const server = createStdioServer({ name: 'test-server', version: '9.9.9', instructions, tools, resources, prompts, input, output });
  server.start();
  /** @type {string[]} */
  const raw = [];
  /** @type {unknown[]} */
  const queue = [];
  /** @type {(() => void)[]} */
  let waiters = [];
  let buffer = '';
  output.setEncoding('utf8');
  output.on('data', (chunk) => {
    buffer += chunk;
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      raw.push(line);
      queue.push(JSON.parse(line));
      newline = buffer.indexOf('\n');
    }
    for (const wake of waiters) wake();
    waiters = [];
  });
  /** @returns {Promise<any>} */
  async function next() {
    while (queue.length === 0) {
      await new Promise((resolve) => {
        waiters.push(() => resolve(undefined));
      });
    }
    return queue.shift();
  }
  /** @param {unknown} message */
  const send = (message) => input.write(`${JSON.stringify(message)}\n`);
  /** @param {unknown} message */
  const request = async (message) => {
    send(message);
    return next();
  };
  return { input, output, server, raw, queue, next, send, request };
}
