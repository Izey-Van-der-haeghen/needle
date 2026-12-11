// The test pattern for a stale answer, in the real popup (tests/helpers/popup-harness.js).
//
// An answer that arrives after Refresh, or after the side panel moved to another tab, belongs to an audit
// that is over. popup.js takes a ticket (auditTicket()) before a check's first await and drops the answer
// when ticket.stale is true. To prove a guard:
//
//   const access = holdNext(chrome.permissions, "contains", true); // hold the check's first await
//   document.getElementById("check-broken").click();               // start the check
//   await startNewAudit();                                         // Refresh: a new audit starts and ends
//   access.release();                                              // only now the old answer arrives
//   await settle();
//   expect(…nothing of the old check drawn, announced or requested…);
//
// A check has a second place to hold: its answer, after the request went out. Hold the worker's answer
// with the runtime handlers given to loadPopup (holdNext(runtime, "CHECK_LINKS", {data})), or the network
// with holdNext(globalThis, "fetch", response); answer.fail(error) makes the held call fail instead.
//
// Then break the guard on purpose once (drop its ticket.stale check) and see the test fail.
import { vi } from "vitest";

/**
 * The next call of obj[method] waits until release() or fail(error); calls after it answer as before.
 * @param {Object} obj
 * @param {string} method
 * @param {*} value - what the held call answers once released
 * @returns {{release: () => void, fail: (error: Error) => void, called: () => boolean}}
 */
export function holdNext(obj, method, value) {
  const original = obj[method];
  let release;
  let fail;
  let wasCalled = false;
  const answer = new Promise((resolve, reject) => { release = () => resolve(value); fail = reject; });
  obj[method] = () => {
    wasCalled = true;
    obj[method] = original;
    return answer;
  };
  return { release: () => release(), fail: (error) => fail(error), called: () => wasCalled };
}

/** Press Refresh in the On-page tab and wait until the new audit has finished: the report button is
 *  back and "Page analysed" is said (announce() says it 30 ms after it is called). */
export async function startNewAudit() {
  const report = document.getElementById("export-audit-header");
  const status = document.getElementById("sr-status");
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  if (!report.hidden) throw new Error("Refresh did not start a new audit");
  status.textContent = "";
  await vi.waitFor(() => {
    if (report.hidden) throw new Error("the new audit has not finished");
    if (!/^Page analysed/.test(status.textContent)) throw new Error("the new audit has not said its result");
  }, { timeout: 3000 });
}

/** Let answers that were released arrive and be drawn. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
