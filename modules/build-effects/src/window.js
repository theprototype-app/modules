// The "Build effects" window: every setting of one Build effect node, a time bar to look at any moment of it,
// presets, and the recipe as text. It edits the node's own data, so a change reaches everyone and is one undo
// step; what a slider shows while it is dragged stays on this device until it is let go.

import { FIELDS, GROUPS, READY_MIXES, DEFAULTS, checkRecipe, cleanMixes, cleanSettings, matters, recipeText } from './recipe.js';
import { EXAMPLES, MOST_CODE } from './own.js';
import { TYPE } from './runtime.js';

const STORE = 'mixes';
const OPEN = 'sections';

// The kit styles buttons, labels and rows. Fields it has no style for, so these take the app's own colours.
const CSS = `
.build-effects-window{grid-column:1/-1;display:flex;flex-direction:column;gap:8px;min-width:0;--bfx-h:32px}
.build-effects-window [hidden]{display:none!important}
.build-effects-window .bfx-line{display:flex;align-items:center;gap:6px;min-width:0}
.build-effects-window .bfx-line>*{min-width:0}
.build-effects-window .bfx-grow{flex:1 1 auto}
.build-effects-window button:not(.tbx-sec-head){min-height:var(--bfx-h);min-width:var(--bfx-h);padding-inline:10px;font-size:12px}
.build-effects-window .tbx-sec-head{min-height:var(--bfx-h);width:100%;margin:0}
.build-effects-window select,.build-effects-window input[type=text],.build-effects-window input[type=number],.build-effects-window textarea{min-height:var(--bfx-h);padding:4px 6px;font-size:12px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset);color:var(--text-2);color-scheme:dark light;max-width:100%;box-sizing:border-box}
.build-effects-window input[type=range]{min-height:var(--bfx-h);accent-color:var(--accent);width:100%;margin:0;touch-action:pan-y}
.build-effects-window input[type=number]{width:66px;flex:0 0 auto}
.build-effects-window input[type=color]{width:56px;height:var(--bfx-h);padding:2px;border-radius:6px;border:1px solid var(--border);background:var(--surface-inset)}
.build-effects-window textarea{width:100%;min-height:96px;font-family:monospace;resize:vertical;user-select:text}
.build-effects-window .bfx-code{min-height:180px;white-space:pre;overflow:auto;tab-size:2}
.build-effects-window .bfx-field{display:grid;grid-template-columns:minmax(84px,34%) minmax(0,1fr);align-items:center;gap:0 6px}
.build-effects-window .bfx-field>label{font-size:12px;overflow-wrap:anywhere}
.build-effects-window .bfx-doc{grid-column:1/-1;font-size:11px;line-height:1.35;color:var(--text-muted);display:none}
.build-effects-window .bfx-field:focus-within .bfx-doc{display:block}
.build-effects-window .bfx-check{display:flex;align-items:center;min-height:var(--bfx-h);min-width:var(--bfx-h)}
.build-effects-window .bfx-check .tbx-check{width:18px;height:18px}
.build-effects-window .bfx-say{font-size:12px;line-height:1.4;overflow-wrap:anywhere;user-select:text}
.build-effects-window .bfx-bad{color:var(--icon-danger)}
.build-effects-window :is(select,input,textarea):focus-visible{outline:2px solid var(--accent);outline-offset:1px}
@media (max-width:640px),(pointer:coarse){.build-effects-window{--bfx-h:44px}.build-effects-window select,.build-effects-window input[type=text],.build-effects-window input[type=number],.build-effects-window textarea{font-size:16px}}
`;

/** @param {any} api @param {ReturnType<import('./runtime.js').createRuntime>} rt */
export function registerWindow(api, rt) {
	let picked = '';
	/** the object whose menu opened the window */
	let wanted = '';
	/** the time bar is held at a moment */
	let held = false;
	/** @type {((why?: string) => void) | null} */
	let redraw = null;
	const mine = () => cleanMixes(api.storage?.get?.(STORE));
	const effects = () => api.flow.nodes().filter((/** @type {any} */ n) => n.type === TYPE);
	const picks = () => (api.selectedUuids?.() ?? [api.selectedUuid?.()]).filter(Boolean);
	/** work on another node; what this device previews on the old one ends @param {string} id */
	function choose(id) {
		if (id === picked) return;
		letGo();
		picked = id;
	}
	function letGo() {
		held = false;
		rt.draft(picked, null);
		rt.stopPreview(picked);
	}
	const nodeNow = () => effects().find((/** @type {any} */ n) => n.id === picked);
	/** one replicated write, one undo step @param {any} patch */
	function write(patch) {
		const data = nodeNow()?.data;
		if (!data) return;
		const now = cleanSettings(data);
		if (Object.keys(patch).every((k) => now[k] === patch[k])) rt.draft(picked, null);
		else {
			api.flow.setNodeData(picked, patch);
			rt.settle(picked);
		}
		// a held moment stays where it is; else the change plays once
		if (!held) rt.preview(picked);
	}

	/** Put the effect on objects: On Click -> Build effect -> each object, one undo step. @param {string[]} uuids */
	function addTo(uuids) {
		const list = uuids.slice(0, 8);
		if (!list.length) return api.toast('Select an object first');
		const at = api.flow.freeRegion?.({ w: 760, h: 200 * list.length }) ?? { x: 0, y: 0 };
		const nodes = [{ type: 'onclick', x: at.x, y: at.y }, { type: TYPE, x: at.x + 230, y: at.y }];
		/** @type {any[]} */
		const edges = [{ from: 0, to: 1, handle: 'trigger' }];
		list.forEach((uuid, i) => {
			nodes.push(/** @type {any} */ ({ type: 'objectselector', x: at.x + 520, y: at.y + i * 200, data: { selected: uuid } }));
			edges.push({ from: 1, to: 2 + i, fromHandle: 'done' });
		});
		const made = api.flow.addNodes({ nodes, edges });
		if (made.length) {
			choose(made[1]);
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
	const button = (text, act, cls = 'tbx-cmd') => {
		const b = /** @type {HTMLButtonElement} */ (el('button', cls, text));
		b.type = 'button';
		b.addEventListener('click', act);
		return b;
	};
	const line = (/** @type {any[]} */ ...kids) => {
		const r = el('div', 'bfx-line');
		r.append(...kids);
		return r;
	};
	/** @param {HTMLSelectElement} select @param {{value: string, text: string}[]} options @param {string} value */
	const fill = (select, options, value) => {
		select.replaceChildren(
			...options.map((o) => {
				const option = document.createElement('option');
				option.value = o.value;
				option.textContent = o.text;
				return option;
			})
		);
		select.value = value;
	};
	const chooser = (/** @type {string} */ label, /** @type {(v: string) => void} */ act) => {
		const select = /** @type {HTMLSelectElement} */ (el('select', 'bfx-grow'));
		select.setAttribute('aria-label', label);
		select.addEventListener('change', () => act(select.value));
		return select;
	};

	/** @param {HTMLElement} box @param {string} title @param {boolean} open @param {Node[]} kids */
	function section(box, title, open, kids) {
		const saved = api.storage?.get?.(OPEN) ?? {};
		const isOpen = typeof saved?.[title] === 'boolean' ? saved[title] : open;
		const head = /** @type {HTMLButtonElement} */ (el('button', 'tbx-sec-head'));
		head.type = 'button';
		const arrow = el('span', 'tbx-sec-chev', '\u203a');
		arrow.setAttribute('aria-hidden', 'true');
		head.append(arrow, document.createTextNode(title));
		const body = el('div', '');
		body.style.cssText = 'display:flex;flex-direction:column;gap:6px;min-width:0';
		body.append(...kids);
		const set = (/** @type {boolean} */ v) => {
			head.setAttribute('aria-expanded', String(v));
			body.hidden = !v;
		};
		set(isOpen);
		head.addEventListener('click', () => {
			const v = body.hidden;
			set(v);
			api.storage?.set?.(OPEN, { ...(api.storage?.get?.(OPEN) ?? {}), [title]: v });
		});
		const wrap = el('div', '');
		wrap.append(head, body);
		box.append(wrap);
		return wrap;
	}

	let serial = 0;
	/** One setting: its label, its control, its line of help. @param {import('./recipe.js').Field} f */
	function fieldRow(f) {
		const id = 'bfx-' + ++serial;
		const wrap = el('div', 'bfx-field');
		wrap.dataset.field = f.key;
		const label = /** @type {HTMLLabelElement} */ (el('label', '', f.label + (f.unit ? ' (' + f.unit + ')' : '')));
		label.htmlFor = id;
		const doc = el('div', 'bfx-doc', f.doc);
		doc.id = id + '-doc';
		/** @type {any[]} */
		const inputs = [];
		const make = (/** @type {string} */ type) => {
			const input = /** @type {HTMLInputElement} */ (el('input', ''));
			input.type = type;
			inputs.push(input);
			return input;
		};
		/** @type {(v: any) => void} */
		let put;
		let where;
		if (f.type === 'choice') {
			const select = /** @type {HTMLSelectElement} */ (el('select', ''));
			fill(select, (f.options ?? []).map((o) => ({ value: o, text: o })), f.def);
			select.addEventListener('change', () => write({ [f.key]: select.value }));
			inputs.push(select);
			put = (v) => (select.value = v);
			where = select;
		} else if (f.type === 'switch') {
			const input = make('checkbox');
			input.className = 'tbx-check';
			input.addEventListener('change', () => write({ [f.key]: input.checked }));
			put = (v) => (input.checked = v);
			where = el('label', 'bfx-check');
			where.append(input);
		} else if (f.type === 'colour') {
			const input = make('color');
			input.addEventListener('input', () => rt.draft(picked, { [f.key]: input.value }));
			input.addEventListener('change', () => write({ [f.key]: input.value }));
			put = (v) => (input.value = v);
			where = input;
		} else {
			const range = make('range');
			const exact = make('number');
			range.min = String(f.from ?? f.min);
			range.max = String(f.to ?? f.max);
			range.step = String(f.step);
			exact.min = String(f.min);
			exact.max = String(f.max);
			exact.step = f.type === 'whole' ? '1' : 'any';
			exact.setAttribute('aria-label', f.label + ', exact value');
			range.addEventListener('input', () => {
				exact.value = range.value;
				rt.draft(picked, { [f.key]: Number(range.value) });
			});
			range.addEventListener('change', () => write({ [f.key]: Number(range.value) }));
			exact.addEventListener('change', () => {
				const v = cleanSettings({ [f.key]: exact.value })[f.key];
				put(v);
				write({ [f.key]: v });
			});
			put = (v) => {
				range.value = String(v);
				exact.value = String(v);
			};
			where = line(range, exact);
		}
		inputs[0].id = id;
		for (const input of inputs) input.setAttribute('aria-describedby', doc.id);
		wrap.append(label, where, doc);
		return {
			f,
			wrap,
			/** @param {any} s */
			show(s) {
				const useful = matters(f, s);
				wrap.hidden = !useful;
				if (useful && !inputs.includes(document.activeElement)) put(s[f.key]);
				else if (useful && f.type !== 'number' && f.type !== 'whole') put(s[f.key]);
			}
		};
	}

	/** The own code: the text, three examples to start from, and what is wrong with it. It counts when Run is pressed.
	 * @param {import('./recipe.js').Field} f @param {(text: string, bad?: boolean) => void} tell */
	function codeRow(f, tell) {
		const wrap = el('div', '');
		wrap.dataset.field = f.key;
		wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;min-width:0';
		const area = /** @type {HTMLTextAreaElement} */ (el('textarea', 'bfx-code'));
		area.setAttribute('aria-label', 'Own code');
		area.spellcheck = false;
		area.wrap = 'off';
		area.maxLength = MOST_CODE;
		area.placeholder = 'out.y = y + (1 - ease(progress)) * 6;';
		const state = el('div', 'bfx-say');
		state.setAttribute('aria-live', 'polite');
		let shown = '';
		let node = '';
		const pick = chooser('Example', () => {});
		fill(pick, Object.keys(EXAMPLES).map((k) => ({ value: k, text: k })), Object.keys(EXAMPLES)[0]);
		const run = (/** @type {string} */ code) => {
			if (!code.trim()) return tell('Write some code first, or use an example.', true);
			shown = code;
			write({ code, useCode: true });
			tell('');
		};
		const help = el('div', 'bfx-say', f.doc);
		wrap.append(
			line(
				pick,
				button('Use example', () => {
					area.value = EXAMPLES[pick.value];
					run(area.value);
				})
			),
			area,
			line(button('Run this code', () => run(area.value), 'tbx-primary'), button('Undo typing', () => (area.value = shown))),
			state,
			help
		);
		return {
			f,
			wrap,
			/** @param {any} s */
			show(s) {
				wrap.hidden = !matters(f, s);
				// what somebody else wrote comes in, but never over what is being typed here
				if (node !== picked || (s.code !== shown && area.value === shown)) area.value = s.code;
				node = picked;
				shown = s.code;
				this.look(s);
			},
			/** @param {any} [s] */
			look(s = cleanSettings(nodeNow()?.data)) {
				const why = rt.ownSays(picked);
				const text = !s.useCode ? 'Own code is off.' : !s.code.trim() ? 'There is no code yet.' : why ? 'It does not run: ' + why + '. The set motion runs instead.' : 'It runs.';
				if (state.textContent !== text) state.textContent = text;
				state.classList.toggle('bfx-bad', !!why && s.useCode);
			}
		};
	}

	/** @param {HTMLElement} host */
	function mount(host) {
		const style = document.createElement('style');
		style.textContent = CSS;
		const box = el('div', 'build-effects-window');
		host.append(style, box);
		const say = el('div', 'bfx-say');
		say.setAttribute('role', 'status');
		const tell = (/** @type {string} */ text, bad = false) => {
			say.textContent = text;
			say.classList.toggle('bfx-bad', bad);
		};

		const add = button('Add to the selected object', () => {
			const list = picks();
			addTo(wanted && !list.includes(wanted) ? [wanted] : list);
			wanted = '';
		}, 'tbx-primary');
		const none = el('div', 'bfx-say', 'No Build effect in this scene yet. Select an object and add one.');
		const which = chooser('Effect', (v) => {
			choose(v);
			bar.value = '0';
			sync();
		});
		const rest = el('div', '');
		rest.style.cssText = 'display:flex;flex-direction:column;gap:8px;min-width:0';
		box.append(add, none, which, rest);

		// ---- look at it
		const play = button('Play', () => {
			held = false;
			rt.preview(picked);
			follow();
		}, 'tbx-primary');
		const stop = button('Stop', () => release());
		const bar = /** @type {HTMLInputElement} */ (el('input', 'bfx-grow'));
		bar.type = 'range';
		bar.min = '0';
		bar.max = '1';
		bar.step = '0.005';
		bar.value = '0';
		bar.setAttribute('aria-label', 'Moment of the effect');
		const clock = el('span', 'bfx-say');
		clock.style.minWidth = '44px';
		const stamp = () => {
			const s = rt.settings(picked)?.seconds ?? 0;
			clock.textContent = (Number(bar.value) * s).toFixed(1) + ' s';
			bar.setAttribute('aria-valuetext', clock.textContent);
		};
		bar.addEventListener('input', () => {
			held = true;
			rt.scrub(picked, Number(bar.value));
			stamp();
		});
		rest.append(line(play, stop, bar, clock));
		function release() {
			held = false;
			rt.stopPreview(picked);
			bar.value = '0';
			stamp();
		}
		let frame = 0;
		function follow() {
			if (frame) return;
			const step = () => {
				frame = 0;
				const at = rt.previewAt(picked);
				if (at === null || held) {
					if (!held) bar.value = '0';
					return stamp();
				}
				bar.value = String(at);
				stamp();
				frame = requestAnimationFrame(step);
			};
			frame = requestAnimationFrame(step);
		}

		// ---- presets
		let preset = 'Voxel storm';
		const presets = chooser('Preset', (v) => {
			preset = v;
			sync();
		});
		const use = button('Use', () => {
			const all = { ...READY_MIXES, ...mine() };
			if (!all[preset]) return;
			write({ ...all[preset] });
			tell('"' + preset + '" is on the effect.');
			follow();
		}, 'tbx-primary');
		const remove = button('Delete', () => {
			const next = mine();
			delete next[preset];
			api.storage.set(STORE, next);
			tell('"' + preset + '" is deleted.');
			sync();
		}, 'tbx-cmd tbx-danger');
		const name = /** @type {HTMLInputElement} */ (el('input', 'bfx-grow'));
		name.type = 'text';
		name.placeholder = 'Name of your preset';
		name.maxLength = 40;
		name.setAttribute('aria-label', 'Name of your preset');
		const save = button('Save', () => {
			const key = name.value.trim();
			const node = nodeNow();
			if (!key) return tell('Give your preset a name first.', true);
			if (!node) return;
			if (api.storage.set(STORE, cleanMixes({ ...mine(), [key]: node.data })) === false) return tell('This device has no room left for presets.', true);
			preset = key;
			tell('"' + key + '" is saved on this device.');
			sync();
		});
		section(rest, 'Presets', true, [line(presets, use, remove), line(name, save), button('Reset all settings', () => {
			write({ ...DEFAULTS });
			tell('All settings are as in a new effect.');
		})]);

		// ---- every setting
		const fields = FIELDS.map((f) => (f.type === 'code' ? codeRow(f, tell) : fieldRow(f)));
		const groups = GROUPS.map((g) => {
			const list = fields.filter((r) => r.f.group === g);
			return { list, wrap: section(rest, g, g !== 'Motion details' && g !== 'Own code', list.map((r) => r.wrap)) };
		});

		// ---- the recipe as text
		const text = /** @type {HTMLTextAreaElement} */ (el('textarea', ''));
		text.setAttribute('aria-label', 'Recipe as text');
		text.placeholder = 'Paste a recipe here, then press Use this text';
		text.spellcheck = false;
		section(rest, 'Recipe as text', false, [
			text,
			line(
				button('Copy', async () => {
					const node = nodeNow();
					if (!node) return;
					text.value = recipeText(node.data);
					try {
						await navigator.clipboard.writeText(text.value);
						tell('The recipe is copied.');
					} catch {
						text.focus();
						text.select();
						tell('The recipe is in the field above, ready to copy.');
					}
				}),
				button('Use this text', () => {
					const r = checkRecipe(text.value);
					if (!r.ok) return tell(r.reasons.slice(0, 6).join('\n') + (r.reasons.length > 6 ? '\nand ' + (r.reasons.length - 6) + ' more.' : ''), true);
					write(r.settings);
					tell('The recipe is on the effect.');
					follow();
				}, 'tbx-primary')
			)
		]);
		say.style.whiteSpace = 'pre-line';
		rest.append(say);

		function sync() {
			const list = effects();
			if (!list.some((/** @type {any} */ n) => n.id === picked)) choose(list[0]?.id ?? '');
			none.hidden = !!picked && !wanted;
			none.textContent = wanted ? 'This object has no Build effect yet. Press the button to add one.' : 'No Build effect in this scene yet. Select an object and add one.';
			rest.hidden = !picked;
			which.hidden = list.length < 2;
			if (!picked) return;
			fill(which, list.map((/** @type {any} */ n, /** @type {number} */ i) => ({ value: n.id, text: i + 1 + '. ' + (rt.targets(n.id).join(', ') || 'no object yet') })), picked);
			const own = mine();
			const names = [...Object.keys(READY_MIXES).filter((k) => !own[k]), ...Object.keys(own)];
			if (!names.includes(preset)) preset = names[0];
			fill(presets, names.map((k) => ({ value: k, text: own[k] ? k + ' (yours)' : k })), preset);
			remove.hidden = !own[preset];
			const s = cleanSettings(nodeNow()?.data);
			for (const r of fields) r.show(s);
			for (const g of groups) g.wrap.hidden = g.list.every((r) => r.wrap.hidden);
			stamp();
			follow();
		}
		redraw = () => sync();
		sync();
		const off = api.flow.onChange(sync);
		const codes = /** @type {any} */ (fields.find((r) => r.f.type === 'code'));
		const watch = setInterval(() => picked && codes.look(), 400);
		return () => {
			clearInterval(watch);
			off?.();
			if (frame) cancelAnimationFrame(frame);
			letGo();
			redraw = null;
		};
	}

	const id = api.registerToolbox({
		id: 'mixes',
		title: 'Build effects',
		width: 340,
		minW: 280,
		sidebar: false,
		onOpen: () => {
			const own = picks().flatMap((/** @type {string} */ u) => rt.nodesFor(u));
			if (own.length && !own.includes(picked)) choose(own[0]);
			redraw?.();
		},
		onClose: letGo,
		mount
	});
	api.registerMenu('Build effects', () => api.openToolbox(id));
	api.registerObjectAction?.({
		id: 'open',
		label: 'Build effect',
		icon: 'box',
		tooltip: 'Let this object build itself or come apart',
		where: 'both',
		open: (/** @type {any} */ target) => {
			const uuid = typeof target === 'string' ? target : target?.uuid;
			const own = uuid ? rt.nodesFor(uuid) : [];
			if (own.length) choose(own[0]);
			api.openToolbox(id);
			wanted = own.length ? '' : (uuid ?? '');
			redraw?.();
		}
	});
}
