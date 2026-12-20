// parametric-modelling: the recipe text a person (or the assistant) types, turned into a sculta script.
// Pure: no DOM, no worker, so test/run.mjs checks it in Node.
//
// Two forms:
//   shorthand  "box 1 0.5 1 | bevel 0.05 3 | cut cyl 0.2 2 at 0 0.25 0"
//              words and numbers, one step per '|', Y-UP like the app (y is height). Shapes sit
//              centred on the object's origin; `at x y z` / `rot x y z` (degrees) place a shape.
//   script     "p = box(1, 1, 1) | bevel(all, 0.05)"   anything with '(' passes through as sculta
//              code, which is Z-UP (sculta's own axes; the app shows its z as up). A single
//              expression with no `name =` gets "p = " in front.

export const MAX_RECIPE = 2000;
/** complexity caps: a stored recipe (a saved scene, a peer, a file) is input like a typed one */
export const LIMITS = { steps: 32, segments: 256, bevelSegments: 16, subsurf: 4, arrayCopies: 400 };
/** which argument of a shape is its segment count */
const SEGMENT_ARG = { sphere: 1, cyl: 2, cylinder: 2, cone: 3 };

/** shapes and the numbers a bare word gets (Y-up: box is width height depth) */
export const PRIMITIVES = {
	box: [1, 1, 1],
	sphere: [0.5],
	icosphere: [0.5],
	cyl: [0.5, 1],
	cylinder: [0.5, 1],
	cone: [0.5, 0, 1],
	torus: [0.4, 0.1],
	pipe: [0.5, 0.4, 1]
};

/** shape arguments, Y-up, as the node doc and the guide list them */
export const SHAPE_ARGS = {
	box: 'width height depth (one number = a cube)',
	sphere: 'radius [segments]',
	icosphere: 'radius',
	cyl: 'radius height [segments] [axis x|y|z, default y = upright]',
	cone: 'bottom-radius top-radius height [segments] [axis]',
	torus: 'ring-radius tube-radius (lies flat)',
	pipe: 'outer-radius inner-radius height (upright tube)'
};

/** step words that mean the same sculta op */
export const ALIASES = { move: 'translate', subtract: 'cut', minus: 'cut', plus: 'union', add: 'union', round: 'bevel', rot: 'rotate', simplify: 'decimate' };
const BOOLEANS = new Set(['cut', 'union', 'intersect']);
/** words (not numbers) a step may carry */
const FLAGS = { subsurf: ['crease'], mirror: ['x', 'y', 'z'] };
const AXES = new Set(['x', 'y', 'z']);
/** names a recipe may never call: file and scene loaders (a recipe makes geometry, it reads nothing) */
const BLOCKED = new Set(['load', 'import', 'load_scene', 'load_solid']);

const NAME = /^[a-z_][a-z0-9_]*$/;
const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

/** @param {string} msg */
export function fail(msg) {
	const e = new Error(msg);
	e.name = 'RecipeError';
	return e;
}

/**
 * @typedef {{op: string, args: number[], axis?: string, at?: number[], rot?: number[]}} Shape
 * @typedef {{op: string, args: number[], flags?: string[], shape?: Shape, axis?: string, at?: number[], rot?: number[], off?: boolean}} Step
 */

/** the canonical op of a word @param {string} word */
export const canon = (word) => /** @type {any} */ (ALIASES)[word] ?? (word === 'cylinder' ? 'cyl' : word);

/** @param {string[]} words a shape: name, numbers, then `at x y z` / `rot x y z` / an axis word @returns {Shape} */
function parseShape(words) {
	const [op, ...rest] = words;
	if (!Object.hasOwn(PRIMITIVES, op)) throw fail(`unknown shape '${op}' (try ${Object.keys(SHAPE_ARGS).join(', ')})`);
	/** @type {Shape} */
	const shape = { op, args: [] };
	let i = 0;
	while (i < rest.length && NUM.test(rest[i])) shape.args.push(Number(rest[i++]));
	if (!shape.args.length) shape.args = [...PRIMITIVES[/** @type {keyof typeof PRIMITIVES} */ (op)]];
	while (i < rest.length) {
		const w = rest[i++];
		if (w === 'at' || w === 'rot') {
			const three = rest.slice(i, i + 3);
			if (three.length < 3 || !three.every((x) => NUM.test(x))) throw fail(`'${w}' after ${op} needs three numbers (x y z)`);
			shape[w] = three.map(Number);
			i += 3;
		} else if (AXES.has(w) && (canon(op) === 'cyl' || op === 'cone') && !shape.axis) shape.axis = w;
		else throw fail(`'${w}' after ${op} is not a number, at, rot${canon(op) === 'cyl' || op === 'cone' ? ' or an axis' : ''}`);
	}
	return shape;
}

/** @param {string} step one pipeline step after the first @returns {Step} */
function parseStep(step) {
	const words = step.split(/\s+/).filter(Boolean);
	if (!words.length) throw fail('an empty step between two |');
	// `off bevel 0.05 3`: a step switched off (kept in the recipe, left out of the build)
	if (words[0] === 'off') {
		if (words.length < 2) throw fail("'off' needs a step after it, like 'off bevel 0.05'");
		return { ...parseStep(words.slice(1).join(' ')), off: true };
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
	/** @type {Step} */
	const out = { op, args: [] };
	const allowed = /** @type {any} */ (FLAGS)[canon(op)] ?? [];
	for (const w of rest) {
		if (NUM.test(w)) out.args.push(Number(w));
		else if (allowed.includes(w)) (out.flags ??= []).push(w);
		else throw fail(`'${w}' in step '${step.trim()}' is not a number`);
	}
	return out;
}

/**
 * The steps of a shorthand recipe (step 0 is the shape), every number typed; null for sculta code.
 * Throws a RecipeError with a sentence a person can act on.
 * @param {unknown} text @returns {Step[] | null}
 */
export function parseRecipe(text) {
	const src = String(text ?? '').trim().toLowerCase();
	if (!src) throw fail('the recipe is empty (try "box | bevel 0.05")');
	if (src.length > MAX_RECIPE) throw fail(`the recipe is longer than ${MAX_RECIPE} characters`);
	if (src.includes('(')) return null;
	const parts = src.split('|');
	const head = parts[0].split(/\s+/).filter(Boolean);
	if (!head.length) throw fail('the recipe starts with | (start with a shape, like box)');
	if (parts.length > LIMITS.steps) throw fail(`the recipe has more than ${LIMITS.steps} steps`);
	const steps = [parseShape(head), ...parts.slice(1).map(parseStep)];
	checkLimits(steps);
	return steps;
}

/** @param {Shape} shape */
function checkShape(shape) {
	const i = /** @type {any} */ (SEGMENT_ARG)[shape.op];
	if (i !== undefined && shape.args[i] > LIMITS.segments) throw fail(`${shape.op} takes at most ${LIMITS.segments} segments`);
}

/** the complexity caps over a parsed recipe @param {Step[]} steps */
function checkLimits(steps) {
	let levels = 0;
	let copies = 1;
	checkShape(/** @type {Shape} */ (steps[0]));
	for (const s of steps.slice(1)) {
		if (s.off) continue;
		if (s.shape) checkShape(s.shape);
		const op = canon(s.op);
		if (op === 'bevel' && (s.args[1] ?? 0) > LIMITS.bevelSegments) throw fail(`bevel takes at most ${LIMITS.bevelSegments} segments`);
		if (op === 'subsurf') levels += s.args[0] ?? 1;
		if (op === 'array') copies *= Math.max(1, s.args[0] ?? 1);
	}
	if (levels > LIMITS.subsurf) throw fail(`subsurf adds at most ${LIMITS.subsurf} levels in one recipe`);
	if (copies > LIMITS.arrayCopies) throw fail(`array makes at most ${LIMITS.arrayCopies} copies in one recipe`);
}

/** a number as the recipe writes it: no float noise, no trailing zeros @param {number} n */
export function fmt(n) {
	const v = Math.round(n * 1e4) / 1e4;
	return Object.is(v, -0) ? '0' : String(v);
}

/** Y-up (x, y, z) as sculta's Z-up point @param {number[]} v */
const zup = (v) => `(${fmt(v[0])}, ${fmt(-v[2])}, ${fmt(v[1])})`;
/** a Y-up axis word as sculta's @param {string} a */
const axisZ = (a) => (a === 'y' ? 'z' : a === 'z' ? 'y' : 'x');

/** Y-up rotations (degrees, applied x then y then z) as sculta rotate steps @param {number[]} r */
function rotations(r) {
	const out = [];
	if (r[0]) out.push(`rotate(${fmt(r[0])}, 0, 0)`);
	if (r[1]) out.push(`rotate(0, 0, ${fmt(r[1])})`);
	if (r[2]) out.push(`rotate(0, ${fmt(-r[2])}, 0)`);
	return out;
}

/** @param {Shape} s @returns {string} the sculta pipeline that makes it, placed */
function shapeCode(s) {
	const op = canon(s.op);
	let args = s.args.map(fmt);
	if (op === 'box' && args.length === 3) args = [args[0], args[2], args[1]];
	if (s.axis && (op === 'cyl' || op === 'cone')) args.push(`axis=${axisZ(s.axis)}`);
	const parts = [`${op}(${args.join(', ')})`, ...rotations(s.rot ?? [0, 0, 0])];
	if (s.at && s.at.some((v) => v !== 0)) parts.push(`translate${zup(s.at)}`);
	return parts.join(' | ');
}

/** @param {Step} s @returns {string} */
function stepCode(s) {
	const op = canon(s.op);
	const a = s.args;
	if (s.shape) return `${op}(${shapeCode(s.shape)})`;
	if (op === 'translate') {
		if (a.length !== 3) throw fail(`'${s.op}' needs three numbers (x y z)`);
		return `translate${zup(a)}`;
	}
	if (op === 'rotate') {
		if (a.length !== 3) throw fail(`'${s.op}' needs three numbers (degrees about x y z)`);
		return rotations(a).join(' | ') || 'rotate(0, 0, 0)';
	}
	if (op === 'scale') return a.length === 3 ? `scale(${fmt(a[0])}, ${fmt(a[2])}, ${fmt(a[1])})` : `scale(${a.map(fmt).join(', ')})`;
	if (op === 'mirror') return `mirror(${axisZ(s.flags?.[0] ?? 'x')})`;
	if (op === 'array') {
		if (a.length !== 4) throw fail(`'array' needs a count and a step x y z, like 'array 3 1.2 0 0'`);
		return `array(${fmt(a[0])}, ${zup(a.slice(1))})`;
	}
	if (op === 'bevel') return `bevel(all, ${fmt(a[0] ?? 0.05)}${a.length > 1 ? `, segs=${fmt(a[1])}` : ''})`;
	if (op === 'inset') return `inset(all, ${fmt(a[0] ?? 0.05)})`;
	if (op === 'subsurf') return `subsurf(${fmt(a[0] ?? 1)}${s.flags?.includes('crease') ? ', crease=true' : ''})`;
	return `${op}(${a.map(fmt).join(', ')})`;
}

/**
 * The sculta script for a recipe, or a RecipeError with a sentence a person can act on.
 * @param {unknown} text
 * @returns {string}
 */
export function toScript(text) {
	const src = String(text ?? '').trim();
	const lowered = src.toLowerCase();
	for (const name of BLOCKED) if (new RegExp(`(^|[^a-z0-9_])${name}\\s*\\(`).test(lowered)) throw fail(`'${name}' is not allowed in a recipe`);
	const steps = parseRecipe(src);
	if (!steps) return /^\s*[A-Za-z_]\w*\s*=(?!=)/m.test(src) ? src : `p = ${src}`;
	return `p = ${[shapeCode(/** @type {Shape} */ (steps[0])), ...steps.slice(1).filter((s) => !s.off).map(stepCode)].join(' | ')}`;
}

/** @param {Shape} s */
function shapeText(s) {
	return [s.op, ...s.args.map(fmt), ...(s.axis ? [s.axis] : []), ...(s.at ? ['at', ...s.at.map(fmt)] : []), ...(s.rot ? ['rot', ...s.rot.map(fmt)] : [])].join(' ');
}

/** @param {Step[]} steps @returns {string} the recipe text */
export function serialise(steps) {
	return steps
		.map((s, i) =>
			i === 0
				? shapeText(/** @type {Shape} */ (s))
				: (s.off ? 'off ' : '') + (s.shape ? `${s.op} ${shapeText(s.shape)}` : [s.op, ...s.args.map(fmt), ...(s.flags ?? [])].join(' '))
		)
		.join(' | ');
}

/**
 * The recipe with one step added at the end (Unwrap UVs, Simplify); a step of the same op at the
 * end is replaced, not stacked. Sculta code gets the step in sculta's form.
 * @param {string} recipe @param {string} step shorthand, e.g. 'unwrap' or 'decimate 0.5'
 */
export function withStep(recipe, step) {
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

/**
 * sculta's error text, shortened for a toast: the first sentence, without the long list of accepted names.
 * @param {unknown} message
 */
export function shortError(message) {
	let s = String(message ?? 'unknown error').replace(/;\s*accepted:.*$/s, '');
	if (s.length > 200) s = s.slice(0, 197) + '...';
	return s;
}
