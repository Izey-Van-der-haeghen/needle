// The SERP tab's results with their Compare boxes (step 15, C4), from a DataForSEO answer with the attempt in
// every string, sent on to Compare: the boxes' labels, the status line, and Compare's "From your Google search"
// line. The first result is the hostile competitor page, so the comparison draws. The answer comes from a stub
// in place of the worker, as from the reader's own login: nothing is sent.
export const boxes = ["serp-result"];

export async function visit({ hostile, COMPETITOR, drawn }) {
  await chrome.storage.local.set({ dfsLogin: "me@example.com", dfsPassword: "secret" });
  const send = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = (m) => {
    if (m?.type !== "FETCH_SERP") return send(m);
    const result = (position, url, domain) => ({ position, url, domain, title: `Result ${position}`, snippet: "About it", isFeaturedSnippet: false, rating: null });
    const data = hostile({ ...m.params, aiOverview: null, features: {}, cost: null,
      organic: [result(1, "https://www.rival.example/", "www.rival.example"), result(2, "https://second.example/a", "second.example"), result(3, "https://third.example/b", "third.example")] });
    data.organic[0].url = COMPETITOR;
    return Promise.resolve({ data });
  };
  try {
    document.getElementById("tab-serp").click();
    document.getElementById("serp-keyword").value = "bike repair";
    document.getElementById("run-serp").click();
    await drawn("serp-result", ".serp-pick");
    document.getElementById("serp-top3").click();
    document.getElementById("compare-result").innerHTML = "";
    document.getElementById("serp-compare").click();
    await drawn("compare-result", ".compare-table");
  } finally {
    chrome.runtime.sendMessage = send;
  }
}
