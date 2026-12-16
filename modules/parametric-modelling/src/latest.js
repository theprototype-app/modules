// parametric-modelling: LATEST WINS. While a slider is dragged the recipe changes many times a second; a
// build takes tens of ms to a second. Per node: at most one build runs, at most one waits (the
// newest recipe; older waiting ones are dropped), and a result that is no longer the newest
// recipe is not shown. Pure (timers injectable) so test/run.mjs checks it in Node.

/**
 * @template T
 * @param {(key: string, recipe: string) => Promise<T>} run one build
 * @param {(key: string, recipe: string, result: T | null, error: any) => void} done called for the newest recipe only
 * @param {{delayMs?: number, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (t: any) => void}} [opts]
 */
export function makeLatestWins(run, done, opts = {}) {
	const delayMs = opts.delayMs ?? 30;
	const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
	const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t));
	/** @type {Map<string, {running: string | null, waiting: string | null, wanted: string | null, timer: any}>} */
	const slots = new Map();
	const stats = { asked: 0, ran: 0, dropped: 0, stale: 0 };

	/** @param {string} key */
	function slot(key) {
		let s = slots.get(key);
		if (!s) slots.set(key, (s = { running: null, waiting: null, wanted: '', timer: null }));
		return s;
	}

	/** @param {string} key */
	async function pump(key) {
		const s = slot(key);
		if (s.running !== null || s.waiting === null) return;
		const recipe = s.waiting;
		s.waiting = null;
		s.running = recipe;
		stats.ran++;
		/** @type {any} */ let result = null;
		/** @type {any} */ let error = null;
		try {
			result = await run(key, recipe);
		} catch (e) {
			error = e;
		}
		s.running = null;
		if (recipe === s.wanted) done(key, recipe, result, error);
		else stats.stale++;
		if (s.waiting !== null) pump(key);
		else if (!s.timer) slots.delete(key);
	}

	return {
		stats,
		/** ask for a build of this recipe; the newest ask wins @param {string} key @param {string} recipe */
		want(key, recipe) {
			stats.asked++;
			const s = slot(key);
			s.wanted = recipe;
			if (s.waiting !== null) stats.dropped++;
			s.waiting = recipe;
			if (s.timer) clearTimer(s.timer);
			s.timer = setTimer(() => {
				s.timer = null;
				pump(key);
			}, delayMs);
		},
		/** is a build running or waiting for this key @param {string} key */
		busy(key) {
			const s = slots.get(key);
			return !!s && (s.running !== null || s.waiting !== null);
		},
		/** the recipe last asked for (running, waiting or shown) @param {string} key */
		wanted(key) {
			return slots.get(key)?.wanted ?? null;
		},
		/** forget a key (its node is gone): a running build's result is dropped @param {string} key */
		drop(key) {
			const s = slots.get(key);
			if (!s) return;
			if (s.timer) clearTimer(s.timer);
			s.timer = null;
			s.waiting = null;
			s.wanted = null;
			if (s.running === null) slots.delete(key);
		}
	};
}
