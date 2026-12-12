import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { toggleNvim, popPane, openRequested } from "./nvim.js";
import { agents, focused, keys, panes, window, hc, nextCommand, run, spaces, theme } from "herdr";

// Mist prefix bar: a slim line of text at the bottom of the window.
// Idle it only says "Ctrl+B"; after Ctrl+B it lists the keys and waits for one (tmux style).
// Edit BINDINGS to change what the keys do: [key, label, command, args, repeatable].

const REPEAT_MS = 500;
const BINDINGS = [
  ["c", "New tab", "tab.new"],
  ["%", "Split right", "pane.split", { direction: "right" }],
  ['"', "Split down", "pane.split", { direction: "down" }],
  ["x", "Close pane", "pane.close"],
  ["n", "Next tab", "tab.next"],
  ["p", "Previous tab", "tab.prev"],
  ["h", "Focus left", "pane.go", { direction: "left" }, true],
  ["j", "Focus down", "pane.go", { direction: "down" }, true],
  ["k", "Focus up", "pane.go", { direction: "up" }, true],
  ["l", "Focus right", "pane.go", { direction: "right" }, true],
  ["left", "Focus left", "pane.go", { direction: "left" }, true],
  ["down", "Focus down", "pane.go", { direction: "down" }, true],
  ["up", "Focus up", "pane.go", { direction: "up" }, true],
  ["right", "Focus right", "pane.go", { direction: "right" }, true],
  ["J", "Next space", "space.next", {}, true],
  ["K", "Previous space", "space.prev", {}, true],
  ["z", "Zoom pane", "pane.zoom"],
  ["!", "Pane to tab", "mist-bar.pop"],
  ["e", "Toggle nvim", "mist-bar.nvim"],
  ["d", "Minimize window", "window.minimize"],
  ...Array.from({ length: 10 }, (_, i) => [String(i), `Tab ${i === 0 ? 10 : i}`, "tab.select", { index: i === 0 ? 10 : i }]),
];
// What the bar shows while waiting: [keys, label].
const HINTS = [
  ["c", "tab"], ["%", "split H"], ['"', "split V"], ["x", "close"], ["hjkl", "focus"], ["z", "zoom"], ["!", "to tab"], ["e", "nvim"], ["esc", "cancel"],
];
const PLAIN_KEYS = "abcdefghijklmnopqrstuvwxyz0123456789`\\[],=-.';/";

// A key typed while repeating, as `hc keys` spells it; null if it can't be replayed.
function replayKey(e, key) {
  if (["enter", "tab", "backspace", "left", "right", "up", "down", "space"].includes(e.key)) return e.key;
  if (key === " ") return "space";
  if (/^[A-Z]$/.test(key)) return `shift+${key.toLowerCase()}`;
  if (key.length === 1 && PLAIN_KEYS.includes(key)) return key === "\\" ? "backslash" : key;
  return null;
}

export default class MistBar extends View {
  init(_props, cx) {
    this.active = false;
    this.repeating = false;
    this.generation = 0;
    this.target = null; // { pane, terminal } that had the keyboard when Ctrl+B was pressed
    this.handle = cx.focus_handle();
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "open") this.open(cx);
        else if (command === "send-prefix") this.send("ctrl+b", cx);
        else if (command === "nvim") toggleNvim();
        else if (command === "pop") popPane();
        else if (command === "open-file") openRequested();
      }
    });
    // Clicking somewhere else takes the keyboard away: stop waiting for a key.
    cx.timer.every(400, (cx) => {
      if (this.active && !this.handle.is_focused()) this.finish(cx, false);
      const m = this.clock();
      if (m !== this.shownClock) { this.shownClock = m; cx.notify(); } // repaint when the minute changes
    });
  }

  open(cx) {
    const f = focused();
    this.target = f?.terminal ? { pane: f.pane, terminal: f.terminal } : null;
    this.active = true;
    this.repeating = false;
    this.generation++;
    this.handle.focus();
    cx.notify();
  }

  // Back to idle; the keyboard goes back to the pane it came from.
  finish(cx, restore = true) {
    this.active = false;
    this.repeating = false;
    this.generation++;
    if (restore && this.target?.pane) run("pane.focus", { pane: this.target.pane });
    cx.notify();
  }

  // Types a key into the terminal that had the keyboard, then goes idle.
  send(key, cx) {
    const terminal = this.target?.terminal ?? focused()?.terminal;
    if (!terminal) return this.finish(cx);
    const pending = hc(["keys", terminal, key]);
    cx.spawn(async () => {
      const r = await pending;
      if (r.code !== 0) console.log(`mist-bar: ${r.stderr}`);
    });
    this.finish(cx);
  }

  onKey(e, cx) {
    if (!this.active) return;
    cx.stop_propagation();
    const m = e.modifiers;
    if (e.key === "escape") return this.finish(cx);
    if (m.control && e.key === "b") return this.send("ctrl+b", cx);
    const plain = !m.control && !m.alt && !m.platform;
    const key = plain ? (e.key_char ?? (m.shift && e.key.length === 1 ? e.key.toUpperCase() : e.key)) : e.key;
    const hit = plain && BINDINGS.find((b) => b[0] === key);
    if (!hit) {
      const forward = this.repeating && plain && replayKey(e, key);
      return forward ? this.send(forward, cx) : this.finish(cx);
    }
    const [, , command, args = {}, repeatable = false] = hit;
    // pane commands act on the pane that had the keyboard, not on this bar
    if (!repeatable) this.finish(cx);
    run(command, args);
    if (repeatable) {
      this.repeating = true;
      const mine = ++this.generation;
      cx.timer.after(REPEAT_MS, (cx) => {
        if (this.generation === mine) this.finish(cx);
      });
      cx.notify();
    }
  }

  // [date, weekday, time] as text.
  clockParts() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const wd = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getDay()];
    return [`${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`, wd, `${p(d.getHours())}:${p(d.getMinutes())}`];
  }

  clock() { return this.clockParts().join(" "); }

  // Date in a quiet mono face, the weekday as a small pill (like the Ctrl+B one), the time brighter.
  clockView(t) {
    const [date, wd, time] = this.clockParts();
    return h_flex().gap(8).items_center().font_family("Geist Mono")
      .child(div().text_size(12).text_color(t.dim).child(date))
      .child(div().h(18).px(6).flex().items_center().rounded(6).bg(t.raised).text_size(10.5).text_color(t.muted).font_semibold().child(wd))
      .child(div().text_size(13).text_color(t.foreground).font_medium().child(time));
  }

  // "⌘⇧P  commands": the palette's key as actually bound; clicking it opens the palette.
  paletteHint(t) {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return h_flex().id("mist-palette-hint").gap(8).items_center().h(22).px(8).rounded(8).cursor_pointer()
      .text_size(12).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .when(Boolean(key), (el) => el.child(div().font_medium().child(key)))
      .child("Search or run");
  }

  // What the bar shows while idle: where this space is, its git branch, and how many agents need you.
  status(t) {
    const space = spaces().find((p) => p.active);
    const needs = agents().filter((a) => a.status === "blocked").length;
    const f = focused();
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null; // the pane that has the keyboard
    const cwd = pane?.cwd ?? f?.cwd ?? space?.folder ?? null;
    const branch = pane ? pane.branch : space?.branch ?? null;
    const label = (icon, text) => h_flex().gap(6).items_center().min_w(0)
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(14).flex_none()).child(div().truncate().child(text));
    return h_flex().id("mist-bar").size_full().px(18).gap(16).items_center().text_size(13).text_color(t.muted)
      .when(Boolean(cwd), (el) => el.child(label("folder", this.shortPath(cwd))))
      .when(Boolean(branch), (el) => el.child(label("branch", branch)))
      .when(needs > 0, (el) => el.child(h_flex().gap(6).items_center().text_color(t.blocked)
        .child(div().size(6).rounded(3).bg(t.blocked)).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)))
      .child(div().flex_1())
      .child(this.paletteHint(t))
      .child(this.clockView(t));
  }

  // The full path, with the home folder as "~".
  shortPath(path) {
    return path.replace(/^\/Users\/[^/]+/, "~");
  }

  render() {
    const t = theme();
    // Same vocabulary as the tab bar and sidebar: 13px text, pills with an 8px radius, 8px from the edge.
    const chip = (text, color) => div().h(22).px(8).flex().items_center().rounded(8).bg(t.raised).text_color(color).font_medium().child(text);
    const row = h_flex().id("mist-bar").track_focus(this.handle).on_key_down((e, cx) => this.onKey(e, cx))
      .size_full().px(8).items_center().justify_center().gap(12).text_size(13);
    if (!this.active) return this.status(t);
    if (this.repeating) return row.child(chip("Ctrl+B", t.accent)).child(div().text_color(t.accent).child(`repeat ${REPEAT_MS} ms`));
    return row.child(chip("Ctrl+B", t.accent))
      .children(HINTS.map(([keys, label]) => h_flex().gap(4).items_center()
        .child(div().text_color(t.foreground).font_medium().child(keys))
        .child(div().text_color(t.dim).child(label))));
  }
}
