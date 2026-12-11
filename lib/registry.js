// The tables popup.js's features register into, so a new feature adds a line of its own instead of
// editing a shared else-if chain or the body of loadOnpageAndTechnical (PLAN 2.7).

// One handler per name: a copy name (registerCopy) or a button id (onAction). A second handler for
// the same name throws at load time, because two features sharing an id would silently shadow one
// another. A Map, so "constructor" or "toString" are plain names, never Object.prototype's.
export function handlerTable(kind) {
  const handlers = new Map();
  return {
    add(name, fn) {
      if (handlers.has(name)) throw new Error(`Two ${kind} handlers for "${name}"`);
      handlers.set(name, fn);
    },
    get: (name) => handlers.get(name),
  };
}

// A hook point of the audit (onAuditStart, afterOnpage, afterTechnical). Hooks run in the order they
// were added; one that throws, or whose promise rejects, is reported and the rest still run, so a
// broken feature can't stop the audit or the features after it.
export function hookList(name, report = (err) => console.error(`Needle: a ${name} hook failed:`, err)) {
  const hooks = [];
  return {
    add: (fn) => { hooks.push(fn); },
    run(ctx) {
      for (const fn of hooks) {
        try {
          const out = fn(ctx);
          if (out && typeof out.then === "function") out.then(null, report);
        } catch (err) {
          report(err);
        }
      }
    },
  };
}
