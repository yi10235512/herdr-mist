import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input, ScrollHandle } from "gpui-base";
import { readTextFile, theme, appHome, shared } from "herdr";
import { mainOf, blocksOf, mark, countIn, plain } from "./page.js";

// A11y reference panel: WCAG 2.2 and the ARIA Authoring Practices, from the copies sync.sh keeps in
// <Herdr folder>/mist-a11y/. A list with search, then one page at a time rendered with TextView.html.
const DIR = () => appHome() + "/mist-a11y";
const PRINCIPLES = ["Perceivable", "Operable", "Understandable", "Robust"];

// Links inside a page: absolute against the page's own address, then matched to a page we have.
function resolve(href, base) {
  if (/^https?:/i.test(href)) return href;
  if (href.startsWith("#")) return null;
  if (href.startsWith("//")) return "https:" + href;
  const origin = base.match(/^https?:\/\/[^/]+/)[0];
  if (href.startsWith("/")) return origin + href;
  const clean = base.replace(/[#?].*$/, "");
  const dir = clean.endsWith("/") ? clean : clean.slice(0, clean.lastIndexOf("/") + 1);
  const out = [];
  for (const p of (dir.slice(origin.length) + href).split("/")) {
    if (p === "..") out.pop(); else if (p !== ".") out.push(p);
  }
  return origin + out.join("/");
}
const norm = (u) => u.replace(/#.*$/, "").replace(/\.html$/, "").replace(/\/$/, "").replace("://w3.org", "://www.w3.org");

export default class A11y extends View {
  init(_props, cx) {
    this.cx = cx;
    this.items = undefined; // undefined: loading, null: not downloaded
    this.kind = "wcag";
    this.query = "";
    this.current = null;
    this.page = null; // undefined: loading, null: missing, else { blocks, ids }
    this.history = [];
    this.handled = shared("a11y.open")?.at ?? null; // a request left from an earlier run is not replayed
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.mark = null; // text being searched for
    this.find = { open: false, q: "", hits: [], at: 0 };
    this.input = InputState.new({ placeholder: "Search" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); cx.notify(); });
    this.findInput = InputState.new({ placeholder: "Find in page" });
    this.findInput.on("change", (_e, cx) => this.setFind(this.findInput.value(), cx));
    this.findInput.on("submit", (_e, cx) => this.stepFind(1, cx));
    cx.spawn(async (cx) => {
      const text = await readTextFile(DIR() + "/index.json");
      try { this.items = text ? JSON.parse(text).items : null; } catch { this.items = null; }
      if (this.items) {
        this.byUrl = new Map(this.items.map((i) => [norm(i.url), i]));
      }
      cx.notify();
    });
  }

  // The page for a w3.org address, if we have it.
  find_(url) {
    if (!url || !this.items) return null;
    const tr = url.match(/\/(?:TR\/WCAG22\/?|WAI\/WCAG22\/quickref\/?)#([\w-]+)/);
    if (tr) return this.items.find((i) => i.kind === "wcag" && i.file === `wcag/${tr[1]}.html`) ?? null;
    return this.byUrl?.get(norm(url)) ?? null;
  }

  open(item, cx, back = true) {
    if (back && this.current) this.history.push(this.current);
    this.current = item;
    this.kind = item.kind;
    this.page = undefined;
    this.mark = null;
    this.find = { open: false, q: "", hits: [], at: 0 };
    cx.notify();
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${DIR()}/${item.file}`);
      if (this.current !== item) return;
      this.page = text === null ? null : blocksOf(mainOf(text));
      cx.notify();
    });
  }

  // Scrolls so that block `i` is at the top: first to the very end, then back up to it. The page is laid
  // out after it is set, and scroll_to_item only counts once it has been, so this tries a few times.
  reveal(i, cx) {
    const page = this.page;
    const go = (cx) => { if (this.page === page) this.scroll.scroll_to_item(i); };
    cx.timer.after(60, go);
    cx.timer.after(400, go);
  }

  goBack(cx) {
    const prev = this.history.pop();
    if (prev) this.open(prev, cx, false);
    else { this.current = null; this.page = null; cx.notify(); }
  }

  onLink(url, cx) {
    const abs = resolve(url, this.current?.url ?? "https://www.w3.org/");
    const item = this.find_(abs);
    if (item) this.open(item, cx);
    else if (/^https?:/i.test(url)) cx.open_url(url);
  }

  // Find in page (cmd/ctrl+F): hits are the blocks that contain the text, once per occurrence.
  setFind(q, cx) {
    this.find.q = q;
    this.find.hits = [];
    this.find.at = 0;
    if (q && this.page) this.page.blocks.forEach((b, i) => { for (let n = countIn(b.text, q); n > 0; n--) this.find.hits.push(i); });
    this.mark = q || null;
    if (this.find.hits.length) this.reveal(this.find.hits[0], cx);
    cx.notify();
  }

  stepFind(by, cx) {
    const n = this.find.hits.length;
    if (!n) return;
    this.find.at = (this.find.at + by + n) % n;
    this.reveal(this.find.hits[this.find.at], cx);
    cx.notify();
  }

  openFind(cx) {
    if (!this.page) return;
    this.find.open = true;
    cx.notify();
    cx.timer.after(0, () => this.findInput.focus());
  }

  closeFind(cx) {
    this.find = { open: false, q: "", hits: [], at: 0 };
    this.mark = null;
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

  matches(item) {
    if (!this.query) return true;
    const hay = `${item.id} ${item.title} ${item.principle ?? ""} ${item.level ?? ""}`.toLowerCase();
    return this.query.split(/\s+/).every((w) => hay.includes(w));
  }

  // Someone (a clicked link) asked for a page: shared("a11y.open") = { url?, id?, at }.
  watchRequest() {
    const req = shared("a11y.open");
    if (!req || req.at === this.handled || !this.items) return;
    this.handled = req.at;
    const item = this.find_(req.url) ?? this.items.find((i) => i.id === req.id);
    if (item) this.cx.timer.after(0, (cx) => this.open(item, cx));
  }

  // One row of a table (blocksOf gives each row its own block); `pos` says which edges get a border.
  table(t, b, id, q, cur) {
    const row = b.rows[0], first = b.pos === "first" || b.pos === "only", last = b.pos === "last" || b.pos === "only";
    let before = 0; // hits in the cells to the left, to find which cell holds the current one
    return h_flex().items_stretch().border_l_1().border_r_1().border_color(t.border).overflow_hidden()
      .when(first, el => el.mt(8).border_t_1().rounded_t(6))
      .when(last, el => el.border_b_1().rounded_b(6))
      .when(!last, el => el.border_b_1())
      .children(row.map((cell, c) => {
        const n = q ? countIn(plain(cell.html), q) : 0;
        const local = cur >= before && cur < before + n ? cur - before : -1;
        before += n;
        return (b.narrow && c === 0 ? div().flex_none().w(96) : div().flex_1()).min_w(0).p(8)
          .when(c < row.length - 1, el => el.border_r_1().border_color(t.border))
          .child(this.text(`${id}-${c}`, cell.head ? `<b>${cell.html}</b>` : cell.html, q, 12.5, local));
      }));
  }

  text(id, html, q, size = 13, cur = -1) {
    return TextView.html(`a11y-${id}-${q ?? ""}-${cur}`, q ? mark(html, q, cur) : html).selectable().text_size(size)
      .on_link_click((url, cx) => this.onLink(url, cx));
  }

  block(t, b, i, item) {
    const q = this.mark;
    const id = `${item.id}-${i}`;
    // which occurrence inside this block is the current find hit
    const f = this.find;
    const cur = f.open && f.hits[f.at] === i ? f.hits.slice(0, f.at).filter((h) => h === i).length : -1;
    return div().id(`a11y-b-${id}`).pb(b.rows ? (b.pos === "last" || b.pos === "only" ? 8 : 0) : b.level ? 2 : 8)
      .child(b.rows ? this.table(t, b, id, q, cur) : this.text(id, b.html, q, 13, cur));
  }

  row(t, item, nested) {
    const level = item.level && div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.hover).text_size(10.5).text_color(t.muted).child(item.level);
    return h_flex().id(`a11y-row-${item.kind}-${item.id}`).items_center().gap(8).min_h(26).px(8).rounded(6).cursor_pointer()
      .when(nested, el => el.ml(14)).hover(s => s.bg(t.hover)).text_size(12.5)
      .on_click((_e, cx) => this.open(item, cx))
      .when(item.kind === "wcag", el => el.child(div().flex_none().w(34).text_color(t.dim).child(item.id)))
      .child(div().flex_1().min_w(0).truncate().text_color(nested ? t.muted : t.foreground).child(item.title))
      .when(Boolean(level), el => el.child(level));
  }

  list(t) {
    const shown = this.items.filter((i) => i.kind === this.kind && this.matches(i));
    if (!shown.length) return div().px(14).py(10).text_color(t.dim).text_size(12.5).child("No match.");
    const rows = [];
    if (this.kind === "wcag") {
      for (const p of PRINCIPLES) {
        const group = shown.filter((i) => i.principle === p);
        if (!group.length) continue;
        rows.push(div().px(8).pt(10).pb(2).text_size(11).font_semibold().text_color(t.dim).child(p.toUpperCase()));
        for (const i of group) rows.push(this.row(t, i, false));
      }
    } else {
      const parents = new Set(shown.map((i) => i.parent ?? i.id));
      const patterns = this.items.filter((i) => i.kind === "apg" && !i.parent && !i.section && parents.has(i.id));
      if (patterns.length) rows.push(div().px(8).pt(10).pb(2).text_size(11).font_semibold().text_color(t.dim).child("PATTERNS"));
      for (const top of patterns) {
        rows.push(this.row(t, top, false));
        for (const ex of shown.filter((i) => i.parent === top.id)) rows.push(this.row(t, ex, true));
      }
      const practices = shown.filter((i) => i.section === "practices");
      if (practices.length) rows.push(div().px(8).pt(14).pb(2).text_size(11).font_semibold().text_color(t.dim).child("PRACTICES"));
      for (const i of practices) rows.push(this.row(t, i, false));
    }
    return div().id(`a11y-list-${this.kind}`).size_full().overflow_y_scroll().px(14).pb(10).children(rows);
  }

  findBar(t) {
    const f = this.find;
    const small = (id, label, on) => div().id(id).flex_none().w(22).h(22).flex().items_center().justify_center().rounded(5)
      .cursor_pointer().text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(on).child(label);
    return h_flex().h(32).flex_none().mx(14).mb(4).px(8).gap(6).items_center().rounded(8).border_1().border_color(t.accent).text_size(12)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(div().flex_1().min_w(0).child(Input.new(this.findInput).h_full().text_size(12).text_color(t.foreground)))
      .child(div().flex_none().text_color(t.dim).child(f.q ? `${f.hits.length ? f.at + 1 : 0}/${f.hits.length}` : ""))
      .child(small("a11y-find-prev", "↑", (_e, cx) => this.stepFind(-1, cx)))
      .child(small("a11y-find-next", "↓", (_e, cx) => this.stepFind(1, cx)))
      .child(small("a11y-find-close", "✕", (_e, cx) => this.closeFind(cx)));
  }

  render() {
    const t = theme();
    this.watchRequest();
    const seg = (id, label) => div().id(`a11y-${id}`).px(10).h(24).flex().items_center().rounded(6).text_size(12.5)
      .cursor_pointer()
      .when(this.kind === id, el => el.bg(t.selected).text_color(t.foreground))
      .when(this.kind !== id, el => el.text_color(t.muted).hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => { this.kind = id; this.current = null; this.page = null; this.history = []; cx.notify(); })
      .child(label);
    const top = h_flex().h(46).flex_none().px(14).pt(8).pb(2).gap(2).items_center().text_size(12.5)
      .child(seg("wcag", "WCAG 2.2")).child(seg("apg", "APG"));
    let body;
    if (this.items === undefined) body = div().px(14).text_color(t.dim).child("Loading…");
    else if (this.items === null) {
      body = v_flex().px(14).gap(6).text_size(12.5).text_color(t.dim)
        .child("The references are not downloaded yet. Run:")
        .child(div().text_color(t.foreground).child("sh ~/.config/herdr-app/mods/a11y/setup.sh"));
    } else if (!this.current) {
      body = v_flex().size_full().min_h(0)
        .child(div().h(30).flex_none().mx(14).mb(6).px(8).flex().items_center().rounded(8).border_1().border_color(t.border).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(div().flex_1().min_h(0).child(this.list(t)));
    } else {
      const item = this.current;
      body = v_flex().size_full().min_h(0)
        .child(h_flex().h(28).flex_none().px(14).gap(8).items_center().text_size(12)
          .child(div().id("a11y-back").flex_none().px(6).h(22).flex().items_center().rounded(5).cursor_pointer().text_color(t.muted)
            .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.goBack(cx)).child("← Back"))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(item.kind === "wcag" ? `${item.id} · Level ${item.level}` : item.title))
          .child(h_flex().flex_none().gap(2).items_center()
          .child(div().id("a11y-find-open").flex_none().w(24).h(22).flex().items_center().justify_center().rounded(5).cursor_pointer().text_color(t.muted)
            .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Find in page (⌘F / Ctrl+F)").on_click((_e, cx) => (this.find.open ? this.closeFind(cx) : this.openFind(cx))).child(svg("mods/a11y/search.svg").size(13)))
          .child(div().id("a11y-web").flex_none().px(6).h(22).flex().items_center().rounded(5).cursor_pointer().text_color(t.muted)
            .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => cx.open_url(item.url)).child("w3.org ↗"))))
        .when(this.find.open, el => el.child(this.findBar(t)))
        .child(div().flex_1().min_h(0).px(14).pb(10)
          .child(this.page === undefined ? div().text_color(t.dim).child("Loading…")
            : this.page === null ? div().text_color(t.dim).child("This page is not downloaded. Run setup.sh --yes again.")
            : div().id(`a11y-scroll-${item.id}`).size_full().overflow_y_scroll().track_scroll(this.scroll)
                .children(this.page.blocks.map((b, i) => this.block(t, b, i, item)))));
    }
    return v_flex().id("a11y-root").size_full().min_h(0).track_focus(this.focus)
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_mouse_down("left", () => this.focus.focus())
      .child(top).child(div().flex_1().min_h(0).child(body));
  }
}
