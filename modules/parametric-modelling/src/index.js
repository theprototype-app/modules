// parametric-modelling: the module entry, bundled to module.js (npm run build:parametric-modelling).
// OBJECT FIRST (owner 16 Dec): a Parametric part is a real scene object made from a recipe
// ("box 1 0.5 1 | bevel 0.05 3"). Add ▸ Parametric part places one from a template; the assistant's
// create_part makes one from any recipe. The recipe lives ON the object (api.placeModel {data}:
// userData.moduleModel.data, saved and synced with it). Select it, move it with the gizmo, list it,
// paint it: it is an object like any other. "Edit recipe" in the Inspector opens the recipe in the Code
// tab; Save rebuilds the mesh IN PLACE with api.replaceModel (same uuid, same transform, one undo step).
// The peer that edits builds; the new mesh reaches every peer, those without the module included.
// "Convert to mesh" keeps the recipe and stops rebuilds; "Restore parametric" brings the recipe's mesh back.
// The one node, "Set part value", is for LOGIC: at play time it changes one number of a part's recipe
// (a lid opening, a bar growing); every playing peer rebuilds its own copy locally, and Stop puts the
// saved mesh back. Core never imports sculta: this module carries it (GPL).

import { toScript, shortError, withStep, fmt } from './recipe.js';
import { stepControls, stepCards, applyControl, stepHandles } from './steps.js';
import { makeWorkerClient } from './workerClient.js';
import { makeLatestWins } from './latest.js';
import { glbTriangles } from './glb.js';
import { TEMPLATES } from './templates.js';

const MODULE_NAME = 'Parametric modelling';
const SET_TYPE = 'setpartvalue';

/** filled by register(); the node row is made before it runs */
const live = {
	/** @type {null | ((data: any, ctx: any) => void)} */ setValue: null
};

// one line of at most 300 characters (core caps a module's doc)
export const SET_DOC =
	'Play time: sets number N (1 = the first number in the recipe) of a parametric part to value (or the wired value); every peer rebuilds its own copy, Stop restores. part = the object (empty = this graph\'s object).';

/** the numbers of a recipe as the node's picker shows them @param {unknown} recipe */
export function numbersOf(recipe) {
	return stepControls(recipe).map((row, i) => ({ n: i + 1, label: row.label, value: row.value }));
}

/**
 * The recipe with its Nth number (1-based, the slider order of steps.js) set to value; unchanged when
 * there is no such number. @param {unknown} recipe @param {number} n @param {number} value
 */
export function withNumber(recipe, n, value) {
	const row = stepControls(recipe)[Math.round(n) - 1];
	if (!row || !Number.isFinite(value)) return String(recipe ?? '');
	return row.write(value).recipe;
}

export const setRow = {
	type: SET_TYPE,
	group: 'Modules',
	label: 'Set part value',
	def: {
		doc: SET_DOC,
		params: { part: '', number: 1, value: 0 },
		controls: [
			{ key: 'part', kind: 'object' },
			{ key: 'number', kind: 'range', min: 1, max: 48, step: 1 },
			{ key: 'value', kind: 'number' }
		],
		inputs: { value: { id: 'value', type: 'number' } },
		/** @param {any} _inputs @param {any} data @param {any} ctx */
		run: (_inputs, data, ctx) => live.setValue?.(data, ctx)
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

/** a position [x, y, z] or null @param {any} v */
export function pointOf(v) {
	return Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map(Number) : null;
}

/** the Add menu's lift: a part placed at a clicked point rests its bottom on that point @param {number[]} point @param {number[]} min */
export function restingAt(point, min) {
	return [point[0], point[1] - Math.min(0, min[1]), point[2]];
}

export default {
	id: 'parametric-modelling',
	name: MODULE_NAME,
	version: '1.3.0',
	sdk: 2,
	description:
		'Add ▸ Parametric part (mug, bolt, pipe, frame, table leg, box): a real object from a recipe like "box 1 0.5 1 | bevel 0.05 3"; Edit recipe in the Inspector opens it in Code and rebuilds it in place. Built on Sculta, an independent pure-Rust alternative to headless Blender (GPL), in a Web Worker.',
	provides: { nodes: [setRow] },

	/** @param {any} api */
	register(api) {
		if (typeof api.replaceModel !== 'function' || typeof api.modelData !== 'function' || !api.THREE) {
			api.toast(`${MODULE_NAME} needs a newer app build (api.replaceModel is missing).`);
			return;
		}
		const THREE = api.THREE;
		const client = makeWorkerClient(api);
		const log = /** @type {{what: string, recipe: string, ok: boolean, text: string}[]} */ ([]);
		/** @param {string} uuid */
		const objectOf = (uuid) => (uuid ? api.objectsGroup?.()?.getObjectByProperty?.('uuid', String(uuid)) ?? null : null);

		/** @param {any} obj @returns {{min: number[], max: number[]} | null} */
		function worldBounds(obj) {
			if (!obj) return null;
			const box = new THREE.Box3().setFromObject(obj);
			return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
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

		/** @param {any} e */
		function errorOf(e) {
			const message = shortError(e?.message ?? e);
			const m = /line (\d+)/.exec(message);
			return { message, ...(m ? { line: Number(m[1]) } : {}) };
		}

		/**
		 * A new part: one object, one undo step. `point` = the Add menu's click (the bottom rests on it);
		 * `position` = the assistant's exact origin.
		 * @param {{recipe?: string, template?: string, name?: string, position?: number[], point?: number[] | null}} spec
		 * @returns {Promise<{uuid: string, status: string} | {error: {message: string, line?: number}}>}
		 */
		async function createPart(spec) {
			const template = spec.template ? String(spec.template) : '';
			if (template && !(template in TEMPLATES)) return { error: { message: `template: ${Object.keys(TEMPLATES).join(', ')}` } };
			const recipe = String(spec.recipe || (template ? /** @type {any} */ (TEMPLATES)[template] : '')).trim();
			if (!recipe) return { error: { message: 'an empty recipe' } };
			const name = String(spec.name || (template ? template[0].toUpperCase() + template.slice(1) : 'Parametric part')).slice(0, 80);
			let out;
			try {
				out = await build(recipe, name);
			} catch (e) {
				const error = errorOf(e);
				log.push({ what: 'create', recipe, ok: false, text: error.message });
				return { error };
			}
			const pos = pointOf(spec.position);
			const click = pointOf(spec.point);
			const at = pos ?? (click ? restingAt(click, out.min) : [0, 0, 0]);
			const uuid = await api.placeModel(out.glb, { name, at, data: dataOf(recipe, name, out) });
			const status = statusText(out, dataOf(recipe, name, out).size, worldBounds(objectOf(uuid)));
			log.push({ what: 'create', recipe, ok: true, text: status });
			return { uuid, status };
		}

		/** uuids whose recipe document is open in Code */
		const docs = new Set();

		/**
		 * Rebuild a part from a recipe in ONE undo step (the object's replaceModel).
		 * @param {string} uuid @param {string} recipe @param {{converted?: boolean, label?: string}} [opts]
		 * @returns {Promise<{ok: true, uuid: string, status: string} | {error: {message: string, line?: number}}>}
		 */
		async function applyRecipe(uuid, recipe, opts = {}) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			if (playing.size || api.isPlaying?.()) return { error: { message: 'stop Play first: the recipe changes while the game is stopped' } };
			let out;
			try {
				out = await build(recipe, data.name || 'Parametric part');
			} catch (e) {
				const error = errorOf(e);
				log.push({ what: 'apply', recipe, ok: false, text: error.message });
				return { error };
			}
			const converted = opts.converted ?? false;
			await api.replaceModel(uuid, out.glb, {
				data: dataOf(recipe, data.name || 'Parametric part', out, converted ? { converted: true } : {}),
				label: opts.label ?? 'Edit recipe'
			});
			const status = statusText(out, dataOf(recipe, '', out).size, worldBounds(objectOf(uuid)));
			log.push({ what: opts.label ?? 'apply', recipe, ok: true, text: status });
			if (docs.has(uuid)) void api.openDocument?.({ key: uuid, text: recipe, apply: (/** @type {string} */ t) => applyRecipe(uuid, t), raise: false });
			return { ok: true, uuid, status };
		}

		/** @param {string} uuid */
		async function convertToMesh(uuid) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			if (data.converted) return { ok: true, uuid, status: 'already a mesh (recipe kept)' };
			const res = await applyRecipe(uuid, data.recipe, { converted: true, label: 'Convert to mesh' });
			return 'error' in res ? res : { ...res, status: 'converted to a mesh (recipe kept; parametric: "restore" rebuilds it). ' + res.status };
		}

		/** @param {string} uuid */
		async function restoreParametric(uuid) {
			const data = api.modelData(uuid);
			if (!data) return { error: { message: 'this object is not a parametric part' } };
			if (data.converted) api.toast('Restore parametric: mesh edits since the convert are replaced by the recipe (Ctrl+Z brings them back).');
			return applyRecipe(uuid, data.recipe, { converted: false, label: 'Restore parametric' });
		}

		/** @param {string} uuid */
		function openRecipe(uuid) {
			const data = api.modelData(uuid);
			if (!data || typeof api.openDocument !== 'function') return;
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

		// ---- Inspector buttons on the object ----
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

		// ---- Add ▸ Parametric part ----
		for (const template of Object.keys(TEMPLATES)) {
			api.registerAddItem?.({
				id: 'add-' + template.replace(/\s+/g, '-'),
				group: 'Parametric part',
				label: template[0].toUpperCase() + template.slice(1),
				tooltip: `A parametric ${template}: Edit recipe in the Inspector changes it`,
				place: async (/** @type {number[] | null} */ point) => {
					const res = await createPart({ template, point });
					if ('error' in res) api.toast(`Parametric part: ${res.error.message}`);
					else api.selectObject?.(res.uuid);
					return res;
				}
			});
		}

		// ---- the assistant: create_part and set_geometry {recipe | parametric} ----
		api.registerRecipeMaker?.({
			/** @param {any} spec */
			create: async (spec) => {
				const res = await createPart({ recipe: spec?.recipe, template: spec?.template, name: spec?.name, position: spec?.position });
				return 'error' in res ? { error: res.error.message } : res;
			},
			/** @param {string} uuid @param {any} spec */
			edit: async (uuid, spec) => {
				const data = api.modelData(uuid);
				if (!data) return { error: 'not a parametric part' };
				/** @type {any} */
				let res;
				if (spec?.parametric === 'convert') res = await convertToMesh(uuid);
				else if (spec?.parametric === 'restore') res = await restoreParametric(uuid);
				if (res && 'error' in res) return { error: res.error.message };
				if (typeof spec?.recipe === 'string') {
					// a new recipe on a converted part restores it (the brief: Apply restores)
					res = await applyRecipe(uuid, spec.recipe, { converted: false });
					if ('error' in res) return { error: res.error.message + (res.error.line ? ` (line ${res.error.line})` : '') };
				}
				if (!res) {
					// a read: the recipe and the status as they are
					const obj = objectOf(uuid);
					return { uuid, recipe: data.recipe, status: statusText({ tris: data.tris, closed: data.closed, check: data.check }, data.size, worldBounds(obj)) + (data.converted ? ' (converted)' : '') };
				}
				return { uuid, status: res.status, recipe: api.modelData(uuid)?.recipe };
			}
		});

		// ---- Set part value: a LOCAL rebuild on every playing peer; Stop puts the saved mesh back ----
		// The play-time mesh is NEVER put on the shared object: a send, a late joiner's copy or a save
		// reads the shared tree (and three's glTF export reads it asynchronously, after any park), so a
		// swapped geometry there reached other peers and stayed after Stop. It is drawn by a LOCAL
		// display mesh in a scene-root group of this module that follows the part every frame; the
		// shared mesh keeps its saved geometry and is only hidden by its draw range (neither glTF nor
		// toJSON writes a draw range), put back at Stop.
		/** uuid -> {mesh (the shared one), drawRange (its saved one), display (local mesh or null), recipe, values, shown} */
		const playing = new Map();
		/** @type {any} */
		let playGroup = null;
		function playRoot() {
			if (playGroup?.parent) return playGroup;
			const scene = api.scene?.();
			if (!scene) return null;
			playGroup = new THREE.Group();
			playGroup.name = 'parametric-modelling-play';
			playGroup.userData.__localOnly = true;
			scene.add(playGroup);
			return playGroup;
		}
		const local = makeLatestWins(
			(uuid, recipe) => build(recipe, 'play').then((out) => {
				const tri = glbTriangles(out.glb);
				return { positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
			}),
			(uuid, recipe, out, error) => {
				const p = playing.get(uuid);
				if (!p || error || !out || !api.isPlaying?.()) return;
				const geometry = new THREE.BufferGeometry();
				geometry.setAttribute('position', new THREE.BufferAttribute(out.positions, 3));
				geometry.setAttribute('normal', new THREE.BufferAttribute(out.normals, 3));
				geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
				geometry.computeBoundingBox();
				geometry.computeBoundingSphere();
				if (p.display) {
					p.display.geometry.dispose();
					p.display.geometry = geometry;
				} else {
					const root = playRoot();
					if (!root) return geometry.dispose();
					p.display = new THREE.Mesh(geometry, p.mesh.material);
					p.display.name = 'parametric-play:' + uuid;
					p.display.matrixAutoUpdate = false;
					p.display.castShadow = p.mesh.castShadow;
					p.display.receiveShadow = p.mesh.receiveShadow;
					root.add(p.display);
					follow(p);
					// hide the shared mesh only once the play-time one stands in for it
					p.mesh.geometry.setDrawRange(0, 0);
				}
				p.shown = recipe;
				api.requestRender?.();
			}
		);

		/** the part's first mesh @param {any} obj */
		function meshOf(obj) {
			let found = null;
			obj?.traverse?.((/** @type {any} */ m) => {
				if (!found && m.isMesh) found = m;
			});
			return found;
		}

		/** the display mesh stands where the shared mesh stands @param {any} p */
		function follow(p) {
			if (!p.display) return;
			p.mesh.updateWorldMatrix(true, false);
			p.display.parent?.updateWorldMatrix(true, false);
			p.display.matrix.copy(p.display.parent.matrixWorld).invert().multiply(p.mesh.matrixWorld);
			p.display.matrixWorldNeedsUpdate = true;
			p.display.visible = p.mesh.visible;
		}

		function stopPlaying() {
			for (const [uuid, p] of playing) {
				p.mesh.geometry.setDrawRange(p.drawRange.start, p.drawRange.count);
				if (p.display) {
					p.display.removeFromParent();
					p.display.geometry.dispose();
				}
				local.drop(uuid);
			}
			playing.clear();
			playGroup?.removeFromParent();
			playGroup = null;
			api.requestRender?.();
		}

		live.setValue = (data, ctx) => {
			if (!api.isPlaying?.()) return;
			const uuid = String(data?.part || ctx?.object?.uuid || '');
			const model = api.modelData(uuid);
			if (!model || model.converted) return;
			let p = playing.get(uuid);
			if (!p) {
				if (previews.size) for (const u of [...previews.keys()]) endPreview(u); // never keep a preview's hidden draw range as the saved one
				const mesh = meshOf(objectOf(uuid));
				if (!mesh) return;
				p = { mesh, drawRange: { ...mesh.geometry.drawRange }, display: null, recipe: String(model.recipe), values: new Map(), shown: String(model.recipe) };
				playing.set(uuid, p);
			}
			const n = Math.round(Number(data?.number) || 1);
			const value = Number(data?.value);
			if (!Number.isFinite(value)) return;
			p.values.set(n, value);
			// every Set part value node on this part this frame: the saved recipe with all their numbers
			let recipe = p.recipe;
			for (const [k, v] of p.values) recipe = withNumber(recipe, k, v);
			if (recipe !== p.shown && recipe !== local.wanted?.(uuid)) local.want(uuid, recipe);
		};
		// ---- 99-sculpt: step cards in Inspector > Model and drag handles in the viewport ----
		// A slider or handle PREVIEWS on this device only: the part's new mesh is drawn by a local display
		// mesh (the play-time path above, without Play) while the shared mesh is hidden by its draw range.
		// On release core calls commit: applyRecipe rebuilds the shared object in place (one undo step,
		// every peer gets the mesh), then the preview goes away.
		/** uuid -> {mesh, drawRange, display, shown} while a preview stands in for the shared mesh */
		const previews = new Map();
		let unloaded = false;
		const preview = makeLatestWins(
			(uuid, recipe) => build(recipe, 'preview').then((out) => {
				const tri = glbTriangles(out.glb);
				return { positions: tri.positions, indices: tri.indices, normals: normalsOf(out.glb) };
			}),
			(uuid, recipe, out, error) => {
				const p = previews.get(uuid);
				if (!p || error || !out || api.isPlaying?.()) return;
				const geometry = new THREE.BufferGeometry();
				geometry.setAttribute('position', new THREE.BufferAttribute(out.positions, 3));
				geometry.setAttribute('normal', new THREE.BufferAttribute(out.normals, 3));
				geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
				geometry.computeBoundingBox();
				geometry.computeBoundingSphere();
				if (p.display) {
					p.display.geometry.dispose();
					p.display.geometry = geometry;
				} else {
					const root = playRoot();
					if (!root) return geometry.dispose();
					p.display = new THREE.Mesh(geometry, p.mesh.material);
					p.display.name = 'parametric-preview:' + uuid;
					p.display.matrixAutoUpdate = false;
					root.add(p.display);
					follow(p);
					p.mesh.geometry.setDrawRange(0, 0);
				}
				p.shown = recipe;
				api.requestRender?.();
			}
		);
		/** @param {string} uuid */
		function endPreview(uuid) {
			const p = previews.get(uuid);
			if (!p) return;
			previews.delete(uuid);
			preview.drop(uuid);
			p.mesh.geometry?.setDrawRange(p.drawRange.start, p.drawRange.count);
			if (p.display) {
				p.display.removeFromParent();
				p.display.geometry.dispose();
			}
			api.requestRender?.();
		}
		/** @param {string} uuid @param {string} recipe */
		function showPreview(uuid, recipe) {
			if (unloaded || api.isPlaying?.()) return;
			let p = previews.get(uuid);
			if (!p) {
				const mesh = meshOf(objectOf(uuid));
				if (!mesh) return;
				p = { mesh, drawRange: { ...mesh.geometry.drawRange }, display: null, shown: '' };
				previews.set(uuid, p);
			}
			if (recipe !== p.shown && recipe !== preview.wanted?.(uuid)) preview.want(uuid, recipe);
		}
		/** the recipe the controls edit (a live part, shorthand only) @param {string} uuid */
		const editable = (uuid) => {
			const d = api.modelData(uuid);
			return d && !d.converted && typeof d.recipe === 'string' ? d.recipe : null;
		};
		api.registerObjectControls?.({
			id: 'steps',
			label: MODULE_NAME,
			when: (/** @type {string} */ u) => editable(u) !== null,
			rows: (/** @type {string} */ u) => stepCards(editable(u)),
			handles: (/** @type {string} */ u) => stepHandles(editable(u)),
			preview: (/** @type {string} */ u, /** @type {string} */ key, /** @type {any} */ value) => {
				const recipe = editable(u);
				const next = recipe === null ? null : applyControl(recipe, key, value);
				if (next === null || next === recipe) endPreview(u);
				else showPreview(u, next);
			},
			commit: async (/** @type {string} */ u, /** @type {string} */ key, /** @type {any} */ value) => {
				const recipe = editable(u);
				const next = recipe === null ? null : applyControl(recipe, key, value);
				if (next === null || next === recipe) return endPreview(u);
				try {
					const res = await applyRecipe(u, next, { label: 'Recipe step' });
					if (res && 'error' in res) api.toast(`Parametric part: ${res.error.message}`);
				} finally {
					endPreview(u);
				}
			}
		});

		api.registerFrameTask?.(() => {
			for (const p of playing.values()) follow(p);
			for (const [u, p] of previews) {
				// Play began, or a peer's edit / an undo replaced the mesh: the preview no longer stands for it
				if (api.isPlaying?.() || meshOf(objectOf(u)) !== p.mesh) endPreview(u);
				else follow(p);
			}
		});
		const timer = setInterval(() => {
			if (playing.size && !api.isPlaying?.()) stopPlaying();
		}, 250);
		api.onUnload(() => {
			clearInterval(timer);
			unloaded = true;
			for (const u of [...previews.keys()]) endPreview(u);
			stopPlaying();
		});

		/** what each playing part shows locally (test/debug): its display mesh's world size @returns {Record<string, number[] | null>} */
		function playShown() {
			/** @type {Record<string, number[] | null>} */
			const out = {};
			for (const [uuid, p] of playing) {
				if (!p.display) {
					out[uuid] = null;
					continue;
				}
				p.display.updateMatrixWorld(true);
				out[uuid] = new THREE.Box3().setFromObject(p.display).getSize(new THREE.Vector3()).toArray();
			}
			return out;
		}

		// test/debug hook (never serialized)
		if (typeof window !== 'undefined') {
			/** @type {any} */ (window).__parametricPart = {
				debug: () => ({ docs: [...docs], playing: [...playing.keys()], previews: [...previews.keys()], shown: playShown(), local: { ...local.stats }, worker: client.stats, log: log.slice(-10) }),
				createPart,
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
