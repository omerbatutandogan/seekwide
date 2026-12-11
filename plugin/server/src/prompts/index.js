// Seekwide's guided workflows as MCP prompts, for clients that show prompts as
// commands (VS Code's agent mode and Gemini CLI list them under "/"). Claude
// Code has the skills themselves, so plugin/.mcp.json turns prompts off for it
// with SEEKWIDE_PROMPTS=off; see `promptsEnabled`.
//
// A prompt is a skill's SKILL.md, read when it is asked for and rewritten for a
// client that has the Seekwide tools but none of Claude Code's: the
// frontmatter goes (its description becomes the prompt's), the one free-text
// argument takes the place of $ARGUMENTS, each reference file or skill the
// text sends the model to is appended once, `/seekwide:x` becomes "the `x`
// prompt", and the parts about a project's own source folder (repo mode, the
// fix skill) are left out, because they need a client that runs commands and
// edits files. The skill files themselves are never changed.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @import { PromptDef } from '../mcp/prompts.js' */

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** Skills that are not offered as prompts: fixing needs a client that runs commands and edits files. */
const LEFT_OUT = new Set(['fix']);

const NO_COMMANDS =
  'needs a client that can run commands and edit files, such as Claude Code with the Seekwide plugin';

// The first line keeps a client with file tools (Gemini CLI, VS Code) from searching the
// disk for Seekwide's skills or references: everything they say is in the prompt.
const PREFACE = [
  "Everything you need is in this text; do not search for Seekwide's files.\n\n" +
  'These are the instructions of a Seekwide workflow. Follow them, using the Seekwide MCP tools.',
  `This client does not run commands or edit files for Seekwide, so auditing a web project's own source folder through its local server (repo mode) and applying fixes to it are left out: that ${NO_COMMANDS}. When the instructions need a site and none was given, ask the user for its URL.`,
].join(' ');

/** A sentence about a project's own source folder or the fix skill, which this client cannot use. */
const REPO_ONLY = /repo mode|repo-mode\.md|references\/fix\.md|`--repo`|web project in (?:the|this) current folder|current folder is a web project|web project in this folder|`source_dir`|skills\/<module>/i;

/**
 * Whether prompts are offered: only when SEEKWIDE_PROMPTS is not set, as
 * outside Claude Code. plugin/.mcp.json sets it to "off" for Claude Code, which
 * runs the skills themselves and must see the server exactly as before.
 * @param {NodeJS.ProcessEnv} env
 */
export function promptsEnabled(env) {
  return env.SEEKWIDE_PROMPTS === undefined;
}

/**
 * Split a SKILL.md into its frontmatter fields and its body.
 * @param {string} text
 * @returns {{fields: Record<string, string>, body: string}}
 */
export function splitFrontmatter(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (!match) return { fields: {}, body: normalized };
  /** @type {Record<string, string>} */
  const fields = {};
  for (const line of match[1].split('\n')) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!field) continue;
    let value = field[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    fields[field[1]] = value;
  }
  return { fields, body: normalized.slice(match[0].length) };
}

/**
 * Leave out what only concerns a project's own source folder: sections whose
 * heading names repo mode, and sentences that do.
 * @param {string} body
 */
export function dropRepoMode(body) {
  /** @type {string[]} */
  const out = [];
  let skipping = false;
  let inFence = false;
  for (const line of body.split('\n')) {
    if (/^```/.test(line)) inFence = !inFence;
    if (!inFence && /^#{1,6} /.test(line)) {
      skipping = /repo mode/i.test(line);
      if (skipping) continue;
    }
    if (skipping) continue;
    if (inFence || !REPO_ONLY.test(line)) {
      out.push(line);
      continue;
    }
    const marker = /^(\s*(?:[-*]|\d+\.)\s+)?/.exec(line)?.[0] ?? '';
    const sentences = line.slice(marker.length).split(/(?<=[.;:])\s+(?=[A-Z`(])/);
    const kept = sentences.filter((sentence) => !REPO_ONLY.test(sentence)).join(' ').trim();
    if (kept !== '' && !/^\*\*[^*]+\*\*:?$/.test(kept)) out.push(`${marker}${kept}`);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Rewrite one text (a skill body or a reference) for this client. A mention of
 * a file that `include` accepts becomes a pointer to its section at the end of
 * the prompt and is returned in `sends`; a skill only where its line tells the
 * model to follow it. A mention of any other skill becomes its prompt's name,
 * and of any other reference, a note that it is not part of this prompt.
 * @param {string} text
 * @param {Set<string>} promptNames
 * @param {(file: string) => boolean} include  Whether a mentioned file is appended to the prompt.
 * @returns {{text: string, sends: string[]}}
 */
export function rewrite(text, promptNames, include) {
  /** @type {string[]} */
  const sends = [];
  let out = dropRepoMode(text);
  // Line by line: a skill is brought in only where its line tells the model to follow it.
  out = out.split('\n').map((line) => line.replace(/`?\$\{CLAUDE_PLUGIN_ROOT\}\/((?:references\/[a-z0-9-]+\.md)|(?:skills\/([a-z0-9-]+)\/SKILL\.md))`?/g, (_whole, file, skill) => {
    if (include(file) && (!skill || /\bfollow\b/i.test(line))) {
      if (!sends.includes(file)) sends.push(file);
      return `the section "${sectionTitle(file)}" at the end of these instructions`;
    }
    if (skill) return promptNames.has(skill) ? `the \`${skill}\` prompt` : `Seekwide's ${skill} command`;
    return `Seekwide's reference ${path.basename(file)} (not part of this prompt)`;
  })).join('\n');
  out = out.replace(/`\/seekwide:([a-z]+)((?: [^`]*)?)`/g, (_whole, name, rest) => {
    const args = rest.trim();
    if (!promptNames.has(name)) return `Seekwide's ${name} command (it needs a client that can run commands and edit files)`;
    return `the \`${name}\` prompt${args ? ` with \`${args}\`` : ''}`;
  });
  out = out.replace(/\/seekwide:([a-z]+)/g, (_whole, name) => (promptNames.has(name) ? `the ${name} prompt` : `Seekwide's ${name} command`));
  out = out.replaceAll('mcp__plugin_seekwide_seekwide__', '');
  return { text: out, sends };
}

/** @param {string} file  A path under the plugin, such as references/guidance.md. */
function sectionTitle(file) {
  const skill = /^skills\/([a-z0-9-]+)\/SKILL\.md$/.exec(file);
  return skill ? `Prompt: ${skill[1]}` : `Reference: ${path.basename(file)}`;
}

/** Stands in for $ARGUMENTS while a skill is rewritten; no skill contains it. */
const ARGUMENT_SLOT = 'SEEKWIDE_ARGUMENT_SLOT_7f3c9e';

/**
 * The skills offered as prompts, by name, read from disk.
 * @param {string} root  The plugin folder.
 * @returns {{name: string, file: string}[]}
 */
function listSkills(root) {
  return readdirSync(path.join(root, 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !LEFT_OUT.has(entry.name))
    .map((entry) => ({ name: entry.name, file: path.join(root, 'skills', entry.name, 'SKILL.md') }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The text of one prompt: the preface, the rewritten skill with its argument,
 * and the files it sends the model to, each once, rewritten the same way. The
 * skill's own mentions bring in references and other skills (start runs the
 * steps of basic or all); a skill brought in that way brings in references;
 * a reference brings in nothing more, which keeps a prompt to the files its
 * skill names.
 * @param {string} root
 * @param {string} name
 * @param {string} argument
 * @param {Set<string>} promptNames
 */
export function promptText(root, name, argument, promptNames) {
  const { body } = splitFrontmatter(readFileSync(path.join(root, 'skills', name, 'SKILL.md'), 'utf8'));
  // The user's text goes in after the skill is rewritten, so nothing in it is
  // read as skill text (a heading, "repo mode", a plugin path or a command).
  // It stays one line of inline code: whitespace runs, line breaks included,
  // become one space, and a backtick becomes an apostrophe.
  const plain = argument.replace(/\s+/g, ' ').trim().replace(/`/g, "'");
  const given = plain === '' ? '(none given)' : plain;
  const own = `skills/${name}/SKILL.md`;
  /** @type {Set<string>} */
  const appended = new Set([own]);
  /** @param {string} file */
  const isSkill = (file) => file.startsWith('skills/');
  /** @param {string} file */
  const offeredSkill = (file) => promptNames.has(file.split('/')[1]);
  const main = rewrite(
    body.replace(/\$ARGUMENTS/g, ARGUMENT_SLOT),
    promptNames,
    (file) => file !== own && (!isSkill(file) || offeredSkill(file)),
  );
  const sections = [PREFACE, main.text.trim().replaceAll(ARGUMENT_SLOT, () => given)];
  /** @type {{file: string, level: number}[]} */
  const queue = main.sends.map((file) => ({ file, level: 1 }));
  // Which files will have a section, so that later texts point to them instead of saying they are missing.
  for (const { file } of queue) appended.add(file);
  while (queue.length > 0) {
    const { file, level } = /** @type {{file: string, level: number}} */ (queue.shift());
    const skill = isSkill(file);
    const raw = readFileSync(path.join(root, file), 'utf8');
    const source = skill ? splitFrontmatter(raw).body.replace(/`\$ARGUMENTS`/g, '`(the same as above)`').replace(/\$ARGUMENTS/g, '(the same as above)') : raw;
    const rewritten = rewrite(source, promptNames, (mentioned) => appended.has(mentioned) || (skill && level === 1 && !isSkill(mentioned)));
    for (const next of rewritten.sends) {
      if (appended.has(next)) continue;
      appended.add(next);
      queue.push({ file: next, level: level + 1 });
    }
    sections.push(`---\n\n## ${sectionTitle(file)}\n\n${rewritten.text.trim()}`);
  }
  return `${sections.join('\n\n')}\n`;
}

/**
 * The prompts, built from the skills in `root` (the plugin folder by default).
 * Each read goes to the files, so the prompts follow the skills as they are.
 * @param {string} [root]
 * @returns {PromptDef[]}
 */
export function createPrompts(root = PLUGIN_ROOT) {
  const skills = listSkills(root);
  const names = new Set(skills.map((skill) => skill.name));
  return skills.map(({ name, file }) => {
    const { fields, body } = splitFrontmatter(readFileSync(file, 'utf8'));
    const heading = /^# (.+)$/m.exec(body)?.[1]?.trim();
    const hint = (fields['argument-hint'] ?? '').replace(/\s*\[--repo\]/g, '').trim();
    return {
      name,
      title: heading ? `Seekwide: ${heading}` : `Seekwide ${name}`,
      description: fields.description ?? `Seekwide ${name}`,
      arguments: [{ name: 'arguments', description: hint ? `Optional: ${hint}` : 'Optional free text.', required: false }],
      get: (/** @type {Record<string, string>} */ args) => promptText(root, name, typeof args.arguments === 'string' ? args.arguments : '', names),
    };
  });
}
