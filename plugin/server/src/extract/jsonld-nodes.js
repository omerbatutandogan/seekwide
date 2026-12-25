// The objects of a JSON-LD block, and which of them describes a thing that another one names by its `@id`. Pure.

const MAX_DEPTH = 16;
const MAX_NODES = 10_000;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {boolean} A non-empty string. */
export const filled = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * Every object anywhere in parsed JSON-LD, in document order. The walk is
 * iterative and stops at `MAX_DEPTH` levels and `MAX_NODES` values.
 * @param {unknown} data
 * @returns {Generator<Record<string, unknown>>}
 */
export function* objectsIn(data) {
  /** @type {{value: unknown, depth: number}[]} */
  const stack = [{ value: data, depth: 0 }];
  for (let seen = 0; stack.length > 0 && seen < MAX_NODES; seen += 1) {
    const { value, depth } = /** @type {{value: unknown, depth: number}} */ (stack.pop());
    if (depth > MAX_DEPTH || (typeof value !== 'object' || value === null)) continue;
    const children = Array.isArray(value) ? value : Object.values(value);
    if (isObject(value)) yield value;
    for (let i = children.length - 1; i >= 0; i -= 1) {
      if (typeof children[i] === 'object' && children[i] !== null) stack.push({ value: children[i], depth: depth + 1 });
    }
  }
}

/**
 * The objects at the top level of parsed JSON-LD (the value, or each item of a top-level array) and in their `@graph`,
 * in document order.
 * @param {unknown} data
 * @returns {Record<string, unknown>[]}
 */
export function topNodes(data) {
  /** @type {Record<string, unknown>[]} */
  const nodes = [];
  for (const item of Array.isArray(data) ? data : [data]) {
    if (!isObject(item)) continue;
    nodes.push(item);
    const graph = item['@graph'];
    for (const node of Array.isArray(graph) ? graph : [graph]) if (isObject(node)) nodes.push(node);
  }
  return nodes;
}

/** @param {Record<string, unknown>} object @returns {string} Its `@id`, trimmed; empty when it has none. */
export const idOf = (object) => (typeof object['@id'] === 'string' ? object['@id'].trim() : '');

/**
 * The objects of a block with an `@id`: those at its top level and in its `@graph`, all of them, then those nested in
 * others as far as `objectsIn` looks. An object can be given twice.
 * @param {unknown} data
 * @returns {Record<string, unknown>[]}
 */
export const identified = (data) => [...topNodes(data), ...objectsIn(data)].filter((object) => idOf(object) !== '');

/**
 * How to read the objects of a block for what `gives` asks. An object that gives it is read as written; for any other the
 * function returned gives the first object with the same `@id` that does, or the object itself when none does. That
 * object is read whole and never mixed with the first: templates repeat an `@id`, so two objects with one `@id` can be two
 * branches of a business. The block is searched when the first object needs it, and only once, however many do.
 * @param {unknown} data
 * @param {(object: Record<string, unknown>) => boolean} gives
 * @returns {(value: unknown) => unknown} A value that is no object is returned as it is.
 */
export function describedIn(data, gives) {
  /** @type {Map<string, Record<string, unknown>>|undefined} by `@id` */
  let givers;
  const findGivers = () => {
    const found = new Map();
    for (const object of identified(data)) if (!found.has(idOf(object)) && gives(object)) found.set(idOf(object), object);
    return found;
  };
  return (value) => {
    if (!isObject(value) || idOf(value) === '' || gives(value)) return value;
    givers ??= findGivers();
    return givers.get(idOf(value)) ?? value;
  };
}
