# Bing no longer reads noarchive or nocache for Copilot

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `copilot-legacy` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*noarchive, after 1 March 2027*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*nocache, after 1 March 2027*

> **nocache no longer limits what Copilot shows of this page**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*After 1 March 2027, with ai-grounding:disallow on the page*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule: Bingbot ai-grounding:disallow on this page already asks Bing to keep it out of Copilot answers.

*From 1 February 2027, with a new rule on the page*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. This page has one.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*From 1 February 2027, with an ai-training group in robots.txt*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. This site's robots.txt has an ai-training group (\_\_usage\_ai-training).
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

<!-- /generated -->

## When Needle shows it

Not written yet. <!-- TODO: the exact condition, what Needle can't see, and the findings next to it. -->

## How to fix it

Not written yet. <!-- TODO: the steps, with an example. -->

## Sources

Not written yet. <!-- TODO: one bullet per source: the page title as a link, a quote word for word and "Checked D Month YYYY"; or "No official source: this is Needle's own rule, because …". -->
