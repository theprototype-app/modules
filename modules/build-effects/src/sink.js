// "Sink in": how each locked cube goes under the real surface.
//
// Every flat bit of surface inside a cube is a plane. A cube is under it when its furthest corner is. So each side
// of the cube that faces out moves in by what its planes ask for, and the opposite side moves along: the cube
// slides in at full size, on a flat wall all of them by the same way, so the wall drops evenly. A cube on an edge
// has planes on two sides and moves in by each, in step with both walls.
//
// The opposite side only moves through cells that lie inside the object, or whose surface faces much the same
// way. Where there is no such room (a thin wall, a sheet) it stays and the cube gets thinner instead, so nothing
// can come out of the back.

const OUTSIDE = 1;
const SURFACE = 2;
/** a grid larger than this is not looked through */
export const GRID_CAP = 4_000_000;
/** planes kept per cell */
const PLANES = 10;
/** how far below the surface a cube ends, in cells */
const BELOW = 0.03;

/**
 * Note a point of the surface and which way it faces. Facings within a few degrees are one plane, the innermost.
 * @param {number[]} list x y z of the facing, distance, ... @param {number[]} n @param {number} d @param {number} [most]
 */
export function addPlane(list, n, d, most = PLANES) {
	let best = -1;
	let near = -2;
	for (let j = 0; j < list.length; j += 4) {
		const dot = list[j] * n[0] + list[j + 1] * n[1] + list[j + 2] * n[2];
		if (dot > near) {
			near = dot;
			best = j;
		}
	}
	if (near > 0.995 || list.length >= most * 4) list[best + 3] = Math.min(list[best + 3], d);
	else if (Number.isFinite(d)) list.push(n[0], n[1], n[2], d);
}

/**
 * The grid with a rim of air round it: which cells the surface runs through and which the air reaches.
 * null when it is too large. @param {any} grid @returns {Generator<void, {state: Uint8Array, m: number[]} | null, void>}
 */
export function* cellsOf(grid) {
	const { n, where } = grid;
	const m = [n[0] + 2, n[1] + 2, n[2] + 2];
	if (m[0] * m[1] * m[2] > GRID_CAP) return null;
	const state = new Uint8Array(m[0] * m[1] * m[2]);
	for (let i = 0; i < where.length; i += 3) state[where[i] + 1 + m[0] * (where[i + 1] + 1 + m[1] * (where[i + 2] + 1))] = SURFACE;
	yield;
	const steps = [1, -1, m[0], -m[0], m[0] * m[1], -m[0] * m[1]];
	const stack = [0];
	state[0] = OUTSIDE;
	let work = 0;
	while (stack.length) {
		const at = /** @type {number} */ (stack.pop());
		if (++work % 20000 === 0) yield;
		for (const d of steps) {
			const to = at + d;
			// a step past an end lands on air of the next row, never behind a wall
			if (to < 0 || to >= state.length || state[to]) continue;
			state[to] = OUTSIDE;
			stack.push(to);
		}
	}
	return { state, m };
}

/**
 * @param {any} grid fill()'s grid @param {{at: number[], size: number[], slots: number[]}[]} boxes the cubes
 * @param {number} cell @param {{state: Uint8Array, m: number[]} | null} cells
 * @returns {Generator<void, {sink: Float32Array, glow: Float32Array}, void>} `sink`: per cube how far its middle
 *   moves (3) and how much its edges shrink (3); `glow`: how much darker its steps are than the slope they stand for
 */
export function* sinksOf(grid, boxes, cell, cells) {
	const { org, planes, where, ends } = grid;
	const sink = new Float32Array(boxes.length * 6);
	const glow = new Float32Array(boxes.length).fill(1);
	const m = cells?.m ?? [1, 1, 1];
	const step = [1, m[0], m[0] * m[1]];
	/** @type {Map<number, number>} */
	const slotAt = new Map();
	for (let i = 0; i < where.length; i += 3) slotAt.set(where[i] + 1 + m[0] * (where[i + 1] + 1 + m[1] * (where[i + 2] + 1)), i / 3);
	/** how many layers of cells behind side `k` (dir: which way) the box may move through @param {any} box @param {number} k @param {number} dir @param {number} most @param {number[]} own */
	const room = (box, k, dir, most, own) => {
		if (!cells) return 0;
		const p = (k + 1) % 3;
		const q = (k + 2) % 3;
		for (let layer = 0; layer < most; layer++) {
			const c = [0, 0, 0];
			c[k] = dir > 0 ? box.at[k] + box.size[k] + layer : box.at[k] - 1 - layer;
			if (c[k] < 0 || c[k] >= grid.n[k]) return layer;
			for (let a = 0; a < box.size[p]; a++)
				for (let b = 0; b < box.size[q]; b++) {
					c[p] = box.at[p] + a;
					c[q] = box.at[q] + b;
					const at = (c[0] + 1) * step[0] + (c[1] + 1) * step[1] + (c[2] + 1) * step[2];
					if (cells.state[at] & OUTSIDE) return layer;
					if (!(cells.state[at] & SURFACE)) continue;
					const other = planes[/** @type {number} */ (slotAt.get(at))];
					for (let i = 0; i < other.length; i += 4) for (let j = 0; j < own.length; j += 4) if (other[i] * own[j] + other[i + 1] * own[j + 1] + other[i + 2] * own[j + 2] < 0.2 && other[i + k] * dir > 0.05) return layer;
				}
		}
		return most;
	};
	const back = [0, 0, 0, 0, 0, 0];
	for (let i = 0; i < boxes.length; i++) {
		if (i % 400 === 399) yield;
		const box = boxes[i];
		/** @type {number[]} */
		const own = [];
		for (const slot of box.slots) for (let j = 0; j < planes[slot].length; j += 4) addPlane(own, planes[slot].slice(j, j + 3), planes[slot][j + 3], 32);
		if (!own.length) continue;
		// round surfaces bend away between the points that were noted, so a cube goes a little deeper where it can
		let round = false;
		for (let j = 0; j < own.length; j += 4) if (Math.max(Math.abs(own[j]), Math.abs(own[j + 1]), Math.abs(own[j + 2])) < 0.9999) round = true;
		const below = BELOW * cell + (round ? 0.05 * cell * Math.max(...box.size) : 0);
		let steps = 0;
		for (let j = 0; j < own.length; j += 4) steps += Math.abs(own[j]) + Math.abs(own[j + 1]) + Math.abs(own[j + 2]);
		glow[i] = (steps * 4) / own.length;
		// a sheet: air right behind it, so it has a second side at the same place
		if (cells)
			for (let j = own.length - 4; j >= 0; j -= 4) {
				const n = own.slice(j, j + 3);
				const k = [0, 1, 2].reduce((best, x) => (Math.abs(n[x]) > Math.abs(n[best]) ? x : best), 0);
				const c = [...box.at];
				c[k] = n[k] > 0 ? box.at[k] - 1 : box.at[k] + box.size[k];
				const mid = [0, 1, 2].map((x) => (x === k ? c[x] : c[x] + Math.floor(box.size[x] / 2)));
				let twoSided = false;
				for (let x = 0; x < own.length; x += 4) if (own[x] * n[0] + own[x + 1] * n[1] + own[x + 2] * n[2] < -0.5) twoSided = true;
				if (!twoSided && cells.state[(mid[0] + 1) * step[0] + (mid[1] + 1) * step[1] + (mid[2] + 1) * step[2]] & OUTSIDE) addPlane(own, n.map((v) => -v), -own[j + 3]);
			}
		// how far each side comes in: 0-2 the low sides, 3-5 the high ones. Every plane only ever asks for more
		back.fill(0);
		const lo = [0, 1, 2].map((k) => org[k] + box.at[k] * cell);
		const size = box.size.map((/** @type {number} */ v) => v * cell);
		// an axis with planes on both sides cannot slide, it only gets thinner
		const both = (/** @type {number} */ k) => {
			let up = false;
			let down = false;
			for (let j = 0; j < own.length; j += 4) {
				if (own[j + k] > 0.05) up = true;
				else if (own[j + k] < -0.05) down = true;
			}
			return up && down;
		};
		const pinned = [both(0), both(1), both(2)];
		const left = (/** @type {number} */ k) => (pinned[k] ? size[k] * 0.999 - back[k] - back[k + 3] : Infinity);
		// planes square to the grid first: only one side can answer those
		const order = [];
		for (let j = 0; j < own.length; j += 4) order.push(j);
		const square = (/** @type {number} */ j) => Math.max(Math.abs(own[j]), Math.abs(own[j + 1]), Math.abs(own[j + 2]));
		order.sort((x, y) => square(y) - square(x) || x - y);
		for (let turn = 0; turn < 12; turn++) {
			let worst = 0;
			for (const j of order) {
				let over = below - own[j + 3];
				for (let k = 0; k < 3; k++) over += own[j + k] * (own[j + k] > 0 ? lo[k] + size[k] - back[k + 3] : lo[k] + back[k]);
				if (over <= 0) continue;
				worst = Math.max(worst, over);
				// an edge that is used up from both ends gives no more: the others take its part
				let sum = 0;
				for (let k = 0; k < 3; k++) if (left(k) > 1e-9) sum += own[j + k] ** 2;
				if (sum < 1e-3) continue;
				for (let k = 0; k < 3; k++) {
					const free = left(k);
					if (free > 1e-9) back[own[j + k] > 0 ? k + 3 : k] += Math.min((over * Math.abs(own[j + k])) / sum, free);
				}
			}
			if (worst < 1e-4 * cell) break;
		}
		// where there is air right behind a side, nothing of the object is further that way than its surface: the
		// rim of a sheet has no plane that says so
		if (cells)
			for (let side = 0; side < 6; side++) {
				const k = side % 3;
				const c = box.at.map((/** @type {number} */ v, /** @type {number} */ x) => v + Math.floor(box.size[x] / 2));
				c[k] = side < 3 ? box.at[k] - 1 : box.at[k] + box.size[k];
				if (!(cells.state[(c[0] + 1) * step[0] + (c[1] + 1) * step[1] + (c[2] + 1) * step[2]] & OUTSIDE)) continue;
				let end = side < 3 ? Infinity : -Infinity;
				for (const slot of box.slots) end = side < 3 ? Math.min(end, ends[slot][side]) : Math.max(end, ends[slot][side]);
				back[side] = Math.max(back[side], (side < 3 ? end - lo[k] : lo[k] + size[k] - end) + BELOW * cell);
			}
		for (let k = 0; k < 3; k++) {
			let low = back[k];
			let high = back[k + 3];
			if (low && high) {
				// planes on both sides: thinner, down to a leaf between them
				const most = size[k] * 0.999;
				if (low + high > most) {
					const mid = Math.min(size[k], Math.max(0, (low + size[k] - high) / 2));
					low = Math.max(0, mid - size[k] * 0.0005);
					high = Math.max(0, size[k] - mid - size[k] * 0.0005);
				}
			} else if (low || high) {
				const by = low || high;
				const free = room(box, k, low ? 1 : -1, Math.ceil(by / cell), own) * cell;
				const along = Math.min(by, free);
				const inward = Math.min(by, along + size[k] * 0.999);
				if (low) [low, high] = [inward, -along];
				else [low, high] = [-along, inward];
			}
			sink[i * 6 + k] = (low - high) / 2;
			sink[i * 6 + 3 + k] = low + high;
		}
	}
	return { sink, glow };
}

/** a cube's own time in the take over, 0 waiting .. 1 done @param {number} settle @param {number} rank its turn 0..1 @param {number} [wave] 0 all together .. 0.9 one after another */
export const turnOf = (settle, rank, wave = 0.3) => Math.min(1, Math.max(0, (settle / 0.85 - wave * rank) / (1 - wave)));
/** how far a cube has gone in, 0 locked .. 1 under the surface @param {number} u its own time @param {number} [wait] the part of it before it starts */
export function sunk(u, wait = 0) {
	const v = wait ? Math.min(1, Math.max(0, (u - wait) / (1 - wait))) : u;
	return v * v * (3 - 2 * v);
}
/** how far out a breathing cube is, 0..1 @param {number} u its own time @param {number} length the part of it that is breath */
export const swell = (u, length) => (u < length ? Math.sin((Math.PI * u) / length) ** 2 : 0);
/** its size once all of them are under the surface @param {number} settle */
export const vanish = (settle) => (settle <= 0.85 ? 1 : Math.max(0, 1 - (settle - 0.85) / 0.15));
