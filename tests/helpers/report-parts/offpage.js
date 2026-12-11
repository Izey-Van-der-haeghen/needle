// Speed & keywords: PageSpeed Insights and DataForSEO answered with an error text that is an injection
// attempt (an API's error message is text from another server).
export function reportInput({ PAYLOAD }) {
  return { offpage: { psi: null, psiError: PAYLOAD, dfs: null, dfsError: PAYLOAD } };
}
