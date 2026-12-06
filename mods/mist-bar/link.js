import { exec } from "herdr";
import { openInNvim } from "./nvim.js";

// Clicking a file link opens it in the tab's nvim pane (see nvim.js).
// Relative links (keys.json, layouts/mist.json) resolve against the terminal's folder.
// URLs, missing files and folders are left to Herdr's usual opener.
export async function handleLink({ link, source }) {
  if (link.kind !== "file") return "pass";
  let path = link.path;
  if (!path && source.cwd) {
    const raw = link.raw.replace(/(:\d+){1,2}$/, "").replace(/#L\d+(-L?\d+)?$/, "");
    path = raw.startsWith("/") ? raw : `${source.cwd}/${raw.replace(/^\.\//, "")}`;
  }
  if (!path || (await exec("test", ["-f", path])).code !== 0) return "pass";
  return (await openInNvim(source, path, link.line)) ? "handled" : "pass";
}
