// Brand assets shared between Brand Kit and Motion Studio — kept on this device in IndexedDB.
const DB = "eternldraft", ST = "kv";
let dbp = null;
function db() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}
export async function get(key) { try { const d = await db(); return await new Promise((res, rej) => { const q = d.transaction(ST).objectStore(ST).get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return undefined; } }
export async function set(key, val) { try { const d = await db(); await new Promise((res, rej) => { const t = d.transaction(ST, "readwrite"); t.objectStore(ST).put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { console.warn("store", e); } }
export async function del(key) { try { const d = await db(); await new Promise((res) => { const t = d.transaction(ST, "readwrite"); t.objectStore(ST).delete(key); t.oncomplete = res; t.onerror = res; }); } catch {} }

// ------------------------------------------------------------------ fonts
/** Fonts every visitor has (no downloads): label → CSS family list */
export const SYSTEM_FONTS = {
  "System Sans": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", system-ui",
  "Helvetica / Arial": "\"Helvetica Neue\", Helvetica, Arial",
  "Rounded": "ui-rounded, \"SF Pro Rounded\", \"Arial Rounded MT Bold\", system-ui",
  "Grotesk Black": "\"Arial Black\", \"Helvetica Neue\", Arial",
  "Classic Serif": "ui-serif, Georgia, \"Times New Roman\"",
  "Didone": "Didot, \"Bodoni 72\", \"Bodoni MT\", Georgia",
  "Humanist": "\"Gill Sans\", \"Gill Sans MT\", Optima, Candara, \"Segoe UI\"",
  "Geometric": "Futura, \"Century Gothic\", \"Avenir Next\", system-ui",
  "Condensed": "\"Avenir Next Condensed\", \"Arial Narrow\", \"Roboto Condensed\", system-ui",
  "Monospace": "ui-monospace, \"SF Mono\", Menlo, Consolas",
  "Impact": "Impact, \"Haettenschweiler\", \"Arial Black\"",
};
const loaded = new Set();
/** Registers an uploaded font file (TTF, OTF, WOFF, WOFF2). Returns its family name. */
export async function registerFont(nameOrFile, data) {
  let name = nameOrFile, buf = data;
  if (nameOrFile instanceof Blob) { name = nameOrFile.name.replace(/\.(ttf|otf|woff2?|ttc)$/i, "").replace(/[-_]+/g, " ").trim(); buf = await nameOrFile.arrayBuffer(); }
  if (loaded.has(name)) return name;
  const face = new FontFace(name, buf);
  await face.load(); document.fonts.add(face); loaded.add(name);
  return name;
}
/** Loads every saved font and returns their names. */
export async function loadSavedFonts() {
  const fonts = (await get("fonts")) || [];
  const out = [];
  for (const f of fonts) { try { out.push(await registerFont(f.name, f.data)); } catch (e) { console.warn("font", f.name, e); } }
  return out;
}
export async function saveFont(file) {
  const name = await registerFont(file), data = await file.arrayBuffer(), fonts = (await get("fonts")) || [];
  if (!fonts.find((f) => f.name === name)) { fonts.push({ name, data, file: file.name }); await set("fonts", fonts); }
  return name;
}
export const fontCSS = (label) => SYSTEM_FONTS[label] || `"${label}", system-ui`;
