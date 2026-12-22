// What an effect draws: a cloud of cubes, the real parts on their way, or blue blocks.
// Every view answers one question, `show(built)`: the picture at 0 (nothing) .. 1 (the real object).

import * as core from './core.js';
import { ROW, givesColour, ownShare, putOwn, withOwn } from './own.js';
import { sunk, vanish, swell, turnOf } from './sink.js';
import { drawablesOf, hasLight } from './surface.js';
import { isDrawable } from './stage.js';

/** The object's place and turn, without its scale. @param {any} THREE @param {any} object @param {any} out Matrix4 */
export function frameMatrix(THREE, object, out) {
	const p = new THREE.Vector3();
	const q = new THREE.Quaternion();
	object.matrixWorld.decompose(p, q, new THREE.Vector3());
	return out.compose(p, q, new THREE.Vector3(1, 1, 1));
}

/** world up as the object's frame sees it, to a hundredth @param {any} THREE @param {any} frame */
export function localUp(THREE, frame) {
	const e = frame.elements;
	const up = new THREE.Vector3(e[1], e[5], e[9]);
	for (const k of ['x', 'y', 'z']) up[k] = Math.round(up[k] * 100) / 100;
	return up.normalize().toArray();
}

/** nothing of the object is drawn @param {any} object */
export function hideAll(object) {
	const draws = drawablesOf(object);
	return { poses: draws.map((o) => ({ object: o, matrix: null })), roots: hasLight(object) ? [] : [object] };
}
const NOTHING = { poses: [], roots: [] };

/**
 * @param {any} THREE @param {any} parent the module's own group @param {any} object
 * @param {any} s settings @param {import('./core.js').Cubes & {roughness: number, metalness: number, shadow: boolean}} cloud
 * @param {boolean} calm
 */
export function voxelView(THREE, parent, object, s, cloud, calm, own = null) {
	s = withOwn(s);
	const frame = frameMatrix(THREE, object, new THREE.Matrix4());
	const n = cloud.count;
	const plan = core.layOut(cloud.centers, n, localUp(THREE, frame), cloud.cell);
	const { a, b, h, env, A, B, U, origin } = plan;
	const layered = s.motion === 'layers' && s.order !== 'random';
	const ranks = core.ranksOf(s.order, plan, s.seed, layered ? 0 : s.uneven);
	const steps = core.planOf(s);
	const waveRanks = steps.wave ? core.ranksOf(s.waveOrder, plan, s.seed, 0.06) : ranks;
	const { sizes } = cloud;
	/** the cube's height, for one that starts on the ground */
	const tall = [0, 1, 2].reduce((best, k) => (Math.abs(U[k]) > Math.abs(U[best]) ? k : best), 0);
	env.look = s;
	const tops = Float32Array.from({ length: n }, (_, i) => core.topShare(s, h[i], env.tall));
	const rnd = new Float32Array(n * 4);
	const axes = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) {
		for (let k = 0; k < 4; k++) rnd[i * 4 + k] = core.hash01(s.seed, i, k);
		const z = core.hash01(s.seed, i, 5) * 2 - 1;
		const t = core.hash01(s.seed, i, 6) * Math.PI * 2;
		const w = Math.sqrt(1 - z * z);
		axes.set([w * Math.cos(t), z, w * Math.sin(t)], i * 3);
	}

	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const material = new THREE.MeshStandardMaterial({ roughness: cloud.roughness, metalness: cloud.metalness, transparent: calm });
	const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n));
	mesh.name = 'build-effects-cubes';
	mesh.matrixAutoUpdate = false;
	mesh.frustumCulled = false;
	mesh.castShadow = cloud.shadow && !calm;
	mesh.receiveShadow = true;
	mesh.raycast = () => {};
	const color = new THREE.Color();
	for (let i = 0; i < n; i++) {
		const k = 0.93 + 0.14 * core.hash01(s.seed, i, 7);
		mesh.setColorAt(i, color.setRGB(cloud.colors[i * 3] * k, cloud.colors[i * 3 + 1] * k, cloud.colors[i * 3 + 2] * k));
	}
	// grey to colour: both ends per cube, and how far each one was drawn last
	const sinks = !calm && s.takeoverStyle === 'sink in' && cloud.sink ? cloud.sink : null;
	// they go in from one side to the other, never at random: a lone cube on the outline would be a crumb
	const turns = sinks ? core.ranksOf(s.leaveOrder !== 'same' ? s.leaveOrder : s.order === 'random' ? 'bottom up' : s.order, plan, s.seed, 0) : null;
	// a breath: out along the way it will sink in, by up to a twelfth of its radius, then in
	const breath = sinks ? s.breath : 0;
	const wait = breath ? s.breathLength * 0.55 : 0;
	const waved = breath > 0 || s.leaveWave !== 0.3 || s.leaveOrder !== 'same';
	const plainColour = (steps.grey || sinks || (own && givesColour(s.code))) && n ? Float32Array.from(mesh.instanceColor.array) : null;
	const grey = steps.grey && plainColour ? new Float32Array(n * 3) : null;
	const tinted = plainColour ? new Float64Array(n).fill(1) : null;
	if (plainColour) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
	if (plainColour && grey) {
		const dark = new THREE.Color(s.greyFrom);
		const light = new THREE.Color(s.greyTo);
		// even steps for the eye, so mixed before they are made linear
		dark.convertLinearToSRGB();
		light.convertLinearToSRGB();
		for (let i = 0; i < n; i++) color.copy(dark).lerp(light, core.hash01(s.seed, i, 10)).convertSRGBToLinear().toArray(grey, i * 3);
	}
	mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	mesh.visible = false;
	parent.add(mesh);
	const share = core.shareOf(s, core.cubeShare(s.order));
	const o = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
	let drawnAt = -1;

	const paints = !!own && givesColour(s.code);
	/** the own code's answer for this moment, null = the motion that is set @type {Float32Array | null} */
	let rows = null;

	/** @param {number} built */
	function place(built) {
		const phase = core.voxelPhase(built, s);
		const m = mesh.instanceMatrix.array;
		if (rows) {
			const k = ownShare(phase.move);
			for (let i = 0; i < n; i++) putOwn(m, i * 16, rows, i * ROW, k, plan, i, cloud.cell * (sizes ? sizes[i * 3] : 1), cloud.cell * (sizes ? sizes[i * 3 + 1] : 1), cloud.cell * (sizes ? sizes[i * 3 + 2] : 1));
			mesh.instanceMatrix.needsUpdate = true;
			return;
		}
		for (let i = 0; i < n; i++) {
			const u = calm ? 1 : core.unitProgress(phase.move, ranks[i], share);
			if (sizes) env.half = (cloud.cell * sizes[i * 3 + tall]) / 2;
			core.moveMixed(o, s, tops[i], u, phase.move, a[i], b[i], h[i], env, rnd[i * 4], rnd[i * 4 + 1], rnd[i * 4 + 2], rnd[i * 4 + 3]);
			let size = o.s;
			if (phase.settle > 0 && !calm && !sinks) size *= core.settleSize(phase.settle, rnd[i * 4]);
			size *= cloud.cell * (u < 1 ? s.flying : 1);
			let x = origin[0] + A[0] * o.a + B[0] * o.b + U[0] * o.h;
			let y = origin[1] + A[1] * o.a + B[1] * o.b + U[1] * o.h;
			let z = origin[2] + A[2] * o.a + B[2] * o.b + U[2] * o.h;
			const at = i * 16;
			let sx = sizes ? size * sizes[i * 3] : size;
			let sy = sizes ? size * sizes[i * 3 + 1] : size;
			let sz = sizes ? size * sizes[i * 3 + 2] : size;
			if (sinks && turns && phase.settle > 0) {
				const turn = turnOf(phase.settle, turns[i], s.leaveWave);
				const k = sunk(turn, wait);
				const left = vanish(phase.settle);
				const j = i * 6;
				const out = breath ? breath * swell(turn, s.breathLength) : 0;
				if (out > 0) {
					const way = Math.hypot(sinks[j], sinks[j + 1], sinks[j + 2]);
					// each a little differently, so no two faces lie in one plane
					const by = way > 1e-9 ? (-out * env.r * 0.08 * (0.95 + 0.1 * rnd[i * 4])) / way : 0;
					x += by * sinks[j];
					y += by * sinks[j + 1];
					z += by * sinks[j + 2];
					const more = 1 + out * 0.3;
					sx *= more;
					sy *= more;
					sz *= more;
				}
				x += k * sinks[j];
				y += k * sinks[j + 1];
				z += k * sinks[j + 2];
				sx = (sx - k * sinks[j + 3]) * left;
				sy = (sy - k * sinks[j + 4]) * left;
				sz = (sz - k * sinks[j + 5]) * left;
			}
			if (o.angle) {
				const ax = axes[i * 3];
				const ay = axes[i * 3 + 1];
				const az = axes[i * 3 + 2];
				const c = Math.cos(o.angle);
				const sn = Math.sin(o.angle);
				const t = 1 - c;
				m[at] = (t * ax * ax + c) * sx;
				m[at + 1] = (t * ax * ay + sn * az) * sx;
				m[at + 2] = (t * ax * az - sn * ay) * sx;
				m[at + 4] = (t * ax * ay - sn * az) * sy;
				m[at + 5] = (t * ay * ay + c) * sy;
				m[at + 6] = (t * ay * az + sn * ax) * sy;
				m[at + 8] = (t * ax * az + sn * ay) * sz;
				m[at + 9] = (t * ay * az - sn * ax) * sz;
				m[at + 10] = (t * az * az + c) * sz;
			} else {
				m[at] = sx;
				m[at + 5] = sy;
				m[at + 10] = sz;
				m[at + 1] = m[at + 2] = m[at + 4] = m[at + 6] = m[at + 8] = m[at + 9] = 0;
			}
			m[at + 3] = m[at + 7] = m[at + 11] = 0;
			m[at + 12] = x;
			m[at + 13] = y;
			m[at + 14] = z;
			m[at + 15] = 1;
		}
		mesh.instanceMatrix.needsUpdate = true;
	}
	/** only cubes whose colour moved are written, and nothing is sent when none did @param {number} built */
	function tint(built) {
		if (!plainColour || !tinted) return;
		const { settle } = core.voxelPhase(built, s);
		// the sinking ones lose their own shade, and steps get as light as the slope they stand for
		const all = sinks && cloud.glow ? Math.min(1, settle / 0.5) : 0;
		const c = mesh.instanceColor.array;
		if (rows && paints) {
			const k = ownShare(core.voxelPhase(built, s).move);
			for (let i = 0; i < n; i++) {
				tinted[i] = NaN; // written by the text: anything else is a change
				for (let e = 0; e < 3; e++) c[i * 3 + e] = plainColour[i * 3 + e] + (core.clamp01(rows[i * ROW + 7 + e]) - plainColour[i * 3 + e]) * k;
			}
			mesh.instanceColor.needsUpdate = true;
			return;
		}
		let changed = false;
		for (let i = 0; i < n; i++) {
			const even = sinks && turns && waved && cloud.glow && settle > 0 ? Math.min(1, turnOf(settle, turns[i], s.leaveWave) / 0.5) : all;
			const k = even ? 1 + even : core.colourAt(built, steps, ranks[i], share, waveRanks[i]);
			if (k === tinted[i]) continue;
			tinted[i] = k;
			changed = true;
			for (let j = i * 3; j < i * 3 + 3; j++) c[j] = k === 1 || (!grey && !even) ? plainColour[j] : even && cloud.glow ? plainColour[j] + (cloud.colors[j] * cloud.glow[i] - plainColour[j]) * even : grey[j] + (plainColour[j] - grey[j]) * k;
		}
		if (changed) mesh.instanceColor.needsUpdate = true;
	}

	return {
		cubes: n,
		calls: 1,
		show(/** @type {number} */ built) {
			const phase = core.voxelPhase(built, s);
			// nothing to make cubes of (a line, a sprite): it is simply there from half way
			if (!n) return built >= 0.5 ? NOTHING : hideAll(object);
			// once they are on the real object the text has nothing more to say
			const now = own && !calm && !phase.real ? own.rows(phase.move) : null;
			if (!!now !== !!rows) drawnAt = -1;
			rows = now;
			mesh.visible = !(own?.waiting && !calm && !phase.real && !rows);
			frameMatrix(THREE, object, mesh.matrix);
			mesh.matrixWorldNeedsUpdate = true;
			if (calm) {
				if (drawnAt < 0) place(0);
				material.opacity = phase.real ? 1 - phase.settle : phase.move;
			} else if (drawnAt !== built) place(built);
			if (drawnAt !== built) tint(built);
			drawnAt = built;
			return phase.real ? NOTHING : hideAll(object);
		},
		dispose() {
			parent.remove(mesh);
			mesh.dispose();
			geometry.dispose();
			material.dispose();
		}
	};
}

/** The object as a tree of parts with boxes in its frame. @param {any} THREE @param {any} object @param {any} toLocal @returns {import('./core.js').PartNode[]} */
export function partTree(THREE, object, toLocal) {
	const m = new THREE.Matrix4();
	const v = new THREE.Vector3();
	/** @param {any} o @returns {number[] | null} */
	const ownBox = (o) => {
		const g = o.geometry;
		if (!g?.attributes?.position) return null;
		let box = o.boundingBox ?? null; // an instanced or bent mesh knows its own
		if (!box && (o.isInstancedMesh || o.isSkinnedMesh)) {
			o.computeBoundingBox();
			box = o.boundingBox;
		}
		if (!box) {
			if (!g.boundingBox) g.computeBoundingBox();
			box = g.boundingBox;
		}
		if (!box || !Number.isFinite(box.min.x)) return null;
		m.multiplyMatrices(toLocal, o.matrixWorld);
		const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
		for (let i = 0; i < 8; i++) {
			v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(m);
			[v.x, v.y, v.z].forEach((c, k) => {
				out[k] = Math.min(out[k], c);
				out[k + 3] = Math.max(out[k + 3], c);
			});
		}
		return out;
	};
	/** @param {any} o @returns {import('./core.js').PartNode | null} */
	const walk = (o) => {
		if (!o.visible) return null;
		const kids = /** @type {import('./core.js').PartNode[]} */ (o.children.map(walk).filter(Boolean));
		const box = isDrawable(o) ? ownBox(o) : null;
		if (box) kids.unshift({ id: o.uuid, box, ref: o });
		if (!kids.length) return null;
		if (kids.length === 1) return kids[0];
		return { id: o.uuid, box: core.unionBox(kids.map((k) => k.box)), children: kids };
	};
	const tree = walk(object);
	return tree ? [tree] : [];
}
/** @param {import('./core.js').PartNode} node @param {any[]} out */
function refsOf(node, out) {
	if (node.children) for (const kid of node.children) refsOf(kid, out);
	else out.push(node.ref);
	return out;
}

/** The parts with their order and room, shared by the two part styles. @param {any} THREE @param {any} object @param {any} s */
function partPlan(THREE, object, s) {
	const frame = frameMatrix(THREE, object, new THREE.Matrix4());
	const parts = core.planParts(partTree(THREE, object, frame.clone().invert()));
	const centers = new Float32Array(parts.length * 3);
	let unit = 0;
	parts.forEach(({ box }, i) => {
		for (let k = 0; k < 3; k++) centers[i * 3 + k] = (box[k] + box[k + 3]) / 2;
		unit += Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / parts.length;
	});
	const plan = core.layOut(centers, parts.length, localUp(THREE, frame), Math.max(0.01, unit));
	return {
		parts: parts.map((p) => ({ box: p.box, refs: p.parts.flatMap((n) => refsOf(n, [])) })),
		plan,
		ranks: core.evenRanks(core.ranksOf(s.order, plan, s.seed, 0)),
		share: core.shareOf(s, core.partShare(s.order, parts.length))
	};
}

/** @param {any} THREE @param {any} _parent @param {any} object @param {any} s @param {any} _cloud @param {boolean} calm */
export function pieceView(THREE, _parent, object, s, _cloud, calm) {
	const { parts, plan, ranks, share } = partPlan(THREE, object, s);
	const { a, b, h, env, A, B, U, origin } = plan;
	env.look = s;
	const frame = new THREE.Matrix4();
	const back = new THREE.Matrix4();
	const move = new THREE.Matrix4();
	const from = new THREE.Matrix4();
	const quat = new THREE.Quaternion();
	const axis = new THREE.Vector3();
	const pos = new THREE.Vector3();
	const size = new THREE.Vector3();
	const o = { a: 0, b: 0, h: 0, angle: 0, s: 1 };
	return {
		cubes: 0,
		calls: 0,
		show(/** @type {number} */ built) {
			frameMatrix(THREE, object, frame);
			back.copy(frame).invert();
			/** @type {import('./stage.js').Pose[]} */
			const poses = [];
			for (let i = 0; i < parts.length; i++) {
				const u = core.unitProgress(built, ranks[i], share);
				if (u >= 1) continue;
				const r = [0, 1, 2, 3].map((k) => core.hash01(s.seed, i, k));
				core.moveMixed(o, s, core.topShare(s, h[i], env.tall), u, built, a[i], b[i], h[i], env, r[0], r[1], r[2], r[3]);
				const gone = calm ? u < 0.5 : o.s < 0.002;
				if (calm && !gone) continue;
				if (!gone) {
					// about the part's own middle, in the object's frame
					const cx = origin[0] + A[0] * a[i] + B[0] * b[i] + U[0] * h[i];
					const cy = origin[1] + A[1] * a[i] + B[1] * b[i] + U[1] * h[i];
					const cz = origin[2] + A[2] * a[i] + B[2] * b[i] + U[2] * h[i];
					// parts are big: they tip a little, they do not tumble
					quat.setFromAxisAngle(axis.set(r[0] - 0.5, r[1] - 0.5, r[2] - 0.5).normalize(), o.angle * 0.35);
					pos.set(origin[0] + A[0] * o.a + B[0] * o.b + U[0] * o.h, origin[1] + A[1] * o.a + B[1] * o.b + U[1] * o.h, origin[2] + A[2] * o.a + B[2] * o.b + U[2] * o.h);
					move.compose(pos, quat, size.setScalar(o.s)).multiply(from.makeTranslation(-cx, -cy, -cz));
					move.premultiply(frame).multiply(back);
				}
				for (const object3d of parts[i].refs)
					poses.push({ object: object3d, matrix: gone ? null : Float64Array.from(from.multiplyMatrices(move, object3d.matrixWorld).elements) });
			}
			return { poses, roots: [] };
		},
		dispose() {}
	};
}

/** a block's look: a bright edge, a faint grid inside @param {any} THREE */
function blockTexture(THREE) {
	const n = 64;
	const data = new Uint8Array(n * n * 4);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			const edge = Math.min(x, y, n - 1 - x, n - 1 - y);
			const line = edge < 2 ? 1 : edge < 5 ? 0.45 : x % 16 === 0 || y % 16 === 0 ? 0.3 : 0.16;
			data.set([255, 255, 255, Math.round(line * 255)], (y * n + x) * 4);
		}
	const texture = new THREE.DataTexture(data, n, n);
	texture.magFilter = THREE.LinearFilter;
	texture.minFilter = THREE.LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.needsUpdate = true;
	return texture;
}

/** @param {any} THREE @param {any} parent @param {any} object @param {any} s */
export function hologramView(THREE, parent, object, s) {
	const { parts, plan, ranks, share } = partPlan(THREE, object, s);
	const { U } = plan;
	const n = parts.length;
	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const texture = blockTexture(THREE);
	const material = new THREE.MeshBasicMaterial({ color: 0xffffff, map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
	const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n * 2));
	mesh.name = 'build-effects-blocks';
	mesh.matrixAutoUpdate = false;
	mesh.frustumCulled = false;
	mesh.raycast = () => {};
	mesh.renderOrder = 5;
	const shell = new THREE.Color(s.blockColour);
	const fill = new THREE.Color(s.fillColour);
	for (let i = 0; i < n; i++) {
		mesh.setColorAt(i * 2, shell);
		mesh.setColorAt(i * 2 + 1, fill);
	}
	parent.add(mesh);
	// blocks stand upright: along the axis of the object's frame nearest to world up
	const up = [0, 1, 2].reduce((best, k) => (Math.abs(U[k]) > Math.abs(U[best]) ? k : best), 0);
	const sign = U[up] < 0 ? -1 : 1;
	const m = new THREE.Matrix4();
	/** a slab of the part's box between two heights 0..1 @param {number} at @param {number[]} box @param {number} lo @param {number} hi @param {number} pad */
	const slab = (at, box, lo, hi, pad) => {
		const size = [0, 1, 2].map((k) => Math.max(0.004, box[k + 3] - box[k]) + pad);
		const mid = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2);
		mid[up] += sign * size[up] * ((lo + hi) / 2 - 0.5);
		size[up] *= hi - lo;
		if (hi - lo < 1e-4) size.fill(0);
		m.makeScale(size[0], size[1], size[2]).setPosition(mid[0], mid[1], mid[2]);
		mesh.setMatrixAt(at, m);
	};
	return {
		cubes: 0,
		calls: 1,
		show(/** @type {number} */ built) {
			frameMatrix(THREE, object, mesh.matrix);
			mesh.matrixWorldNeedsUpdate = true;
			/** @type {import('./stage.js').Pose[]} */
			const poses = [];
			for (let i = 0; i < n; i++) {
				const u = core.unitProgress(built, ranks[i], share);
				const { box, refs } = parts[i];
				const pad = 0.01 + 0.01 * core.hash01(s.seed, i, 0);
				// the outline draws itself upwards, fills, and drains off the finished part
				const drawn = core.clamp01(u / 0.2);
				const full = core.clamp01(core.ease(s.easing === 'bounce' || s.easing === 'snap' ? 'smooth' : s.easing, core.clamp01((u - 0.15) / 0.6)));
				const gone = core.clamp01((u - 0.78) / 0.22);
				slab(i * 2, box, 0, drawn * (1 - gone), pad);
				slab(i * 2 + 1, box, 0, full * (1 - gone), pad * 0.4);
				if (u < 0.78) for (const object3d of refs) poses.push({ object: object3d, matrix: null });
			}
			mesh.instanceMatrix.needsUpdate = true;
			return { poses, roots: [] };
		},
		dispose() {
			parent.remove(mesh);
			mesh.dispose();
			geometry.dispose();
			material.dispose();
			texture.dispose();
		}
	};
}

/** @type {Record<string, Function>} */
export const VIEWS = { voxels: voxelView, pieces: pieceView, hologram: hologramView };
