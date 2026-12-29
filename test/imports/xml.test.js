// The parts of an Excel workbook are XML a stranger may have written. Here: which text the reader hands on, and XML that
// breaks off or is malformed. Attributes, nesting, entities and speed are tested in xlsx.test.js.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { walkXml } from '../../plugin/server/src/imports/xml.js';

const visitor = { open() {}, text() {} };

describe('walkXml: the text it hands on, and XML that breaks off or is malformed', () => {
  it('reads text and CDATA inside elements only, without comments and declarations', () => {
    /** @type {string[]} */
    const seen = [];
    walkXml('\ufeff<?xml version="1.0"?><!-- <b>no</b> --><a>x &amp; <![CDATA[<y> &amp;]]><!-- no --></a><![CDATA[no]]>\n', { text: (value) => seen.push(value) });
    assert.deepEqual(seen, ['x & ', '<y> &amp;']);
  });

  /** @type {[string, string, RegExp][]} */
  const cases = [
    ['a tag that never ends', '<a x="1"', /unterminated tag/],
    ['a quoted value that never ends', '<a x="1>', /unterminated tag/],
    ['a tag longer than 64 KiB', `<a x="${'x'.repeat(65_536)}"/>`, /tag that is too long/],
    ['a "<" in an attribute value', '<a x="<b>"/>', /attribute value with "<"/],
    ['a comment that never ends', '<a><!-- x ></a>', /unterminated comment/],
    ['CDATA that never ends', '<a><![CDATA[ x ></a>', /unterminated CDATA/],
    ['a declaration that never ends', '<?xml version="1.0"><a/>', /unterminated declaration/],
    ['a tag without a name', '<a>< b/></a>', /malformed tag/],
  ];
  for (const [name, xml, message] of cases) {
    it(`refuses ${name}`, () => assert.throws(() => walkXml(xml, visitor), (/** @type {any} */ error) => error instanceof ImportError && error.code === 'MALFORMED' && message.test(error.message)));
  }
});
