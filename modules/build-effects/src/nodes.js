// The palette row. The app reads it before register() runs, so it calls through to `live`.
// Every setting comes from the one table in recipe.js: the main ones as rows on the node, the others as rows in
// its Properties and as described defaults (an assistant sees and sets them all).

import { DEFAULTS, cardControls, detailControls, detailDocs, reasonsFor } from './recipe.js';
import { TYPE } from './runtime.js';

/** @type {{ rt: ReturnType<import('./runtime.js').createRuntime> | null }} */
export const live = { rt: null };

export const rows = [
	{
		type: TYPE,
		group: 'Effects',
		label: 'Build effect',
		// named sockets, so each one sits beside its own row whatever rows are hidden
		inputs: ['trigger', 'progress'],
		inputLabels: { trigger: 'Trigger', progress: 'Progress (0 to 1)' },
		note: 'Preview, presets and all settings: right-click the object, Build effect.',
		dataDocs: detailDocs(),
		def: {
			doc: 'Makes an object build itself or come apart when Trigger fires: flying cubes, its own parts, or a hologram. Wire it into an Object Selector. Progress (0 to 1) sets the moment by hand. Done fires at the end. The object never changes. Assistants: how-tos are in the overlap and uneven texts.',
			inputs: {
				trigger: { id: 'trigger', type: 'event' },
				progress: { id: 'progress', type: 'number' }
			},
			outputs: { done: { id: 'done', type: 'event' } },
			params: { ...DEFAULTS },
			controls: cardControls(),
			controlsFor: detailControls,
			validate: reasonsFor,
			run: (/** @type {any} */ inputs, /** @type {any} */ params, /** @type {any} */ ctx) => live.rt?.run(inputs, params, ctx),
			eval: (/** @type {any} */ _inputs, /** @type {any} */ _params, /** @type {any} */ ctx) => ({ done: live.rt?.done(ctx?.trigger) ?? 0 })
		}
	}
];
