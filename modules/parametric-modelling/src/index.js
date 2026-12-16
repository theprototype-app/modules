// parametric-modelling: the module entry, bundled to module.js (npm run build:parametric-modelling).
// A "Sculpt part" node holds a recipe ("box | bevel 0.05 | shell 0.02"). The RECIPE is the part:
// it is what the node stores, saves and sends to peers. While the node is LIVE, every peer that has
// this module builds the mesh itself from the recipe (sculta, GPL, WASM, in this module's own Web
// Worker) into a module scene group: the mesh never travels, is never saved and is never an undo
// step. Each number in the recipe is a slider in the node's Properties (core's per-node controls);
// a drag previews here, latest build wins, and the drag end is one undo step (core records it).
// "Bake" (data.bake = true, the Properties toggle or the assistant's update_flow_nodes) has ONE peer
// (the builder) place the mesh with api.placeModel: from then on it is an ordinary shared mesh and
// the node stops being live (`baked` names the mesh; undo the bake and the live part comes back).
// Core never imports sculta: this module carries it.

import { toScript, shortError } from './recipe.js';
import { stepControls } from './steps.js';
import { makeWorkerClient } from './workerClient.js';
import { makeLatestWins } from './latest.js';

const TYPE = 'parametricpart';
const GROUP = 'parametric-live';
const HELLO_MS = 1500;
const STATUS_QUIET_MS = 400;

/** filled by register(); the node row is made before it runs */
const live = { /** @type {null | (() => any)} */ debug: null };

/** @param {any} data the node's data @returns {any[]} its Properties rows beyond `params` */
export function controlsFor(data) {
	const rows = /** @type {any[]} */ (stepControls(data?.recipe));
	rows.push({
		key: 'bake',
		kind: 'toggle',
		label: 'Bake to a mesh',
		group: 'Bake',
		value: false,
		doc: 'Places the part as a normal mesh; the node stops rebuilding it.',
		write: (/** @type {any} */ v) => (v ? { bake: true } : null)
	});
	return rows;
}

export const nodeRow = {
	type: TYPE,
	group: 'Modules',
	label: 'Sculpt part',
	def: {
		doc: 'A live solid part from a recipe: a shape, then steps after |, e.g. "box 1 1 2 | bevel 0.05 | cut sphere 0.6". Shapes: box, sphere, cyl, cone, torus. Steps: bevel, shell, cut, union, move, rotate, scale, subsurf. Each number is a slider. Set bake: true to turn it into a normal mesh.',
		// written by the module, never by a person: status (the builder's last result, no undo step),
		// baked (the placed mesh's uuid). Left out of params so Properties shows no edit row for baked
		params: { recipe: 'box | bevel 0.05', name: 'Parametric part', status: '' },
		controlsFor,
		outputs: { part: { id: 'part', type: 'object' } },
		/** @param {any} _inputs @param {Record<string, any>} params */
		eval: (_inputs, params) => ({ part: params.baked || undefined })
	}
};

export default {
	id: 'parametric-modelling',
	name: 'Sculpt part',
	version: '1.1.0',
	sdk: 2,
	description: 'A Sculpt part node: type a recipe like "box | bevel 0.05 | shell 0.02", drag its numbers, and a solid part follows live; Bake makes it a normal mesh. Built with sculta (GPL) in a Web Worker.',
	provides: { nodes: [nodeRow] },

	/** @param {any} api */
	register(api) {
		if (typeof api.placeModel !== 'function' || typeof api.assetUrl !== 'function' || !api.flow?.onChange || !api.THREE) {
			api.toast('Sculpt part needs a newer app build (api.placeModel is missing).');
			return;
		}
		const THREE = api.THREE;
		const client = makeWorkerClient(api);
		const me = () => String(api.peerId?.() ?? 'local');
		/** peers that have this module, by id -> last heard */
		const heard = new Map();
		const log = /** @type {{node: string, recipe: string, ok: boolean, text: string}[]} */ ([]);

		// ---- the live parts: one mesh per live node, in this module's own scene-root group -----
		const group = new THREE.Group();
		group.name = GROUP;
		api.scene?.()?.add(group);
		api.registerSystemGroup?.(GROUP);
		api.registerListedGroup?.(GROUP, { label: 'Sculpt parts (live)' });
		const material = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.55, metalness: 0.05 });
		/** node id -> its live mesh and the build it shows
		 * @type {Map<string, {mesh: any, recipe: string, lift: number, glb: Uint8Array, tris: number, watertight: boolean, size: number[]}>} */
		const shown = new Map();
		/** node id -> the last recipe asked for (a failing recipe is not asked again until it changes) */
		const tried = new Map();
		/** node id -> the last status this peer computed */
		const statusOf = new Map();
		/** nodes being baked here */
		const baking = new Set();
		/** status writes waiting for the drag to settle, by node id */
		const statusTimers = new Map();

		/** @param {string} id */
		function removeLive(id) {
			const s = shown.get(id);
			if (s) {
				group.remove(s.mesh);
				s.mesh.geometry.dispose();
				shown.delete(id);
			}
			tried.delete(id);
			latest.drop(id);
		}
		api.onSceneClear?.(() => {
			for (const id of [...shown.keys()]) removeLive(id);
		});
		api.onUnload(() => {
			for (const id of [...shown.keys()]) removeLive(id);
			material.dispose();
			for (const t of statusTimers.values()) clearTimeout(t);
		});

		/** the builder (bakes, writes status): the lowest id among me and the room's peers that have this module */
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

		/** @param {string} id */
		const nodeById = (id) => api.flow.nodes(TYPE).find((/** @type {any} */ n) => n.id === id) ?? null;
		/** @param {any} node does the node's baked mesh exist in the scene */
		const isBaked = (node) => {
			const uuid = node?.data?.baked;
			return !!uuid && !!api.objectsGroup?.()?.getObjectByProperty?.('uuid', String(uuid));
		};
		/** @param {any} node @returns {number[]} where the part's base sits */
		const baseOf = (node) => {
			const at = node?.data?.at;
			return Array.isArray(at) && at.length === 3 && at.every(Number.isFinite) ? at : [0, 0, 0];
		};

		/** status goes to the node from the builder only, once the recipe stops changing, and never as an undo step
		 * @param {string} id @param {string} text */
		function noteStatus(id, text) {
			statusOf.set(id, text);
			if (builder() !== me()) return;
			clearTimeout(statusTimers.get(id));
			statusTimers.set(
				id,
				setTimeout(() => {
					statusTimers.delete(id);
					const node = nodeById(id);
					const now = statusOf.get(id);
					if (node && now !== undefined && node.data?.status !== now) api.flow.setNodeData(id, { status: now }, { history: false });
				}, STATUS_QUIET_MS)
			);
		}

		const latest = makeLatestWins(
			(_id, recipe) => client.build(toScript(recipe)),
			(id, recipe, out, error) => {
				const node = nodeById(id);
				if (!node || isBaked(node)) return removeLive(id);
				if (error) {
					// the last good part stays; the node says why this recipe failed
					const text = shortError(/** @type {any} */ (error)?.message ?? error);
					log.push({ node: id, recipe, ok: false, text });
					if (builder() === me() && statusOf.get(id) !== 'error: ' + text) api.toast(`Sculpt part: ${text}`);
					noteStatus(id, 'error: ' + text);
					return;
				}
				const geometry = new THREE.BufferGeometry();
				geometry.setAttribute('position', new THREE.BufferAttribute(out.positions, 3));
				geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
				geometry.computeVertexNormals();
				geometry.computeBoundingBox();
				const box = geometry.boundingBox;
				const lift = Number.isFinite(box.min.y) ? -box.min.y : 0;
				let s = shown.get(id);
				if (s) {
					// REPLACE: the same mesh object takes the new shape (no second part, no flicker)
					s.mesh.geometry.dispose();
					s.mesh.geometry = geometry;
				} else {
					const mesh = new THREE.Mesh(geometry, material);
					mesh.name = 'Sculpt part (live)';
					mesh.userData.sculptNode = id;
					mesh.castShadow = mesh.receiveShadow = true;
					group.add(mesh);
					s = /** @type {any} */ ({ mesh });
					shown.set(id, /** @type {any} */ (s));
				}
				const at = baseOf(node);
				s.mesh.position.set(at[0], at[1] + lift, at[2]);
				Object.assign(s, {
					recipe,
					lift,
					glb: out.glb,
					tris: out.tris,
					watertight: out.watertight,
					size: [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]
				});
				api.requestRender?.();
				const text = `live: ${out.tris} triangles${out.watertight ? ', closed' : ', NOT closed'}`;
				log.push({ node: id, recipe, ok: true, text });
				noteStatus(id, text);
			}
		);

		/** Bake on the builder: place the shown build (or build it now) as an ordinary mesh @param {any} node */
		async function bake(node) {
			const id = node.id;
			baking.add(id);
			const recipe = String(node.data?.recipe ?? '');
			try {
				let s = shown.get(id);
				const out = s && s.recipe === recipe ? s : await client.build(toScript(recipe));
				const lift = s && s.recipe === recipe ? s.lift : -(out.bboxMin?.[2] ?? 0);
				const at = baseOf(node);
				const uuid = await api.placeModel(out.glb, { name: String(node.data?.name || 'Parametric part'), at: [at[0], at[1] + (Number.isFinite(lift) ? lift : 0), at[2]] });
				const status = `baked: ${out.tris} triangles${out.watertight ? ', closed' : ', NOT closed'}`;
				api.flow.setNodeData(id, { bake: false, baked: String(uuid ?? ''), status }, { history: false });
				log.push({ node: id, recipe, ok: true, text: status });
				removeLive(id);
			} catch (error) {
				const text = shortError(/** @type {any} */ (error)?.message ?? error);
				api.flow.setNodeData(id, { bake: false, status: 'bake failed: ' + text }, { history: false });
				api.toast(`Sculpt part: ${text}`);
				log.push({ node: id, recipe, ok: false, text });
			} finally {
				baking.delete(id);
			}
		}

		/** the room as last seen: a peer that joins after our hello gets a new one (else both sides think they build) */
		let roomKey = '';
		function scan() {
			const room = (api.peerIds?.() ?? []).map(String).sort().join(',');
			if (room !== roomKey) {
				roomKey = room;
				if (room) api.send?.({ op: 'here', from: me() });
			}
			const nodes = api.flow.nodes(TYPE);
			const ids = new Set(nodes.map((/** @type {any} */ n) => n.id));
			for (const id of [...shown.keys(), ...tried.keys()]) if (!ids.has(id)) removeLive(id);
			const amBuilder = builder() === me();
			for (const n of nodes) {
				if (isBaked(n)) {
					if (shown.has(n.id) || tried.has(n.id)) removeLive(n.id);
					continue;
				}
				if (n.data?.bake === true) {
					if (amBuilder && !baking.has(n.id)) bake(n);
					continue;
				}
				const recipe = String(n.data?.recipe ?? '');
				const s = shown.get(n.id);
				if (s) {
					// the base moved (node data `at`): follow it without a rebuild
					const at = baseOf(n);
					if (s.mesh.position.x !== at[0] || s.mesh.position.y !== at[1] + s.lift || s.mesh.position.z !== at[2]) s.mesh.position.set(at[0], at[1] + s.lift, at[2]);
				}
				if (tried.get(n.id) === recipe) continue;
				tried.set(n.id, recipe);
				latest.want(n.id, recipe);
			}
		}

		api.flow.onChange(scan);
		// a baked mesh removed (undo) brings the live part back; a peer that left hands over the builder role
		const timer = setInterval(scan, HELLO_MS);
		api.onUnload(() => clearInterval(timer));
		scan();

		live.debug = () => ({
			me: me(),
			builder: builder(),
			heard: [...heard.keys()],
			live: [...shown.entries()].map(([node, s]) => ({ node, recipe: s.recipe, tris: s.tris, watertight: s.watertight, size: s.size, at: s.mesh.position.toArray(), minY: s.mesh.position.y + (s.mesh.geometry.boundingBox?.min.y ?? 0) })),
			groupMeshes: group.children.length,
			baking: [...baking],
			latest: { ...latest.stats },
			worker: client.stats,
			log: log.slice(-10)
		});
		// test/debug hook (never serialized)
		if (typeof window !== 'undefined') /** @type {any} */ (window).__parametricPart = { debug: () => live.debug?.() };
	}
};
