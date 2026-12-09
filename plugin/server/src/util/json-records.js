// Splitting a JSON document that is one top-level object of records into its records, as its bytes arrive, so a
// document far larger than memory allows (Wordfence Intelligence's feed) is never held or parsed whole. Pure.

const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
/** Between the values of the top-level object: whitespace, `:`, `,` and the characters of a number, true, false or null. */
const BETWEEN = new Set([...' \t\r\n:,+-.0123456789eEtrufalsn'].map((char) => char.charCodeAt(0)));
const WHITESPACE = new Set([0x20, 0x09, 0x0d, 0x0a]);
const BOM = [0xef, 0xbb, 0xbf];

/**
 * @typedef {Object} RecordSplitter
 * @property {(chunk: Buffer) => void} write  Feed the next bytes; does nothing once `error` is set.
 * @property {() => void} end                 The document is complete; sets `error` when it ended inside the object.
 * @property {'not_object'|'malformed'|'truncated'|null} error
 * @property {{records: number, skipped: number, maxHeld: number}} stats  Records handed on, records skipped as too large,
 *   and the most bytes of one record held at once.
 */

/**
 * A splitter for `{"key": <record>, ...}`. Every value of the top-level object that is an object or an array is handed to
 * `onRecord` as its own bytes, whole, once its last byte arrived; other values (numbers, strings) are passed over. Bytes
 * are scanned, not decoded, so a multi-byte UTF-8 character split between two chunks is kept whole in the record's
 * bytes (UTF-8 never uses an ASCII byte inside a character). Only the record being read is held, at most
 * `maxRecordBytes` of it; a larger record is dropped and counted in `stats.skipped`. The structure between records is
 * checked lightly (a top-level object, nothing but JSON's separators and plain values between records, nothing after
 * it); each record's own syntax is for its consumer to check, with JSON.parse.
 * @param {{onRecord: (bytes: Buffer) => void, maxRecordBytes: number}} options
 * @returns {RecordSplitter}
 */
export function createRecordSplitter({ onRecord, maxRecordBytes }) {
  let started = false;
  let done = false;
  let bomAt = 0;
  let depth = 0;
  let inString = false;
  let escaped = false;
  /** @type {Buffer[]} */
  let parts = [];
  let held = 0;
  let capturing = false;
  let skipping = false;

  /** @type {RecordSplitter} */
  const splitter = {
    error: null,
    stats: { records: 0, skipped: 0, maxHeld: 0 },
    write(chunk) {
      if (splitter.error !== null) return;
      let start = capturing ? 0 : -1;
      /** @param {number} end Keep the record's bytes up to `end` (exclusive), unless it is too large. */
      const keep = (end) => {
        if (start < 0 || skipping) return;
        const length = end - start;
        if (held + length > maxRecordBytes) {
          skipping = true;
          parts = [];
          held = 0;
          return;
        }
        if (length > 0) parts.push(chunk.subarray(start, end));
        held += length;
        splitter.stats.maxHeld = Math.max(splitter.stats.maxHeld, held);
      };
      for (let i = 0; i < chunk.length; i += 1) {
        const byte = chunk[i];
        if (!started) {
          // A byte order mark is allowed before anything else.
          if (bomAt >= 0 && bomAt < BOM.length && byte === BOM[bomAt]) {
            bomAt += 1;
            continue;
          }
          bomAt = -1;
          if (WHITESPACE.has(byte)) continue;
          if (byte !== OPEN_BRACE) {
            splitter.error = 'not_object';
            return;
          }
          started = true;
          depth = 1;
          continue;
        }
        if (done) {
          if (!WHITESPACE.has(byte)) {
            splitter.error = 'malformed';
            return;
          }
          continue;
        }
        if (inString) {
          if (escaped) escaped = false;
          else if (byte === BACKSLASH) escaped = true;
          else if (byte === QUOTE) inString = false;
          continue;
        }
        if (byte === QUOTE) {
          inString = true;
          continue;
        }
        if (byte === OPEN_BRACE || byte === OPEN_BRACKET) {
          depth += 1;
          if (depth === 2) {
            capturing = true;
            skipping = false;
            start = i;
          }
          continue;
        }
        if (byte === CLOSE_BRACE || byte === CLOSE_BRACKET) {
          depth -= 1;
          if (depth === 1 && capturing) {
            keep(i + 1);
            if (skipping) splitter.stats.skipped += 1;
            else {
              const bytes = parts.length === 1 ? parts[0] : Buffer.concat(parts, held);
              splitter.stats.records += 1;
              parts = [];
              held = 0;
              onRecord(bytes);
            }
            parts = [];
            held = 0;
            capturing = false;
            skipping = false;
            start = -1;
          } else if (depth === 0) {
            if (byte !== CLOSE_BRACE) {
              splitter.error = 'malformed';
              return;
            }
            done = true;
          } else if (depth < 0) {
            splitter.error = 'malformed';
            return;
          }
          continue;
        }
        if (depth === 1 && !BETWEEN.has(byte)) {
          splitter.error = 'malformed';
          return;
        }
      }
      if (capturing) keep(chunk.length);
    },
    end() {
      if (splitter.error === null && !done) splitter.error = started ? 'truncated' : 'not_object';
    },
  };
  return splitter;
}
