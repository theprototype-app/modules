// Pure-node tests for build-effects: run WITHOUT the app:
//   node modules/build-effects/test/run.mjs      (npm run test:build-effects)
//
// First the plain numbers (order, motion, time, cubes, parts), then the REAL module.js on a fake api with the
// real three.js: a scene is "rendered" by calling the hooks a renderer calls, and between two renders the
// object must be exactly as it was. The last lines print how long reading a surface takes on this machine.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import * as core from '../src/core.js';
import * as when from '../src/when.js';
import { trianglesOf } from '../src/surface.js';
import { voxelView } from '../src/views.js';
import { frames, reference } from './frames.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let failures = 0;
let passes = 0;
/** @param {any} ok @param {string} label */
function check(ok, label) {
	console.log((ok ? 'PASS ' : 'FAIL ') + label);
	if (ok) passes++;
	else failures++;
}
const near = (/** @type {number} */ a, /** @type {number} */ b, e = 1e-6) => Math.abs(a - b) <= e;
/** @param {any} root @param {any} opts */
function read(root, opts) {
	root.updateWorldMatrix(true, true);
	const src = trianglesOf(THREE, root, new THREE.Matrix4());
	const job = { steps: core.voxelize(src, opts), done: false, value: /** @type {any} */ (null) };
	core.advance(job, Infinity, () => performance.now());
	return job.value;
}

// ---- settings ----------------------------------------------------------------------------------
{
	const d = core.cleanSettings(undefined);
	check(JSON.stringify(d) === JSON.stringify(core.DEFAULTS), 'no data gives the defaults');
	const bad = core.cleanSettings({ style: 'x', motion: 5, seconds: 'NaN', cubes: 1e9, size: -4, seed: null, hideFirst: 'yes', easing: {}, order: [], direction: 'sideways' });
	check(bad.style === 'voxels' && bad.motion === 'fly in' && bad.seconds === 3 && bad.cubes === core.HARD_CAP && bad.size === 0.01 && bad.seed === 1 && bad.hideFirst === false && bad.direction === 'build', 'broken data becomes safe settings');
	check(core.cubeCap(6000, 1, false) === 6000 && core.cubeCap(6000, 1, true) === core.SMALL_DEVICE_CAP && core.cubeCap(6000, 8, false) === 1000, 'cube caps: one object, a phone, eight objects');
	const mixes = core.cleanMixes({ ' Mine ': { motion: 'swirl', evil: 1 }, __proto__: { a: 1 }, '': {} });
	check(Object.keys(mixes).join() === 'Mine' && mixes.Mine.motion === 'swirl' && !('evil' in mixes.Mine), 'stored mixes are cleaned');
	check(Object.values(core.READY_MIXES).every((m) => JSON.stringify(core.cleanSettings(m)) === JSON.stringify(m)), 'every ready mix is made of real settings');
}

// ---- time --------------------------------------------------------------------------------------
{
	for (const e of core.EASINGS) check(core.ease(e, 0) === 0 && core.ease(e, 1) === 1 && near(core.ease(e, 0.999999), 1, 1e-3), 'easing ' + e + ' starts at 0 and lands on 1');
	const build = { seconds: 4, direction: 'build' };
	const apart = { seconds: 4, direction: 'break apart' };
	check([0, 0.5, 1, 1.7, 2, 3.9, 4].every((t) => core.builtAt(t, build) === core.builtAt(4 - t, apart) || near(core.builtAt(t, build), core.builtAt(4 - t, apart), 1e-12)), 'breaking apart is building backwards');
	const plain = core.cleanSettings({ seconds: 3 });
	check(core.voxelPhase(1, plain).settle === 1 && core.voxelPhase(0, plain).move === 0 && !core.voxelPhase(0.5, plain).real && core.voxelPhase(0.95, plain).real, 'the real object takes over in the last part');
	check(near(core.secondsSince(5, 86395), 10) && near(core.secondsSince(86399, 1), -2), 'a clock that passes midnight');
	const w = { playing: true, since: null, wired: true };
	const s = { seconds: 2, direction: 'break apart', hideFirst: false };
	check(when.stateOf({ age: 1 }, s, w).built === 0.5 && when.stateOf({ age: 50 }, s, w).built === 0, 'in Play a broken object stays gone');
	check(when.stateOf({ age: 2.5 }, s, { ...w, playing: false }).built === 0 && when.stateOf({ age: 3.1 }, s, { ...w, playing: false }).built === null, 'outside Play it comes back after a second');
	check(when.stateOf({ age: 1 }, s, { ...w, since: 0.4 }).built === null, 'a moment from before Play stopped does not count');
	const hide = { seconds: 2, direction: 'build', hideFirst: true };
	check(when.stateOf(null, hide, w).built === 0 && when.stateOf(null, hide, { ...w, playing: false }).built === null && when.stateOf(null, hide, { ...w, wired: false }).built === null, 'hidden until built: only in Play, only with a trigger wired');
	check(when.newest([{ stamp: 1, age: 9 }, { stamp: 2, age: 3 }, { stamp: 3, age: 86399.5 }])?.stamp === 3, 'the newest moment wins, a clock slightly ahead included');
	const win = when.winner([{ elapsed: 9, built: 0 }, { elapsed: 5, built: null }, { elapsed: Infinity, built: 0 }]);
	check(win?.elapsed === 5 && win.built === null, 'of several nodes on one object the newest decides');
}

// ---- order and motion --------------------------------------------------------------------------
{
	const n = 60;
	const xyz = new Float32Array(n * 3).map((_, i) => core.hash01(3, i, 0) * 4);
	const plan = core.layOut(xyz, n, [0, 1, 0], 0.2);
	for (const order of core.ORDERS) {
		const r = core.ranksOf(order, plan, 7);
		check([...r].every((v) => v >= 0 && v <= 1) && [...r].join() === [...core.ranksOf(order, plan, 7)].join(), 'order ' + order + ': ranks 0 to 1, the same twice');
	}
	const up = core.ranksOf('bottom up', plan, 7, 0);
	const down = core.ranksOf('top down', plan, 7, 0);
	check([...up].every((v, i) => near(v, 1 - down[i], 1e-5)), 'top down is bottom up reversed');
	const o = {};
	for (const motion of core.MOTIONS) {
		let ok = true;
		let farthest = 0;
		for (let i = 0; i < n; i++) {
			const args = [plan.a[i], plan.b[i], plan.h[i], plan.env, 0.1, 0.6, 0.3, 0.8];
			core.moveUnit(o, motion, 'soft landing', 1, 1, ...args);
			ok = ok && o.a === args[0] && o.b === args[1] && o.h === args[2] && o.angle === 0 && o.s === 1;
			core.moveUnit(o, motion, 'soft landing', 0.9999, 0.9999, ...args);
			ok = ok && near(o.a, args[0], 0.01) && near(o.h, args[2], 0.01);
			for (const u of [0, 0.2, 0.6]) {
				core.moveUnit(o, motion, 'bounce', u, u, ...args);
				ok = ok && [o.a, o.b, o.h, o.angle, o.s].every(Number.isFinite) && o.s >= 0 && o.s <= 1.0001;
				farthest = Math.max(farthest, Math.hypot(o.a, o.b, o.h));
			}
		}
		check(ok && farthest < plan.env.r * 8, 'motion ' + motion + ' lands exactly at home and stays near');
	}
	const tilted = core.layOut(xyz, n, core.frameOf([0.6, 0.8, 0]).U, 0.2);
	check([...tilted.h].every((v) => v >= -1e-5) && Math.min(...tilted.h) < 1e-5, 'height is measured along the real up, from the bottom');
	const even = core.evenRanks(Float32Array.from([0.9, 0, 0.1]));
	check([...even].join() === '1,0,0.5', 'parts take turns in even steps');
}

// ---- cubes -------------------------------------------------------------------------------------
const box = (/** @type {number[]} */ size, /** @type {any} */ color, seg = 1) => new THREE.Mesh(new THREE.BoxGeometry(...size, seg, seg, seg), new THREE.MeshStandardMaterial({ color }));
{
	const red = box([1, 1, 1], new THREE.Color(1, 0, 0));
	const v = read(red, { size: 0.25, cap: 2000 });
	check(v.count > 60 && v.count <= 152 && near(v.cell, 0.25), 'a one metre box at 25 cm: only its shell (' + v.count + ' cubes)');
	check([...v.colors].every((c, i) => near(c, i % 3 ? 0 : 1)), 'cubes take the material colour');
	const reach = [...v.centers].reduce((m, c) => Math.max(m, Math.abs(c)), 0) + v.cell / 2;
	check(reach > 0.5 && reach < 0.8, 'cubes reach just past the surface, so faces never fight');
	const again = read(red, { size: 0.25, cap: 2000 });
	check([...again.centers].join() === [...v.centers].join() && [...again.colors].join() === [...v.colors].join(), 'the same object gives the same cubes');
	const few = read(red, { size: 0.02, cap: 300 });
	check(few.count <= 300 && few.count > 100 && few.cell > 0.02, 'too many cubes: they grow until they fit (' + few.count + ' at ' + few.cell.toFixed(3) + ' m)');

	const g = new THREE.Group();
	const blue = box([1, 1, 1], new THREE.Color(0, 0, 1));
	blue.position.x = 5;
	const hidden = box([9, 9, 9], 0xffffff);
	hidden.visible = false;
	g.add(red, blue, hidden);
	const both = read(g, { size: 0.25, cap: 4000 });
	const blues = [...Array(both.count).keys()].filter((i) => both.colors[i * 3 + 2] > 0.5);
	check(blues.length > 50 && blues.every((i) => both.centers[i * 3] > 4) && both.count < 320, 'a group: each part keeps its colour, hidden parts are left out');

	// a texture: left half green, right half white with a hole
	const data = new Uint8Array(4 * 2 * 4);
	for (let i = 0; i < 8; i++) data.set(i % 4 < 2 ? [0, 255, 0, 255] : i % 4 === 2 ? [255, 255, 255, 255] : [255, 255, 255, 0], i * 4);
	const map = new THREE.DataTexture(data, 4, 2);
	map.colorSpace = THREE.SRGBColorSpace;
	map.needsUpdate = true;
	const plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5 }));
	const tex = read(plane, { size: 0.5, cap: 2000 });
	const xs = [...Array(tex.count).keys()].map((i) => ({ x: tex.centers[i * 3], r: tex.colors[i * 3], g: tex.colors[i * 3 + 1] }));
	check(xs.some((c) => c.x < -0.6 && c.r < 0.01 && c.g > 0.99) && xs.some((c) => c.x > 0.3 && c.x < 0.8 && c.r > 0.99) && !xs.some((c) => c.x > 1.3), 'cubes read the texture and leave its holes open');

	const geo = new THREE.PlaneGeometry(2, 2);
	geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from([1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1]), 3));
	const vc = read(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true })), { size: 0.4, cap: 500 });
	let top = 0;
	for (let i = 1; i < vc.count; i++) if (vc.centers[i * 3 + 1] > vc.centers[top * 3 + 1]) top = i;
	check(vc.colors[top * 3] > 0.8 && vc.colors[top * 3 + 2] < 0.2, 'cubes read vertex colours');

	const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 3);
	[0, 3, 6].forEach((x, i) => {
		inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0));
		inst.setColorAt(i, new THREE.Color(i === 1 ? 1 : 0, 0.5, 0));
	});
	const many = read(inst, { size: 0.5, cap: 2000 });
	const xsOf = [...Array(many.count).keys()].map((i) => many.centers[i * 3]);
	check(Math.max(...xsOf) > 6 && Math.min(...xsOf) < 0 && !xsOf.some((x) => x > 1 && x < 2), 'every copy of an instanced mesh is read');
	const nothing = read(new THREE.Group(), { size: 0.1, cap: 100 });
	check(nothing.count === 0, 'an empty group gives no cubes and no error');
	const nan = box([1, 1, 1], 0xffffff);
	nan.geometry.attributes.position.setX(0, NaN);
	check(read(nan, { size: 0.2, cap: 500 }).count > 20, 'one broken corner does not stop the rest');
}

// ---- the recipe --------------------------------------------------------------------------------
{
	check(core.FIELDS.every((f) => f.key && f.label && f.doc && f.group && JSON.stringify(core.cleanSettings({ [f.key]: f.def })[f.key]) === JSON.stringify(f.def)), 'the table: every setting has a name, a line of help and a default it allows');
	const good = core.recipeOf({ mix: 0.5, colour: 'grey to colour' });
	const back = core.checkRecipe(core.recipeText(good));
	check(back.ok && JSON.stringify(back.settings) === JSON.stringify(core.cleanSettings(good)), 'a recipe goes to text and back');
	check(core.checkRecipe({ recipe: 'build-effects', version: 1 }).ok, 'a recipe may leave settings out');
	const why = (/** @type {any} */ patch) => {
		const r = core.checkRecipe({ recipe: 'build-effects', version: 1, ...patch });
		return r.ok ? '' : r.reasons.join(' ');
	};
	check(why({ seconds: 90 }) === 'seconds: given 90, allowed is a number from 0.1 to 60.', 'refused with the reason: a number out of range');
	check(why({ seconds: '3' }) === 'seconds: given "3", allowed is a number from 0.1 to 60.', 'refused: text in place of a number');
	check(why({ cubes: 100.5 }).includes('a whole number from 50 to 6000') && why({ hideFirst: 1 }).includes('true or false') && why({ greyTo: 'red' }).includes('a colour like'), 'refused: a part of a cube, a switch, a colour');
	check(why({ motion: 'fly' }).startsWith('motion: given "fly", allowed is one of "fly in", "rain down"'), 'refused: a choice that does not exist');
	check(why({ speed: 2 }) === '"speed" is not a setting.' && why({ Seconds: 2 }).includes('Did you mean "seconds"?') && why({ cube_size: 2 }).includes('"size"'), 'refused: an unknown setting, with a hint when one is near');
	check(why({ seconds: 90, mix: 2 }).split('allowed').length === 3, 'every reason is given at once');
	check(!core.checkRecipe('{"recipe":').ok && !core.checkRecipe('[]').ok && !core.checkRecipe(null).ok && !core.checkRecipe({ recipe: 'other', version: 1 }).ok && !core.checkRecipe({ recipe: 'build-effects', version: 2 }).ok, 'refused: no JSON, no object, another recipe, a newer version');
	check(!core.checkRecipe('{"recipe":"build-effects","version":1,"__proto__":{"a":1}}').ok, 'refused: a trick name');
	const readme = fs.readFileSync(path.join(HERE, '../README.md'), 'utf8');
	check(readme.includes(core.markdownTable()), 'the README shows the table as it is');
}

// ---- looks as before ---------------------------------------------------------------------------
{
	const now = frames();
	const was = reference();
	const off = Object.keys(was).filter((k) => now[k]?.length !== was[k].length || was[k].some((/** @type {number} */ v, /** @type {number} */ i) => !near(v, now[k][i], 2e-4)));
	check(Object.keys(was).length > 100 && !off.length, 'a node from 1.0.0 looks the same in ' + Object.keys(was).length + ' frames, every motion' + (off.length ? ': ' + off.slice(0, 5).join(', ') : ''));
}

// ---- mixed sizes -------------------------------------------------------------------------------
{
	const paint = (/** @type {number} */ side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color: 0x808080, side });
	const room = new THREE.Group();
	room.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), paint()), new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), paint(THREE.BackSide)));
	/** @type {[string, any, number][]} */
	const shapes = [
		['box', new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 1), paint()), 0.08],
		['thin wall', new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.04), paint()), 0.08],
		['wall two cells thick', new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.13), paint()), 0.08],
		['flat sheet', new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint()), 0.08],
		['sphere', new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), paint()), 0.06],
		['cone', new THREE.Mesh(new THREE.ConeGeometry(1, 2, 48), paint()), 0.06],
		['room with walls two cells thick', room, 0.08]
	];
	for (const [name, shape, size] of shapes) {
		const fine = read(shape, { size, cap: 6000, mix: 1, seed: 4, keepGrid: true });
		const { n, org, where } = fine.grid;
		const id = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => x + n[0] * (y + n[1] * z);
		const surface = new Set();
		for (let i = 0; i < where.length; i += 3) surface.add(id(where[i], where[i + 1], where[i + 2]));
		// what air touches, found the slow way: walk in from every cell on the rim
		const air = new Set();
		const todo = [];
		for (let x = 0; x < n[0]; x++) for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) if (!x || !y || !z || x === n[0] - 1 || y === n[1] - 1 || z === n[2] - 1) todo.push([x, y, z]);
		while (todo.length) {
			const [x, y, z] = /** @type {number[]} */ (todo.pop());
			if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
			const at = id(x, y, z);
			if (surface.has(at) || air.has(at)) continue;
			air.add(at);
			todo.push([x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1]);
		}
		const used = new Map();
		const kinds = new Set();
		let offGrid = 0;
		let hollow = 0;
		for (let i = 0; i < fine.count; i++) {
			const s = [...fine.sizes.subarray(i * 3, i * 3 + 3)];
			kinds.add(Math.max(...s));
			const lo = s.map((v, k) => (fine.centers[i * 3 + k] - org[k]) / fine.cell - v / 2);
			if (lo.some((v) => !near(v, Math.round(v), 1e-2))) offGrid++;
			const [a, b, c] = lo.map(Math.round);
			for (let x = 0; x < s[0]; x++)
				for (let y = 0; y < s[1]; y++)
					for (let z = 0; z < s[2]; z++) {
						used.set(id(a + x, b + y, c + z), (used.get(id(a + x, b + y, c + z)) ?? 0) + 1);
						const p = [a + x, b + y, c + z].map((v, k) => org[k] + (v + 0.5) * fine.cell);
						if (name.startsWith('room') && p.every((v) => Math.abs(v) < 1 - fine.cell)) hollow++;
					}
		}
		check(!offGrid && [...used.values()].every((v) => v === 1), 'mixed ' + name + ': no two cubes on one cell');
		check([...surface].every((c) => used.has(c)), 'mixed ' + name + ': the whole surface is covered');
		check([...used.keys()].every((c) => surface.has(c) || !air.has(c)) && !hollow, 'mixed ' + name + ': nothing sticks out of it');
		check([1, 2, 3, 4].every((k) => kinds.has(k)) && fine.count < fine.cells * 0.75, 'mixed ' + name + ': small, medium and large cubes (' + fine.cells + ' cells, ' + fine.count + ' cubes)');
	}
	const box = shapes[0][1];
	const same = () => read(box, { size: 0.08, cap: 6000, mix: 0.6, seed: 4 });
	check(same().sizes.join() === same().sizes.join() && same().sizes.join() !== read(box, { size: 0.08, cap: 6000, mix: 0.6, seed: 5 }).sizes.join(), 'mixed: the same twice, another seed is another mix');
	const count = (/** @type {number} */ mix) => read(box, { size: 0.08, cap: 6000, mix, seed: 4 }).count;
	check(count(0) > count(0.3) && count(0.3) > count(0.7) && count(0.7) > count(1), 'mixed: more mix, fewer and larger cubes');
	check([0.3, 1].every((mix) => read(box, { size: 0.01, cap: 500, mix, seed: 1 }).count <= 500), 'mixed: the cube limit holds');
	// two colours on one flat side: no cube lies over the line
	const two = new THREE.PlaneGeometry(2, 2, 2, 1).toNonIndexed();
	two.setAttribute('color', new THREE.Float32BufferAttribute([...Array(12).keys()].flatMap((i) => (two.attributes.position.getX(i - (i % 3)) + two.attributes.position.getX(i - (i % 3) + 1) + two.attributes.position.getX(i - (i % 3) + 2) < 0 ? [1, 0, 0] : [0, 0, 1])), 3));
	const flag = read(new THREE.Mesh(two, new THREE.MeshStandardMaterial({ vertexColors: true })), { size: 0.08, cap: 6000, mix: 1, seed: 1 });
	let mud = 0;
	for (let i = 0; i < flag.count; i++) if (Math.max(...flag.sizes.subarray(i * 3, i * 3 + 3)) > 1 && Math.min(flag.colors[i * 3], flag.colors[i * 3 + 2]) > 0.02) mud++;
	check(!mud && flag.count > 0, 'mixed: a large cube never lies over two colours');
}

// ---- grey to colour ----------------------------------------------------------------------------
{
	const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: 0xff2200 }));
	ball.updateWorldMatrix(true, true);
	const view = (/** @type {any} */ patch) => {
		const s = core.cleanSettings({ size: 0.1, seconds: 4, ...patch });
		const cloud = read(ball, { size: s.size, cap: s.cubes, mix: s.mix, seed: s.seed, sink: s.takeoverStyle === 'sink in' });
		const group = new THREE.Group();
		const v = voxelView(THREE, group, ball, s, { roughness: 0.6, metalness: 0, shadow: false, ...cloud }, false);
		return { s, plan: core.planOf(s), v, mesh: /** @type {any} */ (group.children[0]) };
	};
	/** colours and matrices of a view at a moment @param {any} x @param {number} built */
	const at = (x, built) => {
		x.v.show(built);
		const m = x.mesh;
		return { c: Array.from(m.instanceColor.array.slice(0, m.count * 3)), m: Array.from(m.instanceMatrix.array.slice(0, m.count * 16)), version: m.instanceColor.version };
	};
	const isGrey = (/** @type {number[]} */ c, /** @type {number} */ i) => near(c[i * 3], c[i * 3 + 2], 1e-3);
	const greys = (/** @type {number[]} */ c) => c.filter((_, i) => i % 3 === 0 && isGrey(c, i / 3)).length;
	const total = (/** @type {number[]} */ c) => c.length / 3;
	const own = view({});
	for (const mix of [0, 1])
		for (const colourMoment of core.MOMENTS) {
			const name = colourMoment + (mix ? ', mixed sizes' : '');
			const x = view({ colour: 'grey to colour', colourMoment, mix });
			const start = at(x, 0.001);
			check(greys(start.c) === total(start.c) && new Set(start.c.map((v) => v.toFixed(3))).size > 5, name + ': starts in several greys');
			const half = at(x, 0.5);
			check(colourMoment === core.MOMENTS[0] ? greys(half.c) > 0 && greys(half.c) < total(half.c) : greys(half.c) === total(half.c), name + ': half way ' + (colourMoment === core.MOMENTS[0] ? 'what landed has colour' : 'it is all grey'));
			const last = at(x, x.plan.ready - 1e-6);
			const plain = at(view({ mix }), x.plan.ready - 1e-6);
			check(last.c.every((v, i) => near(v, plain.c[i], 1e-3)) && last.m.every((v, i) => near(v, plain.m[i], 1e-3)), name + ': just before the real object shows, the picture is the one without grey');
			const first = at(x, x.plan.ready + 1e-6);
			const bare = at(view({ mix }), x.plan.ready + 1e-6);
			check(first.c.every((v, i) => near(v, bare.c[i], 1e-6)) && first.m.every((v, i) => near(v, bare.m[i], 1e-6)), name + ': no jump when it shows');
			const again = at(x, 0.5);
			check(again.c.every((v, i) => v === half.c[i]) && again.m.every((v, i) => v === half.m[i]), name + ': going back shows the same moment again');
			const still = at(x, x.plan.ready + 0.01).version;
			check(at(x, x.plan.ready + 0.02).version === still, name + ': colours that rest are not sent again');
		}
	const wave = view({ colour: 'grey to colour', colourMoment: core.MOMENTS[1] });
	const mid = at(wave, wave.plan.moved + wave.plan.wave * 0.5);
	let low = 0;
	let high = 0;
	for (let i = 0; i < total(mid.c); i++) {
		if (mid.m[i * 16 + 13] < -0.65 && !isGrey(mid.c, i)) low++;
		if (mid.m[i * 16 + 13] > 0.65 && !isGrey(mid.c, i)) high++;
	}
	check(low > 20 && high === 0, 'the wave goes bottom to top (' + low + ' coloured low down, ' + high + ' high up)');
	check(wave.plan.wave > 1.2 / 4 * 0.9 && wave.plan.ready < 1, 'the wave time comes out of the seconds');
	const rest = at(own, 0.2).version;
	check(at(own, 0.6).version === rest, 'own colours are sent once');
	for (const seconds of [0.1, 0.5, 3, 60])
		for (const patch of [{}, { waveTime: 0.8, fade: 5 }, { takeover: 3, fade: 5 }, { fade: 0 }]) {
			const s = core.cleanSettings({ seconds, colour: 'grey to colour', colourMoment: core.MOMENTS[seconds > 1 ? 1 : 0], ...patch });
			const p = core.planOf(s);
			let ok = p.moved > 0 && p.moved < p.ready && p.ready < 1;
			for (const rank of [0, 0.5, 1]) for (const share of [0.05, 0.4, 1]) ok &&= core.colourAt(p.ready, p, rank, share, rank) === 1 && core.colourAt(p.ready - 1e-7, p, rank, share, rank) > 0.999;
			if (!ok) check(false, 'every cube has its colour in time: ' + JSON.stringify({ seconds, ...patch }));
		}
	check(true, 'every cube has its colour before the real object shows, for short and long times');
	// each detail changes something and nothing becomes a broken number
	const base = JSON.stringify(at(view({ motion: 'fly in' }), 0.4).m);
	for (const [key, value, extra] of /** @type {any[]} */ ([['distance', 3, {}], ['turn', 0, {}], ['curve', -2, {}], ['overlap', 0.9, {}], ['uneven', 0.6, {}], ['flying', 0.4, {}], ['kick', 1, {}], ['swirlTurns', 3, { motion: 'swirl' }], ['jump', 3, { motion: 'pile' }]])) {
		const before = extra.motion ? JSON.stringify(at(view(extra), 0.4).m) : base;
		const m = at(view({ ...extra, [key]: value }), 0.4).m;
		const end = view({ ...extra, [key]: value });
		const landed = at(end, end.plan.ready - 1e-6).m;
		const wanted = view(extra);
		const goal = at(wanted, wanted.plan.ready - 1e-6).m;
		check(JSON.stringify(m) !== before && m.every(Number.isFinite) && landed.every((v, i) => near(v, goal[i], 1e-3)), key + ' changes the way, not where it ends');
	}
	// what a frame costs at the limit (this machine, script time only)
	for (const [label, patch] of /** @type {any[]} */ ([
		['own colours', {}],
		['colour as they land', { colour: 'grey to colour', fade: 5 }],
		['the wave, every cube changing', { colour: 'grey to colour', colourMoment: core.MOMENTS[1], fade: 5 }],
		['sinking in', { takeoverStyle: 'sink in' }],
		['the wave, mixed sizes', { colour: 'grey to colour', colourMoment: core.MOMENTS[1], fade: 5, mix: 1, size: 0.02 }]
	])) {
		const x = view({ size: 0.047, cubes: 6000, order: 'random', ...patch });
		for (let i = 0; i < 60; i++) x.v.show(i / 60);
		const span = patch.takeoverStyle ? [x.plan.ready, 1] : patch.colourMoment ? [x.plan.moved, x.plan.ready] : [0.1, 0.8];
		const list = [];
		for (let i = 0; i < 200; i++) {
			const t = performance.now();
			x.v.show(span[0] + ((span[1] - span[0]) * i) / 200);
			list.push(performance.now() - t);
		}
		list.sort((a, b) => a - b);
		console.log('TIME a frame, ' + label + ': ' + list[100].toFixed(2) + ' ms, 95 of 100 under ' + list[190].toFixed(2) + ' ms, ' + x.v.cubes + ' cubes');
	}
}

// ---- sink in -----------------------------------------------------------------------------------
{
	const paint = () => new THREE.MeshStandardMaterial({ color: 0x808080 });
	/** how far outside the real surface a point is, below 0 inside @type {[string, any, number, (p: number[]) => number][]} */
	const boxOut = (/** @type {number[]} */ h) => (/** @type {number[]} */ p) => {
		const q = p.map((v, k) => Math.abs(v) - h[k]);
		return Math.hypot(...q.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...q));
	};
	const s2 = Math.SQRT1_2;
	const shapes = /** @type {[string, any, number, (p: number[]) => number][]} */ ([
		['box', new THREE.Mesh(new THREE.BoxGeometry(2.03, 1.51, 1.07), paint()), 0.08, boxOut([1.015, 0.755, 0.535])],
		['thin wall', new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.04), paint()), 0.08, boxOut([1.5, 1, 0.02])],
		['wall two cells thick', new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.13), paint()), 0.08, boxOut([1.5, 1, 0.065])],
		['flat sheet', new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint()), 0.08, boxOut([1, 1, 0])],
		['sphere', new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), paint()), 0.06, (p) => Math.hypot(...p) - 1],
		['cone', new THREE.Mesh(new THREE.ConeGeometry(1, 1, 128), paint()), 0.06, (p) => {
			const r = Math.hypot(p[0], p[2]);
			const down = -0.5 - p[1];
			const side = (r + p[1] - 0.5) * s2;
			return Math.max(down, side);
		}],
		['inner corner', (() => {
			const g = new THREE.Group();
			g.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 2), paint()), new THREE.Mesh(new THREE.BoxGeometry(0.4, 2, 2), paint()));
			return g;
		})(), 0.07, (p) => Math.min(boxOut([1, 0.2, 1])(p), boxOut([0.2, 1, 1])(p))]
	]);
	for (const [name, shape, size, out] of shapes)
		for (const mix of [0, 1]) {
			shape.updateWorldMatrix(true, true);
			const s = core.cleanSettings({ size, mix, cubes: 6000, seconds: 4, takeoverStyle: 'sink in', takeover: 0.6, seed: 4 });
			const cloud = read(shape, { size, cap: 6000, mix, seed: 4, sink: true });
			const group = new THREE.Group();
			const v = voxelView(THREE, group, shape, s, { roughness: 1, metalness: 0, shadow: false, ...cloud }, false);
			const mesh = /** @type {any} */ (group.children[0]);
			const { ready } = core.planOf(s);
			const at = (/** @type {number} */ settle) => {
				v.show(ready + (1 - ready) * settle);
				return Float64Array.from(mesh.instanceMatrix.array.slice(0, cloud.count * 16));
			};
			const corner = (/** @type {Float64Array} */ m, /** @type {number} */ i, /** @type {number} */ c) => [0, 1, 2].map((k) => m[i * 16 + 12 + k] + ((c >> k) & 1 ? 0.5 : -0.5) * m[i * 16 + k * 5]);
			const locked = at(0);
			let further = -Infinity;
			let grew = -Infinity;
			let rises = -Infinity;
			let last = locked;
			for (let t = 1; t <= 17; t++) {
				const m = at(t / 20);
				for (let i = 0; i < cloud.count; i++) {
					let worst = -Infinity;
					let was = -Infinity;
					for (let c = 0; c < 8; c++) {
						const now = out(corner(m, i, c));
						worst = Math.max(worst, now);
						was = Math.max(was, out(corner(locked, i, c)));
						// a corner that is outside only ever goes in
						if (now > 0.002 * size) rises = Math.max(rises, now - Math.max(0, out(corner(last, i, c))));
					}
					further = Math.max(further, worst - Math.max(0, was));
					for (let k = 0; k < 3; k++) grew = Math.max(grew, m[i * 16 + k * 5] - locked[i * 16 + k * 5]);
				}
				last = m;
			}
			const label = 'sink in, ' + name + (mix ? ', mixed' : '') + ': ';
			check(further < 0.002 * size && rises < 0.02 * size && grew < 1e-6, label + 'no corner is ever further out than when it locked (' + [further, rises].map((v) => (v / size).toFixed(3)).join(' ') + ' cells)');
			let above = -Infinity;
			for (let i = 0; i < cloud.count; i++) for (let c = 0; c < 8; c++) above = Math.max(above, out(corner(last, i, c)));
			check(above < 0.1 * size, label + 'before it shrinks every cube is under the surface (' + (above / size).toFixed(3) + ' cells)');
			if (name === 'box' || name.includes('wall')) {
				// look at the large side straight on: every spot is behind some cube, and the front is nearly level
				const half = name === 'box' ? [1.015, 0.755] : [1.5, 1];
				const front = name === 'box' ? 0.535 : name === 'thin wall' ? 0.02 : 0.065;
				let open = 0;
				let uneven = 0;
				let shots = 0;
				for (const t of [0.05, 0.2, 0.35, 0.5, 0.6]) {
					const m = at(t);
					/** the front face over a spot @param {number} x @param {number} y */
					const over = (x, y) => {
						let z = -Infinity;
						for (let i = 0; i < cloud.count; i++) {
							if (m[i * 16 + 14] < 0 && name === 'box') continue;
							if (Math.abs(x - m[i * 16 + 12]) <= m[i * 16] / 2 + 1e-6 && Math.abs(y - m[i * 16 + 13]) <= m[i * 16 + 5] / 2 + 1e-6) z = Math.max(z, m[i * 16 + 14] + m[i * 16 + 10] / 2);
						}
						return z;
					};
					for (let a = 0; a < 90; a++) {
						const x = (core.hash01(1, a, 0) * 2 - 1) * (half[0] - size * 1.2);
						const y = (core.hash01(1, a, 1) * 2 - 1) * (half[1] - size * 1.2);
						const z = over(x, y);
						const beside = over(x + size, y);
						if (z < front - 0.05 * size) open++;
						if (Math.max(z, beside) > front) uneven = Math.max(uneven, Math.abs(z - beside));
						shots++;
					}
				}
				check(!open, label + 'no gap on the flat side until the wall is through (' + open + ' of ' + shots + ' spots)');
				check(uneven < 0.35 * size, label + 'neighbours go in nearly level (' + (uneven / size).toFixed(2) + ' cells)');
			}
			const x = at(0.4).join();
			at(0.9);
			check(at(0.4).join() === x && Math.max(...at(1).filter((_, i) => i % 16 === 0)) < 1e-9, label + 'the same backwards, and gone at the end');
			v.dispose();
		}
	const flat = read(shapes[0][1], { size: 0.08, cap: 6000, mix: 0, sink: true });
	const ball = read(shapes[4][1], { size: 0.06, cap: 6000, mix: 0, sink: true });
	check(flat.glow.every((/** @type {number} */ v) => near(v, 1, 1e-5)) && Math.max(...ball.glow) > 1.5 && Math.max(...ball.glow) < 1.74, 'sink in: steps on a slope get lighter, flat walls do not');
}

// ---- parts -------------------------------------------------------------------------------------
{
	const leaf = (/** @type {string} */ id, /** @type {number} */ y, s = 1) => ({ id, box: [0, y, 0, s, y + s, s] });
	const plan = core.planParts([{ id: 'g', box: [0, 0, 0, 1, 5, 1], children: [leaf('c', 4), leaf('a', 0), leaf('b', 2)] }]);
	check(plan.map((p) => p.parts[0].id).join() === 'a,b,c', 'parts sort by place, not by list');
	const wide = { id: 'g', box: [0, 0, 0, 1, 900, 1], children: Array.from({ length: 900 }, (_, i) => leaf('p' + i, i)) };
	check(core.planParts([wide], 300).length <= 300, 'more parts than the cap stay together');
}

// ---- two motions ------------------------------------------------------------------------------
{
	const s = core.cleanSettings({ motion: 'swirl', motionTop: 'fly in', changeAt: 0.5, changeSoft: 0.4 });
	const env = { r: 2, tall: 4, unit: 0.1, look: s };
	const at = (/** @type {any} */ set, /** @type {number} */ h, /** @type {number} */ u) => ({ ...core.moveMixed({}, set, core.topShare(set, h, 4), u, u, 0.7, -0.4, h, env, 0.3, 0.6, 0.2, 0.8) });
	const pure = (/** @type {string} */ m, /** @type {number} */ h, /** @type {number} */ u) => ({ ...core.moveUnit({}, m, s.easing, u, u, 0.7, -0.4, h, env, 0.3, 0.6, 0.2, 0.8) });
	const same = (/** @type {any} */ x, /** @type {any} */ y) => JSON.stringify(x) === JSON.stringify(y);
	check(same(at(s, 0.2, 0.4), pure('swirl', 0.2, 0.4)), 'two motions: the bottom has the first one');
	check(same(at(s, 3.8, 0.4), pure('fly in', 3.8, 0.4)), 'two motions: the top has the second one');
	const mid = at(s, 2, 0.4);
	const [m1, m2] = [pure('swirl', 2, 0.4), pure('fly in', 2, 0.4)];
	check(Math.abs(mid.a - (m1.a + m2.a) / 2) < 1e-9 && Math.abs(mid.h - (m1.h + m2.h) / 2) < 1e-9, 'two motions: half way up it is half of each');
	let step = 0;
	for (let h = 0; h < 4; h += 0.01) step = Math.max(step, Math.abs(core.topShare(s, h + 0.01, 4) - core.topShare(s, h, 4)));
	check(step < 0.02, 'two motions: a soft change has no line in it');
	check([0, 1.9, 2, 4].map((h) => core.topShare({ ...s, changeSoft: 0 }, h, 4)).join() === '0,0,1,1', 'two motions: soft change 0 is a hard line');
	check([0, 1, 2, 3, 4].every((h) => same(at(s, h, 1), pure('swirl', h, 1)) && at(s, h, 1).a === 0.7 && at(s, h, 1).h === h), 'two motions: every cube ends exactly at home');
	const old = core.cleanSettings({ motion: 'swirl' });
	check(old.motionTop === 'same' && [0, 2, 4].every((h) => core.topShare(old, h, 4) === 0 && same(at(old, h, 0.4), pure('swirl', h, 0.4))), 'two motions: off by default, nothing changes');
	const f = (/** @type {string} */ k) => core.FIELDS.find((/** @type {any} */ x) => x.key === k);
	check(core.matters(f('curve'), s) && core.matters(f('swirlTurns'), s) && !core.matters(f('jump'), s) && !core.matters(f('changeAt'), old), 'two motions: the details of both are in use');
	check(core.checkRecipe({ recipe: 'build-effects', version: 1, motionTop: 'explode' }).ok === false, 'two motions: an unknown one is refused');
}

// ---- the take over wave and the breath ----------------------------------------------------------
{
	const { sunk, swell, turnOf } = await import('../src/sink.js');
	const before = (/** @type {number} */ settle, /** @type {number} */ rank) => { const u = Math.min(1, Math.max(0, (settle / 0.85 - 0.3 * rank) / 0.7)); return u * u * (3 - 2 * u); };
	let same = true;
	for (let t = 0; t <= 1; t += 0.05) for (const r of [0, 0.3, 1]) same &&= sunk(turnOf(t, r)) === before(t, r);
	check(same, 'take over: the default wave is what it was');
	check([0, 0.3, 0.6, 0.9].every((w) => [0, 0.5, 1].every((r) => turnOf(0, r, w) === 0 && turnOf(0.851, r, w) > 0.99)), 'take over: every cube is in before they vanish, whatever the wave');
	check(turnOf(0.3, 0, 0.8) === 1 && turnOf(0.3, 1, 0.8) === 0, 'take over: a strong wave is done below while it waits above');
	check(swell(0, 0.6) === 0 && Math.abs(swell(0.3, 0.6) - 1) < 1e-9 && swell(0.6, 0.6) === 0 && swell(1, 0.6) === 0, 'breath: out once and back');
	check(sunk(0.3, 0.33) === 0 && sunk(1, 0.33) === 1, 'breath: first out, then in');
	const d = core.cleanSettings({});
	check(d.breath === 0 && d.leaveOrder === 'same' && d.leaveWave === 0.3, 'breath: off by default');
	check(core.checkRecipe({ recipe: 'build-effects', version: 1, breath: 3 }).ok === false, 'breath: a value out of range is refused');
}

// ---- the real module on a fake api -------------------------------------------------------------
const bundle = path.join(HERE, '..', 'module.js');
const mod = (await import(pathToFileURL(bundle).href)).default;
const manifest = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'manifest.json'), 'utf8'));
check(mod.id === manifest.id && mod.version === manifest.version && mod.name === manifest.name && mod.description === manifest.description, 'manifest and module agree');
const row0 = mod.provides.nodes[0];
const def = row0.def;
check(def.doc.length <= 300 && !/[\u2014\u2013]|\p{Extended_Pictographic}/u.test(def.doc + fs.readFileSync(path.join(HERE, '..', 'README.md'), 'utf8')), 'the doc line fits (' + def.doc.length + ' characters), no dashes or emoji in the texts');
{
	const drawn = [...def.controls, ...def.controlsFor({})].map((/** @type {any} */ c) => c.key);
	check(drawn.length === new Set(drawn).size && Object.keys(def.params).every((k) => drawn.includes(k)) && drawn.length === core.FIELDS.length, 'every setting has one row, on the node or in its Properties');
	check(core.FIELDS.every((f) => f.card || typeof row0.dataDocs[f.key] === 'string' || row0.dataDocs[f.key].doc.includes('Takes ')), 'a setting with no row on the node says what it takes');
	check(def.doc.length <= 300 && Object.values(row0.dataDocs).every((/** @type {any} */ d) => (d.doc ?? d).length <= 300), 'every text an assistant reads fits the 300 characters that are passed on');
	check(def.controls.filter((/** @type {any} */ c) => c.kind === 'range').every((/** @type {any} */ c) => c.hardMin <= c.min && c.hardMax >= c.max) && row0.dataDocs.fade.hardMax === 5 && row0.dataDocs.waveOrder.options.length === 6, 'the limits are given beside the ends of the sliders');
	check(!def.validate({ seconds: 5, label: 'x' }, def.params).length && def.validate({ seed: 1.5, speed: 1, overlap: 2 }, def.params).join(' ') === 'seed: given 1.5, allowed is a whole number from 0 to 1000000. "speed" is not a setting. overlap: given 2, allowed is a number from 0 to 1.', 'the check for assistants names every wrong value');
	const fade = def.controlsFor({}).find((/** @type {any} */ c) => c.key === 'fade');
	check(JSON.stringify(fade.write(2)) === '{"fade":2}' && fade.live && fade.value === core.DEFAULTS.fade, 'a Properties row reads and writes its own setting');
}

const warnings = /** @type {any[]} */ ([]);
/** @param {any} [mod2] another person's own copy of the module */
function fakeApp(mod2 = mod) {
	const def = mod2.provides.nodes[0].def;
	const scene = new THREE.Scene();
	const objects = new THREE.Group();
	scene.add(objects);
	/** @type {any} */
	const app = { scene, objects, now: 1000, playing: false, players: [], nodes: [], edges: [], stamps: {}, fired: [], tasks: [], unload: [], change: [], sync: null, store: {}, box: null, round: null, picks: [], action: null, writes: 0 };
	const api = {
		THREE,
		scene: () => scene,
		objectsGroup: () => objects,
		now: () => app.now,
		isPlaying: () => app.playing,
		isVR: () => false,
		players: () => app.players,
		game: { roundCutoff: () => app.round },
		own: (/** @type {any} */ o) => o,
		toast() {},
		storage: { get: (/** @type {string} */ k) => app.store[k], set: (/** @type {string} */ k, /** @type {any} */ v) => (app.store[k] = v) },
		registerFrameTask: (/** @type {any} */ f) => app.tasks.push(f),
		registerToolbox: (/** @type {any} */ b) => ((app.box = b), 'mod-x'),
		registerMenu() {},
		openToolbox() {},
		selectedUuids: () => app.picks,
		registerObjectAction: (/** @type {any} */ a) => (app.action = a),
		onUnload: (/** @type {any} */ f) => app.unload.push(f),
		onSceneClear() {},
		registerStateSync: (/** @type {any} */ s) => (app.sync = s),
		fireNodeTrigger(/** @type {string} */ type, /** @type {any} */ match, /** @type {any} */ opts) {
			for (const n of app.nodes) if (n.type === type && match(n.data, n.id)) app.fired.push({ id: n.id, at: app.now, opts });
		},
		flow: {
			nodes: () => app.nodes.map((/** @type {any} */ n) => ({ ...n })),
			edges: () => app.edges,
			setNodeData(/** @type {string} */ id, /** @type {any} */ patch) {
				const i = app.nodes.findIndex((/** @type {any} */ n) => n.id === id);
				app.nodes[i] = { ...app.nodes[i], data: { ...app.nodes[i].data, ...patch } };
				app.writes++;
				for (const f of [...app.change]) f();
			},
			addNodes({ nodes, edges }) {
				const ids = nodes.map((/** @type {any} */ _, /** @type {number} */ i) => 'new' + (app.nodes.length + i));
				nodes.forEach((/** @type {any} */ n, /** @type {number} */ i) => app.nodes.push({ id: ids[i], type: n.type, graphId: 'scene', data: { ...n.data } }));
				edges.forEach((/** @type {any} */ e) => app.edges.push({ source: ids[e.from], target: ids[e.to], targetHandle: e.handle }));
				for (const f of [...app.change]) f();
				return ids;
			},
			onChange: (/** @type {any} */ f) => (app.change.push(f), () => {}),
			triggerStamp: (/** @type {string} */ id) => (id in app.stamps ? { stamp: app.stamps[id], age: core.secondsSince(app.now, app.stamps[id]) } : null)
		}
	};
	app.effect = (/** @type {string} */ id, /** @type {any} */ data, /** @type {any} */ target, from = 'go') => {
		app.nodes.push({ id, type: 'buildeffect', graphId: 'scene', data: { ...def.params, ...data } }, { id: id + '-sel', type: 'objectselector', graphId: 'scene', data: { selected: target.uuid } });
		app.edges.push({ source: from, target: id, targetHandle: 'trigger' }, { source: id, target: id + '-sel' });
		for (const f of app.change) f();
	};
	/** one app frame: the flow runs the nodes, then the frame tasks */
	app.tick = (/** @type {any} */ inputs = {}) => {
		scene.updateMatrixWorld();
		for (const n of app.nodes) {
			if (n.type !== 'buildeffect') continue;
			const sel = app.nodes.find((/** @type {any} */ x) => x.id === n.id + '-sel');
			const object = sel && objects.getObjectByProperty('uuid', sel.data.selected);
			if (object) def.run(inputs, { ...n.data, ...inputs }, { object, base: {}, time: app.now, id: n.id, graphId: 'scene', trigger: null });
		}
		for (const f of app.tasks) f(app.now);
	};
	/** what a renderer would draw, by calling what a renderer calls */
	app.render = () => {
		scene.updateMatrixWorld();
		const camera = new THREE.PerspectiveCamera();
		scene.onBeforeRender(null, scene, camera, null);
		/** @type {Map<any, number[]>} */
		const drawn = new Map();
		const walk = (/** @type {any} */ o) => {
			if (!o.visible) return;
			if (o.isMesh && o.layers.test(camera.layers)) drawn.set(o, o.matrixWorld.elements.slice());
			o.children.forEach(walk);
		};
		walk(scene);
		scene.onAfterRender(null, scene, camera);
		return drawn;
	};
	app.at = (/** @type {number} */ t, inputs = {}) => {
		app.now = t;
		app.tick(inputs);
		return app.render();
	};
	app.settle = () => {
		for (let i = 0; i < 400 && app.rt().debug().clouds.some((/** @type {any} */ c) => c.busy || !c.count); i++) app.tick();
	};
	mod2.register(api);
	const rt = /** @type {any} */ (globalThis).window.__buildEffects;
	app.rt = () => rt;
	app.api = api;
	return app;
}
/** @type {any} */ (globalThis).window = {};
console.warn = (...a) => void warnings.push(a);
const hash = (/** @type {any} */ o) => {
	o.updateMatrixWorld(true);
	const flags = /** @type {any[]} */ ([]);
	o.traverse((/** @type {any} */ x) => flags.push(x.visible, x.layers.mask, x.matrixWorld.elements.join()));
	return JSON.stringify(o.toJSON()) + flags.join('|');
};
const house = () => {
	const g = new THREE.Group();
	for (let i = 0; i < 4; i++) {
		const b = box([1, 1, 1], new THREE.Color(1, i / 4, 0));
		b.position.set(0, i + 0.5, 0);
		g.add(b);
	}
	g.position.set(3, 0, 2);
	g.rotation.y = 0.4;
	return g;
};
const cubesIn = (/** @type {Map<any, any>} */ drawn) => [...drawn.keys()].filter((o) => o.name.startsWith('build-effects'));

for (const style of core.STYLES) {
	const app = fakeApp();
	const target = house();
	const other = box([1, 1, 1], 0xffffff);
	app.objects.add(target, other);
	app.effect('fx', { style, seconds: 4 }, target);
	app.at(1000);
	if (style === 'voxels') app.settle();
	const before = hash(target);
	const real = (/** @type {Map<any, any>} */ d) => target.children.filter((c) => d.has(c)).length;
	check(real(app.render()) === 4, style + ': before the trigger the object is there');
	app.stamps.go = 1010;
	const start = app.at(1010.02);
	check(real(start) < 4 && start.has(other), style + ': at the start the object is out of the picture, others stay');
	check(hash(target) === before, style + ': between two renders the object is untouched');
	const half = app.at(1012);
	const shown = cubesIn(half)[0];
	if (style === 'voxels') check(real(half) === 0 && shown?.count > 100, 'voxels: half way only cubes are drawn, in one call (' + shown?.count + ')');
	if (style === 'pieces') {
		const moved = target.children.filter((c) => half.has(c) && half.get(c)?.join() !== c.matrixWorld.elements.join()).length;
		check(!shown && moved >= 1 && real(half) < 4, 'pieces: half way some parts are on their way (' + real(half) + ' drawn, ' + moved + ' moving)');
	}
	if (style === 'hologram') check(shown?.count === 8 && real(half) >= 1 && real(half) < 4, 'hologram: half way blocks stand in for the missing parts');
	check(hash(target) === before, style + ': half way it saves as before');
	const matrices = shown ? [...shown.instanceMatrix.array] : [];
	app.at(1013);
	app.at(1012);
	const again = cubesIn(app.render())[0];
	check(!shown || [...again.instanceMatrix.array].every((v, i) => v === matrices[i]), style + ': the same moment gives the same picture');

	// someone who joins now: a fresh module, the same graph and stamp
	const late = fakeApp((await import(pathToFileURL(bundle).href + '?late=' + style)).default);
	const twin = target.clone();
	twin.uuid = target.uuid;
	late.objects.add(twin);
	late.effect('fx', { style, seconds: 4 }, twin);
	late.stamps.go = 1010;
	late.now = 1012;
	late.tick();
	if (style === 'voxels') late.settle();
	const theirs = cubesIn(late.at(1012))[0];
	check(!shown || (theirs?.count === shown.count && [...theirs.instanceMatrix.array].every((v, i) => near(v, matrices[i], 1e-4))), style + ': a late joiner sees the same picture');
	late.unload.forEach((/** @type {any} */ f) => f());

	const end = app.at(1014.01);
	check(real(end) === 4 && !cubesIn(end).length && app.scene.children.every((c) => c.name !== 'build-effects' || !c.children.length), style + ': at the end only the real object is left');
	app.at(1014.2);
	check(app.fired.length === 1 && app.fired[0].opts.replicate === false, style + ': Done fired once, on this device');

	// break apart by a second node, then stop Play
	app.playing = true;
	app.at(1015);
	app.effect('gone', { style, seconds: 2, direction: 'break apart' }, target, 'boom');
	app.stamps.boom = 1016;
	check(real(app.at(1016.01)) === 4 || style !== 'pieces', style + ': breaking starts from the whole object');
	app.at(1017);
	check(real(app.at(1030)) === 0, style + ': broken in Play it stays gone');
	check(hash(target) === before, style + ': gone, and still saved whole');
	app.playing = false;
	check(real(app.at(1030.1)) === 4, style + ': it is back when Play stops');
	app.unload.forEach((/** @type {any} */ f) => f());
	check(app.scene.children.length === 1 && real(app.render()) === 4, style + ': unloading leaves nothing behind');
}

{
	const app = fakeApp();
	const target = house();
	app.objects.add(target);
	app.effect('fx', { seconds: 4 }, target);
	app.at(1000);
	app.settle();
	app.stamps.go = 1000;
	app.at(1002);
	app.edges.push({ source: 'slider', target: 'fx', targetHandle: 'progress' });
	app.change.forEach((/** @type {any} */ f) => f());
	const n = app.fired.length;
	const drawn = app.at(1500, { progress: 0.5 });
	const at = [...cubesIn(drawn)[0].instanceMatrix.array];
	app.at(1600, { progress: 0.8 });
	check([...cubesIn(app.at(1700, { progress: 0.5 }))[0].instanceMatrix.array].every((v, i) => v === at[i]) && app.fired.length === n, 'Progress alone sets the picture, whatever the clock says');
	check(app.at(1700, { progress: 1 }).has(target.children[0]) && !app.at(1700, { progress: 0 }).has(target.children[0]), 'Progress 1 is the real object, 0 is nothing');

	// a render that throws half way
	app.at(1700, { progress: 0.5 });
	app.scene.onBeforeRender(null, app.scene, new THREE.PerspectiveCamera(), null);
	check(target.visible === false, 'premise: a render in progress has the object taken out');
	await Promise.resolve();
	check(target.visible === true && target.children[0].layers.mask === 1, 'a render that throws gives the object back at once');

	// deleting the node in the middle
	app.nodes.length = 0;
	app.edges.length = 0;
	app.change.forEach((/** @type {any} */ f) => f());
	const after = app.at(1701);
	check(after.has(target.children[0]) && !cubesIn(after).length, 'deleting the node in the middle brings the object back');
	app.unload.forEach((/** @type {any} */ f) => f());
}
{
	// another part of the app wraps the same hooks after us
	const app = fakeApp();
	const target = house();
	app.objects.add(target);
	app.effect('fx', { seconds: 4, style: 'pieces' }, target);
	app.stamps.go = 1000;
	app.at(1000.1);
	const inner = app.scene.onBeforeRender;
	let calls = 0;
	app.scene.onBeforeRender = (/** @type {any[]} */ ...a) => (calls++, inner(...a));
	app.unload.forEach((/** @type {any} */ f) => f());
	check(app.render().has(target.children[3]) && calls === 1, 'unloaded under another hook: it only passes on');
}
{
	const app = fakeApp();
	const target = house();
	const lamp = new THREE.PointLight();
	target.children[3].add(lamp);
	app.objects.add(target);
	app.effect('fx', { seconds: 4, style: 'pieces', hideFirst: true }, target);
	app.playing = true;
	const seen = app.at(1000);
	let lit = false;
	app.scene.onBeforeRender(null, app.scene, new THREE.PerspectiveCamera(), null);
	lit = target.visible && target.children[3].visible;
	app.scene.onAfterRender(null, app.scene, null);
	check(!seen.has(target.children[3]) && lit, 'hidden until built: a lamp inside keeps shining');
	app.tick({ trigger: 1 });
	app.now = 1000.5;
	app.tick({ trigger: 1 });
	check(app.sync.getState().edges.fx === 1000 && app.render().size < 4, 'a pulse with no readable moment still starts it, and joiners are told');
	app.unload.forEach((/** @type {any} */ f) => f());
}
// ---- the window, on a page that is just enough of one ------------------------------------------
{
	class El {
		/** @param {string} tag */
		constructor(tag) {
			Object.assign(this, { tag, kids: [], on: {}, attrs: {}, style: {}, dataset: {}, className: '', hidden: false, value: '', checked: false, text: '' });
			this.classList = { toggle: () => {} };
		}
		append(/** @type {any[]} */ ...k) {
			/** @type {any} */ (this).kids.push(...k);
		}
		replaceChildren(/** @type {any[]} */ ...k) {
			/** @type {any} */ (this).kids = k;
		}
		setAttribute(/** @type {string} */ k, /** @type {string} */ v) {
			/** @type {any} */ (this).attrs[k] = v;
		}
		addEventListener(/** @type {string} */ k, /** @type {any} */ f) {
			/** @type {any} */ (this).on[k] = f;
		}
		focus() {}
		select() {}
		set textContent(/** @type {string} */ v) {
			/** @type {any} */ (this).text = v;
		}
		get textContent() {
			return /** @type {any} */ (this).text;
		}
	}
	const g = /** @type {any} */ (globalThis);
	g.document = { createElement: (/** @type {string} */ t) => new El(t), createTextNode: (/** @type {string} */ t) => Object.assign(new El('#'), { text: t }), activeElement: null };
	g.requestAnimationFrame = () => 1;
	g.cancelAnimationFrame = () => {};
	const app = fakeApp();
	const target = house();
	const lone = box([1, 1, 1], 0xffffff);
	app.objects.add(target, lone);
	app.effect('fx', { seconds: 4 }, target);
	app.tick();
	app.settle();
	const host = /** @type {any} */ (new El('div'));
	app.box.onOpen();
	const close = app.box.mount(host);
	const all = (/** @type {any} */ e = host, /** @type {any[]} */ out = []) => (out.push(e), e.kids.forEach((/** @type {any} */ k) => all(k, out)), out);
	const press = (/** @type {string} */ text) => all().find((e) => e.tag === 'button' && e.text === text).on.click();
	const field = (/** @type {string} */ key) => all().find((e) => e.dataset.field === key);
	const inputs = (/** @type {string} */ key) => all(field(key)).filter((e) => e.tag === 'input' || e.tag === 'select');
	const fx = () => app.nodes.find((/** @type {any} */ n) => n.id === 'fx').data;
	const status = () => all().find((e) => e.attrs.role === 'status').text;
	const heads = () => all().filter((e) => e.className === 'tbx-sec-head');

	check(core.FIELDS.every((f) => inputs(f.key).length) && !field('mix').hidden && field('greyFrom').hidden && field('blockColour').hidden && field('swirlTurns').hidden, 'window: every setting has a field, those without use are hidden');
	check(all().filter((e) => ['input', 'select', 'textarea'].includes(e.tag)).every((e) => e.attrs['aria-label'] || all().some((l) => l.tag === 'label' && l.htmlFor && l.htmlFor === e.id)), 'window: every field has a name for a screen reader');
	const [range] = inputs('seconds');
	for (const v of ['5', '6', '7']) {
		range.value = v;
		range.on.input();
	}
	app.tick();
	check(app.writes === 0 && fx().seconds === 4 && app.rt().settings('fx').seconds === 7, 'window: a drag is shown here and sent to nobody');
	range.on.change();
	app.tick();
	check(app.writes === 1 && fx().seconds === 7 && app.rt().settings('fx').seconds === 7, 'window: letting go is one write');
	const [, exact] = inputs('seconds');
	exact.value = '900';
	exact.on.change();
	check(fx().seconds === 60 && exact.value === '60', 'window: a typed number is kept in range');
	const pick = inputs('colour')[0];
	pick.value = 'grey to colour';
	pick.on.change();
	check(!field('greyFrom').hidden && field('waveTime').hidden, 'window: grey to colour brings its fields');
	const moment = all().find((e) => e.attrs['aria-label'] === 'Moment of the effect');
	moment.value = '0.4';
	moment.on.input();
	app.at(1500);
	const one = app.rt().debug();
	const mesh = () => app.scene.getObjectByName('build-effects-cubes');
	const held = Array.from(mesh().instanceMatrix.array.slice(0, 160)).join();
	app.at(1501);
	check(one.cubes > 0 && Array.from(mesh().instanceMatrix.array.slice(0, 160)).join() === held && hash(target).length > 0 && target.visible, 'window: the time bar holds a moment, the object is untouched');
	const code = all().find((e) => e.tag === 'textarea' && e.attrs['aria-label'] === 'Own code');
	press('Use example');
	check(fx().useCode === true && fx().code === code.value && fx().code.includes('out.y'), 'window: an example is put in and used');
	code.value = 'out.y = y + 1;';
	app.api.flow.setNodeData('fx', { seconds: 4 });
	check(code.value === 'out.y = y + 1;' && fx().code !== code.value, 'window: what is being typed stays, and counts only when it is run');
	press('Run this code');
	check(fx().code === 'out.y = y + 1;', 'window: Run this code writes it');
	app.api.flow.setNodeData('fx', { code: '', useCode: false });
	check(code.value === '', 'window: what somebody else writes comes in');
	const text = all().find((e) => e.tag === 'textarea' && e.attrs['aria-label'] === 'Recipe as text');
	const before = JSON.stringify(fx());
	text.value = '{"recipe":"build-effects","version":1,"seconds":99}';
	press('Use this text');
	check(JSON.stringify(fx()) === before && status() === 'seconds: given 99, allowed is a number from 0.1 to 60.', 'window: a bad recipe is refused with its reason, nothing changes');
	text.value = '{"recipe":"build-effects","version":1,"mix":0.5,"motion":"swirl"}';
	const writes = app.writes;
	press('Use this text');
	check(app.writes === writes + 1 && fx().mix === 0.5 && fx().motion === 'swirl' && fx().colour === 'own colours', 'window: a good recipe is taken whole, in one write');
	press('Save');
	check(status().includes('name'), 'window: a preset needs a name');
	all().find((e) => e.attrs['aria-label'] === 'Name of your preset').value = 'Mine';
	press('Save');
	check(app.store.mixes.Mine.mix === 0.5, 'window: your own preset is stored');
	press('Reset all settings');
	check(core.FIELDS.every((f) => fx()[f.key] === f.def), 'window: reset');
	press('Use');
	check(fx().mix === 0.5, 'window: and used again');
	const head = heads().find((e) => e.kids[1].text === 'Cubes');
	head.on.click();
	check(head.attrs['aria-expanded'] === 'false' && app.store.sections.Cubes === false, 'window: a closed section stays closed');
	app.action.open(lone.uuid);
	check(app.nodes.filter((/** @type {any} */ n) => n.type === 'buildeffect').length === 1, 'the object menu opens the window and adds nothing by itself');
	press('Add to the selected object');
	check(app.nodes.filter((/** @type {any} */ n) => n.type === 'buildeffect').length === 2 && app.nodes.at(-1).data.selected === lone.uuid, 'the button adds the effect to that object');
	close();
	app.box.onClose();
	app.at(1600);
	check(app.rt().previewAt('fx') === null && target.visible, 'window: closing lets go of the preview');
	app.unload.forEach((/** @type {any} */ f) => f());
}
{
	// two people, grey to colour with mixed sizes: the same colours at the same moment, and the scene untouched
	const shots = [];
	for (let i = 0; i < 2; i++) {
		const app = fakeApp();
		const target = house();
		target.traverse((/** @type {any} */ o) => (o.uuid = 'same-' + o.id));
		app.objects.add(target);
		app.effect('fx', { seconds: 4, size: 0.08, mix: 1, colour: 'grey to colour', colourMoment: core.MOMENTS[1], seed: 9 }, target);
		app.tick();
		app.settle();
		const was = hash(target);
		app.stamps.go = 1000;
		if (!i) for (let t = 1000; t < 1003; t += 0.1) app.at(t);
		app.at(1003.2);
		const m = app.scene.getObjectByName('build-effects-cubes');
		shots.push(m ? [m.count, Array.from(m.instanceColor.array).join(), Array.from(m.instanceMatrix.array).join()].join() : 'none' + i);
		check(hash(target) === was, 'grey to colour: the object is untouched' + (i ? ', for the other person too' : ''));
		app.unload.forEach((/** @type {any} */ f) => f());
	}
	check(shots[0] === shots[1], 'grey to colour: who watched all of it and who came late see the same colours');
}
// ---- own code ------------------------------------------------------------------------------------
{
	const own = await import('../src/own.js');
	const NAMES = ['mix', 'clamp', 'smooth', 'ease', 'hash'];
	const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
	const HELP = [(a, b, t) => a + (b - a) * t, clamp, (t) => ((t = clamp(t)), t * t * (3 - 2 * t)), (t) => ((t = clamp(t)), t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3), (a, b = 0) => core.hash01(a, b, 0)];
	/** the app's sandbox call as MODULES.md describes it, without the sandbox: these texts are ours */
	const calls = { made: 0, open: 0, runs: 0 };
	const sandbox = {
		async batch(spec) {
			calls.made++;
			calls.open++;
			const ins = Object.keys(spec.input);
			const outs = Object.keys(spec.output);
			const b = { state: 'loading', reason: '', columns: outs, left: 2, dispose() { if (b.state !== 'closed') calls.open--; b.state = 'closed'; } };
			let fn;
			b.run = (/** @type {any} */ params) => {
				if (b.state === 'off' || b.state === 'closed') return null;
				if (b.left-- > 0) return null;
				calls.runs++;
				const res = new Float32Array(spec.items * outs.length);
				try {
					fn ??= new Function('index', 'count', ...ins, ...spec.params, 'out', ...NAMES, spec.code);
					for (let i = 0; i < spec.items; i++) {
						const out = Object.fromEntries(outs.map((o) => [o, typeof spec.output[o] === 'string' ? spec.input[spec.output[o]][i] : spec.output[o]]));
						fn(i, spec.items, ...ins.map((k) => spec.input[k][i]), ...spec.params.map((/** @type {string} */ k) => params[k]), out, ...HELP);
						outs.forEach((o, c) => (res[i * outs.length + c] = out[o]));
					}
				} catch (error) {
					b.state = 'off';
					b.reason = String(/** @type {any} */ (error).message);
					return null;
				}
				b.state = 'ready';
				return res;
			};
			return b;
		}
	};
	const wait = () => new Promise((r) => setTimeout(r, 0));
	const place = (/** @type {any} */ mesh, /** @type {number} */ i) => mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16);
	const start = async (/** @type {any} */ data, /** @type {any} */ box = sandbox) => {
		const app = fakeApp();
		app.api.sandbox = box ? { batch: box.batch } : undefined;
		const h = house();
		app.objects.add(h);
		app.effect('fx', { seconds: 4, size: 0.25, ...data }, h);
		app.tick();
		app.settle();
		for (let i = 0; i < 5; i++) {
			app.tick();
			await wait();
		}
		const at = (/** @type {number} */ p) => {
			app.at(1700, { progress: p });
			app.at(1700, { progress: p });
			return app.scene.getObjectByName('build-effects-cubes');
		};
		for (const n of app.nodes) if (n.id === 'fx') app.edges.push({ source: 'num', target: 'fx', targetHandle: 'progress' });
		for (const f of app.change) f();
		return { app, h, at };
	};
	for (const [name, code] of Object.entries(own.EXAMPLES)) {
		const { app, at } = await start({ code, useCode: true });
		const mid = at(0.4);
		const a = mid?.instanceMatrix.array.slice();
		at(0.7);
		const again = at(0.4)?.instanceMatrix.array.slice();
		check(!!a && a.every((/** @type {number} */ v) => Number.isFinite(v)) && app.rt().ownSays('fx') === '', 'own code: "' + name + '" runs ' + JSON.stringify(app.rt().ownSays('fx')));
		check(String(a) === String(again), 'own code: "' + name + '" gives the same picture for the same moment');
		const x = at(0.905)?.instanceMatrix.array.slice(); // before the next app: the module's node calls the newest one
		const plain = await start({ code: '', useCode: false });
		check(String(plain.at(0.4)?.instanceMatrix.array) !== String(a), 'own code: "' + name + '" is another motion than the set one');
		const y = plain.at(0.905)?.instanceMatrix.array;
		let far = 0;
		for (let i = 0; i < x.length; i++) if (i % 16 > 11 && i % 16 < 15) far = Math.max(far, Math.abs(x[i] - y[i]));
		check(far < 0.02, 'own code: "' + name + '" is home when the real object takes over (' + far.toFixed(4) + ' m)');
	}
	{
		const { at } = await start({ code: 'out.x = x; out.y = y; out.z = z;', useCode: true });
		const x = at(0.3)?.instanceMatrix.array.slice();
		const plain = await start({ code: '', useCode: false, flying: 1 });
		const y = plain.at(0.913)?.instanceMatrix.array.slice();
		check(x.every((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - y[i]) < 1e-4), 'own code: a text that changes nothing leaves every cube at home, straight and full size');
	}
	{
		const { at } = await start({ code: own.EXAMPLES['Drop from the sky'], useCode: true, order: 'bottom up', uneven: 0.5 });
		const mid = at(0.4)?.instanceMatrix.array.slice();
		const home = at(1 - 1e-6)?.instanceMatrix.array ?? (await start({ code: 'out.x = x;', useCode: true })).at(0.3)?.instanceMatrix.array;
		/** @type {Map<string, number[]>} */
		const layers = new Map();
		for (let i = 0; i < mid.length; i += 16) {
			const key = home[i + 13].toFixed(3);
			layers.set(key, [...(layers.get(key) ?? []), mid[i + 13]]);
		}
		const torn = Math.max(...[...layers.values()].map((v) => Math.max(...v) - Math.min(...v)));
		const falls = [...layers].some(([y, v]) => v[0] - Number(y) > 0.5);
		check(layers.size > 1 && layers.size < mid.length / 32 && falls && torn < 1e-3, 'own code: cubes of one layer fall together (' + layers.size + ' layers, ' + torn.toFixed(4) + ' m)');
	}
	{
		// the cubes change while the text runs: it must get the new ones' numbers
		const later = { code: own.EXAMPLES['Drop from the sky'], useCode: true, size: 0.2, mix: 1 };
		const fresh = (await start(later)).at(0.4)?.instanceMatrix.array.slice();
		const { app, at } = await start({ ...later, size: 0.3, mix: 0 });
		const before = at(0.4)?.instanceMatrix.array.slice();
		for (const n of app.nodes) if (n.id === 'fx') n.data = { ...n.data, ...later };
		for (const f of app.change) f();
		// nothing plays, so they are read over several frames: here every look at the clock takes 3 ms
		const real = performance.now;
		let slow = real.call(performance);
		let frames = 0;
		performance.now = () => (slow += 3);
		try {
			do {
				at(0);
				await wait();
			} while (++frames < 4000 && app.rt().debug().clouds.some((/** @type {any} */ c) => c.busy));
		} finally {
			performance.now = real;
		}
		for (let i = 0; i < 5; i++) {
			at(0.4);
			await wait();
		}
		const got = at(0.4)?.instanceMatrix.array;
		check(before.length !== fresh.length && frames > 1 && String(got) === String(fresh), 'own code: other cubes, other numbers (' + frames + ' frames, ' + before.length / 16 + ' -> ' + got.length / 16 + ' cubes)');
	}
	{
		const { at } = await start({ code: 'out.ry = 1.5708;', useCode: true });
		const m = place(at(0.3), 0);
		check(Math.abs(Math.hypot(m[0], m[1], m[2]) - 0.25) < 0.01 && Math.abs(m[0]) < 1e-3 && Math.abs(m[5] - 0.25) < 0.01 && Math.abs(m[2] + 0.25) < 0.01, 'own code: a quarter turn about y turns x to -z ' + [...m].map((v) => v.toFixed(2)));
	}
	for (const [what, code, box, says] of /** @type {any[]} */ ([
		['an error', 'nope();', sandbox, /nope/],
		['an app without the sandbox', 'out.y = y;', null, /cannot run/],
		['a refused call', 'out.y = y;', { batch: async () => { throw new TypeError('sandbox.batch: at most 16 open at once'); } }, /^at most 16/]
	])) {
		const { app, at } = await start({ code, useCode: true }, box);
		const mesh = at(0.4);
		const got = String(mesh?.instanceMatrix.array);
		const seen = mesh?.visible;
		const plain = await start({ code: '', useCode: false });
		check(got === String(plain.at(0.4)?.instanceMatrix.array) && seen && says.test(app.rt().ownSays('fx')), 'own code: ' + what + ' = the set motion, and it says why: ' + app.rt().ownSays('fx'));
	}
	{
		const { app, h, at } = await start({ code: own.EXAMPLES['Wave of colour'], useCode: true, colour: 'grey to colour' });
		const c = at(0.3)?.instanceColor.array.slice();
		check(c && new Set(c).size > 6 && own.givesColour('// out.r\nout.x = 1;') === false, 'own code: its colours win over grey');
		const before = calls.open;
		app.objects.remove(h);
		app.tick();
		check(calls.open === before - 1, 'own code: the object is gone, so is its code');
	}
	const d = core.cleanSettings({ code: 'x'.repeat(4001), useCode: 'yes' });
	check(d.code === '' && d.useCode === false && core.cleanSettings({}).useCode === false, 'own code: off by default, a text that is too long is none');
	const r = core.checkRecipe(core.recipeText({ code: own.EXAMPLES['Ribbon around it'], useCode: true }));
	check(r.ok === true && r.settings.code === own.EXAMPLES['Ribbon around it'], 'own code: it is part of the recipe text');
	check(Object.values(own.EXAMPLES).every((c) => c.length < 1200 && /\/\/ /.test(c)), 'own code: three examples, with comments');
}

check(!warnings.length, 'no warnings' + (warnings.length ? ': ' + warnings[0].join(' ').slice(0, 200) : ''));

{
	// a node saved by 1.0.0, then the same one with the new settings written out: the browser suite's part 15
	const app = fakeApp();
	const target = house();
	app.objects.add(target);
	app.effect('fx', {}, target);
	const old = { style: 'voxels', motion: 'swirl', direction: 'build', order: 'bottom up', seconds: 16, easing: 'smooth', size: 0.15, cubes: 2000, seed: 3, hideFirst: false };
	const put = (/** @type {any} */ data) => {
		const i = app.nodes.findIndex((/** @type {any} */ n) => n.id === 'fx');
		app.nodes[i] = { ...app.nodes[i], data };
		for (const f of app.change) f();
	};
	const picture = () => {
		app.rt().scrub('fx', 0.5);
		for (let i = 0; i < 60; i++) app.at(1000 + i / 60);
		const m = app.scene.getObjectByName('build-effects-cubes');
		return m.count + Array.from(m.instanceMatrix.array).join() + Array.from(m.instanceColor.array).join();
	};
	put(old);
	app.tick();
	app.settle();
	const was = picture();
	put({ ...core.DEFAULTS, ...old });
	check(picture() === was, 'a 1.0.0 node and the same one with the new settings at their defaults: one picture');
	// settings that change while the cubes for the last ones are still being read
	const fine = () => app.scene.getObjectByName('build-effects-cubes').count;
	put({ ...old, size: 0.05 });
	app.at(1010);
	put({ ...old, size: 0.3 });
	for (let i = 0; i < 60; i++) app.at(1010 + i / 60);
	const left = fine();
	put({ ...old, size: 0.31 });
	for (let i = 0; i < 60; i++) app.at(1020 + i / 60);
	put({ ...old, size: 0.3 });
	for (let i = 0; i < 60; i++) app.at(1030 + i / 60);
	check(left === fine() && left < 400, 'settings changed while reading: the last ones win (' + left + ' cubes)');
	app.unload.forEach((/** @type {any} */ f) => f());
}

// ---- how long reading a surface takes (information, not a check) -------------------------------
for (const [label, mesh, opts] of /** @type {any[]} */ ([
	['box, 12 triangles', box([2, 2, 2], 0xffffff), { size: 0.12, cap: 2000 }],
	['sphere, 50k triangles', new THREE.Mesh(new THREE.SphereGeometry(1, 200, 126), new THREE.MeshStandardMaterial()), { size: 0.12, cap: 2000 }],
	['sphere, 500k triangles', new THREE.Mesh(new THREE.SphereGeometry(1, 700, 358), new THREE.MeshStandardMaterial()), { size: 0.12, cap: 2000 }],
	['sphere, 50k triangles, 6000 small cubes', new THREE.Mesh(new THREE.SphereGeometry(1, 200, 126), new THREE.MeshStandardMaterial()), { size: 0.01, cap: 6000 }],
	['sphere, 50k triangles, 6000 small cubes, mixed, sink in', new THREE.Mesh(new THREE.SphereGeometry(1, 200, 126), new THREE.MeshStandardMaterial()), { size: 0.01, cap: 6000, mix: 1, sink: true }],
	['floor 60 x 60 m, 2 triangles', new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial()), { size: 0.05, cap: 2000 }]
])) {
	mesh.updateWorldMatrix(true, true);
	const job = { steps: core.voxelize(trianglesOf(THREE, mesh, new THREE.Matrix4()), opts), done: false, value: /** @type {any} */ (null) };
	const t = performance.now();
	let longest = 0;
	let frames = 0;
	while (!job.done) {
		const s = performance.now();
		core.advance(job, 3, () => performance.now());
		longest = Math.max(longest, performance.now() - s);
		frames++;
	}
	console.log('TIME ' + label + ': ' + (performance.now() - t).toFixed(1) + ' ms in ' + frames + ' frames, longest ' + longest.toFixed(1) + ' ms, ' + job.value.count + ' cubes of ' + job.value.cell.toFixed(3) + ' m, tries ' + job.value.tries);
	check(longest < 40, 'reading "' + label + '" is spread over frames');
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
