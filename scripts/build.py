#!/usr/bin/env python3
"""Keeps every page in step with scripts/tools.json, the one list of tools.

Run after adding, renaming or regrouping a tool:

    python3 scripts/build.py

It rewrites, on every page: the grouped nav, the footer's tool columns, the category line above each
tool's title and the "More in this category" links; plus the /tools page, the homepage's grouped tiles,
its counts and structured data, the ⌘K search list and G-key shortcuts in common.js, the sitemap and the
service worker's page list. Running it twice changes nothing.
"""
import html, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "scripts/tools.json").read_text())
CATS = DATA["categories"]
TOOLS = [dict(t, cat=c) for c in CATS for t in c["tools"]]
BY_SLUG = {t["slug"]: t for t in TOOLS}
SITE = "https://eternldraft-geometry-lab.vercel.app"
WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split()
e = lambda s: html.escape(s, quote=True)
changed = []


def write(path, new):
    p = ROOT / path
    if p.read_text() != new:
        p.write_text(new); changed.append(path)


def block(text, name, content):
    """Replace <!-- @name -->…<!-- /@name --> (the markers stay, so the build can run again)."""
    pat = re.compile(rf"<!-- @{name} -->.*?<!-- /@{name} -->", re.S)
    rep = f"<!-- @{name} -->{content}<!-- /@{name} -->"
    return pat.sub(lambda _: rep, text) if pat.search(text) else None


# ------------------------------------------------------------------ nav
def nav(current):
    cur = BY_SLUG.get(current)
    out = ['<nav class="tools" aria-label="Tools">', f'<a href="/" class="ovw"{" aria-current=\"page\"" if current == "/" else ""}>Overview</a>']
    for c in CATS:
        items = "".join(
            f'<a href="{t["slug"]}"{" aria-current=\"page\"" if t["slug"] == current else ""}><i aria-hidden="true">{t["icon"]}</i><span><b>{e(t["name"])}</b><small>{e(t["desc"])}</small></span></a>'
            for t in c["tools"])
        on = " cur" if cur and cur["cat"]["id"] == c["id"] else ""
        out.append(f'<div class="ng{on}" data-cat="{c["id"]}"><button class="ngb" type="button" aria-expanded="false" aria-controls="ng-{c["id"]}">{e(c["name"])}</button>'
                   f'<div class="ngm" id="ng-{c["id"]}"><p class="ngh">{e(c["blurb"])}</p><div class="ngl">{items}</div><a class="ngall" href="/tools#{c["id"]}">All {e(c["name"])} tools, with what’s planned</a></div></div>')
    out.append(f'<a href="/tools" class="navall"{" aria-current=\"page\"" if current == "/tools" else ""}>All tools</a></nav>')
    return "".join(out)


def ftools():
    cols = "".join(f'<div><h2><a href="/tools#{c["id"]}">{e(c["name"])}</a></h2>' + "".join(f'<a href="{t["slug"]}">{e(t["name"])}</a>' for t in c["tools"]) + "</div>" for c in CATS)
    return f'<div class="ftools">{cols}</div>'


def related(slug):
    t = BY_SLUG[slug]; c = t["cat"]
    cards = "".join(f'<a class="relc" href="{o["slug"]}"><i aria-hidden="true">{o["icon"]}</i><span><b>{e(o["name"])}</b><small>{e(o["desc"])}</small></span></a>' for o in c["tools"] if o["slug"] != slug)
    return (f'<section class="related" aria-labelledby="rel-h"><div class="relhd"><h2 id="rel-h">More in {e(c["name"])}</h2>'
            f'<a href="/tools">See all tools</a></div><div class="relg">{cards}</div></section>')


def crumb(slug):
    c = BY_SLUG[slug]["cat"]
    return f'<small><a class="crumb" href="/tools#{c["id"]}">{e(c["name"])}</a></small>'


# ------------------------------------------------------------------ /tools page
def hub():
    live = len(TOOLS); planned = sum(len(c.get("planned", [])) for c in CATS)
    jump = "".join(f'<a href="#{c["id"]}">{e(c["name"])} <span>{len(c["tools"])}</span></a>' for c in CATS)
    secs = []
    for c in CATS:
        cards = "".join(
            f'<a class="hubc{" flag" if t.get("flagship") else ""}" href="{t["slug"]}" data-k="{e((t["name"] + " " + t["desc"] + " " + t["keywords"]).lower())}">'
            f'<i aria-hidden="true">{t["icon"]}</i><b>{e(t["name"])}</b><span>{e(t["desc"])}</span><em class="st live">Ready</em></a>' for t in c["tools"])
        cards += "".join(
            f'<div class="hubc plan" data-k="{e((p["name"] + " " + p["desc"]).lower())}"><i aria-hidden="true">{p["icon"]}</i><b>{e(p["name"])}</b><span>{e(p["desc"])}</span><em class="st">Planned</em></div>' for p in c.get("planned", []))
        secs.append(f'<section class="hubsec" id="{c["id"]}" aria-labelledby="h-{c["id"]}"><div class="hubhd"><h2 id="h-{c["id"]}">{e(c["name"])}</h2><p>{e(c["blurb"])}</p>'
                    f'<span class="cnt">{len(c["tools"])} ready · {len(c.get("planned", []))} planned</span></div><div class="hubg">{cards}</div></section>')
    return (f'<main class="hub wrap"><header class="hubtop"><small>The studio</small><h1>All tools</h1>'
            f'<p>{WORDS[live].capitalize()} tools in four groups, plus what’s planned next. Everything runs in your browser; nothing is uploaded.</p>'
            f'<div class="hubbar"><input type="search" id="hubq" placeholder="Find a tool — e.g. favicon, subtitles, LUT" aria-label="Find a tool" autocomplete="off">'
            f'<div class="hubf" role="group" aria-label="Show"><button type="button" data-f="all" aria-pressed="true">Everything</button><button type="button" data-f="live" aria-pressed="false">Ready to use</button><button type="button" data-f="plan" aria-pressed="false">Planned</button></div></div>'
            f'<nav class="hubjump" aria-label="Groups">{jump}</nav><p class="hubsum"><b>{live}</b> ready · <b>{planned}</b> planned</p></header>'
            + "".join(secs) + '<p class="hubnone" id="hubnone" hidden>No tool matches that. Try another word.</p></main>')


# ------------------------------------------------------------------ homepage tiles
def home(s):
    bento = re.search(r'(<!-- @tiles -->)(.*?)(<!-- /@tiles -->)', s, re.S)   # already grouped
    if not bento: bento = re.search(r'(<div class="bento">)(.*?)(\n    </div>\n  </section>)', s, re.S)
    tiles = {}
    for m in re.finditer(r'( {6}<a class="(tile[^"]*)" href="([^"]+)">.*?\n {6}</a>)', bento.group(2), re.S):
        tiles[m.group(3)] = m.group(1)
    missing = [t["slug"] for t in TOOLS if t["slug"] not in tiles]
    if missing: sys.exit(f"homepage has no tile for {missing}")
    groups = []
    for c in CATS:
        n = len(c["tools"]); html_tiles = []
        for i, t in enumerate(c["tools"]):
            wide = (n % 2 == 1 and i == 0) or (n % 2 == 0 and n > 4 and i in (0, n - 1))
            tile = tiles[t["slug"]]
            cls = re.search(r'<a class="([^"]*)"', tile).group(1).split()
            cls = [x for x in cls if x != "wide"]; cls.insert(1, "wide") if wide else None
            html_tiles.append(re.sub(r'<a class="[^"]*"', f'<a class="{" ".join(cls)}"', tile, count=1))
        groups.append(f'\n    <div class="homecat reveal" id="cat-{c["id"]}"><h3>{e(c["name"])}</h3><p>{e(c["blurb"])}</p><a href="/tools#{c["id"]}">All {len(c["tools"])} tools →</a></div>\n'
                      f'    <div class="bento">\n' + "\n".join(html_tiles) + '\n    </div>')
    jump = '\n    <nav class="homejump reveal" aria-label="Tool groups">' + "".join(f'<a href="#cat-{c["id"]}">{e(c["name"])}</a>' for c in CATS) + '<a href="/tools">All tools</a></nav>'
    new = f'<!-- @tiles -->{jump}' + "".join(groups) + '\n    <!-- /@tiles -->'
    start, end = bento.span()
    tail = "\n  </section>" if bento.group(1).startswith("<div") else ""
    s = s[:start] + new + tail + s[end:]
    # counts in the copy
    n = WORDS[len(TOOLS)].capitalize()
    s = re.sub(r"\b[A-Z][a-z]+(-[a-z]+)? pro tools\b", f"{n} pro tools", s)
    s = re.sub(r"<h2>[A-Z][a-z]+(-[a-z]+)? (studios|tools)\.[^<]*</h2>", f"<h2>{n} tools. Four groups. One pipeline.</h2>", s)
    # structured data
    items = ",\n".join(f'{{"@type":"ListItem","position":{i + 1},"url":"{SITE}{t["slug"]}","name":"{t["name"]}"}}' for i, t in enumerate(TOOLS))
    s = re.sub(r'(\{"@type":"ItemList","name":"eternldraft tools","itemListElement":\[\n).*?(\]\},\n\{"@type":"FAQPage")', lambda m: m.group(1) + items + m.group(2), s, flags=re.S)
    return s


# ------------------------------------------------------------------ common.js: search list and G keys
def common(js):
    rows = ['    { t: "Overview", d: "Home", i: "◎", go: "/", k: "home studio start" },',
            '    { t: "All tools", d: "Every tool by group, and what’s planned", i: "▦", go: "/tools", k: "all tools list directory categories roadmap planned coming soon" },']
    for t in TOOLS:
        rows.append(f'    {{ t: {json.dumps(t["name"], ensure_ascii=False)}, d: {json.dumps(t["cat"]["name"] + " · " + t["desc"], ensure_ascii=False)}, i: {json.dumps(t["icon"], ensure_ascii=False)}, go: "{t["slug"]}", k: {json.dumps(t["keywords"], ensure_ascii=False)} }},')
    rows += ['    { t: "Support the artist", d: "Tip with any UPI app", i: "♥", go: "/support", k: "support donate tip upi pay coffee artist" },',
             '    { t: "Privacy", d: "What stays on your device", i: "🔒", go: "/privacy", k: "privacy data" },']
    js = re.sub(r"(  const PAGES = \[\n).*?(\n  \];)", lambda m: m.group(1) + "\n".join(rows) + m.group(2), js, flags=re.S)
    keys = {"h": "/", "p": "/brand", "z": "/tools"}; keys.update({t["key"]: t["slug"] for t in TOOLS})
    km = ", ".join(f'{k}: "{v}"' for k, v in keys.items())
    js = re.sub(r"const to = \{[^}]*\}\[e\.key\]", f"const to = {{ {km} }}[e.key]", js)
    letters = " / ".join(["H"] + [t["key"].upper() for t in TOOLS] + ["Z"])
    names = ", ".join(["Overview"] + [t["name"] for t in TOOLS] + ["All tools"])
    js = re.sub(r'\["G then [^"]*", "Go to [^"]*"\]', f'["G then {letters}", "Go to {names}"]', js)
    return js


# ------------------------------------------------------------------ run
pages = sorted(p.name for p in ROOT.glob("*.html"))
for name in pages:
    if name == "lab.html": continue  # the Lab is a full-screen app with its own bar and an "All tools" link
    s = (ROOT / name).read_text(); slug = "/" if name == "index.html" else "/" + name[:-5]
    s = re.sub(r'<nav class="tools" aria-label="Tools">.*?</nav>', lambda _: nav(slug), s, count=1, flags=re.S)
    # footer: one column per group above the rest
    s = re.sub(r'<div><h2>Tools</h2>.*?</div>', "", s, count=1, flags=re.S)
    if "<!-- @ftools -->" not in s: s = s.replace('<div class="fcols">', '<!-- @ftools --><!-- /@ftools -->\n  <div class="fcols">', 1)
    s = block(s, "ftools", ftools())
    if slug in BY_SLUG:
        s = re.sub(r'(<h1[^>]*>)<small>.*?</small>', lambda m: m.group(1) + crumb(slug), s, count=1, flags=re.S)
        if "<!-- @related -->" not in s: s = s.replace('<footer class="sfoot">', '<!-- @related --><!-- /@related -->\n<footer class="sfoot">', 1)
        s = block(s, "related", related(slug))
    if name == "index.html": s = home(s)
    if name == "tools.html": s = block(s, "hub", hub())
    write(name, s)

write("assets/common.js", common((ROOT / "assets/common.js").read_text()))
sm = (ROOT / "sitemap.xml").read_text()
for path in ["/tools"] + [t["slug"] for t in TOOLS]:
    if f"{SITE}{path}<" not in sm:
        sm = sm.replace("</urlset>", f"  <url><loc>{SITE}{path}</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>\n</urlset>")
write("sitemap.xml", sm)
# offline cache: every tool page and the scripts it loads
sw = (ROOT / "sw.js").read_text()
shell = re.search(r"const SHELL = \[(.*?)\];", sw, re.S).group(1)
need = ["/tools", "/assets/hub.js"]
for t in TOOLS:
    need.append(t["slug"])
    page = (ROOT / (t["slug"][1:] + ".html")).read_text()
    need += re.findall(r'<script[^>]+src="(/assets/[^"]+\.js)"', page)
missing = [x for x in dict.fromkeys(need) if f'"{x}"' not in shell]
if missing:
    sw = sw.replace("const SHELL = [\n", "const SHELL = [\n  " + ", ".join(f'"{x}"' for x in missing) + ",\n", 1)
    sw = re.sub(r'const VERSION = "([^"]+?)(-b\d+)?";', lambda m: f'const VERSION = "{m.group(1)}-b{len(missing)}";', sw, count=1)
write("sw.js", sw)
print("updated:", ", ".join(changed) if changed else "nothing (already in step)")
