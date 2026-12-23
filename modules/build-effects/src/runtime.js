// The effect nodes at work. Everything shown is worked out here from the graph (the same for everyone), the
// moments in the trigger log (the same for everyone) and the shared clock, so nothing is sent.

import * as core from './core.js';
import { openOwn, wantsOwn } from './own.js';
import { createStage } from './stage.js';
import { trianglesOf, signatureOf } from './surface.js';
import { VIEWS, frameMatrix, hideAll, localUp } from './views.js';
import { newest, sinceCut, stateOf, winner } from './when.js';

export const TYPE = 'buildeffect';
/** objects one node may drive */
const TARGET_CAP = 32;
/** milliseconds a frame may spend on reading surfaces: ahead of time / while an effect waits for it */
const CALM_MS = 3;
const BUSY_MS = 8;
/** a pulse without a readable moment still starts the effect; so far back a moment may explain it */
const EDGE_WINDOW = 1.5;

/** @param {any} api */
export function createRuntime(api) {
	const { THREE } = api;
	const stage = createStage(api);
	const root = new THREE.Group();
	root.name = 'build-effects';
	root.userData.local = true;
	let rooted = false;

	/** @typedef {{node: any, settings: any, params: any, inputs: any, seen: Set<string>, sources: string[], byEvent: any[], wired: boolean, driven: boolean,
	 * targets: string[], plain: string[], edge: {stamp: number} | null, high: boolean, running: string, preview: number | null, scrub: number | null, draft: any, draftEnds: number, wiredKeys: string[], shape: string}} Row */
	/** @type {Map<string, Row>} */
	const rows = new Map();
	/** @typedef {{ sig: string, checked: number, reads: number, job: any, cloud: any, view: any, viewKey: string, own: any, ownKey: string, viewOwn?: any }} Show */
	/** object uuid -> what is known and drawn for it @type {Map<string, Show>} */
	const shows = new Map();
	/** moments joined players told us about (only pulses the trigger log cannot explain) @type {Record<string, number>} */
	let told = {};
	let stale = true;
	let playing = false;
	let anyPlaying = false;
	let first = true;
	/** @type {number | null} */ let playCut = null;
	/** @type {number | null} */ let stopCut = null;
	/** @type {Map<string, {since: number, playing: boolean}>} */
	const watched = new Map();
	const stats = { sampledMs: 0, samples: 0, longestStepMs: 0, cubes: 0, showing: 0 };

	const clock = () => performance.now();
	const calmNow = () => {
		const pref = typeof document !== 'undefined' ? document.documentElement?.dataset?.motion : undefined;
		if (pref === 'reduce' || pref === 'full') return pref === 'reduce';
		return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	};
	const small = () => !!api.isVR?.() || (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Quest|Mobile/i.test(navigator.userAgent ?? ''));

	// ---- the graph ------------------------------------------------------------------------------
	function readGraph() {
		stale = false;
		const nodes = api.flow.nodes();
		const byId = new Map(nodes.map((/** @type {any} */ n) => [n.id, n]));
		const edges = api.flow.edges();
		/** @type {Set<string>} */
		const live = new Set();
		for (const node of nodes) {
			if (node.type !== TYPE) continue;
			live.add(node.id);
			let row = rows.get(node.id);
			if (!row) {
				row = { node, settings: core.cleanSettings(node.data), params: null, inputs: {}, seen: new Set(), sources: [], byEvent: [], wired: false, driven: false, targets: [], plain: [], edge: null, high: false, running: '', preview: null, scrub: null, draft: null, draftEnds: 0, wiredKeys: [], shape: '' };
				rows.set(node.id, row);
			}
			row.node = node;
			if (row.draftEnds) endDraft(row);
			const into = edges.filter((/** @type {any} */ e) => e.target === node.id);
			const triggers = into.filter((/** @type {any} */ e) => e.targetHandle === 'trigger');
			row.sources = triggers.map((/** @type {any} */ e) => e.source);
			row.byEvent = row.sources.map((id) => byId.get(id)).filter((n) => n?.type === 'onseqevent');
			row.wired = triggers.length > 0;
			row.driven = into.some((/** @type {any} */ e) => e.targetHandle === 'progress');
			row.wiredKeys = into.map((/** @type {any} */ e) => e.targetHandle).filter((/** @type {any} */ h) => core.FIELD.has(h));
			row.plain = [];
			let selectors = '';
			for (const edge of edges) {
				if (edge.source !== node.id) continue;
				const target = /** @type {any} */ (byId.get(edge.target));
				if (target?.type !== 'objectselector') continue;
				selectors += target.id + JSON.stringify(target.data ?? {});
				const one = target.data?.selected;
				if (one && one !== '-None-') row.plain.push(one);
			}
			if (!selectors && node.graphId && node.graphId !== 'scene') row.plain.push(node.graphId);
			// another wiring: forget which objects the old one reached
			if (row.shape !== selectors) row.seen.clear();
			row.shape = selectors;
		}
		for (const id of [...rows.keys()]) if (!live.has(id)) rows.delete(id);
	}

	/** The flow runs the node on an object: note it, touch nothing. @param {any} inputs @param {any} params @param {any} ctx */
	function run(inputs, params, ctx) {
		if (stale || !rows.has(ctx.id)) readGraph();
		const row = rows.get(ctx.id);
		if (!row) return;
		row.params = params;
		row.inputs = inputs ?? {};
		if (ctx.object?.uuid) row.seen.add(ctx.object.uuid);
		// newer apps can say when a wired event fired, derived ones included
		const fired = typeof ctx.fired === 'function' ? ctx.fired('trigger') : null;
		if (fired && Number.isFinite(fired.stamp)) row.edge = { stamp: fired.stamp };
	}

	/** @param {string} uuid */
	const find = (uuid) => api.objectsGroup()?.getObjectByProperty('uuid', uuid) ?? null;
	/** A body in a running simulation gets no run() calls: the graph names it all the same. @param {Row} row */
	function objectsOf(row) {
		const out = [];
		for (const uuid of new Set([...row.seen, ...row.plain])) {
			if (out.length >= TARGET_CAP) break;
			const object = find(uuid);
			if (!object) {
				row.seen.delete(uuid);
				continue;
			}
			if (row.seen.has(uuid) || object.userData?.physics?.mode === 'dynamic') out.push(object);
		}
		return out;
	}

	/** The node's settings; a wired one reads what the wire last brought. @param {Row} row */
	function settingsOf(row) {
		if (row.draftEnds && clock() > row.draftEnds) endDraft(row);
		const data = { ...row.node.data, ...row.draft };
		for (const key of row.wiredKeys) if (row.params?.[key] !== undefined) data[key] = row.params[key];
		return core.cleanSettings(data);
	}
	/** @param {Row} row */
	function endDraft(row) {
		row.draft = null;
		row.draftEnds = 0;
	}

	/** @param {Row} row @param {number} now */
	function momentOf(row, now) {
		const moments = [];
		for (const id of row.sources) {
			const at = api.flow.triggerStamp(id);
			if (at) moments.push(at);
		}
		// Delay, Sequence and script outputs can pulse without a moment of their own in the log
		const high = Number(row.inputs.trigger) > 0.5;
		if (high && !row.high) {
			const known = newest(moments);
			if (!known || known.age > EDGE_WINDOW) row.edge = { stamp: now };
		}
		row.high = high;
		const edge = row.edge?.stamp ?? told[row.node.id];
		if (row.wired && Number.isFinite(edge)) moments.push({ stamp: edge, age: Math.max(0, core.secondsSince(now, edge)) });
		return newest(moments);
	}

	/** Timeline preview and export (apps that can tell). @param {Row} row */
	function previewMoment(row) {
		if (!row.byEvent.length) return undefined;
		const seq = api.timeline?.previewEvents?.();
		if (!seq) return undefined;
		const same = (/** @type {any} */ a, /** @type {any} */ b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
		const found = [];
		for (const { data } of row.byEvent) {
			if (data?.sequence && data.sequence !== seq.id && !same(data.sequence, seq.name)) continue;
			for (const e of seq.events ?? []) if (!data?.event || same(data.event, e.name)) found.push({ stamp: -1, age: e.ago });
		}
		return newest(found);
	}

	// ---- cubes ----------------------------------------------------------------------------------
	/** @param {string} uuid @returns {Show} */
	function showOf(uuid) {
		let show = shows.get(uuid);
		if (!show) shows.set(uuid, (show = { sig: '', ask: '', checked: -Infinity, reads: 0, job: null, cloud: null, view: null, viewKey: '', own: null, ownKey: '' }));
		return show;
	}
	/** what the cubes depend on, besides the object @param {any} s @param {number} targets */
	const askOf = (s, targets) => [s.size, core.cubeCap(s.cubes, targets, small()), s.mix, s.mix ? s.seed : 0, s.takeoverStyle].join('|');
	/** Make sure the object's cubes are read, or being read. @param {any} object @param {any} s @param {number} targets @param {boolean} fresh look again now */
	function prepare(object, s, targets, fresh) {
		const show = showOf(object.uuid);
		const t = clock();
		// an object that keeps changing (its parts turn) is read again less and less often
		if (show.job) return show;
		const cap = core.cubeCap(s.cubes, targets, small());
		const ask = askOf(s, targets);
		if (ask !== show.ask) show.reads = 0; // other settings are asked for: read at once
		else if (!fresh && t - show.checked < 1500 * 2 ** Math.min(4, show.reads)) return show;
		show.ask = ask;
		show.checked = t;
		object.updateWorldMatrix(true, true);
		const sig = ask + '|' + signatureOf(object);
		if (sig === show.sig) return show;
		show.sig = sig;
		show.reads++;
		const src = trianglesOf(THREE, object, frameMatrix(THREE, object, new THREE.Matrix4()).invert());
		show.job = { steps: core.voxelize(src, { size: s.size, cap, mix: s.mix, seed: s.seed, sink: s.takeoverStyle === 'sink in' }), done: false, value: null, ms: 0, src };
		return show;
	}
	/** @param {Show} show @param {number} ms */
	function work(show, ms) {
		const job = show.job;
		if (!job) return;
		const t = clock();
		let failed = false;
		try {
			core.advance(job, ms, clock);
		} catch (error) {
			// a broken mesh must not stop the frame: it gets no cubes
			console.warn('build-effects: could not read an object', error);
			failed = true;
			job.value = { count: 0, cell: 1, centers: new Float32Array(0), colors: new Float32Array(0), sizes: null, read: 0, tries: 0 };
		}
		const spent = clock() - t;
		job.ms += spent;
		stats.longestStepMs = Math.max(stats.longestStepMs, spent);
		if (!job.done && !failed) return;
		show.cloud = { ...job.value, roughness: job.src.roughness, metalness: job.src.metalness, shadow: job.src.shadow, made: stats.samples };
		show.job = null;
		show.viewKey = '';
		stats.sampledMs = job.ms;
		stats.samples++;
	}
	/** what somebody was told already: once per text and reason @type {Set<string>} */
	const said = new Set();
	/** The own code over this object's cubes: started ahead of time, so its first answer is there when the effect starts.
	 * @param {Show} show @param {any} object @param {any} s @param {boolean} calm */
	function ownOf(show, object, s, calm) {
		const wants = !calm && wantsOwn(s) && show.cloud?.count > 0;
		// the cubes there are, not the ones asked for: those may still be on their way
		const key = wants ? [show.cloud.made, s.seed, s.order, s.seconds, s.code].join('|') : '';
		if (key !== show.ownKey) {
			show.own?.dispose();
			show.own = null;
			show.ownKey = key;
			if (wants) {
				const plan = core.layOut(show.cloud.centers, show.cloud.count, localUp(THREE, frameMatrix(THREE, object, new THREE.Matrix4())), show.cloud.cell);
				// no "uneven" in it: the text has `random` for that, and a long way would tear a layer apart
				show.own = openOwn(api, s, show.cloud, plan, core.ranksOf(s.order, plan, s.seed, 0));
			}
		}
		const own = show.own;
		if (!own) return null;
		if (!show.view && own.waiting) own.rows(0);
		if (own.message && !said.has(own.message + s.code)) {
			if (said.size > 200) said.clear();
			said.add(own.message + s.code);
			api.toast?.('Build effect: own code does not run (' + own.message + '). The set motion runs instead.');
		}
		return own;
	}
	/** @param {Show} show */
	function dropOwn(show) {
		show.own?.dispose();
		show.own = null;
		show.ownKey = '';
	}
	/** @param {Show} show */
	function dropView(show) {
		show.view?.dispose();
		show.view = null;
		show.viewKey = '';
	}

	// ---- one frame ------------------------------------------------------------------------------
	function world() {
		const now = api.now();
		const mine = !!api.isPlaying?.();
		let others = false;
		let began = false; // someone we have watched for a while pressed Play (not: we just joined them)
		const t = clock();
		for (const p of api.players?.() ?? []) {
			if (p.me) continue;
			const was = watched.get(p.id);
			if (p.playing) others = true;
			if (p.playing && was && !was.playing && t - was.since > 4000) began = true;
			watched.set(p.id, { since: was?.since ?? t, playing: !!p.playing });
		}
		const any = mine || others;
		if (!first) {
			if (any && !anyPlaying && (mine ? !others : began)) playCut = now - 0.5;
			if (!any && anyPlaying) playCut = null;
			if (!mine && playing) stopCut = now;
			if (mine && !playing) stopCut = null;
		}
		first = false;
		playing = mine;
		anyPlaying = any;
		const round = api.game?.roundCutoff?.();
		const roundCut = Number.isFinite(round) && round ? (round % 86400000) / 1000 : null;
		return { now, playing: mine, since: sinceCut(now, [playCut, stopCut, roundCut]) };
	}

	function frame() {
		if (stale) readGraph();
		if (!rows.size) {
			if (shows.size) clear();
			return;
		}
		const w = world();
		/** @type {Map<string, any[]>} */
		const claims = new Map();
		/** @type {Map<string, any>} */
		const objects = new Map();
		for (const row of rows.values()) {
			const s = (row.settings = settingsOf(row));
			const list = objectsOf(row);
			let state;
			if (row.scrub !== null) {
				// the window's time bar: this device only
				const built = core.builtAt(row.scrub * s.seconds, s);
				state = { elapsed: -3, built: built >= 1 ? null : built, running: false };
			} else if (row.preview !== null) {
				const elapsed = (clock() - row.preview) / 1000;
				state = stateOf({ age: elapsed }, s, { playing: false, since: null, wired: true });
				if (elapsed > s.seconds + 1.2) row.preview = null;
				state.elapsed = -2;
			} else if (row.driven) {
				const p = Number(row.inputs.progress);
				const built = core.builtAt(core.clamp01(Number.isFinite(p) ? p : 0) * s.seconds, s);
				state = { elapsed: -1, built: built >= 1 ? null : built, running: false };
			} else {
				const film = previewMoment(row);
				const moment = film === undefined ? momentOf(row, w.now) : film;
				state = stateOf(moment, s, film === undefined ? { playing: w.playing, since: w.since, wired: row.wired } : { playing: true, since: null, wired: true });
				if (film === undefined) finish(row, state, moment, s);
			}
			for (const object of list) {
				objects.set(object.uuid, object);
				const all = claims.get(object.uuid) ?? [];
				all.push({ ...state, s, row, count: list.length, sync: row.driven });
				claims.set(object.uuid, all);
			}
		}
		draw(claims, objects);
	}

	/** The Done output: once per moment, on every device by itself, and only where the end was seen. */
	function finish(/** @type {Row} */ row, /** @type {any} */ state, /** @type {any} */ moment, /** @type {any} */ s) {
		const key = moment ? String(moment.stamp) : '';
		if (state.running) row.running = key;
		else if (row.running) {
			const ended = row.running === key && state.elapsed >= s.seconds && state.elapsed < s.seconds + 5;
			row.running = '';
			if (ended) api.fireNodeTrigger(TYPE, (/** @type {any} */ _d, /** @type {string} */ id) => id === row.node.id, { replicate: false, at: (moment.stamp + s.seconds) % 86400 });
		}
	}

	/** @param {Map<string, any[]>} claims @param {Map<string, any>} objects */
	function draw(claims, objects) {
		/** @type {any[]} */ const poses = [];
		/** @type {any[]} */ const roots = [];
		const calm = calmNow();
		let budget = CALM_MS;
		stats.showing = 0;
		stats.cubes = 0;
		for (const [uuid, show] of [...shows])
			if (!objects.has(uuid)) {
				dropView(show);
				dropOwn(show);
				shows.delete(uuid);
			}
		for (const [uuid, object] of objects) {
			const win = /** @type {any} */ (winner(claims.get(uuid) ?? []));
			const show = showOf(uuid);
			const { s, built } = win;
			const active = built !== null && built > 0;
			const voxels = s.style === 'voxels';
			if (!active) dropView(show);
			if (voxels) {
				// read ahead while nothing runs, so the first cube is there on the first frame
				const changed = show.viewKey !== JSON.stringify(s) + calm;
				// the settings may have moved on while the last ones were being read
				const behind = !!show.view && show.ask !== askOf(s, win.count);
				if (!active || changed || behind) prepare(object, s, win.count, active);
				if (active && changed && show.job) dropView(show);
				if (show.job) {
					// a video asks for frame after frame and cannot wait
					const allow = !active ? budget : win.sync ? Infinity : BUSY_MS;
					if (allow > 0) {
						const t = clock();
						work(show, allow);
						budget -= clock() - t;
					}
				}
			}
			const own = voxels ? ownOf(show, object, s, calm) : null;
			if (!voxels) dropOwn(show);
			if (built === null) continue;
			stats.showing++;
			let look;
			if (!active) look = hideAll(object);
			else if (voxels && (show.job || !show.cloud) && !show.view) look = s.direction === 'build' ? hideAll(object) : null; // still reading
			else {
				const key = JSON.stringify(s) + calm;
				if (show.view && show.viewOwn !== own) dropView(show);
				if (show.viewKey !== key) {
					dropView(show);
					if (!rooted) {
						api.scene().add(root);
						api.own(root);
						rooted = true;
					} else if (root.parent !== api.scene()) api.scene().add(root);
					show.view = VIEWS[s.style](THREE, root, object, s, show.cloud, calm, own);
					show.viewOwn = own;
					show.viewKey = key;
				}
				look = show.view.show(built);
				stats.cubes += show.view.cubes;
			}
			if (look) {
				poses.push(...look.poses);
				roots.push(...look.roots);
			}
		}
		stage.frame(poses, roots);
	}

	function clear() {
		for (const show of shows.values()) {
			dropView(show);
			dropOwn(show);
		}
		shows.clear();
		stage.frame([], []);
	}

	const offChange = api.flow.onChange(() => (stale = true));
	api.registerFrameTask(frame);
	api.onSceneClear?.(() => {
		clear();
		told = {};
		stale = true;
	});
	api.registerStateSync?.({
		getState() {
			/** @type {Record<string, number>} */
			const edges = {};
			for (const [id, row] of rows) if (row.edge) edges[id] = row.edge.stamp;
			return { edges };
		},
		applyState(/** @type {any} */ state) {
			const edges = state?.edges;
			if (!edges || typeof edges !== 'object') return;
			for (const [id, stamp] of Object.entries(edges).slice(0, 500)) if (typeof stamp === 'number' && Number.isFinite(stamp)) told[id] = stamp;
		}
	});

	return {
		run,
		/** the Done pulse @param {any} trigger */
		done: (trigger) => (trigger && trigger.age < 0.3 ? 1 : 0),
		/** play a node on this device only @param {string} id */
		preview(id) {
			const row = rows.get(id);
			if (!row) return false;
			row.scrub = null;
			row.preview = clock();
			return true;
		},
		/** hold a node at a share of its time on this device only; null lets go @param {string} id @param {number | null} at */
		scrub(id, at) {
			const row = rows.get(id);
			if (!row) return false;
			row.preview = null;
			row.scrub = at === null ? null : core.clamp01(at);
			return true;
		},
		/** settings a slider is being dragged through: shown here, sent to nobody; null when done @param {string} id @param {any} patch */
		draft(id, patch) {
			const row = rows.get(id);
			if (!row) return false;
			row.draft = patch;
			row.draftEnds = 0;
			return true;
		},
		/** the drag is over and its value was written: show the draft until the graph brings it @param {string} id */
		settle(id) {
			const row = rows.get(id);
			if (row?.draft) row.draftEnds = clock() + 500;
		},
		/** where the preview stands, 0..1; null = none runs @param {string} id */
		previewAt(id) {
			const row = rows.get(id);
			if (!row) return null;
			if (row.scrub !== null) return row.scrub;
			return row.preview === null ? null : Math.min(1, (clock() - row.preview) / 1000 / row.settings.seconds);
		},
		/** the settings in force @param {string} id */
		settings: (id) => rows.get(id)?.settings ?? null,
		/** the nodes that name an object @param {string} uuid @returns {string[]} */
		nodesFor(uuid) {
			if (stale) readGraph();
			return [...rows.values()].filter((row) => row.plain.includes(uuid) || row.seen.has(uuid)).map((row) => row.node.id);
		},
		/** how a node's own code is doing: '' while all is well @param {string} id */
		ownSays(id) {
			const row = rows.get(id);
			if (!row || !row.settings || !wantsOwn(row.settings)) return '';
			for (const o of objectsOf(row)) {
				const message = shows.get(o.uuid)?.own?.message;
				if (message) return message;
			}
			return '';
		},
		stopPreview(/** @type {string} */ id) {
			const row = rows.get(id);
			if (!row) return;
			row.preview = null;
			row.scrub = null;
		},
		targets: (/** @type {string} */ id) => {
			const row = rows.get(id);
			return row ? objectsOf(row).map((o) => o.name || o.type) : [];
		},
		dispose() {
			offChange?.();
			clear();
			stage.dispose();
			root.parent?.remove(root);
			rows.clear();
		},
		/** for the tests */
		debug: () => ({
			...stats,
			nodes: rows.size,
			stage: stage.counts(),
			children: root.children.length,
			clouds: [...shows].map(([uuid, v]) => ({ uuid, count: v.cloud?.count ?? 0, cell: v.cloud?.cell ?? 0, busy: !!v.job, view: !!v.view, own: v.own ? { waiting: v.own.waiting, message: v.own.message } : null }))
		})
	};
}
