// parametric-modelling: THE WORKER (bundled to assets/parametric-worker.js, a classic worker started from a blob).
// Holds one sculta engine (WASM). Every build runs in a FRESH session (a session keeps earlier parts)
// and is freed after. Messages {id, op, ...}; replies {id, ok, ...}.
import { loadSculta } from 'sculta-3d/edge';
import { glbTriangles } from './glb.js';

/** @type {any} */
let engine = null;

/** @param {any} msg */
async function handle(msg) {
	if (msg.op === 'init') {
		const res = await fetch(String(msg.wasmUrl ?? ''));
		engine = await loadSculta(new Uint8Array(await res.arrayBuffer()));
		return {};
	}
	if (msg.op === 'build') {
		if (!engine) throw new Error('the sculpt engine is not loaded');
		const session = engine.createSession();
		try {
			const obs = session.eval(String(msg.code ?? ''), { strict: true });
			const parts = Object.entries(obs?.parts ?? {});
			if (!obs?.ok || !parts.length) throw new Error('the recipe made no shape');
			/** @type {[number, number, number]} */
			const min = [Infinity, Infinity, Infinity];
			/** @type {[number, number, number]} */
			const max = [-Infinity, -Infinity, -Infinity];
			let tris = 0;
			let watertight = true;
			for (const [, p] of parts) {
				tris += Number(p.tris) || 0;
				watertight &&= !!p.watertight;
				for (let i = 0; i < 3; i++) {
					min[i] = Math.min(min[i], p.bbox_min?.[i] ?? 0);
					max[i] = Math.max(max[i], p.bbox_max?.[i] ?? 0);
				}
			}
			const glb = session.exportBytes('glb');
			const copy = glb.slice();
			// the triangles too, for the live preview mesh (the glb itself is only placed on Bake)
			const { positions, indices } = glbTriangles(copy);
			return { glb: copy, positions, indices, tris, watertight, parts: parts.length, bboxMin: min, bboxMax: max, transfer: [copy.buffer, positions.buffer, indices.buffer] };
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
