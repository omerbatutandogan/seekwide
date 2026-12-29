import { page } from '../page.js';

const PATHS = ['/boathouse', '/events', '/choir', '/archive', '/recipes', '/search'];
const block = (text) => `<script type="application/ld+json">${text}</script>`;

export default {
  id: 'json-ld-syntax',
  about: 'JSON-LD that templates break (escaped quotes, a trailing comma, a line break in a text, CDATA marks), and script blocks that only look broken.',
  source: [
    'docs/CHECKS-SPEC.md: seo.structured_data.invalid_json',
    'https://www.rfc-editor.org/rfc/rfc8259',
    'https://html.spec.whatwg.org/multipage/parsing.html#script-data-state',
  ],
  routes: {
    '/': page({ title: 'Village hall of Brackwater', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Hall: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/boathouse': page({
      title: 'Hire the boathouse',
      path: '/boathouse',
      head: block('{&quot;@context&quot;:&quot;https://schema.org&quot;,&quot;@type&quot;:&quot;Place&quot;,&quot;name&quot;:&quot;The boathouse&quot;}'),
    }),
    '/events': page({
      title: 'Events in the hall',
      path: '/events',
      head: `${block('{"@context":"https://schema.org","@type":"WebSite","name":"Village hall","url":"{origin}/"}')}
${block(`{
  "@context": "https://schema.org",
  "@type": "Event",
  "name": "Net mending evening",
  "startDate": "2027-02-03T19:00:00+00:00",
}`)}`,
    }),
    '/choir': page({
      title: 'The harbour choir',
      path: '/choir',
      head: block(`{
  "@context": "https://schema.org",
  "@type": "MusicGroup",
  "name": "The harbour choir",
  "description": "We sing on Tuesdays.
Come and listen."
}`),
    }),
    '/archive': page({
      title: 'Archive of the hall',
      path: '/archive',
      head: block(`
//<![CDATA[
{"@context":"https://schema.org","@type":"ArchiveComponent","name":"Letters and maps"}
//]]>
`),
    }),
    '/recipes': page({
      title: 'Soup from the hall kitchen',
      path: '/recipes',
      head: block(String.raw`

  [ {"@context":"https:\/\/schema.org","@type":"Recipe","name":"Fish & leek soup","description":"<p>Serves four &amp; tastes better the next day<\/p>","recipeIngredient":["2 leeks","the cook\u2019s stock, 1\u00a0l"],"image":["https:\/\/img.hall.example\/soup.jpg?w=600&h=400"]} ]

`),
    }),
    '/search': page({
      title: 'Search the hall programme',
      path: '/search',
      head: `<!-- ${block('{"@context":"https://schema.org","@type":"WebSite",}')} -->
<script type="application/json" id="settings">{ "perPage": 10, "sort": 'date', }</script>
<script type="text/x-template" id="hit"><li>{{ title }}, {{ date }}</li></script>`,
    }),
  },
  expect: [
    { check: 'seo.structured_data.invalid_json', path: '/boathouse', result: 'fail', why: 'Text in a script element is not entity-decoded, so the block begins with {&quot; and is no JSON.' },
    { check: 'seo.structured_data.invalid_json', path: '/events', match: 'jsonld[2]', result: 'fail', why: 'JSON allows no comma after the last member of an object.' },
    { check: 'seo.structured_data.invalid_json', path: '/events', match: 'jsonld[1]', result: 'quiet', why: 'The first block of the page is valid JSON.' },
    { check: 'seo.structured_data.invalid_json', path: '/choir', result: 'fail', why: 'A line break inside a JSON string must be written as \\n; control characters are not allowed there.' },
    { check: 'seo.structured_data.invalid_json', path: '/archive', result: 'fail', why: 'JSON has no comments, so the CDATA lines around the object make the block invalid.' },
    { check: 'seo.structured_data.invalid_json', path: '/recipes', result: 'quiet', why: 'White space around an array, escaped slashes, \\u escapes and a plain & are all valid JSON.' },
    { check: 'seo.structured_data.invalid_json', path: '/search', result: 'quiet', why: 'One script is in a comment, the others are application/json and a template: none is a JSON-LD block of the page.' },
  ],
};
