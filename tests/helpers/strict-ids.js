// Vitest setupFiles (vitest.config.js). While this flag is set, addFinding in lib/findings.js throws on a
// finding ID that isn't in FINDING_INFO, so any test that makes collectFindings give an unregistered ID
// fails. The extension never sets it: there the finding is kept and a warning is logged.
globalThis.NEEDLE_STRICT_IDS = true;
