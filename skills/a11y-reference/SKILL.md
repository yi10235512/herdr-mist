---
name: a11y-reference
description: Look up WCAG 2.2 success criteria and ARIA Authoring Practices (APG) patterns from the local copy the Mist layout keeps, instead of answering from memory. Use whenever the user discusses accessibility, a11y, WCAG, ARIA roles/states, keyboard interaction of a widget, contrast, focus management, or asks which pattern or criterion applies.
---

# A11y reference (local WCAG 2.2 + APG)

The Mist Herdr layout can keep W3C's WCAG 2.2 Understanding pages and the APG patterns,
examples and practices on this machine, and shows them in its **A11y** side panel. Read them from there
rather than from memory: they are the exact text the user sees in the panel.

## Where it is

- Data: `~/.local/share/mist-a11y/` (`wcag/<slug>.html`, `apg/<pattern>.html`, `apg/<pattern>/examples/<name>.html`, `apg/practices/<name>.html`)
- Index: `~/.local/share/mist-a11y/index.tsv`, tab separated: `kind  id  level  title  file`
  - WCAG ids are criterion numbers (`1.4.3`), level is `A`, `AA` or `AAA`
  - APG ids are pattern names (`dialog-modal`), `pattern/examples/name`, or `practices/name` (cross-cutting guidance: `practices/keyboard-interface`, `practices/names-and-descriptions`, `practices/landmark-regions`); level is `-`
- If that folder does not exist, the user has not asked for the reference. Say so and offer
  `sh ~/.config/herdr-app/mods/a11y/sync.sh` (a ~9 MB download from w3.org). Do not run it unasked.

## How to use it

1. Find the page: `grep -i 'contrast' ~/.local/share/mist-a11y/index.tsv`
2. Read it as text (the raw files are HTML with a lot of page chrome):
   `sh ~/.config/herdr-app/mods/a11y/read.sh 1.4.3` (or a word from the title, or `dialog-modal`)
3. Answer from what you read. Quote the criterion text or the keyboard table rather than paraphrasing loosely.

## How to cite

Cite with W3C's canonical URL so the user can open it:

- WCAG: `https://www.w3.org/WAI/WCAG22/Understanding/<slug>.html`
- APG pattern: `https://www.w3.org/WAI/ARIA/apg/patterns/<pattern>/`
- APG example: `https://www.w3.org/WAI/ARIA/apg/patterns/<pattern>/examples/<name>/`
- APG practice: `https://www.w3.org/WAI/ARIA/apg/practices/<name>/`

The slug and url for every entry are in `~/.local/share/mist-a11y/urls.txt` (`file url` per line).
In Herdr with the Mist layout, clicking one of these links opens the A11y panel on that page.
