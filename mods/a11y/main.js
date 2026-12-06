import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input } from "gpui-base";
import { readTextFile, theme, home, shared } from "herdr";

// A11y reference panel: WCAG 2.2 and the ARIA Authoring Practices, from the copies sync.sh keeps in
// ~/.local/share/mist-a11y/. A list with search, then one page at a time rendered with TextView.html.
const DIR = () => home() + "/.local/share/mist-a11y";
const PRINCIPLES = ["Perceivable", "Operable", "Understandable", "Robust"];

// The page's <main> content, without the site chrome around it. TextView ignores CSS,
// so the line breaks W3C's stylesheet draws are put back as <br>.
function mainOf(html) {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return stripBalanced(m ? m[0] : html, '<div id="ex1"', "div")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<(script|style|svg|nav|noscript|button)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/(<span class="[^"]*type-of-guidance[^"]*">[\s\S]*?<\/span>)/gi, "$1<br>")
    .replace(/<dt\b[^>]*>/gi, "<br><b>").replace(/<\/dt>/gi, "</b><br>")
    .replace(/<\/dd>/gi, "$&<br>")
    // list items inside table cells lose their breaks too
    .replace(/<td\b[\s\S]*?<\/td>/gi, (cell) => cell.replace(/<\/li>/gi, "$&<br>"));
}

// Removes every <tag ...> element whose opening tag matches `open`, nested tags included.
function stripBalanced(html, open, tag) {
  const start = new RegExp(open, "i"), any = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  for (let m = start.exec(html); m; m = start.exec(html)) {
    any.lastIndex = m.index;
    let depth = 0, end = html.length, t;
    while ((t = any.exec(html))) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) { end = t.index + t[0].length; break; }
    }
    html = html.slice(0, m.index) + html.slice(end);
  }
  return html;
}

// Splits html into text segments and tables ({ rows: [[{ head, html }]] }): TextView paints
// tables with its own dark fill, so tables are drawn here instead, border only.
function segments(html) {
  const out = [];
  let last = 0;
  for (const m of html.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    if (m.index > last) out.push({ html: html.slice(last, m.index) });
    const rows = [...m[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((r) =>
      [...r[0].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => ({ head: c[1].toLowerCase() === "th", html: c[2] })));
    out.push({ rows: rows.filter((r) => r.length) });
    last = m.index + m[0].length;
  }
  if (last < html.length) out.push({ html: html.slice(last) });
  return out;
}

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
    this.page = null;
    this.history = [];
    this.handled = shared("a11y.open")?.at ?? null; // a request left from an earlier run is not replayed
    this.input = InputState.new({ placeholder: "Search" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value().trim().toLowerCase(); cx.notify(); });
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
  find(url) {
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
    cx.notify();
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${DIR()}/${item.file}`);
      if (this.current !== item) return;
      this.page = text === null ? null : segments(mainOf(text));
      cx.notify();
    });
  }

  goBack(cx) {
    const prev = this.history.pop();
    if (prev) this.open(prev, cx, false);
    else { this.current = null; this.page = null; cx.notify(); }
  }

  onLink(url, cx) {
    const item = this.find(resolve(url, this.current?.url ?? "https://www.w3.org/"));
    if (item) this.open(item, cx);
    else if (/^https?:/i.test(url)) cx.open_url(url);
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
    const item = this.find(req.url) ?? this.items.find((i) => i.id === req.id);
    if (item) this.cx.timer.after(0, (cx) => this.open(item, cx));
  }

  segment(t, seg, id) {
    if (!seg.rows) return TextView.html(`a11y-${id}`, seg.html).selectable().text_size(13).on_link_click((url, cx) => this.onLink(url, cx));
    // two columns with a heading cell first (Key | Function): keep the key column narrow
    const narrowKey = seg.rows.every((r) => r.length === 2 && r[0].head);
    return v_flex().my(8).border_1().border_color(t.border).rounded(6).overflow_hidden()
      .children(seg.rows.map((row, r) => h_flex().items_stretch()
        .when(r < seg.rows.length - 1, el => el.border_b_1().border_color(t.border))
        .children(row.map((cell, c) => (narrowKey && c === 0 ? div().flex_none().w(96) : div().flex_1()).min_w(0).p(8)
          .when(c < row.length - 1, el => el.border_r_1().border_color(t.border))
          .child(TextView.html(`a11y-${id}-${r}-${c}`, cell.head ? `<b>${cell.html}</b>` : cell.html).selectable().text_size(12.5)
            .on_link_click((url, cx) => this.onLink(url, cx)))))));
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
    return div().id(`a11y-list-${this.kind}`).size_full().overflow_y_scroll().px(6).pb(10).children(rows);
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
    const top = h_flex().h(32).flex_none().px(14).gap(8).items_center().text_size(12.5)
      .child(div().font_medium().child("A11y"))
      .child(h_flex().gap(2).child(seg("wcag", "WCAG 2.2")).child(seg("apg", "APG")));
    let body;
    if (this.items === undefined) body = div().px(14).text_color(t.dim).child("Loading…");
    else if (this.items === null) {
      body = v_flex().px(14).gap(6).text_size(12.5).text_color(t.dim)
        .child("The references are not downloaded yet. Run:")
        .child(div().text_color(t.foreground).child("sh ~/.config/herdr-app/mods/a11y/sync.sh"));
    } else if (!this.current) {
      body = v_flex().size_full().min_h(0)
        .child(div().h(30).flex_none().mx(14).mb(6).px(10).flex().items_center().rounded(8).border_1().border_color(t.border).cursor_text()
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
          .child(div().id("a11y-web").flex_none().px(6).h(22).flex().items_center().rounded(5).cursor_pointer().text_color(t.muted)
            .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => cx.open_url(item.url)).child("w3.org ↗")))
        .child(div().flex_1().min_h(0).px(14).pb(10)
          .child(this.page === undefined ? div().text_color(t.dim).child("Loading…")
            : this.page === null ? div().text_color(t.dim).child("This page is not downloaded. Run sync.sh again.")
            : div().id(`a11y-scroll-${item.id}`).size_full().overflow_y_scroll().children(this.page.map((s, i) => this.segment(t, s, `${item.id}-${i}`)))));
    }
    return v_flex().size_full().min_h(0).child(top).child(div().flex_1().min_h(0).child(body));
  }
}
