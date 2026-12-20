// Pure-node tests for mesh-booleans: run WITHOUT the app:
//   node modules/mesh-booleans/test/run.mjs      (npm run test:mesh-booleans)
//
// Loads the REAL module.js and the REAL packaged assets/manifold.wasm through a fake api
// whose assetUrl hands out blob URLs (what the app does with a zip's files), then drives
// the registered backend the way the app's boolean does: two triangle soups in one frame,
// extra floats per corner (here: the source id, and the corner's own x as a linear prop).
//
// It asserts PROPERTIES: the volume, a closed surface (every welded edge shared by exactly
// two triangles), source ids that name an input triangle and agree on a triangle's three
// corners, and linear props that still equal what they measure. The closed check and the
// volume check are each shown to FAIL on a deliberately broken result.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = path.join(HERE, '..');

let failures = 0;
let passes = 0;
/** @param {boolean} ok @param {string} label */
function check(ok, label) {
	console.log((ok ? 'PASS ' : 'FAIL ') + label);
	if (ok) passes++;
	else failures++;
}

// ---- the fake api ----------------------------------------------------------
const manifest = JSON.parse(fs.readFileSync(path.join(MODULE_DIR, 'manifest.json'), 'utf8'));
/** @type {Record<string, string>} */
const assets = {};
for (const file of manifest.files) {
	if (file === manifest.entry) continue;
	assets[file] = URL.createObjectURL(new Blob([fs.readFileSync(path.join(MODULE_DIR, file))]));
}
let assetReads = 0;
/** @type {{key: string, label: string, load: () => Promise<any>} | null} */
let backend = null;
/** @type {(() => void)[]} */
const unloads = [];
/** @type {string[]} */
const toasts = [];
const api = {
	/** @param {string} p */
	assetUrl: (p) => {
		assetReads++;
		return assets[p] ?? null;
	},
	/** @param {string} key @param {string} label @param {() => Promise<any>} load */
	registerBooleanBackend: (key, label, load) => {
		backend = { key, label, load };
		return Promise.resolve();
	},
	/** @param {() => void} fn */
	onUnload: (fn) => unloads.push(fn),
	/** @param {string} text */
	toast: (text) => toasts.push(text)
};

const mod = (await import(pathToFileURL(path.join(MODULE_DIR, manifest.entry)).href)).default;

// ---- shapes ----------------------------------------------------------------
/** a box as a triangle soup, outward winding @param {number} cx @param {number} [s] half size */
function boxSoup(cx, s = 0.5) {
	/** @type {number[][]} */
	const v = [];
	for (let i = 0; i < 8; i++) v.push([cx + (i & 1 ? s : -s), i & 2 ? s : -s, i & 4 ? s : -s]);
	const quads = [
		[0, 2, 3, 1],
		[4, 5, 7, 6],
		[0, 1, 5, 4],
		[2, 6, 7, 3],
		[0, 4, 6, 2],
		[1, 3, 7, 5]
	];
	/** @type {number[]} */
	const out = [];
	for (const [a, b, c, d] of quads) out.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
	return new Float32Array(out);
}
/** @param {Float32Array} position @param {1|-1} sign props per corner: [source id, x] */
function operand(position, sign) {
	const corners = position.length / 3;
	const props = new Float32Array(corners * 2);
	for (let c = 0; c < corners; c++) {
		const t = Math.floor(c / 3);
		props[c * 2] = sign > 0 ? t : -(t + 1);
		props[c * 2 + 1] = position[c * 3];
	}
	return { position, props, size: 2 };
}
/** @param {Float32Array} p */
function volume(p) {
	let v = 0;
	for (let t = 0; t < p.length; t += 9) {
		v +=
			p[t] * (p[t + 4] * p[t + 8] - p[t + 5] * p[t + 7]) -
			p[t + 1] * (p[t + 3] * p[t + 8] - p[t + 5] * p[t + 6]) +
			p[t + 2] * (p[t + 3] * p[t + 7] - p[t + 4] * p[t + 6]);
	}
	return v / 6;
}
/** edges not shared by exactly two triangles @param {Float32Array} p */
function openEdges(p) {
	const key = (/** @type {number} */ i) => [0, 1, 2].map((k) => Math.round(p[i + k] * 1e5)).join(',');
	/** @type {Map<string, number>} */
	const count = new Map();
	for (let t = 0; t < p.length; t += 9)
		for (let e = 0; e < 3; e++) {
			const a = key(t + e * 3);
			const b = key(t + ((e + 1) % 3) * 3);
			const k = a < b ? a + '|' + b : b + '|' + a;
			count.set(k, (count.get(k) ?? 0) + 1);
		}
	let open = 0;
	for (const n of count.values()) if (n !== 2) open++;
	return open;
}
const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-4) => Math.abs(a - b) < eps;

// ---- the run ---------------------------------------------------------------
check(mod.id === manifest.id && mod.version === manifest.version && mod.name === manifest.name, 'module.js and manifest.json agree on id, name, version');
check(near(volume(boxSoup(0)), 1) && openEdges(boxSoup(0)) === 0, 'helpers: a unit box measures volume 1, closed');
check(openEdges(boxSoup(0).subarray(0, 99)) > 0, 'helpers: the closed check FAILS on a box with a triangle removed');
check(!near(volume(boxSoup(0, 0.6)), 1), 'helpers: the volume check FAILS on a bigger box');

await mod.register(api);
check(!!backend && backend.key === 'manifold', 'register adds one boolean backend');
check(assetReads === 0, 'nothing is read at startup (the wasm loads on the first boolean)');
check(unloads.length === 1, 'register records an unload step');

const engine = await /** @type {any} */ (backend).load();
check(typeof engine === 'function' && assetReads === 1, 'load() gives the engine and reads the wasm once');
check((await /** @type {any} */ (backend).load()) === engine && assetReads === 1, 'a second load() reuses it');

const A = operand(boxSoup(0), 1);
const B = operand(boxSoup(0.5), -1);
/** @type {Record<string, number>} */
const want = { union: 1.5, subtract: 0.5, intersect: 0.5 };
for (const op of ['union', 'subtract', 'intersect']) {
	const out = engine(A, B, op);
	const tris = out.position.length / 9;
	check(out.size === 2 && out.props.length === tris * 3 * 2 && tris > 0, `${op}: whole triangles, the same prop size`);
	check(near(volume(out.position), want[op]), `${op}: volume ${want[op]}`);
	check(openEdges(out.position) === 0, `${op}: closed`);
	let badSource = 0;
	let badLinear = 0;
	for (let t = 0; t < tris; t++) {
		const ids = [0, 1, 2].map((c) => out.props[(t * 3 + c) * 2]);
		const id = ids[0];
		if (ids[1] !== id || ids[2] !== id || !Number.isInteger(id) || (id >= 0 ? id >= 12 : -id - 1 >= 12)) badSource++;
		for (let c = 0; c < 3; c++) if (!near(out.props[(t * 3 + c) * 2 + 1], out.position[(t * 3 + c) * 3])) badLinear++;
	}
	check(badSource === 0, `${op}: every triangle names one input triangle`);
	check(badLinear === 0, `${op}: a linear prop is carried onto the new corners`);
}
{
	const out = engine(A, operand(boxSoup(5), -1), 'intersect');
	check(out.position.length === 0 && out.props.length === 0, 'intersect of two boxes apart: an empty answer, not an error');
}
{
	const open = operand(boxSoup(0).slice(0, 99), 1);
	let said = '';
	let got = null;
	try {
		got = engine(open, B, 'subtract');
	} catch (error) {
		said = String(/** @type {any} */ (error)?.message ?? error);
	}
	check(got === null && said.length > 0, 'an open operand is refused (the app then uses its built-in boolean): ' + said);
}
{
	// a wasm object left behind per call would grow the heap: 300 booleans must still answer
	let ok = true;
	for (let i = 0; i < 300 && ok; i++) ok = near(volume(engine(A, B, 'subtract').position), 0.5);
	check(ok, '300 booleans in a row still answer (operands are freed)');
}
check(engine({ ...A, size: 3 }, B, 'union') === null, 'operands that disagree on the prop size are declined');

for (const fn of unloads) fn();
check(toasts.length === 0, 'no toast in a normal run');
{
	// an app without the backend registry: the module says so and registers nothing
	/** @type {string[]} */
	const said = [];
	await mod.register({ assetUrl: () => null, toast: (/** @type {string} */ t) => said.push(t) });
	check(said.length === 1 && /newer version/.test(said[0]), 'an older app is told it is too old');
}

{
	// the app runs a stored module from an address that is no base for new URL(): the glue must never build the
	// wasm's address itself (seen in the app: "Failed to construct 'URL': Invalid URL", the engine never started)
	const source = fs.readFileSync(path.join(MODULE_DIR, 'module.js'), 'utf8');
	const own = source.slice(source.indexOf('END VENDORED'));
	check(/await Module\(\{[^}]*wasmBinary[^}]*locateFile/s.test(own), 'the wasm is located by the module, not from import.meta.url');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
