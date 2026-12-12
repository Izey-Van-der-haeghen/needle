// Step 6 of 1.1.0 (X8, ai-verdict review correction 5): isAllowedByRobots takes a deadline, so the robots.txt
// tester's budget caps every call. Without it a call sets its own: ROBOTS_MATCH_MS per file and path, and never
// less than ROBOTS_BOT_MS per crawler, so one tested path could hold the popup for over a second whatever the
// tester's budget said. The deadline only ever shortens a call's time; a file the call hasn't read yet is not
// read once the deadline has passed (workFor), and gets no verdict. Clocks are mocked: no wall-clock limits.
import { describe, it, expect, vi, afterEach } from "vitest";
import * as robots from "../lib/robots.js";
import { isAllowedByRobots, ROBOTS_MATCH_MS, ROBOTS_BOT_MS } from "../lib/robots.js";

const UNCHECKED = { allowed: null, rule: null, unchecked: true };

let cases = 0;
/** A robots.txt no earlier call has read: lib/robots.js remembers the last file and path. */
const fresh = (text) => `# deadline case ${++cases}\n${text}`;

// 1,500 rules that each take a search (the path holds every character they use) and don't match: more than
// ROBOTS_MATCH_MS of searches with a clock that moves 1 ms at every look.
const SLOW = `User-agent: *\n${Array.from({ length: 1500 }, (_, i) => `Disallow: /*zz${i.toString(2).padStart(11, "0").replace(/0/g, "a").replace(/1/g, "b")}`).join("\n")}\n`;
const PATH = `/${"ab".repeat(50)}xyz`;

let clock = 0;
/** A clock that moves 1 ms at every look: each search lib/robots.js starts costs 1 ms. */
const tick = () => vi.spyOn(performance, "now").mockImplementation(() => (clock += 1));
/** The mocked time fn took. */
function timed(fn) {
  const start = clock;
  const result = fn();
  return { result, ms: clock - start };
}

afterEach(() => vi.restoreAllMocks());

describe("isAllowedByRobots with a deadline (the robots.txt tester's budget)", () => {
  it("stops at the deadline it is given, long before its own limit", () => {
    tick();
    // Without a deadline: the file's own limit, ROBOTS_MATCH_MS.
    const own = timed(() => isAllowedByRobots(fresh(SLOW), PATH, "googlebot"));
    expect(own.result).toEqual(UNCHECKED);
    expect(own.ms).toBeGreaterThanOrEqual(ROBOTS_MATCH_MS);
    // With one 50 ms away: no verdict either, but after 50 ms, not a second.
    const capped = timed(() => isAllowedByRobots(fresh(SLOW), PATH, "googlebot", null, { deadline: performance.now() + 50 }));
    expect(capped.result).toEqual(UNCHECKED);
    expect(capped.ms).toBeLessThanOrEqual(55);
  });

  it("gives the next crawler no ROBOTS_BOT_MS past the deadline", () => {
    tick();
    const text = fresh(SLOW);
    isAllowedByRobots(text, PATH, "googlebot"); // uses up the file's time for this path
    // Without a deadline, the next crawler still gets ROBOTS_BOT_MS of its own.
    expect(timed(() => isAllowedByRobots(text, PATH, "GPTBot")).ms).toBeGreaterThanOrEqual(ROBOTS_BOT_MS);
    // With the deadline reached, it gets no more time than the look that finds it reached.
    const late = timed(() => isAllowedByRobots(text, PATH, "ClaudeBot", null, { deadline: performance.now() }));
    expect(late.result).toEqual(UNCHECKED);
    expect(late.ms).toBeLessThan(ROBOTS_BOT_MS);
  });

  it("doesn't read a file it hasn't read yet once the deadline has passed, and gives no verdict for it", () => {
    tick();
    const parse = vi.spyOn(robots, "parseRobots");
    const text = fresh("User-agent: *\nDisallow: /\n");
    expect(isAllowedByRobots(text, "/a", "googlebot", null, { deadline: performance.now() - 1 })).toEqual(UNCHECKED);
    expect(parse).not.toHaveBeenCalled();
    // Without the deadline the same question has its answer, and the file is read once.
    expect(isAllowedByRobots(text, "/a", "googlebot")).toEqual({ allowed: false, rule: "Disallow: /" });
    expect(parse).toHaveBeenCalledTimes(1);
    // Read already, a verdict that needs no search is given past the deadline too, as every verdict given
    // is the one without a limit.
    expect(isAllowedByRobots(text, "/a", "GPTBot", null, { deadline: performance.now() - 1 })).toEqual({ allowed: false, rule: "Disallow: /" });
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("changes nothing when the deadline is later than the call's own limit", () => {
    tick();
    const far = timed(() => isAllowedByRobots(fresh(SLOW), PATH, "googlebot", null, { deadline: performance.now() + 10 * ROBOTS_MATCH_MS }));
    expect(far.result).toEqual(UNCHECKED);
    expect(far.ms).toBeGreaterThanOrEqual(ROBOTS_MATCH_MS);
    expect(far.ms).toBeLessThan(2 * ROBOTS_MATCH_MS);
    // And the answers themselves are the ones without a deadline.
    const text = fresh("User-agent: *\nDisallow: /private/\nAllow: /private/open/\n");
    for (const path of ["/private/x", "/private/open/y", "/public"]) {
      expect(isAllowedByRobots(text, path, "Bingbot", "msnbot", { deadline: performance.now() + 1000 })).toEqual(isAllowedByRobots(text, path, "Bingbot", "msnbot"));
    }
  });
});
