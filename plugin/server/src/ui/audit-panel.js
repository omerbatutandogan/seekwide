// The audit panel, `ui://seekwide/audit`: one self-contained HTML document that
// an MCP Apps client renders next to the results of audit_run, findings_query
// and runs_compare. It holds its stylesheet and its script, loads nothing from
// the network, and reads everything else through the existing tools.

import { VERSION, MODULES, SEVERITIES } from '../config.js';
import { MODULE_LABELS, SEVERITY_LABELS } from '../report/copy.js';
import { COLORS_DARK, COLORS_LIGHT, FONTS } from '../report/html-css.js';
import { auditPanelApp } from './audit-panel-app.js';

export const AUDIT_PANEL_URI = 'ui://seekwide/audit';

/** What a tool definition carries to link to the panel. */
export const AUDIT_PANEL_LINK = Object.freeze({ resourceUri: AUDIT_PANEL_URI });

// The report's colours and fonts, with the host's own variables (MCP Apps
// hostContext.styles) taking their place where the host gives them. The host's
// theme sets data-theme; without one the system's colour scheme decides.
// Selectors avoid ">" so the stylesheet can never be mistaken for markup.
const PANEL_CSS = `
:root{${COLORS_LIGHT}
${FONTS};color-scheme:light dark}
:root[data-theme="dark"]{${COLORS_DARK};color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${COLORS_DARK}}}
*{box-sizing:border-box}
html,body{margin:0;background:transparent}
body{color:var(--color-text-primary,var(--ink));font:14px/1.5 var(--font-sans,var(--sans))}
#app{padding:12px 14px}
.u{overflow-wrap:anywhere;word-break:break-word}
.head .site{font-weight:650;font-size:15px}
.meta,.mut{color:var(--color-text-secondary,var(--mut));font-size:13px}
.err{color:var(--crit);background:var(--crit-bg);padding:6px 10px;border-radius:6px}
.notice{background:var(--brand-soft);padding:6px 10px;border-radius:6px}
.note{color:var(--color-text-secondary,var(--mut));font-size:12.5px;margin:4px 0 0}
h3,h4{margin:14px 0 6px;font-size:13.5px}
p{margin:6px 0}
.tabs{display:flex;gap:4px;margin:10px 0;border-bottom:1px solid var(--color-border-primary,var(--line))}
.tab{background:none;border:0;border-bottom:2px solid transparent;padding:6px 10px;font:inherit;color:inherit;cursor:pointer}
.tab.on{border-bottom-color:var(--brand);font-weight:650}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.tile{border:1px solid var(--color-border-primary,var(--line));border-radius:var(--border-radius-md,8px);padding:8px 10px;background:var(--color-background-primary,var(--panel))}
.tname{font-size:12.5px;color:var(--color-text-secondary,var(--mut))}
.score{font-size:22px;font-weight:700}
.score.none{font-size:15px;font-weight:600;color:var(--color-text-secondary,var(--mut))}
.cov{font-size:11.5px;color:var(--color-text-secondary,var(--mut))}
.bar{height:4px;background:var(--line-2);border-radius:2px;margin:4px 0 2px}
.fill{height:4px;background:var(--brand);border-radius:2px}
.chips,.filters,.actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.chip{display:inline-flex;gap:6px;align-items:center;border:1px solid var(--color-border-primary,var(--line));border-radius:999px;padding:2px 8px;background:none;font:inherit;color:inherit}
button.chip{cursor:pointer}
.sev{display:inline-block;font-size:11.5px;font-weight:650;padding:1px 7px;border-radius:999px;white-space:nowrap}
.sev-critical{color:var(--crit);background:var(--crit-bg)}
.sev-high{color:var(--high);background:var(--high-bg)}
.sev-medium{color:var(--med);background:var(--med-bg)}
.sev-low{color:var(--low);background:var(--low-bg)}
.sev-info{color:var(--info);background:var(--info-bg)}
select,.btn,.path{font:inherit;color:inherit;background:var(--color-background-primary,var(--panel));border:1px solid var(--color-border-primary,var(--line));border-radius:6px;padding:4px 8px}
.btn{cursor:pointer}
.btn.primary{background:var(--brand);color:var(--brand-ink);border-color:var(--brand)}
.link{background:none;border:0;color:var(--brand);cursor:pointer;font:inherit;padding:0;text-decoration:underline}
.list{border-top:1px solid var(--color-border-primary,var(--line))}
.finding{border-bottom:1px solid var(--color-border-primary,var(--line))}
.row{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;width:100%;text-align:left;background:none;border:0;padding:8px 2px;font:inherit;color:inherit;cursor:pointer}
.row .url{grid-column:2;font-size:12.5px;color:var(--color-text-secondary,var(--mut))}
.detail{padding:0 2px 10px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 10px;margin:4px 0}
dt{color:var(--color-text-secondary,var(--mut));font-size:12.5px}
dd{margin:0;font:12.5px/1.45 var(--font-mono,var(--mono))}
.pagebox{margin-top:8px;padding:8px 10px;border:1px dashed var(--color-border-primary,var(--line));border-radius:6px}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:4px 6px;border-bottom:1px solid var(--color-border-primary,var(--line))}
.num{text-align:right;font-variant-numeric:tabular-nums}
ul{margin:4px 0;padding-left:18px}
.report{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:14px;padding-top:10px;border-top:1px solid var(--color-border-primary,var(--line))}
.path{flex:1;min-width:200px;font:12.5px var(--font-mono,var(--mono))}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
`;

/** JSON that is safe inside a script element. @param {unknown} value */
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/**
 * The panel's document.
 * @returns {string}
 */
export function auditPanelHtml() {
  const config = {
    version: VERSION,
    modules: [...MODULES],
    moduleLabels: MODULE_LABELS,
    severities: [...SEVERITIES],
    severityLabels: SEVERITY_LABELS,
  };
  const script = `(${auditPanelApp.toString()})(window, ${scriptJson(config)});`;
  if (/<\/script/i.test(script) || /<\/style/i.test(PANEL_CSS)) throw new Error('The panel script or stylesheet would close its element early.');
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Seekwide audit</title>',
    `<style>${PANEL_CSS}</style>`,
    '</head>',
    '<body>',
    '<div id="app"></div>',
    `<script>${script}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** @type {import('../mcp/resources.js').ResourceDef} */
export const AUDIT_PANEL = {
  uri: AUDIT_PANEL_URI,
  name: 'seekwide-audit',
  title: 'Seekwide audit',
  description: 'Scores per module, the findings with their evidence, and what changed since the run before, for one saved audit.',
  html: auditPanelHtml,
  permissions: { clipboardWrite: {} },
};
