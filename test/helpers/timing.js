// Timing guards for the tests. They exist to catch super-linear (quadratic or
// worse) behaviour on hostile input, not to benchmark: a runner that is ten
// times slower than a laptop, or one that stalls a test for a moment, must
// not fail them, and a regression to quadratic time must still fail them by
// a wide margin.
//
// Choosing a budget:
//   1. Measure the guarded call here, several times: `ms`.
//   2. Estimate what the bad case would cost on the same input: a quadratic
//      pass over n characters takes about n * n / 1e9 seconds, so 1,000,000
//      characters take minutes. Better, run the old or the unguarded code
//      once and write down what it took.
//   3. Set the budget to at least 20 times `ms` (and at least 200 ms: Windows
//      counts CPU time in steps of about 15.6 ms, so time many short calls
//      together), and far below the bad case.
//   4. When no budget fits both, make the input bigger or smaller until one
//      does, and keep the call itself under a second here.
//   5. When the bad case is only ten times the good one, no fixed budget is
//      safe on a slow runner. Time a control of the same size first (the same
//      markup without the feature, or a smaller input) and compare: the
//      budget is a few times the control plus a small allowance, so the
//      speed of the machine cancels out.
// Time is CPU time of this process, not wall-clock time, so a busy machine
// does not change it.

import assert from 'node:assert/strict';

/** CPU time this process has used so far, in milliseconds (user and system). */
export function cpuNow() {
  const usage = process.cpuUsage();
  return (usage.user + usage.system) / 1000;
}

/**
 * CPU time of a call, in milliseconds. A call that throws fails the test, or,
 * with `ignoreErrors`, is timed up to the throw: the limits under test often
 * end in one, and the test asserts that separately.
 * @param {() => unknown} call
 * @param {{ignoreErrors?: boolean}} [options]
 */
export function cpuMs(call, { ignoreErrors = false } = {}) {
  const start = cpuNow();
  try {
    call();
  } catch (error) {
    if (!ignoreErrors) throw error;
  }
  return cpuNow() - start;
}

/**
 * CPU time of an asynchronous call, in milliseconds, with the same rule for a
 * call that rejects.
 * @param {() => Promise<unknown>} call
 * @param {{ignoreErrors?: boolean}} [options]
 */
export async function cpuMsAsync(call, { ignoreErrors = false } = {}) {
  const start = cpuNow();
  try {
    await call();
  } catch (error) {
    if (!ignoreErrors) throw error;
  }
  return cpuNow() - start;
}

/**
 * Fail when `spent` is not under `budget`, with both in the message.
 * @param {number} spent  Milliseconds.
 * @param {number} budget  Milliseconds.
 * @param {string} what  What was timed.
 */
export function assertWithin(spent, budget, what) {
  assert.ok(spent < budget, `${what}: took ${Math.round(spent)} ms of CPU time, more than the budget of ${Math.round(budget)} ms`);
}
