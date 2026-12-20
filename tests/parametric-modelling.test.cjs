// parametric-modelling test-flight: the REAL zip (sculta wasm inside) on peer A; peer B has NO module.
//
// THE CLAIMS (object first): (1) Add search "Bolt" places a parametric part: a REAL object stamped with
// its recipe, list_scene shows the recipe; B (no module) sees the mesh; (2) the assistant's create_part
// makes one from a Y-up recipe at an exact position (no floor drop) and answers closed + bounds;
// (3) select + the real gizmo arrow moves it; (4) the Inspector's "Edit recipe" opens the recipe in the
// Code tab; an edit + Save rebuilds it IN PLACE (same uuid, moved position kept), B gets the new mesh,
// one undo puts recipe and mesh back on A and B; (5) set_geometry {recipe} rebuilds, {parametric:
// "convert"} keeps the recipe (Inspector: Restore parametric), "restore" brings it back; (6) a Set part
// value node changes a recipe number at play time on A only (local), Stop restores; B unchanged.
//
//   npm run pack -- parametric-modelling && APP_URL=https://localhost:<port>/ node tests/parametric-modelling.test.cjs
const h = require('./helpers.cjs');

/** meshes in the SHARED scene (objectsGroup) with triangles: a live part must never be one */
const sharedMeshes = (peer) =>
	peer.page.evaluate(() => {
		let group;
		window.__tp.test.v1.objectsGroup.subscribe((g) => (group = g))();
		const out = [];
		for (const o of group?.children ?? []) {
			let tris = 0;
			o.traverse((m) => {
				if (m.isMesh && m.geometry) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
			});
			if (tris) {
				o.updateMatrixWorld(true);
				const box = new window.__tp.test.v1.THREE.Box3().setFromObject(o);
				out.push({ uuid: o.uuid, name: o.name, tris, size: box.getSize(new window.__tp.test.v1.THREE.Vector3()).toArray(), minY: box.min.y });
			}
		}
		return out;
	});
const near = (a, b) => Math.abs(a - b) < 0.02;
const sized = (s, x, y, z) => !!s && near(s[0], x) && near(s[1], y) && near(s[2], z);
const undo = (peer) => peer.page.evaluate(() => window.__tp.test.v1.history.undo());
const partOf = async (peer, uuid) => (await sharedMeshes(peer)).find((m) => m.uuid === uuid);
const posOf = (peer, uuid) =>
	peer.page.evaluate((u) => {
		let g;
		window.__tp.test.v1.objectsGroup.subscribe((v) => (g = v))();
		return g?.getObjectByProperty('uuid', u)?.position.toArray() ?? null;
	}, uuid);
const tool = (peer, name, args) => peer.page.evaluate(([n, a]) => window.__tp.test.v1.aiTools.executeAiTool(n, a), [name, args]);

/** screen point on the gizmo's +X translate arrow (the real picker, as gizmo-orbit-leak does) */
const arrowPoint = (page) =>
	page.evaluate(() => {
		let controls = null;
		let cam = null;
		window.__tp.test.v1.TControls.subscribe((v) => (controls = v))();
		window.__tp.test.v1.globalCamera.subscribe((v) => (cam = v))();
		const helper = controls?.getHelper?.() ?? controls;
		if (!helper || !cam) return null;
		let pick = null;
		helper.traverse((n) => {
			if (!pick && n.isMesh && n.name === 'X') pick = n;
		});
		if (!pick) return null;
		// the arrow's own shape (its picker sits at the gizmo centre; the geometry runs along +X)
		const T = window.__tp.test.v1.THREE;
		pick.updateWorldMatrix(true, false);
		const v = new T.Box3().setFromObject(pick).getCenter(new T.Vector3());
		v.project(cam);
		return [((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight];
	});

const stampOf = (peer, uuid) =>
	peer.page.evaluate((u) => {
		let g;
		window.__tp.test.v1.objectsGroup.subscribe((v) => (g = v))();
		const mm = g?.getObjectByProperty('uuid', u)?.userData?.moduleModel;
		return mm ? JSON.parse(JSON.stringify({ module: mm.module, recipe: mm.data?.recipe, converted: !!mm.data?.converted })) : null;
	}, uuid);
const select = async (peer, uuid) => {
	await peer.page.evaluate((u) => window.__tp.test.v1.objectActions.selectObject(u), uuid);
	await peer.page.evaluate(() => window.__tp.test.v1.inspectorClose.set(false));
};

h.run(async () => {
	const browser = await h.launch();
	const A = await h.setupPage(browser, 'A', { context: { viewport: { width: 1600, height: 900 } } });
	const B = await h.setupPage(browser, 'B');
	await h.installModule(A, 'parametric-modelling');
	await h.connect(B, A);
	h.check(!(await B.page.evaluate(() => typeof window.__parametricPart)).includes('object'), 'B has no Parametric modelling module');

	// (1) Add search: "Bolt" under Parametric part
	await A.page.evaluate(() => window.__tp.test.v1.enableShiftAdd.set(true));
	const before = new Set((await sharedMeshes(A)).map((m) => m.uuid));
	await A.page.mouse.move(800, 450);
	await A.page.keyboard.press('Shift+KeyA');
	const addBox = A.page.locator('#add-search-input');
	await addBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
	await A.page.keyboard.type('bolt');
	await A.page.keyboard.press('Enter');
	const bolt = await h.eventually(() => sharedMeshes(A), (ms) => ms.some((m) => !before.has(m.uuid) && m.name === 'Bolt'), 'Add search "Bolt" places a parametric part', 30000).then(() => sharedMeshes(A)).then((ms) => ms.find((m) => !before.has(m.uuid) && m.name === 'Bolt'));
	const boltStamp = bolt ? await stampOf(A, bolt.uuid) : null;
	h.check(boltStamp?.module === 'parametric-modelling' && /^cyl 0.18 0.12 6/.test(boltStamp.recipe ?? ''), 'the bolt carries its recipe on the object: ' + JSON.stringify(boltStamp));
	const listed = JSON.stringify(await tool(A, 'list_scene', {}));
	h.check(!!bolt && listed.includes(bolt.uuid) && listed.includes('cyl 0.18 0.12 6'), 'list_scene shows the part with its recipe');
	if (bolt) await h.eventually(() => partOf(B, bolt.uuid), (m) => !!m && m.tris === bolt.tris, 'B (no module) sees the bolt mesh', 20000);

	// (2) create_part from a recipe, an exact position (no floor drop)
	const made = await tool(A, 'create_part', { name: 'Bracket', recipe: 'box 1 2 3 | bevel 0.05', position: [3, 1, 0] });
	console.log('  diag create_part: ' + JSON.stringify(made).slice(0, 300));
	const uuid = made?.uuid;
	h.check(!!uuid && /closed/.test(made.status ?? '') && !/NOT/.test(made.status) && /bounds 2\.5 0 -1\.5 to 3\.5 2 1\.5/.test(made.status), 'create_part answers the uuid, closed and world bounds (Y-up: 2 tall, centred at y 1)');
	const placed = await partOf(A, uuid);
	h.check(sized(placed?.size, 1, 2, 3) && near(placed.minY, 0), 'A: a real object, 1 wide, 2 TALL, 3 deep at the asked position: ' + JSON.stringify(placed?.size));
	const noModule = await tool(B, 'create_part', { recipe: 'box' });
	h.check(/Parametric modelling module/.test(String(noModule?.error)), 'create_part on B (no module) says it needs the module: ' + String(noModule?.error).slice(0, 80));
	await h.eventually(() => partOf(B, uuid), (m) => !!m && sized(m.size, 1, 2, 3), 'B (no module) sees the same object, same mesh', 20000);

	// (3) select + drag the real gizmo arrow
	await select(A, uuid);
	await A.page.waitForTimeout(800);
	const start = await posOf(A, uuid);
	const point = await arrowPoint(A.page);
	h.check(!!point, 'the gizmo arrow is on screen for the selected part');
	if (point) {
		await A.page.mouse.move(point[0], point[1]);
		await A.page.mouse.down();
		await A.page.mouse.move(point[0] + 90, point[1] + 6, { steps: 10 });
		await A.page.mouse.up();
	}
	await h.eventually(() => posOf(A, uuid), (p) => Math.abs(p[0] - start[0]) > 0.1, 'the gizmo drag moves the part', 4000);
	const moved = await posOf(A, uuid);
	await h.eventually(() => posOf(B, uuid), (p) => !!p && near(p[0], moved[0]), 'B sees it moved', 8000);

	// (4) Inspector: Edit recipe opens the Code tab; edit + Save rebuilds in place
	const button = A.page.locator('#model-module-parametric-modelling-edit-recipe');
	await h.eventually(() => button.count(), (n) => n === 1, 'the Inspector shows an Edit recipe button on the part', 8000);
	h.check((await A.page.locator('#model-module-parametric-modelling-export-step').count()) === 1 && (await A.page.locator('#model-module-parametric-modelling-convert').count()) === 1, 'Inspector: Export STEP and Convert to mesh buttons too');
	await button.click();
	await A.page.waitForFunction(() => [...document.querySelectorAll('.cm-content')].some((e) => /box 1 2 3/.test(e.textContent)), null, { timeout: 20000 });
	h.check(true, 'Edit recipe: the Code tab holds the recipe');
	const editor = A.page.locator('.cm-content', { hasText: 'box 1 2 3' }).first();
	await editor.click();
	await A.page.keyboard.press('ControlOrMeta+A');
	await A.page.keyboard.insertText('box 1 1 1 | bevel 0.05');
	await A.page.keyboard.press('ControlOrMeta+S');
	await h.eventually(() => partOf(A, uuid), (m) => !!m && sized(m.size, 1, 1, 1), 'Save rebuilds the part in place (same uuid, now 1 x 1 x 1)', 30000);
	const kept = await posOf(A, uuid);
	h.check(near(kept[0], moved[0]) && near(kept[1], moved[1]) && near(kept[2], moved[2]), 'the moved position is kept');
	h.check((await stampOf(A, uuid))?.recipe === 'box 1 1 1 | bevel 0.05', 'the object carries the edited recipe');
	await h.eventually(() => partOf(B, uuid), (m) => !!m && sized(m.size, 1, 1, 1), 'B (no module) gets the rebuilt mesh', 20000);
	await undo(A);
	await h.eventually(() => Promise.all([partOf(A, uuid), partOf(B, uuid), stampOf(A, uuid)]), ([a, b, d]) => sized(a?.size, 1, 2, 3) && sized(b?.size, 1, 2, 3) && d?.recipe === 'box 1 2 3 | bevel 0.05', 'one undo puts the recipe and the mesh back on A and B', 30000);

	// (5) the assistant edits: set_geometry {recipe}, then convert and restore
	const edited = await tool(A, 'set_geometry', { updates: [{ uuid, recipe: 'box 1 3 3 | bevel 0.05' }] });
	console.log('  diag set_geometry: ' + JSON.stringify(edited).slice(0, 300));
	await h.eventually(() => partOf(B, uuid), (m) => sized(m?.size, 1, 3, 3), 'set_geometry {recipe} rebuilds it in place (B sees 3 tall)', 30000);
	await tool(A, 'set_geometry', { updates: [{ uuid, parametric: 'convert' }] });
	await h.eventually(() => stampOf(A, uuid), (d) => d?.converted === true && d.recipe === 'box 1 3 3 | bevel 0.05', 'convert: the object keeps its recipe, marked converted', 30000);
	await select(A, uuid);
	await h.eventually(() => A.page.locator('#model-module-parametric-modelling-restore').count(), (n) => n === 1, 'Inspector: Restore parametric on the converted mesh', 8000);
	h.check((await A.page.locator('#model-module-parametric-modelling-convert').count()) === 0, 'Inspector: no Convert on a converted mesh');
	await tool(A, 'set_geometry', { updates: [{ uuid, parametric: 'restore' }] });
	await h.eventually(() => stampOf(A, uuid), (d) => d?.converted === false, 'restore: parametric again', 30000);

	// (6) Set part value at play time: number 2 (the box height) to 0.5 on A's own copy
	await tool(A, 'create_flow_nodes', { graph: uuid, text: 's = setpartvalue {number: 2, value: 0.5}' });
	await A.page.evaluate(() => window.__tp.test.v1.playMode.requestPlay());
	// A shows the play-time mesh through the module's LOCAL display mesh; the shared object keeps its saved
	// mesh (only hidden), so no send, late joiner's copy or save can carry the play-time one
	const shown = () => A.page.evaluate((u) => window.__parametricPart?.debug().shown?.[u] ?? null, uuid);
	await h.eventually(shown, (s) => sized(s, 1, 0.5, 3), 'Play: Set part value rebuilds A\'s copy (0.5 tall)', 30000);
	h.check((await stampOf(A, uuid))?.recipe === 'box 1 3 3 | bevel 0.05', 'the play-time change is local: the saved recipe is unchanged');
	const during = await partOf(A, uuid);
	h.check(sized(during?.size, 1, 3, 3), 'during Play the shared object on A still holds the saved mesh (3 tall), so nothing can send the play-time one');
	await A.page.evaluate(() => window.__tp.test.v1.playMode.exitPlay());
	await h.eventually(() => A.page.evaluate((u) => {
		let g;
		window.__tp.test.v1.objectsGroup.subscribe((v) => (g = v))();
		let mesh = null;
		g?.getObjectByProperty('uuid', u)?.traverse((m) => { if (!mesh && m.isMesh) mesh = m; });
		return { shown: window.__parametricPart?.debug().shown ?? {}, count: mesh?.geometry?.drawRange?.count ?? null };
	}, uuid), (r) => Object.keys(r.shown).length === 0 && r.count === Infinity, 'Stop puts the saved mesh back (local display gone, shared mesh drawn again)', 10000);
	await h.eventually(() => partOf(A, uuid), (m) => sized(m?.size, 1, 3, 3), 'Stop: A is 3 tall', 10000);
	// B (no module) never rebuilds and must never be SENT the play-time mesh: still 3 tall after Stop
	await h.eventually(() => partOf(B, uuid), (m) => sized(m?.size, 1, 3, 3), 'B never got the play-time mesh (still 3 tall after Stop)', 15000);

	// (7) step cards in Inspector > Model (core api.registerObjectControls): a slider, off, add, one undo each
	await select(A, uuid);
	const card = (name) => A.page.locator(`[data-module-controls="parametric-modelling:steps"] [data-group="${name}"]`);
	await h.eventually(() => Promise.all([card('1 box').count(), card('2 bevel').count(), card('Add step').count()]), (n) => n.every((x) => x === 1), 'Inspector shows one card per step (1 box, 2 bevel) and Add step', 10000);
	h.check((await card('1 box').locator('[data-control-key]').count()) === 0 && (await card('2 bevel').locator('[data-control-key="off:1"]').count()) === 1, 'the shape card has no buttons; the bevel card can switch off');
	const height = A.page.locator('#model-control-step0-a1');
	const shownHeight = await height.inputValue();
	h.check(Number(shownHeight) === 3, 'the height slider reads the recipe (3): ' + shownHeight);
	await height.fill('2');
	await height.press('Enter');
	await h.eventually(() => Promise.all([stampOf(A, uuid), partOf(B, uuid)]), ([d, b]) => d?.recipe === 'box 1 2 3 | bevel 0.05' && sized(b?.size, 1, 2, 3), 'the height slider rebuilds the part for everyone (2 tall on B)', 30000);
	h.check((await A.page.evaluate(() => window.__parametricPart?.debug().previews)).length === 0, 'after the commit no local preview is left');
	await undo(A);
	await h.eventually(() => Promise.all([stampOf(A, uuid), partOf(B, uuid)]), ([d, b]) => d?.recipe === 'box 1 3 3 | bevel 0.05' && sized(b?.size, 1, 3, 3), 'one undo puts the slider change back on A and B', 30000);
	const bevelled = (await partOf(A, uuid))?.tris ?? 0;
	await card('2 bevel').locator('[data-control-key="off:1"]').click();
	await h.eventually(() => Promise.all([stampOf(A, uuid), partOf(A, uuid)]), ([d, m]) => d?.recipe === 'box 1 3 3 | off bevel 0.05' && m?.tris === 12 && bevelled > 12, 'switch off: the recipe keeps "off bevel" and the part is a plain 12-triangle box (was ' + bevelled + ')', 30000);
	await h.eventually(() => card('2 bevel (off)').count(), (n) => n === 1, 'the card says (off)', 8000);
	await card('Add step').locator('[data-control-key="add:shell"]').click();
	await h.eventually(() => stampOf(A, uuid), (d) => d?.recipe === 'box 1 3 3 | off bevel 0.05 | shell 0.05', 'Add shell appends a step', 30000);
	await undo(A);
	await undo(A);
	await h.eventually(() => stampOf(A, uuid), (d) => d?.recipe === 'box 1 3 3 | bevel 0.05', 'two undos: the add and the switch-off are one step each', 30000);

	// (7b) the assistant reaches the same: set_geometry with an 'off' step, then back
	await tool(A, 'set_geometry', { updates: [{ uuid, recipe: 'box 1 3 3 | off bevel 0.05' }] });
	await h.eventually(() => Promise.all([stampOf(A, uuid), partOf(B, uuid)]), ([d, b]) => d?.recipe === 'box 1 3 3 | off bevel 0.05' && b?.tris === 12, 'AI: set_geometry with an off step builds the plain box (B: 12 triangles)', 30000);
	await undo(A);
	await h.eventually(() => stampOf(A, uuid), (d) => d?.recipe === 'box 1 3 3 | bevel 0.05', 'undo takes the AI edit back', 30000);

	// (8) viewport handles: drag the width dot (+X face) to the right
	const handlesBtn = A.page.locator('#model-module-handles');
	await h.eventually(() => handlesBtn.count(), (n) => n === 1, 'Inspector shows a Handles button for the box', 8000);
	await handlesBtn.click();
	const dots = () =>
		A.page.evaluate(() => {
			let root;
			window.__tp.test.v1.globalScene.subscribe((v) => (root = v))();
			let cam;
			let renderer;
			window.__tp.test.v1.globalCamera.subscribe((v) => (cam = v))();
			window.__tp.test.v1.globalRenderer.subscribe((v) => (renderer = v))();
			const g = root?.getObjectByName('__moduleHandles');
			if (!g || !cam || !renderer) return [];
			const rect = renderer.domElement.getBoundingClientRect();
			return g.children.map((m) => {
				const v = m.position.clone().project(cam);
				return { key: m.userData.handleKey, x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height, wx: m.position.x };
			});
		});
	const dotList = await h.eventually(dots, (d) => d.length === 3, 'Handles: three dots on the box (width, height, depth)', 8000).then(() => dots());
	const w = dotList.find((d) => d.key === 'step0.a0');
	const p0 = await posOf(A, uuid);
	h.check(!!w && Math.abs(w.wx - (p0[0] + 0.5)) < 0.02, 'the width dot sits on the +X face (x = ' + (w?.wx ?? 'none') + ')');
	const camAt = () => A.page.evaluate(() => { let c; window.__tp.test.v1.globalCamera.subscribe((v) => (c = v))(); return c.position.toArray(); });
	const cam0 = await camAt();
	if (w) {
		// Esc during a drag: nothing changes
		await A.page.mouse.move(w.x, w.y);
		await A.page.mouse.down();
		await A.page.mouse.move(w.x + 80, w.y, { steps: 8 });
		await h.eventually(() => A.page.evaluate(() => window.__parametricPart?.debug().previews), (p) => p.length === 1, 'dragging the dot previews locally (premise: the press grabbed the handle)', 15000);
		h.check((await stampOf(A, uuid))?.recipe === 'box 1 3 3 | bevel 0.05', 'during the drag the recipe is not written');
		await A.page.keyboard.press('Escape');
		await A.page.mouse.up();
		await A.page.waitForTimeout(1500);
		h.check((await stampOf(A, uuid))?.recipe === 'box 1 3 3 | bevel 0.05', 'Esc during a drag writes nothing');
		// a deselect in the middle of a drag: the preview goes away, nothing is written, the shared mesh is drawn again
		const mid = (await dots()).find((d) => d.key === 'step0.a0');
		if (mid) {
			await A.page.mouse.move(mid.x, mid.y);
			await A.page.mouse.down();
			await A.page.mouse.move(mid.x + 60, mid.y, { steps: 6 });
			await h.eventually(() => A.page.evaluate(() => window.__parametricPart?.debug().previews), (p) => p.length === 1, 'premise: the second drag previews', 15000);
			await A.page.evaluate(() => window.__tp.test.v1.objectActions.deselectObject());
			await A.page.mouse.up();
			const drawn = () =>
				A.page.evaluate((u) => {
					let g;
					window.__tp.test.v1.objectsGroup.subscribe((v) => (g = v))();
					let mesh = null;
					g?.getObjectByProperty('uuid', u)?.traverse((m) => { if (!mesh && m.isMesh) mesh = m; });
					return { previews: window.__parametricPart?.debug().previews ?? [], count: mesh?.geometry?.drawRange?.count ?? null };
				}, uuid);
			await h.eventually(drawn, (r) => r.previews.length === 0 && r.count === Infinity, 'a deselect mid-drag ends the preview and draws the shared mesh again', 10000);
			const afterDeselect = (await stampOf(A, uuid))?.recipe;
			h.check(afterDeselect === 'box 1 3 3 | bevel 0.05', 'a deselect mid-drag writes nothing: ' + afterDeselect);
			await select(A, uuid);
			await handlesBtn.click();
			await h.eventually(dots, (d) => d.length === 3, 'Handles on again after reselecting', 8000);
		}
		// the real drag
		const again = (await dots()).find((d) => d.key === 'step0.a0');
		h.check(!!again, 'Esc during a drag keeps the handles shown');
		if (!again) throw new Error('no handles after Esc');
		await A.page.mouse.move(again.x, again.y);
		await A.page.mouse.down();
		await A.page.mouse.move(again.x + 80, again.y, { steps: 8 });
		await A.page.mouse.up();
	}
	const wide = await h.eventually(() => stampOf(A, uuid), (d) => { const m = /^box (\S+) 3 3/.exec(d?.recipe ?? ''); return !!m && Number(m[1]) > 1.05; }, 'releasing the dot writes a wider box into the recipe', 30000).then(() => stampOf(A, uuid));
	const wNow = Number(/^box (\S+)/.exec(wide?.recipe ?? '')?.[1]);
	await h.eventually(() => partOf(B, uuid), (m) => !!m && near(m.size[0], wNow), 'B (no module) gets the wider mesh (' + wNow + ')', 30000);
	const cam1 = await camAt();
	h.check(cam0.every((v, i) => Math.abs(v - cam1[i]) < 1e-6), 'the handle drag never orbits the camera');
	h.check((await posOf(A, uuid)).every((v, i) => near(v, p0[i])), 'the handle drag never moves the object (no gizmo, no selection drag)');
	await undo(A);
	await h.eventually(() => stampOf(A, uuid), (d) => d?.recipe === 'box 1 3 3 | bevel 0.05', 'one undo takes the handle drag back', 30000);
	await A.page.evaluate(() => window.__tp.test.v1.objectActions.deselectObject());
	await h.eventually(dots, (d) => d.length === 0, 'deselecting hides the handles', 8000);

	// (9) a viewer (roles plugin stand-in): the Model section's controls write nothing
	await A.page.evaluate(() => window.__tp.test.v1.cloudHooks.rolesInfo.set({ myId: 'a', myRole: 'viewer', amAdmin: false, order: [], roleOf: () => 'viewer', setRole() {} }));
	await select(A, uuid);
	await h.eventually(() => A.page.locator('#model-source-replace').isDisabled(), (d) => d === true, 'viewer: Replace model is disabled', 8000);
	const vh = A.page.locator('#model-control-step0-a1');
	h.check((await vh.count()) === 1, 'premise: the viewer sees the step sliders');
	await vh.fill('1.5');
	await vh.press('Enter');
	await A.page.waitForTimeout(2500);
	h.check((await stampOf(A, uuid))?.recipe === 'box 1 3 3 | bevel 0.05' && (await A.page.evaluate(() => window.__parametricPart?.debug().previews)).length === 0, 'viewer: a slider change writes and previews nothing');
	await A.page.evaluate(() => window.__tp.test.v1.cloudHooks.rolesInfo.set(null));

	// (10) hand work: a part whose mesh was edited by hand is not rebuilt silently; the slider asks once
	await A.page.evaluate((u) => {
		let g;
		window.__tp.test.v1.objectsGroup.subscribe((v) => (g = v))();
		g?.getObjectByProperty('uuid', u)?.traverse((o) => o.isMesh && (o.userData.vertexEdited = true));
	}, uuid);
	await select(A, uuid);
	const hh = A.page.locator('#model-control-step0-a1');
	await h.eventually(() => hh.isDisabled(), (d) => d === false, 'premise: an Editor again, the height slider is on', 8000);
	await hh.fill('2.5');
	await hh.press('Enter');
	await h.eventually(() => A.page.locator('#confirm-dialog-cancel').count(), (n) => n === 1, 'hand-edited mesh: the slider asks before rebuilding', 10000);
	await A.page.locator('#confirm-dialog-cancel').click();
	await A.page.waitForTimeout(1200);
	h.check((await stampOf(A, uuid))?.recipe === 'box 1 3 3 | bevel 0.05' && (await A.page.evaluate(() => window.__parametricPart?.debug().previews)).length === 0, 'Keep my edits: nothing written, no preview left');
	await hh.fill('2');
	await hh.press('Enter');
	await h.eventually(() => A.page.locator('#confirm-dialog-ok').count(), (n) => n === 1, 'asked again on the next change', 10000);
	await A.page.locator('#confirm-dialog-ok').click();
	await h.eventually(() => Promise.all([stampOf(A, uuid), partOf(B, uuid)]), ([d, b]) => d?.recipe === 'box 1 2 3 | bevel 0.05' && sized(b?.size, 1, 2, 3), 'Rebuild: the part is rebuilt for everyone', 30000);
	await undo(A);
	await h.eventually(() => stampOf(A, uuid), (d) => d?.recipe === 'box 1 3 3 | bevel 0.05', 'one undo takes the confirmed rebuild back', 30000);

	console.log('  debug: ' + JSON.stringify(await A.page.evaluate(() => window.__parametricPart?.debug())).slice(0, 400));
	await h.finish(browser);
});
