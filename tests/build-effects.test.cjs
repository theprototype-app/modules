// build-effects flight: the REAL zip through the Modules manager, on one person and then two.
//   1. voxels on a group of four boxes: half way only cubes are drawn, the objects themselves, a save and the
//      undo depth are untouched; at the end the boxes are back, no cube is left and Done counted once
//   2. deleted in the middle and undone: the group comes back visible (an undo step never holds a hidden object)
//   3. pieces and hologram half way
//   4. breaking apart in Play: gone and still saved whole, back when Play stops
//   5. a Timeline playhead moves a helper object, its distance feeds Progress: the same moment, the same cubes
//   6. a second person who joins in the middle sees the same moment and the same end
//   7. the window: add to a selected object, save a mix, use it
//   8. unloading the module in the middle leaves nothing behind
//
//   npm run pack -- build-effects
//   APP_URL=https://localhost:5188/ npm test -- build-effects
const h = require('./helpers.cjs');

const BOX = 'mod-build-effects-mixes';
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

	console.log('\n=== 1. voxels ===');
	const before = await saved(page);
	await fire(page);
	/** @type {any} */ let mid;
	await h.eventually(async () => (mid = await look(page)), (r) => r.drawn === 0 && r.cubes > 100, 'half way only cubes are drawn', 12000);
	h.check(mid.untouched, 'between frames every box is visible on its own layer');
	h.check((await saved(page)) === before, 'a save in the middle writes the same scene, undo has no new step');
	await h.eventually(() => look(page), idle, 'at the end the four boxes are back and no cube is left', 30000);
	h.check((await saved(page)) === before, 'the scene is exactly as before');
	await h.eventually(() => counted(page), (n) => n === 1, 'Done counted once', 4000);

	console.log('\n=== 2. deleted in the middle, then undone ===');
	await fire(page);
	await h.eventually(() => look(page), (r) => r.cubes > 100, 'premise: it runs again', 10000);
	await page.evaluate((u) => window.__tp.test.v1.objectActions.deleteObjectsByUuid([u]), ids.group);
	await h.eventually(() => page.evaluate(() => window.__buildEffects.debug().children), (n) => n === 0, 'the cubes go with the object', 5000);
	await page.evaluate(() => window.__tp.test.v1.history.undo());
	await h.eventually(() => look(page), (r) => r.untouched, 'undo brings it back whole and visible', 10000);
	await h.eventually(() => look(page), idle, 'and the effect runs out', 30000);

	console.log('\n=== 3. pieces and hologram ===');
	await setNode(page, { style: 'pieces', motion: 'rain down', seconds: 12 });
	await fire(page);
	await h.eventually(async () => (mid = await look(page)), (r) => r.first && !r.last, 'pieces: the lowest stands while the highest waits', 12000);
	h.check(mid.untouched && mid.children === 0, 'pieces: nothing extra in the scene');
	await h.eventually(() => look(page), idle, 'pieces: all four stand', 30000);
	await setNode(page, { style: 'hologram' });
	await fire(page);
	await h.eventually(() => look(page), (r) => r.children === 1 && r.first && !r.last && r.untouched, 'hologram: blocks stand in for the upper boxes', 12000);
	await h.eventually(() => look(page), idle, 'hologram: all four stand', 30000);

	console.log('\n=== 4. breaking apart in Play ===');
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

	console.log('\n=== 5. a Timeline playhead ===');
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

	console.log('\n=== 6. a second person, joining in the middle ===');
	await setNode(page, { motion: 'fly in', seconds: 60 });
	const B = await h.setupPage(browser, 'B', { context: { viewport: { width: 1280, height: 720 } } });
	B.page.on('pageerror', (e) => errors.push(String(e)));
	await h.installModule(B, 'build-effects');
	await h.sceneCommand(B.page, '/clear all');
	await fire(page);
	await h.connect(B, A);
	await h.eventually(() => look(B.page), (r) => r.cubes > 100 && r.drawn === 0 && r.untouched, 'B sees the build that started before B came', 30000);
	const [a, b] = await Promise.all([look(page), look(B.page)]);
	h.check(a.cubes === b.cubes && a.cubes > 0, `with the same cubes (${a.cubes} and ${b.cubes})`);
	await h.eventually(() => look(B.page), idle, 'B ends with the four boxes', 90000);
	await h.eventually(() => look(page), idle, 'and so does A', 15000);

	console.log('\n=== 7. the window ===');
	await page.evaluate((u) => window.__tp.test.v1.objectActions.applySelectionSet([u]), ids.anchor);
	await page.evaluate((id) => window.__tp.test.v1.moduleToolboxes.openModuleToolbox(id), BOX);
	const panel = page.locator('.build-effects-window');
	await panel.waitFor({ state: 'visible', timeout: 10000 });
	await panel.getByRole('button', { name: 'Add to the selected object' }).click();
	const effects = () =>
		page.evaluate(() => {
			let g;
			window.__tp.test.v1.flowGraphs.subscribe((v) => (g = v))();
			return g.scene.nodes.filter((n) => n.type === 'buildeffect').map((n) => n.data);
		});
	await h.eventually(effects, (l) => l.length === 2, 'a second effect was added for the selected object', 5000);
	await panel.getByLabel('Mix', { exact: true }).selectOption('Drop in');
	await panel.getByRole('button', { name: 'Use' }).click();
	await h.eventually(effects, (l) => l.some((d) => d.style === 'pieces' && d.easing === 'bounce'), 'Use puts the mix on the node', 5000);
	await panel.getByLabel('Name of your mix').fill('Mine');
	await panel.getByRole('button', { name: 'Save' }).click();
	await h.eventually(() => panel.getByLabel('Mix', { exact: true }).inputValue(), (v) => v === 'Mine', 'your own mix is in the list', 5000);

	console.log('\n=== 8. unloaded in the middle ===');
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

	h.check(errors.length === 0, 'no page error ' + errors.join(' | ').slice(0, 300));
	await h.finish(browser);
});
