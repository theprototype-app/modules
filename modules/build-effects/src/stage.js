// The picture without the object, and never the object without its picture.
//
// An effect must not show the real object while its cubes fly. Writing `visible = false` on it would be
// wrong: undo snapshots, copies and bakes read the live object, so a hidden flag could be stored and sent.
// Here the change lives for ONE render call only: scene.onBeforeRender puts it on, scene.onAfterRender takes
// it off, and no other code of the app runs in between. Saves, undo, physics and other people always read an
// untouched object, and when an effect stops there is nothing to put back.

/**
 * @typedef {{ object: any, matrix: Float64Array | null }} Pose a drawable, and where to draw it (null = not at all)
 */

/** can this be drawn by itself? @param {any} o */
export const isDrawable = (o) => !!(o?.isMesh || o?.isLine || o?.isPoints || o?.isSprite);

/** @param {any} api */
export function createStage(api) {
	/** what this frame asks for @type {Pose[]} */
	let poses = [];
	/** whole objects taken out (only those with no light inside) @type {any[]} */
	let roots = [];
	/** what the open render call changed @type {{o: any, mask: number, visible: boolean, m: number[] | null}[]} */
	const undo = [];
	let depth = 0;
	/** render calls since the last frame() @type {number} */
	let calls = 0;
	/** @type {any} */ let scene = null;
	/** @type {any} */ let prevBefore = null;
	/** @type {any} */ let prevAfter = null;
	let dead = false;

	const take = (/** @type {any} */ o) => {
		undo.push({ o, mask: o.layers.mask, visible: o.visible, m: null });
		return undo[undo.length - 1];
	};
	function putOn() {
		for (const root of roots) {
			if (!root.visible) continue;
			take(root);
			root.visible = false;
		}
		for (const { object, matrix } of poses) {
			if (!object.visible) continue;
			const row = take(object);
			if (matrix) {
				row.m = object.matrixWorld.elements.slice();
				for (let i = 0; i < 16; i++) object.matrixWorld.elements[i] = matrix[i];
			} else {
				// the layer mask keeps children (a lamp in a mesh) drawing; a childless one can go altogether
				object.layers.mask = 0;
				if (!object.children.length) object.visible = false;
			}
		}
	}
	function takeOff() {
		for (let i = undo.length - 1; i >= 0; i--) {
			const { o, mask, visible, m } = undo[i];
			o.layers.mask = mask;
			o.visible = visible;
			if (m) for (let k = 0; k < 16; k++) o.matrixWorld.elements[k] = m[k];
		}
		undo.length = 0;
	}
	/** a render that threw never reached onAfterRender */
	function closeOpen() {
		if (!undo.length && !depth) return;
		depth = 0;
		takeOff();
	}

	/** @this {any} @param {any[]} args */
	function before(...args) {
		if (!dead && depth++ === 0 && (poses.length || roots.length) && ++calls < 400) {
			takeOff();
			putOn();
			queueMicrotask(closeOpen);
		}
		prevBefore?.apply(this, args);
	}
	/** @this {any} @param {any[]} args */
	function after(...args) {
		prevAfter?.apply(this, args);
		if (dead) return;
		depth = Math.max(0, depth - 1);
		if (depth === 0) takeOff();
	}

	function hook() {
		const now = api.scene?.();
		if (!now || now === scene) return;
		unhook();
		scene = now;
		prevBefore = scene.onBeforeRender;
		prevAfter = scene.onAfterRender;
		scene.onBeforeRender = before;
		scene.onAfterRender = after;
	}
	function unhook() {
		if (!scene) return;
		// someone wrapped us since: stay in the chain and only pass on
		if (scene.onBeforeRender === before) scene.onBeforeRender = prevBefore;
		if (scene.onAfterRender === after) scene.onAfterRender = prevAfter;
		scene = null;
	}

	return {
		/** this frame's wishes; with none the hook does nothing @param {Pose[]} nextPoses @param {any[]} nextRoots */
		frame(nextPoses, nextRoots) {
			closeOpen();
			calls = 0;
			poses = nextPoses;
			roots = nextRoots;
			if (poses.length || roots.length) hook();
		},
		dispose() {
			closeOpen();
			poses = [];
			roots = [];
			dead = true;
			unhook();
		},
		/** for the tests */
		counts: () => ({ poses: poses.length, roots: roots.length, open: undo.length })
	};
}
