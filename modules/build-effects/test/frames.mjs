// The picture of version 1.0.0, as numbers: `frames(...)` draws a few moments of every motion with the
// settings a 1.0.0 node holds. test/frames-1.0.0.json was written by the 1.0.0 code itself
// (node modules/build-effects/test/frames.mjs --write, on that commit); run.mjs compares today's code with it.

import fs from 'node:fs';
import * as THREE from 'three';
import * as core from '../src/core.js';
import { VIEWS } from '../src/views.js';
import { trianglesOf } from '../src/surface.js';

const FILE = new URL('./frames-1.0.0.json', import.meta.url);
const OLD = { style: 'voxels', motion: 'fly in', direction: 'build', order: 'bottom up', seconds: 3, easing: 'soft landing', size: 0.3, cubes: 400, seed: 5, hideFirst: false };

function object() {
	const g = new THREE.Group();
	for (let i = 0; i < 4; i++) {
		const m = new THREE.Mesh(i % 2 ? new THREE.SphereGeometry(0.5, 12, 8) : new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color(1, i / 4, 0.2) }));
		m.position.set(i * 0.4, i + 0.5, 0);
		g.add(m);
	}
	g.position.set(3, 0, 2);
	g.rotation.y = 0.4;
	g.updateMatrixWorld(true);
	return g;
}
const round = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4 + 0;

/** @param {any} [extra] settings on top of the old ones @returns {Record<string, number[]>} */
export function frames(extra = {}) {
	/** @type {Record<string, number[]>} */
	const out = {};
	const cases = [];
	for (const motion of core.MOTIONS) for (const style of ['voxels', 'pieces']) cases.push({ ...OLD, style, motion });
	for (const order of core.ORDERS) cases.push({ ...OLD, order, easing: 'bounce' });
	for (const easing of core.EASINGS) cases.push({ ...OLD, easing, motion: 'swirl', order: 'random' });
	cases.push({ ...OLD, style: 'hologram' });
	for (const data of cases) {
		const s = core.cleanSettings({ ...data, ...extra });
		const g = object();
		const src = trianglesOf(THREE, g, new THREE.Matrix4().compose(g.position, g.quaternion, new THREE.Vector3(1, 1, 1)).invert());
		const job = { steps: core.voxelize(src, { size: s.size, cap: s.cubes }), done: false, value: /** @type {any} */ (null) };
		core.advance(job, Infinity, () => 0);
		const view = VIEWS[s.style](THREE, new THREE.Group(), g, s, { ...job.value, roughness: 1, metalness: 0, shadow: false }, false);
		const parent = new THREE.Group();
		view.dispose();
		const live = VIEWS[s.style](THREE, parent, g, s, { ...job.value, roughness: 1, metalness: 0, shadow: false }, false);
		for (const built of [0.15, 0.5, 0.85, 0.96]) {
			const look = live.show(built);
			const mesh = /** @type {any} */ (parent.children[0]);
			const all = mesh ? [...mesh.instanceMatrix.array, ...mesh.instanceColor.array] : look.poses.flatMap((/** @type {any} */ p) => (p.matrix ? [...p.matrix] : [0]));
			const step = Math.max(1, Math.floor(all.length / 60));
			const picked = all.filter((_, i) => i % step === 0).map(round);
			out[[s.style, s.motion, s.order, s.easing, built].join('|')] = [all.length, look.poses.length, look.roots.length, round(all.reduce((a, b) => a + b, 0) / 10), ...picked];
		}
		live.dispose();
	}
	return out;
}
export const reference = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));

if (process.argv.includes('--write')) {
	const f = frames();
	fs.writeFileSync(FILE, '{\n' + Object.entries(f).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n');
	console.log(Object.keys(f).length + ' frames written');
}
