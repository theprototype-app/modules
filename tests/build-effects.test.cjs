// build-effects flight: the REAL zip through the Modules manager, on one person and then two.
//   1. voxels on a group of four boxes: half way only cubes are drawn, the objects themselves, a save and the
//      undo depth are untouched; at the end the boxes are back, no cube is left and Done counted once
//   2. deleted in the middle and undone: the group comes back visible (an undo step never holds a hidden object)
//   3. pieces and hologram half way
//   4. breaking apart in Play: gone and still saved whole, back when Play stops
//   5. a Timeline playhead moves a helper object, its distance feeds Progress: the same moment, the same cubes
//   6. a second person who joins in the middle sees the same moment and the same end
//   7. the window: add to a selected object, save a mix, use it
//   8. unloading the module in the middle leaves nothing behind (always runs last)
//   9. mixed cube sizes, half way and at the end
//  10. grey, then colour as each cube lands
//  11. grey until it stands, then the wave from bottom to top
//  12. a second person sees the same cubes in the same colours
//  13. the window: the time bar, a drag is one undo step, a bad and a good recipe
//  14. the window on a phone, 390 px wide
//  16. sink in: the cubes go under the surface and the real boxes stand, no cube is left
//  15. a node saved by 1.0.0 (without the new settings) looks the same as one with their defaults
//
//   npm run pack -- build-effects
//   APP_URL=https://localhost:5188/ npm test -- build-effects
//   ONLY=9,10 APP_URL=... npm test -- build-effects        some parts only; each sets up what it needs
const h = require('./helpers.cjs');

const BOX = 'mod-build-effects-mixes';
const ONLY = (process.env.ONLY || '').split(',').map(Number).filter(Boolean);
/** @param {number} n @param {string} title @param {() => Promise<void>} run */
async function part(n, title, run) {
	if (ONLY.length && !ONLY.includes(n)) return;
	console.log(`\n=== ${n}. ${title} ===`);
	await run();
}
/** what a part starts from */
const BASE = { style: 'voxels', motion: 'fly in', direction: 'build', order: 'bottom up', seconds: 16, easing: 'smooth', size: 0.15, cubes: 2000, seed: 3, hideFirst: false, mix: 0, colour: 'own colours', colourMoment: 'when it lands', fade: 0.4, waveTime: 0.35, takeoverStyle: 'shrink' };
const now = () => (Date.now() % 86400000) / 1000;

/** what is drawn (the renderer calls onBeforeRender on exactly what it draws), and the objects' own state @param {any} page */
const look = (page) =>
	page.evaluate(async () => {
		const S = window.__tp.test.v1;
		let g;
		S.objectsGroup.subscribe((v) => (g = v))();
		const pieces = [0, 1, 2, 3].map((i) => g.getObjectByName('Piece' + i));
		const drawn = [0, 0, 0, 0];
		pieces.forEach((p, i) => p && (p.onBeforeRender = () => drawn[i]++));
		let frames = 0;
		await new Promise((done) => {
			const step = () => (++frames > 3 ? done(null) : requestAnimationFrame(step));
			requestAnimationFrame(step);
		});
		pieces.forEach((p) => p && delete p.onBeforeRender);
		const d = window.__buildEffects?.debug();
		return {
			drawn: drawn.filter((n) => n > 0).length,
			first: drawn[0] > 0,
			last: drawn[3] > 0,
			cubes: d?.cubes ?? 0,
			showing: d?.showing ?? 0,
			children: d?.children ?? 0,
			ready: !!d?.clouds.length && d.clouds.every((c) => c.count > 0 && !c.busy),
			untouched: pieces.every((p) => p && p.visible && p.layers.mask === 1 && p.parent.visible)
		};
	});
/** the scene as a save writes it, and the undo depth @param {any} page */
const saved = (page) =>
	page.evaluate(() => {
		const S = window.__tp.test.v1;
		let g, u;
		S.objectsGroup.subscribe((v) => (g = v))();
		S.history.undoStack.subscribe((v) => (u = v.length))();
		return JSON.stringify([g.toJSON().object, u]);
	});
const fire = (page, id = 'go') => page.evaluate(([id, t]) => window.__tp.test.v1.flowRuntime.applyNodeTrigger(id, t, true), [id, now()]);
const setNode = (page, patch, id = 'fx') => page.evaluate(([id, p]) => window.__tp.test.v1.nodesHandler.setNodeData(id, p), [id, patch]);
const setPlay = (page, v) => page.evaluate((v) => window.__tp.test.v1.isLocked.set(v), v);
const counted = (page) =>
	page.evaluate(() => {
		let t;
		window.__tp.test.v1.flowTriggers.subscribe((v) => (t = v))();
		return t.count?.count ?? 0;
	});
/** hold the effect at a share of its time on this page only and read its cubes; null lets go. `want`: settings that
 * must be in force first, a change takes a frame or more to arrive @param {any} page @param {number | null} share @param {any} [want] */
const cubesAt = (page, share, want = {}) =>
	page.evaluate(async ([share, want]) => {
		const rt = window.__buildEffects;
		let sc;
		window.__tp.test.v1.objectsGroup.subscribe((v) => (sc = v))();
		while (sc.parent) sc = sc.parent;
		if (share === null) return void rt.stopPreview('fx');
		rt.scrub('fx', share);
		let last = '';
		for (let i = 0; i < 120; i++) {
			await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
			const m = sc.getObjectByName('build-effects-cubes');
			const s = rt.settings('fx');
			if (!m || !s || Object.keys(want).some((k) => s[k] !== want[k]) || rt.debug().clouds.some((c) => c.busy)) {
				last = '';
				continue;
			}
			const c = m.instanceColor.array;
			const x = m.instanceMatrix.array;
			const key = m.count + ':' + Array.from(c.slice(0, m.count * 3)).map((v) => Math.round(v * 1e4)).join() + '|' + Array.from(x.slice(0, m.count * 16)).map((v) => Math.round(v * 1e4)).join();
			if (i < 3 || key !== last) {
				last = key; // the new settings may still be on their way
				continue;
			}
			const kinds = new Set();
			const y = [];
			let grey = 0;
			for (let k = 0; k < m.count; k++) {
				kinds.add(Math.round((Math.max(Math.hypot(x[k * 16], x[k * 16 + 1], x[k * 16 + 2]), Math.hypot(x[k * 16 + 4], x[k * 16 + 5], x[k * 16 + 6]), Math.hypot(x[k * 16 + 8], x[k * 16 + 9], x[k * 16 + 10])) / rt.settings('fx').size) * 10) / 10);
				const isGrey = Math.abs(c[k * 3] - c[k * 3 + 2]) < 0.004;
				if (isGrey) grey++;
				y.push([x[k * 16 + 13], isGrey]);
			}
			y.sort((a, b) => a[0] - b[0]);
			const fifth = Math.ceil(y.length / 5);
			const share5 = (l) => l.filter((v) => v[1]).length / l.length;
			return { count: m.count, grey: grey / m.count, low: share5(y.slice(0, fifth)), high: share5(y.slice(-fifth)), kinds: [...kinds].sort((a, b) => a - b), key, settings: rt.settings('fx') };
		}
		return { count: 0, grey: 0, low: 0, high: 0, kinds: [], key: 'none', settings: rt.settings('fx') };
	}, [share, want]);
const undoDepth = (page) =>
	page.evaluate(() => {
		let u;
		window.__tp.test.v1.history.undoStack.subscribe((v) => (u = v.length))();
		return u;
	});
const idle = (r) => r.drawn === 4 && r.cubes === 0 && r.showing === 0 && r.children === 0;

/** four boxes in a group, and go -> Build effect -> the group, Done -> a counter @param {any} page */
const buildScene = (page) =>
	page.evaluate(() => {
		const S = window.__tp.test.v1;
		let g;
		S.objectsGroup.subscribe((v) => (g = v))();
		const make = (name, x, y) => {
			const had = new Set(g.children.map((c) => c.uuid));
			S.commandsHandler.sceneCommand('/create box');
			const o = g.children.find((c) => !had.has(c.uuid));
			o.name = name;
			o.position.set(x, y, 0);
			o.material.color.set(0xe04a1a); // no grey, so grey cubes can be told from landed ones
			o.updateMatrixWorld(true);
			return o.uuid;
		};
		S.objectActions.applySelectionSet([0, 1, 2, 3].map((i) => make('Piece' + i, 0, 0.5 + i)));
		const group = S.objectActions.groupSelection();
		const anchor = make('Anchor', 4, 0.5);
		const helper = make('Helper', 4, 0.5);
		S.objectActions.deselectObject();
		const N = (id, type, data, x, y = 0) => ({ id, type, position: { x, y }, data: { label: id, type, ...data } });
		const E = (source, target, targetHandle, sourceHandle) => ({ id: `e-${source}-${target}.${targetHandle ?? ''}`, source, target, ...(targetHandle ? { targetHandle } : {}), ...(sourceHandle ? { sourceHandle } : {}) });
		const nodes = [
			N('go', 'keypress', { code: 'KeyO', edge: 'down', pulse: 0.3 }, 0),
			N('boom', 'keypress', { code: 'KeyP', edge: 'down', pulse: 0.3 }, 0, 200),
			N('far', 'distance', { a: anchor, b: helper }, 0, 400),
			N('fx', 'buildeffect', { style: 'voxels', motion: 'fly in', direction: 'build', order: 'bottom up', seconds: 16, easing: 'smooth', size: 0.15, cubes: 2000, seed: 3, hideFirst: false }, 260),
			N('sel', 'objectselector', { selected: group, pick: 'object' }, 560),
			N('count', 'counter', { op: 'up', step: 1 }, 560, 200)
		];
		const edges = [E('go', 'fx', 'trigger'), E('fx', 'sel', undefined, 'done'), E('fx', 'count', 'pulse', 'done')];
		S.flowGraphs.update((all) => ({ ...all, scene: { nodes, edges } }));
		S.flowNodes.set(nodes);
		S.flowEdges.set(edges);
		return { group, anchor, helper };
	});

h.run(async () => {
	const browser = await h.launch();
	const A = await h.setupPage(browser, 'A', { context: { viewport: { width: 1280, height: 720 } } });
	const { page } = A;
	const errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await h.sceneCommand(page, '/clear all');
	await h.installModule(A, 'build-effects');
	const ids = await buildScene(page);
	await h.eventually(() => look(page), (r) => r.ready && idle(r), 'premise: four boxes drawn, the cubes are read ahead of time', 20000);

	const effects = () =>
		page.evaluate(() => {
			let g;
			window.__tp.test.v1.flowGraphs.subscribe((v) => (g = v))();
			return g.scene.nodes.filter((n) => n.type === 'buildeffect').map((n) => n.data);
		});
	const openWindow = async () => {
		await page.evaluate((id) => window.__tp.test.v1.moduleToolboxes.openModuleToolbox(id), BOX);
		const panel = page.locator('.build-effects-window');
		await panel.waitFor({ state: 'visible', timeout: 10000 });
		return panel;
	};
	const closeWindow = () => page.evaluate((id) => window.__tp.test.v1.moduleToolboxes.closeModuleToolbox(id), BOX);
	/** the first effect, whatever else is selected @param {any} panel */
	const workOnFx = async (panel) => {
		const which = panel.getByLabel('Effect', { exact: true });
		if (await which.isVisible()) await which.selectOption('fx');
	};
	/** @type {any} */ let B = null;
	/** the second person, brought in once @param {() => Promise<any>} [first] done just before they connect */
	const second = async (first) => {
		if (!B) {
			B = await h.setupPage(browser, 'B', { context: { viewport: { width: 1280, height: 720 } } });
			B.page.on('pageerror', (e) => errors.push(String(e)));
			await h.installModule(B, 'build-effects');
			await h.sceneCommand(B.page, '/clear all');
			await first?.();
			await h.connect(B, A);
		} else await first?.();
		return B;
	};
	/** @type {any} */ let mid;

	await part(1, 'voxels', async () => {
		const before = await saved(page);
		await fire(page);
		await h.eventually(async () => (mid = await look(page)), (r) => r.drawn === 0 && r.cubes > 100, 'half way only cubes are drawn', 12000);
		h.check(mid.untouched, 'between frames every box is visible on its own layer');
		h.check((await saved(page)) === before, 'a save in the middle writes the same scene, undo has no new step');
		await h.eventually(() => look(page), idle, 'at the end the four boxes are back and no cube is left', 30000);
		h.check((await saved(page)) === before, 'the scene is exactly as before');
		await h.eventually(() => counted(page), (n) => n === 1, 'Done counted once', 4000);
	});

	await part(2, 'deleted in the middle, then undone', async () => {
		await setNode(page, BASE);
		await fire(page);
		await h.eventually(() => look(page), (r) => r.cubes > 100, 'premise: it runs again', 10000);
		await page.evaluate((u) => window.__tp.test.v1.objectActions.deleteObjectsByUuid([u]), ids.group);
		await h.eventually(() => page.evaluate(() => window.__buildEffects.debug().children), (n) => n === 0, 'the cubes go with the object', 5000);
		await page.evaluate(() => window.__tp.test.v1.history.undo());
		await h.eventually(() => look(page), (r) => r.untouched, 'undo brings it back whole and visible', 10000);
		await h.eventually(() => look(page), idle, 'and the effect runs out', 30000);
	});

	await part(3, 'pieces and hologram', async () => {
		await setNode(page, BASE);
		await setNode(page, { style: 'pieces', motion: 'rain down', seconds: 12 });
		await fire(page);
		await h.eventually(async () => (mid = await look(page)), (r) => r.first && !r.last, 'pieces: the lowest stands while the highest waits', 12000);
		h.check(mid.untouched && mid.children === 0, 'pieces: nothing extra in the scene');
		await h.eventually(() => look(page), idle, 'pieces: all four stand', 30000);
		await setNode(page, { style: 'hologram' });
		await fire(page);
		await h.eventually(() => look(page), (r) => r.children === 1 && r.first && !r.last && r.untouched, 'hologram: blocks stand in for the upper boxes', 12000);
		await h.eventually(() => look(page), idle, 'hologram: all four stand', 30000);
	});

	await part(4, 'breaking apart in Play', async () => {
		await setNode(page, BASE);
		await setNode(page, { style: 'voxels', motion: 'pile', direction: 'break apart', seconds: 4 });
		await setPlay(page, true);
		await page.waitForTimeout(1500);
		const whole = await saved(page);
		await fire(page);
		await page.waitForTimeout(7000);
		const gone = await look(page);
		h.check(gone.drawn === 0 && gone.cubes === 0 && gone.untouched, 'broken: nothing is drawn, the object is still itself ' + JSON.stringify(gone));
		h.check((await saved(page)) === whole, 'and it is saved whole');
		await setPlay(page, false);
		await setPlay(page, null);
		await h.eventually(() => look(page), idle, 'leaving Play brings it back', 6000);
	});

	await part(5, 'a Timeline playhead', async () => {
		await setNode(page, BASE);
		await setNode(page, { motion: 'swirl', direction: 'build', seconds: 5 });
		const seq = await page.evaluate(({ helper }) => {
			const S = window.__tp.test.v1;
			const wire = { id: 'e-far-fx.progress', source: 'far', target: 'fx', targetHandle: 'progress' };
			S.flowEdges.update((list) => [...list, wire]);
			S.flowGraphs.update((all) => ({ ...all, scene: { ...all.scene, edges: [...all.scene.edges.filter((e) => e.id !== wire.id), wire] } }));
			return S.sequences.createSequence('Reveal', {
				duration: 10,
				tracks: [{ kind: 'prop', name: 'Helper', target: helper, path: 'position', type: 'vec3', keys: [{ t: 0, v: [4, 0.5, 0] }, { t: 10, v: [5, 0.5, 0] }] }]
			});
		}, ids);
		// a background save puts Timeline-posed objects back for a frame or two (the app's park), so read until cubes show
		const at = (t) =>
			page.evaluate(
				async ({ seq, t }) => {
					const S = window.__tp.test.v1;
					let sc;
					S.objectsGroup.subscribe((v) => (sc = v))();
					while (sc.parent) sc = sc.parent;
					S.sequencePlayer.scrubSequence(seq, t);
					for (let i = 0; i < 60; i++) {
						await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
						const m = sc.getObjectByName('build-effects-cubes');
						if (m && i > 1) return [...m.instanceMatrix.array.slice(0, 640)].map((v) => Math.round(v * 1e4)).join();
					}
					return '';
				},
				{ seq, t }
			);
		const five = await at(5);
		h.check(five.length > 0, 'the playhead alone puts the build half way');
		h.check((await at(7)) !== five, 'another moment is another picture');
		h.check((await at(5)) === five, 'the same moment is the same picture');
		await page.evaluate(() => window.__tp.test.v1.sequencePlayer.releaseScrub());
		await page.evaluate(() => {
			const S = window.__tp.test.v1;
			const keep = (list) => list.filter((e) => e.id !== 'e-far-fx.progress');
			S.flowEdges.update(keep);
			S.flowGraphs.update((all) => ({ ...all, scene: { ...all.scene, edges: keep(all.scene.edges) } }));
		});
		await h.eventually(() => look(page), idle, 'without the wire everything is back', 6000);
	});

	await part(6, 'a second person, joining in the middle', async () => {
		await setNode(page, BASE);
		await setNode(page, { motion: 'fly in', seconds: 60 });
		const B = await second(() => fire(page));
		await h.eventually(() => look(B.page), (r) => r.cubes > 100 && r.drawn === 0 && r.untouched, 'B sees the build that started before B came', 30000);
		const [a, b] = await Promise.all([look(page), look(B.page)]);
		h.check(a.cubes === b.cubes && a.cubes > 0, `with the same cubes (${a.cubes} and ${b.cubes})`);
		await h.eventually(() => look(B.page), idle, 'B ends with the four boxes', 90000);
		await h.eventually(() => look(page), idle, 'and so does A', 15000);
	});

	await part(7, 'the window', async () => {
		await page.evaluate((u) => window.__tp.test.v1.objectActions.applySelectionSet([u]), ids.anchor);
		const panel = await openWindow();
		await panel.getByRole('button', { name: 'Add to the selected object' }).click();
		await h.eventually(effects, (l) => l.length === 2, 'a second effect was added for the selected object', 5000);
		await panel.getByLabel('Preset', { exact: true }).selectOption('Drop in');
		await panel.getByRole('button', { name: 'Use', exact: true }).click();
		await h.eventually(effects, (l) => l.some((d) => d.style === 'pieces' && d.easing === 'bounce'), 'Use puts the preset on the node', 5000);
		await panel.getByLabel('Name of your preset').fill('Mine');
		await panel.getByRole('button', { name: 'Save' }).click();
		await h.eventually(() => panel.getByLabel('Preset', { exact: true }).inputValue(), (v) => v === 'Mine', 'your own preset is in the list', 5000);
		await closeWindow();
	});

	await part(9, 'mixed cube sizes', async () => {
		await setNode(page, { ...BASE, size: 0.1, mix: 0 });
		const even = await cubesAt(page, 0.9);
		await setNode(page, { mix: 1 });
		await h.eventually(() => cubesAt(page, 0.9), (r) => r.count > 0 && r.count < even.count && r.kinds.length > 2, 'standing: cubes of several sizes, fewer than without a mix (' + even.count + ')', 20000);
		const half = await cubesAt(page, 0.5);
		h.check(half.kinds.length > 3, 'half way: large and small ones on their way ' + half.kinds.slice(0, 12).join(' '));
		await page.screenshot({ path: 'test-results/build-effects-mixed.png' }).catch(() => {});
		await cubesAt(page, null);
		await h.eventually(() => look(page), idle, 'let go: the four boxes', 6000);
	});

	await part(10, 'grey, then colour as they land', async () => {
		await setNode(page, { ...BASE, colour: 'grey to colour' });
		await h.eventually(() => cubesAt(page, 0.02), (r) => r.count > 0 && r.grey === 1, 'the start is all grey', 20000);
		const half = await cubesAt(page, 0.5);
		h.check(half.grey > 0.1 && half.grey < 0.9 && half.low < half.high, 'half way: colour below, grey above ' + JSON.stringify([half.low, half.high]));
		const last = await cubesAt(page, 0.97);
		h.check(last.count > 0 && last.grey === 0, 'before the real object shows every cube has its colour');
		await cubesAt(page, null);
	});

	await part(11, 'grey, then the wave', async () => {
		await setNode(page, { ...BASE, colour: 'grey to colour', colourMoment: 'wave after the build', waveTime: 0.4 });
		// 16 s with waveTime 0.4: the cubes stand at 0.566 and the first one starts to turn right then
		const wave = { colour: 'grey to colour', colourMoment: 'wave after the build', waveTime: 0.4, seconds: 16 };
		const grey = await cubesAt(page, 0.56, wave);
		h.check(grey.count > 0 && grey.grey === 1, 'it stands grey: ' + JSON.stringify({ cubes: grey.count, grey: grey.grey, low: grey.low, high: grey.high }));
		const mid2 = await cubesAt(page, 0.76);
		h.check(mid2.low === 0 && mid2.high === 1, 'in the middle of the wave: colour below, grey above ' + JSON.stringify([mid2.low, mid2.high]));
		const last = await cubesAt(page, 0.97);
		h.check(last.count > 0 && last.grey === 0, 'then all of it has its colour');
		await cubesAt(page, null);
	});

	await part(12, 'a second person, the same colours', async () => {
		const other = await second();
		await h.eventually(() => look(other.page), (r) => r.untouched, 'premise: B has the boxes', 30000);
		await setNode(page, { ...BASE, size: 0.12, mix: 0.8, colour: 'grey to colour', colourMoment: 'wave after the build', seed: 11 });
		await h.eventually(() => other.page.evaluate(() => window.__buildEffects.settings('fx')?.seed), (v) => v === 11, 'the settings reach B', 10000);
		for (const share of [0.4, 0.78]) {
			const a = await cubesAt(page, share);
			await h.eventually(() => cubesAt(other.page, share), (r) => a.count > 0 && r.key === a.key, 'B sees the same cubes and colours at ' + share, 20000);
		}
		await cubesAt(page, null);
		await cubesAt(other.page, null);
	});

	await part(13, 'the window: time bar, one undo step, recipes', async () => {
		await setNode(page, { ...BASE });
		const panel = await openWindow();
		await workOnFx(panel);
		await panel.getByLabel('Moment of the effect').fill('0.5');
		await h.eventually(() => look(page), (r) => r.cubes > 100 && r.drawn === 0 && r.untouched, 'the time bar shows the middle', 10000);
		const held = await cubesAt(page, 0.5);
		await panel.getByLabel('Moment of the effect').fill('0.7');
		h.check((await cubesAt(page, 0.7)).key !== held.key, 'another moment is another picture');
		await panel.getByRole('button', { name: 'Stop', exact: true }).click();
		await h.eventually(() => look(page), idle, 'Stop: the four boxes', 6000);
		const fx = async () => (await effects()).find((d) => d.seed === 3 || d.seed === 5);
		const depth = await undoDepth(page);
		await panel.getByLabel('seconds (s)', { exact: true }).evaluate((/** @type {any} */ el) => {
			for (const v of ['8', '9', '10']) {
				el.value = v;
				el.dispatchEvent(new Event('input', { bubbles: true }));
			}
			el.dispatchEvent(new Event('change', { bubbles: true }));
		});
		await h.eventually(fx, (d) => d?.seconds === 10, 'a dragged slider writes where it stopped', 5000);
		h.check((await undoDepth(page)) === depth + 1, 'as one undo step');
		await panel.getByRole('button', { name: 'Recipe as text' }).click();
		const text = panel.getByLabel('Recipe as text');
		await text.fill('{"recipe":"build-effects","version":1,"seconds":99,"speed":1}');
		await panel.getByRole('button', { name: 'Use this text' }).click();
		const said = await panel.getByRole('status').innerText();
		h.check(said.includes('seconds: given 99, allowed is a number from 0.1 to 60.') && said.includes('"speed" is not a setting.') && (await fx())?.seconds === 10, 'a bad recipe is refused with every reason: ' + said.replace(/\n/g, ' '));
		await text.fill('{"recipe":"build-effects","version":1,"seconds":6,"mix":0.5,"seed":5}');
		await panel.getByRole('button', { name: 'Use this text' }).click();
		await h.eventually(fx, (d) => d?.seconds === 6 && d.mix === 0.5 && d.motion === 'fly in', 'a good recipe is taken', 5000);
		await closeWindow();
		await h.eventually(() => look(page), idle, 'closing the window ends the preview', 6000);
	});

	await part(14, 'the window on a phone', async () => {
		await page.setViewportSize({ width: 390, height: 844 });
		const panel = await openWindow();
		await workOnFx(panel);
		const size = await panel.evaluate((/** @type {any} */ el) => {
			const box = el.getBoundingClientRect();
			const small = [...el.querySelectorAll('button, select, input, textarea')]
				.filter((/** @type {any} */ e) => e.offsetParent && e.type !== 'checkbox')
				.map((/** @type {any} */ e) => [e.textContent.slice(0, 20) || e.getAttribute('aria-label') || e.id, Math.round(e.getBoundingClientRect().height)])
				.filter((/** @type {any} */ v) => v[1] < 43);
			const out = [...el.querySelectorAll('*')].filter((/** @type {any} */ e) => e.offsetParent && e.getBoundingClientRect().right > 391).length;
			return { left: box.left, right: box.right, small, out, wide: el.scrollWidth - el.clientWidth };
		});
		h.check(size.left >= 0 && size.right <= 390 && size.out === 0 && size.wide <= 1, 'it fits 390 px ' + JSON.stringify(size));
		h.check(size.small.length === 0, 'everything to press is finger-sized ' + JSON.stringify(size.small));
		await page.screenshot({ path: 'test-results/build-effects-phone.png' }).catch(() => {});
		await closeWindow();
		await page.setViewportSize({ width: 1280, height: 720 });
	});

	await part(15, 'a node saved by 1.0.0', async () => {
		const old = { label: 'fx', type: 'buildeffect', style: 'voxels', motion: 'swirl', direction: 'build', order: 'bottom up', seconds: 16, easing: 'smooth', size: 0.15, cubes: 2000, seed: 3, hideFirst: false };
		await page.evaluate((data) => {
			const S = window.__tp.test.v1;
			const swap = (list) => list.map((n) => (n.id === 'fx' ? { ...n, data } : n));
			S.flowNodes.update(swap);
			S.flowGraphs.update((all) => ({ ...all, scene: { ...all.scene, nodes: swap(all.scene.nodes) } }));
		}, old);
		const { label: _l, type: _t, ...same } = old;
		const was = await cubesAt(page, 0.5, { ...same, mix: 0, colour: 'own colours' });
		await setNode(page, { ...BASE, motion: 'swirl' });
		await page.waitForTimeout(500);
		const is = await cubesAt(page, 0.5, { ...same, mix: 0, colour: 'own colours' });
		const off = Object.keys(is.settings ?? {}).filter((k) => is.settings[k] !== was.settings?.[k]);
		const [a, b] = [was.key.split(/[,|:]/), is.key.split(/[,|:]/)];
		const at = a.findIndex((v, i) => v !== b[i]);
		h.check(was.count > 0 && was.grey === 0 && is.key === was.key, 'without the new settings and with their defaults: the same picture ' + JSON.stringify({ cubes: [was.count, is.count], grey: [was.grey, is.grey], settings: off.map((k) => [k, was.settings?.[k], is.settings[k]]), first: at < 0 ? null : [at, a[at], b[at]], moved: a.filter((v, i) => v !== b[i]).length }));
		await cubesAt(page, null);
	});

	await part(16, 'sink in', async () => {
		await setNode(page, { ...BASE, size: 0.1, mix: 1, seconds: 4, takeoverStyle: 'sink in' });
		const want = { takeoverStyle: 'sink in', seconds: 4, mix: 1 };
		const locked = await cubesAt(page, 0.9, want);
		await page.screenshot({ path: 'test-results/build-effects-sink-0.png' }).catch(() => {});
		const half = await cubesAt(page, 0.95, want);
		const r = await look(page);
		h.check(half.count === locked.count && half.key !== locked.key && r.drawn === 4 && r.cubes > 0 && r.untouched, 'half way in: the boxes and the cubes are both there ' + JSON.stringify({ cubes: [locked.count, half.count], drawn: r.drawn }));
		await page.screenshot({ path: 'test-results/build-effects-sink-1.png' }).catch(() => {});
		await cubesAt(page, null);
		await h.eventually(() => look(page), idle, 'let go: the four boxes', 6000);
	});

	await part(17, 'two motions', async () => {
		const at = async (more) => {
			await setNode(page, { ...BASE, size: 0.15, seconds: 5, ...more });
			return cubesAt(page, 0.35, { size: 0.15, seconds: 5, ...more });
		};
		const swirl = await at({ motion: 'swirl', motionTop: 'same' });
		const fly = await at({ motion: 'fly in', motionTop: 'same' });
		const both = await at({ motion: 'swirl', motionTop: 'fly in', changeAt: 0.5, changeSoft: 0.4 });
		h.check(both.count === swirl.count && both.key !== swirl.key && both.key !== fly.key, 'swirl below, fly in above: neither of the two alone ' + JSON.stringify({ cubes: both.count }));
		const again = await at({ motion: 'swirl', motionTop: 'fly in', changeAt: 0.5, changeSoft: 0.4 });
		h.check(again.key === both.key, 'and the same every time');
		await cubesAt(page, null);
	});

	await part(18, 'a breath', async () => {
		const set = { size: 0.12, mix: 1, seconds: 5, takeoverStyle: 'sink in', takeover: 2, leaveOrder: 'bottom up', leaveWave: 0.6 };
		const at = async (more, t) => {
			await setNode(page, { ...BASE, ...set, ...more });
			return cubesAt(page, t, { ...set, ...more });
		};
		const still = await at({ breath: 0 }, 0.75);
		const deep = await at({ breath: 1 }, 0.75);
		h.check(still.count > 0 && deep.count === still.count && deep.key !== still.key, 'the cubes swell on the way in ' + JSON.stringify({ cubes: deep.count }));
		const down = await at({ breath: 1, leaveOrder: 'top down' }, 0.75);
		h.check(down.key !== deep.key, 'from the top it is another picture');
		const locked = [await at({ breath: 0 }, 0.59), await at({ breath: 1 }, 0.59)];
		h.check(locked[0].key === locked[1].key, 'before the take over a breath changes nothing');
		await cubesAt(page, null);
		await h.eventually(() => look(page), idle, 'let go: the four boxes', 6000);
	});

	await part(19, 'own code', async () => {
		const EXAMPLE = 'const k = ease(clamp(progress * 2 - order)); out.y = y + (1 - k) * 6; out.ry = (1 - k) * 3; out.r = mix(0.9, r, k);';
		const base = { size: 0.15, seconds: 5, motion: 'swirl' };
		const says = () => page.evaluate(() => window.__buildEffects.ownSays('fx'));
		const own = (n = 200) =>
			page.evaluate(async (n) => {
				for (let i = 0; i < n; i++) {
					const o = window.__buildEffects.debug().clouds.map((c) => c.own).filter(Boolean);
					if (o.length && o.every((x) => !x.waiting)) return o;
					await new Promise((d) => requestAnimationFrame(d));
				}
				return window.__buildEffects.debug().clouds.map((c) => c.own);
			}, n);
		await setNode(page, { ...BASE, ...base, useCode: false, code: '' });
		const plain = await cubesAt(page, 0.4, { ...base, useCode: false });
		await setNode(page, { useCode: true, code: EXAMPLE });
		await cubesAt(page, 0.4, { useCode: true, code: EXAMPLE });
		const state = await own();
		const has = await page.evaluate(() => !/cannot run own code/.test(window.__buildEffects.ownSays('fx')));
		const coded = await cubesAt(page, 0.4, { useCode: true, code: EXAMPLE });
		if (!has) {
			h.check(coded.key === plain.key && /cannot run/.test(await says()), 'an app without the sandbox call: the set motion, and it says so');
		} else {
			h.check(coded.key !== plain.key && (await says()) === '', 'the text moves the cubes, in the real sandbox ' + JSON.stringify({ cubes: coded.count, state }));
			await cubesAt(page, 0.7, { useCode: true });
			h.check((await cubesAt(page, 0.4, { useCode: true })).key === coded.key, 'the same moment is the same picture');
			await page.screenshot({ path: 'test-results/build-effects-own-code.png' }).catch(() => {});
			for (const [what, code, why] of [
				['a wrong text', 'out.y = nope;', /nope/],
				['a text that reaches for the page', 'window.alert(1);', /./],
				['a text without an end', 'for (;;) {}', /./]
			]) {
				await setNode(page, { code });
				await cubesAt(page, 0.4, { code });
				await own();
				const c = await cubesAt(page, 0.4, { code });
				h.check(c.key === plain.key && why.test(await says()), what + ': the set motion runs, and it says why: ' + (await says()));
			}
		}
		await setNode(page, { useCode: false, code: '' });
		await cubesAt(page, null);
		await h.eventually(() => look(page), idle, 'let go: the four boxes', 6000);
	});

	await part(8, 'unloaded in the middle', async () => {
		await setNode(page, BASE);
		await setNode(page, { seconds: 30 });
		await fire(page);
		await h.eventually(() => look(page), (r) => r.cubes > 100, 'premise: a build runs', 10000);
		await page.evaluate(() => window.__tp.test.v1.moduleSDK.unloadModule('build-effects'));
		await page.waitForTimeout(500);
		const left = await page.evaluate(() => {
			let sc;
			window.__tp.test.v1.objectsGroup.subscribe((v) => (sc = v))();
			while (sc.parent) sc = sc.parent;
			return { group: !!sc.getObjectByName('build-effects'), debug: typeof window.__buildEffects };
		});
		const end = await look(page);
		h.check(!left.group && left.debug === 'undefined' && end.drawn === 4 && end.untouched, 'the boxes are back and nothing of the module is left ' + JSON.stringify([left, end]));
	});

	h.check(errors.length === 0, 'no page error ' + errors.join(' | ').slice(0, 300));
	await h.finish(browser);
});
