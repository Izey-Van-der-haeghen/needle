// robots.txt "Try a change" (step 6, X8): the site's robots.txt ends with a comment that would close a <textarea>
// written into HTML, with the attempt after it; the editor holds it as its value (tests/popup-robots-try-hostile-
// 1.1.0.test.js checks the value). The visit opens the editor, allows GPTBot in the edit and tests the page's path
// plus a line that is no web address, which holds the attempt: the result quotes that line, as text.

export const boxes = ["robots-try-result"];

/** robots.txt's last line: a comment with "</textarea>" and the attempt. */
export function serve(pages, { SITE, PAYLOAD }) {
  const robots = pages[`${SITE}/robots.txt`];
  robots.text = `${robots.text}# </textarea>${PAYLOAD}\n`;
}

export async function visit({ drawn, PAYLOAD }) {
  if (document.getElementById("robots-try-box").hidden) document.getElementById("robots-try").click();
  const type = (id, value) => {
    const field = document.getElementById(id);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  type("robots-try-text", `${document.getElementById("robots-try-text").value}\nUser-agent: GPTBot\nAllow: /\n`);
  type("robots-try-paths", `/repairs/\nx:${PAYLOAD}`);
  document.getElementById("robots-try-run").click();
  await drawn("robots-try-result", "p .tag");
}
