// modules/parametric-modelling/src/recipe.js
var MAX_RECIPE = 2e3;
var LIMITS = { steps: 32, segments: 256, bevelSegments: 16, subsurf: 4, arrayCopies: 400 };
var SEGMENT_ARG = { sphere: 1, cyl: 2, cylinder: 2, cone: 3 };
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
  if (words[0] === "off") {
    if (words.length < 2) throw fail("'off' needs a step after it, like 'off bevel 0.05'");
    return { ...parseStep(words.slice(1).join(" ")), off: true };
  }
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
  if (parts.length > LIMITS.steps) throw fail(`the recipe has more than ${LIMITS.steps} steps`);
  const steps = [parseShape(head), ...parts.slice(1).map(parseStep)];
  checkLimits(steps);
  return steps;
}
function checkShape(shape) {
  const i = (
    /** @type {any} */
    SEGMENT_ARG[shape.op]
  );
  if (i !== void 0 && shape.args[i] > LIMITS.segments) throw fail(`${shape.op} takes at most ${LIMITS.segments} segments`);
}
function checkLimits(steps) {
  let levels = 0;
  let copies = 1;
  checkShape(
    /** @type {Shape} */
    steps[0]
  );
  for (const s of steps.slice(1)) {
    if (s.off) continue;
    if (s.shape) checkShape(s.shape);
    const op = canon(s.op);
    if (op === "bevel" && (s.args[1] ?? 0) > LIMITS.bevelSegments) throw fail(`bevel takes at most ${LIMITS.bevelSegments} segments`);
    if (op === "subsurf") levels += s.args[0] ?? 1;
    if (op === "array") copies *= Math.max(1, s.args[0] ?? 1);
  }
  if (levels > LIMITS.subsurf) throw fail(`subsurf adds at most ${LIMITS.subsurf} levels in one recipe`);
  if (copies > LIMITS.arrayCopies) throw fail(`array makes at most ${LIMITS.arrayCopies} copies in one recipe`);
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
  ), ...steps.slice(1).filter((s) => !s.off).map(stepCode)].join(" | ")}`;
}
function shapeText(s) {
  return [s.op, ...s.args.map(fmt), ...s.axis ? [s.axis] : [], ...s.at ? ["at", ...s.at.map(fmt)] : [], ...s.rot ? ["rot", ...s.rot.map(fmt)] : []].join(" ");
}
function serialise(steps) {
  return steps.map(
    (s, i) => i === 0 ? shapeText(
      /** @type {Shape} */
      s
    ) : (s.off ? "off " : "") + (s.shape ? `${s.op} ${shapeText(s.shape)}` : [s.op, ...s.args.map(fmt), ...s.flags ?? []].join(" "))
  ).join(" | ");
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
var ADD_STEPS = {
  bevel: "bevel 0.05 2",
  subsurf: "subsurf 1",
  shell: "shell 0.05",
  inset: "inset 0.05",
  array: "array 2 1.2 0 0",
  cut: "cut cyl 0.2 2",
  union: "union sphere 0.4 at 0 0.5 0"
};
function cardTitle(step, i) {
  const shape = step.shape ? ` ${step.shape.op}` : "";
  return `${i + 1} ${step.op}${shape}${step.off ? " (off)" : ""}`;
}
function stepCards(recipe) {
  const steps = parseSteps(recipe);
  if (!steps) return [];
  const sliders = stepControls(recipe);
  const rows = [];
  const last = steps.length - 1;
  steps.forEach((s, i) => {
    const group = cardTitle(s, i);
    if (i > 0) {
      if (i > 1) rows.push({ key: `up:${i}`, kind: "button", label: "Move step up", icon: "chevron-up", group });
      if (i < last) rows.push({ key: `down:${i}`, kind: "button", label: "Move step down", icon: "chevron-down", group });
      rows.push({ key: `off:${i}`, kind: "button", label: s.off ? "Switch step on" : "Switch step off", icon: s.off ? "eye-off" : "eye", group });
      rows.push({ key: `del:${i}`, kind: "button", label: "Remove step", icon: "trash-2", group });
    }
    for (const r of sliders) if (r.key.startsWith(`step${i}.`)) rows.push({ key: r.key, kind: "range", label: r.label.replace(/^\d+ \S+ /, ""), group, min: r.min, max: r.max, step: r.step, value: r.value });
  });
  if (steps.length < 32) for (const op of Object.keys(ADD_STEPS)) rows.push({ key: `add:${op}`, kind: "button", label: `Add ${op}`, group: "Add step", tooltip: `Adds | ${/** @type {any} */
  ADD_STEPS[op]}` });
  return rows;
}
function applyControl(recipe, key, value) {
  const steps = parseSteps(recipe);
  if (!steps) return null;
  const m = /^step(\d+)\.([a-z]+)(\d+)$/.exec(key);
  if (m) {
    const before = String(recipe ?? "");
    const next = setStepArg(recipe, Number(m[1]), m[2], Number(m[3]), Number(value));
    return next === before && !parseSteps(before) ? null : next;
  }
  const b = /^(up|down|off|del):(\d+)$/.exec(key);
  if (b) {
    const i = Number(b[2]);
    if (i < 1 || i >= steps.length) return null;
    if (b[1] === "up" && i > 1) [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
    else if (b[1] === "down" && i < steps.length - 1) [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
    else if (b[1] === "off") steps[i].off = !/** @type {any} */
    steps[i].off;
    else if (b[1] === "del") steps.splice(i, 1);
    else return null;
    return serialise(steps);
  }
  const a = /^add:([a-z]+)$/.exec(key);
  if (a && Object.hasOwn(ADD_STEPS, a[1])) return `${serialise(steps)} | ${/** @type {any} */
  ADD_STEPS[a[1]]}`;
  return null;
}
var MOVES = /* @__PURE__ */ new Set(["translate", "move", "rotate", "rot", "scale", "array", "mirror"]);
function stepHandles(recipe) {
  const steps = parseSteps(recipe);
  if (!steps) return [];
  const s0 = steps[0];
  if (s0.at || s0.rot || s0.axis && s0.axis !== "y") return [];
  if (steps.slice(1).some((s) => !s.off && MOVES.has(s.op))) return [];
  const a = s0.args;
  const k = (j) => `step0.a${j}`;
  const out = [];
  const op = canon(s0.op);
  if (op === "box") {
    const [w, h = w, d = w] = a;
    if (a.length === 1) out.push({ key: k(0), origin: [w / 2, 0, 0], dir: [1, 0, 0], perUnit: 2 });
    else {
      out.push({ key: k(0), origin: [w / 2, 0, 0], dir: [1, 0, 0], perUnit: 2 });
      if (a.length > 1) out.push({ key: k(1), origin: [0, h / 2, 0], dir: [0, 1, 0], perUnit: 2 });
      if (a.length > 2) out.push({ key: k(2), origin: [0, 0, d / 2], dir: [0, 0, 1], perUnit: 2 });
    }
  } else if (op === "sphere" || op === "icosphere") out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
  else if (op === "cyl") {
    out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
    if (a.length > 1) out.push({ key: k(1), origin: [0, a[1] / 2, 0], dir: [0, 1, 0], perUnit: 2 });
  } else if (op === "cone") {
    const h = a[2] ?? 1;
    out.push({ key: k(0), origin: [a[0], -h / 2, 0], dir: [1, 0, 0], perUnit: 1 });
    if (a.length > 1) out.push({ key: k(1), origin: [a[1], h / 2, 0], dir: [1, 0, 0], perUnit: 1 });
    if (a.length > 2) out.push({ key: k(2), origin: [0, h / 2, 0], dir: [0, 1, 0], perUnit: 2 });
  } else if (op === "pipe") {
    out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
    if (a.length > 1) out.push({ key: k(1), origin: [0, 0, a[1]], dir: [0, 0, 1], perUnit: 1 });
    if (a.length > 2) out.push({ key: k(2), origin: [0, a[2] / 2, 0], dir: [0, 1, 0], perUnit: 2 });
  } else if (op === "torus") {
    out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
    if (a.length > 1) out.push({ key: k(1), origin: [0, a[1], a[0]], dir: [0, 1, 0], perUnit: 1 });
  }
  return out.filter((h) => h.origin.every(Number.isFinite));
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

// modules/parametric-modelling/src/templates.js
var TEMPLATES = {
  mug: "cyl 0.4 0.9 48 | union torus 0.22 0.05 rot 90 0 0 at 0.45 0 0 | cut cyl 0.35 0.9 48 at 0 0.08 0",
  bolt: "cyl 0.18 0.12 6 | bevel 0.01 | move 0 0.56 0 | union cyl 0.08 1 24",
  pipe: "pipe 0.3 0.25 2 | rotate 0 0 90",
  frame: "box 1 1.4 0.06 | cut box 0.8 1.2 0.2 | bevel 0.01 2",
  "table leg": "cone 0.05 0.035 0.72 24 | union box 0.14 0.06 0.14 at 0 0.33 0",
  "blank box": "box 1 1 1 | bevel 0.02 2"
};

// modules/parametric-modelling/src/index.js
var MODULE_NAME = "Parametric modelling";
var SET_TYPE = "setpartvalue";
var live = {
  /** @type {null | ((data: any, ctx: any) => void)} */
  setValue: null
};
var SET_DOC = "Play time: sets number N (1 = the first number in the recipe) of a parametric part to value (or the wired value); every peer rebuilds its own copy, Stop restores. part = the object (empty = this graph's object).";
function numbersOf(recipe) {
  return stepControls(recipe).map((row, i) => ({ n: i + 1, label: row.label, value: row.value }));
}
function withNumber(recipe, n, value) {
  const row = stepControls(recipe)[Math.round(n) - 1];
  if (!row || !Number.isFinite(value)) return String(recipe ?? "");
  return row.write(value).recipe;
}
var setRow = {
  type: SET_TYPE,
  group: "Modules",
  label: "Set part value",
  def: {
    doc: SET_DOC,
    params: { part: "", number: 1, value: 0 },
    controls: [
      { key: "part", kind: "object" },
      { key: "number", kind: "range", min: 1, max: 48, step: 1 },
      { key: "value", kind: "number" }
    ],
    inputs: { value: { id: "value", type: "number" } },
    /** @param {any} _inputs @param {any} data @param {any} ctx */
    run: (_inputs, data, ctx) => live.setValue?.(data, ctx)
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
function pointOf(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map(Number) : null;
}
function restingAt(point, min) {
  return [point[0], point[1] - Math.min(0, min[1]), point[2]];
}
var index_default = {
  id: "parametric-modelling",
  name: MODULE_NAME,
  version: "1.3.0",
  sdk: 2,
  description: 'Add \u25B8 Parametric part (mug, bolt, pipe, frame, table leg, box): a real object from a recipe like "box 1 0.5 1 | bevel 0.05 3"; Edit recipe in the Inspector opens it in Code and rebuilds it in place. Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL), in a Web Worker.',
  provides: { nodes: [setRow] },
  /** @param {any} api */
  register(api) {
    if (typeof api.replaceModel !== "function" || typeof api.modelData !== "function" || !api.THREE) {
      api.toast(`${MODULE_NAME} needs a newer app build (api.replaceModel is missing).`);
      return;
    }
    const THREE = api.THREE;
    const client = makeWorkerClient(api);
    const log = (
      /** @type {{what: string, recipe: string, ok: boolean, text: string}[]} */
      []
    );
    const objectOf = (uuid) => uuid ? api.objectsGroup?.()?.getObjectByProperty?.("uuid", String(uuid)) ?? null : null;
    function worldBounds(obj) {
      if (!obj) return null;
      const box = new THREE.Box3().setFromObject(obj);
      return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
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
    function errorOf(e) {
      const message = shortError(e?.message ?? e);
      const m = /line (\d+)/.exec(message);
      return { message, ...m ? { line: Number(m[1]) } : {} };
    }
    async function createPart(spec) {
      const template = spec.template ? String(spec.template) : "";
      if (template && !(template in TEMPLATES)) return { error: { message: `template: ${Object.keys(TEMPLATES).join(", ")}` } };
      const recipe = String(spec.recipe || (template ? (
        /** @type {any} */
        TEMPLATES[template]
      ) : "")).trim();
      if (!recipe) return { error: { message: "an empty recipe" } };
      const name = String(spec.name || (template ? template[0].toUpperCase() + template.slice(1) : "Parametric part")).slice(0, 80);
      let out;
      try {
        out = await build(recipe, name);
      } catch (e) {
        const error = errorOf(e);
        log.push({ what: "create", recipe, ok: false, text: error.message });
        return { error };
      }
      const pos = pointOf(spec.position);
      const click = pointOf(spec.point);
      const at = pos ?? (click ? restingAt(click, out.min) : [0, 0, 0]);
      const uuid = await api.placeModel(out.glb, { name, at, data: dataOf(recipe, name, out) });
      const status = statusText(out, dataOf(recipe, name, out).size, worldBounds(objectOf(uuid)));
      log.push({ what: "create", recipe, ok: true, text: status });
      return { uuid, status };
    }
    const docs = /* @__PURE__ */ new Set();
    async function applyRecipe(uuid, recipe, opts = {}) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      if (playing.size || api.isPlaying?.()) return { error: { message: "stop Play first: the recipe changes while the game is stopped" } };
      let out;
      try {
        out = await build(recipe, data.name || "Parametric part");
      } catch (e) {
        const error = errorOf(e);
        log.push({ what: "apply", recipe, ok: false, text: error.message });
        return { error };
      }
      const converted = opts.converted ?? false;
      await api.replaceModel(uuid, out.glb, {
        data: dataOf(recipe, data.name || "Parametric part", out, converted ? { converted: true } : {}),
        label: opts.label ?? "Edit recipe"
      });
      const status = statusText(out, dataOf(recipe, "", out).size, worldBounds(objectOf(uuid)));
      log.push({ what: opts.label ?? "apply", recipe, ok: true, text: status });
      if (docs.has(uuid)) void api.openDocument?.({ key: uuid, text: recipe, apply: (t) => applyRecipe(uuid, t), raise: false });
      return { ok: true, uuid, status };
    }
    async function convertToMesh(uuid) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      if (data.converted) return { ok: true, uuid, status: "already a mesh (recipe kept)" };
      const res = await applyRecipe(uuid, data.recipe, { converted: true, label: "Convert to mesh" });
      return "error" in res ? res : { ...res, status: 'converted to a mesh (recipe kept; parametric: "restore" rebuilds it). ' + res.status };
    }
    async function restoreParametric(uuid) {
      const data = api.modelData(uuid);
      if (!data) return { error: { message: "this object is not a parametric part" } };
      if (data.converted) api.toast("Restore parametric: mesh edits since the convert are replaced by the recipe (Ctrl+Z brings them back).");
      return applyRecipe(uuid, data.recipe, { converted: false, label: "Restore parametric" });
    }
    function openRecipe(uuid) {
      const data = api.modelData(uuid);
      if (!data || typeof api.openDocument !== "function") return;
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
    for (const template of Object.keys(TEMPLATES)) {
      api.registerAddItem?.({
        id: "add-" + template.replace(/\s+/g, "-"),
        group: "Parametric part",
        label: template[0].toUpperCase() + template.slice(1),
        tooltip: `A parametric ${template}: Edit recipe in the Inspector changes it`,
        place: async (point) => {
          const res = await createPart({ template, point });
          if ("error" in res) api.toast(`Parametric part: ${res.error.message}`);
          else api.selectObject?.(res.uuid);
          return res;
        }
      });
    }
    api.registerRecipeMaker?.({
      /** @param {any} spec */
      create: async (spec) => {
        const res = await createPart({ recipe: spec?.recipe, template: spec?.template, name: spec?.name, position: spec?.position });
        return "error" in res ? { error: res.error.message } : res;
      },
      /** @param {string} uuid @param {any} spec */
      edit: async (uuid, spec) => {
        const data = api.modelData(uuid);
        if (!data) return { error: "not a parametric part" };
        let res;
        if (spec?.parametric === "convert") res = await convertToMesh(uuid);
        else if (spec?.parametric === "restore") res = await restoreParametric(uuid);
        if (res && "error" in res) return { error: res.error.message };
        if (typeof spec?.recipe === "string") {
          res = await applyRecipe(uuid, spec.recipe, { converted: false });
          if ("error" in res) return { error: res.error.message + (res.error.line ? ` (line ${res.error.line})` : "") };
        }
        if (!res) {
          const obj = objectOf(uuid);
          return { uuid, recipe: data.recipe, status: statusText({ tris: data.tris, closed: data.closed, check: data.check }, data.size, worldBounds(obj)) + (data.converted ? " (converted)" : "") };
        }
        return { uuid, status: res.status, recipe: api.modelData(uuid)?.recipe };
      }
    });
    const playing = /* @__PURE__ */ new Map();
    let playGroup = null;
    function playRoot() {
      if (playGroup?.parent) return playGroup;
      const scene = api.scene?.();
      if (!scene) return null;
      playGroup = new THREE.Group();
      playGroup.name = "parametric-modelling-play";
      playGroup.userData.__localOnly = true;
      scene.add(playGroup);
      return playGroup;
    }
    const local = makeLatestWins(
      (uuid, recipe) => build(recipe, "play").then((out) => {
        const tri = glbTriangles(out.glb);
        return { positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
      }),
      (uuid, recipe, out, error) => {
        const p = playing.get(uuid);
        if (!p || error || !out || !api.isPlaying?.()) return;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(out.positions, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(out.normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        if (p.display) {
          p.display.geometry.dispose();
          p.display.geometry = geometry;
        } else {
          const root = playRoot();
          if (!root) return geometry.dispose();
          p.display = new THREE.Mesh(geometry, p.mesh.material);
          p.display.name = "parametric-play:" + uuid;
          p.display.matrixAutoUpdate = false;
          p.display.castShadow = p.mesh.castShadow;
          p.display.receiveShadow = p.mesh.receiveShadow;
          root.add(p.display);
          follow(p);
          p.mesh.geometry.setDrawRange(0, 0);
        }
        p.shown = recipe;
        api.requestRender?.();
      }
    );
    function meshOf(obj) {
      let found = null;
      obj?.traverse?.((m) => {
        if (!found && m.isMesh) found = m;
      });
      return found;
    }
    function follow(p) {
      if (!p.display) return;
      p.mesh.updateWorldMatrix(true, false);
      p.display.parent?.updateWorldMatrix(true, false);
      p.display.matrix.copy(p.display.parent.matrixWorld).invert().multiply(p.mesh.matrixWorld);
      p.display.matrixWorldNeedsUpdate = true;
      p.display.visible = p.mesh.visible;
    }
    function stopPlaying() {
      for (const [uuid, p] of playing) {
        p.mesh.geometry.setDrawRange(p.drawRange.start, p.drawRange.count);
        if (p.display) {
          p.display.removeFromParent();
          p.display.geometry.dispose();
        }
        local.drop(uuid);
      }
      playing.clear();
      playGroup?.removeFromParent();
      playGroup = null;
      api.requestRender?.();
    }
    live.setValue = (data, ctx) => {
      if (!api.isPlaying?.()) return;
      const uuid = String(data?.part || ctx?.object?.uuid || "");
      const model = api.modelData(uuid);
      if (!model || model.converted) return;
      let p = playing.get(uuid);
      if (!p) {
        if (previews.size) for (const u of [...previews.keys()]) endPreview(u);
        const mesh = meshOf(objectOf(uuid));
        if (!mesh) return;
        p = { mesh, drawRange: { ...mesh.geometry.drawRange }, display: null, recipe: String(model.recipe), values: /* @__PURE__ */ new Map(), shown: String(model.recipe) };
        playing.set(uuid, p);
      }
      const n = Math.round(Number(data?.number) || 1);
      const value = Number(data?.value);
      if (!Number.isFinite(value)) return;
      p.values.set(n, value);
      let recipe = p.recipe;
      for (const [k, v] of p.values) recipe = withNumber(recipe, k, v);
      if (recipe !== p.shown && recipe !== local.wanted?.(uuid)) local.want(uuid, recipe);
    };
    const previews = /* @__PURE__ */ new Map();
    let unloaded = false;
    const preview = makeLatestWins(
      (uuid, recipe) => build(recipe, "preview").then((out) => {
        const tri = glbTriangles(out.glb);
        return { positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
      }),
      (uuid, recipe, out, error) => {
        const p = previews.get(uuid);
        if (!p || error || !out || api.isPlaying?.()) return;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(out.positions, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(out.normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        if (p.display) {
          p.display.geometry.dispose();
          p.display.geometry = geometry;
        } else {
          const root = playRoot();
          if (!root) return geometry.dispose();
          p.display = new THREE.Mesh(geometry, p.mesh.material);
          p.display.name = "parametric-preview:" + uuid;
          p.display.matrixAutoUpdate = false;
          root.add(p.display);
          follow(p);
          p.mesh.geometry.setDrawRange(0, 0);
        }
        p.shown = recipe;
        api.requestRender?.();
      }
    );
    function endPreview(uuid) {
      const p = previews.get(uuid);
      if (!p) return;
      previews.delete(uuid);
      preview.drop(uuid);
      p.mesh.geometry?.setDrawRange(p.drawRange.start, p.drawRange.count);
      if (p.display) {
        p.display.removeFromParent();
        p.display.geometry.dispose();
      }
      api.requestRender?.();
    }
    function showPreview(uuid, recipe) {
      if (unloaded || api.isPlaying?.()) return;
      let p = previews.get(uuid);
      if (!p) {
        const mesh = meshOf(objectOf(uuid));
        if (!mesh) return;
        p = { mesh, drawRange: { ...mesh.geometry.drawRange }, display: null, shown: "" };
        previews.set(uuid, p);
      }
      if (recipe !== p.shown && recipe !== preview.wanted?.(uuid)) preview.want(uuid, recipe);
    }
    const editable = (uuid) => {
      const d = api.modelData(uuid);
      return d && !d.converted && typeof d.recipe === "string" ? d.recipe : null;
    };
    api.registerObjectControls?.({
      id: "steps",
      label: MODULE_NAME,
      when: (u) => editable(u) !== null,
      rows: (u) => stepCards(editable(u)),
      handles: (u) => stepHandles(editable(u)),
      preview: (u, key, value) => {
        const recipe = editable(u);
        const next = recipe === null ? null : applyControl(recipe, key, value);
        if (next === null || next === recipe) endPreview(u);
        else showPreview(u, next);
      },
      commit: async (u, key, value) => {
        const recipe = editable(u);
        const next = recipe === null ? null : applyControl(recipe, key, value);
        if (next === null || next === recipe) return endPreview(u);
        try {
          const res = await applyRecipe(u, next, { label: "Recipe step" });
          if (res && "error" in res) api.toast(`Parametric part: ${res.error.message}`);
        } finally {
          endPreview(u);
        }
      }
    });
    api.registerFrameTask?.(() => {
      for (const p of playing.values()) follow(p);
      for (const [u, p] of previews) {
        if (api.isPlaying?.() || meshOf(objectOf(u)) !== p.mesh) endPreview(u);
        else follow(p);
      }
    });
    const timer = setInterval(() => {
      if (playing.size && !api.isPlaying?.()) stopPlaying();
    }, 250);
    api.onUnload(() => {
      clearInterval(timer);
      unloaded = true;
      for (const u of [...previews.keys()]) endPreview(u);
      stopPlaying();
    });
    function playShown() {
      const out = {};
      for (const [uuid, p] of playing) {
        if (!p.display) {
          out[uuid] = null;
          continue;
        }
        p.display.updateMatrixWorld(true);
        out[uuid] = new THREE.Box3().setFromObject(p.display).getSize(new THREE.Vector3()).toArray();
      }
      return out;
    }
    if (typeof window !== "undefined") {
      window.__parametricPart = {
        debug: () => ({ docs: [...docs], playing: [...playing.keys()], previews: [...previews.keys()], shown: playShown(), local: { ...local.stats }, worker: client.stats, log: log.slice(-10) }),
        createPart,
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
  SET_DOC,
  index_default as default,
  numbersOf,
  pointOf,
  restingAt,
  setRow,
  statusText,
  withNumber
};
