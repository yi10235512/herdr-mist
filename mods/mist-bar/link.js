import { exec, readTextFile, appHome, run, setShared } from "herdr";
import { openInNvim } from "./nvim.js";

// Clicking a link in a terminal:
//  - a file opens in the tab's nvim pane (see nvim.js); relative links (keys.json, layouts/mist.json)
//    resolve against the terminal's folder
//  - a w3.org WCAG 2.2 / APG address that the A11y panel has downloaded opens the panel on that page
// Everything else (other URLs, missing files, folders) keeps Herdr's usual opener.

const norm = (u) => u.replace(/#.*$/, "").replace(/\.html$/, "").replace(/\/$/, "").replace("://w3.org", "://www.w3.org");

// The A11y page for a w3.org address, or null (also null when nothing is downloaded).
async function a11yPage(url) {
  const text = await readTextFile(`${appHome()}/mist-a11y/index.json`);
  if (!text) return null;
  let items;
  try { items = JSON.parse(text).items; } catch { return null; }
  const tr = url.match(/\/(?:TR\/WCAG22\/?|WAI\/WCAG22\/quickref\/?)#([\w-]+)/);
  if (tr) return items.find((i) => i.kind === "wcag" && i.file === `wcag/${tr[1]}.html`) ?? null;
  return items.find((i) => norm(i.url) === norm(url)) ?? null;
}

export async function handleLink({ link, source }) {
  if (link.kind === "url") {
    const item = await a11yPage(link.url);
    if (!item) return "pass";
    setShared("a11y.open", { id: item.id, url: item.url, at: Date.now() });
    run("layout.select", { stack: "panel-body", child: "a11y" });
    run("layout.show", { id: "panel" });
    return "handled";
  }
  if (link.kind !== "file") return "pass";
  let path = link.path;
  if (!path && source.cwd) {
    const raw = link.raw.replace(/(:\d+){1,2}$/, "").replace(/#L\d+(-L?\d+)?$/, "");
    path = raw.startsWith("/") ? raw : `${source.cwd}/${raw.replace(/^\.\//, "")}`;
  }
  // A remote terminal's file is checked (and opened, see nvim.js) on its machine.
  if (!path || (await exec("test", ["-f", path], source.machine ? { on: source.machine } : undefined)).code !== 0) return "pass";
  return (await openInNvim(source, path, link.line)) ? "handled" : "pass";
}
