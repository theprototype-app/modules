// modules/parametric-modelling/src/recipe.js
var MAX_RECIPE = 2e3;
var PRIMITIVES = {
  box: [1, 1, 1],
  sphere: [0.5],
  cyl: [0.5, 1],
  cylinder: [0.5, 1],
  cone: [0.5, 0, 1],
  torus: [0.4, 0.1],
  icosphere: [0.5]
};
var ALIASES = { move: "translate", subtract: "cut", minus: "cut", plus: "union", round: "bevel" };
var BLOCKED = /* @__PURE__ */ new Set(["load", "import", "load_scene", "load_solid"]);
var NAME = /^[a-z_][a-z0-9_]*$/;
var NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
function fail(msg) {
  const e = new Error(msg);
  e.name = "RecipeError";
  return e;
}
function primitive(words) {
  const [name, ...rest] = words;
  if (!Object.hasOwn(PRIMITIVES, name)) throw fail(`unknown shape '${name}' (try ${Object.keys(PRIMITIVES).join(", ")})`);
  for (const w of rest) if (!NUM.test(w)) throw fail(`'${w}' after ${name} is not a number`);
  const args = rest.length ? rest : PRIMITIVES[
    /** @type {keyof typeof PRIMITIVES} */
    name
  ].map(String);
  return `${name}(${args.join(", ")})`;
}
function op(step) {
  const words = step.split(/\s+/).filter(Boolean);
  if (!words.length) throw fail("an empty step between two |");
  const name = ALIASES[
    /** @type {keyof typeof ALIASES} */
    words[0]
  ] ?? words[0];
  if (!NAME.test(name)) throw fail(`'${words[0]}' is not a step name`);
  if (BLOCKED.has(name)) throw fail(`'${name}' is not allowed in a recipe`);
  const rest = words.slice(1);
  if (rest.length && Object.hasOwn(PRIMITIVES, rest[0])) return `${name}(${primitive(rest)})`;
  for (const w of rest) if (!NUM.test(w)) throw fail(`'${w}' in step '${step}' is not a number`);
  if (name === "bevel" || name === "inset") return `${name}(all, ${rest.length ? rest.join(", ") : "0.05"})`;
  return `${name}(${rest.join(", ")})`;
}
function toScript(text) {
  const src = String(text ?? "").trim();
  if (!src) throw fail('the recipe is empty (try "box | bevel 0.05")');
  if (src.length > MAX_RECIPE) throw fail(`the recipe is longer than ${MAX_RECIPE} characters`);
  const lowered = src.toLowerCase();
  for (const name of BLOCKED) if (new RegExp(`(^|[^a-z0-9_])${name}\\s*\\(`).test(lowered)) throw fail(`'${name}' is not allowed in a recipe`);
  if (src.includes("(")) {
    return /^\s*[A-Za-z_]\w*\s*=(?!=)/m.test(src) ? src : `p = ${src}`;
  }
  const steps = lowered.split("|").map((s) => s.trim());
  const head = steps[0].split(/\s+/).filter(Boolean);
  if (!head.length) throw fail("the recipe starts with | (start with a shape, like box)");
  return `p = ${[primitive(head), ...steps.slice(1).map(op)].join(" | ")}`;
}
function shortError(message) {
  let s = String(message ?? "unknown error").replace(/;\s*accepted:.*$/s, "");
  if (s.length > 200) s = s.slice(0, 197) + "...";
  return s;
}

// modules/parametric-modelling/src/steps.js
var NUM2 = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
var SAME = { move: "translate", round: "bevel", subtract: "cut", minus: "cut", plus: "union", cylinder: "cyl" };
var STEP_DEFAULTS = { bevel: [0.05], inset: [0.05] };
var ARGS = {
  box: [["width", 0.05, 5, 0.01], ["depth", 0.05, 5, 0.01], ["height", 0.05, 5, 0.01]],
  sphere: [["radius", 0.05, 3, 0.01]],
  icosphere: [["radius", 0.05, 3, 0.01]],
  cyl: [["radius", 0.02, 3, 0.01], ["height", 0.05, 5, 0.01]],
  cone: [["bottom radius", 0, 3, 0.01], ["top radius", 0, 3, 0.01], ["height", 0.05, 5, 0.01]],
  torus: [["ring radius", 0.05, 3, 0.01], ["tube radius", 0.01, 1, 5e-3]],
  bevel: [["amount", 0, 0.5, 5e-3]],
  inset: [["amount", 0, 0.5, 5e-3]],
  shell: [["thickness", 5e-3, 0.5, 5e-3]],
  translate: [["x", -5, 5, 0.01], ["y", -5, 5, 0.01], ["z", -5, 5, 0.01]],
  rotate: [["x deg", -180, 180, 1], ["y deg", -180, 180, 1], ["z deg", -180, 180, 1]],
  scale: [["x", 0.05, 5, 0.01], ["y", 0.05, 5, 0.01], ["z", 0.05, 5, 0.01]],
  subsurf: [["levels", 0, 4, 1]]
};
var MAX_SLIDERS = 48;
var canon = (word) => (
  /** @type {any} */
  SAME[word] ?? word
);
function shapeOf(words) {
  const [op2, ...rest] = words;
  if (!op2 || !Object.hasOwn(PRIMITIVES, op2) || !rest.every((w) => NUM2.test(w))) return null;
  const args = rest.length ? rest.map(Number) : [...PRIMITIVES[
    /** @type {keyof typeof PRIMITIVES} */
    op2
  ]];
  return { op: op2, args };
}
function parseSteps(text) {
  const src = String(text ?? "").trim().toLowerCase();
  if (!src || src.includes("(")) return null;
  const parts = src.split("|").map((s) => s.trim().split(/\s+/).filter(Boolean));
  const head = shapeOf(parts[0]);
  if (!head) return null;
  const steps = [head];
  for (const words of parts.slice(1)) {
    if (!words.length) return null;
    const [op2, ...rest] = words;
    if (rest.length && Object.hasOwn(PRIMITIVES, rest[0])) {
      const shape = shapeOf(rest);
      if (!shape) return null;
      steps.push({ op: op2, args: [], shape });
      continue;
    }
    if (!rest.every((w) => NUM2.test(w))) return null;
    const fill = (
      /** @type {any} */
      STEP_DEFAULTS[canon(op2)]
    );
    steps.push({ op: op2, args: rest.length ? rest.map(Number) : fill ? [...fill] : [] });
  }
  return steps;
}
function fmt(n) {
  const v = Math.round(n * 1e4) / 1e4;
  return Object.is(v, -0) ? "0" : String(v);
}
function serialiseSteps(steps) {
  return steps.map((s) => [s.op, ...s.args.map(fmt), ...s.shape ? [s.shape.op, ...s.shape.args.map(fmt)] : []].join(" ")).join(" | ");
}
function rangeOf(op2, j, value) {
  const row = (
    /** @type {any} */
    ARGS[canon(op2)]?.[j]
  );
  let [label, min, max, step] = row ?? [`value ${j + 1}`, Math.min(0, value * 2), Math.max(1, Math.abs(value) * 2), 0.01];
  min = Math.min(min, value);
  max = Math.max(max, value);
  return { label, min, max, step };
}
function stepControls(recipe) {
  const steps = parseSteps(recipe);
  if (!steps) return [];
  const rows = [];
  const add = (i, where, j, op2, value) => {
    if (rows.length >= MAX_SLIDERS) return;
    const r = rangeOf(op2, j, value);
    rows.push({
      key: `step${i}.${where}${j}`,
      kind: (
        /** @type {'range'} */
        "range"
      ),
      label: `${i + 1} ${op2} ${r.label}`,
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
    s.args.forEach((v, j) => add(i, "a", j, s.op, v));
    s.shape?.args.forEach((v, j) => add(i, "s", j, s.shape.op, v));
  });
  return rows;
}
function setStepArg(recipe, i, where, j, value) {
  const steps = parseSteps(recipe);
  const step = steps?.[i];
  const args = where === "s" ? step?.shape?.args : step?.args;
  if (!steps || !args || j >= args.length || !Number.isFinite(value)) return String(recipe ?? "");
  args[j] = value;
  return serialiseSteps(steps);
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
  function call(op2, body, limit) {
    if (!worker) return Promise.reject(new Error("the sculpt worker is not running"));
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
      worker.postMessage({ id, op: op2, ...body });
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
      kill(String(event.message ?? "the sculpt worker stopped"));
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
    /** @param {string} code a sculta script @returns {Promise<{glb: Uint8Array, tris: number, watertight: boolean, parts: number, bboxMin: number[], bboxMax: number[]}>} */
    async build(code) {
      await ensure();
      stats.builds++;
      try {
        return await call("build", { code }, timeoutMs);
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
  function slot(key) {
    let s = slots.get(key);
    if (!s) slots.set(key, s = { running: null, waiting: null, wanted: "", timer: null });
    return s;
  }
  async function pump(key) {
    const s = slot(key);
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
      const s = slot(key);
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

// modules/parametric-modelling/src/index.js
var TYPE = "parametricpart";
var GROUP = "parametric-live";
var HELLO_MS = 1500;
var STATUS_QUIET_MS = 400;
var live = {
  /** @type {null | (() => any)} */
  debug: null
};
function controlsFor(data) {
  const rows = (
    /** @type {any[]} */
    stepControls(data?.recipe)
  );
  rows.push({
    key: "bake",
    kind: "toggle",
    label: "Bake to a mesh",
    group: "Bake",
    value: false,
    doc: "Places the part as a normal mesh; the node stops rebuilding it.",
    write: (v) => v ? { bake: true } : null
  });
  return rows;
}
var nodeRow = {
  type: TYPE,
  group: "Modules",
  label: "Sculpt part",
  def: {
    doc: 'A live solid part from a recipe: a shape, then steps after |, e.g. "box 1 1 2 | bevel 0.05 | cut sphere 0.6". Shapes: box, sphere, cyl, cone, torus. Steps: bevel, shell, cut, union, move, rotate, scale, subsurf. Each number is a slider. Set bake: true to turn it into a normal mesh.',
    // written by the module, never by a person: status (the builder's last result, no undo step),
    // baked (the placed mesh's uuid). Left out of params so Properties shows no edit row for baked
    params: { recipe: "box | bevel 0.05", name: "Parametric part", status: "" },
    controlsFor,
    outputs: { part: { id: "part", type: "object" } },
    /** @param {any} _inputs @param {Record<string, any>} params */
    eval: (_inputs, params) => ({ part: params.baked || void 0 })
  }
};
var index_default = {
  id: "parametric-modelling",
  name: "Sculpt part",
  version: "1.1.0",
  sdk: 2,
  description: 'A Sculpt part node: type a recipe like "box | bevel 0.05 | shell 0.02", drag its numbers, and a solid part follows live; Bake makes it a normal mesh. Built with sculta (GPL) in a Web Worker.',
  provides: { nodes: [nodeRow] },
  /** @param {any} api */
  register(api) {
    if (typeof api.placeModel !== "function" || typeof api.assetUrl !== "function" || !api.flow?.onChange || !api.THREE) {
      api.toast("Sculpt part needs a newer app build (api.placeModel is missing).");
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
    const group = new THREE.Group();
    group.name = GROUP;
    api.scene?.()?.add(group);
    api.registerSystemGroup?.(GROUP);
    api.registerListedGroup?.(GROUP, { label: "Sculpt parts (live)" });
    const material = new THREE.MeshStandardMaterial({ color: 12106948, roughness: 0.55, metalness: 0.05 });
    const shown = /* @__PURE__ */ new Map();
    const tried = /* @__PURE__ */ new Map();
    const statusOf = /* @__PURE__ */ new Map();
    const baking = /* @__PURE__ */ new Set();
    const statusTimers = /* @__PURE__ */ new Map();
    function removeLive(id) {
      const s = shown.get(id);
      if (s) {
        group.remove(s.mesh);
        s.mesh.geometry.dispose();
        shown.delete(id);
      }
      tried.delete(id);
      latest.drop(id);
    }
    api.onSceneClear?.(() => {
      for (const id of [...shown.keys()]) removeLive(id);
    });
    api.onUnload(() => {
      for (const id of [...shown.keys()]) removeLive(id);
      material.dispose();
      for (const t of statusTimers.values()) clearTimeout(t);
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
    api.onMessage?.((msg) => {
      if (msg?.op !== "here" || !msg.from || msg.from === me()) return;
      const isNew = !heard.has(msg.from);
      heard.set(String(msg.from), Date.now());
      if (isNew && !msg.reply) api.send({ op: "here", from: me(), reply: true });
      scan();
    });
    api.send?.({ op: "here", from: me() });
    const nodeById = (id) => api.flow.nodes(TYPE).find((n) => n.id === id) ?? null;
    const isBaked = (node) => {
      const uuid = node?.data?.baked;
      return !!uuid && !!api.objectsGroup?.()?.getObjectByProperty?.("uuid", String(uuid));
    };
    const baseOf = (node) => {
      const at = node?.data?.at;
      return Array.isArray(at) && at.length === 3 && at.every(Number.isFinite) ? at : [0, 0, 0];
    };
    function noteStatus(id, text) {
      statusOf.set(id, text);
      if (builder() !== me()) return;
      clearTimeout(statusTimers.get(id));
      statusTimers.set(
        id,
        setTimeout(() => {
          statusTimers.delete(id);
          const node = nodeById(id);
          const now = statusOf.get(id);
          if (node && now !== void 0 && node.data?.status !== now) api.flow.setNodeData(id, { status: now }, { history: false });
        }, STATUS_QUIET_MS)
      );
    }
    const latest = makeLatestWins(
      (_id, recipe) => client.build(toScript(recipe)),
      (id, recipe, out, error) => {
        const node = nodeById(id);
        if (!node || isBaked(node)) return removeLive(id);
        if (error) {
          const text2 = shortError(
            /** @type {any} */
            error?.message ?? error
          );
          log.push({ node: id, recipe, ok: false, text: text2 });
          if (builder() === me() && statusOf.get(id) !== "error: " + text2) api.toast(`Sculpt part: ${text2}`);
          noteStatus(id, "error: " + text2);
          return;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(out.positions, 3));
        geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        const lift = Number.isFinite(box.min.y) ? -box.min.y : 0;
        let s = shown.get(id);
        if (s) {
          s.mesh.geometry.dispose();
          s.mesh.geometry = geometry;
        } else {
          const mesh = new THREE.Mesh(geometry, material);
          mesh.name = "Sculpt part (live)";
          mesh.userData.sculptNode = id;
          mesh.castShadow = mesh.receiveShadow = true;
          group.add(mesh);
          s = /** @type {any} */
          { mesh };
          shown.set(
            id,
            /** @type {any} */
            s
          );
        }
        const at = baseOf(node);
        s.mesh.position.set(at[0], at[1] + lift, at[2]);
        Object.assign(s, {
          recipe,
          lift,
          glb: out.glb,
          tris: out.tris,
          watertight: out.watertight,
          size: [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]
        });
        api.requestRender?.();
        const text = `live: ${out.tris} triangles${out.watertight ? ", closed" : ", NOT closed"}`;
        log.push({ node: id, recipe, ok: true, text });
        noteStatus(id, text);
      }
    );
    async function bake(node) {
      const id = node.id;
      baking.add(id);
      const recipe = String(node.data?.recipe ?? "");
      try {
        let s = shown.get(id);
        const out = s && s.recipe === recipe ? s : await client.build(toScript(recipe));
        const lift = s && s.recipe === recipe ? s.lift : -(out.bboxMin?.[2] ?? 0);
        const at = baseOf(node);
        const uuid = await api.placeModel(out.glb, { name: String(node.data?.name || "Parametric part"), at: [at[0], at[1] + (Number.isFinite(lift) ? lift : 0), at[2]] });
        const status = `baked: ${out.tris} triangles${out.watertight ? ", closed" : ", NOT closed"}`;
        api.flow.setNodeData(id, { bake: false, baked: String(uuid ?? ""), status }, { history: false });
        log.push({ node: id, recipe, ok: true, text: status });
        removeLive(id);
      } catch (error) {
        const text = shortError(
          /** @type {any} */
          error?.message ?? error
        );
        api.flow.setNodeData(id, { bake: false, status: "bake failed: " + text }, { history: false });
        api.toast(`Sculpt part: ${text}`);
        log.push({ node: id, recipe, ok: false, text });
      } finally {
        baking.delete(id);
      }
    }
    let roomKey = "";
    function scan() {
      const room = (api.peerIds?.() ?? []).map(String).sort().join(",");
      if (room !== roomKey) {
        roomKey = room;
        if (room) api.send?.({ op: "here", from: me() });
      }
      const nodes = api.flow.nodes(TYPE);
      const ids = new Set(nodes.map((n) => n.id));
      for (const id of [...shown.keys(), ...tried.keys()]) if (!ids.has(id)) removeLive(id);
      const amBuilder = builder() === me();
      for (const n of nodes) {
        if (isBaked(n)) {
          if (shown.has(n.id) || tried.has(n.id)) removeLive(n.id);
          continue;
        }
        if (n.data?.bake === true) {
          if (amBuilder && !baking.has(n.id)) bake(n);
          continue;
        }
        const recipe = String(n.data?.recipe ?? "");
        const s = shown.get(n.id);
        if (s) {
          const at = baseOf(n);
          if (s.mesh.position.x !== at[0] || s.mesh.position.y !== at[1] + s.lift || s.mesh.position.z !== at[2]) s.mesh.position.set(at[0], at[1] + s.lift, at[2]);
        }
        if (tried.get(n.id) === recipe) continue;
        tried.set(n.id, recipe);
        latest.want(n.id, recipe);
      }
    }
    api.flow.onChange(scan);
    const timer = setInterval(scan, HELLO_MS);
    api.onUnload(() => clearInterval(timer));
    scan();
    live.debug = () => ({
      me: me(),
      builder: builder(),
      heard: [...heard.keys()],
      live: [...shown.entries()].map(([node, s]) => ({ node, recipe: s.recipe, tris: s.tris, watertight: s.watertight, size: s.size, at: s.mesh.position.toArray(), minY: s.mesh.position.y + (s.mesh.geometry.boundingBox?.min.y ?? 0) })),
      groupMeshes: group.children.length,
      baking: [...baking],
      latest: { ...latest.stats },
      worker: client.stats,
      log: log.slice(-10)
    });
    if (typeof window !== "undefined") window.__parametricPart = { debug: () => live.debug?.() };
  }
};
export {
  controlsFor,
  index_default as default,
  nodeRow
};
