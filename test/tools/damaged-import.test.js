// A stored import that is damaged, or came with a repository, must not stop the next import: the tool replaces the file
// and says so. The report, which needs it, names the file instead.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { bingPagesCsv } from '../helpers/exports.js';
import { logLine } from '../helpers/logs.js';
import { makeRun } from '../helpers/run-factory.js';
import { makeDeps, toolNamed } from './fakes.js';

/** @type {string} */
let project;
before(async () => {
  project = await mkdtemp(path.join(os.tmpdir(), 'seekwide-damaged-import-'));
  await mkdir(path.join(project, 'exports'));
  await writeFile(path.join(project, 'exports', 'access.log'), `${logLine('/', 200, 'GPTBot/1.2')}\n`);
  await writeFile(path.join(project, 'exports', 'pages.csv'), bingPagesCsv());
});
after(() => rm(project, { recursive: true, force: true }));

describe('an import over a damaged earlier one', () => {
  /** @type {[string, string, object, (record: any) => void, string][]} */
  const cases = [
    ['log_import', 'server_logs', { paths: ['exports/access.log'] }, (record) => { record.bots_verified = '2026-13-01'; }, 'bots_verified is not a date'],
    ['search_data_import', 'bing_webmaster_tools', { path: 'exports/pages.csv', source: 'bing_webmaster_tools' }, (record) => { record.file.sha256 = { toString: 1 }; }, 'file is not a valid description of the imported file'],
  ];
  for (const [name, source, args, damage, problem] of cases) {
    it(`${name} replaces it and says so; report_render names the file and the field until then`, async () => {
      const tools = createTools(makeDeps({ projectDir: project, runs: [makeRun({ run_id: 'r1' })] }).deps);
      const importIt = () => /** @type {Promise<any>} */ (toolNamed(tools, name).handler({ ...args, project_dir: project }));
      const file = path.join(project, '.seekwide', 'imports', `${source}.json`);
      await importIt();
      const record = JSON.parse(await readFile(file, 'utf8'));
      const good = structuredClone(record);
      damage(record);
      await writeFile(file, JSON.stringify(record));
      await assert.rejects(toolNamed(tools, 'report_render').handler({ project_dir: project }),
        (error) => error instanceof ToolError && error.message.includes(`.seekwide/imports/${source}.json is damaged or was not written by Seekwide: ${problem}.`));
      const result = await importIt();
      assert.equal(result.replaced, null);
      assert.match(result.notes.join(' '), /could not be read, so it was replaced/);
      assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), good);
    });
  }
});

describe('what a report advises about a stored import it cannot read', () => {
  const GENERAL = 'Import the export again with search_data_import, which replaces the file, or pass search_data: [] to render the report without it.';
  const TOO_LARGE = 'Tell the user. For a run, audit the site again: this version saves only runs it can read back.';
  const storeFile = (/** @type {string} */ source) => path.join(project, '.seekwide', 'imports', `${source}.json`);
  const advises = (/** @type {string} */ problem, /** @type {string} */ advice) => (/** @type {unknown} */ error) => error instanceof ToolError && error.message.endsWith(`${problem}. ${advice}`);
  beforeEach(() => rm(path.join(project, '.seekwide'), { recursive: true, force: true }));

  function setup() {
    const tools = createTools(makeDeps({ projectDir: project, runs: [makeRun({ run_id: 'r1' })] }).deps);
    const call = (/** @type {string} */ name, /** @type {object} */ args) => /** @type {Promise<any>} */ (toolNamed(tools, name).handler(args));
    return {
      importLogs: () => call('log_import', { paths: ['exports/access.log'] }),
      importPages: () => call('search_data_import', { path: 'exports/pages.csv', source: 'bing_webmaster_tools' }),
      render: (args = {}) => call('report_render', args),
    };
  }

  it('damaged logs: log_import, not search_data, which does not leave them out; each way it names works', async () => {
    const { importLogs, render } = setup();
    const damaged = advises('server_logs.json is damaged or was not written by Seekwide: it is not JSON',
      'Import the access logs again with log_import, which replaces the file. If the logs are gone, the user can delete the file to render the report without them.');
    await importLogs();
    await writeFile(storeFile('server_logs'), '{');
    await assert.rejects(render(), damaged);
    await assert.rejects(render({ search_data: [] }), damaged);
    await importLogs();
    assert.equal((await render()).server_logs, true);
    await rm(storeFile('server_logs'));
    assert.equal((await render()).server_logs, false);
  });

  it('logs that are too large and any other damaged import: the general advice', async () => {
    const { importLogs, importPages, render } = setup();
    await importLogs();
    await truncate(storeFile('server_logs'), 200 * 1024 * 1024);
    await assert.rejects(render(), advises('so it was not read', TOO_LARGE));
    await importPages();
    await writeFile(storeFile('bing_webmaster_tools'), '{');
    await assert.rejects(render(), advises('bing_webmaster_tools.json is damaged or was not written by Seekwide: it is not JSON', GENERAL));
  });
});
