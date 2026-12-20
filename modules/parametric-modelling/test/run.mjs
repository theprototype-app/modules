// Pure-node tests for parametric-modelling, run WITHOUT the app:
//   node modules/parametric-modelling/test/run.mjs      (npm run test:parametric-modelling)
//
// The recipe parser (Y-up shorthand -> Z-up sculta script, at/rot, refusals), the mesh helpers
// (our own edge check, split normals, glb writer), then the REAL worker code (src/worker.js with a
// stand-in `self`) on the REAL wasm: Y-up sizes and placements land where the recipe says, the
// torn-wall repro is checked honestly, exports work, a bad recipe gives a readable error, and the
// client stops a build that runs past its time limit.

import { readFileSync } from 'node:fs';
import { toScript, shortError, MAX_RECIPE, LIMITS, withStep, serialise } from '../src/recipe.js';
import { makeWorkerClient } from '../src/workerClient.js';
import { parseSteps, stepControls, setStepArg, MAX_SLIDERS, stepCards, applyControl, stepHandles, ADD_STEPS } from '../src/steps.js';
import { makeLatestWins } from '../src/latest.js';
import { glbTriangles } from '../src/glb.js';
import { edgeCheck, splitNormals, writeGlb, boundsOf } from '../src/mesh.js';
import { TEMPLATES } from '../src/templates.js';
import mod, { setRow, statusText, withNumber, numbersOf, restingAt, pointOf, SET_DOC } from '../src/index.js';
import manifest from '../manifest.json' with { type: 'json' };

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

// ---- rename ----------------------------------------------------------------------------------
check(mod.id === 'parametric-modelling' && mod.name === 'Parametric modelling' && manifest.id === mod.id && manifest.name === mod.name && manifest.version === mod.version, 'rename: module id + name match the manifest');
check(mod.provides.nodes.length === 1 && setRow.type === 'setpartvalue' && setRow.label === 'Set part value', 'object first: the one node is Set part value (no generator node)');
for (const text of [mod.description, manifest.description])
	check(/Sculta, an independent pure-Rust alternative to headless Blender/.test(text) && !/fork|spinoff|Sculpt part/i.test(text) && text.length <= 300 && /Add ▸ Parametric part/.test(text), 'rename: credits Sculta as an independent alternative, <= 300 (' + text.slice(0, 30) + '...)');
check(SET_DOC.length <= 300 && setRow.def.inputs.value.type === 'number' && JSON.stringify(setRow.def.params) === '{"part":"","number":1,"value":0}', 'Set part value: doc <= 300, a number input, params part / number / value');
check(withNumber('box 1 2 3 | bevel 0.05', 2, 4) === 'box 1 4 3 | bevel 0.05' && withNumber('box 1 2 3', 9, 4) === 'box 1 2 3' && withNumber('box 1 2 3', 1, NaN) === 'box 1 2 3', 'Set part value: number N (1-based) of the recipe, unchanged when there is none');
check(numbersOf('cyl 0.4 0.9 | cut cyl 0.35 0.9 at 0 0.08 0').map((x) => x.n + ':' + x.value).join(' ') === '1:0.4 2:0.9 3:0.35 4:0.9 5:0 6:0.08 7:0', 'Set part value: the numbers in slider order');
check(JSON.stringify(restingAt([1, 2, 3], [-0.5, -0.45, -0.5])) === '[1,2.45,3]' && JSON.stringify(restingAt([1, 2, 3], [0, 0.1, 0])) === '[1,2,3]', 'Add menu: the bottom rests on the clicked point (only lifted)');
check(JSON.stringify(pointOf([1, '2', 3])) === '[1,2,3]' && pointOf([1, 2]) === null && pointOf('1 2 3') === null, 'position: [x, y, z] only');
check(['mug', 'bolt', 'pipe', 'frame', 'table leg', 'blank box'].every((k) => typeof TEMPLATES[k] === 'string'), 'templates: mug, bolt, pipe, frame, table leg, blank box');
{
	// register() against a fake api: what it hands core
	const got = { adds: [], actions: [], maker: null, toasts: [] };
	const fake = {
		THREE: { Box3: class {} },
		replaceModel: () => {}, modelData: () => null, placeModel: () => {}, openDocument: () => {},
		assetUrl: (p) => 'blob:' + p, onUnload: () => {}, toast: (t) => got.toasts.push(t), isPlaying: () => false,
		registerAddItem: (a) => got.adds.push(a), registerObjectAction: (a) => got.actions.push(a), registerRecipeMaker: (m) => (got.maker = m)
	};
	const g = globalThis;
	const hadWindow = 'window' in g;
	mod.register(fake);
	check(got.adds.map((a) => a.label).join(',') === 'Mug,Bolt,Pipe,Frame,Table leg,Blank box' && got.adds.every((a) => a.group === 'Parametric part' && typeof a.place === 'function'), 'register: Add ▸ Parametric part with six templates');
	check(got.actions.length === 8 && got.actions.every((a) => a.where === 'inspector') && got.actions[0].label === 'Edit recipe', 'register: eight Inspector buttons, Edit recipe first');
	check(typeof got.maker?.create === 'function' && typeof got.maker?.edit === 'function', 'register: a recipe maker for create_part / set_geometry');
	check(String(await got.maker.edit('nope', { recipe: 'box' }).then((r) => r.error)) === 'not a parametric part', 'recipe maker: an object it did not stamp is refused');
	const res = await got.maker.create({ template: 'teapot' });
	check(/template: mug/.test(res.error), 'recipe maker: an unknown template names the list');
	const bad = { toasts: [] };
	mod.register({ toast: (t) => bad.toasts.push(t), modelData: () => null });
	check(/needs a newer app build/.test(bad.toasts[0] ?? ''), 'register: an old core gets a toast, nothing registered');
	if (!hadWindow) delete g.window;
}

// ---- recipe parse: Y-up shorthand -> Z-up sculta -------------------------------------------------
check(toScript('box | bevel 0.05 | shell 0.02') === 'p = box(1, 1, 1) | bevel(all, 0.05) | shell(0.02)', 'shorthand: box | bevel | shell');
check(toScript('Box 2 1 0.5') === 'p = box(2, 0.5, 1)', 'Y-up: box width height depth -> sculta (w, d, h)');
check(toScript('cyl 0.3 1 | cut sphere 0.35') === 'p = cyl(0.3, 1) | cut(sphere(0.35))', 'shorthand: boolean with a shape; cyl stays upright');
check(toScript('torus | move 0 1 2 | rotate 0 45 0') === 'p = torus(0.4, 0.1) | translate(0, -2, 1) | rotate(0, 0, 45)', 'Y-up: move x y z -> (x, -z, y), rotate about up -> sculta z');
check(toScript('box | rotate 90 0 30') === 'p = box(1, 1, 1) | rotate(90, 0, 0) | rotate(0, -30, 0)', 'Y-up: rotate about z -> sculta -y, one axis per step');
check(toScript('box | scale 1 2 3') === 'p = box(1, 1, 1) | scale(1, 3, 2)' && toScript('box | scale 2') === 'p = box(1, 1, 1) | scale(2)', 'Y-up: scale');
check(toScript('box 1 1 1 | cut cyl 0.2 2 rot 90 0 0 at 0 0.25 0') === 'p = box(1, 1, 1) | cut(cyl(0.2, 2) | rotate(90, 0, 0) | translate(0, 0, 0.25))', 'at/rot on a shape inside cut');
check(toScript('box 0.2 | union sphere 0.1 at 0 1 0') === 'p = box(0.2) | union(sphere(0.1) | translate(0, 0, 1))' && toScript('box | plus sphere') === toScript('box | union sphere') && toScript('box | add sphere') === toScript('box | union sphere'), 'union / plus / add are one op (union)');
check(toScript('sphere 0.2 at 1 2 3') === 'p = sphere(0.2) | translate(1, -3, 2)', 'at on the first shape');
check(toScript('cyl 0.1 1 16 x') === 'p = cyl(0.1, 1, 16, axis=x)' && toScript('cyl 0.1 1 z') === 'p = cyl(0.1, 1, axis=y)', 'cyl axis word (Y-up z -> sculta y)');
check(toScript('box | bevel 0.05 4') === 'p = box(1, 1, 1) | bevel(all, 0.05, segs=4)', 'bevel amount segments (round)');
check(toScript('cyl | subsurf 2 crease') === 'p = cyl(0.5, 1) | subsurf(2, crease=true)', 'subsurf levels crease');
check(toScript('box | array 3 1.2 0 0') === 'p = box(1, 1, 1) | array(3, (1.2, 0, 0))' && toScript('box | mirror z') === 'p = box(1, 1, 1) | mirror(y)', 'array + mirror in Y-up');
check(toScript('pipe | unwrap | decimate 0.5') === 'p = pipe(0.5, 0.4, 1) | unwrap() | decimate(0.5)', 'pipe, unwrap, decimate');
check(toScript('box(1, 2, 3) | bevel(all, 0.1)') === 'p = box(1, 2, 3) | bevel(all, 0.1)', 'code: a bare expression is named p (Z-up, unchanged)');
check(toScript('a = box(1,1,1)\nb = a | shell(0.1)') === 'a = box(1,1,1)\nb = a | shell(0.1)', 'code: assignments pass through');
check(/unknown shape 'cube'/.test(throws(() => toScript('cube | bevel 0.1'))), 'refuses an unknown shape with a hint');
check(/not a number/.test(throws(() => toScript('box | bevel big'))), 'refuses a word where a number goes');
check(/three numbers/.test(throws(() => toScript('box at 1 2'))) && /needs a shape/.test(throws(() => toScript('box | cut 0.5'))) && /does not take a shape/.test(throws(() => toScript('box | shell sphere'))), 'refuses half an at, a cut without a shape, a shape on a non-boolean');
check(/empty/.test(throws(() => toScript('   '))), 'refuses an empty recipe');
check(/longer than/.test(throws(() => toScript('box ' + '1 '.repeat(MAX_RECIPE)))), 'refuses an over-long recipe');
// a stored recipe (a saved scene, a peer, a file) can be anything: the complexity caps hold on every build
check(/more than 32 steps/.test(throws(() => toScript('box' + ' | bevel 0.01'.repeat(LIMITS.steps)))) && !throws(() => toScript('box' + ' | translate 0 0 0'.repeat(LIMITS.steps - 1))), 'caps the step count');
check(/at most 256 segments/.test(throws(() => toScript('sphere 1 100000'))) && /at most 256/.test(throws(() => toScript('box | cut cyl 0.2 2 99999'))) && !throws(() => toScript('cone 1 0 1 256')), 'caps shape segments, inside a cut too');
check(/bevel takes at most/.test(throws(() => toScript('box | bevel 0.05 500'))), 'caps bevel segments');
check(/subsurf adds at most 4/.test(throws(() => toScript('box | subsurf 3 | subsurf 2'))) && !throws(() => toScript('box | subsurf 2 | subsurf 2')), 'caps subsurf levels across steps');
check(/at most 400 copies/.test(throws(() => toScript('box | array 30 1 0 0 | array 30 0 1 0'))) && !throws(() => toScript('box | array 20 1 0 0 | array 20 0 1 0')), 'caps array copies across steps');
check(/not allowed/.test(throws(() => toScript('p = load("x.glb")'))) && /not allowed/.test(throws(() => toScript('box | import 1'))), 'refuses file loaders (code and shorthand)');
check(shortError("line 1: bxo(): unknown function 'bxo' (did you mean 'box'?); accepted: box, cyl, sphere") === "line 1: bxo(): unknown function 'bxo' (did you mean 'box'?)", 'error text drops the accepted-names list');
check(withStep('box | bevel 0.05', 'unwrap') === 'box 1 1 1 | bevel 0.05 | unwrap' && withStep('box | decimate 0.5', 'decimate 0.25') === 'box 1 1 1 | decimate 0.25', 'withStep: appends, or replaces the same last step');
check(withStep('p = box(1,1,1)', 'unwrap') === 'p = box(1,1,1) | unwrap()' && withStep('p = box(1,1,1) | decimate(0.5)', 'decimate 0.25') === 'p = box(1,1,1) | decimate(0.25)', 'withStep: sculta code gets the sculta form');

// ---- mesh helpers ------------------------------------------------------------------------------
{
	// a unit tetrahedron, closed; then cracked three ways
	const P = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
	const tet = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
	check(edgeCheck(P, tet).closed, 'edge check: a tetrahedron is closed');
	const holed = edgeCheck(P, tet.slice(0, 9));
	check(!holed.closed && holed.open === 3, 'edge check: a missing face = 3 open edges, NOT closed');
	const P2 = [...P, 1e-6, 0, 0]; // a vertex a hair from vertex 0: a crack, never welded away
	check(!edgeCheck(P2, [4, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]).closed, 'edge check: a hairline crack (near-duplicate vertex) is NOT closed');
	const flipped = edgeCheck(P, [0, 1, 2, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
	check(!flipped.closed && flipped.flipped > 0, 'edge check: a flipped face is NOT closed');
	{
	const P3 = [...P, 0.5, 0, 0]; // vertex 4 on the edge 0-1: a flat (zero-area) triangle
	const sl = edgeCheck(P3, [...tet, 0, 4, 1]);
	check(sl.degenerate === 1, 'edge check: zero-area triangles are counted as flat faces');
}
	const sn = splitNormals(P, tet);
	check(sn.positions.length / 3 === 12 && edgeCheck(sn.positions, sn.indices).closed, 'split normals: sharp tetrahedron corners split (12 vertices), still closed');
	const back = glbTriangles(writeGlb(sn));
	check(back.indices.length === 12 && JSON.stringify(boundsOf(back.positions)) === JSON.stringify({ min: [0, 0, 0], max: [1, 1, 1] }), 'glb writer: round trip keeps the triangles and bounds');
	check(statusText({ tris: 12, closed: false, check: { open: 3, overused: 0, flipped: 0, degenerate: 0 } }, [1, 2, 3], { min: [0, 0, 0], max: [1, 2.00001, 3] }) === '12 triangles, NOT closed (3 open edges), size 1 2 3, bounds 0 0 0 to 1 2 3', 'status: triangles, NOT closed with counts, size, world bounds');
check(statusText({ tris: 9, closed: true, check: { open: 0, overused: 0, flipped: 0, degenerate: 4 } }, null, null) === '9 triangles, closed, 4 flat faces', 'status: flat faces named');
}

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
const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 2e-3;
const nearAll = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.every((v, i) => near(v, b[i]));
/** @param {string} recipe */
const build = async (recipe) => send({ id: Math.random(), op: 'build', code: toScript(recipe), name: 'T' });
const sizeOf = (/** @type {any} */ o) => o.max.map((/** @type {number} */ v, /** @type {number} */ i) => v - o.min[i]);

const init = await send({ id: 1, op: 'init', wasmUrl: 'wasm:test' });
check(init?.ok === true, 'worker: the wasm loads');

const t0 = performance.now();
const box = await build('box 1 2 3 | bevel 0.05');
const ms = performance.now() - t0;
check(box?.ok === true && box.glb instanceof Uint8Array && box.parts === 1, 'worker: a box recipe builds (' + ms.toFixed(0) + ' ms)');
check(nearAll(sizeOf(box), [1, 2, 3]) && nearAll(box.min, [-0.5, -1, -1.5]), 'Y-up: box 1 2 3 is 1 wide, 2 TALL, 3 deep, centred (no floor drop)');
check(box.closed === true && box.check.open === 0 && box.tris > 12, 'worker: our edge check says closed (' + box.tris + ' triangles)');
{
	const g = glbTriangles(box.glb);
	const json = JSON.parse(new TextDecoder().decode(box.glb.subarray(20, 20 + new DataView(box.glb.buffer, box.glb.byteOffset).getUint32(12, true))));
	check(json.asset.generator === 'parametric-modelling' && json.meshes[0].primitives[0].attributes.NORMAL === 1 && nearAll(boundsOf(g.positions).max, box.max), 'worker: the part glb is ours (normals, same bounds)');
}
const placed = await build('sphere 0.1 at 1 2 3');
check(nearAll(placed.min, [0.9, 1.9, 2.9]) && nearAll(placed.max, [1.1, 2.1, 3.1]), 'Y-up: at 1 2 3 lands at x 1, y (up) 2, z 3');
const rotated = await build('cyl 0.1 2 rot 90 0 0');
check(nearAll(sizeOf(rotated), [0.2, 0.2, 2]), 'Y-up: rot 90 0 0 lays an upright cyl along z');
const lifted = await build('box 1 | move 0 1 0');
check(near(lifted.min[1], 0.5) && near(lifted.max[1], 1.5), 'Y-up: move 0 1 0 moves UP (not into depth)');
const cut = await build('box 1 1 1 | cut cyl 0.2 2 rot 90 0 0 at 0 0.25 0');
check(cut.ok && cut.closed && cut.tris > 12 && nearAll(sizeOf(cut), [1, 1, 1]), 'cut with rot + at: a closed box with a hole along z (' + cut.tris + ' triangles)');
const joined = await build('box 0.2 | union sphere 0.1 at 0 1 0');
check(joined.ok && near(joined.max[1], 1.1) && joined.parts === 1, 'union with at: the sphere sits 1 above the box, one part');
const round = await build('box | bevel 0.1 4');
const flat = await build('box | bevel 0.1');
check(round.ok && round.tris > flat.tris, 'bevel segments: 4 segments make more faces than a flat chamfer (' + round.tris + ' vs ' + flat.tris + ')');
const crease = await build('cyl | subsurf 2 crease');
check(crease.ok && crease.closed, 'subsurf crease builds closed');
// the owner's torn-wall repro: geometry checked by our own edge check, not sculta's flag
const torn = await build('cyl .35 .8 | cut cyl .3 .8');
check(torn.ok && torn.check.open === 0 && torn.check.overused === 0 && torn.check.flipped === 0 && torn.check.degenerate === 0 && torn.closed === true, 'torn-wall repro cyl .35 .8 | cut cyl .3 .8: no open, doubled, flipped or flat edges (closed is the honest answer)');
const unwrapped = await build('box | unwrap');
check(unwrapped.ok && unwrapped.uv === true && glbTriangles(unwrapped.glb).uvs?.length === glbTriangles(unwrapped.glb).positions.length / 3 * 2, 'unwrap: the part glb keeps the UVs');
const simple = await build('sphere | decimate 0.5');
const full = await build('sphere');
check(simple.ok && simple.tris < full.tris, 'decimate 0.5 simplifies (' + simple.tris + ' < ' + full.tris + ')');
for (const format of ['step', '3mf', 'stl']) {
	const ex = await send({ id: 9, op: 'export', code: toScript('box | bevel 0.05'), format });
	check(ex?.ok === true && ex.bytes instanceof Uint8Array && ex.bytes.length > 100, 'export ' + format + ': ' + (ex?.bytes?.length ?? ex?.error) + ' bytes');
}
for (const [name, recipe] of Object.entries(TEMPLATES)) {
	const t = await build(recipe);
	check(t?.ok === true && t.closed === true, 'template ' + name + ': builds closed (' + t?.tris + ' triangles)');
}
{
	const t = await build('cone 0.05 0.035 0.72 24 | union box 0.14 0.06 0.14 at 0 0.33 0 | bevel 0.005');
	check(t?.ok === true && t.check.degenerate > 0, 'honest check: bevel after a union leaves flat faces (' + t?.check?.degenerate + '), sculta reports nothing');
}
const again = await build('sphere 0.25');
check(again?.ok === true && again.parts === 1 && near(again.max[0] - again.min[0], 0.5), 'worker: each build starts clean (no part left from the last one)');
const bad = await send({ id: 5, op: 'build', code: 'p = bxo(1, 1, 1)' });
check(bad?.ok === false && /unknown function 'bxo'.*did you mean 'box'/.test(shortError(bad.error)), 'worker: a bad recipe answers with sculta\'s hint: ' + shortError(bad?.error));

// ---- sliders: steps, latest wins --------------------------------------------------------------
{
	const r = 'box 1 2 3 | bevel 0.05 | cut sphere 0.35 at 0 1 0 | move 0 0 1';
	const st = parseSteps(r);
	check(JSON.stringify(st) === JSON.stringify([{ op: 'box', args: [1, 2, 3] }, { op: 'bevel', args: [0.05] }, { op: 'cut', args: [], shape: { op: 'sphere', args: [0.35], at: [0, 1, 0] } }, { op: 'move', args: [0, 0, 1] }]), 'steps: a recipe reads as typed steps (at kept on its shape)');
	check(serialise(/** @type {any} */ (st)) === r, 'steps: round trip gives the same recipe text');
	check(serialise(/** @type {any} */ (parseSteps('box | bevel'))) === 'box 1 1 1 | bevel', 'steps: bare shapes get the numbers the builder uses');
	check(parseSteps('box(1,1,1)') === null && parseSteps('cube 1') === null && parseSteps('box | bevel big') === null, 'steps: sculta code and bad recipes have no steps');
	check(setStepArg(r, 0, 'a', 2, 4.5) === 'box 1 2 4.5 | bevel 0.05 | cut sphere 0.35 at 0 1 0 | move 0 0 1', 'steps: one number changes, the rest stays');
	check(setStepArg(r, 2, 's', 0, 0.1 + 0.2) === 'box 1 2 3 | bevel 0.05 | cut sphere 0.3 at 0 1 0 | move 0 0 1', 'steps: a shape inside a cut changes, without float noise');
	check(setStepArg(r, 2, 'sat', 1, 0.5) === 'box 1 2 3 | bevel 0.05 | cut sphere 0.35 at 0 0.5 0 | move 0 0 1', 'steps: the at of a shape inside a cut changes');
	check(setStepArg(r, 9, 'a', 0, 1) === r && setStepArg(r, 0, 'a', 0, NaN) === r && setStepArg(r, 0, 'zz', 0, 1) === r, 'steps: no such number / not a number = unchanged');
	const rows = stepControls(r);
	check(rows.length === 11 && rows.every((x) => x.kind === 'range' && x.live && x.min <= x.value && x.value <= x.max), 'sliders: one per number (11), each value inside its range');
	check(rows[1].label === '1 box height' && rows[4].label === '3 sphere radius' && rows[6].label === '3 sphere at y' && rows[8].min === -5, 'sliders: Y-up labels name step and argument; at and move go negative');
	check(rows[2].write(2.5).recipe === 'box 1 2 2.5 | bevel 0.05 | cut sphere 0.35 at 0 1 0 | move 0 0 1', 'sliders: write() gives the whole recipe as the node-data patch');
	check(stepControls('box 9 1 1')[0].max === 9, 'sliders: a typed number past the usual max widens the range');
	check(stepControls('box' + ' | move 1 1 1'.repeat(30)).length === MAX_SLIDERS, 'sliders: capped at ' + MAX_SLIDERS);
	check(stepControls('sphere 0.5').length === 1 && stepControls('p = box(1,1,1)').length === 0, 'numbers: none for sculta code');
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

// ---- step cards + handles (Inspector > Model, viewport) ------------------------------------------
{
	const r = 'box 1 2 3 | bevel 0.05 2 | subsurf 1';
	// off: kept in the text, left out of the build
	check(toScript('box | off bevel 0.05 2 | subsurf 1') === toScript('box | subsurf 1'), 'off: a switched-off step is not built');
	check(serialise(/** @type {any} */ (parseSteps('box | off bevel 0.05 2'))) === 'box 1 1 1 | off bevel 0.05 2', 'off: the text keeps the step and its numbers');
	check(throws(() => toScript('box | off')), 'off: needs a step after it');
	check(!throws(() => toScript('box | off subsurf 4 | subsurf 4')), 'off: a switched-off step does not count toward the caps');
	const rows = stepCards(r);
	const groups = [...new Set(rows.map((x) => x.group))];
	check(groups.join(',') === '1 box,2 bevel,3 subsurf,Add step', 'cards: one card per step, then Add step (' + groups.join(',') + ')');
	check(!rows.some((x) => x.group === '1 box' && x.kind === 'button'), 'cards: the shape has no move/off/remove buttons');
	check(rows.some((x) => x.key === 'down:1') && !rows.some((x) => x.key === 'up:1') && !rows.some((x) => x.key === 'down:2') && rows.some((x) => x.key === 'up:2'), 'cards: up / down only where a step can move');
	check(rows.filter((x) => x.kind === 'range' && x.group === '2 bevel').map((x) => x.label).join(',') === 'amount,segments', 'cards: a card\'s sliders carry the argument names');
	check(applyControl(r, 'step0.a1', 2.5) === 'box 1 2.5 3 | bevel 0.05 2 | subsurf 1', 'control: a slider changes its number');
	check(applyControl(r, 'up:2', true) === 'box 1 2 3 | subsurf 1 | bevel 0.05 2', 'control: move up swaps with the step above');
	check(applyControl(r, 'down:1', true) === 'box 1 2 3 | subsurf 1 | bevel 0.05 2', 'control: move down swaps with the step below');
	check(applyControl(r, 'up:1', true) === null && applyControl(r, 'del:0', true) === null, 'control: the shape never moves or goes');
	check(applyControl(r, 'off:1', true) === 'box 1 2 3 | off bevel 0.05 2 | subsurf 1' && applyControl('box 1 2 3 | off bevel 0.05 2 | subsurf 1', 'off:1', true) === r, 'control: off switches a step off and on');
	check(applyControl(r, 'del:2', true) === 'box 1 2 3 | bevel 0.05 2', 'control: remove drops the step');
	check(applyControl(r, 'add:shell', true) === r + ' | ' + ADD_STEPS.shell && applyControl(r, 'add:nope', true) === null, 'control: Add appends a known step only');
	check(applyControl('p = box(1,1,1)', 'add:shell', true) === null && stepCards('p = box(1,1,1)').length === 0, 'control: sculta code has no cards (edited in Code)');
	check(applyControl(r, 'zz', 1) === null && applyControl(r, 'del:9', true) === null, 'control: an unknown key changes nothing');
	for (const op of Object.keys(ADD_STEPS)) check(!throws(() => toScript(/** @type {string} */ (applyControl('box', 'add:' + op, true)))), 'control: Add ' + op + ' gives a recipe that builds');
	const hb = stepHandles(r);
	check(hb.map((x) => x.key + '@' + x.origin.join(' ')).join(',') === 'step0.a0@0.5 0 0,step0.a1@0 1 0,step0.a2@0 0 1.5', 'handles: a box has one dot per face size, on the face');
	check(hb.every((x) => x.perUnit === 2), 'handles: a box face moves half the size change (centred)');
	check(stepHandles('cyl 0.3 1').map((x) => x.key).join() === 'step0.a0,step0.a1' && stepHandles('sphere 0.4')[0].origin[0] === 0.4, 'handles: radius on the side, height on top');
	check(stepHandles('box | move 0 1 0').length === 0 && stepHandles('box at 0 1 0').length === 0 && stepHandles('cyl 0.3 1 x').length === 0, 'handles: none when the shape is placed, moved or on its side');
	check(stepHandles('box | off move 0 1 0').length === 3, 'handles: a switched-off move does not hide them');
	const keys = new Set(stepCards('cone 0.5 0.2 1 | bevel 0.02').map((x) => x.key));
	check(stepHandles('cone 0.5 0.2 1 | bevel 0.02').every((x) => keys.has(x.key)), 'handles: every dot names a slider of the same recipe');
}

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
