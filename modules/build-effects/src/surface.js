// The real surface of an object, read as triangles with the colour you see on them.

import { isDrawable } from './stage.js';

/** textures are read at this size at most */
const TEXTURE_SIZE = 256;
const GREY = [0.6, 0.6, 0.62];
const linear = (/** @type {number} */ c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** @type {WeakMap<any, any>} image -> pixels or null (cannot be read) */
const pixelCache = new WeakMap();

/** A texture's pixels, small. null = unreadable (another site's image, a compressed one). @param {any} texture */
export function readTexture(texture) {
	const image = texture?.image;
	if (!image || typeof image !== 'object') return null;
	if (pixelCache.has(image)) return pixelCache.get(image);
	let out = null;
	try {
		const w = image.naturalWidth || image.videoWidth || image.width || 0;
		const h = image.naturalHeight || image.videoHeight || image.height || 0;
		if (!w || !h) return null; // still loading: ask again
		if (image.data) {
			// a data texture: only plain RGBA
			if (!texture.isCompressedTexture && image.data.length === w * h * 4) {
				const scale = image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray ? 1 / 255 : image.data instanceof Float32Array ? 1 : 0;
				if (scale) out = { w, h, data: image.data, scale };
			}
		} else if (!texture.isCompressedTexture) {
			const k = Math.min(1, TEXTURE_SIZE / Math.max(w, h));
			const cw = Math.max(1, Math.round(w * k));
			const ch = Math.max(1, Math.round(h * k));
			const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cw, ch) : document.createElement('canvas');
			canvas.width = cw;
			canvas.height = ch;
			const pen = /** @type {any} */ (canvas.getContext('2d', { willReadFrequently: true }));
			pen.drawImage(image, 0, 0, cw, ch);
			out = { w: cw, h: ch, data: pen.getImageData(0, 0, cw, ch).data, scale: 1 / 255 };
		}
	} catch {
		out = null;
	}
	pixelCache.set(image, out);
	return out;
}

/** three's wrap modes @param {number} v @param {number} mode */
function wrap(v, mode) {
	if (mode === 1000) return v - Math.floor(v);
	if (mode === 1002) {
		const w = Math.abs(v % 2);
		return w > 1 ? 2 - w : w;
	}
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** What one material looks like, ready to ask per point. @param {any} material */
function paintOf(material) {
	const m = material ?? {};
	const base = m.color?.isColor ? [m.color.r, m.color.g, m.color.b] : [...GREY];
	const k = m.emissive?.isColor && !m.emissiveMap ? (m.emissiveIntensity ?? 1) : 0;
	const glow = k ? [m.emissive.r * k, m.emissive.g * k, m.emissive.b * k] : null;
	const map = m.map?.isTexture ? m.map : null;
	const pixels = map ? readTexture(map) : null;
	if (map && pixels && map.matrixAutoUpdate) map.updateMatrix();
	return {
		base,
		glow,
		map: pixels ? map : null,
		pixels,
		srgb: map?.colorSpace === 'srgb',
		uv: map?.channel ? 'uv' + map.channel : 'uv',
		vertex: !!m.vertexColors,
		cut: m.alphaTest > 0 ? m.alphaTest : m.transparent ? 0.05 : 0,
		drawn: m.visible !== false && !(m.transparent && m.opacity < 0.03)
	};
}

/** every drawable that shows, itself included; hidden branches are left alone @param {any} root @returns {any[]} */
export function drawablesOf(root) {
	/** @type {any[]} */
	const out = [];
	const walk = (/** @type {any} */ o) => {
		if (!o.visible) return;
		if (isDrawable(o)) out.push(o);
		for (const child of o.children) walk(child);
	};
	if (root) walk(root);
	return out;
}
/** @param {any} root */
export function hasLight(root) {
	let found = false;
	root?.traverse?.((/** @type {any} */ o) => {
		if (o.isLight) found = true;
	});
	return found;
}

/**
 * An object's triangles in its own frame (place and turn taken off, scale kept).
 * @param {any} THREE @param {any} root @param {any} toLocal Matrix4 world -> frame
 * @returns {import('./core.js').Triangles & { roughness: number, metalness: number, shadow: boolean }}
 */
export function trianglesOf(THREE, root, toLocal) {
	/** @type {any[]} */
	const parts = [];
	let total = 0;
	let rough = 0;
	let metal = 0;
	let seen = 0;
	let shadow = false;
	const instance = new THREE.Matrix4();
	for (const mesh of drawablesOf(root)) {
		const position = mesh.isMesh ? mesh.geometry?.attributes?.position : null;
		if (!position) continue;
		const index = mesh.geometry.index;
		const range = mesh.geometry.drawRange ?? { start: 0, count: Infinity };
		const corners = Math.min(index ? index.count : position.count, range.start + range.count) - range.start;
		const each = Math.floor(corners / 3);
		if (each < 1) continue;
		const copies = mesh.isInstancedMesh ? mesh.count : 1;
		if (!copies) continue;
		const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		for (const m of materials.slice(0, 8)) {
			rough += m?.roughness ?? 0.7;
			metal += m?.metalness ?? 0;
			seen++;
		}
		shadow = shadow || !!mesh.castShadow;
		parts.push({
			mesh,
			position,
			index,
			start: range.start,
			each,
			copies,
			from: total,
			to: total + each * copies,
			world: new THREE.Matrix4().multiplyMatrices(toLocal, mesh.matrixWorld),
			paints: materials.map(paintOf),
			// a mirrored object turns its triangles round; a material may show only their back
			turned: (mesh.matrixWorld.determinant() < 0 ? -1 : 1) * (materials[0]?.side === THREE.BackSide ? -1 : 1),
			groups: Array.isArray(mesh.material) ? mesh.geometry.groups : null,
			bends: !!(mesh.isSkinnedMesh || (mesh.morphTargetInfluences?.length && mesh.geometry.morphAttributes?.position)),
			colors: mesh.geometry.attributes.color ?? null,
			tint: mesh.isInstancedMesh ? mesh.instanceColor : null
		});
		total += each * copies;
	}

	let at = 0;
	const partOf = (/** @type {number} */ i) => {
		if (parts[at] && i >= parts[at].from && i < parts[at].to) return parts[at];
		at = parts.findIndex((p) => i < p.to);
		return parts[at];
	};
	const corner = (/** @type {any} */ p, /** @type {number} */ k) => (p.index ? p.index.getX(p.start + k) : p.start + k);
	const v = new THREE.Vector3();
	const matrix = new THREE.Matrix4();
	let matrixFor = '';

	// the triangle colour() was asked about last
	let last = -1;
	/** @type {any} */ let paint = null;
	/** @type {any} */ let part = null;
	const ids = [0, 0, 0];
	const uvs = [0, 0, 0, 0, 0, 0];
	const tint = [1, 1, 1];
	const cols = [1, 1, 1, 1, 1, 1, 1, 1, 1];
	/** @type {any} */ let uvAttr = null;
	/** @param {number} i */
	function open(i) {
		last = i;
		part = partOf(i);
		const local = (i - part.from) % part.each;
		const copy = Math.floor((i - part.from) / part.each);
		let which = 0;
		if (part.groups) {
			const c = part.start + local * 3;
			const group = part.groups.find((/** @type {any} */ g) => c >= g.start && c < g.start + g.count);
			if (!group) return void (paint = null);
			which = group.materialIndex ?? 0;
		}
		paint = part.paints[which] ?? null;
		if (!paint?.drawn) return void (paint = null);
		for (let k = 0; k < 3; k++) ids[k] = corner(part, local * 3 + k);
		for (let k = 0; k < 3; k++) tint[k] = part.tint ? part.tint.array[copy * 3 + k] : 1;
		uvAttr = paint.map ? (part.mesh.geometry.attributes[paint.uv] ?? null) : null;
		if (uvAttr)
			for (let k = 0; k < 3; k++) {
				uvs[k * 2] = uvAttr.getX(ids[k]);
				uvs[k * 2 + 1] = uvAttr.getY(ids[k]);
			}
		const c = paint.vertex ? part.colors : null;
		for (let k = 0; k < 3; k++) {
			cols[k * 3] = c ? c.getX(ids[k]) : 1;
			cols[k * 3 + 1] = c ? c.getY(ids[k]) : 1;
			cols[k * 3 + 2] = c ? c.getZ(ids[k]) : 1;
		}
	}

	return {
		count: total,
		roughness: seen ? Math.max(0.25, rough / seen) : 0.7,
		metalness: seen ? metal / seen : 0,
		shadow,
		side: (i) => partOf(i)?.turned ?? 1,
		tri(i, out) {
			const p = partOf(i);
			if (!p) return false;
			const local = (i - p.from) % p.each;
			const copy = Math.floor((i - p.from) / p.each);
			const key = p.from + '/' + copy;
			if (matrixFor !== key) {
				matrixFor = key;
				matrix.copy(p.world);
				if (p.copies > 1 || p.mesh.isInstancedMesh) {
					p.mesh.getMatrixAt(copy, instance);
					matrix.multiply(instance);
				}
			}
			for (let k = 0; k < 3; k++) {
				const id = corner(p, local * 3 + k);
				if (p.bends) p.mesh.getVertexPosition(id, v);
				else v.fromBufferAttribute(p.position, id);
				v.applyMatrix4(matrix);
				out[k * 3] = v.x;
				out[k * 3 + 1] = v.y;
				out[k * 3 + 2] = v.z;
			}
			return true;
		},
		colour(i, w0, w1, w2, out) {
			if (i !== last) open(i);
			if (!paint) return false;
			for (let k = 0; k < 3; k++) out[k] = paint.base[k] * tint[k] * (cols[k] * w0 + cols[3 + k] * w1 + cols[6 + k] * w2);
			if (uvAttr) {
				const px = paint.pixels;
				const e = paint.map.matrix.elements;
				const u0 = uvs[0] * w0 + uvs[2] * w1 + uvs[4] * w2;
				const v0 = uvs[1] * w0 + uvs[3] * w1 + uvs[5] * w2;
				const u = wrap(e[0] * u0 + e[3] * v0 + e[6], paint.map.wrapS);
				let y = wrap(e[1] * u0 + e[4] * v0 + e[7], paint.map.wrapT);
				// pixel rows run down for a picture that is flipped on its way to the GPU
				if (paint.map.flipY) y = 1 - y;
				const at4 = (Math.min(px.h - 1, Math.floor(y * px.h)) * px.w + Math.min(px.w - 1, Math.floor(u * px.w))) * 4;
				if (paint.cut && px.data[at4 + 3] * px.scale < paint.cut) return false;
				for (let k = 0; k < 3; k++) {
					const c = px.data[at4 + k] * px.scale;
					out[k] *= paint.srgb ? linear(c) : c;
				}
			}
			if (paint.glow) for (let k = 0; k < 3; k++) out[k] = Math.min(1, out[k] + paint.glow[k]);
			return true;
		}
	};
}

/** What the cubes of an object depend on; a change means reading it again. @param {any} root @returns {string} */
export function signatureOf(root) {
	const out = [];
	const round = (/** @type {number} */ v) => Math.round(v * 1000);
	const s = root.matrixWorld.elements;
	out.push(round(Math.hypot(s[0], s[1], s[2])), round(Math.hypot(s[4], s[5], s[6])), round(Math.hypot(s[8], s[9], s[10])));
	for (const o of drawablesOf(root)) {
		const g = o.geometry;
		out.push(o.uuid.slice(0, 8), g?.uuid?.slice(0, 8), g?.attributes?.position?.version, g?.index?.count, o.isInstancedMesh ? o.count : 0);
		if (o !== root) out.push(...o.matrix.elements.slice(0, 15).map(round));
		for (const m of Array.isArray(o.material) ? o.material : [o.material])
			out.push(m?.uuid?.slice(0, 8), m?.color?.getHex?.(), m?.emissive?.getHex?.(), m?.map?.uuid?.slice(0, 8), m?.map?.version, m?.map?.image?.width ?? 0);
	}
	return out.join(',');
}
