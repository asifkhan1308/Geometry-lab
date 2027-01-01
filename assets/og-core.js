// Share Image Maker — pure helpers (no DOM), shared by the page and the unit tests.
/** Splits text into lines no wider than maxW using measure(str) → px. Long single words are kept whole. */
export function wrap(text, maxW, measure) {
  const words = String(text).trim().split(/\s+/).filter(Boolean), lines = [];
  let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (!line || measure(t) <= maxW) line = t; else { lines.push(line); line = w; } }
  if (line) lines.push(line);
  return lines;
}
/** Largest size (step 2px) between max and min whose wrapped text fits maxLines; at min, extra lines are cut with an ellipsis. */
export function fit(text, { maxW, maxLines, max, min, measureAt }) {
  for (let size = max; size >= min; size -= 2) { const lines = wrap(text, maxW, (s) => measureAt(s, size)); if (lines.length <= maxLines) return { size, lines }; }
  const lines = wrap(text, maxW, (s) => measureAt(s, min)).slice(0, maxLines);
  let last = lines[maxLines - 1] || ""; while (last && measureAt(last + "…", min) > maxW) last = last.replace(/\s*\S+$/, "");
  lines[maxLines - 1] = (last || lines[maxLines - 1]) + "…";
  return { size: min, lines, cut: true };
}
/** Length advice for the card text. */
export function lengthNotes(title, desc) {
  const n = [];
  if (!title.trim()) n.push(["bad", "Add a title — it’s the headline of the link card."]);
  else if (title.length > 70) n.push(["warn", `Title is ${title.length} characters; link cards cut it at about 60–70.`]);
  if (desc.length > 160) n.push(["warn", `Description is ${desc.length} characters; most cards show about 150.`]);
  return n;
}
export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The head tags for this card. */
export function metaTags({ title, desc, url, image, alt, w, h, site }) {
  const t = [
    `<meta property="og:type" content="website">`, `<meta property="og:title" content="${esc(title)}">`,
    desc && `<meta property="og:description" content="${esc(desc)}">`, url && `<meta property="og:url" content="${esc(url)}">`,
    site && `<meta property="og:site_name" content="${esc(site)}">`,
    `<meta property="og:image" content="${esc(image)}">`, `<meta property="og:image:width" content="${w}">`, `<meta property="og:image:height" content="${h}">`,
    alt && `<meta property="og:image:alt" content="${esc(alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:title" content="${esc(title)}">`,
    desc && `<meta name="twitter:description" content="${esc(desc)}">`, `<meta name="twitter:image" content="${esc(image)}">`,
    alt && `<meta name="twitter:image:alt" content="${esc(alt)}">`,
  ];
  return t.filter(Boolean).join("\n");
}
/** "Title | description" per line → rows (blank lines skipped). */
export const parseBatch = (txt) => String(txt).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [t, ...d] = l.split("|"); return { title: t.trim(), desc: d.join("|").trim() }; }).filter((r) => r.title);
export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "share-image";
