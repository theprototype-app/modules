// modules/sculpt-part/src/recipe.js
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

// modules/sculpt-part/src/workerClient.js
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
    const scriptUrl = api.assetUrl("assets/sculpt-worker.js");
    const wasmUrl = api.assetUrl("assets/sculta.wasm");
    if (!scriptUrl || !wasmUrl) throw new Error("the worker or wasm file is missing from the module");
    const text = await (await fetch(scriptUrl)).text();
    const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    worker = new Worker(url, { name: "sculpt-part" });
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
    if (dead) return Promise.reject(new Error("sculpt-part unloaded"));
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
    kill("sculpt-part unloaded");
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

// modules/sculpt-part/src/index.js
var TYPE = "sculptpart";
var HELLO_MS = 1500;
var live = {
  /** @type {null | ((id: string) => any)} */
  debug: null
};
var nodeRow = {
  type: TYPE,
  group: "Modules",
  label: "Sculpt part",
  def: {
    doc: 'Builds a solid part from a recipe and places it in the scene. Recipe: a shape, then steps after |, e.g. "box | bevel 0.05 | shell 0.02" or "cyl 0.3 1 | cut sphere 0.35". Shapes: box, sphere, cyl, cone, torus. Steps: bevel, shell, cut, union, intersect, move, rotate, scale, subsurf. Sculta code with ( ) also works.',
    // part (placed object uuid), built (the recipe it came from) and lift (how far its origin sits above
    // its base) are written by the module; left out of params so the Properties panel shows no row for them
    params: { recipe: "box | bevel 0.05", name: "Sculpted part", status: "" },
    outputs: { part: { id: "part", type: "object" } },
    /** @param {any} _inputs @param {Record<string, any>} params */
    eval: (_inputs, params) => ({ part: params.part || void 0 })
  }
};
var index_default = {
  id: "sculpt-part",
  name: "Sculpt part",
  version: "1.0.0",
  sdk: 2,
  description: 'A Sculpt part node: type a recipe like "box | bevel 0.05 | shell 0.02" and a solid part appears in the scene. Built with sculta (GPL) in a Web Worker.',
  provides: { nodes: [nodeRow] },
  /** @param {any} api */
  register(api) {
    if (typeof api.placeModel !== "function" || typeof api.assetUrl !== "function" || !api.flow?.onChange) {
      api.toast("Sculpt part needs a newer app build (api.placeModel is missing).");
      return;
    }
    const client = makeWorkerClient(api);
    const me = () => String(api.peerId?.() ?? "local");
    const heard = /* @__PURE__ */ new Map();
    const building = /* @__PURE__ */ new Map();
    const log = (
      /** @type {{node: string, recipe: string, ok: boolean, text: string}[]} */
      []
    );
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
    function positionOf(uuid) {
      const o = uuid ? api.objectsGroup?.()?.getObjectByProperty?.("uuid", uuid) : null;
      return o ? o.position.toArray() : null;
    }
    async function build(node) {
      const recipe = String(node.data?.recipe ?? "");
      building.set(node.id, recipe);
      try {
        const code = toScript(recipe);
        const out = await client.build(code);
        const raw = -(out.bboxMin[2] ?? 0);
        const lift = Number.isFinite(raw) ? raw : 0;
        const old = positionOf(node.data?.part);
        const at = old ? [old[0], old[1] - (Number(node.data?.lift) || 0) + lift, old[2]] : [0, lift, 0];
        const uuid = await api.placeModel(out.glb, { name: String(node.data?.name || "Sculpted part"), at });
        const status = `ok: ${out.tris} triangles${out.watertight ? ", closed" : ", NOT closed"}`;
        api.flow.setNodeData(node.id, { part: String(uuid ?? ""), built: recipe, lift, status });
        log.push({ node: node.id, recipe, ok: true, text: status });
      } catch (error) {
        const text = shortError(
          /** @type {any} */
          error?.message ?? error
        );
        api.flow.setNodeData(node.id, { built: recipe, status: "error: " + text });
        api.toast(`Sculpt part: ${text}`);
        log.push({ node: node.id, recipe, ok: false, text });
      } finally {
        building.delete(node.id);
      }
      scan();
    }
    function scan() {
      const nodes = api.flow.nodes(TYPE);
      if (!nodes.length || builder() !== me()) return;
      for (const n of nodes) {
        const recipe = String(n.data?.recipe ?? "");
        if (building.has(n.id) || recipe === String(n.data?.built ?? "")) continue;
        build(n);
      }
    }
    api.flow.onChange(scan);
    const timer = setInterval(scan, HELLO_MS);
    api.onUnload(() => clearInterval(timer));
    scan();
    live.debug = () => ({ me: me(), builder: builder(), heard: [...heard.keys()], building: [...building.keys()], worker: client.stats, log: log.slice(-10) });
    if (typeof window !== "undefined") window.__sculptPart = { debug: () => live.debug?.("") };
  }
};
export {
  index_default as default,
  nodeRow
};
