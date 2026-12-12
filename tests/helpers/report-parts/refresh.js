// The report's Refresh header row (X5, step 8). The report's server check has no server view (the popup
// builds it from the server HTML), so its Meta refresh row reads the view report-parts/crawler-view.js
// gives, which has no refresh. This gives the server's answer a Refresh header instead, whose address the
// URL parser keeps as written ("x:" and the attempt without spaces): the row draws it, and the report's
// Fix this first quotes it in meta-refresh's why. (boxes/refresh.js serves a meta refresh, for the popup.)
export function reportInput({ PAYLOAD_NO_SPACE }) {
  return { technical: { headers: { refresh: `5; url=x:${PAYLOAD_NO_SPACE}` } } };
}
