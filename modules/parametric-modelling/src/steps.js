// parametric-modelling: a shorthand recipe as STEPS with typed numbers, and back to the recipe text.
// sculta-3d 0.4.7 has no parse API (eval/export/spec only), so the module owns this: it reads its
// own shorthand ("box 1 2 3 | bevel 0.05 | cut sphere 0.35"), never sculta code. A recipe written
// as sculta code (anything with '(') has no steps here: it stays a text-only recipe.
// Pure: no DOM, no worker (test/run.mjs checks it in Node).

import { PRIMITIVES } from './recipe.js';

const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

/** shorthand words that mean the same sculta op (kept as typed when written back) */
const SAME = { move: 'translate', round: 'bevel', subtract: 'cut', minus: 'cut', plus: 'union', cylinder: 'cyl' };

/** numbers a step takes when it has none (only where recipe.js fills them too) */
const STEP_DEFAULTS = { bevel: [0.05], inset: [0.05] };

/** [label, min, max, step] per argument of an op (sculta is Z-up: height is z) */
const ARGS = {
	box: [['width', 0.05, 5, 0.01], ['depth', 0.05, 5, 0.01], ['height', 0.05, 5, 0.01]],
	sphere: [['radius', 0.05, 3, 0.01]],
	icosphere: [['radius', 0.05, 3, 0.01]],
	cyl: [['radius', 0.02, 3, 0.01], ['height', 0.05, 5, 0.01]],
	cone: [['bottom radius', 0, 3, 0.01], ['top radius', 0, 3, 0.01], ['height', 0.05, 5, 0.01]],
	torus: [['ring radius', 0.05, 3, 0.01], ['tube radius', 0.01, 1, 0.005]],
	bevel: [['amount', 0, 0.5, 0.005]],
	inset: [['amount', 0, 0.5, 0.005]],
	shell: [['thickness', 0.005, 0.5, 0.005]],
	translate: [['x', -5, 5, 0.01], ['y', -5, 5, 0.01], ['z', -5, 5, 0.01]],
	rotate: [['x deg', -180, 180, 1], ['y deg', -180, 180, 1], ['z deg', -180, 180, 1]],
	scale: [['x', 0.05, 5, 0.01], ['y', 0.05, 5, 0.01], ['z', 0.05, 5, 0.01]],
	subsurf: [['levels', 0, 4, 1]]
};

export const MAX_SLIDERS = 48;

/**
 * @typedef {{op: string, args: number[]}} Shape
 * @typedef {{op: string, args: number[], shape?: Shape}} Step
 */

/** @param {string} word */
const canon = (word) => /** @type {any} */ (SAME)[word] ?? word;

/** @param {string[]} words @returns {Shape | null} */
function shapeOf(words) {
	const [op, ...rest] = words;
	if (!op || !Object.hasOwn(PRIMITIVES, op) || !rest.every((w) => NUM.test(w))) return null;
	const args = rest.length ? rest.map(Number) : [...PRIMITIVES[/** @type {keyof typeof PRIMITIVES} */ (op)]];
	return { op, args };
}

/**
 * The steps of a shorthand recipe, with every number typed (a bare "box" reads as box 1 1 1),
 * or null when the recipe is sculta code or does not parse (toScript says why).
 * @param {unknown} text @returns {Step[] | null}
 */
export function parseSteps(text) {
	const src = String(text ?? '').trim().toLowerCase();
	if (!src || src.includes('(')) return null;
	const parts = src.split('|').map((s) => s.trim().split(/\s+/).filter(Boolean));
	const head = shapeOf(parts[0]);
	if (!head) return null;
	/** @type {Step[]} */
	const steps = [head];
	for (const words of parts.slice(1)) {
		if (!words.length) return null;
		const [op, ...rest] = words;
		if (rest.length && Object.hasOwn(PRIMITIVES, rest[0])) {
			const shape = shapeOf(rest);
			if (!shape) return null;
			steps.push({ op, args: [], shape });
			continue;
		}
		if (!rest.every((w) => NUM.test(w))) return null;
		const fill = /** @type {any} */ (STEP_DEFAULTS)[canon(op)];
		steps.push({ op, args: rest.length ? rest.map(Number) : fill ? [...fill] : [] });
	}
	return steps;
}

/** a number as the recipe writes it: no float noise, no trailing zeros @param {number} n */
export function fmt(n) {
	const v = Math.round(n * 1e4) / 1e4;
	return Object.is(v, -0) ? '0' : String(v);
}

/** @param {Step[]} steps @returns {string} the recipe text */
export function serialiseSteps(steps) {
	return steps
		.map((s) => [s.op, ...s.args.map(fmt), ...(s.shape ? [s.shape.op, ...s.shape.args.map(fmt)] : [])].join(' '))
		.join(' | ');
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

/**
 * One slider row per number in the recipe (shapes inside a cut/union included), capped at
 * MAX_SLIDERS. `write(v)` gives the node-data patch: the whole recipe with that one number changed.
 * @param {unknown} recipe
 * @returns {{key: string, kind: 'range', label: string, group: string, min: number, max: number, step: number, value: number, live: true, write: (v: number) => {recipe: string}}[]}
 */
export function stepControls(recipe) {
	const steps = parseSteps(recipe);
	if (!steps) return [];
	const rows = [];
	/** @param {number} i @param {'a' | 's'} where @param {number} j @param {string} op @param {number} value */
	const add = (i, where, j, op, value) => {
		if (rows.length >= MAX_SLIDERS) return;
		const r = rangeOf(op, j, value);
		rows.push({
			key: `step${i}.${where}${j}`,
			kind: /** @type {'range'} */ ('range'),
			label: `${i + 1} ${op} ${r.label}`,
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
		s.args.forEach((v, j) => add(i, 'a', j, s.op, v));
		s.shape?.args.forEach((v, j) => add(i, 's', j, s.shape.op, v));
	});
	return rows;
}

/**
 * The recipe with one number replaced (step i, argument j; where 's' = the shape inside the step).
 * Returns the recipe unchanged when it has no such number.
 * @param {unknown} recipe @param {number} i @param {'a' | 's'} where @param {number} j @param {number} value
 */
export function setStepArg(recipe, i, where, j, value) {
	const steps = parseSteps(recipe);
	const step = steps?.[i];
	const args = where === 's' ? step?.shape?.args : step?.args;
	if (!steps || !args || j >= args.length || !Number.isFinite(value)) return String(recipe ?? '');
	args[j] = value;
	return serialiseSteps(steps);
}
