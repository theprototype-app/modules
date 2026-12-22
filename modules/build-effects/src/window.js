// The "Build effects" window: put the node on an object, play it here, keep your own mixes.

import { MIX_KEYS, READY_MIXES, cleanMixes, mixOf } from './core.js';
import { TYPE } from './runtime.js';

const STORE = 'mixes';
/** the window kit styles no fields: the app's own field look */
const FIELD =
	'flex:1 1 auto;min-width:0;max-width:100%;padding:4px 6px;font-size:12px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset);color:var(--text-2);color-scheme:dark light';

/** @param {any} api @param {ReturnType<import('./runtime.js').createRuntime>} rt */
export function registerWindow(api, rt) {
	let picked = '';
	/** @type {(() => void) | null} */
	let redraw = null;
	const mine = () => cleanMixes(api.storage?.get?.(STORE));
	const effects = () => api.flow.nodes().filter((/** @type {any} */ n) => n.type === TYPE);

	/** Put the effect on the selected objects: On Click -> Build effect -> the object, one undo step. */
	function addToSelection() {
		const uuids = (api.selectedUuids?.() ?? [api.selectedUuid?.()]).filter(Boolean).slice(0, 8);
		if (!uuids.length) return api.toast('Select an object first');
		const at = api.flow.freeRegion?.({ w: 760, h: 200 * uuids.length }) ?? { x: 0, y: 0 };
		const nodes = [{ type: 'onclick', x: at.x, y: at.y }, { type: TYPE, x: at.x + 230, y: at.y }];
		/** @type {any[]} */
		const edges = [{ from: 0, to: 1, handle: 'trigger' }];
		uuids.forEach((/** @type {string} */ uuid, /** @type {number} */ i) => {
			nodes.push(/** @type {any} */ ({ type: 'objectselector', x: at.x + 520, y: at.y + i * 200, data: { selected: uuid } }));
			edges.push({ from: 1, to: 2 + i, fromHandle: 'done' });
		});
		const made = api.flow.addNodes({ nodes, edges });
		if (made.length) {
			picked = made[1];
			api.toast('Build effect added: click the object in Play or Interact to run it');
		}
		redraw?.();
	}

	const el = (/** @type {string} */ tag, /** @type {string} */ cls, text = '') => {
		const node = document.createElement(tag);
		if (cls) node.className = cls;
		if (text) node.textContent = text;
		return node;
	};
	/** @param {string} text @param {() => void} act @param {string} [cls] */
	const button = (text, act, cls = 'tbx-btn') => {
		const b = /** @type {HTMLButtonElement} */ (el('button', cls, text));
		b.type = 'button';
		b.addEventListener('click', act);
		return b;
	};
	/** @param {string} label @param {{value: string, text: string}[]} options @param {string} value @param {(v: string) => void} act */
	const chooser = (label, options, value, act) => {
		const select = /** @type {HTMLSelectElement} */ (el('select', ''));
		select.style.cssText = FIELD;
		select.setAttribute('aria-label', label);
		for (const o of options) {
			const option = document.createElement('option');
			option.value = o.value;
			option.textContent = o.text;
			select.append(option);
		}
		select.value = value;
		select.addEventListener('change', () => act(select.value));
		return select;
	};
	const row = (/** @type {any[]} */ ...kids) => {
		const r = el('div', 'tbx-row');
		r.append(...kids);
		return r;
	};

	let mix = 'Voxel storm';
	const id = api.registerToolbox({
		id: 'mixes',
		title: 'Build effects',
		width: 280,
		sidebar: false,
		onOpen: () => redraw?.(),
		mount(/** @type {HTMLElement} */ host) {
			const box = el('div', 'build-effects-window');
			host.append(box);
			const render = () => {
				box.replaceChildren();
				box.append(button('Add to the selected object', addToSelection, 'tbx-btn tbx-primary'));
				const list = effects();
				if (!list.some((/** @type {any} */ n) => n.id === picked)) picked = list[0]?.id ?? '';
				if (!picked) {
					box.append(el('div', 'tbx-label', 'No Build effect node in this scene yet.'));
					return;
				}
				box.append(
					el('div', 'tbx-label', 'Effect'),
					chooser(
						'Effect',
						list.map((/** @type {any} */ n, /** @type {number} */ i) => ({ value: n.id, text: i + 1 + '. ' + (rt.targets(n.id).join(', ') || 'no object yet') })),
						picked,
						(v) => (picked = v)
					),
					row(button('Play here', () => rt.preview(picked)), button('Stop', () => rt.stopPreview(picked)))
				);
				const own = mine();
				const all = { ...READY_MIXES, ...own };
				if (!all[mix]) mix = Object.keys(all)[0];
				box.append(
					el('div', 'tbx-label', 'Mix'),
					chooser('Mix', [...Object.keys(READY_MIXES).filter((k) => !own[k]).map((k) => ({ value: k, text: k })), ...Object.keys(own).map((k) => ({ value: k, text: k + ' (yours)' }))], mix, (v) => {
						mix = v;
						render();
					}),
					row(
						button('Use', () => {
							api.flow.setNodeData(picked, Object.fromEntries(MIX_KEYS.map((k) => [k, all[mix][k]])));
							rt.preview(picked);
						}),
						...(own[mix]
							? [
									button('Delete', () => {
										const next = mine();
										delete next[mix];
										api.storage.set(STORE, next);
										render();
									})
								]
							: [])
					)
				);
				const name = /** @type {HTMLInputElement} */ (el('input', ''));
				name.style.cssText = FIELD;
				name.placeholder = 'Name of your mix';
				name.maxLength = 40;
				name.setAttribute('aria-label', 'Name of your mix');
				box.append(
					row(
						name,
						button('Save', () => {
							const key = name.value.trim();
							const node = effects().find((/** @type {any} */ n) => n.id === picked);
							if (!key || !node) return api.toast('Give your mix a name first');
							api.storage.set(STORE, cleanMixes({ ...mine(), [key]: mixOf(node.data) }));
							mix = key;
							render();
						})
					),
					el('div', 'tbx-label', 'Your mixes stay on this device. A node carries its settings with the scene.')
				);
			};
			redraw = render;
			render();
			const off = api.flow.onChange(() => {
				if (!box.contains(document.activeElement) || document.activeElement?.tagName === 'BUTTON') render();
			});
			return () => {
				off?.();
				redraw = null;
			};
		}
	});
	api.registerMenu('Build effects', () => api.openToolbox(id));
}
