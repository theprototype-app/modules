// parametric-modelling test-flight: the REAL zip (sculta wasm inside) on peer A; peer B has NO module.
//
// THE CLAIMS: (1) the assistant's own flow tool adds a Parametric part node and the part is a REAL
// scene object: placed once (bottom on the floor), in list_scene, Y-up sizes (box 1 2 3 = 2 tall);
// (2) B, without the module, sees the same object and mesh; (3) select + the real gizmo arrow moves
// it; (4) the Inspector's "Edit recipe" button opens the recipe in the Code tab; an edit + Save
// rebuilds it IN PLACE (same uuid, the moved position kept) and B gets the new mesh; one undo puts
// the recipe and mesh back on A and B; (5) a slider preview stays in A's tab (B's mesh does not
// change until the commit); (6) convert: true (the assistant's update_flow_nodes) keeps the recipe,
// the Inspector then offers Restore parametric.
//
//   npm run pack -- parametric-modelling && APP_URL=https://localhost:<port>/ node tests/parametric-modelling.test.cjs
const h = require('./helpers.cjs');

const nodesOf = (peer) =>
	peer.page.evaluate(() =>
		window.__tp.test.v1
			.allNodes()
			.filter((n) => n.type === 'parametricpart')
			.map((n) => ({ id: n.id, data: { ...(n.data ?? {}) } }))
	);
const dataOf = (peer) => nodesOf(peer).then((ns) => ns[0]?.data ?? {});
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

h.run(async () => {
	const browser = await h.launch();
	const A = await h.setupPage(browser, 'A', { context: { viewport: { width: 1600, height: 900 } } });
	const B = await h.setupPage(browser, 'B');
	await h.installModule(A, 'parametric-modelling');
	await h.connect(B, A);

	// (1) the assistant's flow tool, as a connected AI calls it
	const described = JSON.stringify(await tool(A, 'describe_node_types', { types: ['parametricpart'] }));
	console.log('  diag describe: ' + described.slice(0, 600));
	h.check(/Y-up/.test(described) && /at x y z/.test(described) && /convert: true/.test(described) && /pipe ro ri h/.test(described), 'describe_node_types: Y-up recipe, every shape, at, convert');
	await tool(A, 'create_flow_nodes', { graph: 'scene', text: 's = parametricpart "Bracket part" {recipe: "box 1 2 3 | bevel 0.05", name: "Bracket"}' });
	await h.eventually(() => nodesOf(A), (ns) => ns.length === 1, 'the AI flow tool added a Parametric part node', 8000);
	const [node] = await nodesOf(A);
	await h.eventually(() => dataOf(A), (d) => !!d.part && /closed/.test(d.status ?? '') && !/NOT/.test(d.status) && /bounds/.test(d.status), 'the node names its part; status: triangles, closed, bounds', 30000);
	const uuid = (await dataOf(A)).part;
	const placed = await partOf(A, uuid);
	h.check(sized(placed?.size, 1, 2, 3) && near(placed.minY, 0), 'A: a real object, 1 wide, 2 TALL, 3 deep (Y-up), bottom on the floor: ' + JSON.stringify(placed?.size));
	h.check(JSON.stringify(await tool(A, 'list_scene', {})).includes(uuid), 'list_scene shows the part');
	// (2) B has no module
	h.check(!(await B.page.evaluate(() => typeof window.__parametricPart)).includes('object'), 'B has no Parametric modelling module');
	await h.eventually(() => partOf(B, uuid), (m) => !!m && sized(m.size, 1, 2, 3), 'B (no module) sees the same object, same mesh', 20000);

	// (3) select + drag the real gizmo arrow
	await A.page.evaluate((u) => window.__tp.test.v1.objectActions.selectObject(u), uuid);
	await A.page.evaluate(() => window.__tp.test.v1.inspectorClose.set(false));
	await A.page.waitForTimeout(800);
	const before = await posOf(A, uuid);
	const point = await arrowPoint(A.page);
	h.check(!!point, 'the gizmo arrow is on screen for the selected part');
	console.log('  diag arrow: ' + JSON.stringify(point) + ' under: ' + (await A.page.evaluate((pt) => { const e = pt && document.elementFromPoint(pt[0], pt[1]); return e ? e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 60) : 'none'; }, point)));
	console.log('  diag sel: ' + (await A.page.evaluate(() => { let o; window.__tp.test.v1.selectedObject?.subscribe((v) => (o = v))(); return JSON.stringify({ sel: o?.uuid, name: o?.name, inspector: !!document.querySelector('#model-source-section'), ids: [...document.querySelectorAll('[id^="model-"]')].map((e) => e.id) }); })));
	if (point) {
		await A.page.mouse.move(point[0], point[1]);
		await A.page.mouse.down();
		await A.page.mouse.move(point[0] + 90, point[1] + 6, { steps: 10 });
		await A.page.mouse.up();
	}
	await h.eventually(() => posOf(A, uuid), (p) => Math.abs(p[0] - before[0]) > 0.1, 'the gizmo drag moves the part', 4000);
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
	h.check((await dataOf(A)).recipe === 'box 1 1 1 | bevel 0.05', 'the node follows the edited recipe');
	await h.eventually(() => partOf(B, uuid), (m) => !!m && sized(m.size, 1, 1, 1), 'B (no module) gets the rebuilt mesh', 20000);
	await undo(A);
	await h.eventually(() => Promise.all([partOf(A, uuid), partOf(B, uuid), dataOf(A)]), ([a, b, d]) => sized(a?.size, 1, 2, 3) && sized(b?.size, 1, 2, 3) && d.recipe === 'box 1 2 3 | bevel 0.05', 'one undo puts the recipe and the mesh back on A and B', 30000);

	// (5) a slider preview stays in A's tab
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.previewNodeData(id, { recipe: 'box 1 3 3 | bevel 0.05' }, 'scene'), node.id);
	await h.eventually(() => A.page.evaluate(() => window.__parametricPart.debug().overlays.length), (n) => n === 1, 'preview: an overlay shows on A', 20000);
	await A.page.waitForTimeout(1500);
	h.check(sized((await partOf(B, uuid))?.size, 1, 2, 3) && sized((await partOf(A, uuid))?.size, 1, 2, 3), 'preview: the shared part is unchanged on A and B (nothing sent)');
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.setNodeData(id, { recipe: 'box 1 3 3 | bevel 0.05' }), node.id);
	await h.eventually(() => partOf(B, uuid), (m) => sized(m?.size, 1, 3, 3), 'the commit rebuilds it for B', 30000);
	h.check((await A.page.evaluate(() => window.__parametricPart.debug().overlays.length)) === 0, 'the overlay is gone after the commit');

	// (6) convert through the assistant's update_flow_nodes; the recipe is kept
	await tool(A, 'update_flow_nodes', { graph: 'scene', updates: [{ id: node.id, data: { convert: true } }] });
	await h.eventually(() => A.page.evaluate((u) => window.__parametricPart.debug().parts.find((p) => p.part === u)?.data, uuid), (d) => d?.converted === true && d.recipe === 'box 1 3 3 | bevel 0.05', 'convert: the object keeps its recipe, marked converted', 30000);
	await A.page.evaluate((u) => window.__tp.test.v1.objectActions.selectObject(u), uuid);
	await A.page.evaluate(() => window.__tp.test.v1.inspectorClose.set(false));
	await h.eventually(() => A.page.locator('#model-module-parametric-modelling-restore').count(), (n) => n === 1, 'Inspector: Restore parametric on the converted mesh', 8000);
	h.check((await A.page.locator('#model-module-parametric-modelling-convert').count()) === 0, 'Inspector: no Convert on a converted mesh');

	console.log('  debug: ' + JSON.stringify(await A.page.evaluate(() => window.__parametricPart?.debug())).slice(0, 400));
	await h.finish(browser);
});
