// parametric-modelling: the recipe text a person (or the assistant) types, turned into a sculta script.
// Pure: no DOM, no worker, so test/run.mjs checks it in Node.
//
// Two forms:
//   shorthand  "box | bevel 0.05 | shell 0.02"   words and numbers, one step per '|'
//   script     "p = box(1, 1, 1) | bevel(all, 0.05)"   anything with '(' passes through as sculta code
//              (a single expression with no `name =` gets "p = " in front)

export const MAX_RECIPE = 2000;

/** primitives with the arguments a bare word gets (sculta is Z-up: height runs along z) */
export const PRIMITIVES = {
	box: [1, 1, 1],
	sphere: [0.5],
	cyl: [0.5, 1],
	cylinder: [0.5, 1],
	cone: [0.5, 0, 1],
	torus: [0.4, 0.1],
	icosphere: [0.5]
};

/** shorthand op names that differ from sculta's */
const ALIASES = { move: 'translate', subtract: 'cut', minus: 'cut', plus: 'union', round: 'bevel' };

/** names a recipe may never call: file and scene loaders (a recipe makes geometry, it reads nothing) */
const BLOCKED = new Set(['load', 'import', 'load_scene', 'load_solid']);

const NAME = /^[a-z_][a-z0-9_]*$/;
const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;

/** @param {string} msg */
function fail(msg) {
	const e = new Error(msg);
	e.name = 'RecipeError';
	return e;
}

/** @param {string[]} words one primitive with optional numbers, e.g. ['sphere', '0.6'] */
function primitive(words) {
	const [name, ...rest] = words;
	if (!Object.hasOwn(PRIMITIVES, name)) throw fail(`unknown shape '${name}' (try ${Object.keys(PRIMITIVES).join(', ')})`);
	for (const w of rest) if (!NUM.test(w)) throw fail(`'${w}' after ${name} is not a number`);
	const args = rest.length ? rest : PRIMITIVES[/** @type {keyof typeof PRIMITIVES} */ (name)].map(String);
	return `${name}(${args.join(', ')})`;
}

/** @param {string} step one pipeline step after the first, e.g. 'bevel 0.05' or 'cut sphere 0.6' */
function op(step) {
	const words = step.split(/\s+/).filter(Boolean);
	if (!words.length) throw fail('an empty step between two |');
	const name = ALIASES[/** @type {keyof typeof ALIASES} */ (words[0])] ?? words[0];
	if (!NAME.test(name)) throw fail(`'${words[0]}' is not a step name`);
	if (BLOCKED.has(name)) throw fail(`'${name}' is not allowed in a recipe`);
	const rest = words.slice(1);
	// a boolean with a shape: "cut sphere 0.6" -> cut(sphere(0.6))
	if (rest.length && Object.hasOwn(PRIMITIVES, rest[0])) return `${name}(${primitive(rest)})`;
	for (const w of rest) if (!NUM.test(w)) throw fail(`'${w}' in step '${step}' is not a number`);
	if (name === 'bevel' || name === 'inset') return `${name}(all, ${rest.length ? rest.join(', ') : '0.05'})`;
	return `${name}(${rest.join(', ')})`;
}

/**
 * The sculta script for a recipe, or a RecipeError with a sentence a person can act on.
 * @param {unknown} text
 * @returns {string}
 */
export function toScript(text) {
	const src = String(text ?? '').trim();
	if (!src) throw fail('the recipe is empty (try "box | bevel 0.05")');
	if (src.length > MAX_RECIPE) throw fail(`the recipe is longer than ${MAX_RECIPE} characters`);
	const lowered = src.toLowerCase();
	for (const name of BLOCKED) if (new RegExp(`(^|[^a-z0-9_])${name}\\s*\\(`).test(lowered)) throw fail(`'${name}' is not allowed in a recipe`);
	if (src.includes('(')) {
		// sculta code: keep it; a bare expression is named p
		return /^\s*[A-Za-z_]\w*\s*=(?!=)/m.test(src) ? src : `p = ${src}`;
	}
	const steps = lowered.split('|').map((s) => s.trim());
	const head = steps[0].split(/\s+/).filter(Boolean);
	if (!head.length) throw fail('the recipe starts with | (start with a shape, like box)');
	return `p = ${[primitive(head), ...steps.slice(1).map(op)].join(' | ')}`;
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
