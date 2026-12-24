// Faces: a blink and a snarl for the model you selected, from a few clicks on its head.
import { blinkWeights } from './shapes.js';
import { faceRows, meshesOf, spotUnder } from './model.js';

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
		const start = () => { clear(); uuid = api.selectedUuid(); if (!uuid) note = 'Select the model first.'; else { step = 0; note = ''; } draw(); };

		// where the press was: a finger gives no pointer move before it
		const press = (e) => { const c = e.target; if (c instanceof HTMLCanvasElement) { const r = c.getBoundingClientRect(); down = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 }; } };
		api.listen(window, 'pointerdown', press, true);
		api.registerClickHandler(() => {
			if (step < 0 || !down) return false;
			const o = model(), camera = api.camera(); if (!o || !camera) { clear(); note = 'The model is gone.'; draw(); return true; }
			const hit = spotUnder(THREE, o, camera, down); if (!hit) { note = 'That click was not on the model. Turn the view and click on ' + STEPS[step][1] + '.'; draw(); return true; }
			marks[STEPS[step][0]] = hit.at; dot(hit.world); note = ''; step = step + 1 < STEPS.length ? step + 1 : -1; draw(); return true;
		}, { modes: ['edit'] });

		async function make() {
			const o = model(); if (!o || busy) return; busy = true; step = -1; note = 'Working…'; draw();
			try {
				await new Promise((r) => setTimeout(r, 30)); // the words first, then the work
				const { eyeA, eyeB, nose, corner, lip } = marks, { rows, made, why } = faceRows(THREE, o, { eyes: [eyeA, eyeB], nose, ...(corner && lip ? { corner, lip } : {}) });
				if (rows.length) { await api.setShapes(uuid, rows, { label: made.length > 1 ? 'Add a blink and a snarl' : 'Add a blink' }); clear(); }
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
			const add = (tag, cls, text, on) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; if (on) n.onclick = on; el.append(n); return n; };
			if (!api.setShapes || !api.holdFace) { add('div', 'tbx-label', 'This needs a newer version of the app.'); return; }
			if (step >= 0) { add('div', 'tbx-label', step + 1 + ' of ' + STEPS.length + ': click on ' + STEPS[step][1]); if (step === 3) add('button', 'tbx-primary', 'Blink only', make); add('button', 'tbx-btn', 'Stop', () => { clear(); note = ''; draw(); }); }
			else if (marks.nose) { add('button', 'tbx-primary', marks.lip ? 'Make the blink and the snarl' : 'Make the blink', make).disabled = busy; add('button', 'tbx-btn', 'Click again', start).disabled = busy; }
			else add('button', 'tbx-primary', 'Mark a face', start).disabled = busy;
			if (note) add('div', 'tbx-label', note).setAttribute('role', 'status');
			uuid = step < 0 && !marks.nose ? (api.selectedUuid() ?? uuid) : uuid;
			const have = names().filter((n) => n !== 'blinkMid').slice(0, 16);
			if (have.length) {
				add('div', 'tbx-label', 'Try a face (only you see it)');
				for (const n of have) { const row = add('label', 'tbx-row'), t = document.createElement('span'), s = document.createElement('input'); t.textContent = n.length > 24 ? n.slice(0, 23) + '…' : n; Object.assign(s, { type: 'range', min: '0', max: '1', step: '0.01', value: String(held[n] ?? 0) }); s.setAttribute('aria-label', n); s.oninput = () => show(n, +s.value); row.append(t, s); }
				add('button', 'tbx-btn', 'Keep it for everyone', keep);
				add('button', 'tbx-btn', 'Back to the kept face', () => { api.holdFace(uuid, null); forget(); draw(); });
			}
			add('div', 'tbx-label', LIMIT);
		}
		const box = api.registerToolbox({ id: 'face', title: 'Faces', width: 260, sidebar: false, mount(node) { el = node; draw(); return () => { el = null; clear(); if (uuid) api.holdFace?.(uuid, null); }; } });
		api.registerMenu('Open Faces', () => api.openToolbox(box));
		api.registerObjectAction?.({ id: 'face', label: 'Make a face…', where: 'inspector', when: (id) => { let ok = false; api.objectsGroup().traverse((o) => { if (o.uuid === id) o.traverse((q) => (ok ||= !!q.isSkinnedMesh || !!(q.isMesh && q !== o))); }); return ok; }, open: (id) => { uuid = id; api.openToolbox(box); start(); } });
	}
};
