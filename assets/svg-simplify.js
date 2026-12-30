// Path simplification — eternldraft. Rebuilds over-noded paths (image traces, pen-tablet strokes, plotted data) with as
// few nodes as the chosen tolerance allows: every path is flattened to a dense outline, sharp corners are found at the
// tolerance's scale, and each stretch between corners becomes a straight line or a chain of cubic Béziers fitted to it
// (Philip J. Schneider, "An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems, 1990).
// Polylines and polygons are thinned with Ramer–Douglas–Peucker. A path is only replaced when the result is smaller.

// ------------------------------------------------------------------ path data → absolute segments
// returns subpaths: [{ start: [x, y], segs: [{ c: "L", p: [[x, y]] } | { c: "C", p: [c1, c2, end] }], closed }]
export function parsePath(d) {
  let i = 0; const n = d.length, out = []; let sub = null, cx = 0, cy = 0, sx = 0, sy = 0, lc = null, lq = null, cmd = "";
  const ws = () => { while (i < n && /[\s,]/.test(d[i])) i++; };
  const num = () => { ws(); const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i, i + 40)); if (!m) throw new Error("bad number at " + i); i += m[0].length; return +m[0]; };
  const flag = () => { ws(); const c = d[i++]; if (c !== "0" && c !== "1") throw new Error("bad flag"); return c === "1"; };
  const more = () => { ws(); return i < n && /[-+.\d]/.test(d[i]); };
  const seg = (c, p) => { if (!sub) { sub = { start: [cx, cy], segs: [], closed: false }; out.push(sub); } sub.segs.push({ c, p }); };
  while (true) {
    ws(); if (i >= n) break;
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++]; else if (!cmd) throw new Error("no command");
    const rel = cmd === cmd.toLowerCase() && cmd !== "z" ? 1 : 0, C = cmd.toUpperCase(), ox = rel ? cx : 0, oy = rel ? cy : 0;
    if (C === "Z") { if (sub) { sub.closed = true; cx = sx; cy = sy; } sub = null; lc = lq = null; cmd = ""; continue; }
    if (C === "M") { const x = num() + ox, y = num() + oy; cx = sx = x; cy = sy = y; sub = { start: [x, y], segs: [], closed: false }; out.push(sub); cmd = rel ? "l" : "L"; lc = lq = null; continue; }
    if (C === "L") { const x = num() + ox, y = num() + oy; seg("L", [[x, y]]); cx = x; cy = y; lc = lq = null; }
    else if (C === "H") { const x = num() + ox; seg("L", [[x, cy]]); cx = x; lc = lq = null; }
    else if (C === "V") { const y = num() + oy; seg("L", [[cx, y]]); cy = y; lc = lq = null; }
    else if (C === "C" || C === "S") {
      let c1; if (C === "C") c1 = [num() + ox, num() + oy]; else c1 = lc ? [2 * cx - lc[0], 2 * cy - lc[1]] : [cx, cy];
      const c2 = [num() + ox, num() + oy], e = [num() + ox, num() + oy]; seg("C", [c1, c2, e]); lc = c2; lq = null; [cx, cy] = e;
    } else if (C === "Q" || C === "T") {
      let q; if (C === "Q") q = [num() + ox, num() + oy]; else q = lq ? [2 * cx - lq[0], 2 * cy - lq[1]] : [cx, cy];
      const e = [num() + ox, num() + oy]; seg("C", [[cx + (2 / 3) * (q[0] - cx), cy + (2 / 3) * (q[1] - cy)], [e[0] + (2 / 3) * (q[0] - e[0]), e[1] + (2 / 3) * (q[1] - e[1])], e]); lq = q; lc = null; [cx, cy] = e;
    } else if (C === "A") {
      const rx = num(), ry = num(), rot = num(), la = flag(), sw = flag(), x = num() + ox, y = num() + oy;
      for (const c of arcToCubics(cx, cy, rx, ry, rot, la, sw, x, y)) seg(c.length === 1 ? "L" : "C", c);
      cx = x; cy = y; lc = lq = null;
    } else throw new Error("unknown command " + cmd);
    if (!more() && i < n && !/[a-zA-Z]/.test(d[i])) throw new Error("junk");
  }
  return out;
}
// SVG arc → cubic Béziers (endpoint parameterisation, F.6.5 of the SVG spec)
function arcToCubics(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  if ((x1 === x2 && y1 === y2)) return [];
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry) return [[[x2, y2]]];
  const r = (phi * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy; let lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry); if (lam > 1) { lam = Math.sqrt(lam); rx *= lam; ry *= lam; }
  let k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) / (rx * rx * y1p * y1p + ry * ry * x1p * x1p))); if (fa === fs) k = -k;
  const cxp = (k * rx * y1p) / ry, cyp = (-k * ry * x1p) / rx, cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), dd = dt / segs, al = (4 / 3) * Math.tan(dd / 4), out = [];
  const pt = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const dv = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  for (let s = 0; s < segs; s++) { const a = t1 + s * dd, b = a + dd, p0 = pt(a), p3 = s === segs - 1 ? [x2, y2] : pt(b), d0 = dv(a), d1 = dv(b);
    out.push([[p0[0] + al * d0[0], p0[1] + al * d0[1]], [p3[0] - al * d1[0], p3[1] - al * d1[1]], p3]); }
  return out;
}
export const countNodes = (subs) => subs.reduce((a, s) => a + 1 + s.segs.length, 0);

// ------------------------------------------------------------------ geometry helpers
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], add2 = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = (a) => Math.hypot(a[0], a[1]), unit = (a) => { const l = len(a); return l > 1e-12 ? [a[0] / l, a[1] / l] : [0, 0]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const bez = (p, t) => { const u = 1 - t; return [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]]; };
const bez1 = (p, t) => { const u = 1 - t; return [3 * u * u * (p[1][0] - p[0][0]) + 6 * u * t * (p[2][0] - p[1][0]) + 3 * t * t * (p[3][0] - p[2][0]), 3 * u * u * (p[1][1] - p[0][1]) + 6 * u * t * (p[2][1] - p[1][1]) + 3 * t * t * (p[3][1] - p[2][1])]; };
const bez2 = (p, t) => { const u = 1 - t; return [6 * u * (p[2][0] - 2 * p[1][0] + p[0][0]) + 6 * t * (p[3][0] - 2 * p[2][0] + p[1][0]), 6 * u * (p[2][1] - 2 * p[1][1] + p[0][1]) + 6 * t * (p[3][1] - 2 * p[2][1] + p[1][1])]; };
function segDist(p, a, b) { const ab = sub2(b, a), l2 = dot(ab, ab); if (!l2) return dist(p, a); const t = Math.max(0, Math.min(1, dot(sub2(p, a), ab) / l2)); return dist(p, add2(a, mul(ab, t))); }

// dense outline of one subpath: points spaced about `step` apart, with the original segment ends kept
function flatten(s, step, cap) {
  const pts = [s.start]; let cur = s.start;
  for (const g of s.segs) {
    const e = g.p[g.p.length - 1];
    if (g.c === "L") { const L = dist(cur, e), k = Math.min(cap, Math.max(1, Math.ceil(L / step))); for (let j = 1; j <= k; j++) pts.push([cur[0] + ((e[0] - cur[0]) * j) / k, cur[1] + ((e[1] - cur[1]) * j) / k]); }
    else { const b = [cur, ...g.p], L = dist(cur, g.p[0]) + dist(g.p[0], g.p[1]) + dist(g.p[1], e), k = Math.min(cap, Math.max(2, Math.ceil(L / step))); for (let j = 1; j <= k; j++) pts.push(j === k ? e : bez(b, j / k)); }
    cur = e;
  }
  if (s.closed && dist(cur, s.start) > 1e-9) { const e = s.start, L = dist(cur, e), k = Math.min(cap, Math.max(1, Math.ceil(L / step))); for (let j = 1; j <= k; j++) pts.push([cur[0] + ((e[0] - cur[0]) * j) / k, cur[1] + ((e[1] - cur[1]) * j) / k]); }
  const o = [pts[0]]; for (let j = 1; j < pts.length; j++) if (dist(pts[j], o[o.length - 1]) > 1e-9) o.push(pts[j]);
  return o;
}

// ------------------------------------------------------------------ Schneider curve fitting
function chord(pts) { const u = [0]; for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1])); const L = u[u.length - 1] || 1; return u.map((x) => x / L); }
function generate(pts, u, t1, t2) {
  const a = pts[0], b = pts[pts.length - 1]; let C00 = 0, C01 = 0, C11 = 0, X0 = 0, X1 = 0;
  for (let i = 0; i < pts.length; i++) { const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t * t * t, A1 = mul(t1, b1), A2 = mul(t2, b2);
    C00 += dot(A1, A1); C01 += dot(A1, A2); C11 += dot(A2, A2); const tmp = sub2(pts[i], add2(mul(a, b0 + b1), mul(b, b2 + b3))); X0 += dot(A1, tmp); X1 += dot(A2, tmp); }
  const det = C00 * C11 - C01 * C01, seg = dist(a, b); let al = det ? (X0 * C11 - X1 * C01) / det : 0, ar = det ? (C00 * X1 - C01 * X0) / det : 0;
  if (al < 1e-6 * seg || ar < 1e-6 * seg || !isFinite(al) || !isFinite(ar)) { al = ar = seg / 3; }
  return [a, add2(a, mul(t1, al)), add2(b, mul(t2, ar)), b];
}
function maxErr(pts, bz, u) { let m = 0, at = Math.floor(pts.length / 2); for (let i = 1; i < pts.length - 1; i++) { const p = bez(bz, u[i]), d = (p[0] - pts[i][0]) ** 2 + (p[1] - pts[i][1]) ** 2; if (d >= m) { m = d; at = i; } } return [m, at]; }
function reparam(bz, pts, u) { return u.map((t, i) => { const d = sub2(bez(bz, t), pts[i]), d1 = bez1(bz, t), d2 = bez2(bz, t), num = dot(d, d1), den = dot(d1, d1) + dot(d, d2); const r = den ? t - num / den : t; return Math.max(0, Math.min(1, r)); }); }
function fitCubic(pts, t1, t2, err2, out, depth = 0) {
  if (pts.length === 2) { const d = dist(pts[0], pts[1]) / 3; out.push([pts[0], add2(pts[0], mul(t1, d)), add2(pts[1], mul(t2, d)), pts[1]]); return; }
  let u = chord(pts), bz = generate(pts, u, t1, t2), [e, at] = maxErr(pts, bz, u);
  if (e < err2) { out.push(bz); return; }
  if (e < err2 * 9) for (let k = 0; k < 6; k++) { u = reparam(bz, pts, u); bz = generate(pts, u, t1, t2); [e, at] = maxErr(pts, bz, u); if (e < err2) { out.push(bz); return; } }
  if (depth > 40) { out.push(bz); return; }
  at = Math.max(1, Math.min(pts.length - 2, at));
  const tc = unit(sub2(pts[at - 1], pts[at + 1]));
  fitCubic(pts.slice(0, at + 1), t1, tc, err2, out, depth + 1); fitCubic(pts.slice(at), mul(tc, -1), t2, err2, out, depth + 1);
}

// ------------------------------------------------------------------ one subpath
function tangentAt(pts, i, dir, W) { let j = i, acc = 0; while (true) { const k = j + dir; if (k < 0 || k >= pts.length) break; acc += dist(pts[k], pts[j]); j = k; if (acc >= W) break; } return unit(sub2(pts[j], pts[i])); }
function simplifySub(s, tol) {
  const W = tol * 3, step = Math.max(tol / 2, 1e-6);
  let pts = flatten(s, step, 400); const closed = s.closed || (pts.length > 2 && dist(pts[0], pts[pts.length - 1]) < tol * 0.01);
  if (closed && dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
  const N = pts.length; if (N < 3) return null;
  // corner strength: turn between the outline W behind and W ahead (wrapping on closed shapes)
  const at = (i) => pts[((i % N) + N) % N];
  const reach = (i, dir) => { let j = i, acc = 0; for (let c = 0; c < N; c++) { const k = j + dir; if (!closed && (k < 0 || k >= N)) break; acc += dist(at(k), at(j)); j = k; if (acc >= W) break; } return at(j); };
  const reachW = (i, dir, w) => { let j = i, acc = 0; for (let c = 0; c < N; c++) { const k = j + dir; if (!closed && (k < 0 || k >= N)) break; acc += dist(at(k), at(j)); j = k; if (acc >= w) break; } return at(j); };
  const turn = new Float64Array(N);
  for (let i = 0; i < N; i++) { if (!closed && (i === 0 || i === N - 1)) continue; const a = unit(sub2(pts[i], reach(i, -1))), b = unit(sub2(reach(i, 1), pts[i])); turn[i] = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))); }
  const TH = (50 * Math.PI) / 180, corners = [];
  for (let i = 0; i < N; i++) { if (turn[i] < TH) continue; let best = true; let acc = 0;
    for (let d of [-1, 1]) { let j = i; acc = 0; for (let c = 0; c < N; c++) { const k = j + d; if (!closed && (k < 0 || k >= N)) break; acc += dist(at(k), at(j)); j = k; if (acc > W) break; const jj = ((j % N) + N) % N; if (turn[jj] > turn[i] || (turn[jj] === turn[i] && jj < i)) { best = false; break; } } if (!best) break; }
    if (best) corners.push(i); }
  for (let c = 0; c < corners.length; c++) {
    const i = corners[c], A = reachW(i, -1, 2 * W), B = reachW(i, 1, 2 * W); let bi = i, bd = -1;
    for (const d of [-1, 1]) { let j = i, acc = 0; for (let k = 0; k < N; k++) { const dd = segDist(at(j), A, B); if (dd > bd) { bd = dd; bi = ((j % N) + N) % N; } const nx = j + d; if (!closed && (nx < 0 || nx >= N)) break; acc += dist(at(nx), at(j)); j = nx; if (acc > W) break; } }
    corners[c] = bi;
  }
  corners.sort((a, b) => a - b); for (let c = corners.length - 1; c > 0; c--) if (corners[c] === corners[c - 1]) corners.splice(c, 1);
  // split into runs between corners
  let runs = [];
  if (!closed) { const cs = [0, ...corners, N - 1]; for (let k = 0; k < cs.length - 1; k++) runs.push(pts.slice(cs[k], cs[k + 1] + 1)); }
  else if (!corners.length) { runs.push([...pts, pts[0]]); }
  else { const rot = [...pts.slice(corners[0]), ...pts.slice(0, corners[0])], cs = corners.map((c) => c - corners[0]).concat(N); for (let k = 0; k < cs.length - 1; k++) runs.push(rot.slice(cs[k], cs[k + 1]).concat([rot[cs[k + 1] % N]])); }
  const segs = [], err2 = tol * tol, smoothLoop = closed && !corners.length;
  for (const r of runs) {
    if (r.length < 2) continue;
    const a = r[0], b = r[r.length - 1]; let straight = true; for (const p of r) if (segDist(p, a, b) > tol) { straight = false; break; }
    if (straight && !smoothLoop) { segs.push({ c: "L", p: [b] }); continue; }
    let t1 = tangentAt(r, 0, 1, W), t2 = tangentAt(r, r.length - 1, -1, W);
    if (smoothLoop) { const t = unit(sub2(r[1 + Math.min(3, r.length - 3)] || r[1], r[r.length - 2 - Math.min(3, r.length - 3)] || r[r.length - 2])); t1 = t; t2 = mul(t, -1); }
    const out = []; fitCubic(r, t1, t2, err2, out); for (const bz of out) segs.push({ c: "C", p: [bz[1], bz[2], bz[3]] });
  }
  const start = closed && corners.length ? pts[corners[0]] : pts[0];
  if (closed && segs.length && segs[segs.length - 1].c === "L") segs.pop();        // Z draws the last straight edge
  return { start, segs, closed };
}

// ------------------------------------------------------------------ public API
const R = (v, dp) => { const k = 10 ** dp; return String(Math.round(v * k) / k).replace(/^(-?)0\./, "$1."); };
export function toD(subs, dp = 3) {
  let s = ""; const P = (p) => R(p[0], dp) + " " + R(p[1], dp);
  for (const sp of subs) { s += "M" + P(sp.start); for (const g of sp.segs) s += g.c === "L" ? "L" + P(g.p[0]) : "C" + g.p.map(P).join(" "); if (sp.closed) s += "Z"; }
  return s;
}
export function simplifyD(d, tol) {
  const subs = parsePath(d); if (!subs.length) return null;
  const out = subs.map((s) => (s.segs.length < 3 ? s : simplifySub(s, tol) || s));
  const nd = toD(out, Math.max(0, Math.min(4, Math.ceil(-Math.log10(tol)) + 1))), nums = (x) => (x.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).length;
  return { d: nd, before: countNodes(subs), after: countNodes(out), smaller: nums(nd) < nums(d) * 0.85 };
}
function rdp(pts, tol) {
  if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = 0, at = -1; for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a], pts[b]); if (d > m) { m = d; at = i; } } if (m > tol) { keep[at] = 1; st.push([a, at], [at, b]); } }
  return pts.filter((_, i) => keep[i]);
}
export function viewDiag(svg) {
  const vb = svg.match(/<svg\b[^>]*\sviewBox=["']\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)/i);
  if (vb) return Math.hypot(+vb[3], +vb[4]) || 100;
  const w = svg.match(/<svg\b[^>]*\swidth=["']([\d.]+)/i), h = svg.match(/<svg\b[^>]*\sheight=["']([\d.]+)/i);
  return w && h ? Math.hypot(+w[1], +h[1]) : 100;
}
// level 0 (off) … 10 (strongest) → tolerance as a share of the artwork's diagonal
export const tolFor = (level, diag) => (level > 0 ? diag * 0.00025 * Math.pow(level, 1.8) : 0);
export function simplifySvg(svg, level) {
  if (!(level > 0)) return { svg, before: 0, after: 0 };
  const tol = tolFor(level, viewDiag(svg)); let before = 0, after = 0;
  const out = svg.replace(/<(path|polyline|polygon)\b([^>]*)>/gi, (tag, el, attrs) => {
    if (/\smarker(-start|-mid|-end)?=|marker(-start|-mid|-end)?\s*:/i.test(attrs)) return tag;          // markers sit on vertices: leave those paths alone
    if (el.toLowerCase() === "path") return tag.replace(/(\sd=)(["'])([^"']*)\2/i, (m, pre, q, d) => {
      try { const r = simplifyD(d, tol); if (!r) return m; before += r.before; if (r.smaller) { after += r.after; return pre + q + r.d + q; } after += r.before; return m; } catch { return m; } });
    return tag.replace(/(\spoints=)(["'])([^"']*)\2/i, (m, pre, q, v) => {
      const n = (v.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).map(Number), pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      const k = rdp(pts, tol); before += pts.length; after += k.length; return k.length < pts.length ? pre + q + k.map((p) => R(p[0], 3) + "," + R(p[1], 3)).join(" ") + q : m; });
  });
  return { svg: out, before, after };
}
