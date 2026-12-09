// untangle test-flight (21-C C7): the REAL zip on TWO peers. With NO Untangle Board node
// in any graph the module falls back to today's behaviour (a level-1 board appears on its
// own after the node-or-fallback window), the board stands at the default pose, drops
// replicate as authoritative moves, a solve is detected on EVERY peer from the same
// positions and both advance in lockstep, the desktop shows NO canvas sprite (the sprite
// is the VR-only HUD path), and a LATE JOINER gets {level, positions}.
//
// Roadmap 30 P2 — PROGRESS: the solver (A moved the dots) banks level 1 and opens level 2
// LOCALLY; B, who never moved a dot, banks nothing; A RELOADS and the progress is still there
// under `tp:mod:untangle:progress`; the real HUD level grid (the module's own HUD kind) shows
// 2 open and 3 locked, a locked cell is inert, an open one changes the board; Reset progress
// asks first, then locks level 2 again and toasts.
//
// Roadmap 31 U6 — ONE PROGRESS across the globe and the board: the globe solve earlier opened
// level 4 on the 2D board too; the grid's "3D globe" button keeps the level that was open;
// after the reset, passing globe levels 1 and 2 and pressing "2D board" opens 2D level 3,
// shown as the next level in the grid with 1 and 2 ticked.
//
// Roadmap 30 P3 — THE GLOBE: A switches everyone to the 3D mode; the scramble (unit vectors)
// is identical on B and C; a 3D drop replicates; A turning its globe is LOCAL (B's view and
// every dot stay put); a solve on A is zero spherical crossings on B too and both advance;
// a late joiner D gets the mode, the level and the 3D positions.
//
//   npm run pack -- untangle
//   APP_URL=https://theprototype.app:5216/ node tests/untangle.test.cjs

const { launch, setupPage, setupPageQuiet, installModule, connect, check, eventually, finish, run, toasts } = require('./helpers.cjs');

const snap = (page) =>
	page.evaluate(() => {
		let scene;
		window.__tp.test.v1.globalScene.subscribe((v) => (scene = v))();
		const group = scene?.getObjectByName('untangle-module');
		const s = window.__untangle?.state() ?? null;
		return s
			? {
					...s,
					positions: s.positions.map((p) => p.map((v) => Math.round(v * 1000) / 1000)), // [x, y] on the board, [x, y, z] on the globe
					group: !!group,
					groupY: group ? Math.round(group.position.y * 100) / 100 : null,
					dots: group ? group.children.filter((c) => c.name.startsWith('untangle-dot-')).length : 0,
					spriteInScene: !!group?.getObjectByName('untangle-hud')
				}
			: null;
	});

run(async () => {
	const browser = await launch();
	const A = await setupPage(browser, 'A');
	const B = await setupPage(browser, 'B');
	await installModule(A, 'untangle');
	await installModule(B, 'untangle');

	const groups = await A.page.evaluate(
		() => new Promise((r) => window.__tp.test.v1.moduleSDK.moduleNodeGroups.subscribe((g) => r(g.map((x) => [x.group, x.items.length])))())
	);
	const family = groups.find(([name]) => name === 'Untangle');
	check(!!family && family[1] === 3, 'node palette has "Untangle" with 3 nodes — board, value, event (' + JSON.stringify(family) + ')');

	// no node anywhere -> the fallback: a level-1 board on its own, at the default pose
	await eventually(() => snap(A.page), (s) => !!s && s.built && s.level === 1 && s.dots > 0, 'A: with no Untangle Board node the level-1 board appears on its own (the fallback window)');
	const a0 = await snap(A.page);
	check(a0.nodeOwned === false && a0.groupY === 1.6 && a0.board.radius === 1.1, 'A: not node-owned, default pose (boardY 1.6, radius 1.1)');
	check(a0.dots === a0.positions.length && a0.positions.length === 5, 'level 1 has 5 dots — the roadmap-30 curve (' + a0.dots + ')');
	check(a0.spriteInScene === false && a0.sprite === false, 'no canvas sprite on desktop — the sprite is the VR-only HUD path');
	check(a0.crossings > 0, 'the scramble starts tangled (' + a0.crossings + ' crossings)');
	check(a0.touched === false, 'an untouched fallback board answers the state exchange with NOTHING (it must never overwrite a room)');

	await connect(A, B);
	await eventually(() => snap(B.page), (s) => !!s && s.built && s.level === 1, 'B: its own level-1 board');
	check(JSON.stringify((await snap(B.page)).positions) === JSON.stringify(a0.positions), 'B generated the IDENTICAL scramble (determinism is the netcode)');

	// a drop replicates as an authoritative move
	check(await A.page.evaluate(() => window.__untangle.move(0, [0.25, -0.4])), 'A drops dot 0 at (0.25, -0.4)');
	await eventually(() => snap(B.page), (s) => s.positions[0][0] === 0.25 && s.positions[0][1] === -0.4, 'B receives the move');
	check(await A.page.evaluate(() => window.__untangle.move(1, [5, -5])), 'A drops dot 1 far outside the board');
	await eventually(() => snap(B.page), (s) => s.positions[1][0] === 1 && s.positions[1][1] === -1, 'B: the drop was clamped to the board edge (1, -1)');

	// solve on A -> detected on BOTH from the same positions -> lockstep advance to level 2
	check(await A.page.evaluate(() => window.__untangle.solve()), 'A drops every dot on the solution circle (0 crossings)');
	await eventually(() => snap(B.page), (s) => s.crossings === 0, 'B: zero crossings from the same positions');
	await eventually(() => snap(A.page), (s) => s.level === 2 && s.dots === 5 && s.edges.length === 6, 'A: autoAdvance to level 2 (5 dots, 6 edges)', 6000);
	await eventually(() => snap(B.page), (s) => s.level === 2 && s.dots === 5, 'B: advanced in lockstep with no "win" message', 6000);
	const a2 = await snap(A.page);
	check(a2.solvedCount === 1 && (await snap(B.page)).solvedCount === 1, 'both peers count ONE solve');

	// Restart level replicates
	await A.page.evaluate(
		() =>
			new Promise((resolve) => {
				window.__tp.test.v1.moduleSDK.moduleMenuItems.subscribe((items) => {
					items.find((item) => item.moduleId === 'untangle' && item.label === 'Restart level')?.action();
					resolve();
				})();
			})
	);
	await eventually(() => snap(B.page), (s) => s.level === 2 && JSON.stringify(s.positions) === JSON.stringify(a2.positions), 'B: Restart level re-scrambles level 2 identically');

	// late joiner: installs, connects, gets {level, positions}
	// a NUDGE (0.01): it changes the positions without changing the crossing structure — a
	// far move can solve a 5-dot board outright and advance the level under the test
	check(await A.page.evaluate(() => {
		const p = window.__untangle.state().positions[2];
		return window.__untangle.move(2, [p[0] + 0.01, p[1]]);
	}), 'A nudges dot 2 before the joiner arrives');
	check((await snap(A.page)).crossings > 0, '(premise) the board is still tangled');
	const C = await setupPageQuiet(browser, 'C', [A, B]);
	await installModule(C, 'untangle');
	// the session host decides who joins (A joined B, so B is the host): the late joiner dials B
	await connect(C, B);
	const aEnd = await snap(A.page);
	await eventually(() => snap(C.page), (s) => !!s && s.level === 2 && JSON.stringify(s.positions) === JSON.stringify(aEnd.positions), 'late joiner C has level 2 and A\'s exact positions', 30000);
	await A.page.waitForTimeout(1500);
	const aAfter = await snap(A.page);
	check(aAfter.level === 2 && JSON.stringify(aAfter.positions) === JSON.stringify(aEnd.positions), 'counterfactual: the joiner\'s untouched level-1 board did NOT overwrite A (the symmetric state exchange)');

	// ---- P3: the GLOBE on three peers --------------------------------------------------------------
	const unit = (p) => Array.isArray(p) && p.length === 3 && Math.abs(Math.hypot(...p) - 1) < 2e-3;
	await A.page.evaluate(() => window.__untangle.select(3, '3d'));
	const g0 = await snap(A.page);
	check(g0.mode === '3d' && g0.level === 3 && g0.positions.every(unit), 'P3.1 A switches the board to the 3D globe, level 3: every dot a unit vector');
	for (const [peer, name] of [[B, 'B'], [C, 'C']])
		await eventually(() => snap(peer.page), (s) => s.mode === '3d' && s.level === 3 && JSON.stringify(s.positions) === JSON.stringify(g0.positions), 'P3.2 ' + name + ' follows: the same globe, the same scramble');
	const target = [0.28, 0.35, 0.894];
	check(await A.page.evaluate((t) => window.__untangle.move(0, t), target), 'P3.3 A drops dot 0 on the globe');
	const g1 = await snap(A.page);
	await eventually(() => snap(B.page), (s) => JSON.stringify(s.positions[0]) === JSON.stringify(g1.positions[0]) && unit(s.positions[0]), 'P3.4 B receives the 3D move (normalised, identical)');
	// P3.4b: the mesh runs the module-state exchange on EVERY connection, so a third peer's
	// snapshot of THIS board can land after a move: an older one (lower rev) must not undo it
	const bBefore = await snap(B.page);
	await B.page.evaluate((stale) => window.__tp.test.v1.moduleSDK.applyModuleStates({ untangle: stale }), { level: 3, mode: '3d', positions: g0.positions, rev: 0 });
	const bStale = await snap(B.page);
	// AT LEAST one more stale: the mesh's own exchange (another peer's connection) can land a
	// genuinely stale snapshot of this board in the same window — measured 0 -> 2, positions
	// kept — and it is ignored too; the positions are what prove the guard
	check(JSON.stringify(bStale.positions) === JSON.stringify(bBefore.positions) && bStale.syncs.stale >= bBefore.syncs.stale + 1, 'P3.4b a STALE snapshot of the same board (rev 0) is ignored — B keeps the move');
	const newer = g1.positions.map((p, i) => (i === 5 ? [0, 0, 1] : p));
	await B.page.evaluate((st) => window.__tp.test.v1.moduleSDK.applyModuleStates({ untangle: st }), { level: 3, mode: '3d', positions: newer, rev: bBefore.rev + 5 });
	check(JSON.stringify((await snap(B.page)).positions[5]) === '[0,0,1]', 'P3.4c ...and a NEWER one (higher rev) is applied');
	await B.page.evaluate((st) => window.__tp.test.v1.moduleSDK.applyModuleStates({ untangle: st }), { level: 3, mode: '3d', positions: g1.positions, rev: bBefore.rev + 6 }); // put B back in step
	const viewB = await B.page.evaluate(() => window.__untangle.globeView());
	await A.page.evaluate(() => window.__untangle.rotate(120, -40));
	const viewA = await A.page.evaluate(() => window.__untangle.globeView());
	await A.page.waitForTimeout(600);
	const viewB2 = await B.page.evaluate(() => window.__untangle.globeView());
	check(viewA.rotations > 0 && JSON.stringify(viewA.quat) !== JSON.stringify(viewB.quat), 'P3.5 A turns ITS globe (a local view)');
	check(JSON.stringify(viewB2) === JSON.stringify(viewB) && JSON.stringify((await snap(B.page)).positions) === JSON.stringify((await snap(A.page)).positions), 'P3.6 ...B\'s view did not turn and no dot moved (orientation is not replicated, positions are)');
	check(await A.page.evaluate(() => window.__untangle.solve()), 'P3.7 A solves the globe (from its turned view)');
	await eventually(() => snap(B.page), (s) => s.crossings === 0 || s.level === 4, 'P3.8 B: zero SPHERICAL crossings from the same unit vectors — solved on B too');
	await eventually(() => snap(A.page), (s) => s.level === 4 && s.mode === '3d', 'P3.9 A advances to globe level 4', 6000);
	await eventually(() => snap(B.page), (s) => s.level === 4 && s.mode === '3d', 'P3.10 B advanced in lockstep', 6000);
	await A.page.evaluate(() => {
		const p = window.__untangle.state().positions[1];
		return window.__untangle.move(1, [p[0] + 0.01, p[1], p[2]]);
	});
	const g2 = await snap(A.page);
	check(g2.crossings > 0, 'P3.11 (premise) globe level 4 is tangled after a nudge');
	await C.ctx.close(); // four live WebGL pages starve headless Chromium; C has done its part
	const D = await setupPage(browser, 'D');
	await installModule(D, 'untangle');
	await connect(D, B);
	await eventually(() => snap(D.page), (s) => !!s && s.mode === '3d' && s.level === 4 && JSON.stringify(s.positions) === JSON.stringify(g2.positions), 'P3.12 late joiner D gets the globe: mode, level and A\'s exact 3D positions', 30000);
	check((await A.page.evaluate(() => window.__untangle.progress()))['3d'].solved.includes(3), 'P3.13 A banked globe level 3 in the 3D progress');
	await D.ctx.close();

	// ---- P2: progress survives a reload; the grid locks; Reset progress -------------------------
	const progA = await A.page.evaluate(() => window.__untangle.progress());
	const progB = await B.page.evaluate(() => window.__untangle.progress());
	check(progA['2d'].unlocked === 4 && progA['3d'].unlocked === 4 && JSON.stringify(progA['2d'].solved) === '[1]', 'P2.1 A (the solver) banked 2D level 1; with globe level 3 solved ONE progress opened level 4 in both modes (U6) (' + JSON.stringify(progA['2d']) + ')');
	check(progB['2d'].unlocked === 1 && progB['2d'].solved.length === 0, 'P2.2 B never moved a dot: nothing banked (progress is per player)');
	const key = await A.page.evaluate(() => localStorage.getItem('tp:mod:untangle:progress'));
	check(!!key && JSON.parse(key)['2d'].unlocked === 4, 'P2.3 stored under tp:mod:untangle:progress (' + (await A.page.evaluate(() => window.__untangle.storageKind)) + ')');
	await B.ctx.close();
	await A.page.reload({ waitUntil: 'domcontentloaded' });
	await A.page.waitForFunction(() => window.__tp?.test.v1 && !!window.__tp.test.v1.moduleSDK, null, { timeout: 30000 });
	await eventually(() => A.page.evaluate(() => window.__tp.test.v1.moduleSDK.loadedModules.map((m) => m.id)), (ids) => ids.includes('untangle'), 'P2.4 (premise) after the reload the installed module loads again', 20000);
	await eventually(() => A.page.evaluate(() => window.__untangle?.progress?.()), (p) => !!p && p['2d'].unlocked === 4 && p['2d'].solved.includes(1), 'P2.5 after the RELOAD level 4 is still open and level 1 solved');
	// the real grid: a HUD document with the module's levels element on a menu screen, in play
	await A.page.evaluate(() =>
		window.__tp.test.v1.hudDocs.hudDocsRestore(
			{
				scene: {
					active: 'menu',
					changedAt: 0,
					screens: [{ id: 'menu', name: 'Menu', showWhile: '', input: 'menu', elements: [{ id: 'lv', kind: 'mod-untangle-levels', anchor: 'center', x: 0, y: 0, w: 480, h: 300, z: 1, label: '' }] }]
				}
			},
			false
		)
	);
	await A.page.locator('#play-button').click();
	const cell = (n) => A.page.locator('#hud-layer .ut-cell[data-level="' + n + '"]');
	await eventually(() => cell(5).getAttribute('data-state').catch(() => null), (v) => v === 'locked', 'P2.6 the grid renders: level 5 is LOCKED', 10000);
	check((await cell(2).getAttribute('data-state')) === 'next' && (await cell(1).getAttribute('data-state')) === 'solved', 'P2.7 level 1 shows solved, level 2 is the highlighted next level');
	check((await cell(3).getAttribute('data-state')) === 'solved' && (await cell(4).getAttribute('data-state')) === 'open', 'U6.1 on the 2D grid level 3 (solved on the GLOBE) is ticked and 4 is open: one progress');
	const before = (await snap(A.page)).level;
	await cell(5).click({ force: true });
	await A.page.waitForTimeout(300);
	check((await snap(A.page)).level === before, 'P2.8 a locked cell is inert (the board stays on level ' + before + ')');
	await cell(2).click();
	await eventually(() => snap(A.page), (s) => s.level === 2, 'P2.9 an open cell loads that level');
	await A.page.locator('#hud-layer .ut-reset').click();
	await eventually(() => A.page.locator('#hud-layer .ut-reset-yes').count(), (n) => n === 1, 'P2.10 Reset progress ASKS first');
	check((await A.page.evaluate(() => window.__untangle.progress()))['2d'].unlocked === 4, 'P2.11 ...and nothing is reset until you confirm');
	await A.page.locator('#hud-layer .ut-reset-yes').click();
	await eventually(() => cell(2).getAttribute('data-state'), (v) => v === 'locked', 'P2.12 confirmed: level 2 is locked again');
	check(/progress reset/i.test(await toasts(A.page)), 'P2.13 a toast says so');
	const cleared = JSON.parse(await A.page.evaluate(() => localStorage.getItem('tp:mod:untangle:progress')));
	check(cleared['2d'].unlocked === 1 && cleared['2d'].solved.length === 0 && cleared['3d'].unlocked === 1, 'P2.14 the stored progress is the default again');

	// ---- U6: switching globe <-> board keeps the level; globe progress opens the board ----------
	const modeBtn = (m) => A.page.locator('#hud-layer .ut-modes button[data-mode="' + m + '"]');
	await A.page.evaluate(() => window.__untangle.select(1, '2d'));
	await eventually(() => snap(A.page), (s) => s.level === 1 && s.mode === '2d', 'U6.2 (premise) 2D level 1 after the reset');
	await modeBtn('3d').click();
	await eventually(() => snap(A.page), (s) => s.mode === '3d' && s.level === 1, 'U6.3 the grid\'s "3D globe" button opens the SAME level on the globe (1)');
	check(await A.page.evaluate(() => window.__untangle.solve()), 'U6.4 A passes globe level 1');
	await eventually(() => snap(A.page), (s) => s.mode === '3d' && s.level === 2 && !s.won, 'U6.5 ...and moves on to globe level 2', 6000);
	check(await A.page.evaluate(() => window.__untangle.solve()), 'U6.6 A passes globe level 2');
	await eventually(() => snap(A.page), (s) => s.mode === '3d' && s.level === 3 && !s.won, 'U6.7 ...and is on globe level 3', 6000);
	await modeBtn('2d').click();
	await eventually(() => snap(A.page), (s) => s.mode === '2d' && s.level === 3, 'U6.8 "2D board" opens 2D LEVEL 3 — the level that was open, never reached on the board before');
	const p6 = await A.page.evaluate(() => window.__untangle.progress());
	check(p6['2d'].unlocked === 3 && p6['2d'].solved.length === 0 && JSON.stringify(p6['3d'].solved) === '[1,2]', 'U6.9 the progress: 3 open in both modes, the solves recorded on the globe (' + JSON.stringify(p6) + ')');
	await eventually(() => cell(3).getAttribute('data-state').catch(() => null), (v) => v === 'next', 'U6.10 the 2D grid highlights level 3 as the next level');
	check((await cell(1).getAttribute('data-state')) === 'solved' && (await cell(2).getAttribute('data-state')) === 'solved' && (await cell(4).getAttribute('data-state')) === 'locked', 'U6.11 ...1 and 2 ticked (passed on the globe), 4 locked');
	await modeBtn('3d').click();
	await eventually(() => snap(A.page), (s) => s.mode === '3d' && s.level === 3, 'U6.12 and back: the globe opens level 3 again');
	// the switch keeps the OPEN level, not the Continue one: an older level 1 open on the board
	await A.page.evaluate(() => window.__untangle.select(1, '2d'));
	await eventually(() => snap(A.page), (s) => s.level === 1 && s.mode === '2d', 'U6.13 (premise) 2D level 1 open (Continue would be 3)');
	await modeBtn('3d').click();
	await eventually(() => snap(A.page), (s) => s.mode === '3d' && s.level === 1, 'U6.14 the globe opens level 1 — the level that was open, not Continue\'s 3');
	await A.page.keyboard.press('Escape');

	await finish(browser);
});
