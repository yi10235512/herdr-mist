// Derived from the `sheet-side` mod shipped with the Herdr app (Herdr app 0.1.20, file sheet-side/main.js),
// licensed under the Apache License, Version 2.0 (see LICENSE and NOTICE in the repository root).
// This file was modified for the Mist layout; it is not part of Herdr.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, keys, layout, nextCommand, openOverlay, props, run, spaces, theme, updates, window } from "herdr";
import { AgentList } from "./agents.js";
import { SidebarMenu, formatShortcut, icon } from "./menus.js";
import { SpaceList } from "./spaces.js";
import { SlimBar } from "./slimbar.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, sidebarMode, rememberWidth, toggleSidebar } from "./sidebar.js";

export default class SheetSide extends View {
  init(_props, cx) {
    this.cx = cx;
    const options = props();
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    // Keys and `herdr-app do mist-side.toggle` reach the sidebar button's own action. Delivered to one copy of this mod, whichever it is.
    if (persist) cx.spawn(async () => {
      for (;;) if (await nextCommand() === "toggle") toggleSidebar();
    });
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      this.bar = new SlimBar();
    } else if (this.part === "agents") {
      this.agents = new AgentList(cx, persist);
      this.bar = new SlimBar();
    }
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, 15));
  }

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return h_flex().id("sheet-search").h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  top(t, narrow, mac, width) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    const toggle = this.button(t, "sheet-sidebar-toggle", "sidebar", label,
      toggleSidebar);
    // mist: Settings lives up here now (the footer row is gone), with a dot when an update is ready.
    const gear = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative().when(Boolean(updates().app.ready), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(toggle);
    }

    // The window buttons take this row's left side, so the search field sits under them.
    // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
    if (hasLights) return h_flex().size_full().pt(11).pr(8).gap(3).items_center().justify_end().child(toggle);
    return h_flex().size_full().pt(11).pl(10).pr(8).gap(3).items_center().child(this.search(t, mac, width)).child(toggle);
  }

  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does.
  agentsTitle(t) {
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length; // no "Needs you" group any more
    return h_flex().gap(6).items_center().child("Agents")
      .when(list.length > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(list.length))))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)));
  }

  // mist: 12px semibold in the brighter muted colour, a level above the Agents groups.
  heading(t, title) {
    return h_flex().h(30).flex_none().px(8).items_center().justify_between()
      .text_size(12).font_semibold().text_color(t.muted).child(title);
  }

  // mist: only the Settings gear. The machine selector is gone: machines are managed in Settings.
  footer(t, narrow) {
    const settings = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative().when(Boolean(updates().app.ready), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (narrow) return h_flex().size_full().items_center().justify_center().child(settings.w(22));
    return h_flex().size_full().pl(16).pr(14).items_center().justify_end().child(settings);
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.bar.handle.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, mac, width) {
    const searchRow = mac && !narrow && !window()?.fullscreen;
    const allSpaces = spaces();
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    return v_flex().size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .when(searchRow, el => el.child(h_flex().flex_none().px(8).child(this.search(t, mac, width))))
      .child(this.heading(t, narrow ? "" : "Spaces").mt(1).mx(narrow ? 0 : 8).pr(narrow ? 0 : 1)
        .when(narrow, el => el.justify_center().px(0))
        .child(this.button(t, "sheet-new-space", "plus", "New space", () => run("space.new"))))
      .child(this.bar.wrap(t, "sheet-spaces", v_flex().id("sheet-spaces").px(narrow ? 0 : 8)
        .on_size_change((_size, cx) => {
          if (this.spaces.activeAt < 0) return;
          this.revealSpace();
          cx.notify();
        })
        .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx)), spaceRows));
  }

  // mist: when the focused agent changes (agent.next/prev, cmd-] by default, or a click elsewhere), scroll the Agents
  // list just enough to show its row. Only on a change, so scrolling by hand is left alone.
  revealAgent(narrow) {
    const { focusedKey: key, focusedAt: at } = this.agents;
    if (key === this.revealedAgent && narrow === this.agentNarrow) return;
    this.revealedAgent = key;
    this.agentNarrow = narrow;
    if (key !== null && at >= 0) this.bar.reveal(at, this.cx);
  }

  agentList(t, narrow) {
    const rows = this.agents.rows(t, narrow);
    this.revealAgent(narrow);
    return v_flex().size_full().min_h(0).text_size(13)
      .child(div().h(1).mx(narrow ? 10 : 8).flex_none().bg(t.border))
      .when(!narrow, el => el.child(this.heading(t, this.agentsTitle(t)).mx(8).mt(5)))
      .when(narrow, el => el.child(div().h(6).flex_none()))
      .when(!narrow && agents().length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .tooltip("Older versions and agents inside tmux may not report it.")
        .child("Agents show up here once they report their status.")))
      .child(this.bar.wrap(t, "sheet-agents", v_flex().id("sheet-agents").px(narrow ? 0 : 8), rows));
  }

  render() {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return this.top(t, narrow, window()?.platform === "macos", width);
      case "foot": case "gear": return this.footer(t, narrow);
      case "agents": return this.agents ? this.agentList(t, narrow) : div().size_full();
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
