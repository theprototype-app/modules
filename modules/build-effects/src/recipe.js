// The recipe: one plain JSON object that describes a whole effect, and the ONE table of its settings.
// The node's rows, the window, the README table, both validators and what an assistant reads all come from
// FIELDS. A recipe's names are the node data's names, so a recipe can be read off a node and put on one.
//
// A new setting's default is "as before": a node saved without it looks exactly as it did.

export const STYLES = ['voxels', 'pieces', 'hologram'];
export const MOTIONS = ['fly in', 'rain down', 'rise', 'swirl', 'layers', 'pile', 'grow'];
/** what a second motion for the upper part can be: "same" = none */
export const TOPS = ['same', ...MOTIONS];
export const DIRECTIONS = ['build', 'break apart'];
export const ORDERS = ['bottom up', 'top down', 'from the middle', 'left to right', 'random', 'all at once'];
export const EASINGS = ['soft landing', 'smooth', 'snap', 'bounce', 'even'];
export const COLOURS = ['own colours', 'grey to colour'];
export const MOMENTS = ['when it lands', 'wave after the build'];

/** cubes one object may use, whatever the node says */
export const HARD_CAP = 6000;

/** how the cubes leave when the real object takes over */
export const TAKEOVERS = ['shrink', 'sink in'];

export const RECIPE_NAME = 'build-effects';
export const RECIPE_VERSION = 1;

const VOX = { style: ['voxels'] };
const MOVES = { style: ['voxels', 'pieces'] };
const GREY = { style: ['voxels'], colour: ['grey to colour'] };
const WAVE = { ...GREY, colourMoment: ['wave after the build'] };
const FAR = { ...MOVES, motion: ['fly in', 'rain down', 'rise', 'swirl', 'layers', 'pile'] };
const SINKS = { ...VOX, takeoverStyle: ['sink in'] };
const TWO = { ...MOVES, motionTop: MOTIONS };
const TURNS = { ...MOVES, motion: ['fly in', 'rain down', 'rise', 'pile'] };

/**
 * `min` / `max` are what is allowed, `from` / `to` what the slider covers when that is less. `only`: the row
 * matters only with these values of other settings. `card`: it stands on the node itself.
 * @typedef {{ key: string, group: string, label: string, type: 'choice' | 'number' | 'whole' | 'switch' | 'colour' | 'code', def: any,
 *   options?: string[], min?: number, max?: number, from?: number, to?: number, step?: number, unit?: string,
 *   only?: Record<string, string[]>, card?: boolean, doc: string }} Field
 */
/** @type {Field[]} */
export const FIELDS = [
	{ key: 'style', group: 'Effect', label: 'style', type: 'choice', options: STYLES, def: 'voxels', card: true, doc: 'What it is built from: small cubes, its own parts, or see-through blocks.' },
	{ key: 'direction', group: 'Effect', label: 'direction', type: 'choice', options: DIRECTIONS, def: 'build', card: true, doc: 'Build it, or the exact same backwards.' },
	{ key: 'motion', group: 'Effect', label: 'motion', type: 'choice', options: MOTIONS, def: 'fly in', only: MOVES, card: true, doc: 'How cubes or parts reach their place.' },
	{ key: 'motionTop', group: 'Effect', label: 'motion higher up', type: 'choice', options: TOPS, def: 'same', only: MOVES, doc: 'Another motion for the upper part, so the bottom can swirl while the top flies in. same: one motion for all.' },
	{ key: 'changeAt', group: 'Effect', label: 'change height', type: 'number', min: 0, max: 1, step: 0.05, def: 0.5, only: TWO, doc: 'Where the second motion begins: 0 is the bottom of the object, 1 the top.' },
	{ key: 'changeSoft', group: 'Effect', label: 'soft change', type: 'number', min: 0, max: 1, step: 0.05, def: 0.4, only: TWO, doc: 'How gradually one motion turns into the other. 0 is a hard line.' },
	{ key: 'order', group: 'Effect', label: 'order', type: 'choice', options: ORDERS, def: 'bottom up', card: true, doc: 'What comes first.' },
	{ key: 'seed', group: 'Effect', label: 'seed', type: 'whole', min: 0, max: 1000000, to: 100, step: 1, def: 1, card: true, doc: 'Another number, another shuffle.' },
	{ key: 'hideFirst', group: 'Effect', label: 'hidden until built', type: 'switch', def: false, only: { direction: ['build'] }, card: true, doc: 'In Play the object is not shown until the trigger fires.' },

	{ key: 'seconds', group: 'Timing', label: 'seconds', type: 'number', min: 0.1, max: 60, from: 0.5, to: 20, step: 0.1, unit: 's', def: 3, card: true, doc: 'How long the whole effect takes.' },
	{ key: 'easing', group: 'Timing', label: 'easing', type: 'choice', options: EASINGS, def: 'soft landing', card: true, doc: 'How each one slows down or springs.' },
	{ key: 'overlap', group: 'Timing', label: 'overlap', type: 'number', min: 0, max: 1, step: 0.05, def: 0, doc: 'How many move at the same time: low is one by one, 1 is all together, 0 lets the effect choose.' },
	{ key: 'uneven', group: 'Timing', label: 'uneven start', type: 'number', min: 0, max: 1, step: 0.02, def: 0.08, only: VOX, doc: 'How ragged the front of the build is. The layers motion keeps it straight.' },
	{ key: 'takeover', group: 'Timing', label: 'take over', type: 'number', min: 0.1, max: 3, step: 0.05, unit: 's', def: 0.35, only: VOX, doc: 'How long the real object takes to come through the cubes at the end.' },
	{ key: 'takeoverStyle', group: 'Timing', label: 'take over style', type: 'choice', options: TAKEOVERS, def: 'shrink', only: VOX, doc: 'shrink: cubes get smaller on the real object. sink in: they slide straight into it, so no cracks open.' },
	{ key: 'leaveOrder', group: 'Take over', label: 'take over direction', type: 'choice', options: ['same', ...ORDERS], def: 'same', only: SINKS, doc: 'Where the real object comes through first. same: in the order it was built.' },
	{ key: 'leaveWave', group: 'Take over', label: 'take over wave', type: 'number', min: 0, max: 0.9, step: 0.05, def: 0.3, only: SINKS, doc: '0: the real object comes through everywhere at once. Higher: one part after another, as a wave. Give it time with take over.' },
	{ key: 'breath', group: 'Take over', label: 'breath', type: 'number', min: 0, max: 1, step: 0.05, def: 0, only: SINKS, doc: 'The object breathes once: its cubes swell outwards as the wave passes, then sink into the real surface. 0 is off, 1 is deep.' },
	{ key: 'breathLength', group: 'Take over', label: 'breath length', type: 'number', min: 0.2, max: 0.9, step: 0.05, def: 0.6, only: SINKS, doc: 'How much of the wave is breath and how much is sinking in. High is a slow breath and a quick change.' },

	{ key: 'size', group: 'Cubes', label: 'cube size', type: 'number', min: 0.01, max: 5, from: 0.02, to: 1, step: 0.01, unit: 'm', def: 0.12, only: VOX, card: true, doc: 'Edge of a cube. With a size mix it is the smallest cube; the larger ones are 2, 3 and 4 times as big.' },
	{ key: 'mix', group: 'Cubes', label: 'size mix', type: 'number', min: 0, max: 1, step: 0.05, def: 0, only: VOX, card: true, doc: '0: all cubes the same. 1: large ones fill flat areas, small ones keep edges and details.' },
	{ key: 'cubes', group: 'Cubes', label: 'most cubes', type: 'whole', min: 50, max: HARD_CAP, from: 100, step: 100, def: 2000, only: VOX, card: true, doc: 'The limit for one object. With too many cubes for it they grow until they fit.' },
	{ key: 'flying', group: 'Cubes', label: 'size in flight', type: 'number', min: 0.2, max: 1.5, step: 0.02, def: 0.94, only: VOX, doc: 'Size on the way, 1 is the size they land with.' },

	{ key: 'colour', group: 'Colour', label: 'colour', type: 'choice', options: COLOURS, def: 'own colours', only: VOX, card: true, doc: 'Cubes in the colours of the object, or grey first.' },
	{ key: 'colourMoment', group: 'Colour', label: 'colour moment', type: 'choice', options: MOMENTS, def: 'when it lands', only: GREY, card: true, doc: 'Each cube as it locks, or the whole thing stands grey and colour spreads over it.' },
	{ key: 'greyFrom', group: 'Colour', label: 'darkest grey', type: 'colour', def: '#6b6b6b', only: GREY, doc: 'Cubes start between this and the lightest grey. Any colour works.' },
	{ key: 'greyTo', group: 'Colour', label: 'lightest grey', type: 'colour', def: '#9c9c9c', only: GREY, doc: 'The other end of the greys.' },
	{ key: 'fade', group: 'Colour', label: 'colour fade', type: 'number', min: 0, max: 5, step: 0.05, unit: 's', def: 0.4, only: GREY, doc: 'How long one cube takes from grey to its colour, inside the seconds.' },
	{ key: 'waveTime', group: 'Colour', label: 'wave time', type: 'number', min: 0.05, max: 0.8, step: 0.05, def: 0.35, only: WAVE, doc: 'The share of the seconds kept for the colour wave.' },
	{ key: 'waveOrder', group: 'Colour', label: 'wave order', type: 'choice', options: ORDERS, def: 'bottom up', only: WAVE, doc: 'Where the colour starts.' },
	{ key: 'blockColour', group: 'Colour', label: 'block colour', type: 'colour', def: '#3aa0ff', only: { style: ['hologram'] }, doc: 'The see-through outline blocks.' },
	{ key: 'fillColour', group: 'Colour', label: 'fill colour', type: 'colour', def: '#9fdcff', only: { style: ['hologram'] }, doc: 'What rises inside the blocks.' },

	{ key: 'distance', group: 'Motion details', label: 'distance', type: 'number', min: 0, max: 5, step: 0.05, def: 1, only: FAR, doc: 'How far away they start. 1 is about the size of the object.' },
	{ key: 'turn', group: 'Motion details', label: 'tumble', type: 'number', min: 0, max: 5, step: 0.05, def: 1, only: TURNS, doc: 'How much each one turns on its way. 0 is not at all.' },
	{ key: 'swirlTurns', group: 'Motion details', label: 'swirl turns', type: 'number', min: -5, max: 5, step: 0.1, def: 0.5, only: { ...MOVES, motion: ['swirl'] }, doc: 'Turns around the object, about. Below 0 is the other way round.' },
	{ key: 'curve', group: 'Motion details', label: 'curve', type: 'number', min: -3, max: 3, step: 0.1, def: 1, only: { ...MOVES, motion: ['fly in'] }, doc: 'How bent the flight is. 0 is straight, below 0 bends the other way.' },
	{ key: 'jump', group: 'Motion details', label: 'jump height', type: 'number', min: 0, max: 4, step: 0.1, def: 1, only: { ...MOVES, motion: ['pile'] }, doc: 'How high they jump from the pile.' },
	{ key: 'kick', group: 'Motion details', label: 'landing kick', type: 'number', min: 0, max: 1, step: 0.05, def: 0, only: MOVES, doc: 'Each one swells for a moment just before it locks.' },

	{ key: 'useCode', group: 'Own code', label: 'use own code', type: 'switch', def: false, only: VOX, doc: 'The code below moves the cubes. If it fails or is too slow, the motion above runs and a line says why.' },
	{ key: 'code', group: 'Own code', label: 'code', type: 'code', def: '', only: VOX, doc: 'Runs per cube. In: x y z (metres, y up) size r g b random order index count progress seconds. Out: out.x .y .z .rx .ry .rz .scale .r .g .b. Has Math, mix clamp smooth ease hash. Example: const k = ease(progress); out.y = y+(1-k)*6;' }
];
export const GROUPS = [...new Set(FIELDS.map((f) => f.group))];
/** @type {Map<string, Field>} */
export const FIELD = new Map(FIELDS.map((f) => [f.key, f]));
/** the node's settings and their defaults @type {Record<string, any>} */
export const DEFAULTS = Object.freeze(Object.fromEntries(FIELDS.map((f) => [f.key, f.def])));

/** characters of own code */
const MOST_CODE = 4000;
const isHex = (/** @type {any} */ v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** does this setting do anything with these others? @param {Field} f @param {any} s */
export const matters = (f, s) =>
	!f.only ||
	Object.entries(f.only).every(([k, list]) => list.includes(s?.[k] ?? DEFAULTS[k]) || (k === 'motion' && list.includes(s?.motionTop ?? DEFAULTS.motionTop)));

/** what a setting takes, in words @param {Field} f */
export function allowed(f) {
	if (f.type === 'choice') return 'one of ' + (f.options ?? []).map((o) => '"' + o + '"').join(', ');
	if (f.type === 'switch') return 'true or false';
	if (f.type === 'code') return 'a text of up to ' + MOST_CODE + ' characters';
	if (f.type === 'colour') return 'a colour like "#8a8a8a"';
	return (f.type === 'whole' ? 'a whole number' : 'a number') + ' from ' + f.min + ' to ' + f.max;
}
/** @param {any} v */
function shown(v) {
	let text;
	try {
		text = JSON.stringify(v);
	} catch {
		text = undefined;
	}
	text ??= String(v);
	return text.length > 40 ? text.slice(0, 37) + '...' : text;
}
/** @param {Field} f @param {any} v */
function fits(f, v) {
	if (f.type === 'choice') return (f.options ?? []).includes(v);
	if (f.type === 'switch') return typeof v === 'boolean';
	if (f.type === 'colour') return isHex(v);
	if (f.type === 'code') return typeof v === 'string' && v.length <= MOST_CODE;
	return typeof v === 'number' && Number.isFinite(v) && v >= /** @type {number} */ (f.min) && v <= /** @type {number} */ (f.max) && (f.type !== 'whole' || Number.isInteger(v));
}

/**
 * For scenes and other people: whatever arrives becomes settings that are safe to run. @param {any} data
 * @returns {any}
 */
export function cleanSettings(data) {
	const d = data && typeof data === 'object' ? data : {};
	/** @type {Record<string, any>} */
	const out = {};
	for (const f of FIELDS) {
		let v = d[f.key];
		if (f.type === 'number' || f.type === 'whole') {
			const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
			v = Number.isFinite(n) ? Math.min(/** @type {number} */ (f.max), Math.max(/** @type {number} */ (f.min), n)) : f.def;
			if (f.type === 'whole') v = Math.round(v);
		}
		out[f.key] = fits(f, v) ? (f.type === 'colour' ? v.toLowerCase() : v) : f.def;
	}
	return out;
}

/** a node's settings as a recipe @param {any} data @returns {Record<string, any>} */
export const recipeOf = (data) => ({ recipe: RECIPE_NAME, version: RECIPE_VERSION, ...cleanSettings(data) });
/** @param {any} data */
export const recipeText = (data) => JSON.stringify(recipeOf(data), null, 2);

/**
 * What is wrong with these settings, one line each, [] when all is well. The app asks it (`def.validate`) before
 * an assistant's values are written. @param {any} patch the settings asked for, any number of them
 * @param {any} [_data] the node's settings now @returns {string[]}
 */
export function reasonsFor(patch, _data) {
	if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return ['Settings are one object, given: ' + shown(patch) + '.'];
	/** @type {string[]} */
	const reasons = [];
	for (const key of Object.keys(patch)) {
		if (key === 'label') continue; // the node's own name on its card
		const f = FIELD.get(key);
		if (!f) {
			const near = FIELDS.find((x) => x.key.toLowerCase() === key.toLowerCase() || x.label.replace(/ /g, '') === key.toLowerCase().replace(/[ _-]/g, ''));
			reasons.push(shown(key) + ' is not a setting.' + (near ? ' Did you mean "' + near.key + '"?' : ''));
		} else if (!fits(f, patch[key])) reasons.push(key + ': given ' + shown(patch[key]) + ', allowed is ' + allowed(f) + '.');
	}
	return reasons;
}

/**
 * For people who paste and for assistants: a recipe is taken whole or refused with every reason, each naming
 * the setting, what was given and what is allowed. A setting that is left out takes its default.
 * @param {any} input an object, or its JSON text
 * @returns {{ ok: true, settings: any } | { ok: false, reasons: string[] }}
 */
export function checkRecipe(input) {
	let r = input;
	if (typeof input === 'string') {
		if (input.length > 20000) return { ok: false, reasons: ['The text is too long for a recipe.'] };
		try {
			r = JSON.parse(input);
		} catch {
			return { ok: false, reasons: ['This is not a recipe: the text is not complete JSON.'] };
		}
	}
	if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, reasons: ['A recipe is one JSON object, given: ' + shown(r) + '.'] };
	/** @type {string[]} */
	const reasons = [];
	if (r.recipe !== RECIPE_NAME) reasons.push('recipe: given ' + shown(r.recipe) + ', allowed is "' + RECIPE_NAME + '".');
	if (r.version !== RECIPE_VERSION) reasons.push('version: given ' + shown(r.version) + ', allowed is ' + RECIPE_VERSION + '.');
	const { recipe, version, ...settings } = r;
	reasons.push(...reasonsFor(settings));
	return reasons.length ? { ok: false, reasons } : { ok: true, settings: cleanSettings(r) };
}

// ---- what the app's node editor and its assistants read -----------------------------------------

/** a doc line with the unit and, for a row nobody can see the range of, what is allowed @param {Field} f @param {boolean} [full] */
const docOf = (f, full) => f.doc + (f.unit === 's' ? ' In seconds.' : f.unit === 'm' ? ' In metres.' : '') + (full ? ' Takes ' + allowed(f) + '.' : '');
/** one editor row @param {Field} f */
function control(f) {
	const kind = { choice: 'select', number: 'range', whole: 'range', switch: 'toggle', colour: 'color', code: 'code' }[f.type];
	/** @type {any} */
	const row = { key: f.key, kind, group: f.group, doc: docOf(f) };
	const label = f.label + (f.unit ? ' (' + f.unit + ')' : '');
	if (label !== f.key) row.label = label;
	if (f.options) row.options = f.options;
	if (kind === 'range') Object.assign(row, { min: f.from ?? f.min, max: f.to ?? f.max, step: f.step, hardMin: f.min, hardMax: f.max });
	if (f.only) row.showIf = f.only;
	return row;
}
/** the rows on the node itself */
export const cardControls = () => FIELDS.filter((f) => f.card).map(control);
/** the other settings: rows for the Properties panel, those that do something first @param {any} data */
export function detailControls(data) {
	const rest = FIELDS.filter((f) => !f.card);
	const row = (/** @type {Field} */ f, /** @type {string} */ group) => ({ ...control(f), group, value: data?.[f.key] ?? f.def, live: true, write: (/** @type {any} */ v) => ({ [f.key]: v }) });
	return [...rest.filter((f) => matters(f, data)).map((f) => row(f, f.group)), ...rest.filter((f) => !matters(f, data)).map((f) => row(f, 'Not used by this style'))];
}
/** Two short how-tos for assistants. They stand in the text of two settings, the one place that passes a whole
 * line on in every version of the app (300 characters each). */
export const HOW_TO = {
	overlap:
		"0 lets the effect choose, 1 is all together. LOOK AT A MOMENT: create_flow_nodes {graph, nodes: [{ref: 'p', type: 'number', data: {value: 0.5}}], edges: [{from: 'p', to: '<this node>', toHandle: 'progress'}]}, screenshot, then update_flow_nodes {graph, remove: ['<id of p>']}.",
	uneven:
		"0 to 1, how ragged the front is. CHANGE ONE PART: list_scene {flow: '<graph>'} prints this node with the settings that are not default; update_flow_nodes {graph, updates: [{id, data: {seconds: 5}}]} writes only what you name. <graph> is 'scene' or the object's uuid."
};
/** The settings that have no row on the node, for assistants, in the words a control uses. An app from before that
 * form reads the name, type and default and leaves the rest out; plain lines it reads as they are. */
export const detailDocs = () =>
	Object.fromEntries(
		FIELDS.filter((f) => !f.card).map((f) => {
			if (f.key in HOW_TO) return [f.key, /** @type {any} */ (HOW_TO)[f.key]];
			/** @type {any} */
			const row = { kind: { choice: 'select', number: 'number', whole: 'number', switch: 'toggle', colour: 'color' }[f.type], label: f.label, doc: docOf(f, true) };
			if (f.options) row.options = f.options;
			if (f.min !== undefined) Object.assign(row, { hardMin: f.min, hardMax: f.max });
			return [f.key, row];
		})
	);

/** the README's table */
export function markdownTable() {
	const cell = (/** @type {Field} */ f) =>
		f.type === 'choice' ? (f.options ?? []).join(', ') : f.type === 'switch' ? 'on, off' : f.type === 'colour' ? 'a colour' : f.type === 'code' ? 'a text' : f.min + ' to ' + f.max + (f.unit ? ' ' + f.unit : '');
	return ['| Setting | Name in a recipe | Takes | Default | What it does |', '|---|---|---|---|---|', ...FIELDS.map((f) => `| ${f.label} | \`${f.key}\` | ${cell(f)} | ${f.def === false ? 'off' : f.def === '' ? 'empty' : f.def} | ${f.doc} |`)].join('\n');
}

// ---- mixes ------------------------------------------------------------------------------------------

const SINK = { takeoverStyle: 'sink in', takeover: 0.6 };
const BREATH = { takeover: 2, leaveOrder: 'bottom up', leaveWave: 0.45, breath: 0.5 };
/** ready mixes, always in the window's list @type {Record<string, any>} */
export const READY_MIXES = Object.fromEntries(
	Object.entries({
		'Voxel storm': { motion: 'swirl', order: 'random', seconds: 4 },
		'Brick by brick': { motion: 'layers', order: 'bottom up', seconds: 5, size: 0.2 },
		'Out of the rubble': { motion: 'pile', easing: 'smooth', order: 'random', seconds: 4 },
		Crumble: { motion: 'pile', direction: 'break apart', order: 'bottom up', easing: 'smooth', seconds: 2.5 },
		'Drop in': { style: 'pieces', motion: 'rain down', easing: 'bounce', seconds: 4 },
		Blueprint: { style: 'hologram', seconds: 5, easing: 'even' },
		'Big and small': { motion: 'fly in', mix: 1, size: 0.08, ...SINK, cubes: 3000, seconds: 5, kick: 0.4 },
		'Clay to colour': { motion: 'rise', mix: 0.7, size: 0.08, ...SINK, cubes: 3000, seconds: 6, colour: 'grey to colour', colourMoment: 'wave after the build', fade: 0.8, waveTime: 0.4 },
		'Colour on touch': { motion: 'rain down', easing: 'bounce', order: 'random', seconds: 5, ...SINK, colour: 'grey to colour', fade: 0.5 },
		'Swirl and fly': { motion: 'swirl', motionTop: 'fly in', changeAt: 0.45, changeSoft: 0.5, seconds: 6.5, mix: 1, size: 0.08, cubes: 6000, ...SINK, ...BREATH, takeover: 2.4, leaveOrder: 'top down', colour: 'grey to colour' },
		'Slow orbit': { motion: 'swirl', swirlTurns: 2, distance: 1.6, order: 'from the middle', overlap: 0.7, seconds: 7, mix: 0.8, size: 0.08, ...SINK, colour: 'grey to colour', fade: 0.8 },
		'Turn to stone': { motion: 'pile', direction: 'break apart', seconds: 5, mix: 0.6, ...SINK, easing: 'smooth', colour: 'grey to colour', colourMoment: 'wave after the build', waveOrder: 'top down', waveTime: 0.4 },
		'Red alert': { style: 'hologram', blockColour: '#ff4a3a', fillColour: '#ffb39f', order: 'from the middle', seconds: 4 }
	}).map(([name, mix]) => [name, cleanSettings(mix)])
);

/** what storage held -> a list that is safe to show and use @param {any} raw @returns {Record<string, any>} */
export function cleanMixes(raw) {
	/** @type {Record<string, any>} */
	const out = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	for (const [name, mix] of Object.entries(raw).slice(0, 50)) {
		const key = String(name).trim().slice(0, 40);
		if (key && key !== '__proto__') out[key] = cleanSettings(mix);
	}
	return out;
}
