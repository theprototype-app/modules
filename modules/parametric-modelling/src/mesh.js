// parametric-modelling: the mesh side of a build, pure (no DOM; the worker and test/run.mjs use it).
// - an honest closed check on the triangles (open, doubled and flipped edges; zero-area "flat"
//   faces counted apart: sculta's own `watertight` flag does not report those),
// - the part's display .glb written here, not sculta's: sculta shares one vertex across a hard rim,
//   so smooth normals smear the shading over the rim (the "torn wall" look); we split vertices
//   where faces meet at more than HARD_DEG and keep sculta's UVs (from `unwrap`).

export const HARD_DEG = 35;

/**
 * An edge check on the exact positions (identical floats are one vertex; nothing is welded by
 * distance, so a crack of any size counts). Closed = every edge has exactly two triangles, facing
 * opposite ways. `degenerate` counts zero-area (flat) triangles: closed, but shading faults.
 * @param {ArrayLike<number>} positions xyz per vertex @param {ArrayLike<number>} indices 3 per triangle
 * @returns {{closed: boolean, tris: number, open: number, overused: number, flipped: number, degenerate: number}}
 */
export function edgeCheck(positions, indices) {
	/** @type {Map<string, number>} */
	const ids = new Map();
	const weld = new Int32Array(positions.length / 3);
	for (let v = 0; v < weld.length; v++) {
		const key = `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}`;
		let id = ids.get(key);
		if (id === undefined) ids.set(key, (id = ids.size));
		weld[v] = id;
	}
	/** directed edge "a>b" -> count @type {Map<string, number>} */
	const directed = new Map();
	let degenerate = 0;
	const tris = Math.floor(indices.length / 3);
	for (let t = 0; t < tris; t++) {
		const a = weld[indices[t * 3]];
		const b = weld[indices[t * 3 + 1]];
		const c = weld[indices[t * 3 + 2]];
		if (a === b || b === c || c === a || area2(positions, indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]) < 1e-14) degenerate++;
		for (const [p, q] of [[a, b], [b, c], [c, a]]) directed.set(`${p}>${q}`, (directed.get(`${p}>${q}`) ?? 0) + 1);
	}
	let open = 0;
	let overused = 0;
	let flipped = 0;
	for (const [key, n] of directed) {
		const [p, q] = key.split('>');
		const back = directed.get(`${q}>${p}`) ?? 0;
		if (n > 1) flipped++;
		if (back === 0) open++;
		else if (n + back > 2) overused++;
	}
	return { closed: tris > 0 && open === 0 && overused === 0 && flipped === 0, tris, open, overused, flipped, degenerate };
}

/** twice the squared area of a triangle, squared @param {ArrayLike<number>} p @param {number} i @param {number} j @param {number} k */
function area2(p, i, j, k) {
	const ux = p[j * 3] - p[i * 3], uy = p[j * 3 + 1] - p[i * 3 + 1], uz = p[j * 3 + 2] - p[i * 3 + 2];
	const vx = p[k * 3] - p[i * 3], vy = p[k * 3 + 1] - p[i * 3 + 1], vz = p[k * 3 + 2] - p[i * 3 + 2];
	const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
	return cx * cx + cy * cy + cz * cz;
}

/** @param {ArrayLike<number>} positions @returns {{min: number[], max: number[]}} */
export function boundsOf(positions) {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < positions.length; i += 3)
		for (let c = 0; c < 3; c++) {
			if (positions[i + c] < min[c]) min[c] = positions[i + c];
			if (positions[i + c] > max[c]) max[c] = positions[i + c];
		}
	return min[0] === Infinity ? { min: [0, 0, 0], max: [0, 0, 0] } : { min, max };
}

/**
 * Normals per corner: a corner takes the area-weighted normals of the triangles around its position
 * that face within HARD_DEG of its own triangle; corners with the same position, normal and uv share
 * one vertex. So flat faces stay flat, curved walls stay smooth, and rims stay sharp.
 * @param {ArrayLike<number>} positions @param {ArrayLike<number>} indices @param {ArrayLike<number> | null} [uvs]
 * @returns {{positions: Float32Array, normals: Float32Array, uvs: Float32Array | null, indices: Uint32Array}}
 */
export function splitNormals(positions, indices, uvs = null, hardDeg = HARD_DEG) {
	const cos = Math.cos((hardDeg * Math.PI) / 180);
	const tris = Math.floor(indices.length / 3);
	const fn = new Float64Array(tris * 3); // area-weighted face normals
	/** position key -> triangles touching it @type {Map<string, number[]>} */
	const around = new Map();
	const key = (/** @type {number} */ v) => `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}`;
	for (let t = 0; t < tris; t++) {
		const i = indices[t * 3], j = indices[t * 3 + 1], k = indices[t * 3 + 2];
		const ux = positions[j * 3] - positions[i * 3], uy = positions[j * 3 + 1] - positions[i * 3 + 1], uz = positions[j * 3 + 2] - positions[i * 3 + 2];
		const vx = positions[k * 3] - positions[i * 3], vy = positions[k * 3 + 1] - positions[i * 3 + 1], vz = positions[k * 3 + 2] - positions[i * 3 + 2];
		fn[t * 3] = uy * vz - uz * vy;
		fn[t * 3 + 1] = uz * vx - ux * vz;
		fn[t * 3 + 2] = ux * vy - uy * vx;
		for (const v of [i, j, k]) {
			const kk = key(v);
			const list = around.get(kk);
			if (list) list.push(t);
			else around.set(kk, [t]);
		}
	}
	const unit = (/** @type {number} */ t) => {
		const x = fn[t * 3], y = fn[t * 3 + 1], z = fn[t * 3 + 2];
		const l = Math.hypot(x, y, z) || 1;
		return [x / l, y / l, z / l];
	};
	/** @type {number[]} */ const outP = [];
	/** @type {number[]} */ const outN = [];
	/** @type {number[]} */ const outU = [];
	/** @type {number[]} */ const outI = [];
	/** @type {Map<string, number>} */
	const seen = new Map();
	for (let t = 0; t < tris; t++) {
		const mine = unit(t);
		for (let c = 0; c < 3; c++) {
			const v = indices[t * 3 + c];
			let nx = 0, ny = 0, nz = 0;
			for (const o of around.get(key(v)) ?? [t]) {
				const u = unit(o);
				if (u[0] * mine[0] + u[1] * mine[1] + u[2] * mine[2] < cos) continue;
				nx += fn[o * 3];
				ny += fn[o * 3 + 1];
				nz += fn[o * 3 + 2];
			}
			const l = Math.hypot(nx, ny, nz) || 1;
			const n = [nx / l, ny / l, nz / l];
			const uv = uvs ? [uvs[v * 2], uvs[v * 2 + 1]] : [];
			const k = `${key(v)}|${n.map((x) => x.toFixed(4)).join(',')}|${uv.join(',')}`;
			let id = seen.get(k);
			if (id === undefined) {
				id = outP.length / 3;
				seen.set(k, id);
				outP.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
				outN.push(n[0], n[1], n[2]);
				if (uvs) outU.push(uv[0], uv[1]);
			}
			outI.push(id);
		}
	}
	return { positions: Float32Array.from(outP), normals: Float32Array.from(outN), uvs: uvs ? Float32Array.from(outU) : null, indices: Uint32Array.from(outI) };
}

/**
 * A one-mesh .glb (positions, normals, optional uvs, uint32 indices, one grey PBR material).
 * @param {{positions: Float32Array, normals: Float32Array, uvs: Float32Array | null, indices: Uint32Array}} m
 * @param {{name?: string, color?: number[]}} [opts]
 * @returns {Uint8Array}
 */
export function writeGlb(m, opts = {}) {
	const { min, max } = boundsOf(m.positions);
	/** @type {Uint8Array[]} */
	const chunks = [];
	let offset = 0;
	const views = [];
	const add = (/** @type {ArrayBufferView} */ arr, /** @type {number} */ target) => {
		const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
		views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
		chunks.push(bytes);
		offset += bytes.byteLength;
		const pad = (4 - (offset % 4)) % 4;
		if (pad) {
			chunks.push(new Uint8Array(pad));
			offset += pad;
		}
		return views.length - 1;
	};
	const count = m.positions.length / 3;
	const accessors = [
		{ bufferView: add(m.positions, 34962), componentType: 5126, count, type: 'VEC3', min, max },
		{ bufferView: add(m.normals, 34962), componentType: 5126, count, type: 'VEC3' }
	];
	/** @type {Record<string, number>} */
	const attributes = { POSITION: 0, NORMAL: 1 };
	if (m.uvs && m.uvs.length === count * 2) {
		accessors.push({ bufferView: add(m.uvs, 34962), componentType: 5126, count, type: 'VEC2' });
		attributes.TEXCOORD_0 = accessors.length - 1;
	}
	accessors.push({ bufferView: add(m.indices, 34963), componentType: 5125, count: m.indices.length, type: 'SCALAR' });
	const name = String(opts.name ?? 'Parametric part');
	const json = {
		asset: { version: '2.0', generator: 'parametric-modelling' },
		scene: 0,
		scenes: [{ nodes: [0] }],
		nodes: [{ mesh: 0, name }],
		meshes: [{ name, primitives: [{ attributes, indices: accessors.length - 1, material: 0, mode: 4 }] }],
		materials: [{ name: 'Part', pbrMetallicRoughness: { baseColorFactor: opts.color ?? [0.72, 0.74, 0.77, 1], metallicFactor: 0.05, roughnessFactor: 0.55 } }],
		buffers: [{ byteLength: offset }],
		bufferViews: views,
		accessors
	};
	let text = new TextEncoder().encode(JSON.stringify(json));
	const jpad = (4 - (text.byteLength % 4)) % 4;
	if (jpad) {
		const padded = new Uint8Array(text.byteLength + jpad).fill(0x20);
		padded.set(text);
		text = padded;
	}
	const total = 12 + 8 + text.byteLength + 8 + offset;
	const out = new Uint8Array(total);
	const dv = new DataView(out.buffer);
	dv.setUint32(0, 0x46546c67, true);
	dv.setUint32(4, 2, true);
	dv.setUint32(8, total, true);
	dv.setUint32(12, text.byteLength, true);
	dv.setUint32(16, 0x4e4f534a, true);
	out.set(text, 20);
	let at = 20 + text.byteLength;
	dv.setUint32(at, offset, true);
	dv.setUint32(at + 4, 0x004e4942, true);
	at += 8;
	for (const c of chunks) {
		out.set(c, at);
		at += c.byteLength;
	}
	return out;
}
