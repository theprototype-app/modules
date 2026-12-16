// sculpt-part: the module entry, bundled to module.js (npm run build:sculpt-part).
// A "Sculpt part" node holds a recipe ("box | bevel 0.05 | shell 0.02"). When the recipe changes,
// ONE peer (the builder) runs it through sculta (GPL, WASM, in a Web Worker shipped as this
// module's own asset) and hands the .glb to core with api.placeModel: the mesh is then an ordinary
// scene object, replicated, saved, one undo step, seen by peers that do not have this module.
// The node keeps the placed object's uuid (`part`) and the recipe it was built from (`built`).
// Core never imports sculta: this module carries it.

import { toScript, shortError } from './recipe.js';
import { makeWorkerClient } from './workerClient.js';

const TYPE = 'sculptpart';
const HELLO_MS = 1500;

/** filled by register(); the node row is made before it runs */
const live = { /** @type {null | ((id: string) => any)} */ debug: null };

export const nodeRow = {
	type: TYPE,
	group: 'Modules',
	label: 'Sculpt part',
	def: {
		doc: 'Builds a solid part from a recipe and places it in the scene. Recipe: a shape, then steps after |, e.g. "box | bevel 0.05 | shell 0.02" or "cyl 0.3 1 | cut sphere 0.35". Shapes: box, sphere, cyl, cone, torus. Steps: bevel, shell, cut, union, intersect, move, rotate, scale, subsurf. Sculta code with ( ) also works.',
		// part (placed object uuid), built (the recipe it came from) and lift (how far its origin sits above
		// its base) are written by the module; left out of params so the Properties panel shows no row for them
		params: { recipe: 'box | bevel 0.05', name: 'Sculpted part', status: '' },
		outputs: { part: { id: 'part', type: 'object' } },
		/** @param {any} _inputs @param {Record<string, any>} params */
		eval: (_inputs, params) => ({ part: params.part || undefined })
	}
};

export default {
	id: 'sculpt-part',
	name: 'Sculpt part',
	version: '1.0.0',
	sdk: 2,
	description: 'A Sculpt part node: type a recipe like "box | bevel 0.05 | shell 0.02" and a solid part appears in the scene. Built with sculta (GPL) in a Web Worker.',
	provides: { nodes: [nodeRow] },

	/** @param {any} api */
	register(api) {
		if (typeof api.placeModel !== 'function' || typeof api.assetUrl !== 'function' || !api.flow?.onChange) {
			api.toast('Sculpt part needs a newer app build (api.placeModel is missing).');
			return;
		}
		const client = makeWorkerClient(api);
		const me = () => String(api.peerId?.() ?? 'local');
		/** peers that have this module, by id -> last heard */
		const heard = new Map();
		/** node id -> the recipe being built now */
		const building = new Map();
		const log = /** @type {{node: string, recipe: string, ok: boolean, text: string}[]} */ ([]);

		/** the builder: the lowest id among me and the peers in the room that have this module */
		function builder() {
			const roster = new Set((api.peerIds?.() ?? []).map(String));
			let best = me();
			for (const id of heard.keys()) {
				if (roster.size && !roster.has(id)) continue;
				if (id < best) best = id;
			}
			return best;
		}

		api.onMessage?.((/** @type {any} */ msg) => {
			if (msg?.op !== 'here' || !msg.from || msg.from === me()) return;
			const isNew = !heard.has(msg.from);
			heard.set(String(msg.from), Date.now());
			if (isNew && !msg.reply) api.send({ op: 'here', from: me(), reply: true });
			scan();
		});
		api.send?.({ op: 'here', from: me() });

		/** @param {string} uuid */
		function positionOf(uuid) {
			const o = uuid ? api.objectsGroup?.()?.getObjectByProperty?.('uuid', uuid) : null;
			return o ? o.position.toArray() : null;
		}

		/** @param {any} node */
		async function build(node) {
			const recipe = String(node.data?.recipe ?? '');
			building.set(node.id, recipe);
			try {
				const code = toScript(recipe);
				const out = await client.build(code);
				// sculta is Z-up and its glb is already Y-up; rest the part on the floor (or where the last one stood)
				const raw = -(out.bboxMin[2] ?? 0);
				const lift = Number.isFinite(raw) ? raw : 0;
				// a rebuild keeps the old part's base point (its origin minus its lift), even if a person moved it
				const old = positionOf(node.data?.part);
				const at = old ? [old[0], old[1] - (Number(node.data?.lift) || 0) + lift, old[2]] : [0, lift, 0];
				const uuid = await api.placeModel(out.glb, { name: String(node.data?.name || 'Sculpted part'), at });
				const status = `ok: ${out.tris} triangles${out.watertight ? ', closed' : ', NOT closed'}`;
				api.flow.setNodeData(node.id, { part: String(uuid ?? ''), built: recipe, lift, status });
				log.push({ node: node.id, recipe, ok: true, text: status });
			} catch (error) {
				const text = shortError(/** @type {any} */ (error)?.message ?? error);
				api.flow.setNodeData(node.id, { built: recipe, status: 'error: ' + text });
				api.toast(`Sculpt part: ${text}`);
				log.push({ node: node.id, recipe, ok: false, text });
			} finally {
				building.delete(node.id);
			}
			scan();
		}

		function scan() {
			const nodes = api.flow.nodes(TYPE);
			if (!nodes.length || builder() !== me()) return;
			for (const n of nodes) {
				const recipe = String(n.data?.recipe ?? '');
				if (building.has(n.id) || recipe === String(n.data?.built ?? '')) continue;
				build(n);
			}
		}

		api.flow.onChange(scan);
		// a peer that left drops out of `heard` by the roster check; re-check now and then so the next builder takes over
		const timer = setInterval(scan, HELLO_MS);
		api.onUnload(() => clearInterval(timer));
		scan();

		live.debug = () => ({ me: me(), builder: builder(), heard: [...heard.keys()], building: [...building.keys()], worker: client.stats, log: log.slice(-10) });
		// test/debug hook (never serialized)
		if (typeof window !== 'undefined') /** @type {any} */ (window).__sculptPart = { debug: () => live.debug?.('') };
	}
};
