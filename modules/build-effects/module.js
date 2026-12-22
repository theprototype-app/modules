// modules/build-effects/src/core.js
var STYLES = ["voxels", "pieces", "hologram"];
var MOTIONS = ["fly in", "rain down", "rise", "swirl", "layers", "pile", "grow"];
var DIRECTIONS = ["build", "break apart"];
var ORDERS = ["bottom up", "top down", "from the middle", "left to right", "random", "all at once"];
var EASINGS = ["soft landing", "smooth", "snap", "bounce", "even"];
var DEFAULTS = {
  style: "voxels",
  motion: "fly in",
  direction: "build",
  order: "bottom up",
  seconds: 3,
  easing: "soft landing",
  size: 0.12,
  cubes: 2e3,
  seed: 1,
  hideFirst: false
};
var HARD_CAP = 6e3;
var SMALL_DEVICE_CAP = 1500;
var NODE_CAP = 8e3;
var TRIANGLE_CAP = 6e4;
var PIECE_CAP = 300;
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
var smooth = (v) => v * v * (3 - 2 * v);
var lerp = (a, b, t) => a + (b - a) * t;
function ranged(v, lo, hi, fallback) {
  const n = typeof v === "number" || typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}
var oneOf = (list, v, fallback) => list.includes(v) ? v : fallback;
function cleanSettings(data) {
  const d = data && typeof data === "object" ? data : {};
  return {
    style: oneOf(STYLES, d.style, DEFAULTS.style),
    motion: oneOf(MOTIONS, d.motion, DEFAULTS.motion),
    direction: oneOf(DIRECTIONS, d.direction, DEFAULTS.direction),
    order: oneOf(ORDERS, d.order, DEFAULTS.order),
    seconds: ranged(d.seconds, 0.1, 60, DEFAULTS.seconds),
    easing: oneOf(EASINGS, d.easing, DEFAULTS.easing),
    size: ranged(d.size, 0.01, 5, DEFAULTS.size),
    cubes: Math.round(ranged(d.cubes, 50, HARD_CAP, DEFAULTS.cubes)),
    seed: Math.round(ranged(d.seed, 0, 1e6, DEFAULTS.seed)),
    hideFirst: d.hideFirst === true
  };
}
function cubeCap(wanted, targets, small) {
  return Math.max(50, Math.min(wanted, HARD_CAP, small ? SMALL_DEVICE_CAP : HARD_CAP, Math.floor(NODE_CAP / Math.max(1, targets))));
}
function hash01(seed, i, k) {
  let h = Math.imul(seed ^ 2654435769, 2246822507) ^ Math.imul(i + 1, 3266489909) ^ Math.imul(k + 1, 668265263);
  h = Math.imul(h ^ h >>> 15, 739982445);
  h = Math.imul(h ^ h >>> 12, 695872825);
  return ((h ^ h >>> 15) >>> 0) / 4294967296;
}
function secondsSince(now, stamp) {
  let d = now - stamp;
  if (d < -43200) d += 86400;
  else if (d > 43200) d -= 86400;
  return Math.round(d * 1e4) / 1e4;
}
function ease(name, u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  switch (name) {
    case "smooth":
      return smooth(u);
    case "snap": {
      const v = u - 1;
      return 1 + 2.4 * v * v * v + 1.4 * v * v;
    }
    case "bounce": {
      let v = u;
      if (v < 1 / 2.75) return 7.5625 * v * v;
      if (v < 2 / 2.75) return 7.5625 * (v -= 1.5 / 2.75) * v + 0.75;
      if (v < 2.5 / 2.75) return 7.5625 * (v -= 2.25 / 2.75) * v + 0.9375;
      return 7.5625 * (v -= 2.625 / 2.75) * v + 0.984375;
    }
    case "even":
      return u;
    default: {
      const v = 1 - u;
      return 1 - v * v * v;
    }
  }
}
var handover = (seconds) => Math.min(0.2, Math.max(0.05, 0.35 / seconds));
function builtAt(elapsed, s) {
  const t = clamp01(elapsed / s.seconds);
  return s.direction === "build" ? t : 1 - t;
}
function voxelPhase(built, seconds) {
  const h = handover(seconds);
  const at = 1 - h;
  return built < at ? { move: built / at, settle: 0, real: false } : { move: 1, settle: clamp01((built - at) / h), real: true };
}
var partShare = (order, n) => order === "all at once" ? 1 : Math.min(1, Math.max(0.2, 1.6 / Math.max(1, n)));
var cubeShare = (order) => order === "all at once" ? 1 : 0.4;
var unitProgress = (move, rank, share) => clamp01((move - rank * (1 - share)) / share);
function ranksOf(order, at, seed, jitter = 0.08) {
  const n = at.count;
  const out = new Float32Array(n);
  if (order === "all at once") return out;
  let lo = Infinity;
  let hi = -Infinity;
  let top = 0;
  for (let i = 0; i < n; i++) if (at.h[i] > top) top = at.h[i];
  for (let i = 0; i < n; i++) {
    const v = order === "random" ? hash01(seed, i, 9) : order === "top down" ? -at.h[i] : order === "from the middle" ? Math.hypot(at.a[i], at.b[i], at.h[i] - top / 2) : order === "left to right" ? at.a[i] : at.h[i];
    out[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo;
  for (let i = 0; i < n; i++) {
    const v = span > 1e-6 ? (out[i] - lo) / span : 0;
    out[i] = order === "random" ? v : v * (1 - jitter) + hash01(seed, i, 8) * jitter;
  }
  return out;
}
function moveUnit(o, motion, easing, u, move, a, b, h, env, r1, r2, r3, r4) {
  o.a = a;
  o.b = b;
  o.h = h;
  o.angle = 0;
  if (u >= 1) {
    o.s = 1;
    return o;
  }
  const e = ease(easing, u);
  const f = 1 - e;
  o.s = smooth(clamp01(u / 0.2));
  const turn = r1 * Math.PI * 2;
  switch (motion) {
    case "rain down":
      o.h += f * (env.tall * 0.8 + env.r * 1.2) * (1 + 0.6 * r2);
      o.a += f * Math.cos(turn) * env.r * 0.12;
      o.b += f * Math.sin(turn) * env.r * 0.12;
      o.angle = f * (1 + 2 * r3);
      break;
    case "rise":
      o.h -= f * (h + env.unit);
      o.a += f * Math.cos(turn) * env.r * 0.5 * r2;
      o.b += f * Math.sin(turn) * env.r * 0.5 * r2;
      o.angle = f * (0.5 + 1.5 * r3);
      break;
    case "swirl": {
      const by = f * (2.4 + 1.2 * r2);
      const c = Math.cos(by);
      const s = Math.sin(by);
      const wide = 1 + f * (0.9 + 0.6 * r3);
      const out = f * env.r * 0.5;
      o.a = (a * c - b * s) * wide + Math.cos(turn) * out;
      o.b = (a * s + b * c) * wide + Math.sin(turn) * out;
      o.h += f * env.tall * 0.4 * (r4 - 0.2);
      o.angle = by;
      break;
    }
    case "layers": {
      const side = Math.floor(h / Math.max(1e-6, env.unit) + 0.5) * 2.39996;
      o.a += f * Math.cos(side) * env.r * 1.6;
      o.b += f * Math.sin(side) * env.r * 1.6;
      break;
    }
    case "pile": {
      const far = env.r * (0.7 + 0.9 * Math.sqrt(r2));
      const pa = a * 0.4 + Math.cos(turn) * far;
      const pb = b * 0.4 + Math.sin(turn) * far;
      o.a = lerp(pa, a, e);
      o.b = lerp(pb, b, e);
      o.h = lerp(env.unit / 2, h, e) + 4 * clamp01(e) * (1 - clamp01(e)) * (env.tall * 0.3 + env.r * 0.4) * (0.6 + 0.8 * r3);
      o.angle = f * (2 + 4 * r4);
      o.s = smooth(clamp01(move / 0.1));
      break;
    }
    case "grow":
      o.s = e;
      break;
    default: {
      const up = r2 * 1.5 - 0.4;
      const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, up * up)));
      const far = env.r * (1.2 + 1.4 * r3);
      const curve = Math.sin(Math.PI * clamp01(e)) * far * 0.25;
      o.a += f * Math.cos(turn) * flat * far - Math.sin(turn) * curve;
      o.b += f * Math.sin(turn) * flat * far + Math.cos(turn) * curve;
      o.h += f * up * far;
      o.angle = f * (2 + 4 * r4);
    }
  }
  return o;
}
var settleSize = (settle, r) => 1 - smooth(clamp01((settle - 0.4 * r) / 0.6));
function frameOf(up) {
  const U = up;
  const seedAxis = Math.abs(U[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const d = seedAxis[0] * U[0] + seedAxis[1] * U[1] + seedAxis[2] * U[2];
  const A = [seedAxis[0] - U[0] * d, seedAxis[1] - U[1] * d, seedAxis[2] - U[2] * d];
  const l = Math.hypot(A[0], A[1], A[2]) || 1;
  A[0] /= l;
  A[1] /= l;
  A[2] /= l;
  const B = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
  return { A, B, U };
}
function layOut(xyz, n, up, unit) {
  const { A, B, U } = frameOf(up);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  const h = new Float32Array(n);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const x = xyz[i * 3];
    const y = xyz[i * 3 + 1];
    const z = xyz[i * 3 + 2];
    const v = [x * A[0] + y * A[1] + z * A[2], x * B[0] + y * B[1] + z * B[2], x * U[0] + y * U[1] + z * U[2]];
    a[i] = v[0];
    b[i] = v[1];
    h[i] = v[2];
    for (let k = 0; k < 3; k++) {
      if (v[k] < lo[k]) lo[k] = v[k];
      if (v[k] > hi[k]) hi[k] = v[k];
    }
  }
  if (!n) return { a, b, h, count: 0, origin: [0, 0, 0], env: { r: 1, tall: 1, unit }, A, B, U };
  const ma = (lo[0] + hi[0]) / 2;
  const mb = (lo[1] + hi[1]) / 2;
  const mh = lo[2];
  for (let i = 0; i < n; i++) {
    a[i] -= ma;
    b[i] -= mb;
    h[i] -= mh;
  }
  const r = Math.max(unit, 0.5 * Math.hypot(hi[0] - lo[0] + unit, hi[1] - lo[1] + unit, hi[2] - lo[2] + unit));
  const origin = [0, 1, 2].map((k) => A[k] * ma + B[k] * mb + U[k] * mh);
  return { a, b, h, count: n, origin, env: { r, tall: hi[2] - lo[2] + unit, unit }, A, B, U };
}
var YIELD_EVERY = 400;
function* voxelize(src, opts) {
  const cap = Math.max(1, opts.cap);
  const stride = Math.max(1, Math.ceil(src.count / (opts.triangles ?? TRIANGLE_CAP)));
  const t = new Float64Array(9);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let area = 0;
  let read = 0;
  for (let i = 0; i < src.count; i += stride) {
    if (++read % (YIELD_EVERY * 4) === 0) yield;
    if (!src.tri(i, t)) continue;
    const s = areaOf(t);
    if (!Number.isFinite(s)) continue;
    area += s;
    for (let k = 0; k < 9; k++) {
      if (t[k] < lo[k % 3]) lo[k % 3] = t[k];
      if (t[k] > hi[k % 3]) hi[k % 3] = t[k];
    }
  }
  const none = { count: 0, cell: opts.size, centers: new Float32Array(0), colors: new Float32Array(0), read, tries: 0 };
  if (!(hi[0] >= lo[0])) return none;
  area *= stride;
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-4);
  let cell = Math.max(opts.size, span / 400, Math.sqrt(area / cap));
  for (let tries = 1; tries <= 40; tries++) {
    const got = yield* fill(src, t, lo, hi, cell, cap, stride);
    if (got) return { ...got, cell, read, tries };
    cell *= 1.12;
  }
  return none;
}
function areaOf(t) {
  const ux = t[3] - t[0];
  const uy = t[4] - t[1];
  const uz = t[5] - t[2];
  const vx = t[6] - t[0];
  const vy = t[7] - t[1];
  const vz = t[8] - t[2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
function* fill(src, t, lo, hi, cell, cap, stride) {
  const n = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / cell + 1e-6) + 1);
  const org = [0, 1, 2].map((k) => (lo[k] + hi[k] - n[k] * cell) / 2);
  const at = /* @__PURE__ */ new Map();
  const keys = [];
  const sum = [];
  const rgb = [0, 0, 0];
  const step = cell * 0.5;
  let work = 0;
  for (let i = 0; i < src.count; i += stride) {
    if (++work >= YIELD_EVERY) {
      work = 0;
      yield;
    }
    if (!src.tri(i, t)) continue;
    const e01 = Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
    const e12 = Math.hypot(t[6] - t[3], t[7] - t[4], t[8] - t[5]);
    const e20 = Math.hypot(t[0] - t[6], t[1] - t[7], t[2] - t[8]);
    if (!Number.isFinite(e01 + e12 + e20)) continue;
    const c = e01 >= e12 && e01 >= e20 ? 2 : e12 >= e20 ? 0 : 1;
    const p = (c + 1) % 3;
    const q = (c + 2) % 3;
    const len = [e01, e12, e20];
    const nu = Math.min(1024, Math.max(1, Math.ceil(len[c] / step)));
    const nv = Math.min(1024, Math.max(1, Math.ceil(len[q] / step)));
    const w = [0, 0, 0];
    for (let iu = 0; iu <= nu; iu++) {
      const u = iu / nu;
      const left = Math.max(1, Math.ceil(nv * (1 - u)));
      for (let iv = 0; iv <= left; iv++) {
        const v = iv / left * (1 - u);
        w[c] = 1 - u - v;
        w[p] = u;
        w[q] = v;
        let ix = Math.floor((t[0] * w[0] + t[3] * w[1] + t[6] * w[2] - org[0]) / cell);
        let iy = Math.floor((t[1] * w[0] + t[4] * w[1] + t[7] * w[2] - org[1]) / cell);
        let iz = Math.floor((t[2] * w[0] + t[5] * w[1] + t[8] * w[2] - org[2]) / cell);
        ix = ix < 0 ? 0 : ix >= n[0] ? n[0] - 1 : ix;
        iy = iy < 0 ? 0 : iy >= n[1] ? n[1] - 1 : iy;
        iz = iz < 0 ? 0 : iz >= n[2] ? n[2] - 1 : iz;
        if (!src.colour(i, w[0], w[1], w[2], rgb)) continue;
        const key = ix + n[0] * (iy + n[1] * iz);
        let slot = at.get(key);
        if (slot === void 0) {
          if (keys.length >= cap) return null;
          slot = keys.length;
          at.set(key, slot);
          keys.push(key);
          sum.push(0, 0, 0, 0);
        }
        sum[slot * 4] += rgb[0];
        sum[slot * 4 + 1] += rgb[1];
        sum[slot * 4 + 2] += rgb[2];
        sum[slot * 4 + 3]++;
      }
      work += left / 32;
    }
  }
  const sorted = keys.map((key, slot) => ({ key, slot })).sort((x, y) => x.key - y.key);
  const centers = new Float32Array(sorted.length * 3);
  const colors = new Float32Array(sorted.length * 3);
  sorted.forEach(({ key, slot }, i) => {
    const ix = key % n[0];
    const rest = (key - ix) / n[0];
    const iy = rest % n[1];
    const iz = (rest - iy) / n[1];
    centers[i * 3] = org[0] + (ix + 0.5) * cell;
    centers[i * 3 + 1] = org[1] + (iy + 0.5) * cell;
    centers[i * 3 + 2] = org[2] + (iz + 0.5) * cell;
    for (let k = 0; k < 3; k++) colors[i * 3 + k] = sum[slot * 4 + k] / sum[slot * 4 + 3];
  });
  return { count: sorted.length, centers, colors };
}
function advance(job, ms, now) {
  const until = now() + ms;
  while (!job.done) {
    const r = job.steps.next();
    if (r.done) {
      job.done = true;
      job.value = r.value;
    } else if (now() >= until) break;
  }
  return job.done;
}
var unionBox = (boxes) => boxes.reduce((a, b) => a.map((v, i) => i < 3 ? Math.min(v, b[i]) : Math.max(v, b[i])));
var sizeOf = (b) => b[3] - b[0] + (b[4] - b[1]) + (b[5] - b[2]);
var cm = (v) => Math.round(v * 100);
function openGroups(roots, cap) {
  const out = [...roots];
  const shut = out.filter((n) => n.children?.length);
  while (shut.length) {
    let at = 0;
    for (let i = 1; i < shut.length; i++) if (sizeOf(shut[i].box) > sizeOf(shut[at].box)) at = i;
    const [node] = shut.splice(at, 1);
    const kids = node.children ?? [];
    if (out.length - 1 + kids.length > cap) continue;
    out.splice(out.indexOf(node), 1, ...kids);
    shut.push(...kids.filter((k) => k.children?.length));
  }
  return out;
}
function planParts(roots, cap = PIECE_CAP) {
  if (!roots.length) return [];
  const nodes = openGroups(roots, cap);
  const keyed = nodes.map((node) => ({ node, k: [1, 0, 2].map((i) => cm(node.box[i] + node.box[i + 3])) }));
  keyed.sort((x, y) => x.k[0] - y.k[0] || x.k[1] - y.k[1] || x.k[2] - y.k[2] || (x.node.id < y.node.id ? -1 : 1));
  const per = Math.ceil(nodes.length / cap);
  const out = [];
  for (let i = 0; i < keyed.length; i += per) {
    const parts = keyed.slice(i, i + per).map((k) => k.node);
    out.push({ parts, box: unionBox(parts.map((p) => p.box)) });
  }
  return out;
}
function evenRanks(ranks) {
  const n = ranks.length;
  const order = [...ranks.keys()].sort((x, y) => ranks[x] - ranks[y] || x - y);
  const out = new Float32Array(n);
  if (n > 1 && order.some((i) => ranks[i] !== ranks[0])) order.forEach((i, k) => out[i] = k / (n - 1));
  return out;
}
var MIX_KEYS = Object.keys(DEFAULTS);
var READY_MIXES = {
  "Voxel storm": { ...DEFAULTS, motion: "swirl", order: "random", seconds: 4 },
  "Brick by brick": { ...DEFAULTS, motion: "layers", order: "bottom up", seconds: 5, size: 0.2 },
  "Out of the rubble": { ...DEFAULTS, motion: "pile", easing: "smooth", order: "random", seconds: 4 },
  Crumble: { ...DEFAULTS, motion: "pile", direction: "break apart", order: "bottom up", easing: "smooth", seconds: 2.5 },
  "Drop in": { ...DEFAULTS, style: "pieces", motion: "rain down", easing: "bounce", seconds: 4 },
  Blueprint: { ...DEFAULTS, style: "hologram", seconds: 5, easing: "even" }
};
var mixOf = (data) => cleanSettings(data);
function cleanMixes(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [name, mix] of Object.entries(raw).slice(0, 50)) {
    const key = String(name).trim().slice(0, 40);
    if (key && key !== "__proto__") out[key] = cleanSettings(mix);
  }
  return out;
}

// modules/build-effects/src/stage.js
var isDrawable = (o) => !!(o?.isMesh || o?.isLine || o?.isPoints || o?.isSprite);
function createStage(api) {
  let poses = [];
  let roots = [];
  const undo = [];
  let depth = 0;
  let calls = 0;
  let scene = null;
  let prevBefore = null;
  let prevAfter = null;
  let dead = false;
  const take = (o) => {
    undo.push({ o, mask: o.layers.mask, visible: o.visible, m: null });
    return undo[undo.length - 1];
  };
  function putOn() {
    for (const root of roots) {
      if (!root.visible) continue;
      take(root);
      root.visible = false;
    }
    for (const { object, matrix } of poses) {
      if (!object.visible) continue;
      const row = take(object);
      if (matrix) {
        row.m = object.matrixWorld.elements.slice();
        for (let i = 0; i < 16; i++) object.matrixWorld.elements[i] = matrix[i];
      } else {
        object.layers.mask = 0;
        if (!object.children.length) object.visible = false;
      }
    }
  }
  function takeOff() {
    for (let i = undo.length - 1; i >= 0; i--) {
      const { o, mask, visible, m } = undo[i];
      o.layers.mask = mask;
      o.visible = visible;
      if (m) for (let k = 0; k < 16; k++) o.matrixWorld.elements[k] = m[k];
    }
    undo.length = 0;
  }
  function closeOpen() {
    if (!undo.length && !depth) return;
    depth = 0;
    takeOff();
  }
  function before(...args) {
    if (!dead && depth++ === 0 && (poses.length || roots.length) && ++calls < 400) {
      takeOff();
      putOn();
      queueMicrotask(closeOpen);
    }
    prevBefore?.apply(this, args);
  }
  function after(...args) {
    prevAfter?.apply(this, args);
    if (dead) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) takeOff();
  }
  function hook() {
    const now = api.scene?.();
    if (!now || now === scene) return;
    unhook();
    scene = now;
    prevBefore = scene.onBeforeRender;
    prevAfter = scene.onAfterRender;
    scene.onBeforeRender = before;
    scene.onAfterRender = after;
  }
  function unhook() {
    if (!scene) return;
    if (scene.onBeforeRender === before) scene.onBeforeRender = prevBefore;
    if (scene.onAfterRender === after) scene.onAfterRender = prevAfter;
    scene = null;
  }
  return {
    /** this frame's wishes; with none the hook does nothing @param {Pose[]} nextPoses @param {any[]} nextRoots */
    frame(nextPoses, nextRoots) {
      closeOpen();
      calls = 0;
      poses = nextPoses;
      roots = nextRoots;
      if (poses.length || roots.length) hook();
    },
    dispose() {
      closeOpen();
      poses = [];
      roots = [];
      dead = true;
      unhook();
    },
    /** for the tests */
    counts: () => ({ poses: poses.length, roots: roots.length, open: undo.length })
  };
}

// modules/build-effects/src/surface.js
var TEXTURE_SIZE = 256;
var GREY = [0.6, 0.6, 0.62];
var linear = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
var pixelCache = /* @__PURE__ */ new WeakMap();
function readTexture(texture) {
  const image = texture?.image;
  if (!image || typeof image !== "object") return null;
  if (pixelCache.has(image)) return pixelCache.get(image);
  let out = null;
  try {
    const w = image.naturalWidth || image.videoWidth || image.width || 0;
    const h = image.naturalHeight || image.videoHeight || image.height || 0;
    if (!w || !h) return null;
    if (image.data) {
      if (!texture.isCompressedTexture && image.data.length === w * h * 4) {
        const scale = image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray ? 1 / 255 : image.data instanceof Float32Array ? 1 : 0;
        if (scale) out = { w, h, data: image.data, scale };
      }
    } else if (!texture.isCompressedTexture) {
      const k = Math.min(1, TEXTURE_SIZE / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * k));
      const ch = Math.max(1, Math.round(h * k));
      const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(cw, ch) : document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const pen = (
        /** @type {any} */
        canvas.getContext("2d", { willReadFrequently: true })
      );
      pen.drawImage(image, 0, 0, cw, ch);
      out = { w: cw, h: ch, data: pen.getImageData(0, 0, cw, ch).data, scale: 1 / 255 };
    }
  } catch {
    out = null;
  }
  pixelCache.set(image, out);
  return out;
}
function wrap(v, mode) {
  if (mode === 1e3) return v - Math.floor(v);
  if (mode === 1002) {
    const w = Math.abs(v % 2);
    return w > 1 ? 2 - w : w;
  }
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function paintOf(material) {
  const m = material ?? {};
  const base = m.color?.isColor ? [m.color.r, m.color.g, m.color.b] : [...GREY];
  const k = m.emissive?.isColor && !m.emissiveMap ? m.emissiveIntensity ?? 1 : 0;
  const glow = k ? [m.emissive.r * k, m.emissive.g * k, m.emissive.b * k] : null;
  const map = m.map?.isTexture ? m.map : null;
  const pixels = map ? readTexture(map) : null;
  if (map && pixels && map.matrixAutoUpdate) map.updateMatrix();
  return {
    base,
    glow,
    map: pixels ? map : null,
    pixels,
    srgb: map?.colorSpace === "srgb",
    uv: map?.channel ? "uv" + map.channel : "uv",
    vertex: !!m.vertexColors,
    cut: m.alphaTest > 0 ? m.alphaTest : m.transparent ? 0.05 : 0,
    drawn: m.visible !== false && !(m.transparent && m.opacity < 0.03)
  };
}
function drawablesOf(root) {
  const out = [];
  const walk = (o) => {
    if (!o.visible) return;
    if (isDrawable(o)) out.push(o);
    for (const child of o.children) walk(child);
  };
  if (root) walk(root);
  return out;
}
function hasLight(root) {
  let found = false;
  root?.traverse?.((o) => {
    if (o.isLight) found = true;
  });
  return found;
}
function trianglesOf(THREE, root, toLocal) {
  const parts = [];
  let total = 0;
  let rough = 0;
  let metal = 0;
  let seen = 0;
  let shadow = false;
  const instance = new THREE.Matrix4();
  for (const mesh of drawablesOf(root)) {
    const position = mesh.isMesh ? mesh.geometry?.attributes?.position : null;
    if (!position) continue;
    const index = mesh.geometry.index;
    const range = mesh.geometry.drawRange ?? { start: 0, count: Infinity };
    const corners = Math.min(index ? index.count : position.count, range.start + range.count) - range.start;
    const each = Math.floor(corners / 3);
    if (each < 1) continue;
    const copies = mesh.isInstancedMesh ? mesh.count : 1;
    if (!copies) continue;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of materials.slice(0, 8)) {
      rough += m?.roughness ?? 0.7;
      metal += m?.metalness ?? 0;
      seen++;
    }
    shadow = shadow || !!mesh.castShadow;
    parts.push({
      mesh,
      position,
      index,
      start: range.start,
      each,
      copies,
      from: total,
      to: total + each * copies,
      world: new THREE.Matrix4().multiplyMatrices(toLocal, mesh.matrixWorld),
      paints: materials.map(paintOf),
      groups: Array.isArray(mesh.material) ? mesh.geometry.groups : null,
      bends: !!(mesh.isSkinnedMesh || mesh.morphTargetInfluences?.length && mesh.geometry.morphAttributes?.position),
      colors: mesh.geometry.attributes.color ?? null,
      tint: mesh.isInstancedMesh ? mesh.instanceColor : null
    });
    total += each * copies;
  }
  let at = 0;
  const partOf = (i) => {
    if (parts[at] && i >= parts[at].from && i < parts[at].to) return parts[at];
    at = parts.findIndex((p) => i < p.to);
    return parts[at];
  };
  const corner = (p, k) => p.index ? p.index.getX(p.start + k) : p.start + k;
  const v = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  let matrixFor = "";
  let last = -1;
  let paint = null;
  let part = null;
  const ids = [0, 0, 0];
  const uvs = [0, 0, 0, 0, 0, 0];
  const tint = [1, 1, 1];
  const cols = [1, 1, 1, 1, 1, 1, 1, 1, 1];
  let uvAttr = null;
  function open(i) {
    last = i;
    part = partOf(i);
    const local = (i - part.from) % part.each;
    const copy = Math.floor((i - part.from) / part.each);
    let which = 0;
    if (part.groups) {
      const c2 = part.start + local * 3;
      const group = part.groups.find((g) => c2 >= g.start && c2 < g.start + g.count);
      if (!group) return void (paint = null);
      which = group.materialIndex ?? 0;
    }
    paint = part.paints[which] ?? null;
    if (!paint?.drawn) return void (paint = null);
    for (let k = 0; k < 3; k++) ids[k] = corner(part, local * 3 + k);
    for (let k = 0; k < 3; k++) tint[k] = part.tint ? part.tint.array[copy * 3 + k] : 1;
    uvAttr = paint.map ? part.mesh.geometry.attributes[paint.uv] ?? null : null;
    if (uvAttr)
      for (let k = 0; k < 3; k++) {
        uvs[k * 2] = uvAttr.getX(ids[k]);
        uvs[k * 2 + 1] = uvAttr.getY(ids[k]);
      }
    const c = paint.vertex ? part.colors : null;
    for (let k = 0; k < 3; k++) {
      cols[k * 3] = c ? c.getX(ids[k]) : 1;
      cols[k * 3 + 1] = c ? c.getY(ids[k]) : 1;
      cols[k * 3 + 2] = c ? c.getZ(ids[k]) : 1;
    }
  }
  return {
    count: total,
    roughness: seen ? Math.max(0.25, rough / seen) : 0.7,
    metalness: seen ? metal / seen : 0,
    shadow,
    tri(i, out) {
      const p = partOf(i);
      if (!p) return false;
      const local = (i - p.from) % p.each;
      const copy = Math.floor((i - p.from) / p.each);
      const key = p.from + "/" + copy;
      if (matrixFor !== key) {
        matrixFor = key;
        matrix.copy(p.world);
        if (p.copies > 1 || p.mesh.isInstancedMesh) {
          p.mesh.getMatrixAt(copy, instance);
          matrix.multiply(instance);
        }
      }
      for (let k = 0; k < 3; k++) {
        const id = corner(p, local * 3 + k);
        if (p.bends) p.mesh.getVertexPosition(id, v);
        else v.fromBufferAttribute(p.position, id);
        v.applyMatrix4(matrix);
        out[k * 3] = v.x;
        out[k * 3 + 1] = v.y;
        out[k * 3 + 2] = v.z;
      }
      return true;
    },
    colour(i, w0, w1, w2, out) {
      if (i !== last) open(i);
      if (!paint) return false;
      for (let k = 0; k < 3; k++) out[k] = paint.base[k] * tint[k] * (cols[k] * w0 + cols[3 + k] * w1 + cols[6 + k] * w2);
      if (uvAttr) {
        const px = paint.pixels;
        const e = paint.map.matrix.elements;
        const u0 = uvs[0] * w0 + uvs[2] * w1 + uvs[4] * w2;
        const v0 = uvs[1] * w0 + uvs[3] * w1 + uvs[5] * w2;
        const u = wrap(e[0] * u0 + e[3] * v0 + e[6], paint.map.wrapS);
        let y = wrap(e[1] * u0 + e[4] * v0 + e[7], paint.map.wrapT);
        if (paint.map.flipY) y = 1 - y;
        const at4 = (Math.min(px.h - 1, Math.floor(y * px.h)) * px.w + Math.min(px.w - 1, Math.floor(u * px.w))) * 4;
        if (paint.cut && px.data[at4 + 3] * px.scale < paint.cut) return false;
        for (let k = 0; k < 3; k++) {
          const c = px.data[at4 + k] * px.scale;
          out[k] *= paint.srgb ? linear(c) : c;
        }
      }
      if (paint.glow) for (let k = 0; k < 3; k++) out[k] = Math.min(1, out[k] + paint.glow[k]);
      return true;
    }
  };
}
function signatureOf(root) {
  const out = [];
  const round = (v) => Math.round(v * 1e3);
  const s = root.matrixWorld.elements;
  out.push(round(Math.hypot(s[0], s[1], s[2])), round(Math.hypot(s[4], s[5], s[6])), round(Math.hypot(s[8], s[9], s[10])));
  for (const o of drawablesOf(root)) {
    const g = o.geometry;
    out.push(o.uuid.slice(0, 8), g?.uuid?.slice(0, 8), g?.attributes?.position?.version, g?.index?.count, o.isInstancedMesh ? o.count : 0);
    if (o !== root) out.push(...o.matrix.elements.slice(0, 15).map(round));
    for (const m of Array.isArray(o.material) ? o.material : [o.material])
      out.push(m?.uuid?.slice(0, 8), m?.color?.getHex?.(), m?.emissive?.getHex?.(), m?.map?.uuid?.slice(0, 8), m?.map?.version, m?.map?.image?.width ?? 0);
  }
  return out.join(",");
}

// modules/build-effects/src/views.js
function frameMatrix(THREE, object, out) {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  object.matrixWorld.decompose(p, q, new THREE.Vector3());
  return out.compose(p, q, new THREE.Vector3(1, 1, 1));
}
function localUp(THREE, frame) {
  const e = frame.elements;
  const up = new THREE.Vector3(e[1], e[5], e[9]);
  for (const k of ["x", "y", "z"]) up[k] = Math.round(up[k] * 100) / 100;
  return up.normalize().toArray();
}
function hideAll(object) {
  const draws = drawablesOf(object);
  return { poses: draws.map((o) => ({ object: o, matrix: null })), roots: hasLight(object) ? [] : [object] };
}
var NOTHING = { poses: [], roots: [] };
function voxelView(THREE, parent, object, s, cloud, calm) {
  const frame = frameMatrix(THREE, object, new THREE.Matrix4());
  const n = cloud.count;
  const plan = layOut(cloud.centers, n, localUp(THREE, frame), cloud.cell);
  const { a, b, h, env, A, B, U, origin } = plan;
  const layered = s.motion === "layers" && s.order !== "random";
  const ranks = ranksOf(s.order, plan, s.seed, layered ? 0 : 0.08);
  const rnd = new Float32Array(n * 4);
  const axes = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) rnd[i * 4 + k] = hash01(s.seed, i, k);
    const z = hash01(s.seed, i, 5) * 2 - 1;
    const t = hash01(s.seed, i, 6) * Math.PI * 2;
    const w = Math.sqrt(1 - z * z);
    axes.set([w * Math.cos(t), z, w * Math.sin(t)], i * 3);
  }
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ roughness: cloud.roughness, metalness: cloud.metalness, transparent: calm });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n));
  mesh.name = "build-effects-cubes";
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.castShadow = cloud.shadow && !calm;
  mesh.receiveShadow = true;
  mesh.raycast = () => {
  };
  const color = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const k = 0.93 + 0.14 * hash01(s.seed, i, 7);
    mesh.setColorAt(i, color.setRGB(cloud.colors[i * 3] * k, cloud.colors[i * 3 + 1] * k, cloud.colors[i * 3 + 2] * k));
  }
  mesh.visible = false;
  parent.add(mesh);
  const share = cubeShare(s.order);
  const o = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
  let drawnAt = -1;
  function place(built) {
    const phase = voxelPhase(built, s.seconds);
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < n; i++) {
      const u = calm ? 1 : unitProgress(phase.move, ranks[i], share);
      moveUnit(o, s.motion, s.easing, u, phase.move, a[i], b[i], h[i], env, rnd[i * 4], rnd[i * 4 + 1], rnd[i * 4 + 2], rnd[i * 4 + 3]);
      let size = o.s;
      if (phase.settle > 0 && !calm) size *= settleSize(phase.settle, rnd[i * 4]);
      size *= cloud.cell * (u < 1 ? 0.94 : 1);
      const x = origin[0] + A[0] * o.a + B[0] * o.b + U[0] * o.h;
      const y = origin[1] + A[1] * o.a + B[1] * o.b + U[1] * o.h;
      const z = origin[2] + A[2] * o.a + B[2] * o.b + U[2] * o.h;
      const at = i * 16;
      if (o.angle) {
        const ax = axes[i * 3];
        const ay = axes[i * 3 + 1];
        const az = axes[i * 3 + 2];
        const c = Math.cos(o.angle);
        const sn = Math.sin(o.angle);
        const t = 1 - c;
        m[at] = (t * ax * ax + c) * size;
        m[at + 1] = (t * ax * ay + sn * az) * size;
        m[at + 2] = (t * ax * az - sn * ay) * size;
        m[at + 4] = (t * ax * ay - sn * az) * size;
        m[at + 5] = (t * ay * ay + c) * size;
        m[at + 6] = (t * ay * az + sn * ax) * size;
        m[at + 8] = (t * ax * az + sn * ay) * size;
        m[at + 9] = (t * ay * az - sn * ax) * size;
        m[at + 10] = (t * az * az + c) * size;
      } else {
        m[at] = m[at + 5] = m[at + 10] = size;
        m[at + 1] = m[at + 2] = m[at + 4] = m[at + 6] = m[at + 8] = m[at + 9] = 0;
      }
      m[at + 3] = m[at + 7] = m[at + 11] = 0;
      m[at + 12] = x;
      m[at + 13] = y;
      m[at + 14] = z;
      m[at + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    cubes: n,
    calls: 1,
    show(built) {
      const phase = voxelPhase(built, s.seconds);
      if (!n) return built >= 0.5 ? NOTHING : hideAll(object);
      mesh.visible = true;
      frameMatrix(THREE, object, mesh.matrix);
      mesh.matrixWorldNeedsUpdate = true;
      if (calm) {
        if (drawnAt < 0) place(0);
        material.opacity = phase.real ? 1 - phase.settle : phase.move;
      } else if (drawnAt !== built) place(built);
      drawnAt = built;
      return phase.real ? NOTHING : hideAll(object);
    },
    dispose() {
      parent.remove(mesh);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
function partTree(THREE, object, toLocal) {
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const ownBox = (o) => {
    const g = o.geometry;
    if (!g?.attributes?.position) return null;
    let box = o.boundingBox ?? null;
    if (!box && (o.isInstancedMesh || o.isSkinnedMesh)) {
      o.computeBoundingBox();
      box = o.boundingBox;
    }
    if (!box) {
      if (!g.boundingBox) g.computeBoundingBox();
      box = g.boundingBox;
    }
    if (!box || !Number.isFinite(box.min.x)) return null;
    m.multiplyMatrices(toLocal, o.matrixWorld);
    const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(m);
      [v.x, v.y, v.z].forEach((c, k) => {
        out[k] = Math.min(out[k], c);
        out[k + 3] = Math.max(out[k + 3], c);
      });
    }
    return out;
  };
  const walk = (o) => {
    if (!o.visible) return null;
    const kids = (
      /** @type {import('./core.js').PartNode[]} */
      o.children.map(walk).filter(Boolean)
    );
    const box = isDrawable(o) ? ownBox(o) : null;
    if (box) kids.unshift({ id: o.uuid, box, ref: o });
    if (!kids.length) return null;
    if (kids.length === 1) return kids[0];
    return { id: o.uuid, box: unionBox(kids.map((k) => k.box)), children: kids };
  };
  const tree = walk(object);
  return tree ? [tree] : [];
}
function refsOf(node, out) {
  if (node.children) for (const kid of node.children) refsOf(kid, out);
  else out.push(node.ref);
  return out;
}
function partPlan(THREE, object, s) {
  const frame = frameMatrix(THREE, object, new THREE.Matrix4());
  const parts = planParts(partTree(THREE, object, frame.clone().invert()));
  const centers = new Float32Array(parts.length * 3);
  let unit = 0;
  parts.forEach(({ box }, i) => {
    for (let k = 0; k < 3; k++) centers[i * 3 + k] = (box[k] + box[k + 3]) / 2;
    unit += Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / parts.length;
  });
  const plan = layOut(centers, parts.length, localUp(THREE, frame), Math.max(0.01, unit));
  return {
    parts: parts.map((p) => ({ box: p.box, refs: p.parts.flatMap((n) => refsOf(n, [])) })),
    plan,
    ranks: evenRanks(ranksOf(s.order, plan, s.seed, 0)),
    share: partShare(s.order, parts.length)
  };
}
function pieceView(THREE, _parent, object, s, _cloud, calm) {
  const { parts, plan, ranks, share } = partPlan(THREE, object, s);
  const { a, b, h, env, A, B, U, origin } = plan;
  const frame = new THREE.Matrix4();
  const back = new THREE.Matrix4();
  const move = new THREE.Matrix4();
  const from = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();
  const o = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
  return {
    cubes: 0,
    calls: 0,
    show(built) {
      frameMatrix(THREE, object, frame);
      back.copy(frame).invert();
      const poses = [];
      for (let i = 0; i < parts.length; i++) {
        const u = unitProgress(built, ranks[i], share);
        if (u >= 1) continue;
        const r = [0, 1, 2, 3].map((k) => hash01(s.seed, i, k));
        moveUnit(o, s.motion, s.easing, u, built, a[i], b[i], h[i], env, r[0], r[1], r[2], r[3]);
        const gone = calm ? u < 0.5 : o.s < 2e-3;
        if (calm && !gone) continue;
        if (!gone) {
          const cx = origin[0] + A[0] * a[i] + B[0] * b[i] + U[0] * h[i];
          const cy = origin[1] + A[1] * a[i] + B[1] * b[i] + U[1] * h[i];
          const cz = origin[2] + A[2] * a[i] + B[2] * b[i] + U[2] * h[i];
          quat.setFromAxisAngle(axis.set(r[0] - 0.5, r[1] - 0.5, r[2] - 0.5).normalize(), o.angle * 0.35);
          pos.set(origin[0] + A[0] * o.a + B[0] * o.b + U[0] * o.h, origin[1] + A[1] * o.a + B[1] * o.b + U[1] * o.h, origin[2] + A[2] * o.a + B[2] * o.b + U[2] * o.h);
          move.compose(pos, quat, size.setScalar(o.s)).multiply(from.makeTranslation(-cx, -cy, -cz));
          move.premultiply(frame).multiply(back);
        }
        for (const object3d of parts[i].refs)
          poses.push({ object: object3d, matrix: gone ? null : Float64Array.from(from.multiplyMatrices(move, object3d.matrixWorld).elements) });
      }
      return { poses, roots: [] };
    },
    dispose() {
    }
  };
}
function blockTexture(THREE) {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const edge = Math.min(x, y, n - 1 - x, n - 1 - y);
      const line = edge < 2 ? 1 : edge < 5 ? 0.45 : x % 16 === 0 || y % 16 === 0 ? 0.3 : 0.16;
      data.set([255, 255, 255, Math.round(line * 255)], (y * n + x) * 4);
    }
  const texture = new THREE.DataTexture(data, n, n);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
function hologramView(THREE, parent, object, s) {
  const { parts, plan, ranks, share } = partPlan(THREE, object, s);
  const { U } = plan;
  const n = parts.length;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const texture = blockTexture(THREE);
  const material = new THREE.MeshBasicMaterial({ color: 16777215, map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n * 2));
  mesh.name = "build-effects-blocks";
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.raycast = () => {
  };
  mesh.renderOrder = 5;
  const shell = new THREE.Color(3842303);
  const fill2 = new THREE.Color(10476799);
  for (let i = 0; i < n; i++) {
    mesh.setColorAt(i * 2, shell);
    mesh.setColorAt(i * 2 + 1, fill2);
  }
  parent.add(mesh);
  const up = [0, 1, 2].reduce((best, k) => Math.abs(U[k]) > Math.abs(U[best]) ? k : best, 0);
  const sign = U[up] < 0 ? -1 : 1;
  const m = new THREE.Matrix4();
  const slab = (at, box, lo, hi, pad) => {
    const size = [0, 1, 2].map((k) => Math.max(4e-3, box[k + 3] - box[k]) + pad);
    const mid = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2);
    mid[up] += sign * size[up] * ((lo + hi) / 2 - 0.5);
    size[up] *= hi - lo;
    if (hi - lo < 1e-4) size.fill(0);
    m.makeScale(size[0], size[1], size[2]).setPosition(mid[0], mid[1], mid[2]);
    mesh.setMatrixAt(at, m);
  };
  return {
    cubes: 0,
    calls: 1,
    show(built) {
      frameMatrix(THREE, object, mesh.matrix);
      mesh.matrixWorldNeedsUpdate = true;
      const poses = [];
      for (let i = 0; i < n; i++) {
        const u = unitProgress(built, ranks[i], share);
        const { box, refs } = parts[i];
        const pad = 0.01 + 0.01 * hash01(s.seed, i, 0);
        const drawn = clamp01(u / 0.2);
        const full = clamp01(ease(s.easing === "bounce" || s.easing === "snap" ? "smooth" : s.easing, clamp01((u - 0.15) / 0.6)));
        const gone = clamp01((u - 0.78) / 0.22);
        slab(i * 2, box, 0, drawn * (1 - gone), pad);
        slab(i * 2 + 1, box, 0, full * (1 - gone), pad * 0.4);
        if (u < 0.78) for (const object3d of refs) poses.push({ object: object3d, matrix: null });
      }
      mesh.instanceMatrix.needsUpdate = true;
      return { poses, roots: [] };
    },
    dispose() {
      parent.remove(mesh);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    }
  };
}
var VIEWS = { voxels: voxelView, pieces: pieceView, hologram: hologramView };

// modules/build-effects/src/when.js
var COME_BACK = 1;
var EARLY = 2;
function newest(moments) {
  let best = null;
  for (const m of moments) {
    if (!m || !Number.isFinite(m.age)) continue;
    const age = m.age > 86400 - EARLY ? 0 : m.age;
    if (!best || age < best.age) best = { stamp: m.stamp, age };
  }
  return best;
}
function stateOf(moment, s, world) {
  const m = moment && (world.since === null || moment.age <= world.since) ? moment : null;
  if (!m) {
    const wait = world.playing && world.wired && s.hideFirst && s.direction === "build";
    return { elapsed: Infinity, built: wait ? 0 : null, running: false };
  }
  const elapsed = m.age;
  if (elapsed < s.seconds) return { elapsed, built: builtAt(elapsed, s), running: true };
  const gone = s.direction === "break apart" && (world.playing || elapsed < s.seconds + COME_BACK);
  return { elapsed, built: gone ? 0 : null, running: false };
}
function winner(claims) {
  let best = null;
  for (const c of claims) {
    if (!best || c.elapsed < best.elapsed || c.elapsed === best.elapsed && best.built === null && c.built !== null) best = c;
  }
  return best;
}
function sinceCut(now, cuts) {
  let out = null;
  for (const cut of cuts) {
    if (cut === null || !Number.isFinite(cut)) continue;
    const d = Math.max(0, secondsSince(now, cut));
    if (out === null || d < out) out = d;
  }
  return out;
}

// modules/build-effects/src/runtime.js
var TYPE = "buildeffect";
var TARGET_CAP = 32;
var CALM_MS = 3;
var BUSY_MS = 8;
var EDGE_WINDOW = 1.5;
function createRuntime(api) {
  const { THREE } = api;
  const stage = createStage(api);
  const root = new THREE.Group();
  root.name = "build-effects";
  root.userData.local = true;
  let rooted = false;
  const rows2 = /* @__PURE__ */ new Map();
  const shows = /* @__PURE__ */ new Map();
  let told = {};
  let stale = true;
  let playing = false;
  let anyPlaying = false;
  let first = true;
  let playCut = null;
  let stopCut = null;
  const watched = /* @__PURE__ */ new Map();
  const stats = { sampledMs: 0, samples: 0, longestStepMs: 0, cubes: 0, showing: 0 };
  const clock = () => performance.now();
  const calmNow = () => {
    const pref = typeof document !== "undefined" ? document.documentElement?.dataset?.motion : void 0;
    if (pref === "reduce" || pref === "full") return pref === "reduce";
    return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  };
  const small = () => !!api.isVR?.() || typeof navigator !== "undefined" && /Android|iPhone|iPad|Quest|Mobile/i.test(navigator.userAgent ?? "");
  function readGraph() {
    stale = false;
    const nodes = api.flow.nodes();
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges = api.flow.edges();
    const live2 = /* @__PURE__ */ new Set();
    for (const node of nodes) {
      if (node.type !== TYPE) continue;
      live2.add(node.id);
      let row = rows2.get(node.id);
      if (!row) {
        row = { node, settings: cleanSettings(node.data), params: null, inputs: {}, seen: /* @__PURE__ */ new Set(), sources: [], byEvent: [], wired: false, driven: false, targets: [], plain: [], edge: null, high: false, running: "", preview: null, shape: "" };
        rows2.set(node.id, row);
      }
      row.node = node;
      const into = edges.filter((e) => e.target === node.id);
      const triggers = into.filter((e) => e.targetHandle === "trigger");
      row.sources = triggers.map((e) => e.source);
      row.byEvent = row.sources.map((id) => byId.get(id)).filter((n) => n?.type === "onseqevent");
      row.wired = triggers.length > 0;
      row.driven = into.some((e) => e.targetHandle === "progress");
      row.plain = [];
      let selectors = "";
      for (const edge of edges) {
        if (edge.source !== node.id) continue;
        const target = (
          /** @type {any} */
          byId.get(edge.target)
        );
        if (target?.type !== "objectselector") continue;
        selectors += target.id + JSON.stringify(target.data ?? {});
        const one = target.data?.selected;
        if (one && one !== "-None-") row.plain.push(one);
      }
      if (!selectors && node.graphId && node.graphId !== "scene") row.plain.push(node.graphId);
      if (row.shape !== selectors) row.seen.clear();
      row.shape = selectors;
    }
    for (const id of [...rows2.keys()]) if (!live2.has(id)) rows2.delete(id);
  }
  function run(inputs, params, ctx) {
    if (stale || !rows2.has(ctx.id)) readGraph();
    const row = rows2.get(ctx.id);
    if (!row) return;
    row.params = params;
    row.inputs = inputs ?? {};
    if (ctx.object?.uuid) row.seen.add(ctx.object.uuid);
    const fired = typeof ctx.fired === "function" ? ctx.fired("trigger") : null;
    if (fired && Number.isFinite(fired.stamp)) row.edge = { stamp: fired.stamp };
  }
  const find = (uuid) => api.objectsGroup()?.getObjectByProperty("uuid", uuid) ?? null;
  function objectsOf(row) {
    const out = [];
    for (const uuid of /* @__PURE__ */ new Set([...row.seen, ...row.plain])) {
      if (out.length >= TARGET_CAP) break;
      const object = find(uuid);
      if (!object) {
        row.seen.delete(uuid);
        continue;
      }
      if (row.seen.has(uuid) || object.userData?.physics?.mode === "dynamic") out.push(object);
    }
    return out;
  }
  function momentOf(row, now) {
    const moments = [];
    for (const id of row.sources) {
      const at = api.flow.triggerStamp(id);
      if (at) moments.push(at);
    }
    const high = Number(row.inputs.trigger) > 0.5;
    if (high && !row.high) {
      const known = newest(moments);
      if (!known || known.age > EDGE_WINDOW) row.edge = { stamp: now };
    }
    row.high = high;
    const edge = row.edge?.stamp ?? told[row.node.id];
    if (row.wired && Number.isFinite(edge)) moments.push({ stamp: edge, age: Math.max(0, secondsSince(now, edge)) });
    return newest(moments);
  }
  function previewMoment(row) {
    if (!row.byEvent.length) return void 0;
    const seq = api.timeline?.previewEvents?.();
    if (!seq) return void 0;
    const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
    const found = [];
    for (const { data } of row.byEvent) {
      if (data?.sequence && data.sequence !== seq.id && !same(data.sequence, seq.name)) continue;
      for (const e of seq.events ?? []) if (!data?.event || same(data.event, e.name)) found.push({ stamp: -1, age: e.ago });
    }
    return newest(found);
  }
  function showOf(uuid) {
    let show = shows.get(uuid);
    if (!show) shows.set(uuid, show = { sig: "", checked: -Infinity, reads: 0, job: null, cloud: null, view: null, viewKey: "" });
    return show;
  }
  function prepare(object, s, targets, fresh) {
    const show = showOf(object.uuid);
    const t = clock();
    if (show.job || !fresh && t - show.checked < 1500 * 2 ** Math.min(4, show.reads)) return show;
    show.checked = t;
    const cap = cubeCap(s.cubes, targets, small());
    object.updateWorldMatrix(true, true);
    const sig = [s.size, cap, signatureOf(object)].join("|");
    if (sig === show.sig) return show;
    show.sig = sig;
    show.reads++;
    const src = trianglesOf(THREE, object, frameMatrix(THREE, object, new THREE.Matrix4()).invert());
    show.job = { steps: voxelize(src, { size: s.size, cap }), done: false, value: null, ms: 0, src };
    return show;
  }
  function work(show, ms) {
    const job = show.job;
    if (!job) return;
    const t = clock();
    let failed = false;
    try {
      advance(job, ms, clock);
    } catch (error) {
      console.warn("build-effects: could not read an object", error);
      failed = true;
      job.value = { count: 0, cell: 1, centers: new Float32Array(0), colors: new Float32Array(0), read: 0, tries: 0 };
    }
    const spent = clock() - t;
    job.ms += spent;
    stats.longestStepMs = Math.max(stats.longestStepMs, spent);
    if (!job.done && !failed) return;
    show.cloud = { ...job.value, roughness: job.src.roughness, metalness: job.src.metalness, shadow: job.src.shadow };
    show.job = null;
    stats.sampledMs = job.ms;
    stats.samples++;
  }
  function dropView(show) {
    show.view?.dispose();
    show.view = null;
    show.viewKey = "";
  }
  function world() {
    const now = api.now();
    const mine = !!api.isPlaying?.();
    let others = false;
    let began = false;
    const t = clock();
    for (const p of api.players?.() ?? []) {
      if (p.me) continue;
      const was = watched.get(p.id);
      if (p.playing) others = true;
      if (p.playing && was && !was.playing && t - was.since > 4e3) began = true;
      watched.set(p.id, { since: was?.since ?? t, playing: !!p.playing });
    }
    const any = mine || others;
    if (!first) {
      if (any && !anyPlaying && (mine ? !others : began)) playCut = now - 0.5;
      if (!any && anyPlaying) playCut = null;
      if (!mine && playing) stopCut = now;
      if (mine && !playing) stopCut = null;
    }
    first = false;
    playing = mine;
    anyPlaying = any;
    const round = api.game?.roundCutoff?.();
    const roundCut = Number.isFinite(round) && round ? round % 864e5 / 1e3 : null;
    return { now, playing: mine, since: sinceCut(now, [playCut, stopCut, roundCut]) };
  }
  function frame() {
    if (stale) readGraph();
    if (!rows2.size) {
      if (shows.size) clear();
      return;
    }
    const w = world();
    const claims = /* @__PURE__ */ new Map();
    const objects = /* @__PURE__ */ new Map();
    for (const row of rows2.values()) {
      const s = row.settings = cleanSettings(row.params ? { ...row.node.data, ...row.params } : row.node.data);
      const list = objectsOf(row);
      let state;
      if (row.preview !== null) {
        const elapsed = (clock() - row.preview) / 1e3;
        state = stateOf({ age: elapsed }, s, { playing: false, since: null, wired: true });
        if (elapsed > s.seconds + 1.2) row.preview = null;
        state.elapsed = -2;
      } else if (row.driven) {
        const p = Number(row.inputs.progress);
        const built = builtAt(clamp01(Number.isFinite(p) ? p : 0) * s.seconds, s);
        state = { elapsed: -1, built: built >= 1 ? null : built, running: false };
      } else {
        const film = previewMoment(row);
        const moment = film === void 0 ? momentOf(row, w.now) : film;
        state = stateOf(moment, s, film === void 0 ? { playing: w.playing, since: w.since, wired: row.wired } : { playing: true, since: null, wired: true });
        if (film === void 0) finish(row, state, moment, s);
      }
      for (const object of list) {
        objects.set(object.uuid, object);
        const all = claims.get(object.uuid) ?? [];
        all.push({ ...state, s, row, count: list.length, sync: row.driven });
        claims.set(object.uuid, all);
      }
    }
    draw(claims, objects);
  }
  function finish(row, state, moment, s) {
    const key = moment ? String(moment.stamp) : "";
    if (state.running) row.running = key;
    else if (row.running) {
      const ended = row.running === key && state.elapsed >= s.seconds && state.elapsed < s.seconds + 5;
      row.running = "";
      if (ended) api.fireNodeTrigger(TYPE, (_d, id) => id === row.node.id, { replicate: false, at: (moment.stamp + s.seconds) % 86400 });
    }
  }
  function draw(claims, objects) {
    const poses = [];
    const roots = [];
    const calm = calmNow();
    let budget = CALM_MS;
    stats.showing = 0;
    stats.cubes = 0;
    for (const [uuid, show] of [...shows])
      if (!objects.has(uuid)) {
        dropView(show);
        shows.delete(uuid);
      }
    for (const [uuid, object] of objects) {
      const win = (
        /** @type {any} */
        winner(claims.get(uuid) ?? [])
      );
      const show = showOf(uuid);
      const { s, built } = win;
      const active = built !== null && built > 0;
      const voxels = s.style === "voxels";
      if (!active) dropView(show);
      if (voxels) {
        const changed = show.viewKey !== JSON.stringify(s) + calm;
        if (!active || changed) prepare(object, s, win.count, active);
        if (active && changed && show.job) dropView(show);
        if (show.job) {
          const allow = !active ? budget : win.sync ? Infinity : BUSY_MS;
          if (allow > 0) {
            const t = clock();
            work(show, allow);
            budget -= clock() - t;
          }
        }
      }
      if (built === null) continue;
      stats.showing++;
      let look;
      if (!active) look = hideAll(object);
      else if (voxels && (show.job || !show.cloud) && !show.view) look = s.direction === "build" ? hideAll(object) : null;
      else {
        const key = JSON.stringify(s) + calm;
        if (show.viewKey !== key) {
          dropView(show);
          if (!rooted) {
            api.scene().add(root);
            api.own(root);
            rooted = true;
          } else if (root.parent !== api.scene()) api.scene().add(root);
          show.view = VIEWS[s.style](THREE, root, object, s, show.cloud, calm);
          show.viewKey = key;
        }
        look = show.view.show(built);
        stats.cubes += show.view.cubes;
      }
      if (look) {
        poses.push(...look.poses);
        roots.push(...look.roots);
      }
    }
    stage.frame(poses, roots);
  }
  function clear() {
    for (const show of shows.values()) dropView(show);
    shows.clear();
    stage.frame([], []);
  }
  const offChange = api.flow.onChange(() => stale = true);
  api.registerFrameTask(frame);
  api.onSceneClear?.(() => {
    clear();
    told = {};
    stale = true;
  });
  api.registerStateSync?.({
    getState() {
      const edges = {};
      for (const [id, row] of rows2) if (row.edge) edges[id] = row.edge.stamp;
      return { edges };
    },
    applyState(state) {
      const edges = state?.edges;
      if (!edges || typeof edges !== "object") return;
      for (const [id, stamp] of Object.entries(edges).slice(0, 500)) if (typeof stamp === "number" && Number.isFinite(stamp)) told[id] = stamp;
    }
  });
  return {
    run,
    /** the Done pulse @param {any} trigger */
    done: (trigger) => trigger && trigger.age < 0.3 ? 1 : 0,
    /** play a node on this device only @param {string} id */
    preview(id) {
      const row = rows2.get(id);
      if (row) row.preview = clock();
      return !!row;
    },
    stopPreview(id) {
      const row = rows2.get(id);
      if (row) row.preview = null;
    },
    targets: (id) => {
      const row = rows2.get(id);
      return row ? objectsOf(row).map((o) => o.name || o.type) : [];
    },
    dispose() {
      offChange?.();
      clear();
      stage.dispose();
      root.parent?.remove(root);
      rows2.clear();
    },
    /** for the tests */
    debug: () => ({
      ...stats,
      nodes: rows2.size,
      stage: stage.counts(),
      children: root.children.length,
      clouds: [...shows].map(([uuid, v]) => ({ uuid, count: v.cloud?.count ?? 0, cell: v.cloud?.cell ?? 0, busy: !!v.job, view: !!v.view }))
    })
  };
}

// modules/build-effects/src/nodes.js
var live = { rt: null };
var rows = [
  {
    type: TYPE,
    group: "Effects",
    label: "Build effect",
    def: {
      doc: "Makes an object build itself or come apart when Trigger fires: flying cubes, its own parts, or a hologram. Wire it into an Object Selector. Progress (0 to 1) sets the moment by hand, for videos. Done fires at the end. The object itself never changes.",
      inputs: {
        trigger: { id: "trigger", type: "event" },
        progress: { id: "progress", type: "number" }
      },
      outputs: { done: { id: "done", type: "event" } },
      params: { ...DEFAULTS },
      controls: [
        { key: "style", kind: "select", options: STYLES },
        { key: "direction", kind: "select", options: DIRECTIONS },
        { key: "motion", kind: "select", options: MOTIONS },
        { key: "order", kind: "select", options: ORDERS },
        { key: "seconds", label: "seconds", kind: "range", min: 0.5, max: 20, step: 0.1 },
        { key: "easing", kind: "select", options: EASINGS },
        { key: "size", label: "cube size (m)", kind: "range", min: 0.02, max: 1, step: 0.01 },
        { key: "cubes", label: "most cubes", kind: "range", min: 100, max: HARD_CAP, step: 100 },
        { key: "seed", kind: "range", min: 0, max: 100, step: 1 },
        { key: "hideFirst", label: "hidden until built", kind: "toggle" }
      ],
      run: (inputs, params, ctx) => live.rt?.run(inputs, params, ctx),
      eval: (_inputs, _params, ctx) => ({ done: live.rt?.done(ctx?.trigger) ?? 0 })
    }
  }
];

// modules/build-effects/src/window.js
var STORE = "mixes";
var FIELD = "flex:1 1 auto;min-width:0;max-width:100%;padding:4px 6px;font-size:12px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset);color:var(--text-2);color-scheme:dark light";
function registerWindow(api, rt) {
  let picked = "";
  let redraw = null;
  const mine = () => cleanMixes(api.storage?.get?.(STORE));
  const effects = () => api.flow.nodes().filter((n) => n.type === TYPE);
  function addToSelection() {
    const uuids = (api.selectedUuids?.() ?? [api.selectedUuid?.()]).filter(Boolean).slice(0, 8);
    if (!uuids.length) return api.toast("Select an object first");
    const at = api.flow.freeRegion?.({ w: 760, h: 200 * uuids.length }) ?? { x: 0, y: 0 };
    const nodes = [{ type: "onclick", x: at.x, y: at.y }, { type: TYPE, x: at.x + 230, y: at.y }];
    const edges = [{ from: 0, to: 1, handle: "trigger" }];
    uuids.forEach((uuid, i) => {
      nodes.push(
        /** @type {any} */
        { type: "objectselector", x: at.x + 520, y: at.y + i * 200, data: { selected: uuid } }
      );
      edges.push({ from: 1, to: 2 + i, fromHandle: "done" });
    });
    const made = api.flow.addNodes({ nodes, edges });
    if (made.length) {
      picked = made[1];
      api.toast("Build effect added: click the object in Play or Interact to run it");
    }
    redraw?.();
  }
  const el = (tag, cls, text = "") => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const button = (text, act, cls = "tbx-btn") => {
    const b = (
      /** @type {HTMLButtonElement} */
      el("button", cls, text)
    );
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  };
  const chooser = (label, options, value, act) => {
    const select = (
      /** @type {HTMLSelectElement} */
      el("select", "")
    );
    select.style.cssText = FIELD;
    select.setAttribute("aria-label", label);
    for (const o of options) {
      const option = document.createElement("option");
      option.value = o.value;
      option.textContent = o.text;
      select.append(option);
    }
    select.value = value;
    select.addEventListener("change", () => act(select.value));
    return select;
  };
  const row = (...kids) => {
    const r = el("div", "tbx-row");
    r.append(...kids);
    return r;
  };
  let mix = "Voxel storm";
  const id = api.registerToolbox({
    id: "mixes",
    title: "Build effects",
    width: 280,
    sidebar: false,
    onOpen: () => redraw?.(),
    mount(host) {
      const box = el("div", "build-effects-window");
      host.append(box);
      const render = () => {
        box.replaceChildren();
        box.append(button("Add to the selected object", addToSelection, "tbx-btn tbx-primary"));
        const list = effects();
        if (!list.some((n) => n.id === picked)) picked = list[0]?.id ?? "";
        if (!picked) {
          box.append(el("div", "tbx-label", "No Build effect node in this scene yet."));
          return;
        }
        box.append(
          el("div", "tbx-label", "Effect"),
          chooser(
            "Effect",
            list.map((n, i) => ({ value: n.id, text: i + 1 + ". " + (rt.targets(n.id).join(", ") || "no object yet") })),
            picked,
            (v) => picked = v
          ),
          row(button("Play here", () => rt.preview(picked)), button("Stop", () => rt.stopPreview(picked)))
        );
        const own = mine();
        const all = { ...READY_MIXES, ...own };
        if (!all[mix]) mix = Object.keys(all)[0];
        box.append(
          el("div", "tbx-label", "Mix"),
          chooser("Mix", [...Object.keys(READY_MIXES).filter((k) => !own[k]).map((k) => ({ value: k, text: k })), ...Object.keys(own).map((k) => ({ value: k, text: k + " (yours)" }))], mix, (v) => {
            mix = v;
            render();
          }),
          row(
            button("Use", () => {
              api.flow.setNodeData(picked, Object.fromEntries(MIX_KEYS.map((k) => [k, all[mix][k]])));
              rt.preview(picked);
            }),
            ...own[mix] ? [
              button("Delete", () => {
                const next = mine();
                delete next[mix];
                api.storage.set(STORE, next);
                render();
              })
            ] : []
          )
        );
        const name = (
          /** @type {HTMLInputElement} */
          el("input", "")
        );
        name.style.cssText = FIELD;
        name.placeholder = "Name of your mix";
        name.maxLength = 40;
        name.setAttribute("aria-label", "Name of your mix");
        box.append(
          row(
            name,
            button("Save", () => {
              const key = name.value.trim();
              const node = effects().find((n) => n.id === picked);
              if (!key || !node) return api.toast("Give your mix a name first");
              api.storage.set(STORE, cleanMixes({ ...mine(), [key]: mixOf(node.data) }));
              mix = key;
              render();
            })
          ),
          el("div", "tbx-label", "Your mixes stay on this device. A node carries its settings with the scene.")
        );
      };
      redraw = render;
      render();
      const off = api.flow.onChange(() => {
        if (!box.contains(document.activeElement) || document.activeElement?.tagName === "BUTTON") render();
      });
      return () => {
        off?.();
        redraw = null;
      };
    }
  });
  api.registerMenu("Build effects", () => api.openToolbox(id));
}

// modules/build-effects/src/index.js
var index_default = {
  id: "build-effects",
  name: "Build effects",
  version: "1.0.0",
  sdk: 2,
  provides: { nodes: rows },
  description: "An object or group builds itself from flying cubes, its own parts or a hologram, or comes apart, on a trigger.",
  /** @param {any} api the module SDK */
  register(api) {
    const rt = createRuntime(api);
    live.rt = rt;
    registerWindow(api, rt);
    if (typeof window !== "undefined") window.__buildEffects = rt;
    api.onUnload(() => {
      rt.dispose();
      if (live.rt === rt) live.rt = null;
      if (typeof window !== "undefined" && /** @type {any} */
      window.__buildEffects === rt) delete /** @type {any} */
      window.__buildEffects;
    });
  }
};
export {
  index_default as default
};
