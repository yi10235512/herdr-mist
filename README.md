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
