// Compare: the comparison table, from a competitor page full of injection attempts (hostileFetch answers
// for kit.COMPETITOR).
export const boxes = ["compare-result"];

export async function visit({ COMPETITOR, drawn }) {
  document.querySelector('.competitor-url[data-idx="0"]').value = COMPETITOR;
  document.getElementById("run-compare").click();
  await drawn("compare-result", ".compare-table");
}
