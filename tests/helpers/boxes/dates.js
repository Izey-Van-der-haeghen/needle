// The AI tab's "Dates on this page" (X14, step 21): the dates the page shows, its structured data's and its
// article: meta tags', by source. The page shows two dates whose text, label and datetime carry the attempt,
// and its meta tags hold it too; the table draws each as text. These onpage fields reach the report's dates
// table as well (its AI section), so the report needs no file of its own.
export const boxes = ["dates-block"];

export function onpage({ hostile }) {
  return {
    visibleDates: [
      { i: 0, ...hostile({ datetime: "2026-11-03T09:00:00+01:00", text: "3 November 2026", label: "Posted" }), role: "published", visible: true },
      { i: 1, ...hostile({ datetime: "2026-11-20", text: "20 November 2026", label: "Updated" }), role: "modified", visible: true }
    ],
    metaDates: hostile({ published: "2026-11-03T08:00:00+00:00", modified: "2026-11-20" })
  };
}

export async function visit({ drawn }) {
  await drawn("dates-block", "table");
}
