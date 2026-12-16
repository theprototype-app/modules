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
