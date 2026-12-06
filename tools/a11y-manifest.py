#!/usr/bin/env python3
"""Maintainer tool: rebuilds mods/a11y/manifest.json and mods/a11y/urls.txt.

Reads W3C's published WCAG 2.2 spec and APG pattern and practices pages (one request at a time).
End users never run this: they get the generated files, and sync.sh only needs curl.
Run:  python3 -I tools/a11y-manifest.py
"""
import html, json, re, sys, time, urllib.request

WCAG_TR = "https://www.w3.org/TR/WCAG22/"
UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/%s.html"
APG = "https://www.w3.org/WAI/ARIA/apg/"
PRINCIPLES = {"1": "Perceivable", "2": "Operable", "3": "Understandable", "4": "Robust"}


def get(url):
    time.sleep(0.3)
    req = urllib.request.Request(url, headers={"User-Agent": "mist-a11y-manifest"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "ignore")


def text(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def main_of(page):
    m = re.search(r"<main[\s\S]*?</main>", page)
    return m.group(0) if m else page


def wcag():
    page = get(WCAG_TR)
    out = []
    for m in re.finditer(r'<section id="([^"]+)" class="guideline">\s*<div class="header-wrapper"><h4[^>]*><bdi class="secno">Success Criterion ([\d.]+) </bdi>([\s\S]*?)</h4>', page):
        slug, num, title = m.group(1), m.group(2), text(m.group(3))
        level = re.search(r"\(Level (A{1,3})\)", page[m.end(): m.end() + 900])
        if not level:  # removed criteria (4.1.1) have no level
            continue
        guideline = ".".join(num.split(".")[:2])
        out.append({"kind": "wcag", "id": num, "title": title, "level": level.group(1),
                    "principle": PRINCIPLES[num[0]], "guideline": guideline,
                    "url": UNDERSTANDING % slug, "file": f"wcag/{slug}.html"})
    return out


def apg():
    out = []
    index = main_of(get(APG + "patterns/"))
    for href, body in re.findall(r'<a[^>]*href="([a-z0-9-]+)/"[^>]*>([\s\S]*?)</a>', index):
        title = text(re.search(r'<span>([\s\S]*?)</span>', body).group(1)) if "<span>" in body else text(body)
        url = f"{APG}patterns/{href}/"
        out.append({"kind": "apg", "id": href, "title": title, "url": url, "file": f"apg/{href}.html"})
        page = main_of(get(url))
        for ex_href, ex_title in re.findall(r'<a[^>]*href="(?:\.\./)?(?:\./)?(examples/[a-z0-9-]+/)"[^>]*>([\s\S]*?)</a>', page):
            ex_id = f"{href}/{ex_href.rstrip('/')}"
            if any(e["id"] == ex_id for e in out):
                continue
            out.append({"kind": "apg", "id": ex_id, "title": text(ex_title), "parent": href,
                        "url": f"{APG}patterns/{ex_id}/", "file": f"apg/{ex_id}.html"})
    return out


def practices():
    out = []
    index = main_of(get(APG + "practices/"))
    seen = set()
    for href, body in re.findall(r'<a[^>]*href="([a-z0-9-]+)/"[^>]*>([\s\S]*?)</a>', index):
        if href in seen:
            continue
        seen.add(href)
        title = text(body) or href
        out.append({"kind": "apg", "id": f"practices/{href}", "title": title, "section": "practices",
                    "url": f"{APG}practices/{href}/", "file": f"apg/practices/{href}.html"})
    return out


def main():
    items = wcag() + apg() + practices()
    with open("mods/a11y/manifest.json", "w") as f:
        json.dump({"wcag": "2.2", "source": "https://www.w3.org/WAI/", "items": items}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    with open("mods/a11y/urls.txt", "w") as f:  # "<file> <url>", read by sync.sh with plain sh
        for it in items:
            f.write(f"{it['file']} {it['url']}\n")
    with open("mods/a11y/index.tsv", "w") as f:  # for grep/awk: kind, id, level, title, file
        for it in items:
            f.write("\t".join([it["kind"], it["id"], it.get("level", "-"), it["title"].replace("\t", " "), it["file"]]) + "\n")
    sc = sum(1 for i in items if i["kind"] == "wcag")
    print(f"{sc} WCAG criteria, {len(items) - sc} APG pages", file=sys.stderr)


main()
