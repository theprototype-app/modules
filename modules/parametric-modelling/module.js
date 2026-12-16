// modules/parametric-modelling/src/recipe.js
var MAX_RECIPE = 2e3;
var PRIMITIVES = {
  box: [1, 1, 1],
  sphere: [0.5],
  icosphere: [0.5],
  cyl: [0.5, 1],
  cylinder: [0.5, 1],
  cone: [0.5, 0, 1],
  torus: [0.4, 0.1],
  pipe: [0.5, 0.4, 1]
};
var SHAPE_ARGS = {
  box: "width height depth (one number = a cube)",
  sphere: "radius [segments]",
  icosphere: "radius",
  cyl: "radius height [segments] [axis x|y|z, default y = upright]",
  cone: "bottom-radius top-radius height [segments] [axis]",
  torus: "ring-radius tube-radius (lies flat)",
  pipe: "outer-radius inner-radius height (upright tube)"
};
var ALIASES = { move: "translate", subtract: "cut", minus: "cut", plus: "union", add: "union", round: "bevel", rot: "rotate", simplify: "decimate" };
var BOOLEANS = /* @__PURE__ */ new Set(["cut", "union", "intersect"]);
var FLAGS = { subsurf: ["crease"], mirror: ["x", "y", "z"] };
var AXES = /* @__PURE__ */ new Set(["x", "y", "z"]);
var BLOCKED = /* @__PURE__ */ new Set(["load", "import", "load_scene", "load_solid"]);
var NAME = /^[a-z_][a-z0-9_]*$/;
var NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
function fail(msg) {
  const e = new Error(msg);
  e.name = "RecipeError";
  return e;
}
var canon = (word) => (
  /** @type {any} */
  ALIASES[word] ?? (word === "cylinder" ? "cyl" : word)
);
function parseShape(words) {
  const [op, ...rest] = words;
  if (!Object.hasOwn(PRIMITIVES, op)) throw fail(`unknown shape '${op}' (try ${Object.keys(SHAPE_ARGS).join(", ")})`);
  const shape = { op, args: [] };
  let i = 0;
  while (i < rest.length && NUM.test(rest[i])) shape.args.push(Number(rest[i++]));
  if (!shape.args.length) shape.args = [...PRIMITIVES[
    /** @type {keyof typeof PRIMITIVES} */
    op
  ]];
  while (i < rest.length) {
    const w = rest[i++];
    if (w === "at" || w === "rot") {
      const three = rest.slice(i, i + 3);
      if (three.length < 3 || !three.every((x) => NUM.test(x))) throw fail(`'${w}' after ${op} needs three numbers (x y z)`);
      shape[w] = three.map(Number);
      i += 3;
    } else if (AXES.has(w) && (canon(op) === "cyl" || op === "cone") && !shape.axis) shape.axis = w;
    else throw fail(`'${w}' after ${op} is not a number, at, rot${canon(op) === "cyl" || op === "cone" ? " or an axis" : ""}`);
  }
  return shape;
}
function parseStep(step) {
  const words = step.split(/\s+/).filter(Boolean);
  if (!words.length) throw fail("an empty step between two |");
  const [op, ...rest] = words;
  if (!NAME.test(op)) throw fail(`'${op}' is not a step name`);
  if (BLOCKED.has(op)) throw fail(`'${op}' is not allowed in a recipe`);
  if (Object.hasOwn(PRIMITIVES, op)) throw fail(`'${op}' starts a step: write 'union ${op} ...' or 'cut ${op} ...'`);
  if (rest.length && Object.hasOwn(PRIMITIVES, rest[0])) {
    if (!BOOLEANS.has(canon(op))) throw fail(`'${op}' does not take a shape (only cut, union, intersect do)`);
    return { op, args: [], shape: parseShape(rest) };
  }
  if (BOOLEANS.has(canon(op))) throw fail(`'${op}' needs a shape after it, like '${op} sphere 0.6'`);
  const out = { op, args: [] };
  const allowed = (
    /** @type {any} */
    FLAGS[canon(op)] ?? []
  );
  for (const w of rest) {
    if (NUM.test(w)) out.args.push(Number(w));
    else if (allowed.includes(w)) (out.flags ??= []).push(w);
    else throw fail(`'${w}' in step '${step.trim()}' is not a number`);
  }
  return out;
}
function parseRecipe(text) {
  const src = String(text ?? "").trim().toLowerCase();
  if (!src) throw fail('the recipe is empty (try "box | bevel 0.05")');
  if (src.length > MAX_RECIPE) throw fail(`the recipe is longer than ${MAX_RECIPE} characters`);
  if (src.includes("(")) return null;
  const parts = src.split("|");
  const head = parts[0].split(/\s+/).filter(Boolean);
  if (!head.length) throw fail("the recipe starts with | (start with a shape, like box)");
  return [parseShape(head), ...parts.slice(1).map(parseStep)];
}
function fmt(n) {
  const v = Math.round(n * 1e4) / 1e4;
  return Object.is(v, -0) ? "0" : String(v);
}
var zup = (v) => `(${fmt(v[0])}, ${fmt(-v[2])}, ${fmt(v[1])})`;
var axisZ = (a) => a === "y" ? "z" : a === "z" ? "y" : "x";
function rotations(r) {
  const out = [];
  if (r[0]) out.push(`rotate(${fmt(r[0])}, 0, 0)`);
  if (r[1]) out.push(`rotate(0, 0, ${fmt(r[1])})`);
  if (r[2]) out.push(`rotate(0, ${fmt(-r[2])}, 0)`);
  return out;
}
function shapeCode(s) {
  const op = canon(s.op);
  let args = s.args.map(fmt);
  if (op === "box" && args.length === 3) args = [args[0], args[2], args[1]];
  if (s.axis && (op === "cyl" || op === "cone")) args.push(`axis=${axisZ(s.axis)}`);
  const parts = [`${op}(${args.join(", ")})`, ...rotations(s.rot ?? [0, 0, 0])];
  if (s.at && s.at.some((v) => v !== 0)) parts.push(`translate${zup(s.at)}`);
  return parts.join(" | ");
}
function stepCode(s) {
  const op = canon(s.op);
  const a = s.args;
  if (s.shape) return `${op}(${shapeCode(s.shape)})`;
  if (op === "translate") {
    if (a.length !== 3) throw fail(`'${s.op}' needs three numbers (x y z)`);
    return `translate${zup(a)}`;
  }
  if (op === "rotate") {
    if (a.length !== 3) throw fail(`'${s.op}' needs three numbers (degrees about x y z)`);
    return rotations(a).join(" | ") || "rotate(0, 0, 0)";
  }
  if (op === "scale") return a.length === 3 ? `scale(${fmt(a[0])}, ${fmt(a[2])}, ${fmt(a[1])})` : `scale(${a.map(fmt).join(", ")})`;
  if (op === "mirror") return `mirror(${axisZ(s.flags?.[0] ?? "x")})`;
  if (op === "array") {
    if (a.length !== 4) throw fail(`'array' needs a count and a step x y z, like 'array 3 1.2 0 0'`);
    return `array(${fmt(a[0])}, ${zup(a.slice(1))})`;
  }
  if (op === "bevel") return `bevel(all, ${fmt(a[0] ?? 0.05)}${a.length > 1 ? `, segs=${fmt(a[1])}` : ""})`;
  if (op === "inset") return `inset(all, ${fmt(a[0] ?? 0.05)})`;
  if (op === "subsurf") return `subsurf(${fmt(a[0] ?? 1)}${s.flags?.includes("crease") ? ", crease=true" : ""})`;
  return `${op}(${a.map(fmt).join(", ")})`;
}
function toScript(text) {
  const src = String(text ?? "").trim();
  const lowered = src.toLowerCase();
  for (const name of BLOCKED) if (new RegExp(`(^|[^a-z0-9_])${name}\\s*\\(`).test(lowered)) throw fail(`'${name}' is not allowed in a recipe`);
  const steps = parseRecipe(src);
  if (!steps) return /^\s*[A-Za-z_]\w*\s*=(?!=)/m.test(src) ? src : `p = ${src}`;
  return `p = ${[shapeCode(
    /** @type {Shape} */
    steps[0]
  ), ...steps.slice(1).map(stepCode)].join(" | ")}`;
}
function shapeText(s) {
  return [s.op, ...s.args.map(fmt), ...s.axis ? [s.axis] : [], ...s.at ? ["at", ...s.at.map(fmt)] : [], ...s.rot ? ["rot", ...s.rot.map(fmt)] : []].join(" ");
}
function serialise(steps) {
  return steps.map((s, i) => i === 0 ? shapeText(
    /** @type {Shape} */
    s
  ) : s.shape ? `${s.op} ${shapeText(s.shape)}` : [s.op, ...s.args.map(fmt), ...s.flags ?? []].join(" ")).join(" | ");
}
function withStep(recipe, step) {
  const steps = parseRecipe(recipe);
  const add = parseStep(step);
  if (!steps) {
    const code = stepCode(add);
    const tail = new RegExp(`\\|\\s*${canon(add.op)}\\([^|]*\\)\\s*$`);
    return tail.test(recipe.trim()) ? recipe.trim().replace(tail, `| ${code}`) : `${recipe.trim()} | ${code}`;
  }
  const last = steps[steps.length - 1];
  if (steps.length > 1 && canon(last.op) === canon(add.op)) steps[steps.length - 1] = add;
  else steps.push(add);
  return serialise(steps);
}
function shortError(message) {
  let s = String(message ?? "unknown error").replace(/;\s*accepted:.*$/s, "");
  if (s.length > 200) s = s.slice(0, 197) + "...";
  return s;
}

// modules/parametric-modelling/src/steps.js
var ARGS = {
  box: [["width", 0.05, 5, 0.01], ["height", 0.05, 5, 0.01], ["depth", 0.05, 5, 0.01]],
  sphere: [["radius", 0.05, 3, 0.01], ["segments", 4, 64, 1]],
  icosphere: [["radius", 0.05, 3, 0.01]],
  cyl: [["radius", 0.02, 3, 0.01], ["height", 0.05, 5, 0.01], ["segments", 3, 64, 1]],
  cone: [["bottom radius", 0, 3, 0.01], ["top radius", 0, 3, 0.01], ["height", 0.05, 5, 0.01], ["segments", 3, 64, 1]],
  torus: [["ring radius", 0.05, 3, 0.01], ["tube radius", 0.01, 1, 5e-3]],
  pipe: [["outer radius", 0.02, 3, 0.01], ["inner radius", 0.01, 3, 0.01], ["height", 0.05, 5, 0.01]],
  bevel: [["amount", 0, 0.5, 5e-3], ["segments", 1, 8, 1]],
  inset: [["amount", 0, 0.5, 5e-3]],
  shell: [["thickness", 5e-3, 0.5, 5e-3]],
  translate: [["x", -5, 5, 0.01], ["y", -5, 5, 0.01], ["z", -5, 5, 0.01]],
  rotate: [["x deg", -180, 180, 1], ["y deg", -180, 180, 1], ["z deg", -180, 180, 1]],
  scale: [["x", 0.05, 5, 0.01], ["y", 0.05, 5, 0.01], ["z", 0.05, 5, 0.01]],
  subsurf: [["levels", 0, 4, 1]],
  decimate: [["keep", 0.05, 1, 0.01]],
  array: [["count", 1, 20, 1], ["step x", -5, 5, 0.01], ["step y", -5, 5, 0.01], ["step z", -5, 5, 0.01]],
  at: [["at x", -5, 5, 0.01], ["at y", -5, 5, 0.01], ["at z", -5, 5, 0.01]],
  rot: [["rot x", -180, 180, 1], ["rot y", -180, 180, 1], ["rot z", -180, 180, 1]]
};
var MAX_SLIDERS = 48;
function parseSteps(text) {
  try {
    return parseRecipe(text);
  } catch {
    return null;
  }
}
function rangeOf(op, j, value) {
  const row = (
    /** @type {any} */
    ARGS[canon(op)]?.[j]
  );
  let [label, min, max, step] = row ?? [`value ${j + 1}`, Math.min(0, value * 2), Math.max(1, Math.abs(value) * 2), 0.01];
  min = Math.min(min, value);
  max = Math.max(max, value);
  return { label, min, max, step };
}
var WHERE = ["a", "s", "at", "rot", "sat", "srot"];
function slot(step, where) {
  if (!step) return void 0;
  if (where === "a") return step.args;
  const target = where.startsWith("s") ? step.shape : step;
  const key = where.startsWith("s") ? where.slice(1) : where;
  if (key === "") return step.shape?.args;
  return target?.[key];
}
function stepControls(recipe) {
  const steps = parseSteps(recipe);
  if (!steps) return [];
  const rows = [];
  const add = (i, where, j, op, value) => {
    if (rows.length >= MAX_SLIDERS) return;
    const r = rangeOf(op, j, value);
    rows.push({
      key: `step${i}.${where}${j}`,
      kind: (
        /** @type {'range'} */
        "range"
      ),
      label: `${i + 1} ${(where.startsWith("s") ? steps[i].shape?.op : steps[i].op) ?? op} ${r.label}`,
      group: "Recipe steps",
      min: r.min,
      max: r.max,
      step: r.step,
      value,
      live: (
        /** @type {true} */
        true
      ),
      write: (v) => ({ recipe: setStepArg(recipe, i, where, j, v) })
    });
  };
  steps.forEach((s, i) => {
    const st = s;
    st.args.forEach((v, j) => add(i, "a", j, st.op, v));
    st.at?.forEach((v, j) => add(i, "at", j, "at", v));
    st.rot?.forEach((v, j) => add(i, "rot", j, "rot", v));
    st.shape?.args.forEach((v, j) => add(i, "s", j, st.shape.op, v));
    st.shape?.at?.forEach((v, j) => add(i, "sat", j, "at", v));
    st.shape?.rot?.forEach((v, j) => add(i, "srot", j, "rot", v));
  });
  return rows;
}
function setStepArg(recipe, i, where, j, value) {
  const steps = parseSteps(recipe);
  const args = WHERE.includes(where) ? slot(steps?.[i], where) : void 0;
  if (!steps || !args || j >= args.length || !Number.isFinite(value)) return String(recipe ?? "");
  args[j] = value;
  return serialise(steps);
}

// modules/parametric-modelling/src/workerClient.js
var BUILD_TIMEOUT_MS = 15e3;
function makeWorkerClient(api, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? BUILD_TIMEOUT_MS;
  let worker = null;
  let starting = null;
  let seq = 0;
  let dead = false;
  const pending = /* @__PURE__ */ new Map();
  const stats = { started: 0, builds: 0, errors: 0, timeouts: 0, lastError: "" };
  function kill(why) {
    worker?.terminate();
    worker = null;
    starting = null;
    for (const p of pending.values()) p.reject(new Error(why));
    pending.clear();
  }
  function call(op, body, limit) {
    if (!worker) return Promise.reject(new Error("the parametric worker is not running"));
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        stats.timeouts++;
        kill(`the recipe took longer than ${limit >= 1e3 ? Math.round(limit / 1e3) + " s" : limit + " ms"} and was stopped`);
      }, limit);
      pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e))
      });
      worker.postMessage({ id, op, ...body });
    });
  }
  async function start() {
    const scriptUrl = api.assetUrl("assets/parametric-worker.js");
    const wasmUrl = api.assetUrl("assets/sculta.wasm");
    if (!scriptUrl || !wasmUrl) throw new Error("the worker or wasm file is missing from the module");
    const text = await (await fetch(scriptUrl)).text();
    const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    worker = new Worker(url, { name: "parametric-modelling" });
    URL.revokeObjectURL(url);
    worker.onmessage = (event) => {
      const msg = event.data ?? {};
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg);
      else p.reject(new Error(msg.error));
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      kill(String(event.message ?? "the parametric worker stopped"));
    };
    stats.started++;
    await call("init", { wasmUrl }, 3e4);
  }
  function ensure() {
    if (dead) return Promise.reject(new Error("parametric-modelling unloaded"));
    if (worker && !starting) return Promise.resolve();
    starting ??= start().then(
      () => void (starting = null),
      (error) => {
        kill(String(error?.message ?? error));
        throw error;
      }
    );
    return starting;
  }
  api.onUnload(() => {
    dead = true;
    kill("parametric-modelling unloaded");
  });
  return {
    stats,
    /** @param {string} code a sculta script @param {string} [name]
     * @returns {Promise<{glb: Uint8Array, tris: number, closed: boolean, check: any, uv: boolean, parts: number, min: number[], max: number[]}>} */
    async build(code, name) {
      await ensure();
      stats.builds++;
      try {
        return await call("build", { code, name }, timeoutMs);
      } catch (error) {
        stats.errors++;
        stats.lastError = String(
          /** @type {any} */
          error?.message ?? error
        );
        throw error;
      }
    },
    /** @param {string} code @param {'step' | '3mf' | 'stl'} format @returns {Promise<{bytes: Uint8Array}>} */
    async exportAs(code, format) {
      await ensure();
      try {
        return await call("export", { code, format }, timeoutMs);
      } catch (error) {
        stats.errors++;
        stats.lastError = String(
          /** @type {any} */
          error?.message ?? error
        );
        throw error;
      }
    }
  };
}

// modules/parametric-modelling/src/latest.js
function makeLatestWins(run, done, opts = {}) {
  const delayMs = opts.delayMs ?? 30;
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t));
  const slots = /* @__PURE__ */ new Map();
  const stats = { asked: 0, ran: 0, dropped: 0, stale: 0 };
  function slot2(key) {
    let s = slots.get(key);
    if (!s) slots.set(key, s = { running: null, waiting: null, wanted: "", timer: null });
    return s;
  }
  async function pump(key) {
    const s = slot2(key);
    if (s.running !== null || s.waiting === null) return;
    const recipe = s.waiting;
    s.waiting = null;
    s.running = recipe;
    stats.ran++;
    let result = null;
    let error = null;
    try {
      result = await run(key, recipe);
    } catch (e) {
      error = e;
    }
    s.running = null;
    if (recipe === s.wanted) done(key, recipe, result, error);
    else stats.stale++;
    if (s.waiting !== null) pump(key);
    else if (!s.timer) slots.delete(key);
  }
  return {
    stats,
    /** ask for a build of this recipe; the newest ask wins @param {string} key @param {string} recipe */
    want(key, recipe) {
      stats.asked++;
      const s = slot2(key);
      s.wanted = recipe;
      if (s.waiting !== null) stats.dropped++;
      s.waiting = recipe;
      if (s.timer) clearTimer(s.timer);
      s.timer = setTimer(() => {
        s.timer = null;
        pump(key);
      }, delayMs);
    },
    /** is a build running or waiting for this key @param {string} key */
    busy(key) {
      const s = slots.get(key);
      return !!s && (s.running !== null || s.waiting !== null);
    },
    /** the recipe last asked for (running, waiting or shown) @param {string} key */
    wanted(key) {
      return slots.get(key)?.wanted ?? null;
    },
    /** forget a key (its node is gone): a running build's result is dropped @param {string} key */
    drop(key) {
      const s = slots.get(key);
      if (!s) return;
      if (s.timer) clearTimer(s.timer);
      s.timer = null;
      s.waiting = null;
      s.wanted = null;
      if (s.running === null) slots.delete(key);
    }
  };
}

// modules/parametric-modelling/src/glb.js
function glbTriangles(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (glb.byteLength < 20 || dv.getUint32(0, true) !== 1179937895) throw new Error("not a glb");
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  const binStart = 20 + jsonLen + 8;
  const read = (i) => {
    const a = json.accessors?.[i];
    const bv = a && json.bufferViews?.[a.bufferView];
    if (!bv) throw new Error("glb accessor " + i + " has no data");
    const per = (
      /** @type {Record<string, number>} */
      { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] ?? 1
    );
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = bv.byteStride || per * size;
    const base = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Array(a.count * per);
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < per; c++) {
        const at = base + e * stride + c * size;
        out[e * per + c] = a.componentType === 5126 ? dv.getFloat32(at, true) : a.componentType === 5125 ? dv.getUint32(at, true) : a.componentType === 5123 ? dv.getUint16(at, true) : dv.getUint8(at);
      }
    return out;
  };
  const positions = [];
  const indices = [];
  const uvs = [];
  let allUv = true;
  for (const mesh of json.meshes ?? [])
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== void 0 && prim.mode !== 4) continue;
      const pos = read(prim.attributes.POSITION);
      const first = positions.length / 3;
      for (const v of pos) positions.push(v);
      if (prim.attributes.TEXCOORD_0 !== void 0) for (const v of read(prim.attributes.TEXCOORD_0)) uvs.push(v);
      else allUv = false;
      const idx = prim.indices !== void 0 ? read(prim.indices) : [...Array(pos.length / 3).keys()];
      for (const k of idx) indices.push(first + k);
    }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), uvs: allUv && uvs.length ? Float32Array.from(uvs) : null };
}

// modules/parametric-modelling/src/index.js
var TYPE = "parametricpart";
var GROUP = "parametric-preview";
var HELLO_MS = 1500;
var MODULE_NAME = "Parametric modelling";
var live = {
  /** @type {null | (() => any)} */
  debug: null
};
function controlsFor(data) {
  return (
    /** @type {any[]} */
    stepControls(data?.recipe)
  );
}
var SHAPES = Object.entries(SHAPE_ARGS).map(([k, v]) => `${k} ${v}`).join("; ");
var NODE_DOC = `A parametric part: a real scene object built from a recipe (Y-up, like the app). A shape, then steps after |, e.g. "box 1 0.5 1 | bevel 0.05 3 | cut cyl 0.2 2 at 0 0.25 0". Shapes (centred on the object's origin; add "at x y z" and "rot x y z" in degrees to place one): ${SHAPES}. Steps: bevel amount [segments] (round with segments >1), shell thickness, inset amount, cut|union|intersect <shape>, move x y z, rotate x y z, scale x [y z], mirror x|y|z, array count dx dy dz, subsurf levels [crease], unwrap, decimate keep (0..1). Code with ( ) is raw Sculta script, which is Z-up. The part is placed once (bottom on the floor at data.at, default 0 0 0) and then moved like any object; a recipe edit rebuilds it in place. status: triangles, closed or NOT closed (our edge check), flat faces, size and world bounds. convert: true makes it a normal mesh (recipe kept); restore: true rebuilds it from the recipe. Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL).`;
var nodeRow = {
  type: TYPE,
  group: "Modules",
  label: "Parametric part",
  def: {
    doc: NODE_DOC,
    // written by the module, never by a person: status (the builder's last result, no undo step),
    // part (the placed object's uuid)
    params: { recipe: "box | bevel 0.05", name: "Parametric part", status: "" },
    controlsFor,
    outputs: { part: { id: "part", type: "object" } },
    /** @param {any} _inputs @param {Record<string, any>} params */
    eval: (_inputs, params) => ({ part: params.part || void 0 })
  }
};
function statusText(out, size, world) {
  const c = out.check;
  const open = c && !out.closed ? ` (${c.open} open edges${c.overused + c.flipped ? `, ${c.overused + c.flipped} doubled or flipped` : ""})` : "";
  const flat = c?.degenerate ? `${c.degenerate} flat faces` : "";
  const v = (a) => a.map(fmt).join(" ");
  return [
    `${out.tris} triangles`,
    out.closed ? "closed" : `NOT closed${open}`,
    flat,
    size ? `size ${v(size)}` : "",
    world ? `bounds ${v(world.min)} to ${v(world.max)}` : ""
  ].filter(Boolean).join(", ");
}
var index_default = {
  id: "parametric-modelling",
  name: MODULE_NAME,
  version: "1.2.0",
  sdk: 2,
  description: 'Parametric modelling: a Parametric part node turns a recipe like "box 1 0.5 1 | bevel 0.05 3" into a real scene object you can select, move and rebuild in place; Edit recipe in the Inspector opens it in Code. Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL), in a Web Worker.',
  provides: { nodes: [nodeRow] },
  /** @param {any} api */
  register(api) {
    if (typeof api.replaceModel !== "function" || typeof api.modelData !== "function" || !api.flow?.onChange || !api.THREE) {
      api.toast(`${MODULE_NAME} needs a newer app build (api.replaceModel is missing).`);
      return;
    }
    const THREE = api.THREE;
    const client = makeWorkerClient(api);
    const me = () => String(api.peerId?.() ?? "local");
    const heard = /* @__PURE__ */ new Map();
    const log = (
      /** @type {{node: string, recipe: string, ok: boolean, text: string}[]} */
      []
    );
    const previewing = (id) => !!api.flow.previewing?.(id);
    const objectOf = (uuid) => uuid ? api.objectsGroup?.()?.getObjectByProperty?.("uuid", String(uuid)) ?? null : null;
    const nodeById = (id) => api.flow.nodes(TYPE).find((n) => n.id === id) ?? null;
    const nodeOfPart = (uuid) => api.flow.nodes(TYPE).find((n) => n.data?.part === uuid) ?? null;
    const group = new THREE.Group();
    group.name = GROUP;
    api.scene?.()?.add(group);
    api.registerSystemGroup?.(GROUP);
    const material = new THREE.MeshStandardMaterial({ color: 12106948, roughness: 0.55, metalness: 0.05 });
    const overlays = /* @__PURE__ */ new Map();
    function dropOverlay(id) {
      const o = overlays.get(id);
      if (!o) return;
      group.remove(o.mesh);
      o.mesh.geometry.dispose();
      for (const [m, mask] of o.masks) m.layers.mask = mask;
      overlays.delete(id);
      api.requestRender?.();
    }
    function showOverlay(id, out, obj) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(out.positions, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(out.normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
      let o = overlays.get(id);
      if (o) {
        o.mesh.geometry.dispose();
        o.mesh.geometry = geometry;
      } else {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = "Parametric part (preview)";
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        o = { mesh, uuid: obj.uuid, masks: /* @__PURE__ */ new Map() };
        overlays.set(id, o);
        obj.traverse((m) => {
          if (m.isMesh) {
            o?.masks.set(m, m.layers.mask);
            m.layers.mask = 0;
          }
        });
      }
      obj.updateWorldMatrix?.(true, false);
      o.mesh.matrix.copy(obj.matrixWorld);
      o.mesh.matrixWorldNeedsUpdate = true;
      api.requestRender?.();
    }
    api.onSceneClear?.(() => {
      for (const id of [...overlays.keys()]) dropOverlay(id);
    });
    api.onUnload(() => {
      for (const id of [...overlays.keys()]) dropOverlay(id);
      material.dispose();
    });
    function builder() {
      const roster = new Set((api.peerIds?.() ?? []).map(String));
      let best = me();
      for (const id of heard.keys()) {
        if (roster.size && !roster.has(id)) continue;
        if (id < best) best = id;
      }
      return best;
    }
    const amBuilder = () => builder() === me();
    api.onMessage?.((msg) => {
      if (msg?.op !== "here" || !msg.from || msg.from === me()) return;
      const isNew = !heard.has(msg.from);
      heard.set(String(msg.from), Date.now());
      if (isNew && !msg.reply) api.send({ op: "here", from: me(), reply: true });
      scan();
    });
    api.send?.({ op: "here", from: me() });
    function worldBounds(obj) {
      if (!obj) return null;
      const box = new THREE.Box3().setFromObject(obj);
      return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
    }
    function noteStatus(id, text) {
      const node = nodeById(id);
      if (node && node.data?.status !== text && amBuilder()) api.flow.setNodeData(id, { status: text }, { history: false });
    }
    const dataOf = (recipe, name, out, extra) => ({
      recipe,
      name,
      tris: out.tris,
      closed: out.closed,
      check: out.check,
      size: out.max.map((v, i) => Math.round((v - out.min[i]) * 1e4) / 1e4),
      ...extra
    });
    const build = (recipe, name) => client.build(toScript(recipe), name);
    function failed(id, recipe, error) {
      const text = shortError(error?.message ?? error);
      log.push({ node: id, recipe, ok: false, text });
      const node = nodeById(id);
      if (amBuilder() && node && node.data?.status !== "error: " + text) api.toast(`Parametric part: ${text}`);
      noteStatus(id, "error: " + text);
    }
    const shared = makeLatestWins(
      (id, recipe) => build(recipe, String(nodeById(id)?.data?.name || "Parametric part")),
      async (id, recipe, out, error) => {
        const node = nodeById(id);
        if (!node || String(node.data?.recipe ?? "") !== recipe || !amBuilder()) return;
        if (error) return failed(id, recipe, error);
        const name = String(node.data?.name || "Parametric part");
        try {
          let uuid = String(node.data?.part ?? "");
          let obj = objectOf(uuid);
          if (!obj) {
            if (uuid) return;
            const at = Array.isArray(node.data?.at) && node.data.at.length === 3 && node.data.at.every(Number.isFinite) ? node.data.at : [0, 0, 0];
            const lift = out.min[1] < 0 ? -out.min[1] : 0;
            uuid = await api.placeModel(out.glb, { name, at: [at[0], at[1] + lift, at[2]], data: dataOf(recipe, name, out) });
            obj = objectOf(uuid);
            api.flow.setNodeData(id, { part: uuid }, { history: false });
          } else {
            const now = api.modelData(uuid);
            if (!now || now.converted || now.recipe === recipe) return;
            await api.replaceModel(uuid, out.glb, { data: dataOf(recipe, name, out), history: false });
          }
          const text = statusText(out, dataOf(recipe, name, out).size, worldBounds(objectOf(uuid)));
          log.push({ node: id, recipe, ok: true, text });
          noteStatus(id, text);
        } catch (e) {
          failed(id, recipe, e);
        }
      }
    );
    const local = makeLatestWins(
      (id, recipe) => build(recipe, "preview").then((out) => {
        const tri = glbTriangles(out.glb);
        return { ...out, positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
      }),
      (id, recipe, out, error) => {
        const node = nodeById(id);
        if (!node || !previewing(id) || String(node.data?.recipe ?? "") !== recipe) return;
        if (error) return;
        const obj = objectOf(String(node.data?.part ?? ""));
        if (obj) showOverlay(id, out, obj);
      }
    );
    const tried = /* @__PURE__ */ new Map();
    let roomKey = "";
    function scan() {
      const room = (api.peerIds?.() ?? []).map(String).sort().join(",");
      if (room !== roomKey) {
        roomKey = room;
        if (room) api.send?.({ op: "here", from: me() });
      }
      const nodes = api.flow.nodes(TYPE);
      const ids = new Set(nodes.map((n) => n.id));
      for (const id of [...overlays.keys()]) if (!ids.has(id)) dropOverlay(id);
      for (const id of [...tried.keys()]) if (!ids.has(id)) tried.delete(id), shared.drop(id), local.drop(id);
      const building = amBuilder();
      for (const n of nodes) {
        const recipe = String(n.data?.recipe ?? "");
        if (previewing(n.id)) {
          if (objectOf(String(n.data?.part ?? ""))) local.want(n.id, recipe);
          continue;
        }
        if (overlays.has(n.id)) dropOverlay(n.id);
        if (!building) continue;
        if (n.data?.convert === true || n.data?.restore === true) {
          commandFromNode(n);
          continue;
        }
        const uuid = String(n.data?.part ?? "");
        const obj = objectOf(uuid);
        const data = obj ? api.modelData(uuid) : null;
        if (obj && (!data || data.converted || data.recipe === recipe)) {
          tried.set(n.id, recipe);
          if (data && !data.converted) refreshBounds(n, obj, data);
          continue;
        }
        if (!obj && uuid) continue;
        if (tried.get(n.id) === recipe) continue;
        tried.set(n.id, recipe);
        shared.want(n.id, recipe);
      }
    }
    function refreshBounds(n, obj, data) {
      const st = String(n.data?.status ?? "");
      if (!st || st.startsWith("error") || st.startsWith("converted")) return;
      const text = statusText({ tris: data.tris, closed: data.closed, check: data.check }, data.size, worldBounds(obj));
      if (text !== st) noteStatus(n.id, text);
    }
    const docs = /* @__PURE__ */ new Set();
    async function applyRecipe(uuid, recipe, opts = {}) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      let out;
      try {
        out = await build(recipe, data.name || "Parametric part");
      } catch (e) {
        const message = shortError(
          /** @type {any} */
          e?.message ?? e
        );
        const m = /line (\d+)/.exec(message);
        return { error: { message, ...m ? { line: Number(m[1]) } : {} } };
      }
      const node = opts.objectStep ? null : nodeOfPart(uuid);
      const converted = opts.converted ?? false;
      if (node) tried.set(node.id, recipe);
      await api.replaceModel(uuid, out.glb, {
        data: dataOf(recipe, data.name || "Parametric part", out, converted ? { converted: true } : {}),
        label: opts.label ?? "Edit recipe",
        ...node ? { history: false } : {}
      });
      if (node && node.data?.recipe !== recipe) api.flow.setNodeData(node.id, { recipe });
      const status = statusText(out, dataOf(recipe, "", out).size, worldBounds(objectOf(uuid)));
      if (node) noteStatus(node.id, status);
      if (docs.has(uuid)) void api.openDocument({ key: uuid, text: recipe, apply: (t) => applyRecipe(uuid, t), raise: false });
      return { ok: true, status };
    }
    async function commandFromNode(n) {
      const uuid = String(n.data?.part ?? "");
      const restore = n.data?.restore === true;
      api.flow.setNodeData(n.id, { convert: false, restore: false }, { history: false });
      if (!objectOf(uuid)) return noteStatus(n.id, "error: the part is gone");
      const res = restore ? await restoreParametric(uuid) : await convertToMesh(uuid);
      if ("error" in res) noteStatus(n.id, "error: " + res.error.message);
    }
    async function convertToMesh(uuid) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      if (data.converted) return { ok: true, status: "already a mesh" };
      const res = await applyRecipe(uuid, data.recipe, { converted: true, label: "Convert to mesh", objectStep: true });
      const node = nodeOfPart(uuid);
      if (node && !("error" in res)) noteStatus(node.id, "converted to a mesh (recipe kept; restore: true rebuilds it)");
      return res;
    }
    async function restoreParametric(uuid) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      if (data.converted) api.toast("Restore parametric: mesh edits since the convert are replaced by the recipe (Ctrl+Z brings them back).");
      return applyRecipe(uuid, data.recipe, { converted: false, label: "Restore parametric", objectStep: true });
    }
    function openRecipe(uuid) {
      const data = api.modelData(uuid);
      if (!data) return;
      docs.add(uuid);
      void api.openDocument({
        key: uuid,
        title: `${data.name || "Parametric part"} recipe`,
        text: String(data.recipe ?? ""),
        apply: (text) => applyRecipe(uuid, text, { converted: false })
      });
    }
    async function exportPart(uuid, format) {
      const data = api.modelData(uuid);
      if (!data) return;
      try {
        const { bytes } = await client.exportAs(toScript(data.recipe), format);
        const name = `${String(data.name || "part").replace(/[^\w.-]+/g, "_")}.${format}`;
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1e4);
        api.toast(`Exported ${name}${data.converted ? " (from the kept recipe, not the edited mesh)" : ""}`);
      } catch (e) {
        api.toast(`Export failed: ${shortError(
          /** @type {any} */
          e?.message ?? e
        )}`);
      }
    }
    const mine = (uuid) => !!api.modelData(uuid);
    const isParametric = (uuid) => {
      const d = api.modelData(uuid);
      return !!d && !d.converted;
    };
    const isConverted = (uuid) => !!api.modelData(uuid)?.converted;
    const actions = [
      { id: "edit-recipe", label: "Edit recipe", icon: "code", tooltip: "Open the recipe in the Code tab; Save applies it (one undo step)", when: mine, open: openRecipe },
      { id: "restore", label: "Restore parametric", icon: "undo", tooltip: "Rebuild from the kept recipe; mesh edits since the convert are replaced", when: isConverted, open: (u) => void restoreParametric(u) },
      {
        id: "unwrap",
        label: "Unwrap UVs",
        icon: "grid",
        tooltip: "Adds | unwrap to the recipe",
        when: (u) => isParametric(u) && !/\bunwrap\b/.test(String(api.modelData(u)?.recipe)),
        open: (u) => void applyRecipe(u, withStep(String(api.modelData(u)?.recipe), "unwrap"), { label: "Unwrap UVs" })
      },
      {
        id: "simplify",
        label: "Simplify",
        icon: "minimize",
        tooltip: "Adds | decimate 0.5 (press again to halve it; edit the number in the recipe)",
        when: isParametric,
        open: (u) => {
          const recipe = String(api.modelData(u)?.recipe ?? "");
          const m = /decimate\(?\s*([\d.]+)\)?\s*$/.exec(recipe);
          const keep = m ? Math.max(0.05, Math.round(Number(m[1]) * 50) / 100) : 0.5;
          void applyRecipe(u, withStep(recipe, `decimate ${keep}`), { label: "Simplify" });
        }
      },
      { id: "export-step", label: "Export STEP", icon: "download", tooltip: "Download the part as STEP (CAD)", when: mine, open: (u) => void exportPart(u, "step") },
      { id: "export-3mf", label: "Export 3MF", icon: "download", tooltip: "Download the part as 3MF (3D print)", when: mine, open: (u) => void exportPart(u, "3mf") },
      { id: "export-stl", label: "Export STL", icon: "download", tooltip: "Download the part as STL", when: mine, open: (u) => void exportPart(u, "stl") },
      { id: "convert", label: "Convert to mesh", icon: "box", tooltip: "A normal editable mesh; the recipe is kept (Restore parametric)", when: isParametric, open: (u) => void convertToMesh(u) }
    ];
    for (const a of actions) api.registerObjectAction?.({ ...a, where: "inspector" });
    api.flow.onChange(scan);
    const timer = setInterval(scan, HELLO_MS);
    api.onUnload(() => clearInterval(timer));
    scan();
    live.debug = () => ({
      me: me(),
      builder: builder(),
      heard: [...heard.keys()],
      parts: api.flow.nodes(TYPE).map((n) => ({ node: n.id, part: n.data?.part ?? "", data: n.data?.part ? api.modelData(n.data.part) : null, status: n.data?.status })),
      overlays: [...overlays.keys()],
      docs: [...docs],
      shared: { ...shared.stats },
      local: { ...local.stats },
      worker: client.stats,
      log: log.slice(-10)
    });
    if (typeof window !== "undefined") {
      window.__parametricPart = {
        debug: () => live.debug?.(),
        applyRecipe,
        convertToMesh,
        restoreParametric,
        openRecipe
      };
    }
  }
};
function normalsOf(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  const acc = json.accessors[json.meshes[0].primitives[0].attributes.NORMAL];
  const bv = json.bufferViews[acc.bufferView];
  const start = glb.byteOffset + 20 + jsonLen + 8 + (bv.byteOffset ?? 0);
  return new Float32Array(glb.buffer.slice(start, start + acc.count * 12));
}
export {
  NODE_DOC,
  controlsFor,
  index_default as default,
  nodeRow,
  statusText
};
