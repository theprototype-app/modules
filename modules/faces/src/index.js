// Faces: a blink and a snarl for the model you selected, from a few clicks on its head.
import { blinkWeights } from './shapes.js';
import { faceRows, meshesOf, spotUnder, tooMuch } from './model.js';

const STEPS = [['eyeA', 'one eye'], ['eyeB', 'the other eye'], ['nose', 'the tip of the nose'], ['corner', 'the corner of the mouth'], ['lip', 'the upper lip, in front']];
const LIMIT = 'On your own model you get a blink, and a snarl without teeth: the points it has are moved, new ones such as teeth and gums cannot be added.';

export default {
	id: 'faces', name: 'Faces', version: '1.0.0', sdk: 2,
	description: 'A blink and a snarl for the model you selected, from a few clicks on its head.',
	register(api) {
		const { THREE } = api; let uuid = null, marks = {}, step = -1, note = '', busy = false, el = null, down = null; const held = {};
		const dots = new THREE.Group(); dots.name = 'faces-marks'; api.scene().add(api.own(dots));
		const model = () => { let o = null; api.objectsGroup().traverse((q) => { if (!o && q.uuid === uuid) o = q; }); return o; };
		const names = () => { const s = new Set(); const o = model(); if (o) for (const m of meshesOf(o)) for (const n of Object.keys(m.morphTargetDictionary ?? {})) s.add(n); return [...s]; };
		const clear = () => { marks = {}; step = -1; for (const d of [...dots.children]) { d.geometry.dispose(); d.material.dispose(); d.removeFromParent(); } };
		const dot = (p) => { const o = model(), size = o ? new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).length() : 1, d = new THREE.Mesh(new THREE.SphereGeometry(size * 0.004, 12, 8), new THREE.MeshBasicMaterial({ color: 0x4fc3ff, depthTest: false })); d.position.copy(p); d.renderOrder = 999; dots.add(d); };
		const start = () => { clear(); uuid = api.selectedUuids()[0] ?? null; if (!uuid) note = 'Select the model first.'; else { const o = model(); note = o ? tooMuch(meshesOf(o)) : 'The model is gone.'; if (!note) step = 0; } draw(); };

		// a mark is a press and a release at one place; a drag turns the view as always. Marks are taken here and not from the click
		// handler: that one hears nothing when the click falls through the slit of the mouth, or on the gizmo
		let calm = 0;
		const spot = (e, c, dx = 0, dy = 0) => { const r = c.getBoundingClientRect(); return { x: ((e.clientX + dx - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY + dy - r.top) / r.height) * 2 }; };
		/** the canvas the camera draws on, not a small one in a panel */
		const onView = (c, camera) => { if (!(c instanceof HTMLCanvasElement) || !camera) return false; const r = c.getBoundingClientRect(); return r.height > 0 && Math.abs(r.width / r.height / camera.aspect - 1) < 0.02; };
		const hold = () => { if (uuid && model() && !api.selectedUuids().includes(uuid)) api.selectObject(uuid); };
		api.listen(window, 'pointerdown', (e) => { if (!e.isTrusted) return; down = step >= 0 && e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId, on: e.target } : null; }, true);
		api.listen(window, 'pointerup', (e) => {
			if (!e.isTrusted) return; // a mark is the person's own press
			const from = down, camera = api.camera(); down = null;
			if (step < 0 || !from || from.id !== e.pointerId || !onView(from.on, camera) || Math.hypot(e.clientX - from.x, e.clientY - from.y) > (e.pointerType === 'touch' ? 12 : 5)) return;
			calm = performance.now() + 400; api.timers.setTimeout(hold, 60); // a click on nothing lets go of the model
			const o = model(); if (!o) { clear(); note = 'The model is gone.'; return draw(); }
			const hit = spotUnder(THREE, o, camera, [0, 5, 11].flatMap((r) => Array.from({ length: r ? 8 : 1 }, (_, a) => spot(e, from.on, r * Math.cos((a * Math.PI) / 4), r * Math.sin((a * Math.PI) / 4)))));
			if (!hit) { note = 'That click was not on the model. Turn the view and click on ' + STEPS[step][1] + '.'; return draw(); }
			marks[STEPS[step][0]] = hit.at; dot(hit.world); note = ''; step = step + 1 < STEPS.length ? step + 1 : -1; draw();
		}, true);
		api.registerClickHandler(() => step >= 0 || performance.now() < calm, { modes: ['edit'] }); // the click itself picks nothing

		async function make() {
			const o = model(); if (!o || busy) return; busy = true; step = -1; note = 'Working…'; draw();
			try {
				await new Promise((r) => setTimeout(r, 30)); // the words first, then the work
				const { eyeA, eyeB, nose, corner, lip } = marks, { rows, made, why } = faceRows(THREE, o, { eyes: [eyeA, eyeB], nose, ...(corner && lip ? { corner, lip } : {}) });
				if (rows.length) { hold(); await api.setShapes(uuid, rows, { label: made.length > 1 ? 'Add a blink and a snarl' : 'Add a blink' }); clear(); }
				note = [made.length ? 'Added: ' + made.join(' and ') + '. Undo takes it off again.' : '', why.blink, why.snarl !== why.blink ? why.snarl : ''].filter(Boolean).join(' ');
			} catch (error) { note = String(error?.message ?? error).replace(/^setShapes: /, '').replace(/^./, (c) => c.toUpperCase()); }
			busy = false; draw();
		}
		const weightsOf = (n, v) => (n === 'blink' && names().includes('blinkMid') ? blinkWeights(v) : { [n]: v });
		const face = () => Object.assign({}, ...Object.entries(held).map(([k, x]) => weightsOf(k, x))), forget = () => { for (const n of Object.keys(held)) delete held[n]; };
		const show = (n, v) => { held[n] = v; api.holdFace(uuid, face()); };
		const keep = async () => { const ok = await api.holdFace(uuid, face(), { keep: true }); if (ok) { await api.holdFace(uuid, null); forget(); } note = ok ? 'Kept for everyone.' : 'That was not possible: select the model, and check that nobody else is editing it.'; draw(); };

		function draw() {
			if (!el) return; el.textContent = '';
			const add = (tag, cls, text, on) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; if (on) (n.onclick = on), (n.style.gridColumn = '1 / -1'); el.append(n); return n; };
			const text = (t) => { const n = add('div', '', t); n.style.cssText = 'grid-column: 1 / -1; font-size: 12px; line-height: 1.4; margin: 4px 0'; return n; };
			if (!api.setShapes || !api.holdFace) { text('This needs a newer version of the app.'); return; }
			if (step >= 0) { add('div', 'tbx-label', step + 1 + ' of ' + STEPS.length + ': click on ' + STEPS[step][1]); if (step === 3) add('button', 'tbx-primary', 'Blink only', make); add('button', 'tbx-btn', 'Stop', () => { clear(); note = ''; draw(); }); }
			else if (marks.nose) { add('button', 'tbx-primary', marks.lip ? 'Make the blink and the snarl' : 'Make the blink', make).disabled = busy; add('button', 'tbx-btn', 'Click again', start).disabled = busy; }
			else add('button', 'tbx-primary', 'Mark a face', start).disabled = busy;
			if (note) text(note).setAttribute('role', 'status');
			uuid = step < 0 && !marks.nose ? (api.selectedUuids()[0] ?? uuid) : uuid;
			const have = names().filter((n) => n !== 'blinkMid').slice(0, 16);
			if (have.length) {
				add('div', 'tbx-label', 'Try a face (only you see it)');
				for (const n of have) { const row = add('label', 'tbx-row'), t = document.createElement('span'), s = document.createElement('input'); t.textContent = n.length > 24 ? n.slice(0, 23) + '…' : n; Object.assign(s, { type: 'range', min: '0', max: '1', step: '0.01', value: String(held[n] ?? 0) }); s.setAttribute('aria-label', n); s.oninput = () => show(n, +s.value); row.append(t, s); }
				add('button', 'tbx-btn', 'Keep it for everyone', keep);
				add('button', 'tbx-btn', 'Back to the kept face', () => { api.holdFace(uuid, null); forget(); draw(); });
			}
			text(LIMIT).style.opacity = '0.75';
		}
		const box = api.registerToolbox({ id: 'face', title: 'Faces', width: 260, sidebar: false, mount(node) { el = node; draw(); return () => { el = null; clear(); if (uuid) api.holdFace?.(uuid, null); }; } });
		api.registerMenu('Open Faces', () => api.openToolbox(box));
		api.registerObjectAction?.({ id: 'face', label: 'Make a face…', where: 'both', when: (id) => { let ok = false; api.objectsGroup().traverse((o) => { if (o.uuid === id) o.traverse((q) => (ok ||= !!q.isSkinnedMesh || !!(q.isMesh && q !== o))); }); return ok; }, open: (id) => { uuid = id; hold(); api.openToolbox(box); start(); } });
	}
};
