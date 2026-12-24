// Faces, the REAL zip on A; B has NO module. A made-up head (two round eyes with lids, a cut mouth on a jaw bone, a nose), five times life size.
//   1. the Inspector's "Make a face…" opens the toolbox and asks for one spot after the other; a click beside the model says so;
//   2. three real clicks and "Make the blink": both people get the blink, one undo step takes it off again on both screens;
//   3. the panel says plainly that there is no snarl yet; the blink a second time;
//   4. a slider shows the face on A only; "Keep it for everyone" shows it on B too;
//   5. a model without a face gives a plain answer and stays as it was; clicks select again once the marking has ended.
// Run: npm run pack -- faces && APP_URL=https://localhost:<port>/ node tests/faces.test.cjs   (core with api.setShapes)
const h = require('./helpers.cjs');
const S = 5;

/** a .glb of skinned / plain parts: [{ name, P, N, I, jaw? }] -> base64 */
function glb(parts) {
	const bin = [], accessors = [], bufferViews = []; let size = 0;
	const add = (array, type, componentType, more = {}) => { const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength); bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length }); accessors.push({ bufferView: bufferViews.length - 1, componentType, count: array.length / { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type, ...more }); bin.push(b); size += b.length; return accessors.length - 1; };
	const end = (a, f) => [0, 1, 2].map((r) => { let m = a[r]; for (let i = r; i < a.length; i += 3) m = f(m, a[i]); return m; });
	const one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], inverseBindMatrices = add(Float32Array.from([...one, ...one]), 'MAT4', 5126);
	const nodes = [{ name: 'Head', children: [1] }, { name: 'Jaw' }], meshes = parts.map(({ name, P, N, I, jaw }) => {
		const p = Float32Array.from(P), attributes = { POSITION: add(p, 'VEC3', 5126, { min: end(p, Math.min), max: end(p, Math.max) }), NORMAL: add(Float32Array.from(N), 'VEC3', 5126) }, n = p.length / 3;
		if (jaw) { attributes.JOINTS_0 = add(Uint16Array.from({ length: 4 * n }, (_, i) => (i % 4 ? 0 : jaw[i / 4] > 0.5 ? 1 : 0)), 'VEC4', 5123); attributes.WEIGHTS_0 = add(Float32Array.from({ length: 4 * n }, (_, i) => (i % 4 ? 0 : 1)), 'VEC4', 5126); }
		return { name, primitives: [{ attributes, indices: add(Uint32Array.from(I), 'SCALAR', 5125), material: 0 }] };
	});
	parts.forEach((q, i) => nodes.push({ name: q.name, mesh: i, ...(q.jaw ? { skin: 0 } : {}) })); nodes.push({ name: 'Rig', scale: [S, S, S], children: [0, ...parts.map((_, i) => i + 2)] });
	const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [nodes.length - 1] }], nodes, meshes, skins: [{ joints: [0, 1], inverseBindMatrices }], materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.8, 0.5, 0.3, 1], metallicFactor: 0 } }], accessors, bufferViews, buffers: [{ byteLength: size }] };
	let text = JSON.stringify(json); text += ' '.repeat((4 - (text.length % 4)) % 4); const top = Buffer.alloc(20), chunk = Buffer.alloc(8);
	[0x46546c67, 2, 28 + text.length + size, text.length, 0x4e4f534a].forEach((v, i) => top.writeUInt32LE(v, 4 * i)); chunk.writeUInt32LE(size, 0); chunk.writeUInt32LE(0x004e4942, 4);
	return Buffer.concat([top, Buffer.from(text), chunk, ...bin]).toString('base64');
}
const place = (page, b64, name) => page.evaluate(async ({ b64, name }) => {
	const s = window.__tp.test.v1, group = await new Promise((r) => s.objectsGroup.subscribe((g) => r(g))()), had = new Set(group.children.map((c) => c.uuid));
	await s.fileHandler.importFile(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name + '.glb'), name, undefined, [0, 1, 0]);
	for (let i = 0; i < 300; i++) { const o = group.children.find((c) => !had.has(c.uuid)); if (o) return o.uuid; await new Promise((r) => setTimeout(r, 100)); } return null;
}, { b64, name });
const select = (page, uuid) => page.evaluate((u) => { const s = window.__tp.test.v1; if (!u) { s.selectedObject.set(null); s.selectedObjects.set([]); return; } s.objectActions.selectObject(u); s.inspectorClose.set(false); }, uuid);
/** shape name -> [weight, lowest and highest rise of a point], and whether the model is there */
const shapes = (page, uuid) => page.evaluate((u) => { let root = null; const out = {}; window.__tp.test.v1.objectsGroup.subscribe((g) => (root = g?.getObjectByProperty('uuid', u) ?? null))(); if (!root) return null; root.traverse((o) => { for (const [n, i] of Object.entries(o.morphTargetDictionary ?? {})) { const a = o.geometry.morphAttributes.position?.[i]; if (!a) continue; const q = (out[n] ??= [o.morphTargetInfluences[i], 0, 0]); for (let k = 0; k < a.count; k++) { q[1] = Math.min(q[1], a.getY(k)); q[2] = Math.max(q[2], a.getY(k)); } } }); return out; }, uuid);
const steps = (page) => page.evaluate(() => new Promise((r) => window.__tp.test.v1.history.undoStack.subscribe((l) => r(l.length))()));

h.run(async () => {
	const { head, withMouth, sheet, EYES, nrm } = await import('../modules/faces/test/head.mjs'), H = withMouth(head()), nose = H.clicks.nose;
	const ball = sheet((x, y) => { const a = x * 2 * Math.PI, e = (y - 0.5) * Math.PI, d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]; return [d.map((v, r) => v * 0.004 + nose[r]), d]; }, 16, 12);
	const fox = glb([{ name: 'Coat', ...H.skin }, H.parts[0], { name: 'Nose', ...ball }]), bare = glb([{ name: 'Ball', ...ball }]);
	const spots = [[H.clicks.eyes[0], nrm(H.clicks.eyes[0].map((v, r) => v - EYES[0][r]))], [H.clicks.eyes[1], nrm(H.clicks.eyes[1].map((v, r) => v - EYES[1][r]))], [nose, [1, 0, 0]], [H.clicks.corner, [0, 0, 1]], [H.clicks.lip.map((v, r) => v + (r === 1 ? 0.002 : 0)), [1, 0, 0]]];

	const browser = await h.launch(), [A, B] = [await h.setupPage(browser, 'A', { context: { viewport: { width: 1600, height: 900 } } }), await h.setupPage(browser, 'B')], page = A.page; page.setDefaultTimeout(8000);
	await h.installModule(A, 'faces'); await page.evaluate(() => window.__tp.test.v1.userModules.officialModuleIds.set(['faces'])); await h.connect(B, A);
	const box = page.locator('.toolbox-win, .tbx-label, [role=status]'), button = (name) => page.getByRole('button', { name, exact: true }), both = (uuid, test, label) => Promise.all([[page, 'A'], [B.page, 'B']].map(([p, who]) => h.eventually(() => shapes(p, uuid), (s) => !!s && test(s), label + ' (' + who + ')', 12000)));
	const says = (re, label) => h.eventually(async () => (await box.allTextContents()).join(' | '), (t) => re.test(t), label, 6000);
	/** the camera in front of a spot of the model, then a real click on it (or `beside` it) */
	const click = async (uuid, [p, n], beside = 0) => {
		const at = await page.evaluate(({ uuid, p, n, S }) => {
			const s = window.__tp.test.v1, read = (st) => { let v; st.subscribe((x) => (v = x))(); return v; }, root = read(s.objectsGroup).getObjectByProperty('uuid', uuid), V = s.THREE.Vector3; root.updateMatrixWorld(true);
			let ball = null; root.traverse((o) => o.isMesh && !o.isSkinnedMesh && (ball ??= o)); // a plain part: its own space is the head's
			const w = ball.localToWorld(new V(...p)), out = new V(...n).transformDirection(ball.matrixWorld), cam = read(s.globalCamera), orbit = read(s.orbitControls);
			cam.position.copy(w).addScaledVector(out, 0.25 * S); orbit?.target.copy(w); cam.lookAt(w); orbit?.update(); cam.updateMatrixWorld(true); return w.toArray();
		}, { uuid, p, n, S });
		await page.waitForTimeout(400); const q = await h.projectPoint(page, at); await page.mouse.click(q.x + beside, q.y); await page.waitForTimeout(250);
	};
	if (process.env.SHOTS) { const c = console.log; let n = 0; console.log = (t, ...r) => { c(t, ...r); if (/^(FAIL|\n===)/.test(String(t))) page.screenshot({ path: process.env.SHOTS + ++n + '.png' }).catch(() => {}); }; } // a picture per part and per red row
	const begin = async (uuid) => { await select(page, uuid); await button('Make a face…').first().click(); };

	console.log('\n=== 1. the way in ===');
	const uuid = await place(page, fox, 'Head'); await both(uuid, () => true, '1. premise: the head is there');
	await begin(uuid); await says(/1 of 3: click on one eye/, '1. it asks for one eye');
	await click(uuid, spots[2], 330); await says(/not on the model|1 of 3/, '1. a click beside the model is no mark');

	console.log('\n=== 2. blink ===');
	for (const s of spots.slice(0, 3)) await click(uuid, s);
	await h.eventually(() => button('Make the blink').count(), (n) => n > 0, '2. three clicks, three marks');
	const before = await steps(page); await button('Make the blink').click(); await says(/Added: blink/, '2. it says what was added'); if (!(await shapes(page, uuid))?.blink) throw new Error('no blink: the rest needs it');
	await both(uuid, (s) => s.blink?.[1] < -0.001 && !!s.blinkMid && !s.snarl, '2. the blink is there');
	h.check((await steps(page)) === before + 1, '2. one undo step');
	await page.evaluate(() => window.__tp.test.v1.history.undo()); await both(uuid, (s) => !s.blink, '2. undo takes it off');

	console.log('\n=== 3. once more, and no snarl yet ===');
	await page.waitForTimeout(2100); await begin(uuid); await h.eventually(() => page.getByText(/A snarl is not ready yet/).count(), (n) => n > 0, '3. it says plainly that there is no snarl', 6000);
	for (const [i, s] of spots.slice(0, 3).entries()) { await click(uuid, s); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + 'mark' + (i + 1) + '.png' }); }
	await button('Make the blink').click(); await says(/Added: blink/, '3. it says what was added'); await both(uuid, (s) => !!s.blink && !s.snarl, '3. the blink again, no snarl');

	console.log('\n=== 4. try and keep ===');
	const slide = (v) => page.getByLabel('blink', { exact: true }).last().evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
	await slide(0.8); await h.eventually(() => shapes(page, uuid), (s) => Math.abs(s.blink[0] - 0.8) < 0.02, '4. A sees the face');
	await page.waitForTimeout(1500); h.check((await shapes(B.page, uuid)).blink[0] < 0.01, '4. B does not');
	await button('Keep it for everyone').click(); await both(uuid, (s) => Math.abs(s.blink[0] - 0.8) < 0.02, '4. kept: both see it');

	console.log('\n=== 5. no face, and the end of the marking ===');
	const plain = await place(page, bare, 'Ball'); await page.waitForTimeout(1500); await begin(plain); for (let i = 0; i < 3; i++) await click(plain, [[nose[0] + 0.004, nose[1], nose[2]], [1, 0, 0]]);
	await button('Make the blink').click(); await says(/click on two different eyes|no round eyeball|both clicks|same eye/i, '5. a plain answer'); h.check(Object.keys(await shapes(page, plain)).length === 0, '5. the model stays as it was');
	await select(page, null); await click(uuid, spots[2]); await h.eventually(() => page.evaluate(() => new Promise((r) => window.__tp.test.v1.selectedObjects.subscribe((l) => r(l.length))())), (n) => n > 0, '5. a click selects again');
	await h.finish(browser);
});
