// A stand-in for an MCP Apps host and the frame it gives a panel: a small
// document (elements, text, attributes, events; no HTML parsing at all, and
// innerHTML refuses to be used) and a host that speaks the panel protocol over
// postMessage, as Claude Desktop does. The panel script runs against it
// unchanged.

import { auditPanelApp } from '../../plugin/server/src/ui/audit-panel-app.js';
import { MODULES, SEVERITIES, VERSION } from '../../plugin/server/src/config.js';
import { MODULE_LABELS, SEVERITY_LABELS } from '../../plugin/server/src/report/copy.js';

export class FakeElement {
  /** @param {string} tagName */
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    /** @type {FakeElement[]} */
    this.children = [];
    /** @type {Map<string, string>} */
    this.attributes = new Map();
    this.ownText = '';
    this.className = '';
    this.value = '';
    /** @type {Record<string, ((event: any) => void)[]>} */
    this.listeners = {};
    /** @type {Record<string, string>} */
    this.styleProps = {};
    this.style = { setProperty: (/** @type {string} */ name, /** @type {string} */ value) => { this.styleProps[name] = value; } };
    this.focused = false;
    this.selected = false;
    /** @type {FakeElement|null} */
    this.parent = null;
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this.children = [];
    this.ownText = String(value);
  }

  set innerHTML(_value) {
    throw new Error('The panel must not set innerHTML.');
  }

  get innerHTML() {
    throw new Error('The panel must not read innerHTML.');
  }

  /** @param {string} _position @param {string} _html */
  insertAdjacentHTML(_position, _html) {
    throw new Error('The panel must not insert HTML.');
  }

  /** @param {string} name @param {string} value */
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  /** @param {string} name */
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  /** @param {FakeElement} child */
  appendChild(child) {
    if (!(child instanceof FakeElement)) throw new TypeError('appendChild takes an element');
    child.parent = this;
    this.children.push(child);
    return child;
  }

  /** @param {...FakeElement} children */
  replaceChildren(...children) {
    this.ownText = '';
    this.children = [];
    for (const child of children) this.appendChild(child);
  }

  /** @param {string} type @param {(event: any) => void} handler */
  addEventListener(type, handler) {
    (this.listeners[type] ??= []).push(handler);
  }

  /** Fire an event here and bubble it up, as the DOM does. @param {string} type @param {any} [event] */
  dispatch(type, event = {}) {
    const fired = { target: this, ...event };
    for (let node = /** @type {FakeElement|null} */ (this); node; node = node.parent) {
      for (const handler of node.listeners[type] ?? []) handler(fired);
    }
  }

  focus() {
    this.focused = true;
  }

  select() {
    this.selected = true;
  }

  /** A height that grows with the content, so size reports can be tested. */
  getBoundingClientRect() {
    return { height: 10 * this.all().length, width: 600 };
  }

  /** This element and every element below it. @returns {FakeElement[]} */
  all() {
    return [this, ...this.children.flatMap((child) => child.all())];
  }
}

/**
 * Run the panel in a stand-in frame with a host that answers it.
 * @param {{hostCapabilities?: object, hostContext?: object, tools?: Record<string, (args: any) => any>, clipboard?: boolean}} [options]
 *   `tools` answers the panel's tools/call requests: a function's value (or the value of its promise) is the tool result (CallToolResult).
 */
export function startPanel(options = {}) {
  const html = new FakeElement('html');
  const body = html.appendChild(new FakeElement('body'));
  const app = body.appendChild(new FakeElement('div'));
  app.setAttribute('id', 'app');
  const doc = {
    documentElement: html,
    body,
    /** @param {string} tag */
    createElement: (tag) => new FakeElement(tag),
    /** @param {string} id */
    getElementById: (id) => (id === 'app' ? app : null),
  };
  /** Every message the panel sent, in order. @type {any[]} */
  const sent = [];
  /** @type {((event: any) => void)[]} */
  const listeners = [];
  /** @type {string[]} */
  const copied = [];
  const hostCapabilities = options.hostCapabilities ?? { openLinks: {}, message: { text: {} }, serverTools: {} };
  const hostContext = options.hostContext ?? { theme: 'light', displayMode: 'inline', locale: 'en-US' };
  const parent = {
    /** @param {any} message @param {string} origin */
    postMessage(message, origin) {
      if (origin !== '*') throw new Error('unexpected target origin');
      const copy = structuredClone(message);
      sent.push(copy);
      queueMicrotask(() => answer(copy));
    },
  };
  const win = {
    document: doc,
    parent,
    URL,
    navigator: {
      clipboard: {
        /** @param {string} text */
        writeText: async (text) => {
          if (options.clipboard === false) throw new Error('not allowed');
          copied.push(text);
        },
      },
    },
    /** @param {string} type @param {(event: any) => void} handler */
    addEventListener(type, handler) {
      if (type === 'message') listeners.push(handler);
    },
  };

  /** Deliver a message from the host (or from elsewhere, with another source). @param {any} data @param {any} [source] */
  function deliver(data, source = parent) {
    for (const handler of listeners) handler({ source, data: structuredClone(data) });
  }

  /** The host's side: answer the panel's requests. @param {any} message */
  function answer(message) {
    if (message.id === undefined || typeof message.method !== 'string') return;
    /** @param {any} result */
    const reply = (result) => deliver({ jsonrpc: '2.0', id: message.id, result });
    if (message.method === 'ui/initialize') {
      reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'Test host', version: '1' }, hostCapabilities, hostContext });
    } else if (message.method === 'tools/call') {
      const tool = options.tools?.[message.params.name];
      if (!tool) deliver({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'no such tool here' } });
      else void Promise.resolve(tool(message.params.arguments)).then(reply);
    } else if (message.method === 'ui/message' || message.method === 'ui/open-link') {
      reply({});
    }
  }

  auditPanelApp(win, {
    version: VERSION,
    modules: [...MODULES],
    moduleLabels: { ...MODULE_LABELS },
    severities: [...SEVERITIES],
    severityLabels: { ...SEVERITY_LABELS },
  });

  /** Let the panel and the host exchange what they have queued. */
  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  };

  /** @param {string} text @returns {FakeElement[]} */
  const findByText = (text) => html.all().filter((node) => node.ownText === text);

  /** @param {string} text */
  async function click(text) {
    const [node] = findByText(text);
    if (!node) throw new Error(`Nothing reads "${text}". Shown: ${app.textContent.slice(0, 500)}`);
    node.dispatch('click');
    await settle();
  }

  return { win, html, body, app, sent, copied, deliver, settle, click, findByText, parent };
}

/**
 * A tool result as a host passes it on.
 * @param {Record<string, unknown>} data
 * @param {{structured?: boolean}} [options]
 */
export function toolResult(data, options = {}) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    ...(options.structured === false ? {} : { structuredContent: data }),
  };
}
