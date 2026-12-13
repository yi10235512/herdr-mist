// Derived from the `sheet-side` mod shipped with the Herdr app (Herdr app 0.1.20, file sheet-side/agents.js),
// licensed under the Apache License, Version 2.0 (see LICENSE and NOTICE in the repository root).
// This file was modified for the Mist layout; it is not part of Herdr.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { railTint, railRing, markFill } from "./spaces.js";
import { agents, terminals, panes, focused, spaces, hc, run, shared, setAgentOrder, window, layoutOptions } from "herdr";

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

// Keep the same title rules as the shipped Agents list.
const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead?.terminal ?? lead?.address) && live !== program && !path && !live.includes("@") && live.toLowerCase() !== lead?.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, detail, key });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

// A working Claude hops the way Pixbuddy's Clawd does: stands a while, crouches (corners clipped,
// body sunk onto its legs), springs up with the legs drawn in, crouches once more, stands again.
// One SVG per pose (clawd-*.svg), each a single outline, so there are no seams between parts and the
// two eyes are exact mirrors.
const CYCLE = [["stand", 1000], ["squash", 120], ["hop", 220], ["squash", 110]];
const CYCLE_MS = CYCLE.reduce((sum, [, ms]) => sum + ms, 0);
const isClawd = program => Boolean(program?.icon?.includes("claude"));
function clawdPose(address, now = Date.now()) {
  let h = 0;
  for (const ch of address) h = (h * 31 + ch.charCodeAt(0)) % CYCLE_MS; // each agent on its own beat
  let t = (now + h) % CYCLE_MS;
  for (const [pose, ms] of CYCLE) { if (t < ms) return pose; t -= ms; }
  return "stand";
}
// mist: Clawd is drawn in its agent's space colour (the mark the Spaces list shows), so the
// space reads from the icon alone, in the folded rail too. Each pose is one path with the eyes
// cut out, so a tinted svg keeps them.
const agentFill = (t, a) => markFill(t, (shared("space.colors") ?? {})[a.space]);
function clawd(size, pose, fill) {
  return svg(`mods/mist-side/clawd-${pose}.svg`).size(size).flex_none().text_color(fill);
}
const workingClawd = (a, size, t) => a.status === "working" && isClawd(a.program) ? clawd(size, clawdPose(a.address), agentFill(t, a)) : null;
// An idle or waiting Clawd stands still, in the same colour; other programs keep their own icon.
const agentIcon = (a, size, t) => isClawd(a.program) ? clawd(size, "stand", agentFill(t, a)) : appIcon(a.program, size, t);

// Other programs' icons keep a plain hop while working.
const bounce = (pic, working) => working && pic
  ? div().relative().flex_none().loop("top", { from: 0, to: -3, period: 600, easing: "ease-out" }).child(pic)
  : pic;

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

function mark(t, status, compact = false) {
  if (status === "blocked") return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
    .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  const dot = div().size(7).rounded_full();
  if (status === "working") return slot.child(dot.bg(t.working).loop("opacity", { from: 1, to: 0.3, period: 1400 }));
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
    // Repaint only when a working Claude changes pose, not on every tick.
    if (persist) cx.timer.every(40, cx => {
      if (!window()?.visible) return;
      const beat = agents().filter(a => a.status === "working" && isClawd(a.program)).map(a => clawdPose(a.address)).join();
      if (beat !== this.beat) { this.beat = beat; if (beat) cx.notify(); }
    });
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    // The core's label is the confirmation, even if the write was sent earlier.
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    // Use the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow pin cannot overwrite a newer unpin.
    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }

  row(t, a, { label, detail }, members, now, byPriority, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const duration = age(now - this.changed[a.address].at);
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = agentIcon(a, 18, t);
    const full = byPriority || a.pinned;
    const title = full ? a.space_name || label : detail ?? (/^\d+$/.test(label) ? a.program?.name || label : label);
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    // Every row has two lines: name and status mark on the first, git branch (when the pane has one) and
    // age on the second; the icon sits on the first line.
    const branch = panes().find(p => p.pane === a.pane)?.branch ?? null;
    const iconEl = pic ? div().id(`agent-icon-${a.address}`).flex_none().child(workingClawd(a, 18, t) ?? bounce(pic, a.status === "working"))
      .when(members.length > 0 && !forced, icon => icon.on_click(toggle)) : null;
    const nameEl = h_flex().flex_1().min_w(0).items_center().gap(5)
      .child(div().min_w(0).max_w(full && detail ? 112 : 200).truncate().text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
      .when(full && Boolean(detail), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${detail}`)));
    const machineEl = machine ? div().text_size(10).text_color(t.dim).child(machine) : null;
    const helperEl = members.length > 0 ? h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
      .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
      .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
      .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
      .when(folded, btn => btn.child(String(members.length))) : null;
    const hovered = this.hovered === a.address;
    const pinEl = hovered ? div().id(`pin-${a.address}`).p(2).rounded(4).flex_none().text_color(t.dim).cursor_pointer()
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .tooltip(a.pinned ? "Unpin" : "Pin to the top")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.togglePin(a, cx);
      })
      .child(svg(`mods/workspace-chrome/${a.pinned ? "pin-off" : "pin"}.svg`).size(13)) : null;
    const timeEl = div().flex_none().text_size(11.5).text_color(t.dim).child(duration);
    const markEl = mark(t, a.status, byPriority && !a.pinned);
    const base = h_flex().id(`agent-${a.address}`).px(8).gap(7).rounded(7).flex_none()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, machine].filter(Boolean).join(" \u00b7 "))
      .on_hover((over, cx) => {
        if (over) this.hovered = a.address;
        else if (this.hovered === a.address) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }));
    return base.h(44).pt(5).items_start()
      .when(Boolean(iconEl), el => el.child(h_flex().h(18).flex_none().items_center().child(iconEl)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().h(18).min_w(0).items_center().gap(7)
          .children([nameEl, machineEl, helperEl, pinEl, markEl].filter(Boolean)))
        .child(h_flex().h(16).min_w(0).items_center().gap(4).text_size(11).text_color(t.dim)
          .when(Boolean(branch), el => el.child(svg("mods/workspace-chrome/branch.svg").size(11).flex_none())
            .child(div().min_w(0).truncate().child(branch)))
          .child(div().flex_none().child(branch ? `\u00b7 ${duration}` : duration))));
  }

  subRow(t, parent, { terminal: k, status, lines }, shown, listed, byPriority) {
    const pic = appIcon(k.program, 14, t);
    return h_flex().id(`helper-${parent}-${k.address}`).h(26).pl(28).pr(8).rounded(7).flex_none().items_center()
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(listed.has(k.address) ? "pane.focus" : "terminal.peek", { terminal: k.address }))
      .children(lines.map(line => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), el => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(bounce(pic, status === "working"))))
      .child(div().flex_1().min_w(0).truncate().text_color(k.address === shown ? t.foreground : t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, byPriority));
  }

  rows(t, rail) {
    const all = terminals();
    if (this.persist) this.restorePins(all);
    const list = agents().map(agent => {
      const request = this.pendingPins.get(agent.address);
      if (!request?.visible) return agent;
      if (request.accepted && agent.pinned === request.pinned) {
        this.pendingPins.delete(agent.address);
        return agent;
      }
      return { ...agent, pinned: request.pinned };
    });
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const tree = (parent, lead = []) => {
      const members = families.get(parent) ?? [];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    const helpers = new Map(list.map(a => [a.address, tree(a.address)]));
    const nested = new Set([...helpers.values()].flatMap(ks => ks.map(k => k.terminal.address)));
    const status = a => [a.status, ...helpers.get(a.address).map(k => k.status === "done" ? "idle" : k.status)]
      .reduce((top, next) => urgency(next) > urgency(top) ? next : top, null);
    const now = Date.now();
    this.track(list, now);
    const top = list.filter(a => rail || a.pinned || !nested.has(a.address)).map(a => ({ agent: a, state: status(a) }));
    // Grouped by space, in the order the app lists them: an agent stays in its space's group whatever
    // its status, so rows never jump between groups. The status shows on each row's mark.
    const flat = false;
    const byPriority = false;
    const pinned = top.filter(item => item.agent.pinned);
    const rest = top.filter(item => !item.agent.pinned);

    const ordered = [...pinned, ...rest];
    setAgentOrder(ordered.map(({ agent }) => agent.address));
    // A fixed cell centered in the rail: the rail is wider where window buttons sit above it.
    // mist: where the focused agent's row lands among the children this returns (the list scrolls
    // by its direct children), and which agent it is, so the sidebar can bring it into view.
    this.focusedKey = ordered.find(({ agent }) => agent.focused)?.agent.address ?? null;
    this.focusedAt = -1;
    if (rail) this.focusedAt = ordered.findIndex(({ agent }) => agent.focused);
    if (rail) return ordered.map(({ agent: a }, i) => h_flex().flex_none().justify_center().child(h_flex().id(`agent-${a.address}`).size(30).my(2)
      .rounded(7).when(a.focused, el => railRing(el, true)).flex_none().items_center().justify_center().when(Boolean(railTint(t, a.status, a.focused)), el => el.bg(railTint(t, a.status, a.focused))).hover(s => s.bg(t.hover))
      .tooltip(`${a.space_name} · ${a.tab_name}`).on_click(() => run("pane.focus", { pane: a.pane }))
      .child(div().flex_none().mt(1).child(workingClawd(a, 18, t) ?? bounce(agentIcon(a, 18, t), a.status === "working") ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))));

    const titles = labelsFor(ordered.map(({ agent }) => agent));
    const shown = focused()?.agent;
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : [];
    for (const item of rest) {
      const { agent, state } = item;
      const section = state ?? "idle";
      const id = flat ? "all" : byPriority ? `status-${section}` : `space-${agent.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(item);
      else groups.push({ id, label: flat ? null : byPriority ? sections[section] : (agent.address.includes("/") ? `${agent.space_name} · ${agent.address.split("/")[0]}` : agent.space_name), members: [item], state: flat ? null : byPriority ? section : null });
    }
    let at = 0; // children emitted so far
    return groups.flatMap(({ id, label, members, state }) => {
      const idle = state === "idle";
      const open = idle ? this.idleOpen : !this.folded.has(id);
      const top = members.reduce((top, { agent }) => urgency(agent.status) > urgency(top) ? agent.status : top, null);
      const header = h_flex().id(`agent-section-${id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().text_size(11.5)
        .text_color(idle ? t.muted : t[state] ?? t.dim).child(div().font_medium().truncate().child(label ?? ""))
        .when(byPriority || !open, el => el.child(div().text_color(t.dim).child(String(members.length))))
        .cursor_pointer()
        .on_click((_e, cx) => {
          if (idle) {
            this.idleOpen = !open;
            if (this.persist) localStorage.setItem("idle.open", String(this.idleOpen));
          } else if (open) this.folded.add(id);
          else this.folded.delete(id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && !byPriority && top && top !== "idle", el => el.child(mark(t, top, true)))
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).text_color(t.dim));
      const choices = helperChoices();
      const headerAt = at;
      if (label !== null) at += 1;
      // A focused agent in a folded group: show its group's header instead.
      if (!open && members.some(({ agent }) => agent.focused)) this.focusedAt = headerAt;
      return [...(label === null ? [] : [header]), ...(open ? members.flatMap(({ agent: a }) => {
        const kids = helpers.get(a.address);
        const forced = kids.some(k => k.status === "blocked");
        // Until the person chooses, the layout's option decides; a helper that needs you always shows.
        const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
        // mist: mx(2) keeps a group's rows clear of the scroll pill, with the same gap on the left so
        // a focused row's fill sits evenly in the card (and as wide as a Space's, also mx 2);
        // the headers keep the full width. pr(5.5) puts the status mark's middle (a 14px slot)
        // under the header's chevron (13px, pr 8): 2 + 5.5 + 7 = 8 + 6.5 from the right.
        if (a.focused) this.focusedAt = at;
        at += 1 + (folded ? 0 : kids.length);
        return [this.row(t, a, titles.get(a.address), kids, now, byPriority, folded, forced),
          ...(folded ? [] : kids.map(k => this.subRow(t, a.address, k, shown, listed, byPriority)))].map(r => r.mx(2).pr(5.5));
      }) : [])];
    });
  }
}
