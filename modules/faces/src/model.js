// Between a model in the scene and the maths: every mesh in ONE upright space, at rest, whatever pose it is in now; and the moves back.
import { makeFace } from './shapes.js';

/** what is worked on at all: a model can come from anybody, and the work goes with its size */
export const LIMITS = { meshes: 200, bones: 2000, points: 200000, all: 400000, corners: 3000000 };
export const meshesOf = (root) => { const L = []; root.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) L.push(o); }); return L; };

/** a turn made of whole quarter turns: how a rig lies in its file (z up), without the pose it is in */
function quarterTurn(THREE, m) {
	const e = new THREE.Matrix4().extractRotation(m).elements, cols = [0, 1, 2].map((c) => [e[4 * c], e[4 * c + 1], e[4 * c + 2]]), out = [], used = new Set();
	for (const c of cols) { let b = -1; for (let r = 0; r < 3; r++) if (!used.has(r) && (b < 0 || Math.abs(c[r]) > Math.abs(c[b]))) b = r; used.add(b); out.push([0, 1, 2].map((r) => (r === b ? Math.sign(c[r]) || 1 : 0))); }
	return new THREE.Matrix4().makeBasis(...out.map((v) => new THREE.Vector3(...v)));
}

/** mesh -> the matrix that takes its own points to the common space */
export function restSpace(THREE, root) {
	root.updateWorldMatrix(true, true);
	const inv = root.matrixWorld.clone().invert(), skinned = meshesOf(root).find((o) => o.isSkinnedMesh), bones = skinned?.skeleton.bones ?? [], first = bones[0], place = new Map(bones.map((b, i) => [b, i]));
	const rig = first && first.matrixWorld.clone().multiply(skinned.skeleton.boneInverses[0]), up = first ? quarterTurn(THREE, inv.clone().multiply(rig)) : new THREE.Matrix4();
	const beside = first ? up.clone().multiply(rig.clone().invert()) : inv; // a part that hangs on no bone: into the space of the skin, which has none of the rig's size
	return (mesh) => {
		if (mesh.isSkinnedMesh) return up.clone().multiply(mesh.bindMatrix);
		for (let n = mesh.parent; n && n !== root; n = n.parent) { const k = place.get(n) ?? -1; if (k >= 0) return up.clone().multiply(skinned.skeleton.boneInverses[k].clone().invert()).multiply(n.matrixWorld.clone().invert()).multiply(mesh.matrixWorld); }
		return beside.clone().multiply(mesh.matrixWorld);
	};
}

/** what is under the first of these places on the screen that has anything: { mesh, at (common space), world }, or null. The hit is found on the posed model and carried to the same spot at rest */
export function spotUnder(THREE, root, camera, places) {
	const ray = new THREE.Raycaster(), list = meshesOf(root); let hit = null; if (tooMuch(list)) return null;
	for (const o of list) if (o.isSkinnedMesh) { o.computeBoundingSphere(); if (o.boundingBox) o.computeBoundingBox(); } // as it stands now: three keeps the bounds of an older pose
	for (const { x, y } of places) { ray.setFromCamera(new THREE.Vector2(x, y), camera); if ((hit = ray.intersectObjects(list, false)[0])) break; }
	if (!hit?.face) return null;
	const { a, b, c } = hit.face, at = (i) => hit.object.getVertexPosition(i, new THREE.Vector3()), k = new THREE.Vector3();
	THREE.Triangle.getBarycoord(hit.object.worldToLocal(hit.point.clone()), at(a), at(b), at(c), k);
	const P = hit.object.geometry.attributes.position, rest = new THREE.Vector3(); [a, b, c].forEach((i, q) => rest.addScaledVector(new THREE.Vector3().fromBufferAttribute(P, i), k.getComponent(q)));
	return { mesh: hit.object, at: rest.applyMatrix4(restSpace(THREE, root)(hit.object)).toArray(), world: hit.point.clone() };
}

const numbers = (attr, w) => { const o = new Float32Array(attr.count * w); for (let i = 0; i < attr.count; i++) for (let r = 0; r < w; r++) o[w * i + r] = attr.getComponent(i, r); return o; };
/** how much each point follows the bones a name test picks */
function weights(mesh, test) {
	const o = new Float32Array(mesh.geometry.attributes.position.count), { skinIndex: J, skinWeight: W } = mesh.geometry.attributes; if (!mesh.isSkinnedMesh || !J) return o;
	const on = mesh.skeleton.bones.map((b) => test(b.name)); for (let i = 0; i < o.length; i++) for (let k = 0; k < 4; k++) if (on[J.getComponent(i, k)]) o[i] += W.getComponent(i, k); return o;
}
const JAW = (n) => /jaw|mandible/i.test(n) && !/upper/i.test(n), EAR = (side) => (n) => /ear/i.test(n) && !/(beard|gear|rear|forearm|tear|bear)/i.test(n) && new RegExp(side === 'l' ? '(left|[._-]l\\b|L\\b|L_?\\d)' : '(right|[._-]r\\b|R\\b|R_?\\d)').test(n);

const NOWHERE = 'This model has points without a proper place.';
/** why this model is not worked on, in plain words; '' = go on. Counts first, then every number once */
export function tooMuch(list) {
	let all = 0, corners = 0;
	for (const { geometry: g, skeleton } of list) { const n = g.attributes.position.count; all += n; corners += g.index?.count ?? n; if (n > LIMITS.points || (skeleton?.bones.length ?? 0) > LIMITS.bones) all = Infinity; }
	if (list.length > LIMITS.meshes || all > LIMITS.all || corners > LIMITS.corners) return 'This model is too big: at most 200,000 points in one mesh and 400,000 in all. Simplify it first.';
	for (const { geometry: g } of list) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (!(Math.abs(p.getX(i)) + Math.abs(p.getY(i)) + Math.abs(p.getZ(i)) < 1e9)) return NOWHERE; if (g.index) for (let i = 0; i < g.index.count; i++) { const v = g.index.getX(i); if (!(Number.isInteger(v) && v >= 0 && v < p.count)) return 'This model has triangles without points.'; } }
	return '';
}

/**
 * The rows api.setShapes takes, made from the clicks (points in the common space).
 * -> { rows, made: ['blink', 'snarl'], why }
 */
export function faceRows(THREE, root, clicks) {
	const list = meshesOf(root), no = tooMuch(list); if (no) return { rows: [], made: [], why: { blink: no } };
	const space = restSpace(THREE, root), all = list.map((mesh) => {
		const m = space(mesh), g = mesh.geometry, turn = new THREE.Matrix3().getNormalMatrix(m), P = g.attributes.position.clone(), N = g.attributes.normal?.clone();
		const pos = numbers(P.applyMatrix4 ? new THREE.BufferAttribute(numbers(P, 3), 3).applyMatrix4(m) : P, 3), nor = N ? numbers(new THREE.BufferAttribute(numbers(N, 3), 3).applyNormalMatrix(turn), 3) : new Float32Array(pos.length);
		const jaw = weights(mesh, JAW), ears = ['l', 'r'].map((s) => weights(mesh, EAR(s)));
		return { mesh, name: mesh.name, m, P: pos, N: nor, I: g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i), jaw, ...(ears.every((w) => w.some((v) => v > 0.3 && v < 0.6)) ? { ears } : {}) };
	});
	// once more where they lie in the model: a part can be stretched without end
	for (const q of all) for (let i = 0; i < q.P.length; i++) if (!(Math.abs(q.P[i]) < 1e9)) return { rows: [], made: [], why: { blink: NOWHERE } };
	// the skin = the mesh with the most points round the eyes that is not the eyeballs: the one that goes on well past them
	const [e0, e1] = clicks.eyes, far = Math.hypot(...e0.map((v, r) => v - e1[r])) * 1.2, near = (q) => { let n = 0; for (let i = 0; i < q.P.length; i += 3) for (const e of [e0, e1]) { const d = Math.hypot(q.P[i] - e[0], q.P[i + 1] - e[1], q.P[i + 2] - e[2]); if (d < far && d > far * 0.35) { n++; break; } } return n; };
	const skin = all.map((q) => [near(q), q]).sort((a, b) => b[0] - a[0])[0]?.[1]; if (!skin) return { rows: [], made: [], why: { blink: 'There is no skin round the eyes.' } };
	const { shapes, why } = makeFace({ skin, parts: all.filter((q) => q !== skin), clicks }), rows = new Map();
	const put = (q, name, s) => { const back = new THREE.Matrix3().setFromMatrix4(q.m).invert(), nb = new THREE.Matrix3().setFromMatrix4(q.m).transpose(), v = new THREE.Vector3(), own = q.mesh.geometry.attributes.normal, D = new Float32Array(s.D.length), N = new Float32Array(s.D.length);
		for (let i = 0; i < D.length; i += 3) { v.fromArray(s.D, i).applyMatrix3(back).toArray(D, i); if (!own || (!s.N[i] && !s.N[i + 1] && !s.N[i + 2])) continue; v.set(q.N[i] + s.N[i], q.N[i + 1] + s.N[i + 1], q.N[i + 2] + s.N[i + 2]).applyMatrix3(nb).normalize(); const k = i / 3; N[i] = v.x - own.getX(k); N[i + 1] = v.y - own.getY(k); N[i + 2] = v.z - own.getZ(k); }
		(rows.get(q.name) ?? rows.set(q.name, { mesh: q.name, shapes: [] }).get(q.name)).shapes.push({ name, position: D, ...(own ? { normal: N } : {}) }); };
	for (const [name, s] of Object.entries(shapes)) { put(skin, name, s.skin); const moved = Object.entries(s.parts).map(([n, t]) => [all.find((q) => q.name === n && q !== skin), t]).sort((a, b) => b[1].D.length - a[1].D.length).slice(0, 3); for (const [q, t] of moved) put(q, name, t); }
	return { rows: [...rows.values()], made: Object.keys(shapes).filter((n) => n !== 'blinkMid'), why };
}
