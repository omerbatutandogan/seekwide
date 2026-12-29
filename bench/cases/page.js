// A clean page for the labelled cases: complete metadata and enough text of its
// own that no check fires by accident. A case writes its own HTML where the
// markup is the point.

/**
 * @param {{title: string, path: string, body?: string, head?: string, lang?: string, description?: string, h1?: string,
 *          canonical?: string|null, status?: number, headers?: Record<string, string|string[]>}} options
 *   `canonical`: the page itself by default; null leaves it out.
 */
export function page({ title, path, body = '', head = '', lang = 'en', description, h1 = title, canonical = `{origin}${path}`, status = 200, headers = {} }) {
  return {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
    body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description ?? `What to know about ${title}, with times, prices and the people who run it.`}">
${canonical === null ? '' : `<link rel="canonical" href="${canonical}">`}
${head}
</head>
<body>
<main>
<h1>${h1}</h1>
${prose(title)}
${body}
</main>
</body>
</html>`,
  };
}

/**
 * About 120 words of plain English that differ from topic to topic.
 * @param {string} topic
 */
export function prose(topic) {
  return `<p>${topic} is what this page is about, and it says so in plain words. We started with ${topic} years ago, when the harbour still had one crane and two cafés, and have kept notes on it ever since.</p>
<p>People who ask about ${topic} mostly want three things: when it happens, what it costs and whom to call when the weather turns. All three are answered here, in that order, without a form to fill in first.</p>
<p>If you have been here before, not much about ${topic} has changed except the prices. If you are new, read to the end, then have a look at the other pages. They cover the parts of the town that ${topic} does not reach, and the walk between them takes about ten minutes.</p>`;
}
