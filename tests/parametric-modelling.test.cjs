// parametric-modelling test-flight: the REAL zip (sculta wasm inside) on peers A and B, live editing.
//
// THE CLAIMS: (1) the assistant's own flow tool adds a Sculpt part node; (2) every peer with the
// module builds the LIVE part itself from the recipe (sizes agree), and no mesh enters the shared
// scene while it is live (the recipe is what syncs); (3) the recipe's numbers are sliders in the
// node Properties: a drag through the real slider previews on A (the part grows while B still has
// the old recipe), the drag end replicates the new recipe and B's part follows; the part is
// REPLACED (still one live part); (4) one undo reverts the whole drag on both peers (the module's
// status writes are no undo step), redo restores it; (5) a bad recipe keeps the last good part and
// shows sculta's hint; (6) Bake places ONE normal mesh that B receives, the live parts go; one undo
// removes the mesh and the live part comes back.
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
const liveOf = (peer) => peer.page.evaluate(() => window.__parametricPart?.debug()?.live ?? []);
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
const redo = (peer) => peer.page.evaluate(() => window.__tp.test.v1.history.redo());

h.run(async () => {
	const browser = await h.launch();
	const A = await h.setupPage(browser, 'A');
	const B = await h.setupPage(browser, 'B');
	await h.installModule(A, 'parametric-modelling');
	await h.installModule(B, 'parametric-modelling');
	await h.connect(B, A);
	const meshesBefore = (await sharedMeshes(A)).length;

	// (1) the assistant's flow tool, as a connected AI calls it
	const described = JSON.stringify(await A.page.evaluate(() => window.__tp.test.v1.aiTools.executeAiTool('describe_node_types', { types: ['parametricpart'] })));
	h.check(/recipe/.test(described) && /bake: true/.test(described), 'describe_node_types gives the recipe param and says how to bake');
	await A.page.evaluate(() => window.__tp.test.v1.aiTools.executeAiTool('create_flow_nodes', { graph: 'scene', text: 's = parametricpart "Bracket part" {recipe: "box 1 2 3 | bevel 0.05", name: "Bracket"}' }));
	await h.eventually(() => nodesOf(A), (ns) => ns.length === 1, 'the AI flow tool added a Sculpt part node', 8000);
	const [node] = await nodesOf(A);

	// (2) both peers build the live part from the recipe; nothing enters the shared scene
	await h.eventually(() => liveOf(A), (l) => l.length === 1 && sized(l[0].size, 1, 3, 2), 'A: the live part is 1 x 3 x 2 (sculta z-up box 1 2 3 -> y-up)', 30000);
	await h.eventually(() => liveOf(B), (l) => l.length === 1 && sized(l[0].size, 1, 3, 2), 'B builds the same live part from the synced recipe', 30000);
	const [la] = await liveOf(A);
	h.check(near(la.minY, 0), 'the live part rests on the floor (min y ' + la.minY.toFixed(3) + ')');
	await h.eventually(() => dataOf(A), (d) => /^live: .*closed/.test(d.status ?? '') && !/NOT/.test(d.status), 'the node says live + closed (builder status)', 10000);
	h.check((await sharedMeshes(A)).length === meshesBefore && (await sharedMeshes(B)).length === meshesBefore, 'no mesh entered the shared scene on A or B (the recipe syncs, not the mesh)');

	// (3) drag the box height slider in the real Properties panel
	await A.page.locator('p[title="Node editor (N)"]').click();
	await A.page.waitForTimeout(1200);
	await A.page.evaluate(() => window.__tp.test.v1.bottomDock?.dockHeight?.set(620));
	if (!(await A.page.locator('#flow-props').count())) await A.page.locator('#flow-props-toggle').click();
	await A.page.locator('#flow-tab-info').click();
	await A.page.evaluate((id) => window.__tp.test.v1.flowNodes.update((ns) => ns.map((n) => ({ ...n, selected: n.id === id }))), node.id);
	const slider = A.page.locator('[data-prop-range="step0.a2"]');
	await h.eventually(() => slider.count(), (n) => n === 1, 'the recipe numbers are sliders (box height = step0.a2)', 6000);
	h.check((await A.page.locator('[data-prop-range]').count()) === 4, 'one slider per recipe number (box 3 + bevel 1)');
	const settled = await A.page.evaluate(() => ({ ...window.__parametricPart.debug().latest }));
	/** one input event per frame of the drag, like a pointer moving the thumb */
	const dragTo = (values) =>
		slider.evaluate(async (el, vals) => {
			for (const v of vals) {
				el.value = String(v);
				el.dispatchEvent(new Event('input', { bubbles: true }));
				await new Promise((r) => requestAnimationFrame(r));
			}
		}, values);
	await dragTo([3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4]);
	await h.eventually(() => liveOf(A), (l) => l.length === 1 && sized(l[0].size, 1, 4, 2), 'mid-drag: A previews the 4 tall part', 15000);
	h.check(/^box 1 2 3 /.test((await dataOf(B)).recipe ?? ''), 'mid-drag: B still has the old recipe (the preview stays on A)');
	const during = await A.page.evaluate(() => ({ ...window.__parametricPart.debug().latest }));
	console.log('  latest-wins: ' + JSON.stringify({ settled, during }));
	h.check(during.ran - settled.ran < during.asked - settled.asked, 'latest wins: fewer builds ran than recipes were asked for (' + (during.ran - settled.ran) + ' of ' + (during.asked - settled.asked) + ')');
	await slider.evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
	await h.eventually(() => dataOf(B), (d) => d.recipe === 'box 1 2 4 | bevel 0.05', 'drag end: B has the new recipe', 6000);
	await h.eventually(() => liveOf(B), (l) => l.length === 1 && sized(l[0].size, 1, 4, 2), "B's live part follows (4 tall)", 20000);
	h.check((await liveOf(A)).length === 1 && (await A.page.evaluate(() => window.__parametricPart.debug().groupMeshes)) === 1, "still ONE live part on A: the module's group holds one mesh (replaced, not added)");
	await A.page.waitForTimeout(800); // the builder's status write (no undo step) lands first

	// (4) one undo = the whole drag, on both peers; redo brings it back
	await undo(A);
	await h.eventually(() => Promise.all([dataOf(A), dataOf(B)]), ([a, b]) => a.recipe === 'box 1 2 3 | bevel 0.05' && b.recipe === a.recipe, 'one undo reverts the drag on A and B (not a status write)', 6000);
	await h.eventually(() => liveOf(B), (l) => sized(l[0]?.size, 1, 3, 2), 'and the live parts go back to 3 tall', 20000);
	await redo(A);
	await h.eventually(() => dataOf(B), (d) => d.recipe === 'box 1 2 4 | bevel 0.05', 'redo restores the 4 tall recipe on B', 6000);
	await h.eventually(() => liveOf(A), (l) => sized(l[0]?.size, 1, 4, 2), 'and A rebuilds it', 20000);

	// (5) a bad recipe: sculta's hint, the last good part stays
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.setNodeData(id, { recipe: 'p = bxo(1, 1, 1)' }), node.id);
	await h.eventually(() => dataOf(A), (d) => /^error: .*did you mean 'box'/.test(d.status ?? ''), "a bad recipe shows sculta's hint on the node", 15000);
	h.check(sized((await liveOf(A))[0]?.size, 1, 4, 2), 'the last good live part stays');
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.setNodeData(id, { recipe: 'box 1 2 4 | bevel 0.05' }), node.id);
	await h.eventually(() => dataOf(A), (d) => /^live:/.test(d.status ?? ''), 'the fixed recipe is live again', 15000);

	// (6) Bake through the Properties toggle
	await A.page.locator('#flow-prop-bake').click(); // click, not check(): the module turns bake back off once the mesh is placed, which can beat check()'s own verify
	await h.eventually(() => dataOf(A), (d) => !!d.baked && d.bake === false && /^baked:/.test(d.status ?? ''), 'Bake: the node names the placed mesh', 30000);
	const baked = (await dataOf(A)).baked;
	await h.eventually(() => sharedMeshes(B), (ms) => ms.some((m) => m.uuid === baked && sized(m.size, 1, 4, 2) && near(m.minY, 0)), 'B receives ONE ordinary mesh, 1 x 4 x 2, on the floor', 30000);
	h.check((await sharedMeshes(A)).filter((m) => m.name === 'Bracket').length === 1, 'A has exactly one baked Bracket mesh');
	await h.eventually(() => Promise.all([liveOf(A), liveOf(B)]), ([a, b]) => a.length === 0 && b.length === 0, 'the live parts are gone on A and B (no double)', 8000);
	await undo(A);
	await h.eventually(() => sharedMeshes(B), (ms) => !ms.some((m) => m.uuid === baked), 'one undo removes the baked mesh', 8000);
	await h.eventually(() => liveOf(A), (l) => l.length === 1 && sized(l[0].size, 1, 4, 2), 'and the live part comes back', 20000);

	console.log('  debug: ' + JSON.stringify(await A.page.evaluate(() => window.__parametricPart?.debug())).slice(0, 400));
	await h.finish(browser);
});
