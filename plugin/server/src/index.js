#!/usr/bin/env node
// Entry point. Check the Node version before anything else is loaded, so an
// old Node prints what to do instead of failing somewhere inside the server
// (npx does not enforce package.json's "engines"). This file must parse and
// run on old versions: no static imports and no top-level await.

const REQUIRED_MAJOR = 22;
const major = Number(process.versions.node.split('.')[0]);
if (major < REQUIRED_MAJOR) {
  process.stderr.write(
    `Seekwide needs Node.js ${REQUIRED_MAJOR} or newer; this is Node.js ${process.versions.node}. ` +
      'Install a current Node.js from https://nodejs.org and restart your MCP client.\n',
  );
  // exitCode rather than exit(), so the message is written out in full before Node stops.
  process.exitCode = 1;
} else {
  import('./main.js').catch((error) => {
    process.stderr.write(`Seekwide could not start: ${(error && error.stack) || error}\n`);
    process.exitCode = 1;
  });
}
