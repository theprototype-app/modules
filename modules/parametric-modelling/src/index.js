// parametric-modelling: the module entry, bundled to module.js (npm run build:parametric-modelling).
// A "Parametric part" node holds a recipe ("box 1 0.5 1 | bevel 0.05 3"). The PART is a real scene
// object: placed once by the builder (the lowest peer id that has this module) with api.placeModel,
// stamped as this module's with its recipe (userData.moduleModel.data, saved and synced with it).
// Select it, move it with the gizmo, list it, paint it: it is an object like any other. Editing the
// recipe (a node slider, the node data, or "Edit recipe" in the Inspector, which opens the recipe in
// the Code tab) rebuilds its mesh IN PLACE with api.replaceModel: same uuid, same transform.
// A slider drag previews in THIS tab only (an overlay; the part hides here) and the drag end
// commits; peers without the module see the latest mesh as a normal object.
// "Convert to mesh" keeps the recipe on the object and stops rebuilds; "Restore parametric" brings
// the recipe's mesh back. Core never imports sculta: this module carries it (GPL).

import { toScript, shortError, withStep, fmt, SHAPE_ARGS } from './recipe.js';
import { stepControls } from './steps.js';
import { makeWorkerClient } from './workerClient.js';
import { makeLatestWins } from './latest.js';
import { glbTriangles } from './glb.js';

const TYPE = 'parametricpart';
const GROUP = 'parametric-preview';
const HELLO_MS = 1500;
const MODULE_NAME = 'Parametric modelling';

/** filled by register(); the node row is made before it runs */
const live = { /** @type {null | (() => any)} */ debug: null };

/** @param {any} data the node's data @returns {any[]} its Properties rows beyond `params` */
export function controlsFor(data) {
	return /** @type {any[]} */ (stepControls(data?.recipe));
}

const SHAPES = Object.entries(SHAPE_ARGS)
	.map(([k, v]) => `${k} ${v}`)
	.join('; ');

export const NODE_DOC =
	'A parametric part: a real scene object built from a recipe (Y-up, like the app). A shape, then steps after |, e.g. "box 1 0.5 1 | bevel 0.05 3 | cut cyl 0.2 2 at 0 0.25 0". ' +
	`Shapes (centred on the object's origin; add "at x y z" and "rot x y z" in degrees to place one): ${SHAPES}. ` +
	'Steps: bevel amount [segments] (round with segments >1), shell thickness, inset amount, cut|union|intersect <shape>, move x y z, rotate x y z, scale x [y z], mirror x|y|z, array count dx dy dz, subsurf levels [crease], unwrap, decimate keep (0..1). ' +
	'Code with ( ) is raw Sculta script, which is Z-up. The part is placed once (bottom on the floor at data.at, default 0 0 0) and then moved like any object; a recipe edit rebuilds it in place. ' +
	'status: triangles, closed or NOT closed (our edge check), flat faces, size and world bounds. convert: true makes it a normal mesh (recipe kept); restore: true rebuilds it from the recipe. ' +
	'Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL).';

export const nodeRow = {
	type: TYPE,
	group: 'Modules',
	label: 'Parametric part',
	def: {
		doc: NODE_DOC,
		// written by the module, never by a person: status (the builder's last result, no undo step),
		// part (the placed object's uuid)
		params: { recipe: 'box | bevel 0.05', name: 'Parametric part', status: '' },
		controlsFor,
		outputs: { part: { id: 'part', type: 'object' } },
		/** @param {any} _inputs @param {Record<string, any>} params */
		eval: (_inputs, params) => ({ part: params.part || undefined })
	}
};

/** a short status: triangles, closed, size, world bounds @param {{tris: number, closed: boolean, check?: any}} out @param {number[] | null} size @param {{min: number[], max: number[]} | null} world */
export function statusText(out, size, world) {
	const c = out.check;
	const open = c && !out.closed ? ` (${c.open} open edges${c.overused + c.flipped ? `, ${c.overused + c.flipped} doubled or flipped` : ''})` : '';
	const flat = c?.degenerate ? `${c.degenerate} flat faces` : '';
	const v = (/** @type {number[]} */ a) => a.map(fmt).join(' ');
	return [
		`${out.tris} triangles`,
		out.closed ? 'closed' : `NOT closed${open}`,
		flat,
		size ? `size ${v(size)}` : '',
		world ? `bounds ${v(world.min)} to ${v(world.max)}` : ''
	]
		.filter(Boolean)
		.join(', ');
}

export default {
	id: 'parametric-modelling',
	name: MODULE_NAME,
	version: '1.2.0',
	sdk: 2,
	description:
		'Parametric modelling: a Parametric part node turns a recipe like "box 1 0.5 1 | bevel 0.05 3" into a real scene object you can select, move and rebuild in place; Edit recipe in the Inspector opens it in Code. Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL), in a Web Worker.',
	provides: { nodes: [nodeRow] },

	/** @param {any} api */
	register(api) {
		if (typeof api.replaceModel !== 'function' || typeof api.modelData !== 'function' || !api.flow?.onChange || !api.THREE) {
			api.toast(`${MODULE_NAME} needs a newer app build (api.replaceModel is missing).`);
			return;
		}
		const THREE = api.THREE;
		const client = makeWorkerClient(api);
		const me = () => String(api.peerId?.() ?? 'local');
		/** peers that have this module, by id -> last heard */
		const heard = new Map();
		const log = /** @type {{node: string, recipe: string, ok: boolean, text: string}[]} */ ([]);
		const previewing = (/** @type {string} */ id) => !!api.flow.previewing?.(id);
		/** @param {string} uuid */
		const objectOf = (uuid) => (uuid ? api.objectsGroup?.()?.getObjectByProperty?.('uuid', String(uuid)) ?? null : null);
		/** @param {string} id */
		const nodeById = (id) => api.flow.nodes(TYPE).find((/** @type {any} */ n) => n.id === id) ?? null;
		/** @param {string} uuid the node that owns a part, if any */
		const nodeOfPart = (uuid) => api.flow.nodes(TYPE).find((/** @type {any} */ n) => n.data?.part === uuid) ?? null;

		// ---- the local slider preview: an overlay at the part, the part hidden in this tab only ----
		const group = new THREE.Group();
		group.name = GROUP;
		api.scene?.()?.add(group);
		api.registerSystemGroup?.(GROUP);
		const material = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.55, metalness: 0.05 });
		/** node id -> {mesh, part uuid, hidden layer masks} @type {Map<string, {mesh: any, uuid: string, masks: Map<any, number>}>} */
		const overlays = new Map();

		/** @param {string} id */
		function dropOverlay(id) {
			const o = overlays.get(id);
			if (!o) return;
			group.remove(o.mesh);
			o.mesh.geometry.dispose();
			for (const [m, mask] of o.masks) m.layers.mask = mask;
			overlays.delete(id);
			api.requestRender?.();
		}

		/** @param {string} id @param {any} out a build @param {any} obj the part */
		function showOverlay(id, out, obj) {
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute('position', new THREE.BufferAttribute(out.positions, 3));
			geometry.setAttribute('normal', new THREE.BufferAttribute(out.normals, 3));
			geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
			let o = overlays.get(id);
			if (o) {
				o.mesh.geometry.dispose();
				o.mesh.geometry = geometry;
			} else {
				const mesh = new THREE.Mesh(geometry, material);
				mesh.name = 'Parametric part (preview)';
				mesh.matrixAutoUpdate = false;
				group.add(mesh);
				o = { mesh, uuid: obj.uuid, masks: new Map() };
				overlays.set(id, o);
				// layers never sync: the part hides in this tab only while the drag previews
				obj.traverse((/** @type {any} */ m) => {
					if (m.isMesh) {
						o?.masks.set(m, m.layers.mask);
						m.layers.mask = 0;
					}
				});
			}
			obj.updateWorldMatrix?.(true, false);
			o.mesh.matrix.copy(obj.matrixWorld);
			o.mesh.matrixWorldNeedsUpdate = true;
			api.requestRender?.();
		}

		api.onSceneClear?.(() => {
			for (const id of [...overlays.keys()]) dropOverlay(id);
		});
		api.onUnload(() => {
			for (const id of [...overlays.keys()]) dropOverlay(id);
			material.dispose();
		});

		/** the builder (places, rebuilds, writes status): the lowest id among me and the room's peers that have this module */
		function builder() {
			const roster = new Set((api.peerIds?.() ?? []).map(String));
			let best = me();
			for (const id of heard.keys()) {
				if (roster.size && !roster.has(id)) continue;
				if (id < best) best = id;
			}
			return best;
		}
		const amBuilder = () => builder() === me();

		api.onMessage?.((/** @type {any} */ msg) => {
			if (msg?.op !== 'here' || !msg.from || msg.from === me()) return;
			const isNew = !heard.has(msg.from);
			heard.set(String(msg.from), Date.now());
			if (isNew && !msg.reply) api.send({ op: 'here', from: me(), reply: true });
			scan();
		});
		api.send?.({ op: 'here', from: me() });

		/** @param {any} obj @returns {{min: number[], max: number[]} | null} */
		function worldBounds(obj) {
			if (!obj) return null;
			const box = new THREE.Box3().setFromObject(obj);
			return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
		}

		/** @param {string} id @param {string} text status from the builder, never an undo step */
		function noteStatus(id, text) {
			const node = nodeById(id);
			if (node && node.data?.status !== text && amBuilder()) api.flow.setNodeData(id, { status: text }, { history: false });
		}

		/** the object data rows for a build @param {string} recipe @param {string} name @param {any} out @param {any} [extra] */
		const dataOf = (recipe, name, out, extra) => ({
			recipe,
			name,
			tris: out.tris,
			closed: out.closed,
			check: out.check,
			size: out.max.map((/** @type {number} */ v, /** @type {number} */ i) => Math.round((v - out.min[i]) * 1e4) / 1e4),
			...extra
		});

		/** @param {string} recipe @param {string} name */
		const build = (recipe, name) => client.build(toScript(recipe), name);

		/** a recipe that failed to build: the node says why, the part keeps its last good mesh */
		function failed(/** @type {string} */ id, /** @type {string} */ recipe, /** @type {any} */ error) {
			const text = shortError(error?.message ?? error);
			log.push({ node: id, recipe, ok: false, text });
			const node = nodeById(id);
			if (amBuilder() && node && node.data?.status !== 'error: ' + text) api.toast(`Parametric part: ${text}`);
			noteStatus(id, 'error: ' + text);
		}

		// committed recipes (builder only): place the part once, then rebuild it in place
		const shared = makeLatestWins(
			(id, recipe) => build(recipe, String(nodeById(id)?.data?.name || 'Parametric part')),
			async (id, recipe, out, error) => {
				const node = nodeById(id);
				if (!node || String(node.data?.recipe ?? '') !== recipe || !amBuilder()) return;
				if (error) return failed(id, recipe, error);
				const name = String(node.data?.name || 'Parametric part');
				try {
					let uuid = String(node.data?.part ?? '');
					let obj = objectOf(uuid);
					if (!obj) {
						if (uuid) return; // the person deleted the part: the node does not bring it back (clear part to place anew)
						const at = Array.isArray(node.data?.at) && node.data.at.length === 3 && node.data.at.every(Number.isFinite) ? node.data.at : [0, 0, 0];
						// placed once: the bottom rests on the floor (only ever lifted, never pushed down); after this the person moves it
						const lift = out.min[1] < 0 ? -out.min[1] : 0;
						uuid = await api.placeModel(out.glb, { name, at: [at[0], at[1] + lift, at[2]], data: dataOf(recipe, name, out) });
						obj = objectOf(uuid);
						api.flow.setNodeData(id, { part: uuid }, { history: false });
					} else {
						const now = api.modelData(uuid);
						if (!now || now.converted || now.recipe === recipe) return;
						// the node edit is the undo step: the rebuild rides it (history: false)
						await api.replaceModel(uuid, out.glb, { data: dataOf(recipe, name, out), history: false });
					}
					const text = statusText(out, dataOf(recipe, name, out).size, worldBounds(objectOf(uuid)));
					log.push({ node: id, recipe, ok: true, text });
					noteStatus(id, text);
				} catch (e) {
					failed(id, recipe, e);
				}
			}
		);

		// slider previews (this tab only): an overlay, never a scene change
		const local = makeLatestWins(
			(id, recipe) => build(recipe, 'preview').then((out) => {
				// the overlay wants plain triangles: read our own glb back
				const tri = glbTriangles(out.glb);
				return { ...out, positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
			}),
			(id, recipe, out, error) => {
				const node = nodeById(id);
				if (!node || !previewing(id) || String(node.data?.recipe ?? '') !== recipe) return;
				if (error) return;
				const obj = objectOf(String(node.data?.part ?? ''));
				if (obj) showOverlay(id, out, obj);
			}
		);

		/** shared tried-recipe per node (a failing recipe is not asked again until it changes) */
		const tried = new Map();
		let roomKey = '';
		function scan() {
			const room = (api.peerIds?.() ?? []).map(String).sort().join(',');
			if (room !== roomKey) {
				roomKey = room;
				if (room) api.send?.({ op: 'here', from: me() });
			}
			const nodes = api.flow.nodes(TYPE);
			const ids = new Set(nodes.map((/** @type {any} */ n) => n.id));
			for (const id of [...overlays.keys()]) if (!ids.has(id)) dropOverlay(id);
			for (const id of [...tried.keys()]) if (!ids.has(id)) (tried.delete(id), shared.drop(id), local.drop(id));
			const building = amBuilder();
			for (const n of nodes) {
				const recipe = String(n.data?.recipe ?? '');
				if (previewing(n.id)) {
					if (objectOf(String(n.data?.part ?? ''))) local.want(n.id, recipe);
					continue;
				}
				if (overlays.has(n.id)) dropOverlay(n.id);
				if (!building) continue;
				if (n.data?.convert === true || n.data?.restore === true) {
					commandFromNode(n);
					continue;
				}
				const uuid = String(n.data?.part ?? '');
				const obj = objectOf(uuid);
				const data = obj ? api.modelData(uuid) : null;
				if (obj && (!data || data.converted || data.recipe === recipe)) {
					tried.set(n.id, recipe);
					if (data && !data.converted) refreshBounds(n, obj, data);
					continue;
				}
				if (!obj && uuid) continue;
				if (tried.get(n.id) === recipe) continue;
				tried.set(n.id, recipe);
				shared.want(n.id, recipe);
			}
		}

		/** the status follows the part when a person moves it (bounds are world) @param {any} n @param {any} obj @param {any} data */
		function refreshBounds(n, obj, data) {
			const st = String(n.data?.status ?? '');
			if (!st || st.startsWith('error') || st.startsWith('converted')) return;
			const text = statusText({ tris: data.tris, closed: data.closed, check: data.check }, data.size, worldBounds(obj));
			if (text !== st) noteStatus(n.id, text);
		}

		// ---- the object side: Edit recipe, Unwrap, Simplify, Export, Convert, Restore ----
		/** uuids whose recipe document is open in Code */
		const docs = new Set();

		/**
		 * Rebuild a part from a recipe in ONE undo step. A part a node owns: the node's recipe edit is
		 * the step (the node is the truth, so Ctrl+Z puts the recipe back and the builder follows);
		 * a part with no node (a duplicate): the object's rebuild is the step. Convert/restore keep
		 * the recipe and are always the object's step (`objectStep`).
		 * @param {string} uuid @param {string} recipe @param {{converted?: boolean, label?: string, objectStep?: boolean}} [opts]
		 * @returns {Promise<{ok: true, status: string} | {error: {message: string, line?: number}}>}
		 */
		async function applyRecipe(uuid, recipe, opts = {}) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			let out;
			try {
				out = await build(recipe, data.name || 'Parametric part');
			} catch (e) {
				const message = shortError(/** @type {any} */ (e)?.message ?? e);
				const m = /line (\d+)/.exec(message);
				return { error: { message, ...(m ? { line: Number(m[1]) } : {}) } };
			}
			const node = opts.objectStep ? null : nodeOfPart(uuid);
			const converted = opts.converted ?? false;
			if (node) tried.set(node.id, recipe);
			await api.replaceModel(uuid, out.glb, {
				data: dataOf(recipe, data.name || 'Parametric part', out, converted ? { converted: true } : {}),
				label: opts.label ?? 'Edit recipe',
				...(node ? { history: false } : {})
			});
			if (node && node.data?.recipe !== recipe) api.flow.setNodeData(node.id, { recipe });
			const status = statusText(out, dataOf(recipe, '', out).size, worldBounds(objectOf(uuid)));
			if (node) noteStatus(node.id, status);
			if (docs.has(uuid)) void api.openDocument({ key: uuid, text: recipe, apply: (/** @type {string} */ t) => applyRecipe(uuid, t), raise: false });
			return { ok: true, status };
		}

		/** convert / restore asked through node data (the assistant's update_flow_nodes) @param {any} n */
		async function commandFromNode(n) {
			const uuid = String(n.data?.part ?? '');
			const restore = n.data?.restore === true;
			api.flow.setNodeData(n.id, { convert: false, restore: false }, { history: false });
			if (!objectOf(uuid)) return noteStatus(n.id, 'error: the part is gone');
			const res = restore ? await restoreParametric(uuid) : await convertToMesh(uuid);
			if ('error' in res) noteStatus(n.id, 'error: ' + res.error.message);
		}

		/** @param {string} uuid */
		async function convertToMesh(uuid) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			if (data.converted) return { ok: true, status: 'already a mesh' };
			const res = await applyRecipe(uuid, data.recipe, { converted: true, label: 'Convert to mesh', objectStep: true });
			const node = nodeOfPart(uuid);
			if (node && !('error' in res)) noteStatus(node.id, 'converted to a mesh (recipe kept; restore: true rebuilds it)');
			return res;
		}

		/** @param {string} uuid */
		async function restoreParametric(uuid) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			if (data.converted) api.toast('Restore parametric: mesh edits since the convert are replaced by the recipe (Ctrl+Z brings them back).');
			return applyRecipe(uuid, data.recipe, { converted: false, label: 'Restore parametric', objectStep: true });
		}

		/** @param {string} uuid */
		function openRecipe(uuid) {
			const data = api.modelData(uuid);
			if (!data) return;
			docs.add(uuid);
			void api.openDocument({
				key: uuid,
				title: `${data.name || 'Parametric part'} recipe`,
				text: String(data.recipe ?? ''),
				apply: (/** @type {string} */ text) => applyRecipe(uuid, text, { converted: false })
			});
		}

		/** @param {string} uuid @param {'step' | '3mf' | 'stl'} format */
		async function exportPart(uuid, format) {
			const data = api.modelData(uuid);
			if (!data) return;
			try {
				const { bytes } = await client.exportAs(toScript(data.recipe), format);
				const name = `${String(data.name || 'part').replace(/[^\w.-]+/g, '_')}.${format}`;
				const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
				const a = document.createElement('a');
				a.href = url;
				a.download = name;
				a.click();
				setTimeout(() => URL.revokeObjectURL(url), 10000);
				api.toast(`Exported ${name}${data.converted ? ' (from the kept recipe, not the edited mesh)' : ''}`);
			} catch (e) {
				api.toast(`Export failed: ${shortError(/** @type {any} */ (e)?.message ?? e)}`);
			}
		}

		/** @param {string} uuid */
		const mine = (uuid) => !!api.modelData(uuid);
		/** @param {string} uuid */
		const isParametric = (uuid) => {
			const d = api.modelData(uuid);
			return !!d && !d.converted;
		};
		/** @param {string} uuid */
		const isConverted = (uuid) => !!api.modelData(uuid)?.converted;
		const actions = [
			{ id: 'edit-recipe', label: 'Edit recipe', icon: 'code', tooltip: 'Open the recipe in the Code tab; Save applies it (one undo step)', when: mine, open: openRecipe },
			{ id: 'restore', label: 'Restore parametric', icon: 'undo', tooltip: 'Rebuild from the kept recipe; mesh edits since the convert are replaced', when: isConverted, open: (/** @type {string} */ u) => void restoreParametric(u) },
			{
				id: 'unwrap',
				label: 'Unwrap UVs',
				icon: 'grid',
				tooltip: 'Adds | unwrap to the recipe',
				when: (/** @type {string} */ u) => isParametric(u) && !/\bunwrap\b/.test(String(api.modelData(u)?.recipe)),
				open: (/** @type {string} */ u) => void applyRecipe(u, withStep(String(api.modelData(u)?.recipe), 'unwrap'), { label: 'Unwrap UVs' })
			},
			{
				id: 'simplify',
				label: 'Simplify',
				icon: 'minimize',
				tooltip: 'Adds | decimate 0.5 (press again to halve it; edit the number in the recipe)',
				when: isParametric,
				open: (/** @type {string} */ u) => {
					const recipe = String(api.modelData(u)?.recipe ?? '');
					const m = /decimate\(?\s*([\d.]+)\)?\s*$/.exec(recipe);
					const keep = m ? Math.max(0.05, Math.round(Number(m[1]) * 50) / 100) : 0.5;
					void applyRecipe(u, withStep(recipe, `decimate ${keep}`), { label: 'Simplify' });
				}
			},
			{ id: 'export-step', label: 'Export STEP', icon: 'download', tooltip: 'Download the part as STEP (CAD)', when: mine, open: (/** @type {string} */ u) => void exportPart(u, 'step') },
			{ id: 'export-3mf', label: 'Export 3MF', icon: 'download', tooltip: 'Download the part as 3MF (3D print)', when: mine, open: (/** @type {string} */ u) => void exportPart(u, '3mf') },
			{ id: 'export-stl', label: 'Export STL', icon: 'download', tooltip: 'Download the part as STL', when: mine, open: (/** @type {string} */ u) => void exportPart(u, 'stl') },
			{ id: 'convert', label: 'Convert to mesh', icon: 'box', tooltip: 'A normal editable mesh; the recipe is kept (Restore parametric)', when: isParametric, open: (/** @type {string} */ u) => void convertToMesh(u) }
		];
		for (const a of actions) api.registerObjectAction?.({ ...a, where: 'inspector' });

		api.flow.onChange(scan);
		// a peer that left hands over the builder role; moved parts refresh their bounds
		const timer = setInterval(scan, HELLO_MS);
		api.onUnload(() => clearInterval(timer));
		scan();

		live.debug = () => ({
			me: me(),
			builder: builder(),
			heard: [...heard.keys()],
			parts: api.flow.nodes(TYPE).map((/** @type {any} */ n) => ({ node: n.id, part: n.data?.part ?? '', data: n.data?.part ? api.modelData(n.data.part) : null, status: n.data?.status })),
			overlays: [...overlays.keys()],
			docs: [...docs],
			shared: { ...shared.stats },
			local: { ...local.stats },
			worker: client.stats,
			log: log.slice(-10)
		});
		// test/debug hook (never serialized)
		if (typeof window !== 'undefined') {
			/** @type {any} */ (window).__parametricPart = {
				debug: () => live.debug?.(),
				applyRecipe,
				convertToMesh,
				restoreParametric,
				openRecipe
			};
		}
	}
};

/** the NORMAL accessor of our own glb (mesh.js writes it as accessor 1) @param {Uint8Array} glb */
function normalsOf(glb) {
	const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	const jsonLen = dv.getUint32(12, true);
	const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
	const acc = json.accessors[json.meshes[0].primitives[0].attributes.NORMAL];
	const bv = json.bufferViews[acc.bufferView];
	const start = glb.byteOffset + 20 + jsonLen + 8 + (bv.byteOffset ?? 0);
	return new Float32Array(glb.buffer.slice(start, start + acc.count * 12));
}
