// modules/faces/src/measure.js
var sub = (a, b) => a.map((v, i) => v - b[i]);
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var len = (a) => Math.hypot(...a);
var nrm = (a) => {
  const l = len(a) || 1;
  return a.map((v) => v / l);
};
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var DRAWN = { eye: [0.422, 0.485], corner: [0.415, 0.432], lip: [0.502, 0.414], nose: [0.53, 0.444], R: 93e-4 };
function ball(P) {
  const n = P.length, c = [0, 1, 2].map((r) => P.reduce((a, p) => a + p[r], 0) / n);
  const M = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
  for (const p of P) {
    const d = sub(p, c), row = [2 * d[0], 2 * d[1], 2 * d[2], 1], y = dot(d, d);
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 4; k++) M[i][k] += row[i] * row[k];
      M[i][4] += row[i] * y;
    }
  }
  for (let i = 0; i < 4; i++) {
    let b = i;
    for (let k = i + 1; k < 4; k++) if (Math.abs(M[k][i]) > Math.abs(M[b][i])) b = k;
    [M[i], M[b]] = [M[b], M[i]];
    if (Math.abs(M[i][i]) < 1e-18) return null;
    for (let k = 0; k < 4; k++) if (k !== i) {
      const f = M[k][i] / M[i][i];
      for (let q = i; q < 5; q++) M[k][q] -= f * M[i][q];
    }
  }
  const s = M.map((r, i) => r[4] / r[i]), R = Math.sqrt(Math.max(0, s[3] + s[0] ** 2 + s[1] ** 2 + s[2] ** 2));
  const at = [c[0] + s[0], c[1] + s[1], c[2] + s[2]], off = Math.sqrt(P.reduce((a, p) => a + (len(sub(p, at)) - R) ** 2, 0) / n) / R;
  return { at, R, off };
}
function pieces(P, I) {
  const n = P.length / 3, g = Int32Array.from({ length: n }, (_, i) => i), f = (i) => {
    while (g[i] !== i) i = g[i] = g[g[i]];
    return i;
  };
  const at = /* @__PURE__ */ new Map();
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((r) => Math.round(P[3 * i + r] * 1e6)).join();
    at.has(k) ? g[f(i)] = f(at.get(k)) : at.set(k, i);
  }
  for (let t = 0; t < I.length; t += 3) {
    g[f(I[t])] = f(I[t + 1]);
    g[f(I[t + 1])] = f(I[t + 2]);
  }
  const o = /* @__PURE__ */ new Map();
  for (let i = 0; i < n; i++) {
    const r = f(i);
    (o.get(r) ?? o.set(r, []).get(r)).push(i);
  }
  return [...o.values()];
}
function eyeball(meshes, click, size) {
  const least = (L, f) => L.reduce((a, p) => Math.min(a, f(p)), Infinity);
  let best = null;
  for (const m of meshes) for (const ids of pieces(m.P, m.I)) {
    if (ids.length < 24) continue;
    const pts = ids.map((i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]]);
    const lo = [0, 1, 2].map((r) => least(pts, (p) => p[r])), hi = [0, 1, 2].map((r) => -least(pts, (p) => -p[r]));
    if (len(sub(hi, lo)) > size * 1.75) continue;
    const b = ball(pts);
    if (!b || b.off > 0.12 || b.R * 2 > size) continue;
    if (least(pts, (p) => len(sub(p, click))) > b.R * 0.5 || len([0, 1, 2].map((r) => pts.reduce((a, p) => a + p[r], 0) / pts.length - b.at[r])) > b.R * 0.68) continue;
    const d = Math.abs(len(sub(click, b.at)) - b.R);
    if (d < b.R * 0.6 && (!best || d < best.d)) best = { ...b, d, n: ids.length, mesh: m };
  }
  return best;
}
function mouthLine(P, I, lip, far) {
  const n = P.length / 3, id = /* @__PURE__ */ new Map(), w = new Int32Array(n), first = [];
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((r) => Math.round(P[3 * i + r] * 1e6)).join();
    if (!id.has(k)) {
      id.set(k, id.size);
      first.push(i);
    }
    w[i] = id.get(k);
  }
  const E = /* @__PURE__ */ new Map(), m = id.size;
  for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const u = Math.min(w[I[t + a]], w[I[t + b]]), v = Math.max(w[I[t + a]], w[I[t + b]]);
    if (u !== v) E.set(u * m + v, (E.get(u * m + v) ?? 0) + 1);
  }
  const g = /* @__PURE__ */ new Map(), f = (i) => {
    while (g.get(i) !== i) {
      const up = g.get(g.get(i));
      g.set(i, up);
      i = up;
    }
    return i;
  };
  for (const [k, c] of E) if (c === 1) {
    const u = Math.floor(k / m), v = k % m;
    for (const q of [u, v]) if (!g.has(q)) g.set(q, q);
    g.set(f(u), f(v));
  }
  const L = /* @__PURE__ */ new Map();
  for (const i of g.keys()) {
    const r = f(i), p = [0, 1, 2].map((q) => P[3 * first[i] + q]);
    (L.get(r) ?? L.set(r, []).get(r)).push(p);
  }
  let best = null;
  for (const l of L.values()) {
    if (l.length < 12) continue;
    const d = l.reduce((a, p) => Math.min(a, len(sub(p, lip))), Infinity);
    if (d < far && (!best || d < best.d)) best = { d, l };
  }
  return best?.l ?? [];
}
function axes({ eyes: eyes2, nose }) {
  const mid = eyes2[0].map((v, r) => (v + eyes2[1][r]) / 2), up0 = [0, 1, 0];
  let z = nrm(sub(eyes2[1], eyes2[0]));
  z = nrm(sub(z, up0.map((v) => v * dot(z, up0))));
  let x = nrm(cross(up0, z));
  if (dot(x, sub(nose, mid)) < 0) {
    x = x.map((v) => -v);
    z = z.map((v) => -v);
  }
  return { x, y: up0, z, mid };
}
function layOn(m) {
  const a = axes(m), f = (p) => {
    const d2 = sub(p, a.mid);
    return [dot(d2, a.x), dot(d2, a.y), dot(d2, a.z)];
  };
  const pairs = [[f(m.balls ? m.balls[0].at.map((v, r) => (v + m.balls[1].at[r]) / 2) : a.mid), DRAWN.eye, 2], [f(m.corner), DRAWN.corner, 1], [f(m.lip), DRAWN.lip, 2], [f(m.nose), DRAWN.nose, 1]];
  const W = pairs.reduce((s2, p) => s2 + p[2], 0), c = [0, 1].map((r) => pairs.reduce((s2, p) => s2 + p[2] * p[0][r], 0) / W), d = [0, 1].map((r) => pairs.reduce((s2, p) => s2 + p[2] * p[1][r], 0) / W);
  let re = 0, im = 0, q = 0;
  for (const [p, t, w] of pairs) {
    const x = p[0] - c[0], y = p[1] - c[1], u = t[0] - d[0], v = t[1] - d[1];
    re += w * (x * u + y * v);
    im += w * (x * v - y * u);
    q += w * (x * x + y * y);
  }
  re /= q;
  im /= q;
  const s = Math.hypot(re, im);
  const dir = (v) => {
    const p = [dot(v, a.x), dot(v, a.y), dot(v, a.z)];
    return [re * p[0] - im * p[1], im * p[0] + re * p[1], s * p[2]];
  };
  const backDir = (v) => {
    const x = (re * v[0] + im * v[1]) / (s * s), y = (-im * v[0] + re * v[1]) / (s * s), z = v[2] / s;
    return [0, 1, 2].map((r) => a.x[r] * x + a.y[r] * y + a.z[r] * z);
  };
  const o = [d[0] - (re * c[0] - im * c[1]), d[1] - (im * c[0] + re * c[1]), 0], to = (p) => dir(sub(p, a.mid)).map((v, r) => v + o[r]), back = (p) => backDir(sub(p, o)).map((v, r) => v + a.mid[r]);
  return { to, dir, back, backDir, s, turn: Math.atan2(im, re), miss: pairs.map(([p, t]) => Math.hypot(re * p[0] - im * p[1] + o[0] - t[0], im * p[0] + re * p[1] + o[1] - t[1])) };
}
function curves(M, step = 6e-3) {
  if (M.length > 5e3) return { SEAM: [], line: [] };
  const front = Math.max(...M.map((p) => p[0])), back = Math.min(...M.map((p) => p[0])), mean = (L, r) => L.reduce((a, p) => a + Math.abs(p[r]), 0) / L.length;
  if (!((front - back) / step < 200)) return { SEAM: [], line: [] };
  const SEAM = [];
  for (let x = back; x <= front + 1e-9; x += step) {
    const L = M.filter((p) => Math.abs(p[0] - x) < step * 0.75);
    if (L.length) SEAM.push([x, L.reduce((a, p) => a + p[1], 0) / L.length]);
  }
  const o = front - 0.045, bins = /* @__PURE__ */ new Map();
  for (const p of M) {
    const a = p[0] < o ? null : Math.round(Math.atan2(Math.abs(p[2]), p[0] - o) / 0.12);
    const k = a === null ? "x" + Math.round((o - p[0]) / step) : "a" + a;
    (bins.get(k) ?? bins.set(k, []).get(k)).push(p);
  }
  const line = [...bins.values()].map((L) => [L.reduce((a, p) => a + p[0], 0) / L.length, mean(L, 2)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const ang = (q) => q[0] < o ? 100 + (o - q[0]) : Math.atan2(q[1], q[0] - o);
  line.sort((a, b) => ang(b) - ang(a));
  line[line.length - 1] = [front, 0];
  return { SEAM, line };
}
function layOnEyes(m) {
  const a = axes({ eyes: m.balls.map((b) => b.at), nose: m.nose }), f = (p) => {
    const d = sub(p, a.mid);
    return [dot(d, a.x), dot(d, a.y), dot(d, a.z)];
  };
  const n = f(m.nose), s = 2 * DRAWN.R / (m.balls[0].R + m.balls[1].R);
  const t = Math.atan2(DRAWN.nose[1] - DRAWN.eye[1], DRAWN.nose[0] - DRAWN.eye[0]) - Math.atan2(n[1], n[0]), re = s * Math.cos(t), im = s * Math.sin(t), o = [...DRAWN.eye, 0];
  const dir = (v) => {
    const p = [dot(v, a.x), dot(v, a.y), dot(v, a.z)];
    return [re * p[0] - im * p[1], im * p[0] + re * p[1], s * p[2]];
  };
  const backDir = (v) => {
    const x = (re * v[0] + im * v[1]) / (s * s), y = (-im * v[0] + re * v[1]) / (s * s), z = v[2] / s;
    return [0, 1, 2].map((r) => a.x[r] * x + a.y[r] * y + a.z[r] * z);
  };
  return { to: (p) => dir(sub(p, a.mid)).map((v, r) => v + o[r]), dir, back: (p) => backDir(sub(p, o)).map((v, r) => v + a.mid[r]), backDir, s, turn: t };
}

// modules/faces/src/lids.js
var ss = (a, c, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (c - a)));
  return t * t * (3 - 2 * t);
};
var G = 145;
var SPAN = 1.9;
var STEP = 2 * SPAN / (G - 1);
var SKIN = 1.05;
var BINS = 31;
var TMAX = 2.6;
var flat = (m, ex, ey) => ({ m, to: (d) => {
  const f = 2 / (1 + dot(d, m));
  return [dot(d, ex) * f, dot(d, ey) * f];
}, back: ([x, y]) => {
  const q = x * x + y * y;
  return m.map((v, r) => (v * (4 - q) + 4 * (x * ex[r] + y * ey[r])) / (4 + q));
} });
var STEPS = 3e6;
var LAYERS = 64;
var EDGE = 0.2;
var FOLD = 0.75;
var CHEEK = 0.9;
function survey(F, near, c, R) {
  const H = new Float32Array(G * G), hits = [];
  let left = STEPS;
  for (const T of near) {
    const V = T.map((p) => p.map((v, r) => (v - c[r]) / R)), D = V.map(nrm);
    if (D.some((d) => dot(d, F.m) < -0.3)) continue;
    const Q = D.map(F.to), n = cross(sub(V[1], V[0]), sub(V[2], V[0])), k = dot(n, V[0]), box = [0, 1].map((r) => [Math.min(...Q.map((q) => q[r])), Math.max(...Q.map((q) => q[r]))].map((v) => (v + SPAN) / STEP));
    const [x0, x1, y0, y1] = [Math.max(0, Math.floor(box[0][0]) - 1), Math.min(G - 1, Math.ceil(box[0][1]) + 1), Math.max(0, Math.floor(box[1][0]) - 1), Math.min(G - 1, Math.ceil(box[1][1]) + 1)];
    left -= 1 + Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1);
    if (!(left > 0)) return null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = F.back([x * STEP - SPAN, y * STEP - SPAN]), w = dot(n, d);
      if (Math.abs(w) < 1e-12) continue;
      const l = k / w;
      if (l < 1 || l > 3) continue;
      const p = d.map((v) => v * l), side = [0, 1, 2].map((i) => dot(n, cross(sub(V[(i + 1) % 3], V[i]), sub(p, V[i])))), e = -1e-6 * dot(n, n);
      if (!side.every((v) => v >= e)) continue;
      const L = hits[y * G + x] ??= [];
      if (L.length === LAYERS) return null;
      L.push(l);
    }
  }
  hits.forEach((L, i) => {
    H[i] = Math.min(...L);
  });
  H.hits = hits;
  return H;
}
function opening(H, far = 1.5) {
  const clear = (i) => !H[i] || H[i] > far;
  const mid = (G - 1) / 2;
  let at = -1, best = 0.8 / STEP;
  for (let i = 0; i < G * G; i++) {
    const l = Math.hypot(i % G - mid, Math.floor(i / G) - mid);
    if (clear(i) && l < best) {
      best = l;
      at = i;
    }
  }
  if (at < 0) return null;
  const on = new Uint8Array(G * G), list = [at];
  on[at] = 1;
  for (let k = 0; k < list.length; k++) {
    const i = list[k], x = i % G, y = Math.floor(i / G);
    if (!x || !y || x === G - 1 || y === G - 1) return null;
    for (const j of [i - 1, i + 1, i - G, i + G]) if (!on[j] && clear(j)) {
      on[j] = 1;
      list.push(j);
    }
  }
  return list.length < 60 ? null : { on, list };
}
function outside(H, O) {
  const L = new Float32Array(G * G), seen = Uint8Array.from(O.on), list = [];
  let from = O.list;
  const step = (i, j) => {
    const h = H.hits[j];
    if (seen[j] || !h) return;
    const at = L[i] || H[j] + 0.1, ok = h.filter((l) => l <= at + 0.09);
    if (!ok.length) return;
    L[j] = Math.max(...ok);
    seen[j] = 1;
    list.push(j);
  };
  for (const i of from) for (const j of [i - 1, i + 1, i - G, i + G]) step(i, j);
  for (let k = 0; k < list.length; k++) {
    const i = list[k], x = i % G, y = Math.floor(i / G);
    if (x) step(i, i - 1);
    if (x < G - 1) step(i, i + 1);
    if (y) step(i, i - G);
    if (y < G - 1) step(i, i + G);
  }
  return L;
}
function lids(X, I, c, R, w) {
  const P = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], near = [];
  for (let t = 0; t < I.length; t += 3) {
    const T2 = [P(I[t]), P(I[t + 1]), P(I[t + 2])];
    if (T2.some((p) => len(sub(p, c)) < R * 3.2)) near.push(T2);
  }
  const frame = (m, side) => {
    const ex = nrm(sub(side, m.map((v) => v * dot(side, m)))), ey = cross(m, ex);
    return flat(m, ey[1] < 0 ? ex.map((v) => -v) : ex, ey[1] < 0 ? ey.map((v) => -v) : ey);
  };
  let F = frame(w, cross([0, 1, 0], w)), M = survey(F, near, c, R), O = M && (opening(M) ?? opening(M, 9));
  if (!O) return null;
  const rim = O.list.filter((i) => [i - 1, i + 1, i - G, i + G].some((j) => !O.on[j])).map((i) => [i % G * STEP - SPAN, Math.floor(i / G) * STEP - SPAN]);
  let far = 0, C = null;
  for (const a2 of rim) for (const b of rim) {
    const l = (a2[0] - b[0]) ** 2 + 0.4 * (a2[1] - b[1]) ** 2;
    if (l > far) {
      far = l;
      C = [a2, b];
    }
  }
  C = C.map(F.back);
  F = frame(nrm(C[0].map((v, r) => v + C[1][r])), sub(C[1], C[0]));
  const H = survey(F, near, c, R);
  O = H && (opening(H) ?? opening(H, 9));
  if (!O) return null;
  const end = Math.abs(F.to(C[0])[0]), a = end + 0.09;
  const TS = ([x, y]) => [Math.log(((x + a) ** 2 + y * y + 1e-12) / ((x - a) ** 2 + y * y + 1e-12)) / 2, Math.atan2(2 * a * y, a * a - x * x - y * y)], XY = (t, s) => {
    const q = Math.cosh(t) + Math.cos(s) + 1e-9;
    return [a * Math.sinh(t) / q, a * Math.sin(s) / q];
  };
  const place = (t) => Math.max(0, Math.min(BINS - 1.001, (t + TMAX) / (2 * TMAX) * (BINS - 1))), hi = new Array(BINS).fill(null), lo = new Array(BINS).fill(null);
  for (const i of O.list) for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    const [t, s] = TS([(i % G + dx) * STEP - SPAN, (Math.floor(i / G) + dy) * STEP - SPAN]);
    if (Math.abs(t) > TMAX || Math.abs(s) > 2.6) continue;
    const b = Math.round(place(t));
    hi[b] = Math.max(hi[b] ?? s, s);
    lo[b] = Math.min(lo[b] ?? s, s);
  }
  const fill = (L) => {
    const k = L.map((v, i) => v === null ? -1 : i).filter((i) => i >= 0);
    return L.map((v, i) => {
      if (v !== null) return v;
      const j = k.reduce((p, q) => Math.abs(q - i) < Math.abs(p - i) ? q : p);
      return L[j];
    });
  };
  const even = (L, d) => L.map((_, i) => {
    let v = 0, n = 0;
    for (let k = -6; k <= 6; k++) {
      const g = Math.exp(-(k * k) / d);
      v += g * L[Math.max(0, Math.min(BINS - 1, i + k))];
      n += g;
    }
    return v / n;
  });
  if (!hi.some((v) => v !== null)) return null;
  const mid = (L) => [...L].sort((p, q) => p - q)[L.length >> 1];
  const up = even(fill(hi), 6), dn = even(fill(lo), 6), low = mid(dn), shut = even(up.map((v, i) => {
    const n = Math.max(dn[i], low);
    return n + (Math.min(v, mid(up)) - n) * 0.2;
  }), 12);
  const read = (L, t) => {
    const b = place(t), i = Math.floor(b);
    return L[i] + (L[i + 1] - L[i]) * (b - i);
  };
  const T = outside(H, O), S = Float32Array.from(T, (v) => v || SKIN), none = [];
  for (let i = 0; i < G * G; i++) if (!T[i] && i % G && i % G < G - 1 && i > G && i < G * G - G) none.push(i);
  for (let n = 0; n < 160; n++) for (const i of none) S[i] = Math.max(SKIN, (S[i - 1] + S[i + 1] + S[i - G] + S[i + G]) / 4);
  for (let n = 0; n < 6; n++) {
    const Q = S.slice();
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
      const i = y * G + x;
      S[i] = (4 * Q[i] + Q[i - 1] + Q[i + 1] + Q[i - G] + Q[i + G]) / 8;
    }
  }
  const high = ([x, y]) => {
    const u = Math.max(0, Math.min(G - 1.001, (x + SPAN) / STEP)), v = Math.max(0, Math.min(G - 1.001, (y + SPAN) / STEP)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * G + i;
    return (S[k] * (1 - f) + S[k + 1] * f) * (1 - g) + (S[k + G] * (1 - f) + S[k + G + 1] * f) * g;
  };
  const move = (p, k) => {
    const d = sub(p, c), l = len(d) / R;
    if (l > 2.4 || l < 0.6) return [0, 0, 0];
    const q = d.map((v) => v / (l * R));
    if (dot(q, F.m) < 0.05) return [0, 0, 0];
    const xy = F.to(q), near2 = (1 - ss(0.35, 0.6, l - high(xy))) * (1 - ss(1.5, 1.75, l));
    if (!near2) return [0, 0, 0];
    const [t, s] = TS(xy), u = read(up, t), n = read(dn, t), line = read(shut, t), top = s > (u + n) / 2, off = top ? s - u : n - s;
    const lap = (0.06 + 0.16 * ss(0.7, 2, Math.abs(t))) * (1 - ss(end - 0.05, end + 0.02, Math.abs(xy[0]))), own = (top ? -0.6 : 0.6) * off * (1 - ss(0.05, 0.2, Math.abs(off))), go = ((top ? line - lap - u : line + lap - n) + own) * (1 - ss(0.2, top ? FOLD : CHEEK, off)) * (1 - ss(end, end + 0.06, Math.abs(xy[0]))) * near2 * ss(0.05, 0.3, dot(q, F.m)) * (1 - ss(1.7, 2.4, l)) * (1 - ss(1.4, 1.8, Math.hypot(...xy))), over = off < 0 ? (top ? -0.7 : 0.7) * off : 0;
    const s2 = s + (go + over * (off < 0 ? 1 : 0)) * k, xy2 = XY(Math.max(-6, Math.min(6, t)), s2), still = Math.abs(s2 - s) < 1e-7, lift = near2 * k * (1 - ss(-0.02, 0.12, off)) * (1 - ss(0.4, 0.9, -off)) * (1 - ss(a, a + 0.25, Math.abs(xy[0])));
    if (still && !lift) return [0, 0, 0];
    const gap = l - high(xy), h2 = high(xy2) + (top ? 0.012 * k : 0), skin = ss(-0.12, -0.03, gap);
    const out = Math.min(Math.max(h2 + gap, SKIN), Math.max(l, SKIN + 0.01) + 0.06), slid = out * skin + Math.min(l, h2 - 0.03) * (1 - skin), ball2 = Math.min(h2, SKIN + 0.04), r = (still ? l : slid) + Math.max(0, ball2 - (still ? l : slid)) * lift, e = still ? q : F.back(xy2);
    return e.map((v, i) => v * r * R - d[i]);
  };
  move.kind = (p) => {
    const d = sub(p, c), l = len(d) / R;
    if (l > 2.4 || l < 0.6) return "still";
    const q = d.map((v) => v / (l * R));
    if (dot(q, F.m) < 0.05) return "still";
    const xy = F.to(q), [t, s] = TS(xy), u = read(up, t), n = read(dn, t), top = s > (u + n) / 2, off = top ? s - u : n - s, gap = l - high(xy);
    if (gap > 0.6 || l > 1.75) return "still";
    if (gap < -0.06 && l < 1.07 || off < EDGE / 2) return "";
    return Math.abs(xy[0]) > end || off > (top ? FOLD : CHEEK) ? "still" : "free";
  };
  move.firm = (p) => {
    const d = sub(p, c), l = len(d) / R, [t, s] = TS(F.to(d.map((v) => v / (l * R)))), u = read(up, t), n = read(dn, t), top = s > (u + n) / 2, off = top ? s - u : n - s, last = top ? FOLD : CHEEK;
    return Math.max(1 - ss(EDGE / 2, EDGE + 0.3, off), ss(last - 0.2, last, off));
  };
  move.rest = (p, firm) => {
    const d = sub(p, c), l = len(d) / R, [t, s] = TS(F.to(d.map((v) => v / (l * R)))), low2 = SKIN + 0.03 + (s > read(shut, t) ? 0.05 * (1 - firm) : 0);
    return l < low2 ? d.map((v, i) => c[i] + v / l * low2) : p;
  };
  return move;
}
function stretch(X, I, { w, size }, D, lid, tries = 160) {
  const n = w.length, d = new Float64Array(3 * size), at = new Float64Array(3 * size), free = new Uint8Array(size), firm = new Float64Array(size), goal = new Float64Array(3 * size), own = new Array(size);
  for (let i = 0; i < n; i++) {
    const j = w[i], p = [X[3 * i], X[3 * i + 1], X[3 * i + 2]], L = lid(p), k = L.kind(p);
    own[j] = L;
    free[j] = k === "free" ? 1 : 0;
    if (free[j]) firm[j] = Math.min(0.98, L.firm(p));
    for (let r = 0; r < 3; r++) {
      at[3 * j + r] = p[r];
      d[3 * j + r] = goal[3 * j + r] = k === "still" ? 0 : D[3 * i + r];
    }
  }
  const near = /* @__PURE__ */ new Map(), add = (u, v) => {
    if (!free[u]) return;
    let L = near.get(u);
    if (!L) near.set(u, L = /* @__PURE__ */ new Map());
    L.set(v, 1 / Math.max(1e-9, Math.hypot(at[3 * u] - at[3 * v], at[3 * u + 1] - at[3 * v + 1], at[3 * u + 2] - at[3 * v + 2])));
  };
  for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const u = w[I[t + a]], v = w[I[t + b]];
    if (u !== v) {
      add(u, v);
      add(v, u);
    }
  }
  let links = 0;
  const list = [...near].map(([u, L]) => {
    links += L.size;
    return [u, [...L.keys()], [...L.values()]];
  }), rounds = Math.min(tries, Math.ceil(3e7 / (links + 1)));
  for (let z = 0; z < rounds; z++) for (const [u, V, K] of list) {
    let a = 0, b = 0, c = 0, m = 0;
    for (let i = 0; i < V.length; i++) {
      const v = 3 * V[i], k = K[i];
      a += k * d[v];
      b += k * d[v + 1];
      c += k * d[v + 2];
      m += k;
    }
    const o2 = 3 * u, h = m * firm[u] / (1 - firm[u]);
    a += h * goal[o2];
    b += h * goal[o2 + 1];
    c += h * goal[o2 + 2];
    m += h;
    d[o2] += 1.6 * (a / m - d[o2]);
    d[o2 + 1] += 1.6 * (b / m - d[o2 + 1]);
    d[o2 + 2] += 1.6 * (c / m - d[o2 + 2]);
  }
  for (const [u] of list) {
    const o2 = 3 * u, q = own[u].rest([at[o2] + d[o2], at[o2 + 1] + d[o2 + 1], at[o2 + 2] + d[o2 + 2]], firm[u]);
    for (let r = 0; r < 3; r++) d[o2 + r] = q[r] - at[o2 + r];
  }
  const o = new Float32Array(D.length);
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) o[3 * i + r] = d[3 * w[i] + r];
  return o;
}

// modules/faces/src/shapes.js
var ss2 = (a, c, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (c - a)));
  return t * t * (3 - 2 * t);
};
var curve = (K, x) => {
  if (x <= K[0][0]) return K[0][1];
  for (let k = 1; k < K.length; k++) if (x <= K[k][0]) {
    const [a, c] = [K[k - 1], K[k]];
    return a[1] + (c[1] - a[1]) * ss2(0, 1, (x - a[0]) / (c[0] - a[0]));
  }
  return K.at(-1)[1];
};
var each = (P, fn) => {
  const D = new Float32Array(P.length);
  for (let i = 0; i < P.length / 3; i++) {
    const d = fn([P[3 * i], P[3 * i + 1], P[3 * i + 2]], i);
    if (d) D.set(d, 3 * i);
  }
  return D;
};
var weld = (P, jaw) => {
  const id = /* @__PURE__ */ new Map(), w = new Int32Array(P.length / 3);
  for (let i = 0; i < w.length; i++) {
    const k = Math.round(P[3 * i] * 1e6) + "," + Math.round(P[3 * i + 1] * 1e6) + "," + Math.round(P[3 * i + 2] * 1e6) + (jaw && jaw[i] > 0.5 ? "j" : "");
    if (!id.has(k)) id.set(k, id.size);
    w[i] = id.get(k);
  }
  return { w, size: id.size };
};
var normals = ({ w, size }, I, pos) => {
  const a = new Float64Array(size * 3);
  for (let t = 0; t < I.length; t += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => {
      const i = 3 * I[t + k];
      return [pos[i], pos[i + 1], pos[i + 2]];
    }), c = cross(sub(y, x), sub(z, x));
    for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) a[3 * w[I[t + k]] + r] += c[r];
  }
  const o = new Float32Array(pos.length);
  for (let i = 0; i < w.length; i++) o.set(nrm([a[3 * w[i]], a[3 * w[i] + 1], a[3 * w[i] + 2]]), 3 * i);
  return o;
};
function eyes(X, N, EYE, R, I) {
  const ER = R / DRAWN.R;
  const brow = (p) => {
    const e = EYE[p[2] > 0 ? 1 : 0];
    const d = [p[0] - (e[0] + 6e-3 * ER), p[1] - (e[1] + 0.0125 * ER), p[2] - e[2] * 0.9];
    const k = Math.exp(-(d[0] ** 2 + (d[1] * 1.15) ** 2 + d[2] ** 2) / (2 * (95e-4 * ER) ** 2));
    const lo = [p[0] - e[0], p[1] - (e[1] - 0.012 * ER), p[2] - e[2]];
    const k2 = Math.exp(-(lo[0] ** 2 + lo[1] ** 2 + lo[2] ** 2) / (2 * 7e-3 ** 2));
    return [26e-4 * k, -8e-3 * k + 18e-4 * k2, -Math.sign(p[2]) * 36e-4 * k];
  };
  const outside2 = (p, q) => {
    const e = EYE[p[2] > 0 ? 1 : 0];
    const v = q.map((x, r) => x - e[r]), l = Math.hypot(...v), l0 = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), go = ss2(5e-5, 4e-4, Math.hypot(...q.map((x, r) => x - p[r])));
    const min = l0 < R * 1.005 ? Math.min(l0, R) : Math.max(Math.min(l0, R * 1.17), R * 1.005 + R * 0.085 * go);
    return l < min ? v.map((x, r) => e[r] + x * min / l) : q;
  };
  const EF = EYE.map((c) => {
    let w = [0, 0, 0];
    const P = X;
    for (let i = 0; i < P.length / 3; i++) if (Math.hypot(P[3 * i] - c[0], P[3 * i + 1] - c[1], P[3 * i + 2] - c[2]) < R * 1.6) for (let r = 0; r < 3; r++) w[r] += N[3 * i + r];
    w = nrm(w);
    const u = nrm(cross([0, 1, 0], w));
    return { c, w, u, v: cross(w, u), front: Math.sign(u[0]) };
  });
  const lidSkin = (p, ku, kd, tilt = 0) => {
    const e = EF[p[2] > 0 ? 1 : 0], d = p.map((x2, r) => x2 - e.c[r]), l = Math.hypot(...d);
    if (l > R * 2.6) return [0, 0, 0];
    const x = dot(d, e.u), y = dot(d, e.v), z = dot(d, e.w);
    if (z < -R * 0.2) return [0, 0, 0];
    const nose = x * e.front / R, shut = -0.17 - 0.24 * nose, el = Math.atan2(y, Math.max(z, 1e-5)), rad = Math.hypot(y, z), up = ss2(shut - 0.06, shut + 0.06, el), side = 1 - ss2(R * (nose > 0 ? 1.15 : 0.95), R * 1.9, Math.abs(x)), reach = up ? 2.4 : 2.1, near = 1 - ss2(R * 1.15, R * reach, l), k = side * near * (up * ku * (1 + tilt * nose) + (1 - up) * kd);
    if (k <= 0) return [0, 0, 0];
    const to = shut + (up > 0.5 ? -0.05 : 0.02), el2 = el + (to - el) * Math.min(1, k), ball2 = Math.abs(x) < R * 1.07 ? Math.sqrt(Math.max(0, (R * (up > 0.5 ? 1.075 : 1.05)) ** 2 - x * x)) : 0, r2 = Math.max(rad, ball2 * ss2(0, 0.35, k)), y2 = r2 * Math.sin(el2), z2 = r2 * Math.cos(el2);
    return [0, 1, 2].map((a) => e.v[a] * (y2 - y) + e.w[a] * (z2 - z));
  };
  const cheek = (p) => {
    const e = EYE[p[2] > 0 ? 1 : 0];
    return 32e-4 * Math.exp(-((p[0] - e[0]) ** 2 + (p[1] - e[1] + 0.014 * ER) ** 2 + (p[2] - e[2]) ** 2) / (2 * 7e-3 ** 2));
  };
  const lidFolds = (p, k) => {
    const e = EF[p[2] > 0 ? 1 : 0], d = p.map((x, r) => x - e.c[r]), l = Math.hypot(...d) / R, y = dot(d, e.v) / R;
    const a = 55e-5 * k * ss2(0.2, 0.7, y) * ss2(1.15, 1.35, l) * (1 - ss2(2, 2.5, l)) * Math.sin((l - 1.2) * 15);
    return e.w.map((v) => v * a);
  };
  const LID = EF.map((e) => lids(X, I, e.c, R, e.w)), lidShut = (p, k) => LID[p[2] > 0 ? 1 : 0](p, k);
  const blinkAt = (p, k) => {
    if (LID[p[2] > 0 ? 1 : 0]) return lidShut(p, k);
    const b = brow(p), s = lidSkin(p, k, k).map((v, r) => v + lidFolds(p, k)[r]);
    const o = outside2(p, b.map((v, r) => p[r] + v * 0.5 * k + s[r] + (r === 1 ? cheek(p) * k : 0)));
    return o.map((v, r) => v - p[r]);
  };
  const squint = (p) => LID[p[2] > 0 ? 1 : 0] ? lidShut(p, 0.3) : lidSkin(p, 0.07, 0.12, 0.6);
  return { ER, brow, outside: outside2, lidSkin, squint, lid: LID.every(Boolean) ? (p) => LID[p[2] > 0 ? 1 : 0] : null, blinkAt: (p, k) => EYE.some((e) => len(sub(p, e)) < 6 * R) ? blinkAt(p, k) : null };
}
function muzzle(C, E, EYE, R, grain) {
  const { SEAM: S0, line } = C, { ER, brow, outside: outside2, lidSkin, squint } = E, JAWP = [0.4, 0.4465], OPEN = 4e-3;
  const jawMove = (p, k) => {
    const c = Math.cos(-OPEN * k), s = Math.sin(-OPEN * k), x = p[0] - JAWP[0], y = p[1] - JAWP[1];
    return [x * c - y * s - x, x * s + y * c - y, 0];
  };
  const SEAM = [...S0, [S0.at(-1)[0] + 0.03, S0.at(-1)[1] - 2e-3]];
  const T0 = line[0][0], TK = (line.at(-1)[0] - T0) / 0.087, T = (x) => T0 + (x - 0.415) * TK, TI = (x) => 0.415 + (x - T0) / TK;
  const halfAt = (x) => {
    for (let k = 1; k < line.length; k++) if (line[k][0] >= x) return line[k - 1][1];
    return 0;
  };
  const TS = Math.min(1, (TK + halfAt(T(0.4868)) / 0.0236) / 2);
  const lipY = (x) => {
    for (let k = 1; k < SEAM.length; k++) if (x <= SEAM[k][0]) {
      const [a, c] = [SEAM[k - 1], SEAM[k]];
      return a[1] + (c[1] - a[1]) * Math.max(0, (x - a[0]) / (c[0] - a[0]));
    }
    return SEAM.at(-1)[1];
  };
  const LIFT = [[0.425, 0], [0.44, 0], [0.458, 4e-4], [0.474, 66e-4], [0.488, 0.0138], [0.499, 0.0132], [0.51, 0.0128], [0.522, 0.0128]];
  const mid = (z) => 0.94 + 0.06 * ss2(2e-3, 0.014, Math.abs(z));
  const lipSide = (p) => {
    const h = Math.max(0, p[1] - lipY(p[0])), a = 0.46 * curve(LIFT, TI(p[0])) * mid(p[2]), k = (1 - ss2(0, 0.036, h)) * ss2(0.4, 0.43, p[0]), s = Math.sign(p[2]) * ss2(0, 0.01, Math.abs(p[2]));
    const roll2 = Math.exp(-(((h - 0.017) / 8e-3) ** 2));
    return [26e-4 * roll2 * ss2(0.46, 0.485, p[0]) - 8e-4 * k, a * k, ss2(0.4, 0.43, p[0]) * s * (1e-3 * (1 - ss2(0, 0.012, h)) + 36e-4 * roll2 * ss2(0, 0.0132, a))];
  };
  const nose = (p) => {
    const h = p[1] - lipY(p[0]);
    return Math.max(ss2(0.4415, 0.445, p[1]) * ss2(0.512, 0.52, p[0]), ss2(9e-3, 0.015, h) * ss2(0.514, 0.522, TI(p[0]))) * (1 - ss2(0.02, 0.026, Math.abs(p[2])));
  };
  const lipLift = (p) => {
    const k = nose(p), pad = [-12e-4, 36e-4, 0];
    return lipFront(p).map((v, r) => v * (1 - k) + pad[r] * k);
  };
  const lipFront = (p) => {
    const s = lipSide(p), w = ss2(0.496, 0.509, TI(p[0])), h = p[1] - lipY(p[0]);
    if (!w || h < -4e-3) return s;
    const up = 3e-3 * (0.86 + 0.14 * ss2(2e-3, 0.012, Math.abs(p[2]))) * (1 - ss2(0, 0.0265, h)), back = 0.7 * Math.max(0, p[0] - T(0.51)) * (1 - ss2(2e-3, 0.026, h)), pad = 4e-4 * Math.exp(-(((p[0] - 0.513) / 0.01) ** 2) - ((p[1] - 0.441) / 7e-3) ** 2) * ss2(8e-3, 0.016, Math.abs(p[2]));
    return [s[0] * (1 - w) - back * w, s[1] * (1 - w) + up * w, s[2] * (1 - 0.7 * w) + Math.sign(p[2]) * pad];
  };
  const corner = (p) => {
    const k = Math.exp(-(((p[0] - T(0.43)) / (0.017 * TK)) ** 2) - ((p[1] - lipY(T(0.43)) - 15e-4) / 0.012) ** 2) * ss2(0.35, 0.65, Math.abs(p[2]) / line[0][1]);
    return [3e-3 * TS * k, -5e-3 * TS * k, 0];
  };
  const lineX = (z) => {
    for (let k = line.length - 1; k > 0; k--) if (z <= line[k - 1][1]) {
      const [a, b] = [line[k], line[k - 1]];
      return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]);
    }
    return 1;
  };
  const roll = (p, j) => {
    const k = j * ss2(0.486, 0.502, TI(p[0])) * ss2(-0.013, -15e-4, p[1] - lipY(p[0])), c = ss2(6e-3, 0.014, Math.abs(p[2]));
    const over = j * ss2(0.4085, 0.4125, p[1]) * Math.max(0, p[0] - lineX(Math.abs(p[2])) - 3e-4) * (p[0] > 0.49 ? 1 : 0);
    return [-(24e-4 + 3e-3 * c) * k - over, -1e-3 * k, -Math.sign(p[2]) * 2e-3 * c * k];
  };
  const CR = [[0.498, 0.4445, 2.6, 0.05, 4e-3, 8e-3], [0.5015, 0.4545, 2.79, 0.06, 5e-3, 94e-4], [0.496, 0.4655, 2.9, 0.044, 36e-4, 72e-4]];
  const BR = [[0.495, 13e-4, 24e-4], [0.4878, 2e-3, 27e-4], [0.4798, 22e-4, 28e-4], [0.4715, 18e-4, 26e-4], [0.464, 13e-4, 24e-4]];
  const fine = (w) => 1 - ss2(0.5, 1.1, grain / w);
  const crease = (p, n) => {
    let g = 0;
    for (const [x, y, a, L, d0, w] of CR) {
      const d = 1.35 * d0 * fine(w);
      if (!d) continue;
      const dx = p[0] - x, dy = p[1] - y, s = (dx * Math.cos(a) + dy * Math.sin(a)) / L, v = dx * Math.sin(a) - dy * Math.cos(a) - 35e-4 * s * s;
      if (s < -0.15 || s > 1.05) continue;
      const on = ss2(-0.15, 0.3, s) * (1 - ss2(0.5, 1.05, s)), t = v / w;
      g += on * d * (0.8 * Math.exp(-((t - 0.55) ** 2) / 0.13) + 0.5 * Math.exp(-((t + 0.55) ** 2) / 0.12) - 0.75 * Math.exp(-(t ** 2) / 0.12));
    }
    const top = ss2(0.25, 0.75, n[1]), q = p[0] + 0.55 * Math.abs(p[2]);
    for (const [x, d0, w] of BR) {
      const d = d0 * fine(w);
      if (!d) continue;
      const t = (q - x) / w;
      g += top * d * (0.8 * Math.exp(-((t - 1.1) ** 2) / 0.7) + 0.5 * Math.exp(-((t + 1.2) ** 2) / 0.6) - 0.6 * Math.exp(-(t ** 2) / 0.6));
    }
    return g;
  };
  const skinSnarl = (p, j, n) => {
    const u = 1 - j;
    const l = lipLift(p), sl = squint(p), ey = EYE[p[2] > 0 ? 1 : 0], by = 0.15 + 0.95 * ss2(R * 1, R * 1.75, Math.hypot(p[0] - ey[0], p[1] - ey[1], p[2] - ey[2])), c0 = corner(p), rl = roll(p, j), b = brow(p).map((v, r) => v * by * 1.3 + sl[r]), jm = jawMove(p, 1);
    const h = p[1] - lipY(p[0]);
    const g = n ? crease(p, n) * ss2(0.01, 0.02, h) * ss2(0.518, 0.5, p[0]) : 0;
    const inLip = h > -4e-3 ? 1 : 0;
    const q = [0, 1, 2].map((r) => p[r] + c0[r] + rl[r] + u * (inLip * l[r] + b[r] + (n ? n[r] * g : 0)) + j * jm[r]);
    const o = outside2(p, q);
    return o.map((v, r) => v - p[r]);
  };
  return { jawMove, skinSnarl };
}
function calm(X, I, EYE, R, q, b) {
  const { w, size: m } = weld(X), n = w.length, d = new Float64Array(3 * m), eye = new Uint8Array(m), E = [];
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) d[3 * w[i] + r] = q[3 * i + r] - b[3 * i + r];
  for (let i = 0; i < n; i++) if (EYE.some((c) => Math.hypot(X[3 * i] - c[0], X[3 * i + 1] - c[1], X[3 * i + 2] - c[2]) < R * 3)) eye[w[i]] = 1;
  for (let t = 0; t < I.length; t += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) {
    const u = w[I[t + x]], v = w[I[t + y]];
    if (eye[u] && eye[v]) E.push(u, v);
  }
  for (let s = 0; s < 6; s++) {
    const a = Float64Array.from(d), c = new Float64Array(m).fill(1);
    for (let e = 0; e < E.length; e += 2) {
      const u = E[e], v = E[e + 1];
      for (let r = 0; r < 3; r++) {
        a[3 * u + r] += d[3 * v + r];
        a[3 * v + r] += d[3 * u + r];
      }
      c[u]++;
      c[v]++;
    }
    for (let i = 0; i < m; i++) if (eye[i]) for (let r = 0; r < 3; r++) d[3 * i + r] = a[3 * i + r] / c[i];
  }
  const o = new Float32Array(q.length);
  for (let i = 0; i < n; i++) o.set(nrm([0, 1, 2].map((r) => b[3 * i + r] + 0.6 * d[3 * w[i] + r])), 3 * i);
  return o;
}
var grainOf = (X, I) => {
  const L = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1];
    if (X[a] > 0.45 && X[a] < 0.51 && X[a + 1] > 0.445 && X[a + 1] < 0.5 && Math.abs(X[a + 2]) < 0.04) L.push(Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]));
  }
  L.sort((a, b) => a - b);
  return L.length ? L[L.length >> 1] : 1;
};
function earsBack(X, ears) {
  const EB = [0, 1].map((e) => {
    let c = [0, 0, 0], w = 0;
    const P = X;
    ears[e].forEach((v, i) => {
      const y = P[3 * i + 1];
      if (v > 0.3 && v < 0.6) {
        w++;
        for (let r = 0; r < 3; r++) c[r] += P[3 * i + r];
      }
    });
    return c.map((v) => v / w);
  });
  const earBack = (p, i) => {
    const d = [0, 0, 0];
    for (const e of [0, 1]) {
      const w = ears[e][i];
      if (!w) continue;
      const c = EB[e], sg = Math.sign(c[2]), a = 0.62, b = 0.28;
      let v = p.map((x, r) => x - c[r]);
      const v0 = v;
      v = [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
      v = [v[0], v[1] * Math.cos(b) - sg * v[2] * Math.sin(b), v[2] * Math.cos(b) + sg * v[1] * Math.sin(b)];
      for (let r = 0; r < 3; r++) d[r] += w * (v[r] - v0[r]);
    }
    return d;
  };
  return (p, i) => ears[0][i] + ears[1][i] > 0 && p[1] > 0.5 ? earBack(p, i) : null;
}
var blinkWeights = (k) => ({ blink: k, blinkMid: 1 - Math.abs(2 * k - 1) });
function makeFace({ skin, parts = [], clicks }) {
  const shapes = {}, why = {}, size = Math.max(len(sub(...clicks.eyes)), len(sub(clicks.nose, clicks.eyes[0].map((v, r) => (v + clicks.eyes[1][r]) / 2))));
  const balls = clicks.eyes.map((c) => eyeball([...parts, skin], c, size));
  if (balls.some((b) => !b)) {
    why.blink = why.snarl = "There is no round eyeball under one of the eye clicks. A painted eye cannot blink.";
    return { shapes, why };
  }
  if (len(sub(balls[0].at, balls[1].at)) < balls[0].R) {
    why.blink = why.snarl = "Both eye clicks are on the same eye.";
    return { shapes, why };
  }
  const five = !!(clicks.corner && clicks.lip), L = five ? layOn({ ...clicks, balls }) : layOnEyes({ ...clicks, balls });
  const lay = (A, fn) => {
    const o = new Float32Array(A.length);
    for (let i = 0; i < A.length; i += 3) o.set(fn([A[i], A[i + 1], A[i + 2]]), i);
    return o;
  };
  const X = lay(skin.P, L.to), N = lay(skin.N, (v) => nrm(L.dir(v))), jaw = skin.jaw ?? new Float32Array(X.length / 3);
  const EYE = balls.map((b) => L.to(b.at)).sort((a, c) => a[2] - c[2]), R = (balls[0].R + balls[1].R) / 2 * L.s, E = eyes(X, N, EYE, R, skin.I);
  const turn = (v) => L.backDir(v).map((x) => x * L.s);
  const done = (P, I, D2, w, soft) => {
    const b = normals(w, I, P);
    let q = normals(w, I, P.map((v, i) => v + D2[i]));
    if (soft) q = calm(P, I, EYE, R, q, b);
    return { D: lay(D2, L.backDir), N: lay(q.map((v, i) => Math.abs(v - b[i]) < 1e-5 ? 0 : v - b[i]), turn) };
  };
  const wS = weld(X, jaw), one = weld(X), at = (k) => {
    const D2 = each(X, (p) => E.blinkAt(p, k));
    return E.lid ? stretch(X, skin.I, one, D2, E.lid) : D2;
  }, shut = at(1), half = at(0.5).map((v, i) => v - shut[i] / 2);
  if (!shut.some((v) => Math.abs(v) > R * 0.2)) why.blink = "There is no skin round the eyes that could close over them.";
  else {
    shapes.blink = { skin: done(X, skin.I, shut, wS, true), parts: {} };
    shapes.blinkMid = { skin: done(X, skin.I, half, wS, true), parts: {} };
  }
  if (!five) {
    why.snarl = "A snarl is not ready yet.";
    return { shapes, why };
  }
  const cut = mouthLine(X, skin.I, L.to(clicks.lip), 0.02);
  if (!cut.length) {
    why.snarl = "The mouth of this model is not cut open: its lips are one closed skin.";
    return { shapes, why };
  }
  if (!jaw.some((v) => v > 0.5)) {
    why.snarl = "This model has no jaw bone that moves the lower lip.";
    return { shapes, why };
  }
  const C = curves(cut);
  if (C.SEAM.length < 4 || C.line.length < 4) {
    why.snarl = "The cut of the mouth is too rough to follow.";
    return { shapes, why };
  }
  const M = muzzle(C, E, EYE, R, grainOf(X, skin.I)), back = skin.ears ? earsBack(X, skin.ears) : () => null, near = (p) => p[0] > 0.39 && p[1] > 0.38 && p[1] < 0.53 && Math.abs(p[2]) < 0.075;
  const D = each(X, (p, i) => back(p, i) ?? (near(p) || jaw[i] > 0 ? M.skinSnarl(p, jaw[i], [N[3 * i], N[3 * i + 1], N[3 * i + 2]]) : null));
  shapes.snarl = { skin: done(X, skin.I, D, wS), parts: {} };
  let loose = 2e3;
  for (const part of parts) {
    if (balls.some((b) => b.mesh === part)) continue;
    const Y = lay(part.P, L.to);
    let G2;
    if (part.jaw?.some((v) => v > 0.5)) G2 = each(Y, (p, i) => part.jaw[i] > 0 ? M.jawMove(p, part.jaw[i]) : null);
    else {
      const all = pieces(Y, part.I);
      if (all.length > loose) continue;
      loose -= all.length;
      G2 = new Float32Array(Y.length);
      const left = [], held = [];
      for (const ids of all) {
        const root = ids.reduce((a, i) => Math.abs(Y[3 * i + 2]) < Math.abs(Y[3 * a + 2]) ? i : a);
        const [x, y, z] = Y.subarray(3 * root, 3 * root + 3);
        let far = 0.012 ** 2, at2 = -1;
        for (let k = 0; k < jaw.length; k++) {
          const a = x - X[3 * k], b = y - X[3 * k + 1], c = z - X[3 * k + 2], l = a * a + b * b + c * c;
          if (l < far) {
            far = l;
            at2 = k;
          }
        }
        if (at2 >= 0) {
          held.push(...ids);
          for (const i of ids) for (let r = 0; r < 3; r++) G2[3 * i + r] = D[3 * at2 + r];
        } else left.push(ids);
      }
      if (left.length * held.length < 2e6) for (const ids of left) {
        let far = 0.012 ** 2, at2 = -1;
        for (const i of [ids[0], ids[ids.length >> 1], ids.at(-1)]) for (const k of held) {
          const l = (Y[3 * i] - Y[3 * k]) ** 2 + (Y[3 * i + 1] - Y[3 * k + 1]) ** 2 + (Y[3 * i + 2] - Y[3 * k + 2]) ** 2;
          if (l < far) {
            far = l;
            at2 = k;
          }
        }
        if (at2 >= 0) for (const i of ids) for (let r = 0; r < 3; r++) G2[3 * i + r] = G2[3 * at2 + r];
      }
    }
    if (G2.some((v) => Math.abs(v) > 1e-6)) shapes.snarl.parts[part.name] = done(Y, part.I, G2, weld(Y));
  }
  return { shapes, why };
}

// modules/faces/src/model.js
var LIMITS = { meshes: 200, bones: 2e3, points: 2e5, all: 4e5, corners: 3e6 };
var meshesOf = (root) => {
  const L = [];
  root.traverseVisible((o) => {
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) L.push(o);
  });
  return L;
};
function quarterTurn(THREE, m) {
  const e = new THREE.Matrix4().extractRotation(m).elements, cols = [0, 1, 2].map((c) => [e[4 * c], e[4 * c + 1], e[4 * c + 2]]), out = [], used = /* @__PURE__ */ new Set();
  for (const c of cols) {
    let b = -1;
    for (let r = 0; r < 3; r++) if (!used.has(r) && (b < 0 || Math.abs(c[r]) > Math.abs(c[b]))) b = r;
    used.add(b);
    out.push([0, 1, 2].map((r) => r === b ? Math.sign(c[r]) || 1 : 0));
  }
  return new THREE.Matrix4().makeBasis(...out.map((v) => new THREE.Vector3(...v)));
}
function restSpace(THREE, root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), skinned = meshesOf(root).find((o) => o.isSkinnedMesh), bones = skinned?.skeleton.bones ?? [], first = bones[0], place = new Map(bones.map((b, i) => [b, i]));
  const rig = first && first.matrixWorld.clone().multiply(skinned.skeleton.boneInverses[0]), up = first ? quarterTurn(THREE, inv.clone().multiply(rig)) : new THREE.Matrix4();
  const beside = first ? up.clone().multiply(rig.clone().invert()) : inv;
  return (mesh) => {
    if (mesh.isSkinnedMesh) return up.clone().multiply(mesh.bindMatrix);
    for (let n = mesh.parent; n && n !== root; n = n.parent) {
      const k = place.get(n) ?? -1;
      if (k >= 0) return up.clone().multiply(skinned.skeleton.boneInverses[k].clone().invert()).multiply(n.matrixWorld.clone().invert()).multiply(mesh.matrixWorld);
    }
    return beside.clone().multiply(mesh.matrixWorld);
  };
}
function spotUnder(THREE, root, camera, places) {
  const ray = new THREE.Raycaster(), list = meshesOf(root);
  let hit = null;
  if (tooMuch(list)) return null;
  for (const o of list) if (o.isSkinnedMesh) {
    o.computeBoundingSphere();
    if (o.boundingBox) o.computeBoundingBox();
  }
  for (const { x, y } of places) {
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    if (hit = ray.intersectObjects(list, false)[0]) break;
  }
  if (!hit?.face) return null;
  const { a, b, c } = hit.face, at = (i) => hit.object.getVertexPosition(i, new THREE.Vector3()), k = new THREE.Vector3();
  THREE.Triangle.getBarycoord(hit.object.worldToLocal(hit.point.clone()), at(a), at(b), at(c), k);
  const P = hit.object.geometry.attributes.position, rest = new THREE.Vector3();
  [a, b, c].forEach((i, q) => rest.addScaledVector(new THREE.Vector3().fromBufferAttribute(P, i), k.getComponent(q)));
  return { mesh: hit.object, at: rest.applyMatrix4(restSpace(THREE, root)(hit.object)).toArray(), world: hit.point.clone() };
}
var numbers = (attr, w) => {
  const o = new Float32Array(attr.count * w);
  for (let i = 0; i < attr.count; i++) for (let r = 0; r < w; r++) o[w * i + r] = attr.getComponent(i, r);
  return o;
};
function weights(mesh, test) {
  const o = new Float32Array(mesh.geometry.attributes.position.count), { skinIndex: J, skinWeight: W } = mesh.geometry.attributes;
  if (!mesh.isSkinnedMesh || !J) return o;
  const on = mesh.skeleton.bones.map((b) => test(b.name));
  for (let i = 0; i < o.length; i++) for (let k = 0; k < 4; k++) if (on[J.getComponent(i, k)]) o[i] += W.getComponent(i, k);
  return o;
}
var JAW = (n) => /jaw|mandible/i.test(n) && !/upper/i.test(n);
var EAR = (side) => (n) => /ear/i.test(n) && !/(beard|gear|rear|forearm|tear|bear)/i.test(n) && new RegExp(side === "l" ? "(left|[._-]l\\b|L\\b|L_?\\d)" : "(right|[._-]r\\b|R\\b|R_?\\d)").test(n);
var NOWHERE = "This model has points without a proper place.";
function tooMuch(list) {
  let all = 0, corners = 0;
  for (const { geometry: g, skeleton } of list) {
    const n = g.attributes.position.count;
    all += n;
    corners += g.index?.count ?? n;
    if (n > LIMITS.points || (skeleton?.bones.length ?? 0) > LIMITS.bones) all = Infinity;
  }
  if (list.length > LIMITS.meshes || all > LIMITS.all || corners > LIMITS.corners) return "This model is too big: at most 200,000 points in one mesh and 400,000 in all. Simplify it first.";
  for (const { geometry: g } of list) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (!(Math.abs(p.getX(i)) + Math.abs(p.getY(i)) + Math.abs(p.getZ(i)) < 1e9)) return NOWHERE;
    if (g.index) for (let i = 0; i < g.index.count; i++) {
      const v = g.index.getX(i);
      if (!(Number.isInteger(v) && v >= 0 && v < p.count)) return "This model has triangles without points.";
    }
  }
  return "";
}
function faceRows(THREE, root, clicks) {
  const list = meshesOf(root), no = tooMuch(list);
  if (no) return { rows: [], made: [], why: { blink: no } };
  const space = restSpace(THREE, root), all = list.map((mesh) => {
    const m = space(mesh), g = mesh.geometry, turn = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position.clone(), N = g.attributes.normal?.clone();
    const pos = numbers(P.applyMatrix4 ? new THREE.BufferAttribute(numbers(P, 3), 3).applyMatrix4(m) : P, 3), nor = N ? numbers(new THREE.BufferAttribute(numbers(N, 3), 3).applyNormalMatrix(turn), 3) : new Float32Array(pos.length);
    const jaw = weights(mesh, JAW), ears = ["l", "r"].map((s) => weights(mesh, EAR(s)));
    return { mesh, name: mesh.name, m, P: pos, N: nor, I: g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i), jaw, ...ears.every((w) => w.some((v) => v > 0.3 && v < 0.6)) ? { ears } : {} };
  });
  for (const q of all) for (let i = 0; i < q.P.length; i++) if (!(Math.abs(q.P[i]) < 1e9)) return { rows: [], made: [], why: { blink: NOWHERE } };
  const [e0, e1] = clicks.eyes, far = Math.hypot(...e0.map((v, r) => v - e1[r])) * 1.2, near = (q) => {
    let n = 0;
    for (let i = 0; i < q.P.length; i += 3) for (const e of [e0, e1]) {
      const d = Math.hypot(q.P[i] - e[0], q.P[i + 1] - e[1], q.P[i + 2] - e[2]);
      if (d < far && d > far * 0.35) {
        n++;
        break;
      }
    }
    return n;
  };
  const skin = all.map((q) => [near(q), q]).sort((a, b) => b[0] - a[0])[0]?.[1];
  if (!skin) return { rows: [], made: [], why: { blink: "There is no skin round the eyes." } };
  const { shapes, why } = makeFace({ skin, parts: all.filter((q) => q !== skin), clicks }), rows = /* @__PURE__ */ new Map();
  const put = (q, name, s) => {
    const back = new THREE.Matrix3().setFromMatrix4(q.m).invert(), nb = new THREE.Matrix3().setFromMatrix4(q.m).transpose(), v = new THREE.Vector3(), own = q.mesh.geometry.attributes.normal, D = new Float32Array(s.D.length), N = new Float32Array(s.D.length);
    for (let i = 0; i < D.length; i += 3) {
      v.fromArray(s.D, i).applyMatrix3(back).toArray(D, i);
      if (!own || !s.N[i] && !s.N[i + 1] && !s.N[i + 2]) continue;
      v.set(q.N[i] + s.N[i], q.N[i + 1] + s.N[i + 1], q.N[i + 2] + s.N[i + 2]).applyMatrix3(nb).normalize();
      const k = i / 3;
      N[i] = v.x - own.getX(k);
      N[i + 1] = v.y - own.getY(k);
      N[i + 2] = v.z - own.getZ(k);
    }
    (rows.get(q.name) ?? rows.set(q.name, { mesh: q.name, shapes: [] }).get(q.name)).shapes.push({ name, position: D, ...own ? { normal: N } : {} });
  };
  for (const [name, s] of Object.entries(shapes)) {
    put(skin, name, s.skin);
    const moved = Object.entries(s.parts).map(([n, t]) => [all.find((q) => q.name === n && q !== skin), t]).sort((a, b) => b[1].D.length - a[1].D.length).slice(0, 3);
    for (const [q, t] of moved) put(q, name, t);
  }
  return { rows: [...rows.values()], made: Object.keys(shapes).filter((n) => n !== "blinkMid"), why };
}

// modules/faces/src/index.js
var STEPS2 = [["eyeA", "one eye"], ["eyeB", "the other eye"], ["nose", "the tip of the nose"]];
var LIMIT = "This adds a blink: the points your model has are moved, no new ones are added. A snarl is not ready yet.";
var index_default = {
  id: "faces",
  name: "Faces",
  version: "1.0.0",
  sdk: 2,
  description: "A blink for the model you selected, from three clicks on its head.",
  register(api) {
    const { THREE } = api;
    let uuid = null, marks = {}, step = -1, note = "", busy = false, el = null, down = null;
    const held = {};
    const dots = new THREE.Group();
    dots.name = "faces-marks";
    api.scene().add(api.own(dots));
    const model = () => {
      let o = null;
      api.objectsGroup().traverse((q) => {
        if (!o && q.uuid === uuid) o = q;
      });
      return o;
    };
    const names = () => {
      const s = /* @__PURE__ */ new Set();
      const o = model();
      if (o) for (const m of meshesOf(o)) for (const n of Object.keys(m.morphTargetDictionary ?? {})) s.add(n);
      return [...s];
    };
    const clear = () => {
      marks = {};
      step = -1;
      for (const d of [...dots.children]) {
        d.geometry.dispose();
        d.material.dispose();
        d.removeFromParent();
      }
    };
    const dot2 = (p) => {
      const o = model(), size = o ? new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).length() : 1, d = new THREE.Mesh(new THREE.SphereGeometry(size * 4e-3, 12, 8), new THREE.MeshBasicMaterial({ color: 5227519, depthTest: false }));
      d.position.copy(p);
      d.renderOrder = 999;
      dots.add(d);
    };
    const start = () => {
      clear();
      uuid = api.selectedUuids()[0] ?? null;
      if (!uuid) note = "Select the model first.";
      else {
        const o = model();
        note = o ? tooMuch(meshesOf(o)) : "The model is gone.";
        if (!note) step = 0;
      }
      draw();
    };
    let calm2 = 0;
    const spot = (e, c, dx = 0, dy = 0) => {
      const r = c.getBoundingClientRect();
      return { x: (e.clientX + dx - r.left) / r.width * 2 - 1, y: 1 - (e.clientY + dy - r.top) / r.height * 2 };
    };
    const onView = (c, camera) => {
      if (!(c instanceof HTMLCanvasElement) || !camera) return false;
      const r = c.getBoundingClientRect();
      return r.height > 0 && Math.abs(r.width / r.height / camera.aspect - 1) < 0.02;
    };
    const hold = () => {
      if (uuid && model() && !api.selectedUuids().includes(uuid)) api.selectObject(uuid);
    };
    api.listen(window, "pointerdown", (e) => {
      if (!e.isTrusted) return;
      down = step >= 0 && e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId, on: e.target } : null;
    }, true);
    api.listen(window, "pointerup", (e) => {
      if (!e.isTrusted) return;
      const from = down, camera = api.camera();
      down = null;
      if (step < 0 || !from || from.id !== e.pointerId || !onView(from.on, camera) || Math.hypot(e.clientX - from.x, e.clientY - from.y) > (e.pointerType === "touch" ? 12 : 5)) return;
      calm2 = performance.now() + 400;
      api.timers.setTimeout(hold, 60);
      const o = model();
      if (!o) {
        clear();
        note = "The model is gone.";
        return draw();
      }
      const hit = spotUnder(THREE, o, camera, [0, 5, 11].flatMap((r) => Array.from({ length: r ? 8 : 1 }, (_, a) => spot(e, from.on, r * Math.cos(a * Math.PI / 4), r * Math.sin(a * Math.PI / 4)))));
      if (!hit) {
        note = "That click was not on the model. Turn the view and click on " + STEPS2[step][1] + ".";
        return draw();
      }
      marks[STEPS2[step][0]] = hit.at;
      dot2(hit.world);
      note = "";
      step = step + 1 < STEPS2.length ? step + 1 : -1;
      draw();
    }, true);
    api.registerClickHandler(() => step >= 0 || performance.now() < calm2, { modes: ["edit"] });
    async function make() {
      const o = model();
      if (!o || busy) return;
      busy = true;
      step = -1;
      note = "Working\u2026";
      draw();
      try {
        await new Promise((r) => setTimeout(r, 30));
        const { eyeA, eyeB, nose } = marks, { rows, made, why } = faceRows(THREE, o, { eyes: [eyeA, eyeB], nose });
        if (rows.length) {
          hold();
          await api.setShapes(uuid, rows, { label: "Add a blink" });
          clear();
        }
        note = [made.length ? "Added: " + made.join(" and ") + ". Undo takes it off again." : "", why.blink].filter(Boolean).join(" ");
      } catch (error) {
        note = String(error?.message ?? error).replace(/^setShapes: /, "").replace(/^./, (c) => c.toUpperCase());
      }
      busy = false;
      draw();
    }
    const weightsOf = (n, v) => n === "blink" && names().includes("blinkMid") ? blinkWeights(v) : { [n]: v };
    const face = () => Object.assign({}, ...Object.entries(held).map(([k, x]) => weightsOf(k, x))), forget = () => {
      for (const n of Object.keys(held)) delete held[n];
    };
    const show = (n, v) => {
      held[n] = v;
      api.holdFace(uuid, face());
    };
    const keep = async () => {
      const ok = await api.holdFace(uuid, face(), { keep: true });
      if (ok) {
        await api.holdFace(uuid, null);
        forget();
      }
      note = ok ? "Kept for everyone." : "That was not possible: select the model, and check that nobody else is editing it.";
      draw();
    };
    function draw() {
      if (!el) return;
      el.textContent = "";
      const add = (tag, cls, text2, on) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text2) n.textContent = text2;
        if (on) n.onclick = on, n.style.gridColumn = "1 / -1";
        el.append(n);
        return n;
      };
      const text = (t) => {
        const n = add("div", "", t);
        n.style.cssText = "grid-column: 1 / -1; font-size: 12px; line-height: 1.4; margin: 4px 0";
        return n;
      };
      if (!api.setShapes || !api.holdFace) {
        text("This needs a newer version of the app.");
        return;
      }
      if (step >= 0) {
        add("div", "tbx-label", step + 1 + " of " + STEPS2.length + ": click on " + STEPS2[step][1]);
        add("button", "tbx-btn", "Stop", () => {
          clear();
          note = "";
          draw();
        });
      } else if (marks.nose) {
        add("button", "tbx-primary", "Make the blink", make).disabled = busy;
        add("button", "tbx-btn", "Click again", start).disabled = busy;
      } else add("button", "tbx-primary", "Mark a face", start).disabled = busy;
      if (note) text(note).setAttribute("role", "status");
      uuid = step < 0 && !marks.nose ? api.selectedUuids()[0] ?? uuid : uuid;
      const have = names().filter((n) => n !== "blinkMid").slice(0, 16);
      if (have.length) {
        add("div", "tbx-label", "Try a face (only you see it)");
        for (const n of have) {
          const row = add("label", "tbx-row"), t = document.createElement("span"), s = document.createElement("input");
          t.textContent = n.length > 24 ? n.slice(0, 23) + "\u2026" : n;
          Object.assign(s, { type: "range", min: "0", max: "1", step: "0.01", value: String(held[n] ?? 0) });
          s.setAttribute("aria-label", n);
          s.oninput = () => show(n, +s.value);
          row.append(t, s);
        }
        add("button", "tbx-btn", "Keep it for everyone", keep);
        add("button", "tbx-btn", "Back to the kept face", () => {
          api.holdFace(uuid, null);
          forget();
          draw();
        });
      }
      text(LIMIT).style.opacity = "0.75";
    }
    const box = api.registerToolbox({ id: "face", title: "Faces", width: 260, sidebar: false, mount(node) {
      el = node;
      draw();
      return () => {
        el = null;
        clear();
        if (uuid) api.holdFace?.(uuid, null);
      };
    } });
    api.registerMenu("Open Faces", () => api.openToolbox(box));
    api.registerObjectAction?.({ id: "face", label: "Make a face\u2026", where: "both", when: (id) => {
      let ok = false;
      api.objectsGroup().traverse((o) => {
        if (o.uuid === id) o.traverse((q) => ok ||= !!q.isSkinnedMesh || !!(q.isMesh && q !== o));
      });
      return ok;
    }, open: (id) => {
      uuid = id;
      hold();
      api.openToolbox(box);
      start();
    } });
  }
};
export {
  index_default as default
};
