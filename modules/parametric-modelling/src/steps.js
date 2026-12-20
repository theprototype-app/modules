// parametric-modelling: one slider per number in a shorthand recipe, and the recipe with one number
// changed. sculta-3d 0.4.7 has no parse API, so the module reads its own shorthand (recipe.js);
// a recipe written as sculta code (anything with '(') has no sliders.
// Pure: no DOM, no worker (test/run.mjs checks it in Node).

import { parseRecipe, serialise, canon } from './recipe.js';

/** [label, min, max, step] per argument of an op (Y-up: y is height) */
const ARGS = {
	box: [['width', 0.05, 5, 0.01], ['height', 0.05, 5, 0.01], ['depth', 0.05, 5, 0.01]],
	sphere: [['radius', 0.05, 3, 0.01], ['segments', 4, 64, 1]],
	icosphere: [['radius', 0.05, 3, 0.01]],
	cyl: [['radius', 0.02, 3, 0.01], ['height', 0.05, 5, 0.01], ['segments', 3, 64, 1]],
	cone: [['bottom radius', 0, 3, 0.01], ['top radius', 0, 3, 0.01], ['height', 0.05, 5, 0.01], ['segments', 3, 64, 1]],
	torus: [['ring radius', 0.05, 3, 0.01], ['tube radius', 0.01, 1, 0.005]],
	pipe: [['outer radius', 0.02, 3, 0.01], ['inner radius', 0.01, 3, 0.01], ['height', 0.05, 5, 0.01]],
	bevel: [['amount', 0, 0.5, 0.005], ['segments', 1, 8, 1]],
	inset: [['amount', 0, 0.5, 0.005]],
	shell: [['thickness', 0.005, 0.5, 0.005]],
	translate: [['x', -5, 5, 0.01], ['y', -5, 5, 0.01], ['z', -5, 5, 0.01]],
	rotate: [['x deg', -180, 180, 1], ['y deg', -180, 180, 1], ['z deg', -180, 180, 1]],
	scale: [['x', 0.05, 5, 0.01], ['y', 0.05, 5, 0.01], ['z', 0.05, 5, 0.01]],
	subsurf: [['levels', 0, 4, 1]],
	decimate: [['keep', 0.05, 1, 0.01]],
	array: [['count', 1, 20, 1], ['step x', -5, 5, 0.01], ['step y', -5, 5, 0.01], ['step z', -5, 5, 0.01]],
	at: [['at x', -5, 5, 0.01], ['at y', -5, 5, 0.01], ['at z', -5, 5, 0.01]],
	rot: [['rot x', -180, 180, 1], ['rot y', -180, 180, 1], ['rot z', -180, 180, 1]]
};

export const MAX_SLIDERS = 48;

/** the steps, or null for sculta code or a recipe that does not parse @param {unknown} text */
export function parseSteps(text) {
	try {
		return parseRecipe(text);
	} catch {
		return null;
	}
}

/** @param {string} op @param {number} j @param {number} value */
function rangeOf(op, j, value) {
	const row = /** @type {any} */ (ARGS)[canon(op)]?.[j];
	let [label, min, max, step] = row ?? [`value ${j + 1}`, Math.min(0, value * 2), Math.max(1, Math.abs(value) * 2), 0.01];
	// a typed number outside the usual range widens it, so the slider never rewrites it on sight
	min = Math.min(min, value);
	max = Math.max(max, value);
	return { label, min, max, step };
}

/** where a number sits: the step's args, its shape's args, a shape's at / rot ('s' prefix = the step's shape) */
const WHERE = ['a', 's', 'at', 'rot', 'sat', 'srot'];

/** @param {any} step @param {string} where @returns {number[] | undefined} */
function slot(step, where) {
	if (!step) return undefined;
	if (where === 'a') return step.args;
	const target = where.startsWith('s') ? step.shape : step;
	const key = where.startsWith('s') ? where.slice(1) : where;
	if (key === '') return step.shape?.args;
	return target?.[key];
}

/**
 * One slider row per number in the recipe (shapes inside a cut/union, at and rot included), capped
 * at MAX_SLIDERS. `write(v)` gives the node-data patch: the whole recipe with that one number changed.
 * @param {unknown} recipe
 * @returns {{key: string, kind: 'range', label: string, group: string, min: number, max: number, step: number, value: number, live: true, write: (v: number) => {recipe: string}}[]}
 */
export function stepControls(recipe) {
	const steps = parseSteps(recipe);
	if (!steps) return [];
	const rows = [];
	/** @param {number} i @param {string} where @param {number} j @param {string} op @param {number} value */
	const add = (i, where, j, op, value) => {
		if (rows.length >= MAX_SLIDERS) return;
		const r = rangeOf(op, j, value);
		rows.push({
			key: `step${i}.${where}${j}`,
			kind: /** @type {'range'} */ ('range'),
			label: `${i + 1} ${(where.startsWith('s') ? steps[i].shape?.op : steps[i].op) ?? op} ${r.label}`,
			group: 'Recipe steps',
			min: r.min,
			max: r.max,
			step: r.step,
			value,
			live: /** @type {true} */ (true),
			write: (/** @type {number} */ v) => ({ recipe: setStepArg(recipe, i, where, j, v) })
		});
	};
	steps.forEach((s, i) => {
		/** @type {any} */ const st = s;
		st.args.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 'a', j, st.op, v));
		st.at?.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 'at', j, 'at', v));
		st.rot?.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 'rot', j, 'rot', v));
		st.shape?.args.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 's', j, st.shape.op, v));
		st.shape?.at?.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 'sat', j, 'at', v));
		st.shape?.rot?.forEach((/** @type {number} */ v, /** @type {number} */ j) => add(i, 'srot', j, 'rot', v));
	});
	return rows;
}

/**
 * The recipe with one number replaced (step i, slot `where`, argument j). Returns the recipe
 * unchanged when it has no such number.
 * @param {unknown} recipe @param {number} i @param {string} where @param {number} j @param {number} value
 */
export function setStepArg(recipe, i, where, j, value) {
	const steps = parseSteps(recipe);
	const args = WHERE.includes(where) ? slot(steps?.[i], where) : undefined;
	if (!steps || !args || j >= args.length || !Number.isFinite(value)) return String(recipe ?? '');
	args[j] = value;
	return serialise(steps);
}

// ---- 99-sculpt: step cards (Inspector > Model) and viewport handles ----

/** steps the "Add step" buttons append (shorthand, Y-up), in button order */
export const ADD_STEPS = {
	bevel: 'bevel 0.05 2',
	subsurf: 'subsurf 1',
	shell: 'shell 0.05',
	inset: 'inset 0.05',
	array: 'array 2 1.2 0 0',
	cut: 'cut cyl 0.2 2',
	union: 'union sphere 0.4 at 0 0.5 0'
};

/** a step's card title, e.g. "2 bevel" or "3 subsurf (off)" @param {any} step @param {number} i */
export function cardTitle(step, i) {
	const shape = step.shape ? ` ${step.shape.op}` : '';
	return `${i + 1} ${step.op}${shape}${step.off ? ' (off)' : ''}`;
}

/**
 * The rows core's Inspector shows for a part (api.registerObjectControls): one card (group) per step,
 * its sliders (stepControls' keys) and its buttons (up, down, switch off / on, remove; the shape,
 * step 1, has none), then an "Add step" card. Sculta code gets no rows (it is edited in Code).
 * @param {unknown} recipe
 */
export function stepCards(recipe) {
	const steps = parseSteps(recipe);
	if (!steps) return [];
	const sliders = stepControls(recipe);
	/** @type {any[]} */
	const rows = [];
	const last = steps.length - 1;
	steps.forEach((s, i) => {
		const group = cardTitle(s, i);
		if (i > 0) {
			if (i > 1) rows.push({ key: `up:${i}`, kind: 'button', label: 'Move step up', icon: 'chevron-up', group });
			if (i < last) rows.push({ key: `down:${i}`, kind: 'button', label: 'Move step down', icon: 'chevron-down', group });
			rows.push({ key: `off:${i}`, kind: 'button', label: s.off ? 'Switch step on' : 'Switch step off', icon: s.off ? 'eye-off' : 'eye', group });
			rows.push({ key: `del:${i}`, kind: 'button', label: 'Remove step', icon: 'trash-2', group });
		}
		for (const r of sliders) if (r.key.startsWith(`step${i}.`)) rows.push({ key: r.key, kind: 'range', label: r.label.replace(/^\d+ \S+ /, ''), group, min: r.min, max: r.max, step: r.step, value: r.value });
	});
	if (steps.length < 32) for (const op of Object.keys(ADD_STEPS)) rows.push({ key: `add:${op}`, kind: 'button', label: `Add ${op}`, group: 'Add step', tooltip: `Adds | ${/** @type {any} */ (ADD_STEPS)[op]}` });
	return rows;
}

/**
 * The recipe after one control: a slider key (`step<i>.<where><j>`) with its number, or a button
 * (`up:i`, `down:i`, `off:i`, `del:i`, `add:<op>`). Returns null when the key does not fit this recipe.
 * @param {unknown} recipe @param {string} key @param {any} value
 * @returns {string | null}
 */
export function applyControl(recipe, key, value) {
	const steps = parseSteps(recipe);
	if (!steps) return null;
	const m = /^step(\d+)\.([a-z]+)(\d+)$/.exec(key);
	if (m) {
		const before = String(recipe ?? '');
		const next = setStepArg(recipe, Number(m[1]), m[2], Number(m[3]), Number(value));
		return next === before && !parseSteps(before) ? null : next;
	}
	const b = /^(up|down|off|del):(\d+)$/.exec(key);
	if (b) {
		const i = Number(b[2]);
		if (i < 1 || i >= steps.length) return null;
		if (b[1] === 'up' && i > 1) [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
		else if (b[1] === 'down' && i < steps.length - 1) [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
		else if (b[1] === 'off') /** @type {any} */ (steps[i]).off = !(/** @type {any} */ (steps[i]).off);
		else if (b[1] === 'del') steps.splice(i, 1);
		else return null;
		return serialise(steps);
	}
	const a = /^add:([a-z]+)$/.exec(key);
	if (a && Object.hasOwn(ADD_STEPS, a[1])) return `${serialise(steps)} | ${/** @type {any} */ (ADD_STEPS)[a[1]]}`;
	return null;
}

/** steps after which the shape's own numbers no longer sit where a handle would draw them */
const MOVES = new Set(['translate', 'move', 'rotate', 'rot', 'scale', 'array', 'mirror']);

/**
 * Viewport handles for the shape's size (api.registerObjectControls `handles`), in the part's local
 * space (the shape is centred on the object's origin): box width / height / depth on its faces, a
 * radius on the side, a height on the top. None when the shape is placed (`at` / `rot`), turned on
 * its side, or moved by a later step (the numbers would not sit under the dot).
 * @param {unknown} recipe
 * @returns {{key: string, origin: number[], dir: number[], perUnit: number}[]}
 */
export function stepHandles(recipe) {
	const steps = parseSteps(recipe);
	if (!steps) return [];
	/** @type {any} */ const s0 = steps[0];
	if (s0.at || s0.rot || (s0.axis && s0.axis !== 'y')) return [];
	if (steps.slice(1).some((s) => !s.off && MOVES.has(s.op))) return [];
	const a = s0.args;
	const k = (/** @type {number} */ j) => `step0.a${j}`;
	/** @type {{key: string, origin: number[], dir: number[], perUnit: number}[]} */
	const out = [];
	const op = canon(s0.op);
	if (op === 'box') {
		const [w, h = w, d = w] = a;
		if (a.length === 1) out.push({ key: k(0), origin: [w / 2, 0, 0], dir: [1, 0, 0], perUnit: 2 });
		else {
			out.push({ key: k(0), origin: [w / 2, 0, 0], dir: [1, 0, 0], perUnit: 2 });
			if (a.length > 1) out.push({ key: k(1), origin: [0, h / 2, 0], dir: [0, 1, 0], perUnit: 2 });
			if (a.length > 2) out.push({ key: k(2), origin: [0, 0, d / 2], dir: [0, 0, 1], perUnit: 2 });
		}
	} else if (op === 'sphere' || op === 'icosphere') out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
	else if (op === 'cyl') {
		out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
		if (a.length > 1) out.push({ key: k(1), origin: [0, a[1] / 2, 0], dir: [0, 1, 0], perUnit: 2 });
	} else if (op === 'cone') {
		const h = a[2] ?? 1;
		out.push({ key: k(0), origin: [a[0], -h / 2, 0], dir: [1, 0, 0], perUnit: 1 });
		if (a.length > 1) out.push({ key: k(1), origin: [a[1], h / 2, 0], dir: [1, 0, 0], perUnit: 1 });
		if (a.length > 2) out.push({ key: k(2), origin: [0, h / 2, 0], dir: [0, 1, 0], perUnit: 2 });
	} else if (op === 'pipe') {
		out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
		if (a.length > 1) out.push({ key: k(1), origin: [0, 0, a[1]], dir: [0, 0, 1], perUnit: 1 });
		if (a.length > 2) out.push({ key: k(2), origin: [0, a[2] / 2, 0], dir: [0, 1, 0], perUnit: 2 });
	} else if (op === 'torus') {
		out.push({ key: k(0), origin: [a[0], 0, 0], dir: [1, 0, 0], perUnit: 1 });
		if (a.length > 1) out.push({ key: k(1), origin: [0, a[1], a[0]], dir: [0, 1, 0], perUnit: 1 });
	}
	return out.filter((h) => h.origin.every(Number.isFinite));
}
