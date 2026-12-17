// parametric-modelling: THE WORKER (bundled to assets/parametric-worker.js, a classic worker started from a blob).
// Holds one sculta engine (WASM). Every build runs in a FRESH session (a session keeps earlier parts)
// and is freed after. Messages {id, op, ...}; replies {id, ok, ...}.
import { loadSculta } from 'sculta-3d/edge';
import { glbTriangles } from './glb.js';
import { edgeCheck, boundsOf, splitNormals, writeGlb } from './mesh.js';

/** @type {any} */
let engine = null;

/** @param {any} msg */
async function handle(msg) {
	if (msg.op === 'init') {
		const res = await fetch(String(msg.wasmUrl ?? ''));
		engine = await loadSculta(new Uint8Array(await res.arrayBuffer()));
		return {};
	}
	if (msg.op === 'build' || msg.op === 'export') {
		if (!engine) throw new Error('the parametric engine is not loaded');
		const session = engine.createSession();
		try {
			const obs = session.eval(String(msg.code ?? ''), { strict: true });
			const parts = Object.keys(obs?.parts ?? {});
			if (!obs?.ok || !parts.length) throw new Error('the recipe made no shape');
			if (msg.op === 'export') {
				const format = String(msg.format ?? '');
				if (!['step', '3mf', 'stl'].includes(format)) throw new Error('unknown export format ' + format);
				const bytes = session.exportBytes(format).slice();
				return { bytes, transfer: [bytes.buffer] };
			}
			// sculta's glb read back (Y-up), checked by us, and re-written with hard edges kept sharp
			const tri = glbTriangles(session.exportBytes('glb').slice());
			const check = edgeCheck(tri.positions, tri.indices);
			const { min, max } = boundsOf(tri.positions);
			const glb = writeGlb(splitNormals(tri.positions, tri.indices, tri.uvs), { name: String(msg.name ?? 'Parametric part') });
			return { glb, tris: check.tris, closed: check.closed, check, uv: !!tri.uvs, parts: parts.length, min, max, transfer: [glb.buffer] };
		} finally {
			session.free();
		}
	}
	throw new Error('unknown op ' + msg.op);
}

self.onmessage = async (event) => {
	const msg = event.data ?? {};
	try {
		const { transfer, ...out } = /** @type {any} */ (await handle(msg));
		self.postMessage({ id: msg.id, ok: true, ...out }, transfer ?? []);
	} catch (error) {
		self.postMessage({ id: msg.id, ok: false, error: String(/** @type {any} */ (error)?.message ?? error) });
	}
};
