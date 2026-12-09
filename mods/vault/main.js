import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input, ScrollHandle } from "gpui-base";
import { readTextFile, writeTextFile, exec, theme, appHome, window, watchFolder, pickFolder } from "herdr";
import {
  DEFAULT_EXCLUDE, parseConfig, matcher, splitList, entryOf, makeIndex, toMarkdown, blocksOf, headingBlock,
  ranges, search, treeRows, allDirs, resolveRelative, parseNoteUrl,
} from "./vault.js";

// Vault: a read-only reader for a folder of Markdown notes (an Obsidian-style vault): folder tree, search
// over names and text, [[wikilinks]], tags, find in page. Which folder, and what to leave out, is set in the
// panel and kept in <Herdr folder>/mist-vault.json.
const CONFIG = () => `${appHome()}/mist-vault.json`;
const join = (root, rel) => `${root.replace(/[\\/]+$/, "")}/${rel}`;
const SEARCH_LIMIT = 80;
const HIT_DIM = "#ffd54a33", HIT_CUR = "#ffd54acc";

// Every Markdown file under root, as paths relative to it with "/" (Windows is the PowerShell branch).
async function listFiles(root) {
  if (window()?.platform === "windows") {
    const script = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) $p=(Resolve-Path -LiteralPath $p).Path; @(Get-ChildItem -LiteralPath $p -Recurse -File -Force -Include *.md,*.markdown -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '[\\\\/](\\.git|\\.obsidian|\\.trash|node_modules)[\\\\/]' } | ForEach-Object { $_.FullName.Substring($p.Length + 1).Replace('\\','/') }) | ConvertTo-Json -Compress }";
    const r = await exec("powershell", ["-NoProfile", "-Command", script + " '" + root.replace(/['‘’‚‛]/g, "$&$&") + "'"]);
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const out = JSON.parse(r.stdout || "[]");
    return Array.isArray(out) ? out : [out];
  }
  const script = 'cd "$1" || exit 1; find . \\( -name .git -o -name .obsidian -o -name .trash -o -name node_modules \\) -prune -o -type f \\( -iname "*.md" -o -iname "*.markdown" \\) -print0';
  const r = await exec("sh", ["-c", script, "vault", root]);
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  return r.stdout.split("\0").filter(Boolean).map((p) => p.replace(/^\.\//, ""));
}

export default class Vault extends View {
  init(_props, cx) {
    this.cx = cx;
    this.cfg = undefined; // undefined: loading, null: not set up
    this.cfgText = null;
    this.error = null;
    this.files = [];
    this.entries = new Map();
    this.index = makeIndex([]);
    this.expanded = new Set();
    this.expandedOnce = false;
    this.gen = 0;
    this.query = "";
    this.view = "list"; // list | settings
    this.current = null;
    this.blocks = [];
    this.history = [];
    this.find = { open: false, q: "", hits: [], at: 0 };
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search notes" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim(); cx.notify(); });
    this.findInput = InputState.new({ placeholder: "Find in note" });
    this.findInput.on("change", (_e, cx) => this.setFind(this.findInput.value(), cx));
    this.findInput.on("submit", (_e, cx) => this.stepFind(1, cx));
    this.excludeInput = InputState.new({ placeholder: "Raw, drafts/*, attachments" });
    cx.spawn(async (cx) => {
      this.cfgText = await readTextFile(CONFIG());
      this.cfg = this.cfgText ? parseConfig(this.cfgText) : null;
      cx.notify();
      if (this.cfg) this.start(cx);
    });
  }

  abs(rel) { return join(this.cfg.path, rel); }
  skip() { return matcher([...DEFAULT_EXCLUDE, ...this.cfg.exclude]); }
  folderName() { return this.cfg.path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || this.cfg.path; }

  // (Re)reads the folder: the file list now, then the text of every note a few at a time.
  async start(cx) {
    const gen = ++this.gen;
    this.error = null;
    this.entries = new Map();
    this.files = [];
    this.index = makeIndex([]);
    cx.notify();
    try {
      const skip = this.skip();
      const files = (await listFiles(this.cfg.path)).filter((p) => !skip(p)).sort();
      if (gen !== this.gen) return;
      this.setFiles(files);
      if (!this.expandedOnce) {
        this.expandedOnce = true;
        this.expanded = new Set([...allDirs(files)].filter((d) => !d.includes("/"))); // top-level folders open, the rest closed
      }
      cx.notify();
      await this.load(files, gen, cx);
    } catch (e) {
      if (gen === this.gen) { this.error = String(e?.message ?? e); cx.notify(); }
      return;
    }
    this.watch(gen, cx);
  }

  setFiles(files) {
    this.files = files;
    this.index = makeIndex(files);
  }

  async load(paths, gen, cx) {
    for (let i = 0; i < paths.length; i += 8) {
      await Promise.all(paths.slice(i, i + 8).map(async (p) => {
        const text = await readTextFile(this.abs(p)).catch(() => null);
        if (gen === this.gen) this.entries.set(p, entryOf(p, text));
      }));
      if (gen !== this.gen) return;
      cx.notify();
    }
    if (this.current) this.rebuild(cx);
  }

  // Follows changes on disk: the list again, and the text of what changed.
  watch(gen, cx) {
    this.watcher?.cancel();
    const root = this.cfg.path.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
    cx.spawn(async (cx) => {
      for (;;) {
        const w = watchFolder(this.cfg.path);
        this.watcher = w;
        let changed;
        try { changed = await w; } catch { break; }
        if (gen !== this.gen || !changed.length) return;
        try {
          const skip = this.skip();
          const files = (await listFiles(this.cfg.path)).filter((p) => !skip(p)).sort();
          if (gen !== this.gen) return;
          const rels = changed.map((a) => a.replace(/\\/g, "/")).filter((a) => a.startsWith(root)).map((a) => a.slice(root.length));
          const fresh = files.filter((p) => !this.entries.has(p) || rels.includes(p) || rels.length === 0 || changed.some((a) => a.replace(/\\/g, "/") + "/" === root));
          for (const p of [...this.entries.keys()]) if (!files.includes(p)) this.entries.delete(p);
          this.setFiles(files);
          await this.load(fresh, gen, cx);
        } catch {}
        cx.notify();
      }
      // folders watching can't cover: look again on a timer
      if (gen === this.gen) cx.timer.every(5000, (cx) => { if (gen === this.gen) this.start(cx); });
    });
  }

  async save(next, cx) {
    const text = JSON.stringify(next, null, 2) + "\n";
    await writeTextFile(CONFIG(), text, this.cfgText);
    this.cfgText = text;
    this.cfg = next;
    this.start(cx);
  }

  async chooseFolder(cx) {
    const path = await pickFolder({ prompt: "Use as vault" });
    if (!path) return;
    this.current = null; this.history = []; this.view = "list";
    try { await this.save({ path, exclude: this.cfg?.exclude ?? [] }, cx); } catch (e) { this.error = String(e?.message ?? e); }
    cx.notify();
  }

  async saveExclude(cx) {
    const exclude = splitList(this.excludeInput.value());
    try { await this.save({ ...this.cfg, exclude }, cx); } catch (e) { this.error = String(e?.message ?? e); }
    this.view = "list";
    cx.notify();
  }

  // ---- reading a note

  open(path, cx, { back = true, heading = null, find = "" } = {}) {
    if (!this.index.set.has(path)) return;
    if (back && this.current && this.current !== path) this.history.push(this.current);
    else if (back && this.current === path) { /* same note: keep history as is */ }
    this.current = path;
    this.view = "list";
    this.find = { open: false, q: "", hits: [], at: 0 };
    this.findInput.set_value("");
    this.rebuild(cx);
    cx.notify();
    if (find) { this.find.open = true; this.findInput.set_value(find); this.setFind(find, cx); }
    else if (heading) { const i = headingBlock(this.blocks, heading); if (i >= 0) this.reveal(i, cx); else this.reveal(0, cx); }
    else this.reveal(0, cx);
  }

  rebuild(cx) {
    const e = this.entries.get(this.current);
    this.blocks = e && !e.unreadable ? blocksOf(toMarkdown(e.body, this.current, this.index)) : [];
    if (this.find.q) this.setFind(this.find.q, cx, true);
    cx.notify();
  }

  goBack(cx) {
    const prev = this.history.pop();
    if (prev) this.open(prev, cx, { back: false });
    else { this.current = null; cx.notify(); }
  }

  onLink(url, cx) {
    if (url.startsWith("vault:")) {
      const { path, heading } = parseNoteUrl(url);
      this.open(path, cx, { heading });
    } else if (/^https?:/i.test(url)) cx.open_url(url);
    else {
      const p = resolveRelative(url, this.current ?? "", this.index);
      if (p) this.open(p, cx, { heading: url.split("#")[1] ? decodeURIComponent(url.split("#")[1]) : null });
    }
  }

  reveal(i, cx) {
    const note = this.current;
    const go = () => { if (this.current === note && this.blocks.length) this.scroll.scroll_to_item(Math.min(i, this.blocks.length - 1)); };
    cx.timer.after(60, go);
    cx.timer.after(400, go);
  }

  // ---- find in the open note

  setFind(q, cx, keep = false) {
    this.find.q = q;
    const at = keep ? this.find.at : 0;
    this.find.hits = [];
    if (q) this.blocks.forEach((b, i) => ranges(b, q).forEach((_r, k) => this.find.hits.push({ b: i, k })));
    this.find.at = Math.min(at, Math.max(0, this.find.hits.length - 1));
    if (!keep && this.find.hits.length) this.reveal(this.find.hits[0].b, cx);
    cx.notify();
  }

  stepFind(by, cx) {
    const n = this.find.hits.length;
    if (!n) return;
    this.find.at = (this.find.at + by + n) % n;
    this.reveal(this.find.hits[this.find.at].b, cx);
    cx.notify();
  }

  openFind(cx) {
    if (!this.current) return;
    this.find.open = true;
    cx.notify();
    cx.timer.after(0, () => this.findInput.focus());
  }

  closeFind(cx) {
    this.find = { open: false, q: "", hits: [], at: 0 };
    this.findInput.set_value("");
    this.focus.focus();
    cx.notify();
  }

  onKey(e, cx) {
    const m = e.modifiers;
    if ((m.control || m.platform) && e.key === "f" && this.current) { cx.stop_propagation(); this.openFind(cx); }
    else if (e.key === "escape" && this.find.open) { cx.stop_propagation(); this.closeFind(cx); }
    else if (e.key === "enter" && m.shift && this.find.open) { cx.stop_propagation(); this.stepFind(-1, cx); }
  }

  // ---- drawing

  button(t, id, child, onClick, tip) {
    const el = div().id(id).flex_none().h(22).px(6).flex().items_center().justify_center().rounded(5).cursor_pointer()
      .text_color(t.muted).text_size(12).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(onClick).child(child);
    return tip ? el.tooltip(tip) : el;
  }

  icon(path, size = 13) { return svg(path).size(size); }

  header(left, ...right) {
    return h_flex().h(46).flex_none().px(14).pt(8).pb(2).gap(8).items_center().text_size(12.5) // same height as the A11y panel's top row, so a hovered button keeps clear of what is below
      .child(left).children(right);
  }

  textBlock(md, i, hit) {
    const q = this.find.open ? this.find.q : "";
    let el = TextView.markdown(`vault-${this.current}-${i}-${q}-${hit?.k ?? "x"}`, md).selectable().text_size(13)
      .on_link_click((url, cx) => this.onLink(url, cx));
    if (q) ranges(md, q).forEach(([a, b], k) => { el = el.highlight_range(a, b, hit && hit.k === k ? HIT_CUR : HIT_DIM); });
    return el;
  }

  findBar(t) {
    const f = this.find;
    const small = (id, label, on) => div().id(id).flex_none().w(22).h(22).flex().items_center().justify_center().rounded(5)
      .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(on).child(label);
    return h_flex().h(32).flex_none().mx(14).mb(4).px(8).gap(6).items_center().rounded(8).border_1().border_color(t.accent).text_size(12)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(div().flex_1().min_w(0).child(Input.new(this.findInput).h_full().text_size(12).text_color(t.foreground)))
      .child(div().flex_none().text_color(t.dim).child(f.q ? `${f.hits.length ? f.at + 1 : 0}/${f.hits.length}` : ""))
      .child(small("vault-find-prev", "↑", (_e, cx) => this.stepFind(-1, cx)))
      .child(small("vault-find-next", "↓", (_e, cx) => this.stepFind(1, cx)))
      .child(small("vault-find-close", "✕", (_e, cx) => this.closeFind(cx)));
  }

  noteView(t) {
    const e = this.entries.get(this.current);
    const cur = this.find.open ? this.find.hits[this.find.at] : null;
    const head = this.header(
      this.button(t, "vault-back", "← Back", (_e, cx) => this.goBack(cx)),
      div().flex_1().min_w(0).truncate().text_color(t.dim).child(this.current),
      this.button(t, "vault-find-open", this.icon("mods/vault/search.svg"),
        (_e, cx) => (this.find.open ? this.closeFind(cx) : this.openFind(cx)), "Find in note (⌘F / Ctrl+F)"));
    const tags = e?.tags?.length
      ? h_flex().flex_none().px(14).pb(6).gap(6).flex_wrap().children(e.tags.map((tag) =>
        div().id(`vault-tag-${tag}`).px(7).h(20).flex().items_center().rounded(5).bg(t.hover).text_size(11).text_color(t.muted)
          .cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.current = null; this.query = "#" + tag; this.input.set_value("#" + tag); cx.notify(); }).child("#" + tag)))
      : null;
    let body;
    if (!e) body = div().text_color(t.dim).child("Loading…");
    else if (e.unreadable) body = div().text_color(t.dim).child("This file can't be read here (is it over 1 MiB?).");
    else body = div().id(`vault-scroll-${this.current}`).size_full().overflow_y_scroll().track_scroll(this.scroll)
      .children(this.blocks.map((b, i) => div().id(`vault-b-${i}`).pb(8).child(this.textBlock(b, i, cur && cur.b === i ? cur : null))));
    return v_flex().size_full().min_h(0).child(head).when(Boolean(tags), (el) => el.child(tags))
      .when(this.find.open, (el) => el.child(this.findBar(t)))
      .child(div().flex_1().min_h(0).px(14).pb(10).child(body));
  }

  fileRow(t, r) {
    return h_flex().id(`vault-row-${r.path}`).h(26).items_center().gap(6).pl(8 + r.depth * 14).pr(8).rounded(6).cursor_pointer()
      .text_size(12.5).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        if (r.dir) { if (this.expanded.has(r.path)) this.expanded.delete(r.path); else this.expanded.add(r.path); cx.notify(); }
        else this.open(r.path, cx);
      })
      .child(div().flex_none().w(12).text_size(10).text_color(t.dim).child(r.dir ? (r.open ? "▾" : "▸") : ""))
      .child(div().flex_1().min_w(0).truncate().text_color(r.dir ? t.muted : t.foreground).child(r.name));
  }

  resultRow(t, hit) {
    const e = hit.entry;
    return v_flex().id(`vault-hit-${e.path}`).px(8).py(5).gap(1).rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.open(e.path, cx, { find: this.query.split(/\s+/).find((w) => w && !(w.length > 1 && w[0] === "#")) ?? "" }))
      .child(div().truncate().text_size(12.5).text_color(t.foreground).child(e.title && e.title !== e.name ? `${e.name} · ${e.title}` : e.name))
      .child(div().truncate().text_size(11).text_color(t.dim).child(e.path))
      .children(hit.snippets.map((s) => div().truncate().text_size(11.5).text_color(t.muted).child(s)));
  }

  listView(t) {
    const loaded = this.entries.size, total = this.files.length;
    const head = this.header(
      div().flex_1().min_w(0).truncate().font_medium().child(this.folderName()),
      // the same gear as the sidebar's Settings button: Herdr's own icon, 26px button, dim until hovered
      h_flex().id("vault-settings").size(26).flex_none().items_center().justify_center().rounded(7).cursor_pointer()
        .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground)).tooltip("Folder and exclusions")
        .on_click((_e, cx) => { this.excludeInput.set_value(this.cfg.exclude.join(", ")); this.view = "settings"; cx.notify(); })
        .child(svg("mods/workspace-chrome/settings.svg").size(15).flex_none()));
    const box = div().h(30).flex_none().mx(14).mb(6).px(8).flex().items_center().rounded(8).border_1().border_color(t.border).cursor_text()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground));
    let rows, note = null;
    if (this.error) rows = [div().px(8).py(6).text_color(t.blocked).text_size(12).child(this.error)];
    else if (!total) rows = [div().px(8).py(6).text_color(t.dim).text_size(12.5).child(this.entries.size === 0 && this.gen ? "No Markdown notes found." : "Loading…")];
    else if (this.query) {
      const res = search([...this.entries.values()], this.query);
      rows = res.length ? res.slice(0, SEARCH_LIMIT).map((h) => this.resultRow(t, h)) : [div().px(8).py(6).text_color(t.dim).text_size(12.5).child("No match.")];
      if (res.length > SEARCH_LIMIT) rows.push(div().px(8).py(6).text_color(t.dim).text_size(11.5).child(`Showing ${SEARCH_LIMIT} of ${res.length}. Type more to narrow it.`));
      if (loaded < total) note = `Indexing ${loaded}/${total}…`;
    } else rows = treeRows(this.files, this.expanded).map((r) => this.fileRow(t, r));
    return v_flex().size_full().min_h(0).child(head).child(box)
      .when(Boolean(note), (el) => el.child(div().px(14).pb(4).text_size(11).text_color(t.dim).child(note)))
      .child(div().flex_1().min_h(0).child(
        div().id("vault-list").size_full().overflow_y_scroll().px(14).pb(10).children(rows)));
  }

  settingsView(t) {
    const head = this.header( this.button(t, "vault-settings-back", "← Back", (_e, cx) => { this.view = "list"; cx.notify(); }),
      div().flex_1().min_w(0).text_color(t.dim).child("Vault"));
    const label = (s) => div().text_size(11).font_semibold().text_color(t.dim).child(s);
    const action = (id, text, on) => div().id(id).h(26).px(10).flex().items_center().rounded(6).cursor_pointer().bg(t.hover)
      .text_size(12).text_color(t.foreground).hover((s) => s.bg(t.selected)).on_click(on).child(text);
    return v_flex().size_full().min_h(0).child(head).child(
      v_flex().px(14).pt(8).gap(8).text_size(12.5)
        .child(label("FOLDER"))
        .child(div().text_color(t.muted).child(this.cfg.path))
        .child(h_flex().child(action("vault-choose", "Choose another folder…", (_e, cx) => this.chooseFolder(cx))))
        .child(div().h(8))
        .child(label("EXCLUDE"))
        .child(div().h(30).px(8).flex().items_center().rounded(8).border_1().border_color(t.border).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.excludeInput).h_full().text_size(12).text_color(t.foreground)))
        .child(div().text_size(11.5).text_color(t.dim).child("Separate with commas. A name skips every folder or file with that name; a/b skips that path from the vault root; * is a wildcard inside one name. Always skipped: " + DEFAULT_EXCLUDE.join(", ") + "."))
        .child(h_flex().child(action("vault-save", "Save", (_e, cx) => this.saveExclude(cx)))));
  }

  emptyView(t) {
    return v_flex().size_full().px(14).pt(14).gap(10).text_size(12.5).text_color(t.dim)
      .child(div().text_color(t.foreground).font_medium().child("Vault"))
      .child("Read a folder of Markdown notes here, like an Obsidian vault: folder tree, search, [[wikilinks]] and tags. Read-only.")
      .child(h_flex().child(div().id("vault-pick").h(28).px(12).flex().items_center().rounded(7).cursor_pointer().bg(t.hover)
        .text_color(t.foreground).hover((s) => s.bg(t.selected)).on_click((_e, cx) => this.chooseFolder(cx)).child("Choose folder…")))
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.blocked).child(this.error)));
  }

  render() {
    const t = theme();
    let body;
    if (this.cfg === undefined) body = div().px(14).pt(14).text_color(t.dim).child("Loading…");
    else if (!this.cfg) body = this.emptyView(t);
    else if (this.view === "settings") body = this.settingsView(t);
    else if (this.current) body = this.noteView(t);
    else body = this.listView(t);
    return v_flex().id("vault-root").size_full().min_h(0).track_focus(this.focus)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_mouse_down("left", () => this.focus.focus())
      .child(body);
  }
}
