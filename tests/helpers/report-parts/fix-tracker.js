// The fix tracker (step 17, X3): "Since your audit of …" under Fix this first's heading, with its Fixed and New
// lists. The popup's comparison names findings by FINDING_INFO's names, never
// page text; this forged one has an injection attempt in every field, so the report's escaping is what counts.
export function reportInput({ PAYLOAD }) {
  return {
    tracker: {
      since: new Date(2027, 1, 1, 12).getTime(), updatedFrom: PAYLOAD, updatedTo: PAYLOAD,
      fixed: [{ id: PAYLOAD, name: `${PAYLOAD}fixed`, before: PAYLOAD, site: false }, { id: "ai-blocked", name: `${PAYLOAD}site`, before: 1, site: true }],
      added: [{ id: "title-long", name: `${PAYLOAD}new`, after: PAYLOAD, site: false }],
      open: [{ id: PAYLOAD, name: `${PAYLOAD}open`, before: PAYLOAD, after: 1, site: false }],
      notCompared: [{ id: PAYLOAD, name: `${PAYLOAD}nc`, why: PAYLOAD }]
    }
  };
}
