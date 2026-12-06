import { exec, focused, hc, home, panes, run, shared, setShared } from "herdr";

// One persistent nvim per tab, shown as a right-hand pane on demand.
// The nvim runs as an hc terminal that outlives its pane and listens on a
// socket; the pane only runs `hc attach`, so closing it detaches and keeps
// buffers and cursor. Clicked file links are opened in that nvim over the socket.
const KEY = "mist-nvim.panes"; // { [tabId]: paneId of the attach pane }
const DIR = () => home() + "/.local/share/mist-nvim";

const nameFor = (tab) => "nvim-" + tab.replace(/[^a-z0-9]/gi, "").slice(-12).toLowerCase();
const sockFor = (name) => `${DIR()}/${name}.sock`;
const delay = (s) => exec("sleep", [String(s)]);
const vimStr = (s) => "'" + s.replace(/'/g, "''") + "'";

// Makes sure the tab's nvim terminal runs with a socket; returns the socket path.
async function ensureNvim(tab, cwd) {
  const name = nameFor(tab);
  const sock = sockFor(name);
  const live = (await hc(["get", name, "--json"])).code === 0;
  const hasSock = (await exec("test", ["-S", sock])).code === 0;
  if (live && hasSock) return { name, sock };
  if (live) await hc(["kill", name]); // an nvim started without --listen can't be driven
  await exec("mkdir", ["-p", DIR()]);
  await exec("rm", ["-f", sock]);
  const r = await hc(["run", "--bg", "--no-parent", "--name", name, "--cwd", cwd ?? home(), "nvim", "--listen", sock]);
  if (r.code !== 0) return null;
  for (let i = 0; i < 30; i++) {
    if ((await exec("test", ["-S", sock])).code === 0) break;
    await delay(0.1);
  }
  return { name, sock };
}

// Shows the tab's nvim as a pane to the right of `pane` (does nothing if already shown).
async function showPane(tab, pane, name) {
  const saved = shared(KEY) ?? {};
  const shown = saved[tab] && panes().find((p) => p.pane === saved[tab]);
  if (shown) return shown.pane;
  const r = await exec("herdr-app", ["do", "pane.split", "--direction", "right", "--pane", pane, "--argv", JSON.stringify(["hc", "attach", name])]);
  try {
    const id = JSON.parse(r.stdout).pane;
    if (id) setShared(KEY, { ...saved, [tab]: id });
    return id;
  } catch {
    return null;
  }
}

export async function toggleNvim() {
  const f = focused();
  if (!f?.tab) return;
  const saved = shared(KEY) ?? {};
  const shown = saved[f.tab] && panes().find((p) => p.pane === saved[f.tab]);
  if (shown) return run("pane.close", { pane: shown.pane });
  const n = await ensureNvim(f.tab, f.cwd);
  if (n) await showPane(f.tab, f.pane, n.name);
}

// Opens `path` (at `line`) in the tab's nvim, showing its pane first.
export async function openInNvim({ tab, pane, cwd }, path, line) {
  if (!tab || !pane) return false;
  const n = await ensureNvim(tab, cwd);
  if (!n) return false;
  const shownPane = await showPane(tab, pane, n.name);
  const cmd = `execute('edit ' . ${line ? `'+${line} ' . ` : ""}fnameescape(${vimStr(path)}))`;
  const r = await exec("nvim", ["--server", n.sock, "--remote-expr", cmd]);
  if (shownPane) run("pane.focus", { pane: shownPane });
  return r.code === 0;
}

// Move the focused pane's terminal into a tab of its own (it keeps running).
// Does nothing when the pane is already alone in its tab.
export async function popPane() {
  const f = focused();
  if (!f?.terminal || !f.pane) return;
  const all = panes();
  const me = all.find((p) => p.pane === f.pane);
  if (!me || all.filter((p) => p.tab === me.tab).length < 2) return;
  const go = (cmd, args) => exec("herdr-app", ["do", cmd, ...Object.entries(args).flatMap(([k, v]) => ["--" + k, v])]);
  await go("terminal.park", { terminal: f.terminal });
  const r = await go("terminal.keep", { terminal: f.terminal, place: "tab" });
  try {
    const tab = JSON.parse(r.stdout).tab;
    const name = me.name || (me.title && !/^t\d+$/.test(me.title) ? me.title : null);
    if (tab && name) await go("tab.rename", { id: tab, name });
  } catch {}
}
