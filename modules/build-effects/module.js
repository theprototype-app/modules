// modules/build-effects/src/recipe.js
var STYLES = ["voxels", "pieces", "hologram"];
var MOTIONS = ["fly in", "rain down", "rise", "swirl", "layers", "pile", "grow"];
var TOPS = ["same", ...MOTIONS];
var DIRECTIONS = ["build", "break apart"];
var ORDERS = ["bottom up", "top down", "from the middle", "left to right", "random", "all at once"];
var EASINGS = ["soft landing", "smooth", "snap", "bounce", "even"];
var COLOURS = ["own colours", "grey to colour"];
var MOMENTS = ["when it lands", "wave after the build"];
var HARD_CAP = 6e3;
var TAKEOVERS = ["shrink", "sink in"];
var RECIPE_NAME = "build-effects";
var RECIPE_VERSION = 1;
var VOX = { style: ["voxels"] };
var MOVES = { style: ["voxels", "pieces"] };
var GREY = { style: ["voxels"], colour: ["grey to colour"] };
var WAVE = { ...GREY, colourMoment: ["wave after the build"] };
var FAR = { ...MOVES, motion: ["fly in", "rain down", "rise", "swirl", "layers", "pile"] };
var SINKS = { ...VOX, takeoverStyle: ["sink in"] };
var TWO = { ...MOVES, motionTop: MOTIONS };
var TURNS = { ...MOVES, motion: ["fly in", "rain down", "rise", "pile"] };
var FIELDS = [
  { key: "style", group: "Effect", label: "style", type: "choice", options: STYLES, def: "voxels", card: true, doc: "What it is built from: small cubes, its own parts, or see-through blocks." },
  { key: "direction", group: "Effect", label: "direction", type: "choice", options: DIRECTIONS, def: "build", card: true, doc: "Build it, or the exact same backwards." },
  { key: "motion", group: "Effect", label: "motion", type: "choice", options: MOTIONS, def: "fly in", only: MOVES, card: true, doc: "How cubes or parts reach their place." },
  { key: "motionTop", group: "Effect", label: "motion higher up", type: "choice", options: TOPS, def: "same", only: MOVES, doc: "Another motion for the upper part, so the bottom can swirl while the top flies in. same: one motion for all." },
  { key: "changeAt", group: "Effect", label: "change height", type: "number", min: 0, max: 1, step: 0.05, def: 0.5, only: TWO, doc: "Where the second motion begins: 0 is the bottom of the object, 1 the top." },
  { key: "changeSoft", group: "Effect", label: "soft change", type: "number", min: 0, max: 1, step: 0.05, def: 0.4, only: TWO, doc: "How gradually one motion turns into the other. 0 is a hard line." },
  { key: "order", group: "Effect", label: "order", type: "choice", options: ORDERS, def: "bottom up", card: true, doc: "What comes first." },
  { key: "seed", group: "Effect", label: "seed", type: "whole", min: 0, max: 1e6, to: 100, step: 1, def: 1, card: true, doc: "Another number, another shuffle." },
  { key: "hideFirst", group: "Effect", label: "hidden until built", type: "switch", def: false, only: { direction: ["build"] }, card: true, doc: "In Play the object is not shown until the trigger fires." },
  { key: "seconds", group: "Timing", label: "seconds", type: "number", min: 0.1, max: 60, from: 0.5, to: 20, step: 0.1, unit: "s", def: 3, card: true, doc: "How long the whole effect takes." },
  { key: "easing", group: "Timing", label: "easing", type: "choice", options: EASINGS, def: "soft landing", card: true, doc: "How each one slows down or springs." },
  { key: "overlap", group: "Timing", label: "overlap", type: "number", min: 0, max: 1, step: 0.05, def: 0, doc: "How many move at the same time: low is one by one, 1 is all together, 0 lets the effect choose." },
  { key: "uneven", group: "Timing", label: "uneven start", type: "number", min: 0, max: 1, step: 0.02, def: 0.08, only: VOX, doc: "How ragged the front of the build is. The layers motion keeps it straight." },
  { key: "takeover", group: "Timing", label: "take over", type: "number", min: 0.1, max: 3, step: 0.05, unit: "s", def: 0.35, only: VOX, doc: "How long the real object takes to come through the cubes at the end." },
  { key: "takeoverStyle", group: "Timing", label: "take over style", type: "choice", options: TAKEOVERS, def: "shrink", only: VOX, doc: "shrink: cubes get smaller on the real object. sink in: they slide straight into it, so no cracks open." },
  { key: "leaveOrder", group: "Take over", label: "take over direction", type: "choice", options: ["same", ...ORDERS], def: "same", only: SINKS, doc: "Where the real object comes through first. same: in the order it was built." },
  { key: "leaveWave", group: "Take over", label: "take over wave", type: "number", min: 0, max: 0.9, step: 0.05, def: 0.3, only: SINKS, doc: "0: the real object comes through everywhere at once. Higher: one part after another, as a wave. Give it time with take over." },
  { key: "breath", group: "Take over", label: "breath", type: "number", min: 0, max: 1, step: 0.05, def: 0, only: SINKS, doc: "The object breathes once: its cubes swell outwards as the wave passes, then sink into the real surface. 0 is off, 1 is deep." },
  { key: "breathLength", group: "Take over", label: "breath length", type: "number", min: 0.2, max: 0.9, step: 0.05, def: 0.6, only: SINKS, doc: "How much of the wave is breath and how much is sinking in. High is a slow breath and a quick change." },
  { key: "size", group: "Cubes", label: "cube size", type: "number", min: 0.01, max: 5, from: 0.02, to: 1, step: 0.01, unit: "m", def: 0.12, only: VOX, card: true, doc: "Edge of a cube. With a size mix it is the smallest cube; the larger ones are 2, 3 and 4 times as big." },
  { key: "mix", group: "Cubes", label: "size mix", type: "number", min: 0, max: 1, step: 0.05, def: 0, only: VOX, card: true, doc: "0: all cubes the same. 1: large ones fill flat areas, small ones keep edges and details." },
  { key: "cubes", group: "Cubes", label: "most cubes", type: "whole", min: 50, max: HARD_CAP, from: 100, step: 100, def: 2e3, only: VOX, card: true, doc: "The limit for one object. With too many cubes for it they grow until they fit." },
  { key: "flying", group: "Cubes", label: "size in flight", type: "number", min: 0.2, max: 1.5, step: 0.02, def: 0.94, only: VOX, doc: "Size on the way, 1 is the size they land with." },
  { key: "colour", group: "Colour", label: "colour", type: "choice", options: COLOURS, def: "own colours", only: VOX, card: true, doc: "Cubes in the colours of the object, or grey first." },
  { key: "colourMoment", group: "Colour", label: "colour moment", type: "choice", options: MOMENTS, def: "when it lands", only: GREY, card: true, doc: "Each cube as it locks, or the whole thing stands grey and colour spreads over it." },
  { key: "greyFrom", group: "Colour", label: "darkest grey", type: "colour", def: "#6b6b6b", only: GREY, doc: "Cubes start between this and the lightest grey. Any colour works." },
  { key: "greyTo", group: "Colour", label: "lightest grey", type: "colour", def: "#9c9c9c", only: GREY, doc: "The other end of the greys." },
  { key: "fade", group: "Colour", label: "colour fade", type: "number", min: 0, max: 5, step: 0.05, unit: "s", def: 0.4, only: GREY, doc: "How long one cube takes from grey to its colour, inside the seconds." },
  { key: "waveTime", group: "Colour", label: "wave time", type: "number", min: 0.05, max: 0.8, step: 0.05, def: 0.35, only: WAVE, doc: "The share of the seconds kept for the colour wave." },
  { key: "waveOrder", group: "Colour", label: "wave order", type: "choice", options: ORDERS, def: "bottom up", only: WAVE, doc: "Where the colour starts." },
  { key: "blockColour", group: "Colour", label: "block colour", type: "colour", def: "#3aa0ff", only: { style: ["hologram"] }, doc: "The see-through outline blocks." },
  { key: "fillColour", group: "Colour", label: "fill colour", type: "colour", def: "#9fdcff", only: { style: ["hologram"] }, doc: "What rises inside the blocks." },
  { key: "distance", group: "Motion details", label: "distance", type: "number", min: 0, max: 5, step: 0.05, def: 1, only: FAR, doc: "How far away they start. 1 is about the size of the object." },
  { key: "turn", group: "Motion details", label: "tumble", type: "number", min: 0, max: 5, step: 0.05, def: 1, only: TURNS, doc: "How much each one turns on its way. 0 is not at all." },
  { key: "swirlTurns", group: "Motion details", label: "swirl turns", type: "number", min: -5, max: 5, step: 0.1, def: 0.5, only: { ...MOVES, motion: ["swirl"] }, doc: "Turns around the object, about. Below 0 is the other way round." },
  { key: "curve", group: "Motion details", label: "curve", type: "number", min: -3, max: 3, step: 0.1, def: 1, only: { ...MOVES, motion: ["fly in"] }, doc: "How bent the flight is. 0 is straight, below 0 bends the other way." },
  { key: "jump", group: "Motion details", label: "jump height", type: "number", min: 0, max: 4, step: 0.1, def: 1, only: { ...MOVES, motion: ["pile"] }, doc: "How high they jump from the pile." },
  { key: "kick", group: "Motion details", label: "landing kick", type: "number", min: 0, max: 1, step: 0.05, def: 0, only: MOVES, doc: "Each one swells for a moment just before it locks." },
  { key: "useCode", group: "Own code", label: "use own code", type: "switch", def: false, only: VOX, doc: "The code below moves the cubes. If it fails or is too slow, the motion above runs and a line says why." },
  { key: "code", group: "Own code", label: "code", type: "code", def: "", only: VOX, doc: "Runs per cube. In: x y z (metres, y up) size r g b random order index count progress seconds. Out: out.x .y .z .rx .ry .rz .scale .r .g .b. Has Math, mix clamp smooth ease hash. Example: const k = ease(progress); out.y = y+(1-k)*6;" }
];
var GROUPS = [...new Set(FIELDS.map((f) => f.group))];
var FIELD = new Map(FIELDS.map((f) => [f.key, f]));
var DEFAULTS = Object.freeze(Object.fromEntries(FIELDS.map((f) => [f.key, f.def])));
var MOST_CODE = 4e3;
var isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
var matters = (f, s) => !f.only || Object.entries(f.only).every(([k, list]) => list.includes(s?.[k] ?? DEFAULTS[k]) || k === "motion" && list.includes(s?.motionTop ?? DEFAULTS.motionTop));
function allowed(f) {
  if (f.type === "choice") return "one of " + (f.options ?? []).map((o) => '"' + o + '"').join(", ");
  if (f.type === "switch") return "true or false";
  if (f.type === "code") return "a text of up to " + MOST_CODE + " characters";
  if (f.type === "colour") return 'a colour like "#8a8a8a"';
  return (f.type === "whole" ? "a whole number" : "a number") + " from " + f.min + " to " + f.max;
}
function shown(v) {
  let text;
  try {
    text = JSON.stringify(v);
  } catch {
    text = void 0;
  }
  text ??= String(v);
  return text.length > 40 ? text.slice(0, 37) + "..." : text;
}
function fits(f, v) {
  if (f.type === "choice") return (f.options ?? []).includes(v);
  if (f.type === "switch") return typeof v === "boolean";
  if (f.type === "colour") return isHex(v);
  if (f.type === "code") return typeof v === "string" && v.length <= MOST_CODE;
  return typeof v === "number" && Number.isFinite(v) && v >= /** @type {number} */
  f.min && v <= /** @type {number} */
  f.max && (f.type !== "whole" || Number.isInteger(v));
}
function cleanSettings(data) {
  const d = data && typeof data === "object" ? data : {};
  const out = {};
  for (const f of FIELDS) {
    let v = d[f.key];
    if (f.type === "number" || f.type === "whole") {
      const n = typeof v === "number" || typeof v === "string" && v.trim() ? Number(v) : NaN;
      v = Number.isFinite(n) ? Math.min(
        /** @type {number} */
        f.max,
        Math.max(
          /** @type {number} */
          f.min,
          n
        )
      ) : f.def;
      if (f.type === "whole") v = Math.round(v);
    }
    out[f.key] = fits(f, v) ? f.type === "colour" ? v.toLowerCase() : v : f.def;
  }
  return out;
}
var recipeOf = (data) => ({ recipe: RECIPE_NAME, version: RECIPE_VERSION, ...cleanSettings(data) });
var recipeText = (data) => JSON.stringify(recipeOf(data), null, 2);
function reasonsFor(patch, _data) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return ["Settings are one object, given: " + shown(patch) + "."];
  const reasons = [];
  for (const key of Object.keys(patch)) {
    if (key === "label") continue;
    const f = FIELD.get(key);
    if (!f) {
      const near = FIELDS.find((x) => x.key.toLowerCase() === key.toLowerCase() || x.label.replace(/ /g, "") === key.toLowerCase().replace(/[ _-]/g, ""));
      reasons.push(shown(key) + " is not a setting." + (near ? ' Did you mean "' + near.key + '"?' : ""));
    } else if (!fits(f, patch[key])) reasons.push(key + ": given " + shown(patch[key]) + ", allowed is " + allowed(f) + ".");
  }
  return reasons;
}
function checkRecipe(input) {
  let r = input;
  if (typeof input === "string") {
    if (input.length > 2e4) return { ok: false, reasons: ["The text is too long for a recipe."] };
    try {
      r = JSON.parse(input);
    } catch {
      return { ok: false, reasons: ["This is not a recipe: the text is not complete JSON."] };
    }
  }
  if (!r || typeof r !== "object" || Array.isArray(r)) return { ok: false, reasons: ["A recipe is one JSON object, given: " + shown(r) + "."] };
  const reasons = [];
  if (r.recipe !== RECIPE_NAME) reasons.push("recipe: given " + shown(r.recipe) + ', allowed is "' + RECIPE_NAME + '".');
  if (r.version !== RECIPE_VERSION) reasons.push("version: given " + shown(r.version) + ", allowed is " + RECIPE_VERSION + ".");
  const { recipe, version, ...settings } = r;
  reasons.push(...reasonsFor(settings));
  return reasons.length ? { ok: false, reasons } : { ok: true, settings: cleanSettings(r) };
}
var docOf = (f, full) => f.doc + (f.unit === "s" ? " In seconds." : f.unit === "m" ? " In metres." : "") + (full ? " Takes " + allowed(f) + "." : "");
function control(f) {
  const kind = { choice: "select", number: "range", whole: "range", switch: "toggle", colour: "color", code: "code" }[f.type];
  const row = { key: f.key, kind, group: f.group, doc: docOf(f) };
  const label = f.label + (f.unit ? " (" + f.unit + ")" : "");
  if (label !== f.key) row.label = label;
  if (f.options) row.options = f.options;
  if (kind === "range") Object.assign(row, { min: f.from ?? f.min, max: f.to ?? f.max, step: f.step, hardMin: f.min, hardMax: f.max });
  if (f.only) row.showIf = f.only;
  return row;
}
var cardControls = () => FIELDS.filter((f) => f.card).map(control);
function detailControls(data) {
  const rest = FIELDS.filter((f) => !f.card);
  const row = (f, group) => ({ ...control(f), group, value: data?.[f.key] ?? f.def, live: true, write: (v) => ({ [f.key]: v }) });
  return [...rest.filter((f) => matters(f, data)).map((f) => row(f, f.group)), ...rest.filter((f) => !matters(f, data)).map((f) => row(f, "Not used by this style"))];
}
var HOW_TO = {
  overlap: "0 lets the effect choose, 1 is all together. LOOK AT A MOMENT: create_flow_nodes {graph, nodes: [{ref: 'p', type: 'number', data: {value: 0.5}}], edges: [{from: 'p', to: '<this node>', toHandle: 'progress'}]}, screenshot, then update_flow_nodes {graph, remove: ['<id of p>']}.",
  uneven: "0 to 1, how ragged the front is. CHANGE ONE PART: list_scene {flow: '<graph>'} prints this node with the settings that are not default; update_flow_nodes {graph, updates: [{id, data: {seconds: 5}}]} writes only what you name. <graph> is 'scene' or the object's uuid."
};
var detailDocs = () => Object.fromEntries(
  FIELDS.filter((f) => !f.card).map((f) => {
    if (f.key in HOW_TO) return [
      f.key,
      /** @type {any} */
      HOW_TO[f.key]
    ];
    const row = { kind: { choice: "select", number: "number", whole: "number", switch: "toggle", colour: "color" }[f.type], label: f.label, doc: docOf(f, true) };
    if (f.options) row.options = f.options;
    if (f.min !== void 0) Object.assign(row, { hardMin: f.min, hardMax: f.max });
    return [f.key, row];
  })
);
var SINK = { takeoverStyle: "sink in", takeover: 0.6 };
var BREATH = { takeover: 2, leaveOrder: "bottom up", leaveWave: 0.45, breath: 0.5 };
var READY_MIXES = Object.fromEntries(
  Object.entries({
    "Voxel storm": { motion: "swirl", order: "random", seconds: 4 },
    "Brick by brick": { motion: "layers", order: "bottom up", seconds: 5, size: 0.2 },
    "Out of the rubble": { motion: "pile", easing: "smooth", order: "random", seconds: 4 },
    Crumble: { motion: "pile", direction: "break apart", order: "bottom up", easing: "smooth", seconds: 2.5 },
    "Drop in": { style: "pieces", motion: "rain down", easing: "bounce", seconds: 4 },
    Blueprint: { style: "hologram", seconds: 5, easing: "even" },
    "Big and small": { motion: "fly in", mix: 1, size: 0.08, ...SINK, cubes: 3e3, seconds: 5, kick: 0.4 },
    "Clay to colour": { motion: "rise", mix: 0.7, size: 0.08, ...SINK, cubes: 3e3, seconds: 6, colour: "grey to colour", colourMoment: "wave after the build", fade: 0.8, waveTime: 0.4 },
    "Colour on touch": { motion: "rain down", easing: "bounce", order: "random", seconds: 5, ...SINK, colour: "grey to colour", fade: 0.5 },
    "Swirl and fly": { motion: "swirl", motionTop: "fly in", changeAt: 0.45, changeSoft: 0.5, seconds: 6.5, mix: 1, size: 0.08, cubes: 6e3, ...SINK, ...BREATH, takeover: 2.4, leaveOrder: "top down", colour: "grey to colour" },
    "Slow orbit": { motion: "swirl", swirlTurns: 2, distance: 1.6, order: "from the middle", overlap: 0.7, seconds: 7, mix: 0.8, size: 0.08, ...SINK, colour: "grey to colour", fade: 0.8 },
    "Turn to stone": { motion: "pile", direction: "break apart", seconds: 5, mix: 0.6, ...SINK, easing: "smooth", colour: "grey to colour", colourMoment: "wave after the build", waveOrder: "top down", waveTime: 0.4 },
    "Red alert": { style: "hologram", blockColour: "#ff4a3a", fillColour: "#ffb39f", order: "from the middle", seconds: 4 }
  }).map(([name, mix]) => [name, cleanSettings(mix)])
);
function cleanMixes(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [name, mix] of Object.entries(raw).slice(0, 50)) {
    const key = String(name).trim().slice(0, 40);
    if (key && key !== "__proto__") out[key] = cleanSettings(mix);
  }
  return out;
}

// modules/build-effects/src/blocks.js
var COLOUR_STEP = 0.1;
var SHARES = [
  [4, 0.45],
  [3, 0.2],
  [2, 0.2]
];
var OUTSIDE = 1;
var SURFACE = 2;
var USED = 4;
function* mergeCells(got, cell, mix, seed, cells) {
  const { n, org, where, faces, flat } = got.grid;
  if (!cells) return { ...got, sizes: new Uint8Array(got.count * 3).fill(1) };
  const { state, m } = cells;
  const index = (x, y, z) => x + 1 + m[0] * (y + 1 + m[1] * (z + 1));
  const slotAt = /* @__PURE__ */ new Map();
  let flats = 0;
  const seen = new Float32Array(got.count * 3);
  for (let i = 0; i < got.count; i++) {
    const at = index(where[i * 3], where[i * 3 + 1], where[i * 3 + 2]);
    slotAt.set(at, i);
    flats += flat[i];
    for (let k = 0; k < 3; k++) seen[i * 3 + k] = Math.sqrt(Math.max(0, got.colors[i * 3 + k]));
  }
  yield;
  const blocks = [];
  const lo = [0, 0, 0];
  const tryBlock = (size) => {
    for (let k = 0; k < 3; k++) if (lo[k] < 0 || lo[k] + size[k] > n[k]) return null;
    const slots = [];
    for (let z = 0; z < size[2]; z++)
      for (let y = 0; y < size[1]; y++)
        for (let x = 0; x < size[0]; x++) {
          const at = index(lo[0] + x, lo[1] + y, lo[2] + z);
          const s = state[at];
          if (s & (USED | OUTSIDE)) return null;
          if (!(s & SURFACE)) continue;
          const slot = (
            /** @type {number} */
            slotAt.get(at)
          );
          if (!flat[slot]) return null;
          slots.push(slot);
        }
    if (!slots.length) return null;
    const mean = [0, 0, 0];
    for (const slot of slots) for (let k = 0; k < 3; k++) mean[k] += seen[slot * 3 + k] / slots.length;
    for (const slot of slots) for (let k = 0; k < 3; k++) if (Math.abs(seen[slot * 3 + k] - mean[k]) > COLOUR_STEP) return null;
    for (const slot of slots)
      for (let k = 0; k < 3; k++)
        for (const d of [-1, 1]) {
          const c = [where[slot * 3], where[slot * 3 + 1], where[slot * 3 + 2]];
          c[k] += d;
          if (c[k] < lo[k] || c[k] >= lo[k] + size[k]) continue;
          if (state[index(c[0], c[1], c[2])] & SURFACE) continue;
          const f = [faces[slot * 3], faces[slot * 3 + 1], faces[slot * 3 + 2]];
          if (Math.hypot(f[0], f[1], f[2]) < 0.5 || f[k] * d > 0.35) return null;
        }
    return slots;
  };
  for (const [edge, share] of SHARES) {
    let left = Math.round(flats * share * mix);
    if (left < edge * edge) continue;
    const turns = [...Array(got.count).keys()].filter((i) => flat[i]).map((i) => ({ i, r: hash01(seed, i, 20 + edge) }));
    turns.sort((x, y) => x.r - y.r || x.i - y.i);
    let work = 0;
    for (const { i } of turns) {
      if (left < edge * edge) break;
      if (++work % 60 === 0) yield;
      const c = [where[i * 3], where[i * 3 + 1], where[i * 3 + 2]];
      if (state[index(c[0], c[1], c[2])] & USED) continue;
      let found = null;
      for (let thick = edge; thick >= 1 && !found; thick--)
        for (let axis = 0; axis < (thick === edge ? 1 : 3) && !found; axis++) {
          const size = [edge, edge, edge];
          size[axis] = thick;
          for (let corner = 0; corner < 8 && !found; corner++) {
            const turn = corner ^ Math.floor(hash01(seed, i, 30) * 8);
            for (let k = 0; k < 3; k++) lo[k] = c[k] - (turn & 1 << k ? size[k] - 1 : 0);
            const slots = tryBlock(size);
            if (slots && slots.length >= edge * edge) found = { at: [...lo], size, slots };
          }
        }
      if (!found) continue;
      blocks.push(found);
      left -= found.slots.length;
      for (let z = 0; z < found.size[2]; z++)
        for (let y = 0; y < found.size[1]; y++)
          for (let x = 0; x < found.size[0]; x++) state[index(found.at[0] + x, found.at[1] + y, found.at[2] + z)] |= USED;
    }
  }
  for (let i = 0; i < got.count; i++) {
    const c = [where[i * 3], where[i * 3 + 1], where[i * 3 + 2]];
    if (!(state[index(c[0], c[1], c[2])] & USED)) blocks.push({ at: c, size: [1, 1, 1], slots: [i] });
  }
  blocks.sort((x, y) => x.at[2] - y.at[2] || x.at[1] - y.at[1] || x.at[0] - y.at[0]);
  const centers = new Float32Array(blocks.length * 3);
  const colors = new Float32Array(blocks.length * 3);
  const sizes = new Uint8Array(blocks.length * 3);
  blocks.forEach(({ at, size, slots }, i) => {
    for (let k = 0; k < 3; k++) {
      centers[i * 3 + k] = org[k] + (at[k] + size[k] / 2) * cell;
      sizes[i * 3 + k] = size[k];
      for (const slot of slots) colors[i * 3 + k] += got.colors[slot * 3 + k] / slots.length;
    }
  });
  return { ...got, count: blocks.length, centers, colors, sizes, boxes: blocks };
}

// modules/build-effects/src/sink.js
var OUTSIDE2 = 1;
var SURFACE2 = 2;
var GRID_CAP = 4e6;
var PLANES = 10;
var BELOW = 0.03;
function addPlane(list, n, d, most = PLANES) {
  let best = -1;
  let near = -2;
  for (let j = 0; j < list.length; j += 4) {
    const dot = list[j] * n[0] + list[j + 1] * n[1] + list[j + 2] * n[2];
    if (dot > near) {
      near = dot;
      best = j;
    }
  }
  if (near > 0.995 || list.length >= most * 4) list[best + 3] = Math.min(list[best + 3], d);
  else if (Number.isFinite(d)) list.push(n[0], n[1], n[2], d);
}
function* cellsOf(grid) {
  const { n, where } = grid;
  const m = [n[0] + 2, n[1] + 2, n[2] + 2];
  if (m[0] * m[1] * m[2] > GRID_CAP) return null;
  const state = new Uint8Array(m[0] * m[1] * m[2]);
  for (let i = 0; i < where.length; i += 3) state[where[i] + 1 + m[0] * (where[i + 1] + 1 + m[1] * (where[i + 2] + 1))] = SURFACE2;
  yield;
  const steps = [1, -1, m[0], -m[0], m[0] * m[1], -m[0] * m[1]];
  const stack = [0];
  state[0] = OUTSIDE2;
  let work = 0;
  while (stack.length) {
    const at = (
      /** @type {number} */
      stack.pop()
    );
    if (++work % 2e4 === 0) yield;
    for (const d of steps) {
      const to = at + d;
      if (to < 0 || to >= state.length || state[to]) continue;
      state[to] = OUTSIDE2;
      stack.push(to);
    }
  }
  return { state, m };
}
function* sinksOf(grid, boxes, cell, cells) {
  const { org, planes, where, ends } = grid;
  const sink = new Float32Array(boxes.length * 6);
  const glow = new Float32Array(boxes.length).fill(1);
  const m = cells?.m ?? [1, 1, 1];
  const step = [1, m[0], m[0] * m[1]];
  const slotAt = /* @__PURE__ */ new Map();
  for (let i = 0; i < where.length; i += 3) slotAt.set(where[i] + 1 + m[0] * (where[i + 1] + 1 + m[1] * (where[i + 2] + 1)), i / 3);
  const room = (box, k, dir, most, own) => {
    if (!cells) return 0;
    const p = (k + 1) % 3;
    const q = (k + 2) % 3;
    for (let layer = 0; layer < most; layer++) {
      const c = [0, 0, 0];
      c[k] = dir > 0 ? box.at[k] + box.size[k] + layer : box.at[k] - 1 - layer;
      if (c[k] < 0 || c[k] >= grid.n[k]) return layer;
      for (let a = 0; a < box.size[p]; a++)
        for (let b = 0; b < box.size[q]; b++) {
          c[p] = box.at[p] + a;
          c[q] = box.at[q] + b;
          const at = (c[0] + 1) * step[0] + (c[1] + 1) * step[1] + (c[2] + 1) * step[2];
          if (cells.state[at] & OUTSIDE2) return layer;
          if (!(cells.state[at] & SURFACE2)) continue;
          const other2 = planes[
            /** @type {number} */
            slotAt.get(at)
          ];
          for (let i = 0; i < other2.length; i += 4) for (let j = 0; j < own.length; j += 4) if (other2[i] * own[j] + other2[i + 1] * own[j + 1] + other2[i + 2] * own[j + 2] < 0.2 && other2[i + k] * dir > 0.05) return layer;
        }
    }
    return most;
  };
  const back = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < boxes.length; i++) {
    if (i % 400 === 399) yield;
    const box = boxes[i];
    const own = [];
    for (const slot of box.slots) for (let j = 0; j < planes[slot].length; j += 4) addPlane(own, planes[slot].slice(j, j + 3), planes[slot][j + 3], 32);
    if (!own.length) continue;
    let round = false;
    for (let j = 0; j < own.length; j += 4) if (Math.max(Math.abs(own[j]), Math.abs(own[j + 1]), Math.abs(own[j + 2])) < 0.9999) round = true;
    const below = BELOW * cell + (round ? 0.05 * cell * Math.max(...box.size) : 0);
    let steps = 0;
    for (let j = 0; j < own.length; j += 4) steps += Math.abs(own[j]) + Math.abs(own[j + 1]) + Math.abs(own[j + 2]);
    glow[i] = steps * 4 / own.length;
    if (cells)
      for (let j = own.length - 4; j >= 0; j -= 4) {
        const n = own.slice(j, j + 3);
        const k = [0, 1, 2].reduce((best, x) => Math.abs(n[x]) > Math.abs(n[best]) ? x : best, 0);
        const c = [...box.at];
        c[k] = n[k] > 0 ? box.at[k] - 1 : box.at[k] + box.size[k];
        const mid = [0, 1, 2].map((x) => x === k ? c[x] : c[x] + Math.floor(box.size[x] / 2));
        let twoSided = false;
        for (let x = 0; x < own.length; x += 4) if (own[x] * n[0] + own[x + 1] * n[1] + own[x + 2] * n[2] < -0.5) twoSided = true;
        if (!twoSided && cells.state[(mid[0] + 1) * step[0] + (mid[1] + 1) * step[1] + (mid[2] + 1) * step[2]] & OUTSIDE2) addPlane(own, n.map((v) => -v), -own[j + 3]);
      }
    back.fill(0);
    const lo = [0, 1, 2].map((k) => org[k] + box.at[k] * cell);
    const size = box.size.map((v) => v * cell);
    const both = (k) => {
      let up = false;
      let down = false;
      for (let j = 0; j < own.length; j += 4) {
        if (own[j + k] > 0.05) up = true;
        else if (own[j + k] < -0.05) down = true;
      }
      return up && down;
    };
    const pinned = [both(0), both(1), both(2)];
    const left = (k) => pinned[k] ? size[k] * 0.999 - back[k] - back[k + 3] : Infinity;
    const order = [];
    for (let j = 0; j < own.length; j += 4) order.push(j);
    const square = (j) => Math.max(Math.abs(own[j]), Math.abs(own[j + 1]), Math.abs(own[j + 2]));
    order.sort((x, y) => square(y) - square(x) || x - y);
    for (let turn = 0; turn < 12; turn++) {
      let worst = 0;
      for (const j of order) {
        let over = below - own[j + 3];
        for (let k = 0; k < 3; k++) over += own[j + k] * (own[j + k] > 0 ? lo[k] + size[k] - back[k + 3] : lo[k] + back[k]);
        if (over <= 0) continue;
        worst = Math.max(worst, over);
        let sum = 0;
        for (let k = 0; k < 3; k++) if (left(k) > 1e-9) sum += own[j + k] ** 2;
        if (sum < 1e-3) continue;
        for (let k = 0; k < 3; k++) {
          const free = left(k);
          if (free > 1e-9) back[own[j + k] > 0 ? k + 3 : k] += Math.min(over * Math.abs(own[j + k]) / sum, free);
        }
      }
      if (worst < 1e-4 * cell) break;
    }
    if (cells)
      for (let side = 0; side < 6; side++) {
        const k = side % 3;
        const c = box.at.map((v, x) => v + Math.floor(box.size[x] / 2));
        c[k] = side < 3 ? box.at[k] - 1 : box.at[k] + box.size[k];
        if (!(cells.state[(c[0] + 1) * step[0] + (c[1] + 1) * step[1] + (c[2] + 1) * step[2]] & OUTSIDE2)) continue;
        let end = side < 3 ? Infinity : -Infinity;
        for (const slot of box.slots) end = side < 3 ? Math.min(end, ends[slot][side]) : Math.max(end, ends[slot][side]);
        back[side] = Math.max(back[side], (side < 3 ? end - lo[k] : lo[k] + size[k] - end) + BELOW * cell);
      }
    for (let k = 0; k < 3; k++) {
      let low = back[k];
      let high = back[k + 3];
      if (low && high) {
        const most = size[k] * 0.999;
        if (low + high > most) {
          const mid = Math.min(size[k], Math.max(0, (low + size[k] - high) / 2));
          low = Math.max(0, mid - size[k] * 5e-4);
          high = Math.max(0, size[k] - mid - size[k] * 5e-4);
        }
      } else if (low || high) {
        const by = low || high;
        const free = room(box, k, low ? 1 : -1, Math.ceil(by / cell), own) * cell;
        const along = Math.min(by, free);
        const inward = Math.min(by, along + size[k] * 0.999);
        if (low) [low, high] = [inward, -along];
        else [low, high] = [-along, inward];
      }
      sink[i * 6 + k] = (low - high) / 2;
      sink[i * 6 + 3 + k] = low + high;
    }
  }
  return { sink, glow };
}
var turnOf = (settle, rank, wave = 0.3) => Math.min(1, Math.max(0, (settle / 0.85 - wave * rank) / (1 - wave)));
function sunk(u, wait = 0) {
  const v = wait ? Math.min(1, Math.max(0, (u - wait) / (1 - wait))) : u;
  return v * v * (3 - 2 * v);
}
var swell = (u, length) => u < length ? Math.sin(Math.PI * u / length) ** 2 : 0;
var vanish = (settle) => settle <= 0.85 ? 1 : Math.max(0, 1 - (settle - 0.85) / 0.15);

// modules/build-effects/src/core.js
var SMALL_DEVICE_CAP = 1500;
var NODE_CAP = 8e3;
var TRIANGLE_CAP = 6e4;
var PIECE_CAP = 300;
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
var smooth = (v) => v * v * (3 - 2 * v);
var lerp = (a, b, t) => a + (b - a) * t;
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
function handover(seconds, takeover = 0.35) {
  const most = 0.2 + Math.max(0, takeover - 0.35) * 0.4;
  return Math.min(most, Math.max(takeover < 0.35 ? 0.02 : 0.05, takeover / seconds), 0.6);
}
function builtAt(elapsed, s) {
  const t = clamp01(elapsed / s.seconds);
  return s.direction === "build" ? t : 1 - t;
}
function planOf(s) {
  const ready = 1 - handover(s.seconds, s.takeover);
  const grey = s.colour === "grey to colour";
  const coloured = grey ? ready - Math.min(0.1 / s.seconds, 0.03) : ready;
  const wave = grey && s.colourMoment === "wave after the build" ? s.waveTime * coloured : 0;
  const fade = grey ? Math.min((s.fade ?? 0) / s.seconds, wave || coloured * 0.4) : 0;
  return { ready, coloured, moved: coloured - (wave || fade), wave, fade, grey };
}
function voxelPhase(built, s) {
  const { ready, moved } = planOf(s);
  return built < ready ? { move: built < moved ? built / moved : 1, settle: 0, real: false } : { move: 1, settle: clamp01((built - ready) / (1 - ready)), real: true };
}
function colourAt(built, plan, rank, share, waveRank) {
  if (!plan.grey) return 1;
  const from = plan.wave ? plan.moved + waveRank * (plan.wave - plan.fade) : (rank * (1 - share) + share) * plan.moved;
  if (built >= plan.coloured) return 1;
  return plan.fade > 1e-9 ? smooth(clamp01((built - from) / plan.fade)) : built >= from ? 1 : 0;
}
var partShare = (order, n) => order === "all at once" ? 1 : Math.min(1, Math.max(0.2, 1.6 / Math.max(1, n)));
var cubeShare = (order) => order === "all at once" ? 1 : 0.4;
var shareOf = (s, auto) => s.order === "all at once" ? 1 : s.overlap > 0 ? Math.max(0.05, s.overlap) : auto;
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
var PLAIN = { distance: 1, turn: 1, swirlTurns: 0.5, curve: 1, jump: 1, kick: 0 };
function moveUnit(o, motion, easing, u, move, a, b, h, env, r1, r2, r3, r4) {
  const { distance: D, turn: T, swirlTurns, curve: C, jump: J, kick } = env.look ?? PLAIN;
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
      o.h += f * (env.tall * 0.8 + env.r * 1.2) * (1 + 0.6 * r2) * D;
      o.a += f * Math.cos(turn) * env.r * 0.12 * D;
      o.b += f * Math.sin(turn) * env.r * 0.12 * D;
      o.angle = f * (1 + 2 * r3) * T;
      break;
    case "rise":
      o.h -= f * (h + env.unit);
      o.a += f * Math.cos(turn) * env.r * 0.5 * r2 * D;
      o.b += f * Math.sin(turn) * env.r * 0.5 * r2 * D;
      o.angle = f * (0.5 + 1.5 * r3) * T;
      break;
    case "swirl": {
      const by = f * (2.4 + 1.2 * r2) * (swirlTurns / 0.5);
      const c = Math.cos(by);
      const s = Math.sin(by);
      const wide = 1 + f * (0.9 + 0.6 * r3) * D;
      const out = f * env.r * 0.5 * D;
      o.a = (a * c - b * s) * wide + Math.cos(turn) * out;
      o.b = (a * s + b * c) * wide + Math.sin(turn) * out;
      o.h += f * env.tall * 0.4 * (r4 - 0.2);
      o.angle = by;
      break;
    }
    case "layers": {
      const side = Math.floor(h / Math.max(1e-6, env.unit) + 0.5) * 2.39996;
      o.a += f * Math.cos(side) * env.r * 1.6 * D;
      o.b += f * Math.sin(side) * env.r * 1.6 * D;
      break;
    }
    case "pile": {
      const far = env.r * (0.7 + 0.9 * Math.sqrt(r2)) * D;
      const pa = a * 0.4 + Math.cos(turn) * far;
      const pb = b * 0.4 + Math.sin(turn) * far;
      o.a = lerp(pa, a, e);
      o.b = lerp(pb, b, e);
      o.h = lerp(env.half ?? env.unit / 2, h, e) + 4 * clamp01(e) * (1 - clamp01(e)) * (env.tall * 0.3 + env.r * 0.4) * (0.6 + 0.8 * r3) * J;
      o.angle = f * (2 + 4 * r4) * T;
      o.s = smooth(clamp01(move / 0.1));
      break;
    }
    case "grow":
      o.s = e;
      break;
    default: {
      const up = r2 * 1.5 - 0.4;
      const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, up * up)));
      const far = env.r * (1.2 + 1.4 * r3) * D;
      const curve = Math.sin(Math.PI * clamp01(e)) * far * 0.25 * C;
      o.a += f * Math.cos(turn) * flat * far - Math.sin(turn) * curve;
      o.b += f * Math.sin(turn) * flat * far + Math.cos(turn) * curve;
      o.h += f * up * far;
      o.angle = f * (2 + 4 * r4) * T;
    }
  }
  if (kick && u > 0.75) o.s *= 1 + kick * 0.6 * Math.sin(Math.PI * (u - 0.75) / 0.25);
  return o;
}
function topShare(s, h, tall) {
  if (!s.motionTop || s.motionTop === "same" || s.motionTop === s.motion) return 0;
  const at = tall > 1e-6 ? h / tall : 0;
  if (!(s.changeSoft > 0)) return at >= s.changeAt ? 1 : 0;
  return smooth(clamp01((at - s.changeAt) / s.changeSoft + 0.5));
}
var other = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
function moveMixed(o, s, top, u, move, a, b, h, env, r1, r2, r3, r4) {
  moveUnit(o, top >= 1 ? s.motionTop : s.motion, s.easing, u, move, a, b, h, env, r1, r2, r3, r4);
  if (top <= 0 || top >= 1 || u >= 1) return o;
  moveUnit(other, s.motionTop, s.easing, u, move, a, b, h, env, r1, r2, r3, r4);
  o.a = lerp(o.a, other.a, top);
  o.b = lerp(o.b, other.b, top);
  o.h = lerp(o.h, other.h, top);
  o.angle = lerp(o.angle, other.angle, top);
  o.s = lerp(o.s, other.s, top);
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
  const none = { count: 0, cell: opts.size, centers: new Float32Array(0), colors: new Float32Array(0), sizes: null, read, tries: 0, cells: 0 };
  if (!(hi[0] >= lo[0])) return none;
  area *= stride;
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-4);
  const mix = opts.mix ?? 0;
  const feel = mix > 0 || !!opts.sink;
  const most = Math.round(cap * (1 + 2 * mix));
  let cell = Math.max(opts.size, span / 400, Math.sqrt(area / most));
  for (let tries = 1; tries <= 40; tries++) {
    const got = yield* fill(src, t, lo, hi, cell, most, stride, feel);
    if (got) {
      const cells = got.count;
      const seen = feel ? yield* cellsOf(got.grid) : null;
      const out = mix > 0 ? yield* mergeCells(got, cell, mix, opts.seed ?? 0, seen) : got;
      if (out.count > cap) {
        cell *= Math.min(2, Math.max(1.03, Math.sqrt(out.count / cap)));
        continue;
      }
      let sinks = null;
      if (opts.sink) {
        const { where } = got.grid;
        const boxes = out.boxes ?? Array.from({ length: out.count }, (_, i) => ({ at: [where[i * 3], where[i * 3 + 1], where[i * 3 + 2]], size: [1, 1, 1], slots: [i] }));
        sinks = yield* sinksOf(got.grid, boxes, cell, seen);
      }
      return { count: out.count, centers: out.centers, colors: out.colors, sizes: out.sizes ?? null, cell, read, tries, cells, ...sinks, ...opts.keepGrid ? { grid: got.grid } : {} };
    }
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
function* fill(src, t, lo, hi, cell, cap, stride, feel) {
  const n = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / cell + 1e-6) + 1);
  const org = [0, 1, 2].map((k) => (lo[k] + hi[k] - n[k] * cell) / 2);
  const at = /* @__PURE__ */ new Map();
  const keys = [];
  const sum = [];
  const rgb = [0, 0, 0];
  const face = [];
  const f = [0, 0, 0];
  const planes = [];
  const ends = [];
  const step = cell * 0.5;
  let work = 0;
  for (let i = 0; i < src.count; i += stride) {
    if (++work >= YIELD_EVERY) {
      work = 0;
      yield;
    }
    if (!src.tri(i, t)) continue;
    if (feel) {
      const ux = t[3] - t[0];
      const uy = t[4] - t[1];
      const uz = t[5] - t[2];
      const vx = t[6] - t[0];
      const vy = t[7] - t[1];
      const vz = t[8] - t[2];
      f[0] = uy * vz - uz * vy;
      f[1] = uz * vx - ux * vz;
      f[2] = ux * vy - uy * vx;
      const l = (Math.hypot(f[0], f[1], f[2]) || 1) * (src.side?.(i) ?? 1);
      for (let k = 0; k < 3; k++) f[k] /= l;
    }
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
          if (feel) {
            face.push(0, 0, 0, 0, 0, 0);
            planes.push([]);
            ends.push([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
          }
        }
        sum[slot * 4] += rgb[0];
        sum[slot * 4 + 1] += rgb[1];
        sum[slot * 4 + 2] += rgb[2];
        sum[slot * 4 + 3]++;
        if (feel) {
          let d = 0;
          const end = ends[slot];
          for (let k = 0; k < 3; k++) {
            const v2 = t[k] * w[0] + t[3 + k] * w[1] + t[6 + k] * w[2];
            d += f[k] * v2;
            if (v2 < end[k]) end[k] = v2;
            if (v2 > end[k + 3]) end[k + 3] = v2;
          }
          if (f[0] || f[1] || f[2]) addPlane(planes[slot], f, d);
          const at6 = slot * 6;
          const turned = face[at6 + 3] * f[0] + face[at6 + 4] * f[1] + face[at6 + 5] * f[2] < 0 ? -1 : 1;
          for (let k = 0; k < 3; k++) {
            face[at6 + k] += f[k];
            face[at6 + 3 + k] += f[k] * turned;
          }
        }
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
  if (!feel) return { count: sorted.length, centers, colors, sizes: null, grid: null };
  const faces = new Float32Array(sorted.length * 3);
  const flat = new Uint8Array(sorted.length);
  const where = new Int32Array(sorted.length * 3);
  sorted.forEach(({ key, slot }, i) => {
    const count = sum[slot * 4 + 3];
    for (let k = 0; k < 3; k++) faces[i * 3 + k] = face[slot * 6 + k] / count;
    flat[i] = Math.hypot(face[slot * 6 + 3], face[slot * 6 + 4], face[slot * 6 + 5]) / count > 0.9 ? 1 : 0;
    where[i * 3] = key % n[0];
    where[i * 3 + 1] = Math.floor(key / n[0]) % n[1];
    where[i * 3 + 2] = Math.floor(key / n[0] / n[1]);
  });
  return { count: sorted.length, centers, colors, sizes: null, grid: { n, org, where, faces, flat, planes: sorted.map(({ slot }) => planes[slot]), ends: sorted.map(({ slot }) => ends[slot]) } };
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

// modules/build-effects/src/own.js
var MOST_CODE2 = 4e3;
var LANDING = 0.12;
var OUT = { x: "x", y: "y", z: "z", rx: 0, ry: 0, rz: 0, scale: 1, r: "r", g: "g", b: "b" };
var ROW = Object.keys(OUT).length;
var EXAMPLES = {
  "Drop from the sky": `// Runs once for every cube, for every moment.
// progress goes from 0 (start) to 1 (built). order is this cube's turn, 0 to 1.
const mine = clamp(progress * 1.6 - order * 0.6);

// 1 while it waits up there, 0 when it is home
const left = 1 - ease(mine);

// x, y, z is the cube's place, in metres. y is up.
out.y = y + left * 6;

// not there before its turn
out.scale = clamp(mine * 8);`,
  "Ribbon around it": `// The cubes come in on one long ribbon that winds round the object.
const mine = clamp(progress * 1.5 - order * 0.5);
const left = 1 - smooth(mine);

// turn the place around the middle: three times round, wider at the start
const turn = left * 6.283 * 3;
const wide = 1 + left * 2;
out.x = (x * Math.cos(turn) - z * Math.sin(turn)) * wide;
out.z = (x * Math.sin(turn) + z * Math.cos(turn)) * wide;

// up and down along the ribbon. random is this cube's own number, 0 to 1
out.y = y + Math.sin(turn * 2 + random) * left;

// rx, ry, rz turn the cube itself, in radians
out.ry = -turn;
out.scale = clamp(mine * 6);`,
  "Wave of colour": `// All cubes stand from the start. A wave goes up, and behind it they get their colour.
const front = progress * 1.4 - order;

// how close the wave is to this cube: 1 in the middle of it
const near = clamp(1 - Math.abs(front - 0.2) * 5);

// it grows and lifts while the wave passes
out.scale = 1 + near * 0.5;
out.y = y + near * 0.15;

// r, g, b is the cube's own colour, each 0 to 1. Start from a dark blue
const seen = clamp(front * 4);
out.r = mix(0.02, r, seen) + near * 0.4;
out.g = mix(0.05, g, seen) + near * 0.4;
out.b = mix(0.12, b, seen) + near * 0.4;`
};
var wantsOwn = (s) => s.style === "voxels" && s.useCode === true && s.code.trim() !== "";
var givesColour = (code) => /\bout\s*\.\s*[rgb]\b/.test(code.replace(/\/\/[^\n]*|\/\*[^]*?\*\//g, ""));
var withOwn = (s) => wantsOwn(s) && s.colour !== "own colours" && givesColour(s.code) ? { ...s, colour: "own colours" } : s;
var edgeOf = (cloud, i) => cloud.cell * (cloud.sizes ? Math.max(cloud.sizes[i * 3], cloud.sizes[i * 3 + 1], cloud.sizes[i * 3 + 2]) : 1);
function openOwn(api, s, cloud, plan, ranks) {
  const n = cloud.count;
  let batch = null;
  let gone = false;
  const own = {
    message: "",
    waiting: true,
    /** @param {number} progress @returns {Float32Array | null} */
    rows(progress) {
      if (!batch) return null;
      let out = null;
      try {
        out = batch.run({ progress, seconds: progress * s.seconds });
      } catch (error) {
        own.message = String(
          /** @type {any} */
          error?.message ?? error
        ).slice(0, 160);
        own.waiting = false;
        return null;
      }
      own.waiting = batch.state === "loading";
      own.message = out ? "" : batch.state === "loading" ? "" : batch.reason || "it was stopped";
      return out;
    },
    dispose() {
      gone = true;
      batch?.dispose();
      batch = null;
    }
  };
  const fail = (text) => {
    own.waiting = false;
    own.message = text;
  };
  if (!api.sandbox?.batch) {
    fail("this version of the app cannot run own code yet");
    return own;
  }
  const col = (f) => Float32Array.from({ length: n }, (_, i) => f(i));
  Promise.resolve().then(
    () => api.sandbox.batch({
      code: s.code,
      items: n,
      input: {
        x: plan.a,
        y: plan.h,
        z: plan.b,
        size: col((i) => edgeOf(cloud, i)),
        r: col((i) => cloud.colors[i * 3]),
        g: col((i) => cloud.colors[i * 3 + 1]),
        b: col((i) => cloud.colors[i * 3 + 2]),
        random: col((i) => hash01(s.seed, i, 11)),
        order: ranks
      },
      params: ["progress", "seconds"],
      output: OUT
    })
  ).then(
    (made) => {
      if (gone) made.dispose();
      else batch = made;
    },
    (error) => fail(String(error?.message ?? error).replace(/^sandbox\.batch: /, "").slice(0, 160))
  );
  return own;
}
var ownShare = (progress) => 1 - smooth(clamp01((progress - (1 - LANDING)) / LANDING));
function putOwn(m, at, row, j, k, plan, i, sx, sy, sz) {
  const { A, B, U, origin } = plan;
  const px = plan.a[i] + (row[j] - plan.a[i]) * k;
  const py = plan.h[i] + (row[j + 1] - plan.h[i]) * k;
  const pz = plan.b[i] + (row[j + 2] - plan.b[i]) * k;
  const size = Math.max(0, 1 + (Math.min(50, row[j + 6]) - 1) * k);
  const cx = Math.cos(row[j + 3] * k);
  const wx = Math.sin(row[j + 3] * k);
  const cy = Math.cos(row[j + 4] * k);
  const wy = Math.sin(row[j + 4] * k);
  const cz = Math.cos(row[j + 5] * k);
  const wz = Math.sin(row[j + 5] * k);
  const R = [cy * cz, wx * wy * cz - cx * wz, cx * wy * cz + wx * wz, cy * wz, wx * wy * wz + cx * cz, cx * wy * wz - wx * cz, -wy, wx * cy, cx * cy];
  const edge = [sx * size, sy * size, sz * size];
  for (let c = 0; c < 3; c++) {
    const e0 = A[c];
    const e1 = U[c];
    const e2 = B[c];
    const t0 = R[0] * e0 + R[1] * e1 + R[2] * e2;
    const t1 = R[3] * e0 + R[4] * e1 + R[5] * e2;
    const t2 = R[6] * e0 + R[7] * e1 + R[8] * e2;
    for (let r = 0; r < 3; r++) m[at + c * 4 + r] = (A[r] * t0 + U[r] * t1 + B[r] * t2) * edge[c];
    m[at + c * 4 + 3] = 0;
  }
  for (let r = 0; r < 3; r++) m[at + 12 + r] = origin[r] + A[r] * px + B[r] * pz + U[r] * py;
  m[at + 15] = 1;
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
var GREY2 = [0.6, 0.6, 0.62];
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
  const base = m.color?.isColor ? [m.color.r, m.color.g, m.color.b] : [...GREY2];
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
      // a mirrored object turns its triangles round; a material may show only their back
      turned: (mesh.matrixWorld.determinant() < 0 ? -1 : 1) * (materials[0]?.side === THREE.BackSide ? -1 : 1),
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
    side: (i) => partOf(i)?.turned ?? 1,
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
function voxelView(THREE, parent, object, s, cloud, calm, own = null) {
  s = withOwn(s);
  const frame = frameMatrix(THREE, object, new THREE.Matrix4());
  const n = cloud.count;
  const plan = layOut(cloud.centers, n, localUp(THREE, frame), cloud.cell);
  const { a, b, h, env, A, B, U, origin } = plan;
  const layered = s.motion === "layers" && s.order !== "random";
  const ranks = ranksOf(s.order, plan, s.seed, layered ? 0 : s.uneven);
  const steps = planOf(s);
  const waveRanks = steps.wave ? ranksOf(s.waveOrder, plan, s.seed, 0.06) : ranks;
  const { sizes } = cloud;
  const tall = [0, 1, 2].reduce((best, k) => Math.abs(U[k]) > Math.abs(U[best]) ? k : best, 0);
  env.look = s;
  const tops = Float32Array.from({ length: n }, (_, i) => topShare(s, h[i], env.tall));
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
  const sinks = !calm && s.takeoverStyle === "sink in" && cloud.sink ? cloud.sink : null;
  const turns = sinks ? ranksOf(s.leaveOrder !== "same" ? s.leaveOrder : s.order === "random" ? "bottom up" : s.order, plan, s.seed, 0) : null;
  const breath = sinks ? s.breath : 0;
  const wait = breath ? s.breathLength * 0.55 : 0;
  const waved = breath > 0 || s.leaveWave !== 0.3 || s.leaveOrder !== "same";
  const plainColour = (steps.grey || sinks || own && givesColour(s.code)) && n ? Float32Array.from(mesh.instanceColor.array) : null;
  const grey = steps.grey && plainColour ? new Float32Array(n * 3) : null;
  const tinted = plainColour ? new Float64Array(n).fill(1) : null;
  if (plainColour) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  if (plainColour && grey) {
    const dark = new THREE.Color(s.greyFrom);
    const light = new THREE.Color(s.greyTo);
    dark.convertLinearToSRGB();
    light.convertLinearToSRGB();
    for (let i = 0; i < n; i++) color.copy(dark).lerp(light, hash01(s.seed, i, 10)).convertSRGBToLinear().toArray(grey, i * 3);
  }
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.visible = false;
  parent.add(mesh);
  const share = shareOf(s, cubeShare(s.order));
  const o = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
  let drawnAt = -1;
  const paints = !!own && givesColour(s.code);
  let rows2 = null;
  function place(built) {
    const phase = voxelPhase(built, s);
    const m = mesh.instanceMatrix.array;
    if (rows2) {
      const k = ownShare(phase.move);
      for (let i = 0; i < n; i++) putOwn(m, i * 16, rows2, i * ROW, k, plan, i, cloud.cell * (sizes ? sizes[i * 3] : 1), cloud.cell * (sizes ? sizes[i * 3 + 1] : 1), cloud.cell * (sizes ? sizes[i * 3 + 2] : 1));
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }
    for (let i = 0; i < n; i++) {
      const u = calm ? 1 : unitProgress(phase.move, ranks[i], share);
      if (sizes) env.half = cloud.cell * sizes[i * 3 + tall] / 2;
      moveMixed(o, s, tops[i], u, phase.move, a[i], b[i], h[i], env, rnd[i * 4], rnd[i * 4 + 1], rnd[i * 4 + 2], rnd[i * 4 + 3]);
      let size = o.s;
      if (phase.settle > 0 && !calm && !sinks) size *= settleSize(phase.settle, rnd[i * 4]);
      size *= cloud.cell * (u < 1 ? s.flying : 1);
      let x = origin[0] + A[0] * o.a + B[0] * o.b + U[0] * o.h;
      let y = origin[1] + A[1] * o.a + B[1] * o.b + U[1] * o.h;
      let z = origin[2] + A[2] * o.a + B[2] * o.b + U[2] * o.h;
      const at = i * 16;
      let sx = sizes ? size * sizes[i * 3] : size;
      let sy = sizes ? size * sizes[i * 3 + 1] : size;
      let sz = sizes ? size * sizes[i * 3 + 2] : size;
      if (sinks && turns && phase.settle > 0) {
        const turn = turnOf(phase.settle, turns[i], s.leaveWave);
        const k = sunk(turn, wait);
        const left = vanish(phase.settle);
        const j = i * 6;
        const out = breath ? breath * swell(turn, s.breathLength) : 0;
        if (out > 0) {
          const way = Math.hypot(sinks[j], sinks[j + 1], sinks[j + 2]);
          const by = way > 1e-9 ? -out * env.r * 0.08 * (0.95 + 0.1 * rnd[i * 4]) / way : 0;
          x += by * sinks[j];
          y += by * sinks[j + 1];
          z += by * sinks[j + 2];
          const more = 1 + out * 0.3;
          sx *= more;
          sy *= more;
          sz *= more;
        }
        x += k * sinks[j];
        y += k * sinks[j + 1];
        z += k * sinks[j + 2];
        sx = (sx - k * sinks[j + 3]) * left;
        sy = (sy - k * sinks[j + 4]) * left;
        sz = (sz - k * sinks[j + 5]) * left;
      }
      if (o.angle) {
        const ax = axes[i * 3];
        const ay = axes[i * 3 + 1];
        const az = axes[i * 3 + 2];
        const c = Math.cos(o.angle);
        const sn = Math.sin(o.angle);
        const t = 1 - c;
        m[at] = (t * ax * ax + c) * sx;
        m[at + 1] = (t * ax * ay + sn * az) * sx;
        m[at + 2] = (t * ax * az - sn * ay) * sx;
        m[at + 4] = (t * ax * ay - sn * az) * sy;
        m[at + 5] = (t * ay * ay + c) * sy;
        m[at + 6] = (t * ay * az + sn * ax) * sy;
        m[at + 8] = (t * ax * az + sn * ay) * sz;
        m[at + 9] = (t * ay * az - sn * ax) * sz;
        m[at + 10] = (t * az * az + c) * sz;
      } else {
        m[at] = sx;
        m[at + 5] = sy;
        m[at + 10] = sz;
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
  function tint(built) {
    if (!plainColour || !tinted) return;
    const { settle } = voxelPhase(built, s);
    const all = sinks && cloud.glow ? Math.min(1, settle / 0.5) : 0;
    const c = mesh.instanceColor.array;
    if (rows2 && paints) {
      const k = ownShare(voxelPhase(built, s).move);
      for (let i = 0; i < n; i++) {
        tinted[i] = NaN;
        for (let e = 0; e < 3; e++) c[i * 3 + e] = plainColour[i * 3 + e] + (clamp01(rows2[i * ROW + 7 + e]) - plainColour[i * 3 + e]) * k;
      }
      mesh.instanceColor.needsUpdate = true;
      return;
    }
    let changed = false;
    for (let i = 0; i < n; i++) {
      const even = sinks && turns && waved && cloud.glow && settle > 0 ? Math.min(1, turnOf(settle, turns[i], s.leaveWave) / 0.5) : all;
      const k = even ? 1 + even : colourAt(built, steps, ranks[i], share, waveRanks[i]);
      if (k === tinted[i]) continue;
      tinted[i] = k;
      changed = true;
      for (let j = i * 3; j < i * 3 + 3; j++) c[j] = k === 1 || !grey && !even ? plainColour[j] : even && cloud.glow ? plainColour[j] + (cloud.colors[j] * cloud.glow[i] - plainColour[j]) * even : grey[j] + (plainColour[j] - grey[j]) * k;
    }
    if (changed) mesh.instanceColor.needsUpdate = true;
  }
  return {
    cubes: n,
    calls: 1,
    show(built) {
      const phase = voxelPhase(built, s);
      if (!n) return built >= 0.5 ? NOTHING : hideAll(object);
      const now = own && !calm && !phase.real ? own.rows(phase.move) : null;
      if (!!now !== !!rows2) drawnAt = -1;
      rows2 = now;
      mesh.visible = !(own?.waiting && !calm && !phase.real && !rows2);
      frameMatrix(THREE, object, mesh.matrix);
      mesh.matrixWorldNeedsUpdate = true;
      if (calm) {
        if (drawnAt < 0) place(0);
        material.opacity = phase.real ? 1 - phase.settle : phase.move;
      } else if (drawnAt !== built) place(built);
      if (drawnAt !== built) tint(built);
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
    share: shareOf(s, partShare(s.order, parts.length))
  };
}
function pieceView(THREE, _parent, object, s, _cloud, calm) {
  const { parts, plan, ranks, share } = partPlan(THREE, object, s);
  const { a, b, h, env, A, B, U, origin } = plan;
  env.look = s;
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
        moveMixed(o, s, topShare(s, h[i], env.tall), u, built, a[i], b[i], h[i], env, r[0], r[1], r[2], r[3]);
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
  const shell = new THREE.Color(s.blockColour);
  const fill2 = new THREE.Color(s.fillColour);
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
        row = { node, settings: cleanSettings(node.data), params: null, inputs: {}, seen: /* @__PURE__ */ new Set(), sources: [], byEvent: [], wired: false, driven: false, targets: [], plain: [], edge: null, high: false, running: "", preview: null, scrub: null, draft: null, draftEnds: 0, wiredKeys: [], shape: "" };
        rows2.set(node.id, row);
      }
      row.node = node;
      if (row.draftEnds) endDraft(row);
      const into = edges.filter((e) => e.target === node.id);
      const triggers = into.filter((e) => e.targetHandle === "trigger");
      row.sources = triggers.map((e) => e.source);
      row.byEvent = row.sources.map((id) => byId.get(id)).filter((n) => n?.type === "onseqevent");
      row.wired = triggers.length > 0;
      row.driven = into.some((e) => e.targetHandle === "progress");
      row.wiredKeys = into.map((e) => e.targetHandle).filter((h) => FIELD.has(h));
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
  function settingsOf(row) {
    if (row.draftEnds && clock() > row.draftEnds) endDraft(row);
    const data = { ...row.node.data, ...row.draft };
    for (const key of row.wiredKeys) if (row.params?.[key] !== void 0) data[key] = row.params[key];
    return cleanSettings(data);
  }
  function endDraft(row) {
    row.draft = null;
    row.draftEnds = 0;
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
    if (!show) shows.set(uuid, show = { sig: "", ask: "", checked: -Infinity, reads: 0, job: null, cloud: null, view: null, viewKey: "", own: null, ownKey: "" });
    return show;
  }
  const askOf = (s, targets) => [s.size, cubeCap(s.cubes, targets, small()), s.mix, s.mix ? s.seed : 0, s.takeoverStyle].join("|");
  function prepare(object, s, targets, fresh) {
    const show = showOf(object.uuid);
    const t = clock();
    if (show.job) return show;
    const cap = cubeCap(s.cubes, targets, small());
    const ask = askOf(s, targets);
    if (ask !== show.ask) show.reads = 0;
    else if (!fresh && t - show.checked < 1500 * 2 ** Math.min(4, show.reads)) return show;
    show.ask = ask;
    show.checked = t;
    object.updateWorldMatrix(true, true);
    const sig = ask + "|" + signatureOf(object);
    if (sig === show.sig) return show;
    show.sig = sig;
    show.reads++;
    const src = trianglesOf(THREE, object, frameMatrix(THREE, object, new THREE.Matrix4()).invert());
    show.job = { steps: voxelize(src, { size: s.size, cap, mix: s.mix, seed: s.seed, sink: s.takeoverStyle === "sink in" }), done: false, value: null, ms: 0, src };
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
      job.value = { count: 0, cell: 1, centers: new Float32Array(0), colors: new Float32Array(0), sizes: null, read: 0, tries: 0 };
    }
    const spent = clock() - t;
    job.ms += spent;
    stats.longestStepMs = Math.max(stats.longestStepMs, spent);
    if (!job.done && !failed) return;
    show.cloud = { ...job.value, roughness: job.src.roughness, metalness: job.src.metalness, shadow: job.src.shadow, made: stats.samples };
    show.job = null;
    show.viewKey = "";
    stats.sampledMs = job.ms;
    stats.samples++;
  }
  const said = /* @__PURE__ */ new Set();
  function ownOf(show, object, s, calm) {
    const wants = !calm && wantsOwn(s) && show.cloud?.count > 0;
    const key = wants ? [show.cloud.made, s.seed, s.order, s.seconds, s.code].join("|") : "";
    if (key !== show.ownKey) {
      show.own?.dispose();
      show.own = null;
      show.ownKey = key;
      if (wants) {
        const plan = layOut(show.cloud.centers, show.cloud.count, localUp(THREE, frameMatrix(THREE, object, new THREE.Matrix4())), show.cloud.cell);
        show.own = openOwn(api, s, show.cloud, plan, ranksOf(s.order, plan, s.seed, 0));
      }
    }
    const own = show.own;
    if (!own) return null;
    if (!show.view && own.waiting) own.rows(0);
    if (own.message && !said.has(own.message + s.code)) {
      if (said.size > 200) said.clear();
      said.add(own.message + s.code);
      api.toast?.("Build effect: own code does not run (" + own.message + "). The set motion runs instead.");
    }
    return own;
  }
  function dropOwn(show) {
    show.own?.dispose();
    show.own = null;
    show.ownKey = "";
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
      const s = row.settings = settingsOf(row);
      const list = objectsOf(row);
      let state;
      if (row.scrub !== null) {
        const built = builtAt(row.scrub * s.seconds, s);
        state = { elapsed: -3, built: built >= 1 ? null : built, running: false };
      } else if (row.preview !== null) {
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
        dropOwn(show);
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
        const behind = !!show.view && show.ask !== askOf(s, win.count);
        if (!active || changed || behind) prepare(object, s, win.count, active);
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
      const own = voxels ? ownOf(show, object, s, calm) : null;
      if (!voxels) dropOwn(show);
      if (built === null) continue;
      stats.showing++;
      let look;
      if (!active) look = hideAll(object);
      else if (voxels && (show.job || !show.cloud) && !show.view) look = s.direction === "build" ? hideAll(object) : null;
      else {
        const key = JSON.stringify(s) + calm;
        if (show.view && show.viewOwn !== own) dropView(show);
        if (show.viewKey !== key) {
          dropView(show);
          if (!rooted) {
            api.scene().add(root);
            api.own(root);
            rooted = true;
          } else if (root.parent !== api.scene()) api.scene().add(root);
          show.view = VIEWS[s.style](THREE, root, object, s, show.cloud, calm, own);
          show.viewOwn = own;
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
    for (const show of shows.values()) {
      dropView(show);
      dropOwn(show);
    }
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
      if (!row) return false;
      row.scrub = null;
      row.preview = clock();
      return true;
    },
    /** hold a node at a share of its time on this device only; null lets go @param {string} id @param {number | null} at */
    scrub(id, at) {
      const row = rows2.get(id);
      if (!row) return false;
      row.preview = null;
      row.scrub = at === null ? null : clamp01(at);
      return true;
    },
    /** settings a slider is being dragged through: shown here, sent to nobody; null when done @param {string} id @param {any} patch */
    draft(id, patch) {
      const row = rows2.get(id);
      if (!row) return false;
      row.draft = patch;
      row.draftEnds = 0;
      return true;
    },
    /** the drag is over and its value was written: show the draft until the graph brings it @param {string} id */
    settle(id) {
      const row = rows2.get(id);
      if (row?.draft) row.draftEnds = clock() + 500;
    },
    /** where the preview stands, 0..1; null = none runs @param {string} id */
    previewAt(id) {
      const row = rows2.get(id);
      if (!row) return null;
      if (row.scrub !== null) return row.scrub;
      return row.preview === null ? null : Math.min(1, (clock() - row.preview) / 1e3 / row.settings.seconds);
    },
    /** the settings in force @param {string} id */
    settings: (id) => rows2.get(id)?.settings ?? null,
    /** the nodes that name an object @param {string} uuid @returns {string[]} */
    nodesFor(uuid) {
      if (stale) readGraph();
      return [...rows2.values()].filter((row) => row.plain.includes(uuid) || row.seen.has(uuid)).map((row) => row.node.id);
    },
    /** how a node's own code is doing: '' while all is well @param {string} id */
    ownSays(id) {
      const row = rows2.get(id);
      if (!row || !row.settings || !wantsOwn(row.settings)) return "";
      for (const o of objectsOf(row)) {
        const message = shows.get(o.uuid)?.own?.message;
        if (message) return message;
      }
      return "";
    },
    stopPreview(id) {
      const row = rows2.get(id);
      if (!row) return;
      row.preview = null;
      row.scrub = null;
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
      clouds: [...shows].map(([uuid, v]) => ({ uuid, count: v.cloud?.count ?? 0, cell: v.cloud?.cell ?? 0, busy: !!v.job, view: !!v.view, own: v.own ? { waiting: v.own.waiting, message: v.own.message } : null }))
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
    // named sockets, so each one sits beside its own row whatever rows are hidden
    inputs: ["trigger", "progress"],
    inputLabels: { trigger: "Trigger", progress: "Progress (0 to 1)" },
    note: "Preview, presets and all settings: right-click the object, Build effect.",
    dataDocs: detailDocs(),
    def: {
      doc: "Makes an object build itself or come apart when Trigger fires: flying cubes, its own parts, or a hologram. Wire it into an Object Selector. Progress (0 to 1) sets the moment by hand. Done fires at the end. The object never changes. Assistants: how-tos are in the overlap and uneven texts.",
      inputs: {
        trigger: { id: "trigger", type: "event" },
        progress: { id: "progress", type: "number" }
      },
      outputs: { done: { id: "done", type: "event" } },
      params: { ...DEFAULTS },
      controls: cardControls(),
      controlsFor: detailControls,
      validate: reasonsFor,
      run: (inputs, params, ctx) => live.rt?.run(inputs, params, ctx),
      eval: (_inputs, _params, ctx) => ({ done: live.rt?.done(ctx?.trigger) ?? 0 })
    }
  }
];

// modules/build-effects/src/window.js
var STORE = "mixes";
var OPEN = "sections";
var CSS = `
.build-effects-window{grid-column:1/-1;display:flex;flex-direction:column;gap:8px;min-width:0;--bfx-h:32px}
.build-effects-window [hidden]{display:none!important}
.build-effects-window .bfx-line{display:flex;align-items:center;gap:6px;min-width:0}
.build-effects-window .bfx-line>*{min-width:0}
.build-effects-window .bfx-grow{flex:1 1 auto}
.build-effects-window button:not(.tbx-sec-head){min-height:var(--bfx-h);min-width:var(--bfx-h);padding-inline:10px;font-size:12px}
.build-effects-window .tbx-sec-head{min-height:var(--bfx-h);width:100%;margin:0}
.build-effects-window select,.build-effects-window input[type=text],.build-effects-window input[type=number],.build-effects-window textarea{min-height:var(--bfx-h);padding:4px 6px;font-size:12px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset);color:var(--text-2);color-scheme:dark light;max-width:100%;box-sizing:border-box}
.build-effects-window input[type=range]{min-height:var(--bfx-h);accent-color:var(--accent);width:100%;margin:0;touch-action:pan-y}
.build-effects-window input[type=number]{width:66px;flex:0 0 auto}
.build-effects-window input[type=color]{width:56px;height:var(--bfx-h);padding:2px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset)}
.build-effects-window textarea{width:100%;min-height:96px;font-family:monospace;resize:vertical;user-select:text}
.build-effects-window .bfx-code{min-height:180px;white-space:pre;overflow:auto;tab-size:2}
.build-effects-window .bfx-field{display:grid;grid-template-columns:minmax(84px,34%) minmax(0,1fr);align-items:center;gap:0 6px}
.build-effects-window .bfx-field>label{font-size:12px;overflow-wrap:anywhere}
.build-effects-window .bfx-doc{grid-column:1/-1;font-size:11px;line-height:1.35;color:var(--text-muted);display:none}
.build-effects-window .bfx-field:focus-within .bfx-doc{display:block}
.build-effects-window .bfx-check{display:flex;align-items:center;min-height:var(--bfx-h);min-width:var(--bfx-h)}
.build-effects-window .bfx-check .tbx-check{width:18px;height:18px}
.build-effects-window .bfx-say{font-size:12px;line-height:1.4;overflow-wrap:anywhere;user-select:text}
.build-effects-window .bfx-bad{color:var(--icon-danger)}
.build-effects-window :is(select,input,textarea):focus-visible{outline:2px solid var(--accent);outline-offset:1px}
@media (max-width:640px),(pointer:coarse){.build-effects-window{--bfx-h:44px}.build-effects-window select,.build-effects-window input[type=text],.build-effects-window input[type=number],.build-effects-window textarea{font-size:16px}}
`;
function registerWindow(api, rt) {
  let picked = "";
  let wanted = "";
  let held = false;
  let redraw = null;
  const mine = () => cleanMixes(api.storage?.get?.(STORE));
  const effects = () => api.flow.nodes().filter((n) => n.type === TYPE);
  const picks = () => (api.selectedUuids?.() ?? [api.selectedUuid?.()]).filter(Boolean);
  function choose(id2) {
    if (id2 === picked) return;
    letGo();
    picked = id2;
  }
  function letGo() {
    held = false;
    rt.draft(picked, null);
    rt.stopPreview(picked);
  }
  const nodeNow = () => effects().find((n) => n.id === picked);
  function write(patch) {
    const data = nodeNow()?.data;
    if (!data) return;
    const now = cleanSettings(data);
    if (Object.keys(patch).every((k) => now[k] === patch[k])) rt.draft(picked, null);
    else {
      api.flow.setNodeData(picked, patch);
      rt.settle(picked);
    }
    if (!held) rt.preview(picked);
  }
  function addTo(uuids) {
    const list = uuids.slice(0, 8);
    if (!list.length) return api.toast("Select an object first");
    const at = api.flow.freeRegion?.({ w: 760, h: 200 * list.length }) ?? { x: 0, y: 0 };
    const nodes = [{ type: "onclick", x: at.x, y: at.y }, { type: TYPE, x: at.x + 230, y: at.y }];
    const edges = [{ from: 0, to: 1, handle: "trigger" }];
    list.forEach((uuid, i) => {
      nodes.push(
        /** @type {any} */
        { type: "objectselector", x: at.x + 520, y: at.y + i * 200, data: { selected: uuid } }
      );
      edges.push({ from: 1, to: 2 + i, fromHandle: "done" });
    });
    const made = api.flow.addNodes({ nodes, edges });
    if (made.length) {
      choose(made[1]);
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
  const button = (text, act, cls = "tbx-cmd") => {
    const b = (
      /** @type {HTMLButtonElement} */
      el("button", cls, text)
    );
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  };
  const line = (...kids) => {
    const r = el("div", "bfx-line");
    r.append(...kids);
    return r;
  };
  const fill2 = (select, options, value) => {
    select.replaceChildren(
      ...options.map((o) => {
        const option = document.createElement("option");
        option.value = o.value;
        option.textContent = o.text;
        return option;
      })
    );
    select.value = value;
  };
  const chooser = (label, act) => {
    const select = (
      /** @type {HTMLSelectElement} */
      el("select", "bfx-grow")
    );
    select.setAttribute("aria-label", label);
    select.addEventListener("change", () => act(select.value));
    return select;
  };
  function section(box, title, open, kids) {
    const saved = api.storage?.get?.(OPEN) ?? {};
    const isOpen = typeof saved?.[title] === "boolean" ? saved[title] : open;
    const head = (
      /** @type {HTMLButtonElement} */
      el("button", "tbx-sec-head")
    );
    head.type = "button";
    const arrow = el("span", "tbx-sec-chev", "\u203A");
    arrow.setAttribute("aria-hidden", "true");
    head.append(arrow, document.createTextNode(title));
    const body = el("div", "");
    body.style.cssText = "display:flex;flex-direction:column;gap:6px;min-width:0";
    body.append(...kids);
    const set = (v) => {
      head.setAttribute("aria-expanded", String(v));
      body.hidden = !v;
    };
    set(isOpen);
    head.addEventListener("click", () => {
      const v = body.hidden;
      set(v);
      api.storage?.set?.(OPEN, { ...api.storage?.get?.(OPEN) ?? {}, [title]: v });
    });
    const wrap2 = el("div", "");
    wrap2.append(head, body);
    box.append(wrap2);
    return wrap2;
  }
  let serial = 0;
  function fieldRow(f) {
    const id2 = "bfx-" + ++serial;
    const wrap2 = el("div", "bfx-field");
    wrap2.dataset.field = f.key;
    const label = (
      /** @type {HTMLLabelElement} */
      el("label", "", f.label + (f.unit ? " (" + f.unit + ")" : ""))
    );
    label.htmlFor = id2;
    const doc = el("div", "bfx-doc", f.doc);
    doc.id = id2 + "-doc";
    const inputs = [];
    const make = (type) => {
      const input = (
        /** @type {HTMLInputElement} */
        el("input", "")
      );
      input.type = type;
      inputs.push(input);
      return input;
    };
    let put;
    let where;
    if (f.type === "choice") {
      const select = (
        /** @type {HTMLSelectElement} */
        el("select", "")
      );
      fill2(select, (f.options ?? []).map((o) => ({ value: o, text: o })), f.def);
      select.addEventListener("change", () => write({ [f.key]: select.value }));
      inputs.push(select);
      put = (v) => select.value = v;
      where = select;
    } else if (f.type === "switch") {
      const input = make("checkbox");
      input.className = "tbx-check";
      input.addEventListener("change", () => write({ [f.key]: input.checked }));
      put = (v) => input.checked = v;
      where = el("label", "bfx-check");
      where.append(input);
    } else if (f.type === "colour") {
      const input = make("color");
      input.addEventListener("input", () => rt.draft(picked, { [f.key]: input.value }));
      input.addEventListener("change", () => write({ [f.key]: input.value }));
      put = (v) => input.value = v;
      where = input;
    } else {
      const range = make("range");
      const exact = make("number");
      range.min = String(f.from ?? f.min);
      range.max = String(f.to ?? f.max);
      range.step = String(f.step);
      exact.min = String(f.min);
      exact.max = String(f.max);
      exact.step = f.type === "whole" ? "1" : "any";
      exact.setAttribute("aria-label", f.label + ", exact value");
      range.addEventListener("input", () => {
        exact.value = range.value;
        rt.draft(picked, { [f.key]: Number(range.value) });
      });
      range.addEventListener("change", () => write({ [f.key]: Number(range.value) }));
      exact.addEventListener("change", () => {
        const v = cleanSettings({ [f.key]: exact.value })[f.key];
        put(v);
        write({ [f.key]: v });
      });
      put = (v) => {
        range.value = String(v);
        exact.value = String(v);
      };
      where = line(range, exact);
    }
    inputs[0].id = id2;
    for (const input of inputs) input.setAttribute("aria-describedby", doc.id);
    wrap2.append(label, where, doc);
    return {
      f,
      wrap: wrap2,
      /** @param {any} s */
      show(s) {
        const useful = matters(f, s);
        wrap2.hidden = !useful;
        if (useful && !inputs.includes(document.activeElement)) put(s[f.key]);
        else if (useful && f.type !== "number" && f.type !== "whole") put(s[f.key]);
      }
    };
  }
  function codeRow(f, tell) {
    const wrap2 = el("div", "");
    wrap2.dataset.field = f.key;
    wrap2.style.cssText = "display:flex;flex-direction:column;gap:6px;min-width:0";
    const area = (
      /** @type {HTMLTextAreaElement} */
      el("textarea", "bfx-code")
    );
    area.setAttribute("aria-label", "Own code");
    area.spellcheck = false;
    area.wrap = "off";
    area.maxLength = MOST_CODE2;
    area.placeholder = "out.y = y + (1 - ease(progress)) * 6;";
    const state = el("div", "bfx-say");
    state.setAttribute("aria-live", "polite");
    let shown2 = "";
    let node = "";
    const pick = chooser("Example", () => {
    });
    fill2(pick, Object.keys(EXAMPLES).map((k) => ({ value: k, text: k })), Object.keys(EXAMPLES)[0]);
    const run = (code) => {
      if (!code.trim()) return tell("Write some code first, or use an example.", true);
      shown2 = code;
      write({ code, useCode: true });
      tell("");
    };
    const help = el("div", "bfx-say", f.doc);
    wrap2.append(
      line(
        pick,
        button("Use example", () => {
          area.value = EXAMPLES[pick.value];
          run(area.value);
        })
      ),
      area,
      line(button("Run this code", () => run(area.value), "tbx-primary"), button("Undo typing", () => area.value = shown2)),
      state,
      help
    );
    return {
      f,
      wrap: wrap2,
      /** @param {any} s */
      show(s) {
        wrap2.hidden = !matters(f, s);
        if (node !== picked || s.code !== shown2 && area.value === shown2) area.value = s.code;
        node = picked;
        shown2 = s.code;
        this.look(s);
      },
      /** @param {any} [s] */
      look(s = cleanSettings(nodeNow()?.data)) {
        const why = rt.ownSays(picked);
        const text = !s.useCode ? "Own code is off." : !s.code.trim() ? "There is no code yet." : why ? "It does not run: " + why + ". The set motion runs instead." : "It runs.";
        if (state.textContent !== text) state.textContent = text;
        state.classList.toggle("bfx-bad", !!why && s.useCode);
      }
    };
  }
  function mount(host) {
    const style = document.createElement("style");
    style.textContent = CSS;
    const box = el("div", "build-effects-window");
    host.append(style, box);
    const say = el("div", "bfx-say");
    say.setAttribute("role", "status");
    const tell = (text2, bad = false) => {
      say.textContent = text2;
      say.classList.toggle("bfx-bad", bad);
    };
    const add = button("Add to the selected object", () => {
      const list = picks();
      addTo(wanted && !list.includes(wanted) ? [wanted] : list);
      wanted = "";
    }, "tbx-primary");
    const none = el("div", "bfx-say", "No Build effect in this scene yet. Select an object and add one.");
    const which = chooser("Effect", (v) => {
      choose(v);
      bar.value = "0";
      sync();
    });
    const rest = el("div", "");
    rest.style.cssText = "display:flex;flex-direction:column;gap:8px;min-width:0";
    box.append(add, none, which, rest);
    const play = button("Play", () => {
      held = false;
      rt.preview(picked);
      follow();
    }, "tbx-primary");
    const stop = button("Stop", () => release());
    const bar = (
      /** @type {HTMLInputElement} */
      el("input", "bfx-grow")
    );
    bar.type = "range";
    bar.min = "0";
    bar.max = "1";
    bar.step = "0.005";
    bar.value = "0";
    bar.setAttribute("aria-label", "Moment of the effect");
    const clock = el("span", "bfx-say");
    clock.style.minWidth = "44px";
    const stamp = () => {
      const s = rt.settings(picked)?.seconds ?? 0;
      clock.textContent = (Number(bar.value) * s).toFixed(1) + " s";
      bar.setAttribute("aria-valuetext", clock.textContent);
    };
    bar.addEventListener("input", () => {
      held = true;
      rt.scrub(picked, Number(bar.value));
      stamp();
    });
    rest.append(line(play, stop, bar, clock));
    function release() {
      held = false;
      rt.stopPreview(picked);
      bar.value = "0";
      stamp();
    }
    let frame = 0;
    function follow() {
      if (frame) return;
      const step = () => {
        frame = 0;
        const at = rt.previewAt(picked);
        if (at === null || held) {
          if (!held) bar.value = "0";
          return stamp();
        }
        bar.value = String(at);
        stamp();
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }
    let preset = "Voxel storm";
    const presets = chooser("Preset", (v) => {
      preset = v;
      sync();
    });
    const use = button("Use", () => {
      const all = { ...READY_MIXES, ...mine() };
      if (!all[preset]) return;
      write({ ...all[preset] });
      tell('"' + preset + '" is on the effect.');
      follow();
    }, "tbx-primary");
    const remove = button("Delete", () => {
      const next = mine();
      delete next[preset];
      api.storage.set(STORE, next);
      tell('"' + preset + '" is deleted.');
      sync();
    }, "tbx-cmd tbx-danger");
    const name = (
      /** @type {HTMLInputElement} */
      el("input", "bfx-grow")
    );
    name.type = "text";
    name.placeholder = "Name of your preset";
    name.maxLength = 40;
    name.setAttribute("aria-label", "Name of your preset");
    const save = button("Save", () => {
      const key = name.value.trim();
      const node = nodeNow();
      if (!key) return tell("Give your preset a name first.", true);
      if (!node) return;
      if (api.storage.set(STORE, cleanMixes({ ...mine(), [key]: node.data })) === false) return tell("This device has no room left for presets.", true);
      preset = key;
      tell('"' + key + '" is saved on this device.');
      sync();
    });
    section(rest, "Presets", true, [line(presets, use, remove), line(name, save), button("Reset all settings", () => {
      write({ ...DEFAULTS });
      tell("All settings are as in a new effect.");
    })]);
    const fields = FIELDS.map((f) => f.type === "code" ? codeRow(f, tell) : fieldRow(f));
    const groups = GROUPS.map((g) => {
      const list = fields.filter((r) => r.f.group === g);
      return { list, wrap: section(rest, g, g !== "Motion details" && g !== "Own code", list.map((r) => r.wrap)) };
    });
    const text = (
      /** @type {HTMLTextAreaElement} */
      el("textarea", "")
    );
    text.setAttribute("aria-label", "Recipe as text");
    text.placeholder = "Paste a recipe here, then press Use this text";
    text.spellcheck = false;
    section(rest, "Recipe as text", false, [
      text,
      line(
        button("Copy", async () => {
          const node = nodeNow();
          if (!node) return;
          text.value = recipeText(node.data);
          try {
            await navigator.clipboard.writeText(text.value);
            tell("The recipe is copied.");
          } catch {
            text.focus();
            text.select();
            tell("The recipe is in the field above, ready to copy.");
          }
        }),
        button("Use this text", () => {
          const r = checkRecipe(text.value);
          if (!r.ok) return tell(r.reasons.slice(0, 6).join("\n") + (r.reasons.length > 6 ? "\nand " + (r.reasons.length - 6) + " more." : ""), true);
          write(r.settings);
          tell("The recipe is on the effect.");
          follow();
        }, "tbx-primary")
      )
    ]);
    say.style.whiteSpace = "pre-line";
    rest.append(say);
    function sync() {
      const list = effects();
      if (!list.some((n) => n.id === picked)) choose(list[0]?.id ?? "");
      none.hidden = !!picked && !wanted;
      none.textContent = wanted ? "This object has no Build effect yet. Press the button to add one." : "No Build effect in this scene yet. Select an object and add one.";
      rest.hidden = !picked;
      which.hidden = list.length < 2;
      if (!picked) return;
      fill2(which, list.map((n, i) => ({ value: n.id, text: i + 1 + ". " + (rt.targets(n.id).join(", ") || "no object yet") })), picked);
      const own = mine();
      const names = [...Object.keys(READY_MIXES).filter((k) => !own[k]), ...Object.keys(own)];
      if (!names.includes(preset)) preset = names[0];
      fill2(presets, names.map((k) => ({ value: k, text: own[k] ? k + " (yours)" : k })), preset);
      remove.hidden = !own[preset];
      const s = cleanSettings(nodeNow()?.data);
      for (const r of fields) r.show(s);
      for (const g of groups) g.wrap.hidden = g.list.every((r) => r.wrap.hidden);
      stamp();
      follow();
    }
    redraw = () => sync();
    sync();
    const off = api.flow.onChange(sync);
    const codes = (
      /** @type {any} */
      fields.find((r) => r.f.type === "code")
    );
    const watch = setInterval(() => picked && codes.look(), 400);
    return () => {
      clearInterval(watch);
      off?.();
      if (frame) cancelAnimationFrame(frame);
      letGo();
      redraw = null;
    };
  }
  const id = api.registerToolbox({
    id: "mixes",
    title: "Build effects",
    width: 340,
    minW: 280,
    sidebar: false,
    onOpen: () => {
      const own = picks().flatMap((u) => rt.nodesFor(u));
      if (own.length && !own.includes(picked)) choose(own[0]);
      redraw?.();
    },
    onClose: letGo,
    mount
  });
  api.registerMenu("Build effects", () => api.openToolbox(id));
  api.registerObjectAction?.({
    id: "open",
    label: "Build effect",
    icon: "box",
    tooltip: "Let this object build itself or come apart",
    where: "both",
    open: (target) => {
      const uuid = typeof target === "string" ? target : target?.uuid;
      const own = uuid ? rt.nodesFor(uuid) : [];
      if (own.length) choose(own[0]);
      api.openToolbox(id);
      wanted = own.length ? "" : uuid ?? "";
      redraw?.();
    }
  });
}

// modules/build-effects/src/index.js
var index_default = {
  id: "build-effects",
  name: "Build effects",
  version: "1.2.0",
  sdk: 2,
  provides: { nodes: rows },
  description: "An object or group builds itself from cubes of one or many sizes, grey first if you like, from its own parts or as a hologram, or comes apart, on a trigger.",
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
