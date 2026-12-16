// Pure-node tests for parametric-modelling, run WITHOUT the app:
//   node modules/parametric-modelling/test/run.mjs      (npm run test:parametric-modelling)
//
// The recipe parser (shorthand -> sculta script, refusals), then the REAL worker code (src/worker.js
// with a stand-in `self`) on the REAL wasm: a box recipe gives a glb whose mesh is closed (every
// edge shared by exactly two triangles) with the right bounds, a bad recipe gives a readable error,
// and the client stops a build that runs past its time limit.

import { readFileSync } from 'node:fs';
import { toScript, shortError, MAX_RECIPE } from '../src/recipe.js';
import { makeWorkerClient } from '../src/workerClient.js';
import { parseSteps, serialiseSteps, stepControls, setStepArg, MAX_SLIDERS } from '../src/steps.js';
import { makeLatestWins } from '../src/latest.js';
import { glbTriangles } from '../src/glb.js';
import { controlsFor, nodeRow } from '../src/index.js';

let failures = 0;
let passes = 0;
/** @param {boolean} ok @param {string} label */
function check(ok, label) {
	console.log((ok ? 'PASS ' : 'FAIL ') + label);
	if (ok) passes++;
	else failures++;
}
/** @param {() => any} fn */
function throws(fn) {
	try {
		fn();
		return '';
	} catch (e) {
		return String(/** @type {any} */ (e).message);
	}
}

// ---- recipe parse ----------------------------------------------------------------------------
check(toScript('box | bevel 0.05 | shell 0.02') === 'p = box(1, 1, 1) | bevel(all, 0.05) | shell(0.02)', 'shorthand: box | bevel | shell');
check(toScript('Box 2 1 0.5') === 'p = box(2, 1, 0.5)', 'shorthand: sizes and case');
check(toScript('cyl 0.3 1 | cut sphere 0.35') === 'p = cyl(0.3, 1) | cut(sphere(0.35))', 'shorthand: boolean with a shape');
check(toScript('torus | move 0 0 1 | rotate 0 45 0') === 'p = torus(0.4, 0.1) | translate(0, 0, 1) | rotate(0, 45, 0)', 'shorthand: default sizes, move alias');
check(toScript('box(1, 2, 3) | bevel(all, 0.1)') === 'p = box(1, 2, 3) | bevel(all, 0.1)', 'code: a bare expression is named p');
check(toScript('a = box(1,1,1)\nb = a | shell(0.1)') === 'a = box(1,1,1)\nb = a | shell(0.1)', 'code: assignments pass through');
check(/unknown shape 'cube'/.test(throws(() => toScript('cube | bevel 0.1'))), 'refuses an unknown shape with a hint');
check(/not a number/.test(throws(() => toScript('box | bevel big'))), 'refuses a word where a number goes');
check(/empty/.test(throws(() => toScript('   '))), 'refuses an empty recipe');
check(/longer than/.test(throws(() => toScript('box ' + '1 '.repeat(MAX_RECIPE)))), 'refuses an over-long recipe');
check(/not allowed/.test(throws(() => toScript('p = load("x.glb")'))) && /not allowed/.test(throws(() => toScript('box | import 1'))), 'refuses file loaders (code and shorthand)');
check(shortError("line 1: bxo(): unknown function 'bxo' (did you mean 'box'?); accepted: box, cyl, sphere") === "line 1: bxo(): unknown function 'bxo' (did you mean 'box'?)", 'error text drops the accepted-names list');

// ---- the worker on the real wasm -------------------------------------------------------------
/** @type {any[]} */
const replies = [];
const wasmPath = new URL('../../../node_modules/sculta-3d/wasm/sculta.wasm', import.meta.url);
/** @type {any} */ (globalThis).self = { postMessage: (/** @type {any} */ m) => replies.push(m) };
const realFetch = globalThis.fetch;
globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ url) => (url === 'wasm:test' ? new Response(readFileSync(wasmPath)) : realFetch(url)));
await import('../src/worker.js');
/** @param {any} msg */
async function send(msg) {
	const n = replies.length;
	await /** @type {any} */ (globalThis).self.onmessage({ data: msg });
	return replies[n];
}

const init = await send({ id: 1, op: 'init', wasmUrl: 'wasm:test' });
check(init?.ok === true, 'worker: the wasm loads');

const t0 = performance.now();
const box = await send({ id: 2, op: 'build', code: toScript('box 1 2 3 | bevel 0.05') });
const ms = performance.now() - t0;
check(box?.ok === true && box.glb instanceof Uint8Array, 'worker: a box recipe builds (' + ms.toFixed(0) + ' ms)');
check(box?.watertight === true && box.parts === 1 && box.tris > 12, 'worker: sculta reports one closed part (' + box?.tris + ' triangles)');

/** read a glb's first mesh: positions + indices, and its accessor bounds @param {Uint8Array} glb */
function readGlb(glb) {
	const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	const magic = String.fromCharCode(...glb.slice(0, 4));
	const jsonLen = dv.getUint32(12, true);
	const json = JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + jsonLen)));
	const binStart = 20 + jsonLen + 8;
	const prim = json.meshes[0].primitives[0];
	/** @param {number} i */
	const view = (i) => {
		const a = json.accessors[i];
		const bv = json.bufferViews[a.bufferView];
		const off = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
		const per = { SCALAR: 1, VEC3: 3 }[/** @type {'SCALAR'|'VEC3'} */ (a.type)];
		const n = a.count * per;
		const out = [];
		for (let k = 0; k < n; k++) {
			if (a.componentType === 5126) out.push(dv.getFloat32(off + k * 4, true));
			else if (a.componentType === 5125) out.push(dv.getUint32(off + k * 4, true));
			else if (a.componentType === 5123) out.push(dv.getUint16(off + k * 2, true));
		}
		return { a, out };
	};
	const pos = view(prim.attributes.POSITION);
	const idx = prim.indices !== undefined ? view(prim.indices).out : [...Array(pos.a.count).keys()];
	return { magic, min: pos.a.min, max: pos.a.max, pos: pos.out, idx };
}

const g = readGlb(box.glb);
check(g.magic === 'glTF', 'glb: binary glTF header');
// sculta is Z-up; the glb is Y-up: box 1 x 2 x 3 (x, y, z) -> 1 wide, 3 tall, 2 deep
const size = g.max.map((/** @type {number} */ v, /** @type {number} */ i) => v - g.min[i]);
const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-3;
check(near(size[0], 1) && near(size[1], 3) && near(size[2], 2), 'glb: bounds are 1 x 3 x 2, Y-up (' + size.map((v) => v.toFixed(3)).join(' x ') + ')');
check(g.pos.every(Number.isFinite), 'glb: no NaN positions');
// closed: weld by position, then every undirected edge is used by exactly two triangles
const key = (/** @type {number} */ i) => [0, 1, 2].map((k) => Math.round(g.pos[i * 3 + k] * 1e5)).join(',');
/** @type {Map<string, number>} */
const edges = new Map();
for (let t = 0; t < g.idx.length; t += 3) {
	const v = [key(g.idx[t]), key(g.idx[t + 1]), key(g.idx[t + 2])];
	for (let e = 0; e < 3; e++) {
		const a = v[e];
		const b = v[(e + 1) % 3];
		const k = a < b ? a + '|' + b : b + '|' + a;
		edges.set(k, (edges.get(k) ?? 0) + 1);
	}
}
const open = [...edges.values()].filter((c) => c !== 2).length;
check(edges.size > 0 && open === 0, 'glb: the mesh is closed (' + edges.size + ' edges, ' + open + ' not shared by two triangles)');


// ---- live editing: steps, sliders, latest wins, live mesh arrays -----------------------------
{
	const r = 'box 1 2 3 | bevel 0.05 | cut sphere 0.35 | move 0 0 1';
	const st = parseSteps(r);
	check(JSON.stringify(st) === JSON.stringify([{ op: 'box', args: [1, 2, 3] }, { op: 'bevel', args: [0.05] }, { op: 'cut', args: [], shape: { op: 'sphere', args: [0.35] } }, { op: 'move', args: [0, 0, 1] }]), 'steps: a recipe reads as typed steps');
	check(serialiseSteps(/** @type {any} */ (st)) === r, 'steps: round trip gives the same recipe text');
	check(serialiseSteps(/** @type {any} */ (parseSteps('box | bevel'))) === 'box 1 1 1 | bevel 0.05', 'steps: bare words get the numbers the builder uses');
	check(toScript(serialiseSteps(/** @type {any} */ (parseSteps('torus | round'))))=== toScript('torus | round'), 'steps: a filled-in recipe builds the same script');
	check(parseSteps('box(1,1,1)') === null && parseSteps('cube 1') === null && parseSteps('box | bevel big') === null, 'steps: sculta code and bad recipes have no steps');
	check(setStepArg(r, 0, 'a', 2, 4.5) === 'box 1 2 4.5 | bevel 0.05 | cut sphere 0.35 | move 0 0 1', 'steps: one number changes, the rest stays');
	check(setStepArg(r, 2, 's', 0, 0.1 + 0.2) === 'box 1 2 3 | bevel 0.05 | cut sphere 0.3 | move 0 0 1', 'steps: a shape inside a cut changes, without float noise');
	check(setStepArg(r, 9, 'a', 0, 1) === r && setStepArg(r, 0, 'a', 0, NaN) === r, 'steps: no such number / not a number = unchanged');
	const rows = stepControls(r);
	check(rows.length === 8 && rows.every((x) => x.kind === 'range' && x.live && x.min <= x.value && x.value <= x.max), 'sliders: one per number (8), each value inside its range');
	check(rows[2].label === '1 box height' && rows[4].label === '3 sphere radius' && rows[5].min === -5, 'sliders: labels name step and argument; move goes negative');
	check(rows[2].write(2.5).recipe === 'box 1 2 2.5 | bevel 0.05 | cut sphere 0.35 | move 0 0 1', 'sliders: write() gives the whole recipe as the node-data patch');
	check(stepControls('box 9 1 1')[0].max === 9, 'sliders: a typed number past the usual max widens the range');
	check(stepControls('box' + ' | move 1 1 1'.repeat(30)).length === MAX_SLIDERS, 'sliders: capped at ' + MAX_SLIDERS);
	const cf = controlsFor({ recipe: 'sphere 0.5' });
	check(cf.length === 2 && cf[1].key === 'bake' && cf[1].write(true).bake === true && cf[1].write(false) === null, 'node: controlsFor = sliders + the Bake toggle');
	check(controlsFor({ recipe: 'p = box(1,1,1)' }).length === 1, 'node: a sculta-code recipe gets the Bake toggle only');
	check(nodeRow.def.doc.length <= 300 && /bake: true/.test(nodeRow.def.doc), 'node: doc fits the assistant line and says how to bake (' + nodeRow.def.doc.length + ')');
}
{
	// fake timers: nothing runs until the test says
	/** @type {(() => void)[]} */
	let timers = [];
	const fake = { setTimer: (/** @type {() => void} */ fn) => (timers.push(fn), fn), clearTimer: (/** @type {any} */ t) => (timers = timers.filter((x) => x !== t)) };
	const flush = () => { const t = timers; timers = []; t.forEach((f) => f()); };
	/** @type {{recipe: string, resolve: (v: any) => void}[]} */
	const runs = [];
	/** @type {string[]} */
	const shownList = [];
	const lw = makeLatestWins((_k, recipe) => new Promise((resolve) => runs.push({ recipe, resolve })), (_k, recipe) => shownList.push(recipe), fake);
	lw.want('n', 'box 1 1 1');
	lw.want('n', 'box 1 1 2');
	flush();
	check(runs.length === 1 && runs[0].recipe === 'box 1 1 2', 'latest wins: asks inside the debounce collapse to the newest');
	lw.want('n', 'box 1 1 3');
	lw.want('n', 'box 1 1 4');
	flush();
	check(runs.length === 1 && lw.busy('n'), 'latest wins: one build at a time per node');
	runs[0].resolve({});
	await new Promise((r) => setTimeout(r, 0));
	check(shownList.length === 0 && lw.stats.stale === 1, 'latest wins: a result older than the newest ask is not shown');
	check(runs.length === 2 && runs[1].recipe === 'box 1 1 4', 'latest wins: the newest waiting recipe runs next (box 1 1 3 dropped)');
	runs[1].resolve({});
	await new Promise((r) => setTimeout(r, 0));
	check(shownList.join() === 'box 1 1 4' && !lw.busy('n'), 'latest wins: the newest result is shown, nothing left running');
	lw.want('n', 'box 2 2 2');
	flush();
	lw.drop('n');
	runs[2].resolve({});
	await new Promise((r) => setTimeout(r, 0));
	check(shownList.length === 1, 'latest wins: a dropped node shows nothing late');
}

const live = glbTriangles(box.glb);
check(live.indices.length === g.idx.length && live.positions.length === g.pos.length && Math.max(...live.indices) < live.positions.length / 3, 'live mesh: glbTriangles reads the same triangles as the glb');
check(box.positions instanceof Float32Array && box.indices instanceof Uint32Array && box.indices.length === live.indices.length, 'live mesh: the worker answers with the triangle arrays too');

const shelled = await send({ id: 3, op: 'build', code: toScript('box | bevel 0.05 | shell 0.02') });
check(shelled?.ok === true && shelled.watertight === true, 'worker: the brief recipe box | bevel 0.05 | shell 0.02 is closed');

const again = await send({ id: 4, op: 'build', code: toScript('sphere 0.25') });
check(again?.ok === true && again.parts === 1 && near(again.bboxMax[0] - again.bboxMin[0], 0.5), 'worker: each build starts clean (no part left from the last one)');

const bad = await send({ id: 5, op: 'build', code: 'p = bxo(1, 1, 1)' });
check(bad?.ok === false && /unknown function 'bxo'.*did you mean 'box'/.test(shortError(bad.error)), 'worker: a bad recipe answers with sculta\'s hint: ' + shortError(bad?.error));

// ---- the client: timeout + restart -----------------------------------------------------------
class SlowWorker {
	static made = 0;
	constructor() {
		SlowWorker.made++;
		/** @type {any} */ this.onmessage = null;
		this.terminated = false;
	}
	/** @param {any} msg */
	postMessage(msg) {
		if (msg.op === 'init') setTimeout(() => this.onmessage?.({ data: { id: msg.id, ok: true } }), 1);
		// 'build' never answers
	}
	terminate() {
		this.terminated = true;
	}
}
/** @type {any} */ (globalThis).Worker = SlowWorker;
globalThis.fetch = /** @type {any} */ (async () => new Response('/* worker */'));
/** @type {(() => void)[]} */
const unloads = [];
const client = makeWorkerClient({ assetUrl: (p) => 'blob:' + p, onUnload: (fn) => void unloads.push(fn) }, { timeoutMs: 50 });
const err = await client.build('p = box(1,1,1)').then(
	() => '',
	(e) => String(e.message)
);
check(/took longer than/.test(err) && client.stats.timeouts === 1, 'client: a build past its limit is stopped with a sentence (' + err + ')');
await client.build('p = box(1,1,1)').catch(() => {});
check(SlowWorker.made === 2, 'client: the next build starts a fresh worker');
unloads.forEach((fn) => fn());
check(/unloaded/.test(await client.build('x').then(() => '', (e) => String(e.message))), 'client: no builds after unload');

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
