# Mist

A dark "liquid glass" layout for Herdr: translucent rounded cards floating over a soft blue-violet gradient. Left sidebar (search, spaces, agents), a tab bar card on top, the terminal area in the middle, a footbar at the bottom, and an optional Files / Changes panel on the right.

## What you see

- **Window:** the background image `backgrounds/mist.png` (cover), 8px padding, 6px gap between cards, no title bar; traffic lights at `[22, 24]`.
- **Sidebar (260px):** a `chrome` card, 1px `border`, radius 12. Top row: a search field ("Search or run", opens the palette) and the sidebar toggle. Below: Spaces list with a `+`, then Agents grouped by status (Working, Blocked, ...). Bottom row: a machine selector (monitor icon, name, chevron; opens a machine popup) on the left and a Settings gear on the right (accent dot when an update is ready).
- **Tab bar:** a card with tabs, `+` (opens the New menu), and Files / Changes toggles on the right.
- **Panes:** each pane is a card with its own header; terminals use `terminal_padding [14, 10]` and a transparent terminal background so the card colour shows.
- **Footbar:** current folder and branch on the left; "need you" count, the palette hint, date and clock on the right. 18px side margins.
- **Right panel:** Files / Changes, hidden until toggled.
- **Colours:** `themes/mist-dark.json` only. Translucent: `chrome #15171d4d`, `input #1c1f268c`, `border #ffffff1f`, `raised #ffffff1c`, `popover #2b2f3df5`, `surface #24272ef7`. The layout is dark only: it pins `"theme": "mist-dark"`.

## How it behaves

- Agent status (working, blocked, done, idle) shows as a coloured dot / spinner on the space and the agent row.
- `ctrl-b` opens the footbar prefix mode (`mist-bar.open`); a second `ctrl-b` sends the prefix through (`keys.json`).
- The `+` menu (`mist-menu`) paints an opaque copy of the background gradient first and then a translucent card on top, so no pane text shows through.

## Built from

- `layouts/mist.json`: root column/row tree. Mods used: `mist-side` (sidebar; `part` props `top`, `lists`, `gear`), `mist-tabs` (tab bar and `+` menu via `mist-menu`), `mist-pane` (pane headers), `mist-bar` (footbar), plus Herdr's own `files` and `changes`.
- It also relies on Herdr's built-in `agents` and `menu` mods.
- Keep the node tree under 16 levels of nesting.
- `keys.json` holds only the `ctrl-b` bindings; merge them into your own, asking before replacing a key you already use.

## Watch out

- Dark only. Settings > Appearance = Light still shows Mist Dark.
- The "Go to space or tab…" panel (`picker`) is a built-in mod. In the original setup its `mod.json` overlay was tweaked to `offset 59, width 620` so it lines up with the palette; this repo does not ship that tweak.
- The "Search or run" palette is native and only takes its colour from the theme's `popover`.
- `svg()` icons take colour only through `currentColor`.
- Mods run programs: `mist-side` runs `git rev-parse` (worktree detection) and Herdr's `hc` CLI (machines, pin labels); `mist-bar` runs `hc keys` for the prefix mode. None of them fetch from the network.

## Done when

- `herdr-app check` passes for each of the five `mist-*` mods.
- `layout.switch {name: "mist"}` shows the sidebar, tab bar, panes and footbar over the gradient background with no errors in `herdr-app status`.
- Cards are translucent: the background gradient is visible through the sidebar and the tab bar.
