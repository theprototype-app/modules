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
	check(core.voxelPhase(1, 3).settle === 1 && core.voxelPhase(0, 3).move === 0 && !core.voxelPhase(0.5, 3).real && core.voxelPhase(0.95, 3).real, 'the real object takes over in the last part');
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

// ---- parts -------------------------------------------------------------------------------------
{
	const leaf = (/** @type {string} */ id, /** @type {number} */ y, s = 1) => ({ id, box: [0, y, 0, s, y + s, s] });
	const plan = core.planParts([{ id: 'g', box: [0, 0, 0, 1, 5, 1], children: [leaf('c', 4), leaf('a', 0), leaf('b', 2)] }]);
	check(plan.map((p) => p.parts[0].id).join() === 'a,b,c', 'parts sort by place, not by list');
	const wide = { id: 'g', box: [0, 0, 0, 1, 900, 1], children: Array.from({ length: 900 }, (_, i) => leaf('p' + i, i)) };
	check(core.planParts([wide], 300).length <= 300, 'more parts than the cap stay together');
}

// ---- the real module on a fake api -------------------------------------------------------------
const bundle = path.join(HERE, '..', 'module.js');
const mod = (await import(pathToFileURL(bundle).href)).default;
const manifest = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'manifest.json'), 'utf8'));
check(mod.id === manifest.id && mod.version === manifest.version && mod.name === manifest.name && mod.description === manifest.description, 'manifest and module agree');
const def = mod.provides.nodes[0].def;
check(def.doc.length <= 300 && !/[\u2014\u2013]|\p{Extended_Pictographic}/u.test(def.doc + fs.readFileSync(path.join(HERE, '..', 'README.md'), 'utf8')), 'the doc line fits (' + def.doc.length + ' characters), no dashes or emoji in the texts');
check(def.controls.every((/** @type {any} */ c) => c.key in def.params) && Object.keys(def.params).length === def.controls.length, 'every setting has a control');

const warnings = /** @type {any[]} */ ([]);
/** @param {any} [mod2] another person's own copy of the module */
function fakeApp(mod2 = mod) {
	const def = mod2.provides.nodes[0].def;
	const scene = new THREE.Scene();
	const objects = new THREE.Group();
	scene.add(objects);
	/** @type {any} */
	const app = { scene, objects, now: 1000, playing: false, players: [], nodes: [], edges: [], stamps: {}, fired: [], tasks: [], unload: [], change: [], sync: null, store: {}, box: null, round: null };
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
		onUnload: (/** @type {any} */ f) => app.unload.push(f),
		onSceneClear() {},
		registerStateSync: (/** @type {any} */ s) => (app.sync = s),
		fireNodeTrigger(/** @type {string} */ type, /** @type {any} */ match, /** @type {any} */ opts) {
			for (const n of app.nodes) if (n.type === type && match(n.data, n.id)) app.fired.push({ id: n.id, at: app.now, opts });
		},
		flow: {
			nodes: () => app.nodes.map((/** @type {any} */ n) => ({ ...n })),
			edges: () => app.edges,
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
check(!warnings.length, 'no warnings' + (warnings.length ? ': ' + warnings[0].join(' ').slice(0, 200) : ''));

// ---- how long reading a surface takes (information, not a check) -------------------------------
for (const [label, mesh, opts] of /** @type {any[]} */ ([
	['box, 12 triangles', box([2, 2, 2], 0xffffff), { size: 0.12, cap: 2000 }],
	['sphere, 50k triangles', new THREE.Mesh(new THREE.SphereGeometry(1, 200, 126), new THREE.MeshStandardMaterial()), { size: 0.12, cap: 2000 }],
	['sphere, 500k triangles', new THREE.Mesh(new THREE.SphereGeometry(1, 700, 358), new THREE.MeshStandardMaterial()), { size: 0.12, cap: 2000 }],
	['sphere, 50k triangles, 6000 small cubes', new THREE.Mesh(new THREE.SphereGeometry(1, 200, 126), new THREE.MeshStandardMaterial()), { size: 0.01, cap: 6000 }],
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
