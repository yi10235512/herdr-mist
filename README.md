# Mist

A dark "liquid glass" layout for [Herdr](https://herdr.dev): translucent rounded cards over a soft blue-violet gradient. See `RECIPE.md` for the details.

## Install

Paste this to your agent in Herdr:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/yi10235512/herdr-mist/tree/main
```

## Update

Herdr has no update step of its own, and asking an agent to "add this layout" again makes it rename the new copy. To update an installed Mist:

```
git clone --depth 1 https://github.com/yi10235512/herdr-mist /tmp/herdr-mist
sh /tmp/herdr-mist/scripts/update.sh --dry-run   # what would change
sh /tmp/herdr-mist/scripts/update.sh
```

It replaces the layout, the `mist-*`, `a11y` and `vault` mods, the theme and the background; a file that differs from yours is copied to `~/.config/herdr-app/.bak-mist-update-<time>/` first. It never touches `keys.json`, `mist-vault.json`, `mist-a11y/` or your other layouts and mods, and it deletes nothing. Or paste this to your agent:

```
Read ~/.config/herdr-app/AGENTS.md, then update my installed Mist layout from https://github.com/yi10235512/herdr-mist/tree/main. This is an update, not a new add: do not rename anything. Follow "Installation and updates" in its RECIPE.md, and keep my keys.json, mist-vault.json and mist-a11y.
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

`cmd-shift-b` (no prefix) closes the right panel (Files, Changes, Vault, A11y), or reopens the last one.

Clicking a file link in a terminal (`path`, `path:12`, relative or absolute) opens it in that nvim, starting and showing it first if needed. A bare filename such as `keys.json` is never passed to mods by Herdr, so write `./keys.json` or include a folder. URLs and missing files keep Herdr's usual behavior.

Clicking a file in the Files panel opens it in the same nvim (on the space's machine for a remote space). If nvim can't open it, a toast says why and the panel falls back to its read-only preview; failures are appended to `~/.local/share/mist-nvim/errors.log`.

nvim keeps running when its pane is hidden, so buffers and cursor stay. It needs `nvim` on your `PATH` on each machine you use it from (remote spaces start nvim there with `hc run --on`); its sockets live in `~/.local/share/mist-nvim/`.

## A11y reference (optional)

An **A11y** button next to Files and Changes opens a side panel with WCAG 2.2 and the ARIA Authoring Practices (APG: patterns, examples and practices) from w3.org, kept on your machine. The button only appears once the references are downloaded, so nothing is fetched unless you ask for it.

**To set it up:** `sh ~/.config/herdr-app/mods/a11y/setup.sh` asks first, then downloads the pages (about 9 MB, needs `curl`) to `~/.config/herdr-app/mist-a11y/` and installs the `a11y-reference` skill to `~/.claude/skills/` (Claude Code), so agents look pages up locally instead of from memory. `--status` shows what is installed. Agents installing this layout: see "Optional: A11y reference" in `RECIPE.md` (ask first, then `setup.sh --yes`).

If they say no, do nothing. Run `setup.sh` again later to add it, or `mods/a11y/sync.sh -f` to download every page again. Content is W3C's, used under the [W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).

`python3 -I tools/a11y-manifest.py` rebuilds the page list (`mods/a11y/manifest.json`, `index.tsv`, `urls.txt`) for maintainers.

In the A11y panel, `Ctrl/Cmd+F` or the magnifier next to the w3.org link searches the open page; the current match is filled, the others underlined.

## Vault (read-only notes)

A **Vault** button next to Files and Changes reads a folder of Markdown notes, like an Obsidian vault: folder tree, search over names and text (`#tag` filters by front-matter tags), `[[wikilinks]]`, and `Ctrl/Cmd+F` inside a note. Click **Choose folder…** the first time; the gear sets which folders to leave out (`Raw`, `drafts/*`, ...). The choice is kept in `~/.config/herdr-app/mist-vault.json`. It never writes to your notes.

## License

[Apache-2.0](LICENSE). Several mods (`mist-files`, `mist-side`, `mist-tabs`, `mist-pane`, `mist-menu`) are modified copies of mods from the Herdr app, also Apache-2.0; each carries a notice at the top and [NOTICE](NOTICE) lists them.
