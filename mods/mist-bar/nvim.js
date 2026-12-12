import { exec, focused, hc, home, panes, run, shared, setShared, spaces } from "herdr";

// One persistent nvim per tab, shown as a right-hand pane on demand.
// The nvim runs as an hc terminal that outlives its pane and listens on a
// socket; the pane only runs `hc attach`, so closing it detaches and keeps
// buffers and cursor. Clicked file links are opened in that nvim over the socket.
// A tab on another machine (a remote space) gets its nvim on that machine:
// `machine` below is a space's `machine` (`hc machine ls`), null for this computer.
const KEY = "mist-nvim.panes"; // { [tabId]: paneId of the attach pane }

const nameFor = (tab) => "nvim-" + tab.replace(/[^a-z0-9]/gi, "").slice(-12).toLowerCase();
const delay = (s) => exec("sleep", [String(s)]);
const vimStr = (s) => "'" + s.replace(/'/g, "''") + "'";
const run_ = (cmd, args, machine) => exec(cmd, args, machine ? { on: machine } : undefined);
// hc names a terminal on another machine as `machine/name`.
const hcName = (name, machine) => (machine ? `${machine}/${name}` : name);

// The machine a focused() context lives on (its space's machine), null for this computer.
export const machineOf = (f) => spaces().find((s) => s.id === f?.space)?.machine ?? null;

// Where the sockets live on that machine: ~/.local/share/mist-nvim (its own home).
const homes = new Map();
async function dirOn(machine) {
  if (!machine) return home() + "/.local/share/mist-nvim";
  if (!homes.has(machine)) {
    const r = await run_("sh", ["-c", 'printf %s "$HOME"'], machine);
    if (r.code !== 0 || !r.stdout) throw new Error(`can't reach ${machine}`);
    homes.set(machine, r.stdout);
  }
  return homes.get(machine) + "/.local/share/mist-nvim";
}

// Makes sure the tab's nvim terminal runs with a socket; returns { name, sock, machine }.
async function ensureNvim(tab, cwd, machine = null) {
  const name = nameFor(tab);
  const dir = await dirOn(machine);
  const sock = `${dir}/${name}.sock`;
  const live = (await hc(["get", hcName(name, machine), "--json"])).code === 0;
  const hasSock = (await run_("test", ["-S", sock], machine)).code === 0;
  if (live && hasSock) return { name, sock, machine };
  if (live) await hc(["kill", hcName(name, machine)]); // an nvim started without --listen can't be driven
  await run_("mkdir", ["-p", dir], machine);
  await run_("rm", ["-f", sock], machine);
  const where = machine ? ["--on", machine] : [];
  const r = await hc(["run", "--bg", "--no-parent", ...where, "--name", name, ...(cwd || !machine ? ["--cwd", cwd ?? home()] : []), "nvim", "--listen", sock]);
  if (r.code !== 0) return null;
  for (let i = 0; i < 30; i++) {
    if ((await run_("test", ["-S", sock], machine)).code === 0) break;
    await delay(0.1);
  }
  return { name, sock, machine };
}

// Shows the tab's nvim as a pane to the right of `pane` (does nothing if already shown).
// The split runs on the pane's machine, so the bare name reaches that machine's core.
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
  const n = await ensureNvim(f.tab, f.cwd, machineOf(f));
  if (n) await showPane(f.tab, f.pane, n.name);
}

// Opens `path` (at `line`) in the tab's nvim, showing its pane first.
export async function openInNvim(where, path, line) {
  return (await tryOpen(where, path, line)) === null;
}

// Like openInNvim, but returns why it failed (a short string), or null when the file opened.
// `machine`: where the tab and the file are (null: this computer).
async function tryOpen({ tab, pane, cwd, machine = null }, path, line) {
  if (!tab || !pane) return "no tab or pane";
  const n = await ensureNvim(tab, cwd, machine);
  if (!n) return `nvim didn't start${machine ? ` on ${machine}` : ""} (is it on the PATH?)`;
  const shownPane = await showPane(tab, pane, n.name);
  const cmd = `execute('edit ' . ${line ? `'+${line} ' . ` : ""}fnameescape(${vimStr(path)}))`;
  const r = await run_("nvim", ["--server", n.sock, "--remote-expr", cmd], machine);
  if (shownPane) run("pane.focus", { pane: shownPane });
  return r.code === 0 ? null : `nvim refused the file: ${(r.stderr || "").trim().split("\n").pop() || "exit " + r.code}`;
}

// Other mods can't import this file (mods may only import from their own folder), so they
// ask through shared state: setShared(OPEN_KEY, { id, tab, pane, cwd, machine, path, line }), then
// run("mist-bar.open-file"). The answer lands in shared(OPEN_DONE_KEY) as { id, ok, reason }.
const OPEN_KEY = "mist-nvim.open";
const OPEN_DONE_KEY = "mist-nvim.opened";

export async function openRequested() {
  const req = shared(OPEN_KEY);
  if (!req?.id || !req.path) return;
  setShared(OPEN_KEY, null);
  let reason;
  try { reason = await tryOpen(req, req.path, req.line); } catch (e) { reason = String(e); }
  setShared(OPEN_DONE_KEY, { id: req.id, ok: reason === null, reason });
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
