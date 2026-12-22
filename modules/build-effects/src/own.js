// "Own code": a small function a person or an assistant wrote, asked for every cube where it is at this moment.
//
// The text comes with the scene, so it may be anybody's. It never runs here: the app's sandbox runs it
// (api.sandbox.batch: numbers in, numbers out, no page, no network, no clock, no chance, a time limit), and this file
// only hands over the cubes' numbers and reads the answer. No answer = the motion that is set, and a line that says why.

import * as core from './core.js';

/** characters */
export const MOST_CODE = 4000;
/** the last part of the way, in which a cube goes home whatever the text says: the real object takes over there */
const LANDING = 0.12;
/** numbers of one cube: where, how turned (radians), how large, its colour */
const OUT = { x: 'x', y: 'y', z: 'z', rx: 0, ry: 0, rz: 0, scale: 1, r: 'r', g: 'g', b: 'b' };
export const ROW = Object.keys(OUT).length;

/** ready to run, to read and to change @type {Record<string, string>} */
export const EXAMPLES = {
	'Drop from the sky': `// Runs once for every cube, for every moment.
// progress goes from 0 (start) to 1 (built). order is this cube's turn, 0 to 1.
const mine = clamp(progress * 1.6 - order * 0.6);

// 1 while it waits up there, 0 when it is home
const left = 1 - ease(mine);

// x, y, z is the cube's place, in metres. y is up.
out.y = y + left * 6;

// not there before its turn
out.scale = clamp(mine * 8);`,
	'Ribbon around it': `// The cubes come in on one long ribbon that winds round the object.
const mine = clamp(progress * 1.5 - order * 0.5);
const left = 1 - smooth(mine);

// turn the place around the middle: three times round, wider at the start
const turn = left * 6.283 * 3;
const wide = 1 + left * 2;
out.x = (x * Math.cos(turn) - z * Math.sin(turn)) * wide;
out.z = (x * Math.sin(turn) + z * Math.cos(turn)) * wide;

// up and down along the ribbon. random is this cube's own number, 0 to 1
out.y = y + Math.sin(turn * 2 + random) * left;

// rx, ry, rz turn the cube itself, in radians
out.ry = -turn;
out.scale = clamp(mine * 6);`,
	'Wave of colour': `// All cubes stand from the start. A wave goes up, and behind it they get their colour.
const front = progress * 1.4 - order;

// how close the wave is to this cube: 1 in the middle of it
const near = clamp(1 - Math.abs(front - 0.2) * 5);

// it grows and lifts while the wave passes
out.scale = 1 + near * 0.5;
out.y = y + near * 0.15;

// r, g, b is the cube's own colour, each 0 to 1. Start from a dark blue
const seen = clamp(front * 4);
out.r = mix(0.02, r, seen) + near * 0.4;
out.g = mix(0.05, g, seen) + near * 0.4;
out.b = mix(0.12, b, seen) + near * 0.4;`
};

/** is own code asked for? @param {any} s */
export const wantsOwn = (s) => s.style === 'voxels' && s.useCode === true && s.code.trim() !== '';
/** does the text give colours? Then it has them all, and "grey to colour" waits @param {string} code */
export const givesColour = (code) => /\bout\s*\.\s*[rgb]\b/.test(code.replace(/\/\/[^\n]*|\/\*[^]*?\*\//g, ''));
/** the settings a view works with @param {any} s */
export const withOwn = (s) => (wantsOwn(s) && s.colour !== 'own colours' && givesColour(s.code) ? { ...s, colour: 'own colours' } : s);

/** @param {any} cloud @param {number} i the longest edge of cube i */
const edgeOf = (cloud, i) => cloud.cell * (cloud.sizes ? Math.max(cloud.sizes[i * 3], cloud.sizes[i * 3 + 1], cloud.sizes[i * 3 + 2]) : 1);

/**
 * The text over one object's cubes. `rows(progress)` gives ROW numbers a cube, or null: then `waiting` says whether it
 * may still come, and `message` what is wrong.
 * @param {any} api @param {any} s @param {any} cloud @param {any} plan layOut()'s @param {Float32Array} ranks
 */
export function openOwn(api, s, cloud, plan, ranks) {
	const n = cloud.count;
	/** @type {any} */
	let batch = null;
	let gone = false;
	const own = {
		message: '',
		waiting: true,
		/** @param {number} progress @returns {Float32Array | null} */
		rows(progress) {
			if (!batch) return null;
			let out = null;
			try {
				out = batch.run({ progress, seconds: progress * s.seconds });
			} catch (error) {
				own.message = String(/** @type {any} */ (error)?.message ?? error).slice(0, 160);
				own.waiting = false;
				return null;
			}
			own.waiting = batch.state === 'loading';
			own.message = out ? '' : batch.state === 'loading' ? '' : batch.reason || 'it was stopped';
			return out;
		},
		dispose() {
			gone = true;
			batch?.dispose();
			batch = null;
		}
	};
	const fail = (/** @type {string} */ text) => {
		own.waiting = false;
		own.message = text;
	};
	if (!api.sandbox?.batch) {
		fail('this version of the app cannot run own code yet');
		return own;
	}
	const col = (/** @type {(i: number) => number} */ f) => Float32Array.from({ length: n }, (_, i) => f(i));
	Promise.resolve()
		.then(() =>
			api.sandbox.batch({
				code: s.code,
				items: n,
				input: {
					x: plan.a,
					y: plan.h,
					z: plan.b,
					size: col((i) => edgeOf(cloud, i)),
					r: col((i) => cloud.colors[i * 3]),
					g: col((i) => cloud.colors[i * 3 + 1]),
					b: col((i) => cloud.colors[i * 3 + 2]),
					random: col((i) => core.hash01(s.seed, i, 11)),
					order: ranks
				},
				params: ['progress', 'seconds'],
				output: OUT
			})
		)
		.then(
			(/** @type {any} */ made) => {
				if (gone) made.dispose();
				else batch = made;
			},
			(/** @type {any} */ error) => fail(String(error?.message ?? error).replace(/^sandbox\.batch: /, '').slice(0, 160))
		);
	return own;
}

/** how much of the text's answer still counts, 1 .. 0 at home @param {number} progress */
export const ownShare = (progress) => 1 - core.smooth(core.clamp01((progress - (1 - LANDING)) / LANDING));

/**
 * One cube's row as its matrix in the object's frame, on the way home by `1 - k`.
 * @param {Float32Array | any} m @param {number} at @param {ArrayLike<number>} row @param {number} j @param {number} k
 * @param {any} plan @param {number} i @param {number} sx its edges @param {number} sy @param {number} sz
 */
export function putOwn(m, at, row, j, k, plan, i, sx, sy, sz) {
	const { A, B, U, origin } = plan;
	const px = plan.a[i] + (row[j] - plan.a[i]) * k;
	const py = plan.h[i] + (row[j + 1] - plan.h[i]) * k;
	const pz = plan.b[i] + (row[j + 2] - plan.b[i]) * k;
	const size = Math.max(0, 1 + (Math.min(50, row[j + 6]) - 1) * k);
	const cx = Math.cos(row[j + 3] * k);
	const wx = Math.sin(row[j + 3] * k);
	const cy = Math.cos(row[j + 4] * k);
	const wy = Math.sin(row[j + 4] * k);
	const cz = Math.cos(row[j + 5] * k);
	const wz = Math.sin(row[j + 5] * k);
	// about x, then y, then z, in the text's own axes: x across, y up, z towards
	const R = [cy * cz, wx * wy * cz - cx * wz, cx * wy * cz + wx * wz, cy * wz, wx * wy * wz + cx * cz, cx * wy * wz - wx * cz, -wy, wx * cy, cx * cy];
	const edge = [sx * size, sy * size, sz * size];
	for (let c = 0; c < 3; c++) {
		// the cube's edge c in those axes, turned, and back
		const e0 = A[c];
		const e1 = U[c];
		const e2 = B[c];
		const t0 = R[0] * e0 + R[1] * e1 + R[2] * e2;
		const t1 = R[3] * e0 + R[4] * e1 + R[5] * e2;
		const t2 = R[6] * e0 + R[7] * e1 + R[8] * e2;
		for (let r = 0; r < 3; r++) m[at + c * 4 + r] = (A[r] * t0 + U[r] * t1 + B[r] * t2) * edge[c];
		m[at + c * 4 + 3] = 0;
	}
	for (let r = 0; r < 3; r++) m[at + 12 + r] = origin[r] + A[r] * px + B[r] * pz + U[r] * py;
	m[at + 15] = 1;
}
