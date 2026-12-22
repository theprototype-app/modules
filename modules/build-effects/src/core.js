// Build effects, the pure half: settings, time, order, motion, and turning triangles into cubes.
// No three, no DOM, no clock, no Math.random: the same numbers in give the same picture out, on every
// device and for every frame of an exported video.

export const STYLES = ['voxels', 'pieces', 'hologram'];
export const MOTIONS = ['fly in', 'rain down', 'rise', 'swirl', 'layers', 'pile', 'grow'];
export const DIRECTIONS = ['build', 'break apart'];
export const ORDERS = ['bottom up', 'top down', 'from the middle', 'left to right', 'random', 'all at once'];
export const EASINGS = ['soft landing', 'smooth', 'snap', 'bounce', 'even'];

/** the node's settings and their defaults (a saved mix is these keys) */
export const DEFAULTS = {
	style: 'voxels',
	motion: 'fly in',
	direction: 'build',
	order: 'bottom up',
	seconds: 3,
	easing: 'soft landing',
	size: 0.12,
	cubes: 2000,
	seed: 1,
	hideFirst: false
};

/** cubes one object may use, whatever the node says */
export const HARD_CAP = 6000;
/** the same on a phone or a headset */
export const SMALL_DEVICE_CAP = 1500;
/** cubes all objects of ONE node share */
export const NODE_CAP = 8000;
/** triangles read per object; a denser one is read in steps */
export const TRIANGLE_CAP = 60000;
/** parts one object is taken into; past it, neighbours move together */
export const PIECE_CAP = 300;

export const clamp01 = (/** @type {number} */ v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (/** @type {number} */ v) => v * v * (3 - 2 * v);
const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
/** @param {any} v @param {number} lo @param {number} hi @param {number} fallback */
function ranged(v, lo, hi, fallback) {
	const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
	return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}
const oneOf = (/** @type {string[]} */ list, /** @type {any} */ v, /** @type {string} */ fallback) => (list.includes(v) ? v : fallback);

/** Any node data (a peer's, a saved file's, the assistant's) -> settings that are safe to run. @param {any} data */
export function cleanSettings(data) {
	const d = data && typeof data === 'object' ? data : {};
	return {
		style: oneOf(STYLES, d.style, DEFAULTS.style),
		motion: oneOf(MOTIONS, d.motion, DEFAULTS.motion),
		direction: oneOf(DIRECTIONS, d.direction, DEFAULTS.direction),
		order: oneOf(ORDERS, d.order, DEFAULTS.order),
		seconds: ranged(d.seconds, 0.1, 60, DEFAULTS.seconds),
		easing: oneOf(EASINGS, d.easing, DEFAULTS.easing),
		size: ranged(d.size, 0.01, 5, DEFAULTS.size),
		cubes: Math.round(ranged(d.cubes, 50, HARD_CAP, DEFAULTS.cubes)),
		seed: Math.round(ranged(d.seed, 0, 1e6, DEFAULTS.seed)),
		hideFirst: d.hideFirst === true
	};
}

/** cubes one of `targets` objects may use @param {number} wanted @param {number} targets @param {boolean} small */
export function cubeCap(wanted, targets, small) {
	return Math.max(50, Math.min(wanted, HARD_CAP, small ? SMALL_DEVICE_CAP : HARD_CAP, Math.floor(NODE_CAP / Math.max(1, targets))));
}

/** 0..1 from three whole numbers @param {number} seed @param {number} i @param {number} k */
export function hash01(seed, i, k) {
	let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35) ^ Math.imul(k + 1, 0x27d4eb2f);
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
	h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
	return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// ---- time -----------------------------------------------------------------------------------

/** seconds since a stamp on a clock that starts again at midnight; negative = not yet @param {number} now @param {number} stamp */
export function secondsSince(now, stamp) {
	let d = now - stamp;
	if (d < -43200) d += 86400;
	else if (d > 43200) d -= 86400;
	// a frame of an export must repeat exactly
	return Math.round(d * 1e4) / 1e4;
}

/** @param {string} name @param {number} u 0..1 */
export function ease(name, u) {
	if (u <= 0) return 0;
	if (u >= 1) return 1;
	switch (name) {
		case 'smooth':
			return smooth(u);
		case 'snap': {
			const v = u - 1;
			return 1 + 2.4 * v * v * v + 1.4 * v * v;
		}
		case 'bounce': {
			let v = u;
			if (v < 1 / 2.75) return 7.5625 * v * v;
			if (v < 2 / 2.75) return 7.5625 * (v -= 1.5 / 2.75) * v + 0.75;
			if (v < 2.5 / 2.75) return 7.5625 * (v -= 2.25 / 2.75) * v + 0.9375;
			return 7.5625 * (v -= 2.625 / 2.75) * v + 0.984375;
		}
		case 'even':
			return u;
		default: {
			const v = 1 - u;
			return 1 - v * v * v;
		}
	}
}

/** the share of the time in which the real object stands and the cubes shrink away on it @param {number} seconds */
export const handover = (seconds) => Math.min(0.2, Math.max(0.05, 0.35 / seconds));

/**
 * Where a build stands. `built` runs 0 (nothing there) to 1 (the real object); breaking apart is the same
 * picture backwards, so both directions share everything after this line.
 * @param {number} elapsed seconds @param {{seconds: number, direction: string}} s
 */
export function builtAt(elapsed, s) {
	const t = clamp01(elapsed / s.seconds);
	return s.direction === 'build' ? t : 1 - t;
}

/** `built` for the cubes: `move` 0..1 while they travel, then `settle` 0..1 on the real object @param {number} built @param {number} seconds */
export function voxelPhase(built, seconds) {
	const h = handover(seconds);
	const at = 1 - h;
	return built < at ? { move: built / at, settle: 0, real: false } : { move: 1, settle: clamp01((built - at) / h), real: true };
}

/** the share of the time one part needs, so neighbours overlap @param {string} order @param {number} n parts */
export const partShare = (order, n) => (order === 'all at once' ? 1 : Math.min(1, Math.max(0.2, 1.6 / Math.max(1, n))));
/** the same for a cube in the crowd @param {string} order */
export const cubeShare = (order) => (order === 'all at once' ? 1 : 0.4);

/** how far one unit is, 0 waiting .. 1 locked @param {number} move @param {number} rank 0..1 @param {number} share */
export const unitProgress = (move, rank, share) => clamp01((move - rank * (1 - share)) / share);

// ---- order ----------------------------------------------------------------------------------

/**
 * A rank 0..1 for every unit. `h` height over the object's bottom, `a` / `b` across, from its middle.
 * @param {string} order @param {{a: ArrayLike<number>, b: ArrayLike<number>, h: ArrayLike<number>, count: number}} at
 * @param {number} seed @param {number} [jitter] how ragged the front is
 */
export function ranksOf(order, at, seed, jitter = 0.08) {
	const n = at.count;
	const out = new Float32Array(n);
	if (order === 'all at once') return out;
	let lo = Infinity;
	let hi = -Infinity;
	let top = 0;
	for (let i = 0; i < n; i++) if (at.h[i] > top) top = at.h[i];
	for (let i = 0; i < n; i++) {
		const v =
			order === 'random' ? hash01(seed, i, 9)
			: order === 'top down' ? -at.h[i]
			: order === 'from the middle' ? Math.hypot(at.a[i], at.b[i], at.h[i] - top / 2)
			: order === 'left to right' ? at.a[i]
			: at.h[i];
		out[i] = v;
		if (v < lo) lo = v;
		if (v > hi) hi = v;
	}
	const span = hi - lo;
	for (let i = 0; i < n; i++) {
		const v = span > 1e-6 ? (out[i] - lo) / span : 0;
		out[i] = order === 'random' ? v : v * (1 - jitter) + hash01(seed, i, 8) * jitter;
	}
	return out;
}

// ---- motion ---------------------------------------------------------------------------------

/**
 * One cube or part on its way. `o` = {a, b, h: its place, angle: turn left to do, s: size 0..1}.
 * @param {any} o written @param {string} motion @param {string} easing
 * @param {number} u its own progress 0..1 @param {number} move the whole build's progress 0..1
 * @param {number} a @param {number} b @param {number} h home @param {{r: number, tall: number, unit: number}} env the object's radius
 * and height, one unit's size
 * @param {number} r1 @param {number} r2 @param {number} r3 @param {number} r4 the unit's own four numbers 0..1
 */
export function moveUnit(o, motion, easing, u, move, a, b, h, env, r1, r2, r3, r4) {
	o.a = a;
	o.b = b;
	o.h = h;
	o.angle = 0;
	if (u >= 1) {
		o.s = 1;
		return o;
	}
	const e = ease(easing, u);
	const f = 1 - e;
	o.s = smooth(clamp01(u / 0.2));
	const turn = r1 * Math.PI * 2;
	switch (motion) {
		case 'rain down':
			o.h += f * (env.tall * 0.8 + env.r * 1.2) * (1 + 0.6 * r2);
			o.a += f * Math.cos(turn) * env.r * 0.12;
			o.b += f * Math.sin(turn) * env.r * 0.12;
			o.angle = f * (1 + 2 * r3);
			break;
		case 'rise':
			o.h -= f * (h + env.unit);
			o.a += f * Math.cos(turn) * env.r * 0.5 * r2;
			o.b += f * Math.sin(turn) * env.r * 0.5 * r2;
			o.angle = f * (0.5 + 1.5 * r3);
			break;
		case 'swirl': {
			const by = f * (2.4 + 1.2 * r2);
			const c = Math.cos(by);
			const s = Math.sin(by);
			const wide = 1 + f * (0.9 + 0.6 * r3);
			const out = f * env.r * 0.5;
			o.a = (a * c - b * s) * wide + Math.cos(turn) * out;
			o.b = (a * s + b * c) * wide + Math.sin(turn) * out;
			o.h += f * env.tall * 0.4 * (r4 - 0.2);
			o.angle = by;
			break;
		}
		case 'layers': {
			// a whole layer comes from one side, the next one from another
			const side = Math.floor(h / Math.max(1e-6, env.unit) + 0.5) * 2.39996;
			o.a += f * Math.cos(side) * env.r * 1.6;
			o.b += f * Math.sin(side) * env.r * 1.6;
			break;
		}
		case 'pile': {
			// it lies on the ground around the object and jumps to its place
			const far = env.r * (0.7 + 0.9 * Math.sqrt(r2));
			const pa = a * 0.4 + Math.cos(turn) * far;
			const pb = b * 0.4 + Math.sin(turn) * far;
			o.a = lerp(pa, a, e);
			o.b = lerp(pb, b, e);
			o.h = lerp(env.unit / 2, h, e) + 4 * clamp01(e) * (1 - clamp01(e)) * (env.tall * 0.3 + env.r * 0.4) * (0.6 + 0.8 * r3);
			o.angle = f * (2 + 4 * r4);
			o.s = smooth(clamp01(move / 0.1)); // the pile is there first
			break;
		}
		case 'grow':
			o.s = e;
			break;
		default: {
			const up = r2 * 1.5 - 0.4;
			const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, up * up)));
			const far = env.r * (1.2 + 1.4 * r3);
			const curve = Math.sin(Math.PI * clamp01(e)) * far * 0.25;
			o.a += f * Math.cos(turn) * flat * far - Math.sin(turn) * curve;
			o.b += f * Math.sin(turn) * flat * far + Math.cos(turn) * curve;
			o.h += f * up * far;
			o.angle = f * (2 + 4 * r4);
		}
	}
	return o;
}

/** a cube's size while it stands on the real object: gone at settle 1 @param {number} settle @param {number} r */
export const settleSize = (settle, r) => 1 - smooth(clamp01((settle - 0.4 * r) / 0.6));

/** Two directions across `up`. @param {number[]} up unit vector @returns {{A: number[], B: number[], U: number[]}} */
export function frameOf(up) {
	const U = up;
	const seedAxis = Math.abs(U[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
	const d = seedAxis[0] * U[0] + seedAxis[1] * U[1] + seedAxis[2] * U[2];
	const A = [seedAxis[0] - U[0] * d, seedAxis[1] - U[1] * d, seedAxis[2] - U[2] * d];
	const l = Math.hypot(A[0], A[1], A[2]) || 1;
	A[0] /= l;
	A[1] /= l;
	A[2] /= l;
	const B = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
	return { A, B, U };
}

/**
 * Homes given as x, y, z -> across, across, height over the bottom; plus the object's radius and height.
 * @param {ArrayLike<number>} xyz @param {number} n @param {number[]} up @param {number} unit
 */
export function layOut(xyz, n, up, unit) {
	const { A, B, U } = frameOf(up);
	const a = new Float32Array(n);
	const b = new Float32Array(n);
	const h = new Float32Array(n);
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < n; i++) {
		const x = xyz[i * 3];
		const y = xyz[i * 3 + 1];
		const z = xyz[i * 3 + 2];
		const v = [x * A[0] + y * A[1] + z * A[2], x * B[0] + y * B[1] + z * B[2], x * U[0] + y * U[1] + z * U[2]];
		a[i] = v[0];
		b[i] = v[1];
		h[i] = v[2];
		for (let k = 0; k < 3; k++) {
			if (v[k] < lo[k]) lo[k] = v[k];
			if (v[k] > hi[k]) hi[k] = v[k];
		}
	}
	if (!n) return { a, b, h, count: 0, origin: [0, 0, 0], env: { r: 1, tall: 1, unit }, A, B, U };
	const ma = (lo[0] + hi[0]) / 2;
	const mb = (lo[1] + hi[1]) / 2;
	const mh = lo[2];
	for (let i = 0; i < n; i++) {
		a[i] -= ma;
		b[i] -= mb;
		h[i] -= mh;
	}
	const r = Math.max(unit, 0.5 * Math.hypot(hi[0] - lo[0] + unit, hi[1] - lo[1] + unit, hi[2] - lo[2] + unit));
	const origin = [0, 1, 2].map((k) => A[k] * ma + B[k] * mb + U[k] * mh);
	return { a, b, h, count: n, origin, env: { r, tall: hi[2] - lo[2] + unit, unit }, A, B, U };
}

// ---- triangles -> cubes ---------------------------------------------------------------------

/**
 * @typedef {object} Triangles
 * @property {number} count
 * @property {(i: number, out: Float64Array) => boolean} tri nine numbers of triangle i; false = skip it
 * @property {(i: number, w0: number, w1: number, w2: number, out: number[]) => boolean} colour linear r g b at a point of
 * triangle i; false = nothing is drawn there
 */
/** @typedef {{count: number, cell: number, centers: Float32Array, colors: Float32Array, read: number, tries: number}} Cubes */

const YIELD_EVERY = 400;

/**
 * The cubes a surface fills, in small steps: `yield` between them lets the caller spread the work over frames.
 * The grid is centred on the object and always reaches past it, so no cube face lies in the object's own face.
 * More cubes than `cap`: the cubes grow until they fit.
 * @param {Triangles} src @param {{size: number, cap: number, triangles?: number}} opts @returns {Generator<void, Cubes, void>}
 */
export function* voxelize(src, opts) {
	const cap = Math.max(1, opts.cap);
	const stride = Math.max(1, Math.ceil(src.count / (opts.triangles ?? TRIANGLE_CAP)));
	const t = new Float64Array(9);
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	let area = 0;
	let read = 0;
	for (let i = 0; i < src.count; i += stride) {
		if (++read % (YIELD_EVERY * 4) === 0) yield;
		if (!src.tri(i, t)) continue;
		const s = areaOf(t);
		if (!Number.isFinite(s)) continue;
		area += s;
		for (let k = 0; k < 9; k++) {
			if (t[k] < lo[k % 3]) lo[k % 3] = t[k];
			if (t[k] > hi[k % 3]) hi[k % 3] = t[k];
		}
	}
	/** @type {Cubes} */
	const none = { count: 0, cell: opts.size, centers: new Float32Array(0), colors: new Float32Array(0), read, tries: 0 };
	if (!(hi[0] >= lo[0])) return none;
	area *= stride;
	const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-4);
	let cell = Math.max(opts.size, span / 400, Math.sqrt(area / cap));
	for (let tries = 1; tries <= 40; tries++) {
		const got = yield* fill(src, t, lo, hi, cell, cap, stride);
		if (got) return { ...got, cell, read, tries };
		cell *= 1.12;
	}
	return none;
}

/** @param {Float64Array} t */
function areaOf(t) {
	const ux = t[3] - t[0];
	const uy = t[4] - t[1];
	const uz = t[5] - t[2];
	const vx = t[6] - t[0];
	const vy = t[7] - t[1];
	const vz = t[8] - t[2];
	return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/** @param {Triangles} src @param {Float64Array} t @param {number[]} lo @param {number[]} hi @param {number} cell @param {number} cap @param {number} stride */
function* fill(src, t, lo, hi, cell, cap, stride) {
	const n = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / cell + 1e-6) + 1);
	const org = [0, 1, 2].map((k) => (lo[k] + hi[k] - n[k] * cell) / 2);
	/** @type {Map<number, number>} */
	const at = new Map();
	/** @type {number[]} */ const keys = [];
	/** @type {number[]} */ const sum = [];
	const rgb = [0, 0, 0];
	const step = cell * 0.5;
	let work = 0;
	for (let i = 0; i < src.count; i += stride) {
		if (++work >= YIELD_EVERY) {
			work = 0;
			yield;
		}
		if (!src.tri(i, t)) continue;
		// walk from the corner between the two shorter edges
		const e01 = Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
		const e12 = Math.hypot(t[6] - t[3], t[7] - t[4], t[8] - t[5]);
		const e20 = Math.hypot(t[0] - t[6], t[1] - t[7], t[2] - t[8]);
		if (!Number.isFinite(e01 + e12 + e20)) continue;
		const c = e01 >= e12 && e01 >= e20 ? 2 : e12 >= e20 ? 0 : 1;
		const p = (c + 1) % 3;
		const q = (c + 2) % 3;
		const len = [e01, e12, e20];
		const nu = Math.min(1024, Math.max(1, Math.ceil(len[c] / step)));
		const nv = Math.min(1024, Math.max(1, Math.ceil(len[q] / step)));
		const w = [0, 0, 0];
		for (let iu = 0; iu <= nu; iu++) {
			const u = iu / nu;
			const left = Math.max(1, Math.ceil(nv * (1 - u)));
			for (let iv = 0; iv <= left; iv++) {
				const v = (iv / left) * (1 - u);
				w[c] = 1 - u - v;
				w[p] = u;
				w[q] = v;
				let ix = Math.floor((t[0] * w[0] + t[3] * w[1] + t[6] * w[2] - org[0]) / cell);
				let iy = Math.floor((t[1] * w[0] + t[4] * w[1] + t[7] * w[2] - org[1]) / cell);
				let iz = Math.floor((t[2] * w[0] + t[5] * w[1] + t[8] * w[2] - org[2]) / cell);
				ix = ix < 0 ? 0 : ix >= n[0] ? n[0] - 1 : ix;
				iy = iy < 0 ? 0 : iy >= n[1] ? n[1] - 1 : iy;
				iz = iz < 0 ? 0 : iz >= n[2] ? n[2] - 1 : iz;
				if (!src.colour(i, w[0], w[1], w[2], rgb)) continue;
				const key = ix + n[0] * (iy + n[1] * iz);
				let slot = at.get(key);
				if (slot === undefined) {
					if (keys.length >= cap) return null;
					slot = keys.length;
					at.set(key, slot);
					keys.push(key);
					sum.push(0, 0, 0, 0);
				}
				sum[slot * 4] += rgb[0];
				sum[slot * 4 + 1] += rgb[1];
				sum[slot * 4 + 2] += rgb[2];
				sum[slot * 4 + 3]++;
			}
			work += left / 32;
		}
	}
	// by place in the grid, never by the order of the triangles
	const sorted = keys.map((key, slot) => ({ key, slot })).sort((x, y) => x.key - y.key);
	const centers = new Float32Array(sorted.length * 3);
	const colors = new Float32Array(sorted.length * 3);
	sorted.forEach(({ key, slot }, i) => {
		const ix = key % n[0];
		const rest = (key - ix) / n[0];
		const iy = rest % n[1];
		const iz = (rest - iy) / n[1];
		centers[i * 3] = org[0] + (ix + 0.5) * cell;
		centers[i * 3 + 1] = org[1] + (iy + 0.5) * cell;
		centers[i * 3 + 2] = org[2] + (iz + 0.5) * cell;
		for (let k = 0; k < 3; k++) colors[i * 3 + k] = sum[slot * 4 + k] / sum[slot * 4 + 3];
	});
	return { count: sorted.length, centers, colors };
}

/** Run steps for about `ms`; true when done (the answer is in `job.value`). @param {{steps: Generator<any, any, any>, value: any, done: boolean}} job @param {number} ms @param {() => number} now */
export function advance(job, ms, now) {
	const until = now() + ms;
	while (!job.done) {
		const r = job.steps.next();
		if (r.done) {
			job.done = true;
			job.value = r.value;
		} else if (now() >= until) break;
	}
	return job.done;
}

// ---- parts ----------------------------------------------------------------------------------

/**
 * A part is one or more objects that move together; a box is [minX, minY, minZ, maxX, maxY, maxZ].
 * @typedef {{ id: string, box: number[], children?: PartNode[], ref?: any }} PartNode
 * @typedef {{ parts: PartNode[], box: number[] }} Part
 */

/** @param {number[][]} boxes */
export const unionBox = (boxes) => boxes.reduce((a, b) => a.map((v, i) => (i < 3 ? Math.min(v, b[i]) : Math.max(v, b[i]))));
const sizeOf = (/** @type {number[]} */ b) => b[3] - b[0] + (b[4] - b[1]) + (b[5] - b[2]);
/** hundredths, so float noise between two devices never swaps two parts @param {number} v */
const cm = (v) => Math.round(v * 100);

/** Open the biggest groups first while the count stays inside the cap. @param {PartNode[]} roots @param {number} cap @returns {PartNode[]} */
function openGroups(roots, cap) {
	const out = [...roots];
	const shut = out.filter((n) => n.children?.length);
	while (shut.length) {
		let at = 0;
		for (let i = 1; i < shut.length; i++) if (sizeOf(shut[i].box) > sizeOf(shut[at].box)) at = i;
		const [node] = shut.splice(at, 1);
		const kids = node.children ?? [];
		if (out.length - 1 + kids.length > cap) continue;
		out.splice(out.indexOf(node), 1, ...kids);
		shut.push(...kids.filter((k) => k.children?.length));
	}
	return out;
}

/**
 * The parts of an object, sorted by a key two devices agree on (never by list order).
 * @param {PartNode[]} roots @param {number} [cap] @returns {Part[]}
 */
export function planParts(roots, cap = PIECE_CAP) {
	if (!roots.length) return [];
	const nodes = openGroups(roots, cap);
	const keyed = nodes.map((node) => ({ node, k: [1, 0, 2].map((i) => cm(node.box[i] + node.box[i + 3])) }));
	keyed.sort((x, y) => x.k[0] - y.k[0] || x.k[1] - y.k[1] || x.k[2] - y.k[2] || (x.node.id < y.node.id ? -1 : 1));
	const per = Math.ceil(nodes.length / cap);
	/** @type {Part[]} */
	const out = [];
	for (let i = 0; i < keyed.length; i += per) {
		const parts = keyed.slice(i, i + per).map((k) => k.node);
		out.push({ parts, box: unionBox(parts.map((p) => p.box)) });
	}
	return out;
}

/** Parts take turns: even steps by rank, whatever the gaps between them. @param {Float32Array} ranks */
export function evenRanks(ranks) {
	const n = ranks.length;
	const order = [...ranks.keys()].sort((x, y) => ranks[x] - ranks[y] || x - y);
	const out = new Float32Array(n);
	if (n > 1 && order.some((i) => ranks[i] !== ranks[0])) order.forEach((i, k) => (out[i] = k / (n - 1)));
	return out;
}

// ---- mixes ----------------------------------------------------------------------------------

/** the settings a mix keeps */
export const MIX_KEYS = Object.keys(DEFAULTS);
/** ready mixes, always in the window's list @type {Record<string, any>} */
export const READY_MIXES = {
	'Voxel storm': { ...DEFAULTS, motion: 'swirl', order: 'random', seconds: 4 },
	'Brick by brick': { ...DEFAULTS, motion: 'layers', order: 'bottom up', seconds: 5, size: 0.2 },
	'Out of the rubble': { ...DEFAULTS, motion: 'pile', easing: 'smooth', order: 'random', seconds: 4 },
	Crumble: { ...DEFAULTS, motion: 'pile', direction: 'break apart', order: 'bottom up', easing: 'smooth', seconds: 2.5 },
	'Drop in': { ...DEFAULTS, style: 'pieces', motion: 'rain down', easing: 'bounce', seconds: 4 },
	Blueprint: { ...DEFAULTS, style: 'hologram', seconds: 5, easing: 'even' }
};

/** one node's settings as a mix @param {any} data */
export const mixOf = (data) => cleanSettings(data);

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
