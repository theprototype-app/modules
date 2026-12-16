// sculpt-part test-flight: the REAL zip (sculta wasm inside) on peer A; peer B has NO module.
//
// THE CLAIMS: (1) the assistant's own flow tool adds a Sculpt part node (module node types are
// AI-creatable), (2) the recipe runs in the module's worker and a closed part with the recipe's size
// appears in the scene, resting on the floor, (3) a bad recipe answers with sculta's hint on the node
// and in a toast and places nothing, (4) a person's recipe edit (the replicated node-data write)
// builds a new part, (5) a peer WITHOUT the module sees the part (api.placeModel replicates the mesh).
//
//   npm run pack -- sculpt-part && APP_URL=https://localhost:<port>/ node tests/sculpt-part.test.cjs
const h = require('./helpers.cjs');

const nodesOf = (peer) =>
	peer.page.evaluate(() =>
		window.__tp.test.v1
			.allNodes()
			.filter((n) => n.type === 'sculptpart')
			.map((n) => ({ id: n.id, data: { ...(n.data ?? {}) } }))
	);
/** an object's world box (size, min) and whether it holds a mesh with triangles */
const partOf = (peer, uuid) =>
	peer.page.evaluate((u) => {
		const v1 = window.__tp.test.v1;
		let group;
		v1.objectsGroup.subscribe((g) => (group = g))();
		const o = u ? group?.getObjectByProperty('uuid', u) : null;
		if (!o) return null;
		o.updateMatrixWorld(true);
		let tris = 0;
		o.traverse((m) => {
			const g = m.isMesh ? m.geometry : null;
			if (g) tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
		});
		const box = new v1.THREE.Box3().setFromObject(o);
		const size = box.getSize(new v1.THREE.Vector3()).toArray();
		return { name: o.name, tris, size: size.map((x) => +x.toFixed(3)), minY: +box.min.y.toFixed(3) };
	}, uuid);
const near = (a, b) => Math.abs(a - b) < 0.02;

h.run(async () => {
	const browser = await h.launch();
	const A = await h.setupPage(browser, 'A');
	const B = await h.setupPage(browser, 'B');
	await h.installModule(A, 'sculpt-part');

	// (0) what the assistant reads about the node before placing it
	const described = await A.page.evaluate(() => window.__tp.test.v1.aiTools.executeAiTool('describe_node_types', { types: ['sculptpart'] }));
	const dtext = JSON.stringify(described);
	console.log('  describe_node_types: ' + dtext.slice(0, 400));
	h.check(/recipe/.test(dtext) && /Shapes: box/.test(dtext), 'describe_node_types gives sculptpart its recipe param and its doc line (the recipe syntax)');
	// (1) the assistant's flow tool, as a connected AI calls it
	const toolName = 'create_flow_nodes';
	const answer = await A.page.evaluate(
		(t) => window.__tp.test.v1.aiTools.executeAiTool(t, { graph: 'scene', text: 's = sculptpart "Bracket part" {recipe: "box 1 2 3 | bevel 0.05", name: "Bracket"}' }),
		toolName
	);
	console.log('  ' + toolName + ' answered: ' + JSON.stringify(answer).slice(0, 240));
	await h.eventually(() => nodesOf(A), (ns) => ns.length === 1, 'the AI flow tool added a Sculpt part node', 8000);
	const [node] = await nodesOf(A);

	// (2) built in the worker and placed
	await h.eventually(() => nodesOf(A).then((ns) => ns[0]?.data ?? {}), (d) => /^ok:/.test(d.status ?? '') && !!d.part, 'the recipe built (status ok, part uuid on the node)', 30000);
	const first = (await nodesOf(A))[0].data;
	console.log('  status: ' + first.status);
	const p1 = await partOf(A, first.part);
	console.log('  part: ' + JSON.stringify(p1));
	h.check(!!p1 && p1.name === 'Bracket' && p1.tris > 12, 'a mesh named Bracket is in the scene');
	h.check(!!p1 && near(p1.size[0], 1) && near(p1.size[1], 3) && near(p1.size[2], 2), 'its size is 1 x 3 x 2 (sculta z-up box 1 2 3 -> y-up)');
	h.check(!!p1 && near(p1.minY, 0), 'it rests on the floor (min y 0)');
	h.check(/closed/.test(first.status) && !/NOT closed/.test(first.status), 'the node says the part is closed');

	// (3) a bad recipe: sculta's own hint, nothing placed
	const countParts = () => A.page.evaluate(() => {
		let group;
		window.__tp.test.v1.objectsGroup.subscribe((g) => (group = g))();
		return (group?.children ?? []).filter((c) => /Bracket/.test(c.name)).length;
	});
	const before = await countParts();
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.setNodeData(id, { recipe: 'p = bxo(1, 1, 1)' }), node.id);
	await h.eventually(() => nodesOf(A).then((ns) => ns[0]?.data.status ?? ''), (s) => /^error: .*did you mean 'box'/.test(s), "a bad recipe shows sculta's hint on the node", 15000);
	await h.eventually(() => h.toasts(A.page), (t) => /Sculpt part: .*bxo/.test(t), 'and in a toast', 5000);
	h.check((await countParts()) === before, 'a bad recipe places nothing');

	// (4) a person fixes the recipe: a new part where the last one stood
	await A.page.evaluate((id) => window.__tp.test.v1.nodesHandler.setNodeData(id, { recipe: 'cyl 0.3 1 | cut sphere 0.35' }), node.id);
	await h.eventually(() => nodesOf(A).then((ns) => ns[0]?.data ?? {}), (d) => /^ok:/.test(d.status ?? '') && d.part && d.part !== first.part, 'the fixed recipe builds a new part', 30000);
	const second = (await nodesOf(A))[0].data;
	const p2 = await partOf(A, second.part);
	console.log('  part 2: ' + JSON.stringify(p2) + ' status: ' + second.status);
	h.check(!!p2 && near(p2.size[0], 0.6) && near(p2.size[1], 1), 'the new part is the cylinder (0.6 wide, 1 tall)');
	h.check(!!p2 && near(p2.minY, 0), 'the new part also rests on the floor (min y ' + p2?.minY + ')');

	// (5) a peer without the module sees the part
	await h.connect(B, A);
	await h.eventually(() => partOf(B, second.part), (p) => !!p && p.tris > 0 && near(p.size[1], 1), 'peer B (no module) has the part mesh', 30000);
	const bMods = await B.page.evaluate(() => window.__tp.test.v1.moduleSDK.loadedModules.map((m) => m.id));
	h.check(!bMods.includes('sculpt-part'), 'peer B never loaded sculpt-part');
	await h.eventually(() => nodesOf(B), (ns) => ns[0]?.data?.part === second.part, 'peer B has the node with the part uuid', 15000);

	console.log('  debug: ' + JSON.stringify(await A.page.evaluate(() => window.__sculptPart?.debug())).slice(0, 300));
	await h.finish(browser);
});
