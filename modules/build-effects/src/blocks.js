// Mixed cube sizes: whole blocks of grid cells become one larger cube.
//
// The rule that keeps the shape: a block may only hold cells that belong to the object. Those are the cells its
// surface runs through, and the cells inside it: not reachable from outside, and behind the surface as seen
// from the block's own side of it (so the air in a closed room is not "inside" for the room's walls). Every
// cell is used at most once and every surface cell that no block took stays a small cube. So cubes never
// overlap, never leave a gap, and never stand out further than the small cubes would, on either side of a wall.

import { hash01 } from './core.js';

/** a grid larger than this is not looked through: its cubes stay small */
const GRID_CAP = 4_000_000;
/** how far two cells' colours may be apart (0 to 1, as the eye sees them) */
const COLOUR_STEP = 0.1;
/** block edge -> the share of the flat cells it may take at mix 1 */
const SHARES = [
	[4, 0.45],
	[3, 0.2],
	[2, 0.2]
];
const OUTSIDE = 1;
const SURFACE = 2;
const USED = 4;

/**
 * Mark every cell that can be reached from outside without crossing the surface.
 * @param {Uint8Array} state @param {number[]} m the padded grid's sizes @returns {Generator<void, void, void>}
 */
function* flood(state, m) {
	const steps = [1, -1, m[0], -m[0], m[0] * m[1], -m[0] * m[1]];
	let stack = [0];
	state[0] |= OUTSIDE;
	let work = 0;
	while (stack.length) {
		const at = /** @type {number} */ (stack.pop());
		if (++work % 20000 === 0) yield;
		for (const d of steps) {
			const to = at + d;
			// the rim is one cell of air all round: a step past an end lands on air of the next row, never on a skipped wall
			if (to < 0 || to >= state.length || state[to]) continue;
			state[to] |= OUTSIDE;
			stack.push(to);
		}
	}
}

/**
 * @param {any} got fill()'s answer with its grid @param {number} cell @param {number} mix 0..1 @param {number} seed
 * @returns {Generator<void, any, void>} the same shape with `sizes`
 */
export function* mergeCells(got, cell, mix, seed) {
	const { n, org, where, faces, flat } = got.grid;
	const m = [n[0] + 2, n[1] + 2, n[2] + 2];
	if (m[0] * m[1] * m[2] > GRID_CAP) return { ...got, sizes: new Uint8Array(got.count * 3).fill(1) };
	const state = new Uint8Array(m[0] * m[1] * m[2]);
	const index = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => x + 1 + m[0] * (y + 1 + m[1] * (z + 1));
	/** @type {Map<number, number>} */
	const slotAt = new Map();
	let flats = 0;
	const seen = new Float32Array(got.count * 3);
	for (let i = 0; i < got.count; i++) {
		const at = index(where[i * 3], where[i * 3 + 1], where[i * 3 + 2]);
		state[at] |= SURFACE;
		slotAt.set(at, i);
		flats += flat[i];
		for (let k = 0; k < 3; k++) seen[i * 3 + k] = Math.sqrt(Math.max(0, got.colors[i * 3 + k]));
	}
	yield;
	yield* flood(state, m);

	/** @type {{at: number[], size: number[], slots: number[]}[]} */
	const blocks = [];
	const lo = [0, 0, 0];
	/** the surface cells of a block that may be one cube, or null @param {number[]} size */
	const tryBlock = (size) => {
		for (let k = 0; k < 3; k++) if (lo[k] < 0 || lo[k] + size[k] > n[k]) return null;
		/** @type {number[]} */
		const slots = [];
		for (let z = 0; z < size[2]; z++)
			for (let y = 0; y < size[1]; y++)
				for (let x = 0; x < size[0]; x++) {
					const at = index(lo[0] + x, lo[1] + y, lo[2] + z);
					const s = state[at];
					if (s & (USED | OUTSIDE)) return null;
					if (!(s & SURFACE)) continue;
					const slot = /** @type {number} */ (slotAt.get(at));
					if (!flat[slot]) return null;
					slots.push(slot);
				}
		if (!slots.length) return null;
		const mean = [0, 0, 0];
		for (const slot of slots) for (let k = 0; k < 3; k++) mean[k] += seen[slot * 3 + k] / slots.length;
		for (const slot of slots) for (let k = 0; k < 3; k++) if (Math.abs(seen[slot * 3 + k] - mean[k]) > COLOUR_STEP) return null;
		// next to a surface cell the block may only go on behind the surface
		for (const slot of slots)
			for (let k = 0; k < 3; k++)
				for (const d of [-1, 1]) {
					const c = [where[slot * 3], where[slot * 3 + 1], where[slot * 3 + 2]];
					c[k] += d;
					if (c[k] < lo[k] || c[k] >= lo[k] + size[k]) continue;
					if (state[index(c[0], c[1], c[2])] & SURFACE) continue;
					const f = [faces[slot * 3], faces[slot * 3 + 1], faces[slot * 3 + 2]];
					if (Math.hypot(f[0], f[1], f[2]) < 0.5 || f[k] * d > 0.35) return null;
				}
		return slots;
	};

	for (const [edge, share] of SHARES) {
		let left = Math.round(flats * share * mix);
		if (left < edge * edge) continue;
		// every cell gets a turn, in an order only the seed decides
		const turns = [...Array(got.count).keys()].filter((i) => flat[i]).map((i) => ({ i, r: hash01(seed, i, 20 + edge) }));
		turns.sort((x, y) => x.r - y.r || x.i - y.i);
		let work = 0;
		for (const { i } of turns) {
			if (left < edge * edge) break;
			if (++work % 60 === 0) yield;
			const c = [where[i * 3], where[i * 3 + 1], where[i * 3 + 2]];
			if (state[index(c[0], c[1], c[2])] & USED) continue;
			let found = null;
			// a full cube first; on a wall thinner than that a tile as thick as the wall
			for (let thick = edge; thick >= 1 && !found; thick--)
				for (let axis = 0; axis < (thick === edge ? 1 : 3) && !found; axis++) {
					const size = [edge, edge, edge];
					size[axis] = thick;
					for (let corner = 0; corner < 8 && !found; corner++) {
						const turn = corner ^ Math.floor(hash01(seed, i, 30) * 8);
						for (let k = 0; k < 3; k++) lo[k] = c[k] - (turn & (1 << k) ? size[k] - 1 : 0);
						const slots = tryBlock(size);
						if (slots && slots.length >= edge * edge) found = { at: [...lo], size, slots };
					}
				}
			if (!found) continue;
			blocks.push(found);
			left -= found.slots.length;
			for (let z = 0; z < found.size[2]; z++)
				for (let y = 0; y < found.size[1]; y++)
					for (let x = 0; x < found.size[0]; x++) state[index(found.at[0] + x, found.at[1] + y, found.at[2] + z)] |= USED;
		}
	}
	for (let i = 0; i < got.count; i++) {
		const c = [where[i * 3], where[i * 3 + 1], where[i * 3 + 2]];
		if (!(state[index(c[0], c[1], c[2])] & USED)) blocks.push({ at: c, size: [1, 1, 1], slots: [i] });
	}
	blocks.sort((x, y) => x.at[2] - y.at[2] || x.at[1] - y.at[1] || x.at[0] - y.at[0]);
	const centers = new Float32Array(blocks.length * 3);
	const colors = new Float32Array(blocks.length * 3);
	const sizes = new Uint8Array(blocks.length * 3);
	blocks.forEach(({ at, size, slots }, i) => {
		for (let k = 0; k < 3; k++) {
			centers[i * 3 + k] = org[k] + (at[k] + size[k] / 2) * cell;
			sizes[i * 3 + k] = size[k];
			for (const slot of slots) colors[i * 3 + k] += got.colors[slot * 3 + k] / slots.length;
		}
	});
	return { ...got, count: blocks.length, centers, colors, sizes };
}
