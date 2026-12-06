// Page handling for the A11y panel, free of Herdr APIs so it can be tested with node.

// The page's <main> content, without the site chrome around it. TextView ignores CSS,
// so the line breaks W3C's stylesheet draws are put back as <br>.
export function mainOf(html) {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return stripBalanced(m ? m[0] : html, '<div id="ex1"', "div")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<(script|style|svg|nav|noscript|button|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(meta|link)\b[^>]*>/gi, "")
    .replace(/<span class="[^"]*type-of-guidance[^"]*">([\s\S]*?)<\/span>(\s*<br\s*\/?>)?/gi,
      (all, inner) => (inner.replace(/<[^>]*>/g, "").trim() ? all.replace(/(<br\s*\/?>)?\s*$/i, "") + "<br>" : ""))
    .replace(/<dt\b[^>]*>/gi, "<br><b>").replace(/<\/dt>/gi, "</b><br>")
    .replace(/<\/dd>/gi, "$&<br>")
    // list items inside table cells lose their breaks too
    .replace(/<td\b[\s\S]*?<\/td>/gi, (cell) => cell.replace(/<\/li>/gi, "$&<br>"));
}

// Removes every <tag ...> element whose opening tag matches `open`, nested tags included.
export function stripBalanced(html, open, tag) {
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


export function plain(html) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

// Tables (TextView paints them with its own dark fill, so they are drawn by the panel, border only)
// and the text between them, each with its offset in `html`.
function segments(html) {
  const out = [];
  let last = 0;
  for (const m of html.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    if (m.index > last) out.push({ html: html.slice(last, m.index), start: last });
    const rows = [...m[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((r) =>
      [...r[0].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => ({ head: c[1].toLowerCase() === "th", html: c[2] })));
    out.push({ rows: rows.filter((r) => r.length), start: m.index });
    last = m.index + m[0].length;
  }
  if (last < html.length) out.push({ html: html.slice(last), start: last });
  return out;
}

// Cuts text at paragraph, heading and list boundaries (never inside a list), so the panel can
// scroll to, and mark, a part of a page instead of the whole page.
const LISTY = new Set(["ul", "ol", "dl", "blockquote", "details", "figure", "pre"]);
const CUT = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", ...LISTY]);
function pieces(html, base) {
  const out = [];
  const tag = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
  let depth = 0, from = 0;
  for (let m; (m = tag.exec(html)); ) {
    const name = m[2].toLowerCase();
    if (!m[1]) { if (LISTY.has(name)) depth++; continue; }
    if (LISTY.has(name)) depth = Math.max(0, depth - 1);
    if (depth === 0 && CUT.has(name)) {
      out.push({ html: html.slice(from, tag.lastIndex), start: base + from });
      from = tag.lastIndex;
    }
  }
  if (from < html.length) out.push({ html: html.slice(from), start: base + from });
  return out;
}

// A page as blocks: { html, start, text, level? } or { rows, start, text }, in order, plus a map from
// every id="" in the page to the block that holds it. Blocks with no text join the next one.
export function blocksOf(html) {
  const blocks = [];
  let carry = null;
  const push = (b) => {
    if (carry) { if (b.html !== undefined) { b.html = carry.html + b.html; } b.start = carry.start; carry = null; }
    blocks.push(b);
  };
  for (const seg of segments(html)) {
    if (seg.rows) {
      // one block per row, so find can scroll to the row that holds a hit
      const narrow = seg.rows.every((r) => r.length === 2 && r[0].head);
      seg.rows.forEach((row, r) => push({
        rows: [row], narrow, start: seg.start,
        pos: seg.rows.length === 1 ? "only" : r === 0 ? "first" : r === seg.rows.length - 1 ? "last" : "mid",
        text: plain(row.map((c) => c.html).join(" ")),
      }));
      continue;
    }
    for (const p of pieces(seg.html, seg.start)) {
      const text = plain(p.html);
      if (!text) { carry = carry ? { html: carry.html + p.html, start: carry.start } : { html: p.html, start: p.start }; continue; }
      const h = p.html.match(/<h([1-6])\b/i);
      push({ html: p.html, start: p.start, text, level: h && text.length < 160 ? Number(h[1]) : 0 });
    }
  }
  const ids = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
    let at = 0;
    for (let i = 0; i < blocks.length && blocks[i].start <= m.index; i++) at = i;
    if (!ids.has(m[1])) ids.set(m[1], at);
  }
  return { blocks, ids };
}

// The blocks a link's section covers: a heading runs until the next heading of the same or a higher level.
export function sectionRange(blocks, i) {
  const b = blocks[i];
  if (!b?.level) return [i, i];
  let end = i;
  while (end + 1 < blocks.length && !(blocks[end + 1].level && blocks[end + 1].level <= b.level)) end++;
  return [i, end];
}

const escape = (q) => q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Marks every match of `q` in the text of `html` (never inside a tag): underlined, and the `cur`th one
// (zero-based, -1 for none) with a filled background. TextView takes no CSS, so only tags can style.
// Inside <code> (which paints its own background) the current mark is moved outside of it.
export function mark(html, q, cur = -1) {
  if (!q) return html;
  const re = new RegExp(escape(q), "gi");
  let n = 0, code = 0;
  return html.split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2) {
      if (/^<code\b/i.test(part)) code++; else if (/^<\/code/i.test(part)) code = Math.max(0, code - 1);
      return part;
    }
    return part.replace(re, (m) => {
      if (n++ !== cur) return `<u>${m}</u>`;
      return code ? `</code><mark><code>${m}</code></mark><code>` : `<mark>${m}</mark>`;
    });
  }).join("");
}

export function countIn(text, q) {
  if (!q) return 0;
  return text.toLowerCase().split(q.toLowerCase()).length - 1;
}

// "#section", "#:~:text=quoted%20words" or both ("#section:~:text=..."): where in the page a link points.
export function parseFragment(url) {
  const h = url.indexOf("#");
  if (h < 0) return {};
  const [frag, directive] = url.slice(h + 1).split(":~:");
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const m = directive && directive.match(/(?:^|&)text=([^&]*)/);
  const parts = m ? m[1].split(",").filter((p) => p && !p.endsWith("-") && !(p.startsWith("-") && p.length > 1)).map(decode) : [];
  return { id: frag ? decode(frag) : null, text: parts[0] ?? null };
}
