// The palette row. The app reads it before register() runs, so it calls through to `live`.

import { DEFAULTS, DIRECTIONS, EASINGS, HARD_CAP, MOTIONS, ORDERS, STYLES } from './core.js';
import { TYPE } from './runtime.js';

/** @type {{ rt: ReturnType<import('./runtime.js').createRuntime> | null }} */
export const live = { rt: null };

export const rows = [
	{
		type: TYPE,
		group: 'Effects',
		label: 'Build effect',
		def: {
			doc: 'Makes an object build itself or come apart when Trigger fires: flying cubes, its own parts, or a hologram. Wire it into an Object Selector. Progress (0 to 1) sets the moment by hand, for videos. Done fires at the end. The object itself never changes.',
			inputs: {
				trigger: { id: 'trigger', type: 'event' },
				progress: { id: 'progress', type: 'number' }
			},
			outputs: { done: { id: 'done', type: 'event' } },
			params: { ...DEFAULTS },
			controls: [
				{ key: 'style', kind: 'select', options: STYLES },
				{ key: 'direction', kind: 'select', options: DIRECTIONS },
				{ key: 'motion', kind: 'select', options: MOTIONS },
				{ key: 'order', kind: 'select', options: ORDERS },
				{ key: 'seconds', label: 'seconds', kind: 'range', min: 0.5, max: 20, step: 0.1 },
				{ key: 'easing', kind: 'select', options: EASINGS },
				{ key: 'size', label: 'cube size (m)', kind: 'range', min: 0.02, max: 1, step: 0.01 },
				{ key: 'cubes', label: 'most cubes', kind: 'range', min: 100, max: HARD_CAP, step: 100 },
				{ key: 'seed', kind: 'range', min: 0, max: 100, step: 1 },
				{ key: 'hideFirst', label: 'hidden until built', kind: 'toggle' }
			],
			run: (/** @type {any} */ inputs, /** @type {any} */ params, /** @type {any} */ ctx) => live.rt?.run(inputs, params, ctx),
			eval: (/** @type {any} */ _inputs, /** @type {any} */ _params, /** @type {any} */ ctx) => ({ done: live.rt?.done(ctx?.trigger) ?? 0 })
		}
	}
];
