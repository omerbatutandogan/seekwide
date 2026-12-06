// "AI answers (API sample)": the figures of a saved sample in both formats,
// with cited addresses as links, its label and limits, and no effect on scores.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AI_ANSWERS_INTERVAL, AI_ANSWERS_LABEL } from '../../plugin/server/src/report/ai-answers.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { buildReport } from '../../plugin/server/src/report/model.js';
import { finishedRecord } from '../helpers/openai.js';
import { makeRun } from '../helpers/run-factory.js';

const PROMPTS = ['acme widgets review', ...Array.from({ length: 10 }, (_, i) => `best widget shop ${i + 1}`), 'shop <script>alert(1)</script> | pipes'];

const sample = () => finishedRecord((index) => ({
  branded: index === 0, mentioned: index % 2 === 0, cited_site: index < 4,
  citations: index < 4 ? ['https://acme.com/widgets', 'https://zed.io/compare'] : ['https://zed.io/compare', 'javascript:alert(1)'.replace('javascript:alert(1)', 'https://evil.example.net/"><img src=x>')],
}), { prompts: PROMPTS });

test('both formats show the section with its label, rates and intervals, and cited addresses as links', () => {
  const run = makeRun();
  const md = renderMarkdown(run, { aiAnswers: sample() });
  assert.match(md, /^## AI answers \(API sample\)$/m);
  assert.ok(md.includes(`*${AI_ANSWERS_LABEL}*`));
  assert.ok(md.includes('| Answers that cite the site | 20 of 60 answers | 33\\.3 % | 22\\.7 % to 45.9 % |'));
  assert.match(md, /Answers that mention the brand \(prompts that do not name it\) \| 25 of 55 answers to prompts that do not name the brand/);
  assert.ok(md.includes('| <https://acme.com/widgets> | 20 |'));
  assert.ok(md.indexOf('## AI answers (API sample)') < md.indexOf('## Top fixes'));
  assert.match(md, /prices verified 2026-12-06/);
  assert.ok(md.includes(AI_ANSWERS_INTERVAL));
  assert.doesNotMatch(md, /<script/i, 'no script tag in any letter case');

  const html = renderHtml(run, { aiAnswers: sample() });
  assert.match(html, /<section id="ai-answers"><h2>AI answers \(API sample\)<\/h2>/);
  assert.match(html, /<a class="u" href="https:\/\/acme\.com\/widgets" rel="noopener noreferrer nofollow">https:\/\/acme\.com\/widgets<\/a>/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('"><img src=x>'));
  assert.match(html, /href="#ai-answers"/);
});

test('below 50 answers the rates are not shown across prompts, only per prompt', () => {
  const md = renderMarkdown(makeRun(), { aiAnswers: finishedRecord(() => ({ cited_site: true, citations: ['https://acme.com/pricing'] })) });
  assert.doesNotMatch(md, /\| Measure \| Answers \| Rate \|/);
  assert.match(md, /Answers that cite the site: not shown, 10 answers counted and at least 50 are needed/);
  assert.match(md, /\| best crm for small shops \| No \| 5 of 5 \| 0 of 5 \| 5 of 5 \|/);
  assert.match(md, /\| acme crm pricing \| Yes \| 5 of 5 \| — \| 5 of 5 \|/);
});

test('an incomplete run says why it stopped, and the AI visibility layer says the sample is apart', () => {
  const record = finishedRecord(() => ({}), { status: 'incomplete', stop_reason: 'cap' });
  record.answers.splice(4);
  record.spent_usd = 0.14;
  const report = buildReport(makeRun(), { aiAnswers: record });
  assert.match(report.aiAnswers?.notes[0] ?? '', /stopped after 4 of 10 planned answers because it reached the cost cap/);
  const layer = report.layers.find((entry) => entry.name === 'AI visibility');
  assert.match(layer?.text ?? '', /sample of OpenAI's API answers is shown in "AI answers \(API sample\)"/);
  assert.equal(buildReport(makeRun(), {}).aiAnswers, null);
});

test('the sample changes no score, finding or severity', () => {
  const run = makeRun();
  const plain = buildReport(run, {});
  const sampled = buildReport(run, { aiAnswers: sample() });
  assert.deepEqual(sampled.scores, plain.scores);
  assert.deepEqual(sampled.groups, plain.groups);
  assert.deepEqual(sampled.figures, plain.figures);
});

test('a record that is not a saved sample is refused', () => {
  assert.throws(() => renderMarkdown(makeRun(), { aiAnswers: { ...sample(), provider: 'gemini' } }), /aiAnswers must be a saved AI answer sample/);
});
