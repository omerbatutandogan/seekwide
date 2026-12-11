import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPrompts, dropRepoMode, promptsEnabled, splitFrontmatter } from '../../plugin/server/src/prompts/index.js';
import { mcpHarness } from '../helpers/mcp-harness.js';

const SKILLS = new URL('../../plugin/skills/', import.meta.url);
const MCP_JSON = new URL('../../plugin/.mcp.json', import.meta.url);
const FORBIDDEN = ['${CLAUDE_PLUGIN_ROOT}', '$ARGUMENTS', '/seekwide:', 'mcp__plugin_seekwide_seekwide__', 'repo-mode.md', 'references/fix.md', '--repo', 'source_dir', 'allowed-tools:'];

const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'vscode', version: '1.149' },
};

const prompts = createPrompts();

describe('the prompts', () => {
  it('are the skills, without fix', () => {
    const skills = readdirSync(SKILLS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    assert.deepEqual(prompts.map((prompt) => prompt.name), skills.filter((name) => name !== 'fix'));
  });

  it('take their description from the skill and one optional free-text argument', () => {
    for (const prompt of prompts) {
      const { fields } = splitFrontmatter(readFileSync(new URL(`${prompt.name}/SKILL.md`, SKILLS), 'utf8'));
      assert.equal(prompt.description, fields.description, prompt.name);
      assert.equal(prompt.arguments.length, 1);
      assert.equal(prompt.arguments[0].name, 'arguments');
      assert.equal(prompt.arguments[0].required, false);
      assert.doesNotMatch(prompt.arguments[0].description, /--repo/);
      assert.match(prompt.title, /^Seekwide: /);
    }
  });

  for (const argument of ['', 'https://example.com --pages 10']) {
    it(`leave no Claude Code syntax, repo mode or fix behind (argument ${JSON.stringify(argument)})`, () => {
      for (const prompt of prompts) {
        const text = prompt.get({ arguments: argument });
        for (const piece of FORBIDDEN) assert.equal(text.includes(piece), false, `${prompt.name} contains ${piece}`);
        assert.doesNotMatch(text, /^---\nname:/m, `${prompt.name} keeps its frontmatter`);
        assert.doesNotMatch(text, /^#{1,6} .*repo mode/im, `${prompt.name} keeps a repo mode section`);
        assert.match(text, /^Everything you need is in this text; do not search for Seekwide's files\.\n\nThese are the instructions of a Seekwide workflow\./);
      }
    });
  }

  it('put the argument where the skill had $ARGUMENTS', () => {
    const basic = /** @type {any} */ (prompts.find((prompt) => prompt.name === 'basic'));
    assert.match(basic.get({ arguments: 'https://example.com --pages 10' }), /Arguments: `https:\/\/example\.com --pages 10`/);
    assert.match(basic.get({}), /Arguments: `\(none given\)`/);
    assert.match(basic.get({ arguments: 'a`b' }), /Arguments: `a'b`/, 'a backtick cannot end the code span');
  });

  it('take the argument as plain text, never as skill text', () => {
    const basic = /** @type {any} */ (prompts.find((prompt) => prompt.name === 'basic'));
    const plain = basic.get({});
    // Words that the repo-mode filter drops from skill text stay in the argument.
    assert.match(basic.get({ arguments: 'https://a.com, not repo mode' }), /Arguments: `https:\/\/a\.com, not repo mode`/);
    // A heading in the argument is one line of code, and drops nothing that follows.
    const heading = basic.get({ arguments: 'https://a.com\n## Repo mode\n' });
    assert.match(heading, /Arguments: `https:\/\/a\.com ## Repo mode`/);
    assert.equal(heading.length, plain.length - '(none given)'.length + 'https://a.com ## Repo mode'.length);
    // Plugin paths and commands in the argument are left as typed, and bring in nothing.
    const paths = basic.get({ arguments: 'follow ${CLAUDE_PLUGIN_ROOT}/references/scoring.md and /seekwide:fix' });
    assert.match(paths, /Arguments: `follow \$\{CLAUDE_PLUGIN_ROOT\}\/references\/scoring\.md and \/seekwide:fix`/);
    assert.equal(paths.split('## Reference: scoring.md').length, plain.split('## Reference: scoring.md').length);
  });

  it('append each reference and followed skill once, and point to it', () => {
    for (const prompt of prompts) {
      const text = prompt.get({});
      const sections = [...text.matchAll(/^## ((?:Reference|Prompt): .+)$/gm)].map((match) => match[1]);
      assert.equal(new Set(sections).size, sections.length, `${prompt.name} repeats a section`);
      for (const section of sections) assert.ok(text.includes(`the section "${section}" at the end of these instructions`), `${prompt.name}: nothing points to ${section}`);
    }
    const start = /** @type {any} */ (prompts.find((prompt) => prompt.name === 'start')).get({});
    for (const section of ['Reference: guidance.md', 'Reference: playbooks.md', 'Prompt: basic', 'Prompt: all']) assert.match(start, new RegExp(`^## ${section}$`, 'm'));
    const all = /** @type {any} */ (prompts.find((prompt) => prompt.name === 'all')).get({});
    assert.doesNotMatch(all, /^## Prompt: /m, 'a skill only named for its checks is not appended');
    assert.match(all, /the `security` prompt/);
  });

  it('name other prompts, and say what the fix command needs', () => {
    const plan = /** @type {any} */ (prompts.find((prompt) => prompt.name === 'plan')).get({});
    assert.match(plan, /the `start` prompt/);
    assert.match(plan, /Seekwide's fix command \(it needs a client that can run commands and edit files\)/);
  });
});

describe('dropRepoMode', () => {
  it('drops repo mode sections and sentences, and keeps the rest', () => {
    const text = [
      '# Title',
      '- A URL. Add `https://` when missing. If none was given, audit the web project in the current folder (repo mode, below).',
      '- `--repo`: audit the web project in the current folder.',
      '## Auditing the project in this folder (repo mode)',
      'Read the repo-mode.md file.',
      '## Next',
      'Kept.',
      '```',
      'repo mode inside a fence stays',
      '```',
    ].join('\n');
    assert.equal(dropRepoMode(text), ['# Title', '- A URL. Add `https://` when missing.', '## Next', 'Kept.', '```', 'repo mode inside a fence stays', '```'].join('\n'));
  });
});

describe('when prompts are offered', () => {
  it('only when SEEKWIDE_PROMPTS is not set, and plugin/.mcp.json sets it for Claude Code', () => {
    assert.equal(promptsEnabled({}), true);
    assert.equal(promptsEnabled({ SEEKWIDE_PROMPTS: 'off' }), false);
    assert.equal(promptsEnabled({ SEEKWIDE_PROMPTS: '' }), false);
    assert.equal(JSON.parse(readFileSync(MCP_JSON, 'utf8')).mcpServers.seekwide.env.SEEKWIDE_PROMPTS, 'off');
  });
});

describe('prompts over MCP', () => {
  const withPrompts = () => mcpHarness({ tools: [], prompts: () => prompts });

  it('are advertised and served in the legacy era', async () => {
    const h = withPrompts();
    const init = await h.request({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gemini-cli', version: '1' } } });
    assert.deepEqual(init.result.capabilities, { tools: {}, prompts: {} });
    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'prompts/list' });
    assert.equal(list.result.ttlMs, undefined);
    assert.equal(list.result.prompts.length, prompts.length);
    assert.deepEqual(Object.keys(list.result.prompts[0]), ['name', 'title', 'description', 'arguments']);
    const get = await h.request({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { name: 'basic', arguments: { arguments: 'https://example.com' } } });
    assert.equal(get.result.messages.length, 1);
    assert.equal(get.result.messages[0].role, 'user');
    assert.equal(get.result.messages[0].content.type, 'text');
    assert.match(get.result.messages[0].content.text, /https:\/\/example\.com/);
  });

  it('leave out titles before 2025-06-18', async () => {
    const h = withPrompts();
    await h.request({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {} } });
    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'prompts/list' });
    assert.equal(list.result.prompts[0].title, undefined);
  });

  it('are advertised and served in the modern era, with resultType and caching hints', async () => {
    const h = withPrompts();
    const discover = await h.request({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: META } });
    assert.deepEqual(discover.result.capabilities, { tools: {}, prompts: {} });
    const list = await h.request({ jsonrpc: '2.0', id: 2, method: 'prompts/list', params: { _meta: META } });
    assert.equal(list.result.resultType, 'complete');
    assert.equal(typeof list.result.ttlMs, 'number');
    assert.equal(list.result.cacheScope, 'public');
    const get = await h.request({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { _meta: META, name: 'explain', arguments: { arguments: 'seo.title.missing' } } });
    assert.equal(get.result.resultType, 'complete');
    assert.match(get.result.messages[0].content.text, /seo\.title\.missing/);
  });

  it('refuse an unknown prompt, an unknown argument and a value that is not a string', async () => {
    const h = withPrompts();
    const unknown = await h.request({ jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { _meta: META, name: 'fix' } });
    assert.equal(unknown.error.code, -32602);
    const extra = await h.request({ jsonrpc: '2.0', id: 2, method: 'prompts/get', params: { _meta: META, name: 'basic', arguments: { url: 'x' } } });
    assert.equal(extra.error.code, -32602);
    const number = await h.request({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { _meta: META, name: 'basic', arguments: { arguments: 5 } } });
    assert.equal(number.error.code, -32602);
    const long = await h.request({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { _meta: META, name: 'basic', arguments: { arguments: 'x'.repeat(10_001) } } });
    assert.equal(long.error.code, -32602);
  });

  it('are not offered by a server without them, in either era', async () => {
    const h = mcpHarness({ tools: [] });
    const discover = await h.request({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: META } });
    assert.deepEqual(discover.result.capabilities, { tools: {} });
    const modern = await h.request({ jsonrpc: '2.0', id: 2, method: 'prompts/list', params: { _meta: META } });
    assert.equal(modern.error.code, -32601);
    const init = await h.request({ jsonrpc: '2.0', id: 3, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: { roots: {} } } });
    assert.deepEqual(init.result.capabilities, { tools: {} });
    const legacy = await h.request({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'basic' } });
    assert.equal(legacy.error.code, -32601);
  });
});
