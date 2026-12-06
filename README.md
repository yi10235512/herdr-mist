# Mist

A dark "liquid glass" layout for [Herdr](https://herdr.dev): translucent rounded cards over a soft blue-violet gradient. See `RECIPE.md` for the details.

## Install

Paste this to your agent in Herdr:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/yi10235512/herdr-mist/tree/main
```

## Keys

Press `ctrl-b`, then a key (the footbar lists them). Press `ctrl-b` twice to send a real `ctrl-b` to the program.

| Key | Does |
| --- | --- |
| `c` | new tab |
| `%` / `"` | split right / split down |
| `x` | close pane |
| `hjkl` or arrows | focus left / down / up / right |
| `z` | zoom pane |
| `!` | move the focused pane into a tab of its own (its program keeps running) |
| `e` | show or hide a persistent nvim in a pane on the right, one per tab |

Clicking a file link in a terminal (`path`, `path:12`, relative or absolute) opens it in that nvim, starting and showing it first if needed. A bare filename such as `keys.json` is never passed to mods by Herdr, so write `./keys.json` or include a folder. URLs and missing files keep Herdr's usual behavior.

nvim keeps running when its pane is hidden, so buffers and cursor stay. It needs `nvim` on your `PATH`; its sockets live in `~/.local/share/mist-nvim/`.

## A11y reference (optional)

An **A11y** button next to Files and Changes opens a side panel with WCAG 2.2 and the ARIA Authoring Practices (APG: patterns, examples and practices) from w3.org, kept on your machine. The button only appears once the references are downloaded, so nothing is fetched unless you ask for it.

**For the agent installing this layout:** ask the person whether they want the A11y reference (about 9 MB from w3.org; useful if they build accessible UI). Only if they say yes:

1. `sh ~/.config/herdr-app/mods/a11y/sync.sh` (needs `curl`; the button appears within seconds of it finishing)
2. Copy `skills/a11y-reference/` from this repo into the agent's skills folder (for Claude Code: `~/.claude/skills/a11y-reference/`), so agents look the pages up locally instead of answering from memory.

If they say no, do nothing. Run `sync.sh` again later to add it, or to update (`sync.sh -f` downloads every page again). Content is W3C's, used under the [W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).

`python3 -I tools/a11y-manifest.py` rebuilds the page list (`mods/a11y/manifest.json`, `index.tsv`, `urls.txt`) for maintainers.
