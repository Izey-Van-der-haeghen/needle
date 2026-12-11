// Step 2 of 1.1.0, shared plumbing: the tables popup.js's features register into (lib/registry.js), so a
// new feature adds a line instead of editing a shared else-if chain or loadOnpageAndTechnical.
import { describe, it, expect, vi } from "vitest";
import { handlerTable, hookList } from "../lib/registry.js";

describe("handlerTable: one handler per name", () => {
  it("gives back the handler added for a name, and nothing for another", () => {
    const t = handlerTable("copy");
    const fn = () => "x";
    t.add("title", fn);
    expect(t.get("title")).toBe(fn);
    expect(t.get("other")).toBeUndefined();
  });

  it("refuses a second handler for one name, naming both: two features must not share an id", () => {
    const t = handlerTable("click action");
    t.add("kw-check", () => {});
    expect(() => t.add("kw-check", () => {})).toThrow('Two click action handlers for "kw-check"');
  });

  it("an id that is a property of every object is just a name", () => {
    const t = handlerTable("click action");
    expect(t.get("constructor")).toBeUndefined();
    expect(t.get("__proto__")).toBeUndefined();
    t.add("toString", () => 1);
    expect(t.get("toString")()).toBe(1);
  });
});

describe("hookList: the audit's hook points", () => {
  it("runs every hook with the context, in the order they were added", () => {
    const hooks = hookList("afterOnpage");
    const seen = [];
    hooks.add((ctx) => seen.push(["a", ctx.n]));
    hooks.add((ctx) => seen.push(["b", ctx.n]));
    hooks.run({ n: 1 });
    expect(seen).toEqual([["a", 1], ["b", 1]]);
  });

  it("a hook that throws is reported, and the hooks after it still run", () => {
    const report = vi.fn();
    const hooks = hookList("afterTechnical", report);
    const later = vi.fn();
    hooks.add(() => { throw new Error("boom"); });
    hooks.add(later);
    expect(() => hooks.run({})).not.toThrow();
    expect(later).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0].message).toBe("boom");
  });

  it("a hook whose promise rejects is reported too, not left unhandled", async () => {
    const report = vi.fn();
    const hooks = hookList("onAuditStart", report);
    hooks.add(async () => { throw new Error("later boom"); });
    hooks.run({});
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());
    expect(report.mock.calls[0][0].message).toBe("later boom");
  });

  it("reports to the console by default, with the hook point's name", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const hooks = hookList("afterOnpage");
      hooks.add(() => { throw new Error("boom"); });
      hooks.run({});
      expect(spy).toHaveBeenCalledOnce();
      expect(spy.mock.calls[0][0]).toMatch(/afterOnpage/);
    } finally { spy.mockRestore(); }
  });
});
