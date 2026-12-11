/** Public links for Needle. */

export const REPO_URL = "https://github.com/Izey-Van-der-haeghen/needle";

/** "How Needle decides": the docs folder on GitHub. Moving the docs changes this line and docUrl only. */
export const DOCS_URL = `${REPO_URL}/blob/main/docs`;

/**
 * The public page that explains a finding. It carries the finding's ID and nothing else, never the
 * audited page's address. null for anything that doesn't have an ID's shape (lowercase words joined
 * by hyphens), so text from a page can't make a link of its own.
 * @param {string} id - a finding ID (FINDING_IDS in lib/findings.js)
 * @returns {string|null}
 */
export function docUrl(id) {
  return typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ? `${DOCS_URL}/findings/${id}.md` : null;
}

/**
 * The Chrome Web Store page, but only when Needle was installed from the store:
 * then its extension ID is the store ID. A copy loaded unpacked has another ID,
 * so it gets no store link (null).
 * @returns {Promise<string|null>}
 */
export async function storeUrl() {
  try {
    const self = await chrome.management?.getSelf?.();
    if (self?.installType === "normal") return `https://chromewebstore.google.com/detail/${chrome.runtime.id}`;
  } catch {}
  return null;
}
