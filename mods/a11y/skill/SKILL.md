---
name: a11y-reference
description: Look up WCAG 2.2 success criteria and ARIA Authoring Practices (APG) patterns, examples and practices from the local copy the Mist layout for Herdr keeps, instead of answering from memory. Use whenever the user discusses accessibility, a11y, WCAG, ARIA roles/states, keyboard interaction of a widget, contrast, focus management, or asks which pattern or criterion applies.
---

# A11y reference (local WCAG 2.2 + APG)

The Mist layout for Herdr can keep W3C's WCAG 2.2 Understanding pages and the APG patterns,
examples and practices on this machine, and shows them in its **A11y** side panel. When that copy
exists, read it rather than answering from memory: it is the exact text the user sees in the panel.

## 1. Check that it exists (always, first)

```sh
D="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mist-a11y"; test -f "$D/index.tsv" && cat "$D/NOTICE.txt" | head -1
```

The copy lives in Herdr's own folder, so it is only there while Herdr and the Mist layout are
installed and the user asked for it. If the check fails:

- Do not claim you looked anything up locally, and do not try to download it yourself.
- Tell the user once that the local A11y reference is not on this machine.
- Then either fetch the canonical w3.org page (below) with a web tool, or answer from memory and say so.
- To get the reference they need Herdr with the Mist layout, which downloads it on request.

If it exists, the first line is when it was last synced. The pages are W3C's published HTML at that date,
so for anything that may have changed since (new WCAG versions, APG edits), say which date you read.

## 2. Look things up

- Index: `$D/index.tsv`, tab separated: `kind  id  level  title  file`
  - WCAG ids are criterion numbers (`1.4.3`); level is `A`, `AA` or `AAA`
  - APG ids are pattern names (`dialog-modal`), `pattern/examples/name`, or `practices/name`
    (cross-cutting guidance: `practices/keyboard-interface`, `practices/names-and-descriptions`,
    `practices/landmark-regions`); level is `-`
- Find: `grep -i contrast "$D/index.tsv"`
- Read as text (the raw files are HTML with a lot of page chrome), using the script next to this file:
  `sh ~/.claude/skills/a11y-reference/read.sh 1.4.3` (an id, or words from the title)
- Quote the criterion text or the keyboard table rather than paraphrasing loosely.

## 3. How to cite

Cite with W3C's canonical URL so the user can open it:

- WCAG: `https://www.w3.org/WAI/WCAG22/Understanding/<slug>.html`
- APG pattern: `https://www.w3.org/WAI/ARIA/apg/patterns/<pattern>/`
- APG example: `https://www.w3.org/WAI/ARIA/apg/patterns/<pattern>/examples/<name>/`
- APG practice: `https://www.w3.org/WAI/ARIA/apg/practices/<name>/`

Every entry's slug and url is in `$D/urls.txt` (`file url` per line). In Herdr with the Mist layout,
clicking one of these links opens the A11y panel on that page; anywhere else it opens in a browser.
