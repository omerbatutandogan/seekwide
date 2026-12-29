// Serves the labelled cases and the speed site on 127.0.0.1. It takes routes as
// test/helpers/http-server.js does, and is a copy of it on purpose: the loop
// may edit test/, and what the benchmark serves must not change with it.

import http from 'node:http';

/**
 * @typedef {Object} Route
 * @property {number} [status]                    Defaults to 200 (or 302 when `redirect` is set).
 * @property {Record<string, string|string[]>} [headers]
 * @property {string|Buffer} [body]
 * @property {string} [redirect]                  Value for the Location header.
 */

/** @typedef {Route | ((req: http.IncomingMessage, res: http.ServerResponse, ctx: {origin: string}) => void)} RouteHandler */

const NOT_FOUND = { status: 404, body: '<!doctype html><html lang="en"><head><title>Not found</title></head><body><h1>Not found</h1></body></html>' };

/**
 * Start a server whose answers are defined by `routes`.
 *
 * Keys are matched against the request target (path plus query) first and the
 * path alone second. `{origin}` inside a string body or header value is
 * replaced with the server's origin. Unknown paths answer 404.
 * @param {Record<string, RouteHandler>} routes
 * @returns {Promise<{origin: string, close: () => Promise<void>}>}
 */
export async function startServer(routes) {
  let origin = '';
  /** @param {string} value */
  const fill = (value) => value.replaceAll('{origin}', origin);
  // A map, so that a request never finds what every object inherits, such as `constructor`.
  const answers = new Map(Object.entries(routes));

  const server = http.createServer((req, res) => {
    const target = req.url ?? '/';
    const route = answers.get(target) ?? answers.get(target.split('?')[0]) ?? NOT_FOUND;
    if (typeof route === 'function') {
      route(req, res, { origin });
      return;
    }
    /** @type {Record<string, string|string[]>} */
    const headers = {};
    for (const [name, value] of Object.entries(route.headers ?? {})) headers[name.toLowerCase()] = Array.isArray(value) ? value.map(fill) : fill(value);
    if (route.redirect !== undefined) headers.location = fill(route.redirect);
    if (route.body !== undefined && headers['content-type'] === undefined) headers['content-type'] = 'text/html; charset=utf-8';
    res.writeHead(route.status ?? (route.redirect !== undefined ? 302 : 200), headers);
    if (req.method === 'HEAD' || route.body === undefined) res.end();
    else res.end(typeof route.body === 'string' ? fill(route.body) : route.body);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  origin = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;

  return {
    origin,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
