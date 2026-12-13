// The script of the audit panel (`ui://seekwide/audit`), an MCP Apps view that
// a client such as Claude Desktop renders in a sandboxed frame next to the
// result of audit_run, findings_query or runs_compare.
//
// `auditPanelApp` runs in the frame, not in the server: audit-panel.js writes
// its source into the panel's document, so it may use nothing from outside its
// own body (no imports, no closures over module scope). It is exported so the
// tests can run it against a stand-in host and document.
//
// The bridge is written by hand (MCP Apps protocol 2026-01-26): `ui/initialize`,
// `ui/notifications/initialized`, the tool-input, tool-result,
// tool-cancelled and host-context-changed notifications, `tools/call`,
// `ui/message`, `ui/open-link` and `ui/notifications/size-changed`.
//
// Security: every string from a tool result can come from the audited site.
// It reaches the document only as `textContent` (and the `value` of a
// read-only field); no HTML is ever parsed. Links are opened through the host,
// and only when they are http or https. A message proposed to the user
// (`ui/message`) is built from the run id and check id, checked against their
// patterns, a number and the finding's address when it is a plain http(s)
// address (`PLAIN_URL`); never from a finding's title or a page's text.

/**
 * @param {any} win  The frame's window.
 * @param {{version: string, modules: string[], moduleLabels: Record<string, string>, severities: string[], severityLabels: Record<string, string>}} config
 */
export function auditPanelApp(win, config) {
  const doc = win.document;
  const PROTOCOL_VERSION = '2026-01-26';
  const PAGE_SIZE = 25;
  const RUN_ID = /^[0-9A-Za-z._-]{1,128}$/;
  const CHECK_ID = /^[a-z]+(\.[a-z0-9_]+){2,3}$/;
  const CSS_NAME = /^--[a-z0-9-]{1,64}$/;
  // A page address for a message: http or https, at most 200 characters of those an address is written with; no
  // space, quote, backtick or angle bracket, so it cannot carry a sentence.
  const PLAIN_URL = /^https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]{1,192}$/;
  // How runs_compare's error starts when the run is the oldest one saved (loadBaseRun in tools/common.js).
  const NO_OLDER_RUN = /^No saved run is older than /;
  /** @type {Record<string, string>} */
  const CONFIDENCE_LABELS = { confirmed: 'confirmed (measured)', likely: 'likely (not certain: worth checking by hand)' };

  /** @type {Map<number, {resolve: (value: any) => void, reject: (error: Error) => void}>} */
  const waiting = new Map();
  let nextId = 1;
  let lastHeight = -1;
  /** The read-only field that shows the report's path, once rendered. @type {any} */
  let pathField = null;

  const ORDERS = ['stored', 'priority', 'quick_wins'];
  /** Thrown when an answer arrives for a run that is no longer shown. */
  const STALE = new Error('stale');

  /** "1 page", "3 pages", "? pages". @param {unknown} n @param {string} noun */
  function count(n, noun) {
    return typeof n === 'number' ? `${n} ${noun}${n === 1 ? '' : 's'}` : `? ${noun}s`;
  }

  const state = {
    /** @type {any} */ hostCapabilities: {},
    /** @type {any} */ toolArgs: null,
    /** @type {any} */ run: null,
    view: 'overview',
    filters: { module: '', severity: '', check_id: '', url_contains: '' },
    /** @type {any} */ findings: null,
    /** @type {Record<string, any>} */ pages: {},
    /** @type {string|null} */ open: null,
    /** @type {any} */ compare: null,
    /** @type {string|null} */ error: null,
    /** @type {string|null} */ notice: null,
    busy: false,
  };

  // ---- Messages to and from the host ------------------------------------

  /** @param {any} message */
  function post(message) {
    win.parent.postMessage(message, '*');
  }

  /**
   * @param {string} method
   * @param {any} params
   * @returns {Promise<any>}
   */
  function request(method, params) {
    const id = nextId++;
    post({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
  }

  /**
   * @param {string} method
   * @param {any} params
   */
  function notify(method, params) {
    post({ jsonrpc: '2.0', method, params });
  }

  win.addEventListener('message', (/** @type {any} */ event) => {
    if (event.source !== win.parent) return;
    const message = event.data;
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') return;
    if (typeof message.method !== 'string') {
      const pending = waiting.get(message.id);
      if (!pending) return;
      waiting.delete(message.id);
      if (message.error) pending.reject(new Error(String(message.error.message ?? 'The host refused the request.')));
      else pending.resolve(message.result ?? {});
      return;
    }
    if (message.id !== undefined && message.id !== null) {
      // Requests from the host: only teardown and ping are expected.
      if (message.method === 'ui/resource-teardown' || message.method === 'ping') {
        post({ jsonrpc: '2.0', id: message.id, result: {} });
      } else {
        post({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } });
      }
      return;
    }
    onNotification(message.method, message.params ?? {});
  });

  /**
   * @param {string} method
   * @param {any} params
   */
  function onNotification(method, params) {
    if (method === 'ui/notifications/tool-input') {
      state.toolArgs = params && typeof params.arguments === 'object' && params.arguments !== null ? params.arguments : {};
      render();
    } else if (method === 'ui/notifications/tool-result') {
      onToolResult(params);
    } else if (method === 'ui/notifications/tool-cancelled') {
      state.error = 'The tool call was cancelled.';
      render();
    } else if (method === 'ui/notifications/host-context-changed') {
      applyHostContext(params);
      render();
    }
  }

  /**
   * The data of a tool result: its structured content, or the JSON of its text.
   * @param {any} result
   */
  function resultData(result) {
    if (result && typeof result.structuredContent === 'object' && result.structuredContent !== null) return result.structuredContent;
    const text = result && Array.isArray(result.content) && result.content[0] && result.content[0].type === 'text' ? result.content[0].text : null;
    if (typeof text !== 'string') return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  /** @param {any} result */
  function errorText(result) {
    const first = result && Array.isArray(result.content) ? result.content[0] : null;
    return first && typeof first.text === 'string' ? first.text : 'The tool failed.';
  }

  /**
   * Call one of the server's tools through the host.
   * @param {string} name
   * @param {Record<string, unknown>} args
   */
  async function callTool(name, args) {
    const result = await request('tools/call', { name, arguments: args });
    if (result && result.isError) throw new Error(errorText(result));
    const data = resultData(result);
    if (data === null) throw new Error(`${name} returned nothing the panel can read.`);
    return data;
  }

  /** @param {any} result */
  function onToolResult(result) {
    state.error = null;
    if (result && result.isError) {
      state.error = errorText(result);
      render();
      return;
    }
    const data = resultData(result);
    const panel = data && typeof data.panel === 'object' && data.panel !== null ? data.panel : null;
    if (!panel || typeof panel.run !== 'object' || panel.run === null) {
      state.error = 'This result has nothing the panel can show.';
      render();
      return;
    }
    if (!state.run || state.run.run_id !== panel.run.run_id) {
      // Another run: nothing loaded for the previous one may stay on screen.
      state.findings = null;
      state.compare = null;
      state.pages = {};
      state.open = null;
      state.filters = { module: '', severity: '', check_id: '', url_contains: '' };
    }
    state.run = panel.run;
    // Without tool-input (optional for a host) the call's filters, order and
    // offset are unknown, so the list is shown as the call returned it.
    const known = state.toolArgs !== null;
    const args = state.toolArgs ?? {};
    if (panel.view === 'findings') {
      state.view = 'findings';
      state.filters = {
        module: config.modules.includes(args.module) ? args.module : '',
        severity: config.severities.includes(args.severity) ? args.severity : '',
        check_id: typeof args.check_id === 'string' ? args.check_id : '',
        url_contains: typeof args.url_contains === 'string' ? args.url_contains : '',
      };
      state.findings = {
        items: Array.isArray(data.findings) ? data.findings : [],
        total: Number(data.total) || 0,
        next: Number.isInteger(data.next_offset) ? data.next_offset : null,
        order: ORDERS.includes(args.order) ? args.order : 'stored',
        asCalled: !known,
      };
    } else if (panel.view === 'compare') {
      state.view = 'changes';
      state.compare = { data };
    } else {
      state.view = 'overview';
    }
    render();
  }

  // ---- Host context: theme, the host's style variables -------------------

  /** @param {any} context */
  function applyHostContext(context) {
    if (!context || typeof context !== 'object') return;
    const root = doc.documentElement;
    if (context.theme === 'dark' || context.theme === 'light') root.setAttribute('data-theme', context.theme);
    const variables = context.styles && typeof context.styles.variables === 'object' ? context.styles.variables : null;
    if (variables) {
      for (const name of Object.keys(variables)) {
        const value = variables[name];
        if (CSS_NAME.test(name) && typeof value === 'string' && value.length <= 500) root.style.setProperty(name, value);
      }
    }
  }

  // ---- Actions ----------------------------------------------------------

  /** Open an http or https URL through the host; anything else is refused. @param {unknown} url */
  function openLink(url) {
    if (typeof url !== 'string' || !state.hostCapabilities.openLinks) return;
    let parsed;
    try {
      parsed = new win.URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    request('ui/open-link', { url: parsed.href }).catch(() => {});
  }

  /**
   * Propose a message to the user's chat. The host puts it in the message box;
   * the user decides whether to send it.
   * @param {string} text
   */
  async function proposeMessage(text) {
    try {
      const result = await request('ui/message', { role: 'user', content: [{ type: 'text', text }] });
      state.notice = result && result.isError ? 'The host did not take the message.' : 'The message is in your chat box. Send it to ask the assistant.';
    } catch (error) {
      state.notice = `The host did not take the message: ${error instanceof Error ? error.message : String(error)}`;
    }
    render();
  }

  /** The base arguments of every call about the shown run. */
  function runArgs() {
    /** @type {Record<string, unknown>} */
    const args = { run_id: state.run.run_id };
    if (typeof state.run.project_dir === 'string') args.project_dir = state.run.project_dir;
    return args;
  }

  /**
   * The documentation a finding's check rests on, from the server's own checks, never from the saved run.
   * @param {Record<string, any>} finding
   */
  function docRef(finding) {
    const refs = state.run && state.run.doc_refs;
    const ref = refs && typeof refs === 'object' && Object.hasOwn(refs, String(finding.check_id)) ? refs[String(finding.check_id)] : null;
    return typeof ref === 'string' ? ref : null;
  }

  /** The run shown now, to tell whether an answer that arrives later is still about it. */
  function shownRun() {
    return state.run ? state.run.run_id : null;
  }

  /** @param {boolean} more  Append the next page instead of starting over. */
  async function loadFindings(more) {
    const runId = shownRun();
    state.busy = true;
    render();
    try {
      // The next page continues the shown list in its own order from the offset
      // the server gave; a list whose call is unknown starts over in priority order.
      const list = state.findings;
      const append = more && list !== null && !list.asCalled && list.next !== null;
      const order = append ? list.order : 'priority';
      /** @type {Record<string, unknown>} */
      const args = { ...runArgs(), order, limit: PAGE_SIZE, offset: append ? list.next : 0 };
      for (const key of /** @type {const} */ (['module', 'severity', 'check_id', 'url_contains'])) {
        if (state.filters[key]) args[key] = state.filters[key];
      }
      const data = await callTool('findings_query', args);
      if (shownRun() !== runId) throw STALE;
      const items = Array.isArray(data.findings) ? data.findings : [];
      state.findings = {
        items: append ? [...list.items, ...items] : items,
        total: Number(data.total) || 0,
        next: Number.isInteger(data.next_offset) ? data.next_offset : null,
        order,
        asCalled: false,
      };
      state.error = null;
    } catch (error) {
      if (error !== STALE) state.error = error instanceof Error ? error.message : String(error);
    }
    state.busy = false;
    render();
  }

  async function loadCompare() {
    const runId = shownRun();
    state.busy = true;
    render();
    try {
      const data = await callTool('runs_compare', runArgs());
      if (shownRun() === runId) state.compare = { data };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (shownRun() === runId) {
        state.compare = { error: NO_OLDER_RUN.test(message) ? 'This is the first audit saved here. After the next one, this tab shows what changed.' : message };
      }
    }
    state.busy = false;
    render();
  }

  /** @param {any} finding */
  async function loadPage(finding) {
    if (typeof state.run.job_id !== 'string' || typeof finding.url !== 'string') return;
    const runId = shownRun();
    const pages = state.pages;
    pages[finding.id] = { loading: true };
    render();
    // An answer for a run no longer shown goes into that run's map, which is gone.
    try {
      pages[finding.id] = { data: await callTool('page_get', { job_id: state.run.job_id, url: finding.url }) };
    } catch (error) {
      pages[finding.id] = { error: error instanceof Error ? error.message : String(error) };
    }
    if (shownRun() !== runId) return;
    render();
  }

  /**
   * Where a finding stands among the findings of its check, in the run's
   * stored order: the offset that findings_query with that check id gives it.
   * @param {any} finding
   * @returns {Promise<number|null>}
   */
  async function findingIndex(finding) {
    for (let offset = 0; offset < 2000; offset += 200) {
      const data = await callTool('findings_query', { ...runArgs(), check_id: finding.check_id, limit: 200, offset });
      const items = Array.isArray(data.findings) ? data.findings : [];
      const at = items.findIndex((/** @type {any} */ item) => item.id === finding.id);
      if (at !== -1) return offset + at;
      if (!Number.isInteger(data.next_offset)) return null;
    }
    return null;
  }

  /**
   * The project folder for a proposed message: outside Claude Code the tools need it, and the
   * model may not remember it. It comes from the server's own summary; anything odd is left out.
   */
  function folderArg() {
    const dir = state.run && state.run.project_dir;
    return typeof dir === 'string' && dir.length <= 1024 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}"`]/u.test(dir) ? `, project_dir ${JSON.stringify(dir)}` : '';
  }

  /** @param {any} finding */
  async function askAbout(finding) {
    const runId = String(state.run.run_id);
    const checkId = String(finding.check_id);
    if (!RUN_ID.test(runId) || !CHECK_ID.test(checkId)) return;
    let index = null;
    try {
      index = await findingIndex(finding);
    } catch (error) {
      state.notice = error instanceof Error ? error.message : String(error);
    }
    if (!Number.isInteger(index)) {
      render();
      return;
    }
    // The run file's title is not used: a planted file could write anything there (review of 2026-12-13).
    const url = typeof finding.url === 'string' && PLAIN_URL.test(finding.url) ? ` on \`${finding.url}\`` : '';
    await proposeMessage(
      `Explain this finding in plain words: \`${checkId}\`${url}. It is finding ${index} of check ${checkId} in Seekwide run ${runId}. ` +
        `Read it with findings_query (run_id "${runId}"${folderArg()}, check_id "${checkId}", offset ${index}, limit 1).`,
    );
  }

  function askForReport() {
    const runId = String(state.run.run_id);
    if (!RUN_ID.test(runId)) return;
    void proposeMessage(`Write the Seekwide report for run ${runId} with report_render${folderArg() === '' ? '' : ` (${folderArg().slice(2)})`}.`);
  }

  /**
   * Copy the report's path; where the host does not allow it, select the path
   * so the user can copy it.
   * @param {string} path
   */
  async function copyPath(path) {
    let copied = true;
    try {
      await win.navigator.clipboard.writeText(path);
      state.notice = 'Path copied.';
    } catch {
      copied = false;
      state.notice = 'Copying was not allowed here. The path is selected: press Ctrl+C or ⌘C.';
    }
    render();
    if (!copied && pathField) {
      pathField.focus();
      pathField.select();
    }
  }

  // ---- Rendering --------------------------------------------------------

  /**
   * Build an element. Text goes in through textContent only.
   * @param {string} tag
   * @param {{class?: string, text?: unknown, attrs?: Record<string, string>, on?: Record<string, (event: any) => void>}} [props]
   * @param {any[]} [children]
   */
  function el(tag, props = {}, children = []) {
    const node = doc.createElement(tag);
    if (props.class) node.className = props.class;
    if (props.text !== undefined && props.text !== null) node.textContent = String(props.text);
    for (const [name, value] of Object.entries(props.attrs ?? {})) node.setAttribute(name, value);
    for (const [type, handler] of Object.entries(props.on ?? {})) node.addEventListener(type, handler);
    for (const child of children) if (child) node.appendChild(child);
    return node;
  }

  /**
   * @param {string} label
   * @param {() => void} onClick
   * @param {string} [cls]
   */
  function button(label, onClick, cls = 'btn') {
    return el('button', { class: cls, text: label, attrs: { type: 'button' }, on: { click: onClick } });
  }

  /** @param {unknown} severity */
  function severityTag(severity) {
    const key = config.severities.includes(String(severity)) ? String(severity) : 'info';
    return el('span', { class: `sev sev-${key}`, text: config.severityLabels[key] ?? key });
  }

  /** @param {string} key */
  const moduleLabel = (key) => config.moduleLabels[key] ?? key;

  /** A value from evidence, as text. @param {unknown} value */
  function plain(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return JSON.stringify(value);
  }

  function header() {
    const run = state.run;
    const crawl = run.crawl ?? {};
    return el('header', { class: 'head' }, [
      el('div', { class: 'site u', text: run.start_url }),
      el('div', { class: 'meta', text: `Run ${run.run_id} · ${count(crawl.pages_crawled, 'page')} crawled${crawl.truncated ? ` (stopped at ${crawl.max_pages})` : ''} · ${count(run.findings_total ?? 0, 'finding')}` }),
    ]);
  }

  function tabs() {
    /** @type {[string, string][]} */
    const items = [['overview', 'Scores'], ['findings', `Findings (${state.run.findings_total ?? 0})`], ['changes', 'Changes']];
    return el('nav', { class: 'tabs', attrs: { role: 'tablist' } }, items.map(([view, label]) =>
      el('button', {
        class: view === state.view ? 'tab on' : 'tab',
        text: label,
        attrs: { type: 'button', role: 'tab', 'aria-selected': String(view === state.view) },
        on: { click: () => selectView(view) },
      }),
    ));
  }

  /** @param {string} view */
  function selectView(view) {
    state.view = view;
    state.notice = null;
    if (view === 'findings' && state.findings === null) void loadFindings(false);
    else if (view === 'changes' && state.compare === null) void loadCompare();
    else render();
  }

  function overview() {
    const modules = state.run.modules ?? {};
    const tiles = Object.keys(modules).map((key) => {
      const module = modules[key] ?? {};
      const count = module.count && typeof module.count === 'object' ? module.count : null;
      const value = typeof module.score === 'number' ? String(module.score) : count ? `${count.passed} of ${count.of}` : '—';
      const coverage = typeof module.coverage === 'number' ? Math.round(module.coverage * 100) : null;
      return el('div', { class: 'tile' }, [
        el('div', { class: 'tname', text: moduleLabel(key) }),
        el('div', { class: typeof module.score === 'number' ? 'score' : 'score none', text: value }),
        coverage === null ? null : el('div', { class: 'cov', attrs: { title: `${module.checks_run ?? '?'} of ${module.checks_total ?? '?'} checks ran` } }, [
          el('div', { class: 'bar' }, [el('div', { class: 'fill', attrs: { style: `width:${coverage}%` } })]),
          el('span', { text: `${coverage}% of checks ran` }),
        ]),
        module.note ? el('div', { class: 'note', text: module.note }) : null,
      ]);
    });
    const bySeverity = state.run.by_severity ?? {};
    const chips = config.severities.map((severity) =>
      el('button', {
        class: 'chip',
        attrs: { type: 'button' },
        on: { click: () => { state.filters = { module: '', severity, check_id: '', url_contains: '' }; state.view = 'findings'; void loadFindings(false); } },
      }, [severityTag(severity), el('span', { text: String(bySeverity[severity] ?? 0) })]),
    );
    return el('section', {}, [
      el('div', { class: 'tiles' }, tiles),
      el('h3', { text: 'Findings by severity' }),
      el('div', { class: 'chips' }, chips),
      el('p', { class: 'mut', text: 'Scores come from scripted checks only. A count is given where the module does not score.' }),
    ]);
  }

  /** @param {string} name @param {string[]} values @param {string} current @param {(value: string) => string} label */
  function select(name, values, current, label) {
    const node = el('select', { attrs: { 'aria-label': name }, on: { change: (event) => setFilter(name, event.target.value) } }, [
      el('option', { text: `Every ${name}`, attrs: { value: '' } }),
      ...values.map((value) => el('option', { text: label(value), attrs: value === current ? { value, selected: '' } : { value } })),
    ]);
    node.value = current;
    return node;
  }

  /** @param {string} name @param {string} value */
  function setFilter(name, value) {
    if (name === 'module') state.filters.module = config.modules.includes(value) ? value : '';
    if (name === 'severity') state.filters.severity = config.severities.includes(value) ? value : '';
    state.open = null;
    void loadFindings(false);
  }

  function findingsView() {
    const filters = el('div', { class: 'filters' }, [
      select('module', config.modules, state.filters.module, moduleLabel),
      select('severity', config.severities, state.filters.severity, (value) => config.severityLabels[value] ?? value),
      ...(['check_id', 'url_contains'].filter((key) => /** @type {any} */ (state.filters)[key]).map((key) =>
        el('span', { class: 'chip' }, [
          el('span', { class: 'u', text: `${key === 'check_id' ? 'check' : 'URL contains'}: ${/** @type {any} */ (state.filters)[key]}` }),
          button('Clear', () => { /** @type {any} */ (state.filters)[key] = ''; void loadFindings(false); }, 'link'),
        ]))),
    ]);
    const list = state.findings;
    if (list === null) return el('section', {}, [filters, el('p', { class: 'mut', text: 'Loading findings…' })]);
    const rows = list.items.map((/** @type {any} */ finding) => findingRow(finding));
    return el('section', {}, [
      filters,
      el('p', { class: 'mut', text: `${count(list.total, 'finding')}${list.total > list.items.length ? `, ${list.items.length} shown` : ''}.` }),
      list.asCalled ? el('p', { class: 'mut', text: `Listed as the assistant asked for them, with filters the panel cannot see. Pick a filter${list.next !== null ? ' or Show more' : ''} to list them here in priority order.` }) : null,
      el('div', { class: 'list' }, rows),
      list.next !== null ? button(state.busy ? 'Loading…' : 'Show more', () => void loadFindings(true)) : null,
    ]);
  }

  /** @param {any} finding */
  function findingRow(finding) {
    const open = state.open === finding.id;
    const summary = el('button', {
      class: 'row',
      attrs: { type: 'button', 'aria-expanded': String(open) },
      on: { click: () => { state.open = open ? null : finding.id; render(); } },
    }, [
      severityTag(finding.severity),
      el('span', { class: 'title', text: finding.title }),
      el('span', { class: 'url u', text: finding.url ?? 'Site-wide' }),
    ]);
    return el('div', { class: open ? 'finding open' : 'finding' }, [summary, open ? findingDetail(finding) : null]);
  }

  /** @param {any} finding */
  function findingDetail(finding) {
    const evidence = finding.evidence && typeof finding.evidence === 'object' ? finding.evidence : {};
    const observed = evidence.observed && typeof evidence.observed === 'object' && !Array.isArray(evidence.observed)
      ? Object.keys(evidence.observed).map((key) => [key, plain(evidence.observed[key])])
      : [['observed', plain(evidence.observed)]];
    /** @type {[string, string][]} */
    const facts = [
      ['Check', String(finding.check_id)],
      ['Confidence', Object.prototype.hasOwnProperty.call(CONFIDENCE_LABELS, finding.confidence) ? CONFIDENCE_LABELS[finding.confidence] : plain(finding.confidence)],
      ['URL', plain(finding.url)],
      ...(finding.selector ? [/** @type {[string, string]} */ (['Where in the page', plain(finding.selector)])] : []),
      ...(Number.isInteger(finding.line) ? [/** @type {[string, string]} */ (['Line', String(finding.line)])] : []),
      ...(/** @type {[string, string][]} */ (observed)),
      ['Expected', plain(evidence.expected)],
      ...(evidence.detail ? [/** @type {[string, string]} */ (['Detail', plain(evidence.detail)])] : []),
    ];
    const related = Array.isArray(finding.related_urls) ? finding.related_urls.slice(0, 10) : [];
    const page = state.pages[finding.id];
    const actions = [
      typeof finding.url === 'string' && typeof state.run.job_id === 'string' ? button('Page details', () => void loadPage(finding)) : null,
      typeof docRef(finding) === 'string' && state.hostCapabilities.openLinks ? button('Official documentation', () => openLink(docRef(finding))) : null,
      typeof finding.url === 'string' && state.hostCapabilities.openLinks ? button('Open the page', () => openLink(finding.url)) : null,
      state.hostCapabilities.message && CHECK_ID.test(String(finding.check_id)) ? button('Ask about this finding', () => void askAbout(finding), 'btn primary') : null,
    ];
    return el('div', { class: 'detail' }, [
      el('dl', {}, facts.flatMap(([name, value]) => [el('dt', { text: name }), el('dd', { class: 'u', text: value })])),
      related.length > 0 ? el('div', {}, [el('h4', { text: 'Related pages' }), el('ul', {}, related.map((/** @type {unknown} */ url) => el('li', { class: 'u', text: plain(url) })))]) : null,
      finding.recommendation ? el('div', {}, [el('h4', { text: 'What to do' }), el('p', { text: finding.recommendation })]) : null,
      el('div', { class: 'actions' }, actions),
      page ? pageDetail(page) : null,
    ]);
  }

  /** @param {any} page */
  function pageDetail(page) {
    if (page.loading) return el('p', { class: 'mut', text: 'Loading the page…' });
    if (page.error) return el('p', { class: 'err', text: page.error });
    const data = page.data ?? {};
    const record = data.page ?? {};
    /** @type {[string, string][]} */
    const facts = [
      ['Status', `${plain(data.status)}${data.final_status !== data.status ? ` → ${plain(data.final_status)}` : ''}`],
      ['Final URL', plain(data.final_url)],
      ['Indexable', data.indexability ? (data.indexability.indexable ? 'yes' : `no (${plain(data.indexability.reasons)})`) : '—'],
      ['Title', plain(Array.isArray(record.titles) ? record.titles[0] : null)],
      ['Description', plain(Array.isArray(record.meta_descriptions) ? record.meta_descriptions[0] : null)],
      ['Canonical', plain(Array.isArray(record.canonicals) && record.canonicals[0] ? record.canonicals[0].url : null)],
      ['Headings', Number.isInteger(data.counts && data.counts.headings) ? String(data.counts.headings) : String(Array.isArray(record.headings) ? record.headings.length : 0)],
      ['Words', plain(record.word_count)],
    ];
    return el('div', { class: 'pagebox' }, [
      el('h4', { text: 'What the crawl recorded' }),
      el('dl', {}, facts.flatMap(([name, value]) => [el('dt', { text: name }), el('dd', { class: 'u', text: value })])),
    ]);
  }

  function changesView() {
    const compare = state.compare;
    if (compare === null) return el('p', { class: 'mut', text: 'Comparing with the run before…' });
    if (compare.error) return el('p', { class: 'mut', text: compare.error });
    const data = compare.data ?? {};
    const scores = data.scores && typeof data.scores === 'object' ? data.scores : {};
    const rows = Object.keys(scores).map((key) => {
      const entry = scores[key] ?? {};
      const delta = typeof entry.delta === 'number' ? (entry.delta > 0 ? `+${entry.delta}` : String(entry.delta)) : '—';
      const counted = 'from_count' in entry || 'to_count' in entry;
      /** @param {any} score @param {any} tally */
      const shown = (score, tally) => counted
        ? (tally && Number.isInteger(tally.passed) && Number.isInteger(tally.of) ? `${tally.passed} of ${tally.of} passed` : '—')
        : plain(score);
      return el('tr', {}, [el('td', { text: moduleLabel(key) }), el('td', { text: shown(entry.from, entry.from_count) }), el('td', { text: shown(entry.to, entry.to_count) }), el('td', { class: 'num', text: delta })]);
    });
    /** @param {string} title @param {any[]} items @param {number} total */
    const list = (title, items, total) => el('div', {}, [
      el('h4', { text: `${title} (${total}${items.length < total ? `, ${items.length} shown` : ''})` }),
      items.length === 0 ? el('p', { class: 'mut', text: 'None.' }) : el('ul', {}, items.map((item) =>
        el('li', {}, [severityTag(item.severity), el('span', { text: ` ${plain(item.title)} ` }), el('span', { class: 'url u', text: plain(item.url) })]))),
    ]);
    return el('section', {}, [
      el('p', { class: 'mut', text: `Run ${plain(data.base_run_id)} → run ${plain(data.run_id)}. ${plain(data.persisting)} findings in both.` }),
      el('table', {}, [el('thead', {}, [el('tr', {}, ['Module', 'Before', 'Now', 'Change'].map((name) => el('th', { text: name })))]), el('tbody', {}, rows)]),
      list('Resolved', Array.isArray(data.resolved) ? data.resolved : [], Number(data.resolved_total) || 0),
      list('New', Array.isArray(data.added) ? data.added : [], Number(data.added_total) || 0),
      ...(Array.isArray(data.notes) ? data.notes.map((/** @type {unknown} */ note) => el('p', { class: 'note', text: plain(note) })) : []),
    ]);
  }

  function reportBox() {
    const report = state.run.report ?? {};
    if (typeof report.html === 'string' && report.html_written) {
      const field = el('input', { class: 'path', attrs: { type: 'text', readonly: '', 'aria-label': 'Path of the HTML report' } });
      field.value = report.html;
      pathField = field;
      return el('div', { class: 'report' }, [el('span', { text: 'Full report: ' }), field, button('Copy path', () => void copyPath(report.html))]);
    }
    pathField = null;
    return el('div', { class: 'report' }, [
      el('span', { class: 'mut', text: 'The full report is not written yet.' }),
      state.hostCapabilities.message ? button('Ask the assistant to write it', askForReport) : null,
    ]);
  }

  function render() {
    const app = doc.getElementById('app');
    /** @type {any[]} */
    const parts = [];
    if (state.run === null) {
      parts.push(el('p', { class: state.error ? 'err' : 'mut', text: state.error ?? (state.toolArgs ? 'Waiting for the result…' : 'Loading…') }));
    } else {
      parts.push(header(), tabs());
      if (state.error) parts.push(el('p', { class: 'err', text: state.error }));
      if (state.notice) parts.push(el('p', { class: 'notice', attrs: { role: 'status' }, text: state.notice }));
      parts.push(state.view === 'findings' ? findingsView() : state.view === 'changes' ? changesView() : overview());
      parts.push(reportBox());
    }
    app.replaceChildren(...parts);
    reportSize();
  }

  /** Tell the host the panel's height, which it needs to size the frame. */
  function reportSize() {
    const height = Math.ceil(doc.body.getBoundingClientRect().height);
    if (height === lastHeight) return;
    lastHeight = height;
    notify('ui/notifications/size-changed', { height });
  }

  // ---- Start ------------------------------------------------------------

  if (typeof win.ResizeObserver === 'function') new win.ResizeObserver(() => reportSize()).observe(doc.body);
  render();
  request('ui/initialize', {
    appInfo: { name: 'seekwide-audit-panel', version: config.version },
    appCapabilities: {},
    protocolVersion: PROTOCOL_VERSION,
  }).then((result) => {
    state.hostCapabilities = result && typeof result.hostCapabilities === 'object' && result.hostCapabilities !== null ? result.hostCapabilities : {};
    applyHostContext(result ? result.hostContext : null);
    notify('ui/notifications/initialized', {});
    render();
  }).catch((error) => {
    state.error = `The host did not start the panel: ${error instanceof Error ? error.message : String(error)}`;
    render();
  });
}
