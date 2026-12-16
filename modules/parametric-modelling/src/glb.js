// parametric-modelling: the triangles of a sculta .glb as flat arrays, read back to check and re-write it (mesh.js). sculta's glb is Y-up already, one node per part, with no
// node transforms; every mesh primitive is merged. Pure (test/run.mjs reads a real build with it).

/**
 * @param {Uint8Array} glb
 * @returns {{positions: Float32Array, indices: Uint32Array, uvs: Float32Array | null}}
 */
export function glbTriangles(glb) {
	const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	if (glb.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
	const jsonLen = dv.getUint32(12, true);
	const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
	const binStart = 20 + jsonLen + 8;
	/** @param {number} i @returns {number[]} */
	const read = (i) => {
		const a = json.accessors?.[i];
		const bv = a && json.bufferViews?.[a.bufferView];
		if (!bv) throw new Error('glb accessor ' + i + ' has no data');
		const per = /** @type {Record<string, number>} */ ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[a.type] ?? 1;
		const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
		const stride = bv.byteStride || per * size;
		const base = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
		const out = new Array(a.count * per);
		for (let e = 0; e < a.count; e++)
			for (let c = 0; c < per; c++) {
				const at = base + e * stride + c * size;
				out[e * per + c] =
					a.componentType === 5126 ? dv.getFloat32(at, true) : a.componentType === 5125 ? dv.getUint32(at, true) : a.componentType === 5123 ? dv.getUint16(at, true) : dv.getUint8(at);
			}
		return out;
	};
	/** @type {number[]} */
	const positions = [];
	/** @type {number[]} */
	const indices = [];
	/** @type {number[]} */
	const uvs = [];
	let allUv = true;
	for (const mesh of json.meshes ?? [])
		for (const prim of mesh.primitives ?? []) {
			if (prim.mode !== undefined && prim.mode !== 4) continue; // triangles only
			const pos = read(prim.attributes.POSITION);
			const first = positions.length / 3;
			for (const v of pos) positions.push(v);
			if (prim.attributes.TEXCOORD_0 !== undefined) for (const v of read(prim.attributes.TEXCOORD_0)) uvs.push(v);
			else allUv = false;
			const idx = prim.indices !== undefined ? read(prim.indices) : [...Array(pos.length / 3).keys()];
			for (const k of idx) indices.push(first + k);
		}
	return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), uvs: allUv && uvs.length ? Float32Array.from(uvs) : null };
}
