// The stylesheet of the HTML report. No url(), no @import, no external fonts:
// the report is one file and makes no requests when opened.
// Selectors avoid ">" so the stylesheet can never be mistaken for markup.
//
// Layout ("Console"): a brand-colour strip, white panels on a grey canvas, a
// contents list that is sticky on wide screens, score tiles with rings, and
// findings grouped by module and severity, one row per check that opens into
// a card. --brand is the one accent colour; severity is always shown by shape
// and word as well as colour. Rings show the score in the brand colour only,
// never coloured by how good the number is.
//
// Printing: every finding of severity low and above is rendered open, so it
// prints in every browser. Info checks are closed rows; browsers that support
// ::details-content (Chrome, Edge, Safari) print their evidence too, and the
// others (Firefox 132, checked by printing to PDF) print the summary line with
// a note (.pnote) saying so. Firefox ignores break-after:avoid, so a section
// heading carries an empty 90pt ::after box with an equal negative margin and
// break-inside:avoid: it moves to the next page when less than about 90pt is
// left below it, and takes no room otherwise. On paper every cell, header
// cells included, may break anywhere, so no table is wider than the page and
// the browser never shrinks the document to fit one.

/** The report's colours as CSS custom properties, light; the MCP Apps panel (`ui/audit-panel.js`) uses them too. */
export const COLORS_LIGHT = `--brand:#0f5b52;--brand-ink:#fff;--brand-soft:#e6f0ee;--canvas:#eef1f5;--panel:#fff;--ink:#121a26;--ink-2:#3b4757;--mut:#5a6677;--line:#d9dfe7;--line-2:#e8ecf1;
--crit:#9b1c1c;--crit-bg:#fde8e8;--high:#9a3412;--high-bg:#ffedd5;--med:#6f5200;--med-bg:#fbf0c2;--low:#1e4f8a;--low-bg:#e2edfa;--info:#4b5563;--info-bg:#eceff3;--warn:#8a3d05;--warn-bg:#fdf3e7;`;

/** The same colours for a dark screen. */
export const COLORS_DARK = `--brand:#5fc2b3;--brand-ink:#06201c;--brand-soft:#173230;--canvas:#0d1117;--panel:#161b23;--ink:#e8edf3;--ink-2:#c3ccd7;--mut:#9aa6b6;--line:#2f3844;--line-2:#222a34;
--crit:#ffb4b4;--crit-bg:#3b1414;--high:#ffc99a;--high-bg:#3a2210;--med:#f3d77a;--med-bg:#332a0c;--low:#a9cbff;--low-bg:#132842;--info:#c3ccd7;--info-bg:#262d37;--warn:#ffc99a;--warn-bg:#2e2012`;

/** The report's font stacks as CSS custom properties. */
export const FONTS = `--sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace`;

export const CSS = `
:root{${COLORS_LIGHT}
${FONTS}}
@media screen and (prefers-color-scheme:dark){:root{${COLORS_DARK}}}
@media screen and (prefers-color-scheme:dark){.brand img{background:#fff;padding:4px;border-radius:6px}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.55 var(--sans)}
a{color:var(--brand);text-underline-offset:2px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--brand);outline-offset:2px;border-radius:6px}
code{font:12.5px/1.45 var(--mono);background:var(--line-2);padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}
h1,h2,h3,h4{margin:0;line-height:1.25}
p{margin:0 0 10px}
ul,ol{margin:0 0 10px;padding-left:20px}
.u{overflow-wrap:anywhere;word-break:break-word}
.brand,h1,h2,h3,h4,.ft,.found,.dobox p,.reason,.kind,.fix p,.summary p,.more li,.tag,.layer p,.recs p,dd,li{overflow-wrap:anywhere}
.sprite{position:absolute;width:0;height:0;overflow:hidden}
.ic{width:14px;height:14px;flex:none;vertical-align:-2px;fill:currentColor}
.sprite .x{fill:none;stroke:var(--panel);stroke-width:1.9;stroke-linecap:round}
.sprite .o,.sprite .i,.sprite .c{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.shell{max-width:1240px;margin:0 auto;padding:0 20px 56px;display:grid;grid-template-columns:210px minmax(0,1fr);gap:28px}
.top{grid-column:1/-1;background:var(--panel);border-top:5px solid var(--brand);border-bottom:1px solid var(--line);margin:0 -20px;padding:0 20px}
.top-in{max-width:1200px;margin:0 auto;padding:26px 0 24px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px 32px;align-items:end}
.brand{display:flex;flex-wrap:wrap;align-items:center;gap:14px;color:var(--mut);font-size:13px;grid-column:1/-1}
.brand img{max-height:44px;max-width:180px}
.brand img+span{border-left:1px solid var(--line);padding-left:14px}
.eyebrow{font-size:12px;font-weight:650;letter-spacing:.08em;text-transform:uppercase;color:var(--brand);margin:0 0 6px}
h1{font-size:26px;font-weight:720;letter-spacing:-.015em;max-width:34ch}
.site{margin:10px 0 0;color:var(--ink-2);font-size:14px}
.site a{font-family:var(--mono);font-weight:600;color:var(--ink)}
.stamp{text-align:right;font-size:13px;color:var(--mut);margin:0}
.stamp b{display:block;color:var(--ink);font-size:15px}
.idx{position:sticky;top:20px;align-self:start;margin-top:28px;font-size:13.5px;max-height:calc(100vh - 40px);overflow-y:auto}
.idx .nh{font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--mut);margin:0 0 6px;font-weight:650}
.idx ol{list-style:none;margin:0 0 20px;padding:0}
.idx a{display:flex;justify-content:space-between;gap:8px;padding:5px 10px;border-radius:8px;color:var(--ink-2);text-decoration:none}
.idx a:hover{background:var(--panel);color:var(--ink)}
.ct{font-family:var(--mono);font-size:12px;color:var(--mut);white-space:nowrap}
.ct b{color:var(--high);font-weight:650}
main{min-width:0;padding-top:28px}
section{margin-bottom:36px;scroll-margin-top:16px}
h2{font-size:19px;font-weight:700;letter-spacing:-.01em;margin-bottom:12px}
.lede{color:var(--mut);font-size:13.5px;margin:-6px 0 14px;max-width:85ch}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px}
.pad{padding:18px 20px}
.pad+.pad,.pad+.warn,.pad+.note,.pad+.meta-p{margin-top:12px}
.pad h3{font-size:15.5px;margin:20px 0 8px}
.pad h3:first-child{margin-top:0}
.pad h4{font-size:14px;margin:16px 0 6px}
.glance{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:16px}
.summary p{font-size:14.5px;color:var(--ink-2)}
.summary p:last-child{margin:0}
.tag{display:inline-block;font-size:12px;font-weight:600;padding:4px 10px;border-radius:8px;border:1px dashed var(--mut);color:var(--mut);margin-bottom:12px}
.kpis{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-content:start}
.cap{grid-column:1/-1;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;font-weight:650;color:var(--mut);margin:0}
.kpi{padding:14px 16px}
.kpi b{display:block;font-size:32px;line-height:1.05;font-weight:760;letter-spacing:-.02em}
.kpi small{font-size:15px;font-weight:600;color:var(--mut);letter-spacing:0}
.kpi span{display:block;margin-top:8px;font-size:12.5px;color:var(--mut)}
.kpi.hl{background:var(--brand);border-color:var(--brand);color:var(--brand-ink)}
.kpi.hl span{color:var(--brand-ink)}
.note,.warn{border-left:4px solid var(--brand);background:var(--brand-soft);padding:10px 14px;margin:0 0 14px;font-size:14px;border-radius:0 8px 8px 0}
.warn{border-left-color:var(--warn);background:var(--warn-bg)}
.warn ul,.note ul{margin:6px 0 0}
.glance+.warn{margin-top:16px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.tile{position:relative;padding:16px;display:flex;flex-direction:column;gap:12px}
.tile:hover{border-color:var(--brand)}
.tile h3 a{color:inherit;text-decoration:none}
.tile h3 a::after{content:"";position:absolute;inset:0;border-radius:12px}
.tile-h{display:flex;align-items:center;gap:14px}
.tile h3{font-size:15px;font-weight:680}
.kind{font-size:12px;color:var(--mut)}
.ring{width:64px;height:64px;flex:none}
.ring circle{fill:none;stroke-width:7}
.ring .bg{stroke:var(--line-2)}
.ring .fg{stroke:var(--brand);stroke-linecap:round;transform:rotate(-90deg);transform-origin:32px 32px}
.ring text{font:760 19px var(--sans);fill:var(--ink);text-anchor:middle}
.ns .ring .bg{stroke-width:3;stroke-dasharray:3 4;stroke:var(--mut)}
.ns .ring text{font-size:10px;font-weight:650;fill:var(--mut)}
.pips{display:flex;flex-wrap:wrap;gap:5px;width:64px;min-height:64px;align-items:center;align-content:center}
.pips i{width:8px;height:24px;border-radius:3px;background:var(--brand)}
.pips i.off{background:none;border:2px solid var(--brand)}
.cov{font-size:12px;color:var(--mut)}
.bar{display:block;height:5px;border-radius:3px;background:var(--line-2);margin:0 0 6px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--ink-2)}
.cov b{color:var(--ink);font-weight:650}
.reason{font-size:12.5px;color:var(--ink-2);margin:0}
.sevs{display:flex;flex-wrap:wrap;gap:4px}
.tile .sevs{margin-top:auto}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:650;padding:2px 8px 2px 6px;border-radius:999px;white-space:nowrap}
.s-critical{color:var(--crit);background:var(--crit-bg)}
.s-high{color:var(--high);background:var(--high-bg)}
.s-medium{color:var(--med);background:var(--med-bg)}
.s-low{color:var(--low);background:var(--low-bg)}
.s-info{color:var(--info);background:var(--info-bg)}
.none{font-size:12px;color:var(--mut)}
.small{font-size:13px;color:var(--mut);margin-top:12px;max-width:90ch}
.fixes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.fix{padding:18px;display:flex;flex-direction:column;gap:10px;border-top:4px solid var(--info)}
.fix.t-critical{border-top-color:var(--crit)}
.fix.t-high{border-top-color:var(--high)}
.fix.t-medium{border-top-color:var(--med)}
.fix.t-low{border-top-color:var(--low)}
.rk{font:780 13px var(--mono);color:var(--mut)}
.fix h3{font-size:16.5px;font-weight:700}
.fix h3 a,.more a{color:inherit;text-decoration:none}
.fix h3 a:hover,.more a:hover{text-decoration:underline}
.fix p{font-size:14px;color:var(--ink-2);margin:0}
.where{margin-top:auto;padding-top:10px;border-top:1px solid var(--line-2);font-size:12.5px;color:var(--mut)}
.where p{font-size:12.5px;color:var(--mut);margin:0 0 4px}
.badges{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.conf{display:inline-flex;font-size:11.5px;font-weight:650;padding:1px 8px;border-radius:999px;border:1px solid var(--ink-2);color:var(--ink-2)}
.conf.likely{border-style:dashed;color:var(--mut);border-color:var(--mut)}
.more{list-style:none;margin:12px 0 0;padding:0}
.more li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:12px;align-items:center;padding:10px 16px;border-top:1px solid var(--line-2);font-size:14px}
.more li:first-child{border-top:0}
.more .fn,.more .do{display:block}
.more .fn{white-space:normal}
.more .do{font-size:13px;color:var(--ink-2);margin-top:2px}
.more .badges{justify-content:flex-end}
.mod{overflow:hidden;margin-bottom:16px;scroll-margin-top:16px}
.mod-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:16px 18px;border-bottom:1px solid var(--line)}
.mod-h h3{font-size:17px;font-weight:720;margin-right:auto}
.sc{font:760 22px var(--sans);letter-spacing:-.01em}
.sc small,.sc.t{font-size:13px;color:var(--mut);font-weight:600;letter-spacing:0}
.cv{font-size:12.5px;color:var(--mut)}
.band{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:9px 18px;background:var(--line-2);font-size:12px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)}
.band .x{font-weight:500;text-transform:none;letter-spacing:0;color:var(--mut)}
.b-critical .ic{color:var(--crit)}
.b-high .ic{color:var(--high)}
.b-medium .ic{color:var(--med)}
.b-low .ic{color:var(--low)}
.b-info .ic{color:var(--info)}
.f{border-top:1px solid var(--line-2);scroll-margin-top:16px}
.f summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:96px minmax(0,1fr) auto auto 18px;gap:12px;align-items:center;padding:11px 18px}
.f summary::-webkit-details-marker{display:none}
.f summary:hover{background:var(--canvas)}
.f summary .chip{justify-self:start}
.ft{font-weight:620;font-size:14.5px}
.fn{font:12.5px var(--mono);color:var(--mut);white-space:nowrap}
.chev{width:18px;height:18px;color:var(--mut);transition:transform .15s}
.f[open] .chev{transform:rotate(90deg)}
.card{padding:4px 18px 18px 126px}
.dobox{border-left:4px solid var(--brand);background:var(--brand-soft);padding:10px 16px;border-radius:0 8px 8px 0;margin-bottom:12px}
.dobox p{margin:0;font-size:14.5px;color:var(--ink)}
.k{font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--mut);margin-right:6px}
.dobox .k{display:block;color:var(--brand);margin-bottom:2px}
.hit{border:1px solid var(--line);border-radius:10px;margin-bottom:10px;overflow:hidden}
.hit-h{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;padding:9px 14px;background:var(--canvas);font-size:13.5px}
.hit-h .u{font-family:var(--mono);font-weight:600}
.src{margin-left:auto;color:var(--mut);font-size:12.5px}
.found{padding:10px 14px 0;font-size:14px;margin:0}
.oe{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px 14px 12px}
.oe div{border-radius:8px;padding:8px 10px;background:var(--line-2);min-width:0}
.oe .k{display:block;margin-bottom:3px}
.oe code{background:none;padding:0;font-size:12px;color:var(--ink)}
.oe div:only-child{grid-column:1/-1}
.loc{display:flex;flex-wrap:wrap;gap:4px 16px;padding:0 14px 12px;font-size:12.5px;color:var(--mut)}
.loc .u{color:var(--ink-2)}
.shared .found,.shared .oe,.shared .loc{padding-left:0;padding-right:0}
.shared .found{padding-top:0}
.meta{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:var(--mut);margin:6px 0 0}
.meta code{background:none;padding:0}
.mf{font-size:13px;color:var(--mut);margin:0 0 8px}
.pnote{display:none}
.tw{overflow-x:auto;margin:0 0 10px}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line-2);vertical-align:top}
td,td code{overflow-wrap:break-word}
code.p{overflow-wrap:anywhere}
.dt{min-width:7.5em}
th{font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--mut);border-bottom:1px solid var(--line)}
.n{text-align:right;white-space:nowrap}
.pages{margin:0}
.pages td:first-child{min-width:11em}
dl{display:grid;grid-template-columns:180px minmax(0,1fr);gap:7px 18px;margin:0 0 12px;font-size:14px}
dt{color:var(--mut)}
dd{margin:0;min-width:0;overflow-wrap:anywhere}
.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:0 0 14px}
.fig{background:var(--canvas);border-radius:8px;padding:10px 14px}
.fig b{display:block;font-size:22px;line-height:1.15}
.fig b.lg{font-size:16px;line-height:1.3}
.fig .w{white-space:nowrap}
.fig b+span{display:block;margin-top:2px;font-size:12px;line-height:1.35;color:var(--mut)}
.meta-p,.pad .meta-p{font-size:13px;color:var(--mut)}
ul.meta-p{display:block}
.layers{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.layer{padding:14px 16px;border-left:4px solid var(--line)}
.layer.on{border-left-color:var(--brand)}
.layer h3{font-size:14.5px}
.layer p{font-size:13.5px;margin:6px 0 0;color:var(--ink-2)}
.layer .src{display:block;margin:6px 0 0;color:var(--mut);font-size:12.5px}
.pill{display:inline-block;margin-top:6px;font-size:11px;font-weight:650;text-transform:uppercase;letter-spacing:.05em;color:var(--mut);border:1px dashed var(--mut);border-radius:999px;padding:1px 8px}
.on .pill{color:var(--brand);border:1px solid var(--brand)}
.rt{font-size:11px;font-weight:650;text-transform:uppercase;letter-spacing:.03em}
.rt-good{color:var(--low)}
.rt-mid{color:var(--med)}
.rt-poor{color:var(--crit)}
.recs{margin:0;padding-left:22px}
.recs li{margin-bottom:12px}
.recs h3{font-size:15px;margin:0 0 4px}
.method{display:grid;grid-template-columns:auto minmax(0,1fr);gap:16px}
.method svg{width:28px;height:28px;color:var(--brand);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.method p{font-size:14px;color:var(--ink-2)}
footer{grid-column:1/-1;border-top:1px solid var(--line);padding-top:14px;font-size:12px;color:var(--mut)}
footer code{background:none;padding:0}
@media screen and (max-width:1000px){
.shell{grid-template-columns:minmax(0,1fr)}
.idx{position:static;margin-top:20px;max-height:none}
.idx ol{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.idx a{background:var(--panel);border:1px solid var(--line);padding:4px 10px}
.glance,.fixes{grid-template-columns:minmax(0,1fr)}
}
@media screen and (max-width:640px){
.shell{padding:0 16px 40px;gap:0}
.top{margin:0 -16px;padding:0 16px}
.top-in{grid-template-columns:minmax(0,1fr);padding:22px 0 18px}
.stamp{text-align:left}
h1{font-size:21px}
.kpi b{font-size:26px}
.tiles{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.tile{padding:12px}
.tile-h{flex-direction:column;align-items:flex-start;gap:8px}
.ring{width:52px;height:52px}
.pad{padding:14px}
.f summary{grid-template-columns:minmax(0,1fr) auto 18px;gap:6px 10px;padding:12px 14px}
.f summary .chip{grid-column:1;grid-row:1}
.f summary .fn{grid-column:2;grid-row:1}
.f summary .chev{grid-column:3;grid-row:1}
.f summary .ft{grid-column:1/-1;grid-row:2}
.f summary .conf{grid-column:1/-1;grid-row:3;justify-self:start}
.card{padding:4px 14px 16px}
.oe{grid-template-columns:minmax(0,1fr)}
.src{margin-left:0}
.more li{grid-template-columns:24px minmax(0,1fr);padding:10px 14px}
.more .badges{grid-column:2;justify-content:flex-start}
.method{grid-template-columns:minmax(0,1fr)}
dl{grid-template-columns:minmax(0,1fr);gap:0}
dd{margin-bottom:8px}
.tw th,.tw td{min-width:7.5em}
}
@page{size:A4;margin:14mm 13mm}
@media print{
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{background:#fff;font-size:10pt}
.shell{display:block;padding:0;max-width:none}
.top{margin:0 0 14pt;padding:0;border-bottom:2px solid var(--ink)}
.idx,.chev{display:none}
main{padding:0}
details::details-content{content-visibility:visible;display:block}
.pnote{display:block;padding:0 18px 10px;font-size:9pt;color:var(--mut)}
.panel{border-color:#c9d0d9}
.tile,.fix,.kpi,.hit,.dobox,.oe,.f summary,.more li,.layer,.fig,tr{break-inside:avoid}
h2,h3,h4,.mod-h,.band,.lede{break-after:avoid}
h2,.lede{break-inside:avoid}
.tw{overflow:visible}
table{font-size:8.5pt}
th{letter-spacing:.03em;overflow-wrap:anywhere}
th.n{white-space:normal}
td,td code{overflow-wrap:anywhere}
td code{font-size:7.5pt}
h2::after{content:"";display:block;height:90pt;margin-bottom:-90pt}
.tile-h{flex-direction:column;align-items:flex-start;gap:6px}
.method{display:block}
.method svg{display:none}
thead{display:table-header-group}
.glance{grid-template-columns:1.4fr 1fr}
.fixes{grid-template-columns:repeat(3,1fr)}
.tiles{grid-template-columns:repeat(4,1fr)}
#findings{break-before:page}
a{color:inherit;text-decoration:none}
a.doc::after{content:" " attr(href);overflow-wrap:anywhere}
}
@supports selector(::details-content){.pnote{display:none !important}}
`;
