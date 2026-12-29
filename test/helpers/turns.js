// Helpers for tests of long loops over addresses: does other work of the
// server get a turn between two of them, and what is robots.txt asked?

import { createRobotsCache } from '../../plugin/server/src/net/robots-cache.js';

/** @import { RobotsCache } from '../../plugin/server/src/net/robots-cache.js' */

/**
 * Run `work` while other work takes every turn of the event loop it is given.
 * `turn()` is the number of the turn that is running.
 * @template T @param {(turn: () => number) => Promise<T>} work @returns {Promise<T>}
 */
export async function besideOtherWork(work) {
  let turns = 0;
  let running = true;
  const other = () => {
    turns += 1;
    if (running) setImmediate(other);
  };
  setImmediate(other);
  try {
    return await work(() => turns);
  } finally {
    running = false;
  }
}

/**
 * A robots.txt cache whose files call `onAsk(url)` each time they are asked whether Seekwide may request an address.
 * @param {(url: string) => void} onAsk
 * @returns {RobotsCache}
 */
export function robotsTellingWhenAsked(onAsk) {
  const cache = createRobotsCache();
  return {
    get: async (key, load) => {
      const read = await cache.get(key, load);
      const isAllowed = (/** @type {string} */ url) => {
        onAsk(url);
        return read.robots.isAllowed(url);
      };
      return { ...read, robots: { ...read.robots, isAllowed } };
    },
  };
}
