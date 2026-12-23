// Build effects: an object or group builds itself out of cubes, its own parts or a hologram, or comes apart.
// Bundled to one module.js by esbuild (npm run build:build-effects).
//
//   core.js     order, motion, time and surface -> cubes, as plain numbers
//   when.js     which moment counts, and what stands before and after it
//   surface.js  an object's triangles and colours
//   views.js    the three styles
//   stage.js    how the real object is left out of the picture without being changed
//   runtime.js  the nodes, frame by frame
//   window.js   the window with the mixes

import { live, rows } from './nodes.js';
import { createRuntime } from './runtime.js';
import { registerWindow } from './window.js';

export default {
	id: 'build-effects',
	name: 'Build effects',
	version: '1.2.0',
	sdk: 2,
	provides: { nodes: rows },
	description: 'An object or group builds itself from cubes of one or many sizes, grey first if you like, from its own parts or as a hologram, or comes apart, on a trigger.',

	/** @param {any} api the module SDK */
	register(api) {
		const rt = createRuntime(api);
		live.rt = rt;
		registerWindow(api, rt);
		if (typeof window !== 'undefined') /** @type {any} */ (window).__buildEffects = rt;
		api.onUnload(() => {
			rt.dispose();
			if (live.rt === rt) live.rt = null;
			if (typeof window !== 'undefined' && /** @type {any} */ (window).__buildEffects === rt) delete (/** @type {any} */ (window).__buildEffects);
		});
	}
};
