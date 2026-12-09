// Vault panel logic with no Herdr APIs in it, so it can be tested with node:
// config, excluding folders, front matter, [[wikilinks]], blocks, search and the folder tree.

export const DEFAULT_EXCLUDE = [".git", ".obsidian", ".trash", "node_modules"];
const EXT = /\.(md|markdown)$/i;

export function parseConfig(text) {
  try {
    const c = JSON.parse(text);
    if (c && typeof c.path === "string" && c.path) {
      return { path: c.path, exclude: Array.isArray(c.exclude) ? c.exclude.filter((x) => typeof x === "string" && x.trim()) : [] };
    }
  } catch {}
  return null;
}

// "Raw", "drafts/*", "a/b": a plain name matches a folder (or file) of that name anywhere, a path
// with a slash matches from the vault root; * is a wildcard inside one name.
export function matcher(patterns) {
  const res = patterns.map((p) => p.trim().replace(/^\.?\/+|\/+$/g, "")).filter(Boolean).map((p) => {
    const body = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
    return new RegExp(p.includes("/") ? `^${body}(/|$)` : `(^|/)${body}(/|$)`, "i");
  });
  return (rel) => res.some((r) => r.test(rel));
}

export const splitList = (s) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

const unquote = (v) => v.replace(/^(['"])(.*)\1$/, "$2");
const asList = (v) => v.replace(/^\[|\]$/g, "").split(",").map((x) => unquote(x.trim()).replace(/^#/, "")).filter(Boolean);

function frontmatter(src) {
  const meta = {};
  let key = null;
  for (const line of src.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) {
      key = kv[1].toLowerCase();
      const v = kv[2].trim();
      if (key === "title") meta.title = unquote(v);
      if (key === "tags" || key === "tag") { meta.tags = v ? asList(v) : []; key = "tags"; }
      continue;
    }
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && key === "tags") (meta.tags ??= []).push(unquote(item[1].trim()).replace(/^#/, ""));
  }
  return meta;
}

// { body, title, tags }: the note without its front matter, and what the front matter says.
export function parseNote(text) {
  let body = text, meta = {};
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (m) { body = text.slice(m[0].length); meta = frontmatter(m[1]); }
  const h1 = body.match(/^#\s+(.+?)\s*#*\s*$/m);
  return { body, title: meta.title || h1?.[1] || null, tags: meta.tags ?? [] };
}

export const baseName = (p) => p.split("/").pop().replace(EXT, "");
const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

export function makeIndex(paths) {
  const byName = new Map();
  for (const p of paths) {
    const k = baseName(p).toLowerCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(p);
  }
  for (const list of byName.values()) list.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  return { set: new Set(paths), byName, paths };
}

// The note a link names: by path from the vault root, or by name anywhere (the closest one wins).
export function resolveLink(target, from, index) {
  const t = target.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!t) return from;
  const noExt = t.replace(EXT, "");
  for (const ext of [".md", ".markdown"]) if (index.set.has(noExt + ext)) return noExt + ext;
  const lower = noExt.toLowerCase();
  if (lower.includes("/")) return index.paths.find((p) => p.replace(EXT, "").toLowerCase().endsWith("/" + lower)) ?? null;
  const list = index.byName.get(lower);
  if (!list) return null;
  return list.find((p) => dirOf(p) === dirOf(from)) ?? list[0];
}

// A link relative to the note, "../x.md" or "sub/y.md": the note it points at, if the vault has it.
export function resolveRelative(href, from, index) {
  const raw = href.split("#")[0];
  if (!raw || !EXT.test(raw)) return null;
  const out = dirOf(from) ? dirOf(from).split("/") : [];
  for (const part of decodeURIComponent(raw).split("/")) {
    if (part === "..") out.pop(); else if (part && part !== ".") out.push(part);
  }
  const p = out.join("/");
  return index.set.has(p) ? p : null;
}

const enc = (p) => p.split("/").map(encodeURIComponent).join("/").replace(/\(/g, "%28").replace(/\)/g, "%29");
export const noteUrl = (path, heading) => `vault:${enc(path)}${heading ? "#" + encodeURIComponent(heading) : ""}`;
export function parseNoteUrl(url) {
  const [p, h] = url.slice("vault:".length).split("#");
  return { path: decodeURIComponent(p), heading: h ? decodeURIComponent(h) : null };
}

// Wikilinks become ordinary Markdown links to vault:<path>; ones that name nothing stay plain text.
export function toMarkdown(body, from, index) {
  const link = (inner, embed) => {
    const [targetPart, alias] = inner.split("|");
    const [target, heading] = targetPart.split("#");
    const path = resolveLink(target, from, index);
    const label = (alias ?? (target.trim() || heading || "")).trim() || (heading ?? "");
    if (!path) return embed ? `_${label}_` : label;
    return `[${embed ? "↪ " : ""}${label}](${noteUrl(path, heading?.trim())})`;
  };
  const convert = (s) => s.replace(/(!?)\[\[([^\]\n]+)\]\]/g, (_m, bang, inner) => link(inner, bang === "!"));
  return body
    .split(/(^```[\s\S]*?^```|^~~~[\s\S]*?^~~~)/m)
    .map((part, i) => (i % 2 ? part : part.split(/(`[^`\n]*`)/).map((x, j) => (j % 2 ? x : convert(x))).join("")))
    .join("");
}

// Paragraph-sized pieces (cut at blank lines outside code fences), so the panel can scroll to a hit.
export function blocksOf(md) {
  const out = [];
  let cur = [], fence = false;
  const flush = () => { if (cur.length) { out.push(cur.join("\n")); cur = []; } };
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && !line.trim()) { flush(); continue; }
    cur.push(line);
  }
  flush();
  return out;
}

const plainHeading = (s) => s.replace(/[*_`#]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim().toLowerCase();
export function headingBlock(blocks, heading) {
  const want = plainHeading(heading);
  return blocks.findIndex((b) => /^#{1,6}\s/.test(b) && plainHeading(b.split("\n")[0]) === want);
}

// [start, end) of every match of q in a block as the panel shows it (link addresses are not shown).
export function ranges(block, q) {
  if (!q) return [];
  const shown = block.replace(/\]\([^)]*\)/g, (m) => " ".repeat(m.length)).toLowerCase();
  const out = [], needle = q.toLowerCase();
  for (let i = shown.indexOf(needle); i >= 0; i = shown.indexOf(needle, i + needle.length)) out.push([i, i + needle.length]);
  return out;
}

// An entry is { path, name, title, tags, body, lower } (body/lower are "" until the file is read).
export function entryOf(path, text) {
  const note = text === null ? { body: "", title: null, tags: [] } : parseNote(text);
  const name = baseName(path);
  return {
    path, name, title: note.title, tags: note.tags, body: note.body, unreadable: text === null,
    lower: `${name}\n${note.title ?? ""}\n${path}\n${note.body}`.toLowerCase(),
  };
}

const flat = (s) => s.replace(/\s+/g, " ").trim();
function snippets(body, word, max = 2) {
  const low = body.toLowerCase(), out = [];
  let from = 0;
  while (out.length < max) {
    const i = low.indexOf(word, from);
    if (i < 0) break;
    const a = Math.max(0, i - 36), b = Math.min(body.length, i + word.length + 56);
    out.push((a > 0 ? "…" : "") + flat(body.slice(a, b)) + (b < body.length ? "…" : ""));
    from = i + word.length + 90;
  }
  return out;
}

// "word word #tag": every word must appear in the name, title, path or text; every #tag must be on the note.
export function search(entries, query) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const tags = tokens.filter((t) => t.length > 1 && t[0] === "#").map((t) => t.slice(1));
  const words = tokens.filter((t) => !(t.length > 1 && t[0] === "#"));
  const out = [];
  for (const e of entries) {
    if (tags.some((t) => !e.tags.some((x) => x.toLowerCase().includes(t)))) continue;
    if (words.some((w) => !e.lower.includes(w))) continue;
    const head = `${e.name}\n${e.title ?? ""}`.toLowerCase();
    let score = 0;
    for (const w of words) score += (head.includes(w) ? 4 : 0) + (e.path.toLowerCase().includes(w) ? 1 : 0);
    out.push({ entry: e, score, snippets: words.length ? snippets(e.body, words[0]) : [] });
  }
  return out.sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));
}

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

// Rows of the folder tree: { dir, path, name, depth, open } and { file, path, name, depth }.
export function treeRows(paths, expanded) {
  const root = { dirs: new Map(), files: [] };
  for (const p of paths) {
    const parts = p.split("/");
    let node = root;
    for (const d of parts.slice(0, -1)) {
      if (!node.dirs.has(d)) node.dirs.set(d, { dirs: new Map(), files: [] });
      node = node.dirs.get(d);
    }
    node.files.push(p);
  }
  const rows = [];
  const walk = (node, prefix, depth) => {
    for (const d of [...node.dirs.keys()].sort(byName)) {
      const path = prefix + d, open = expanded.has(path);
      rows.push({ dir: true, path, name: d, depth, open });
      if (open) walk(node.dirs.get(d), path + "/", depth + 1);
    }
    for (const f of node.files.sort((a, b) => byName(baseName(a), baseName(b)))) rows.push({ file: true, path: f, name: baseName(f), depth });
  };
  walk(root, "", 0);
  return rows;
}

export const allDirs = (paths) => {
  const set = new Set();
  for (const p of paths) {
    const parts = p.split("/").slice(0, -1);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/"));
  }
  return set;
};
