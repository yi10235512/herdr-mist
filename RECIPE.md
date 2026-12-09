# Mist

A dark "liquid glass" layout for Herdr: translucent rounded cards floating over a soft blue-violet gradient. Left sidebar (search, spaces, agents), a tab bar card on top, the terminal area in the middle, a footbar at the bottom, and an optional Files / Changes panel on the right.

## What you see

- **Window:** the background image `backgrounds/mist.png` (cover), 8px padding, 6px gap between cards, no title bar; traffic lights at `[22, 24]`.
- **Sidebar (260px):** a `chrome` card, 1px `border`, radius 12. Top row: a search field ("Search or run", opens the palette) and the sidebar toggle. Below: Spaces list with a `+`, then Agents grouped by status (Working, Blocked, ...). Bottom row: just a Settings gear on the right (accent dot when an update is ready); machines are managed in Settings, so there is no machine selector.
- **Tab bar:** a card with tabs, `+` (opens the New menu), and Files / Changes toggles on the right.
- **Panes:** each pane is a card with its own header; terminals use `terminal_padding [14, 10]` and a transparent terminal background so the card colour shows.
- **Footbar:** current folder and branch on the left; "need you" count, the palette hint, date and clock on the right. 18px side margins.
- **Right panel:** Files / Changes, hidden until toggled. A **Vault** button joins them (a read-only reader for a folder of Markdown notes, set up in the panel itself), and an **A11y** button only after the optional download below.
- **Colours:** `themes/mist-dark.json` only. Translucent: `chrome #15171d4d`, `input #1c1f268c`, `border #ffffff1f`, `raised #ffffff1c`, `popover #2b2f3df5`, `surface #24272ef7`. The layout is dark only: it pins `"theme": "mist-dark"`.

## How it behaves

- Agent status (working, blocked, done, idle) shows as a coloured dot / spinner on the space and the agent row.
- Keys after `ctrl-b` (the footbar lists them): `c` new tab, `%` / `"` split, `x` close, `hjkl` focus, `z` zoom, `!` move the pane into its own tab, `e` show or hide a persistent nvim pane on the right. Clicking a file link in a terminal opens it in that nvim (needs `nvim` on the `PATH`).
- `ctrl-b` opens the footbar prefix mode (`mist-bar.open`); a second `ctrl-b` sends the prefix through (`keys.json`).
- The `+` menu (`mist-menu`) paints an opaque copy of the background gradient first and then a translucent card on top, so no pane text shows through.

## Built from

- `layouts/mist.json`: root column/row tree. Mods used: `mist-side` (sidebar; `part` props `top`, `lists`, `gear`), `mist-tabs` (tab bar and `+` menu via `mist-menu`), `mist-pane` (pane headers), `mist-bar` (footbar), plus Herdr's own `files` and `changes`.
- It also relies on Herdr's built-in `agents` and `menu` mods.
- Keep the node tree under 16 levels of nesting.
- `keys.json` holds only the `ctrl-b` bindings and `cmd-b` (`mist-side.toggle`, the same fold as the sidebar button); merge them into your own, asking before replacing a key you already use.

## Vault panel

The Vault button opens a read-only Markdown reader (an Obsidian-style vault). Until a folder is chosen it shows a "Choose folder…" button (the system folder picker); the choice and the excluded folders are saved to `<Herdr folder>/mist-vault.json` (`{"path": "...", "exclude": ["Raw"]}`; the gear in the panel edits both). It shows a folder tree, searches names and text (`#tag` filters by front-matter tags), renders `[[wikilinks]]`, and has find-in-note (Ctrl/Cmd+F). It follows changes on disk. It never writes to the notes and never touches the network; it reads files under the chosen folder and lists them with `find` (`sh`) or PowerShell on Windows. Nothing to ask the person: it does nothing until they pick a folder.

## Optional: A11y reference

The A11y panel (WCAG 2.2 and the ARIA Authoring Practices, for people who build accessible UI) works from local copies of w3.org pages. **Ask the person first. Do not download anything unasked.** Tell them what it does: about 9 MB from w3.org, saved to `<Herdr folder>/mist-a11y/`, and it installs the `a11y-reference` skill to `~/.claude/skills/` (outside the Herdr folder; Claude Code only) so agents look pages up locally instead of from memory.

Only if they say yes: `sh <Herdr folder>/mods/a11y/setup.sh --yes` (needs `curl`). The A11y button appears within seconds. If they say no, do nothing; `setup.sh` can be run later (without `--yes` it asks by itself, and refuses to run without a terminal). `setup.sh --status` shows what is installed. If you renamed the `a11y` mod folder, rename the `mods/a11y/` paths in `mist-tabs/main.js`, `layouts/mist.json` and this command too.

## Watch out

- Dark only. Settings > Appearance = Light still shows Mist Dark.
- The "Go to space or tab…" panel (`picker`) is a built-in mod. In the original setup its `mod.json` overlay was tweaked to `offset 59, width 620` so it lines up with the palette; this repo does not ship that tweak.
- The "Search or run" palette is native and only takes its colour from the theme's `popover`.
- `svg()` icons take colour only through `currentColor`.
- Mods run programs: `mist-side` runs `git rev-parse` (worktree detection) and Herdr's `hc` CLI (machines, pin labels); `mist-bar` runs `hc keys` for the prefix mode. `mist-bar` also runs `nvim` and `herdr-app do` (the nvim pane, files from links). None of the mods fetch from the network by themselves; only the optional `mods/a11y/sync.sh` does, and only when run (see below).

## Done when

- If the person wanted the A11y reference: `sh <Herdr folder>/mods/a11y/setup.sh --status` shows both as installed and the A11y button opens the panel.
- `herdr-app check` passes for each of the five `mist-*` mods.
- `layout.switch {name: "mist"}` shows the sidebar, tab bar, panes and footbar over the gradient background with no errors in `herdr-app status`.
- Cards are translucent: the background gradient is visible through the sidebar and the tab bar.
