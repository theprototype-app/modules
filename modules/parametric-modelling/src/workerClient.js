// parametric-modelling: the worker's main-thread half. Started on the FIRST build (a scene without a Parametric
// part node never downloads the wasm). A build that takes longer than BUILD_TIMEOUT_MS kills the
// worker; the next build starts a fresh one.

export const BUILD_TIMEOUT_MS = 15000;

/** @param {{assetUrl: (p: string) => string | null, onUnload: (fn: () => void) => void}} api @param {{timeoutMs?: number}} [opts] */
export function makeWorkerClient(api, opts = {}) {
	const timeoutMs = opts.timeoutMs ?? BUILD_TIMEOUT_MS;
	/** @type {Worker | null} */
	let worker = null;
	/** @type {Promise<void> | null} */
	let starting = null;
	let seq = 0;
	let dead = false;
	/** @type {Map<number, {resolve: (v: any) => void, reject: (e: any) => void}>} */
	const pending = new Map();
	const stats = { started: 0, builds: 0, errors: 0, timeouts: 0, lastError: '' };

	/** @param {string} why */
	function kill(why) {
		worker?.terminate();
		worker = null;
		starting = null;
		for (const p of pending.values()) p.reject(new Error(why));
		pending.clear();
	}

	/** @param {string} op @param {any} body @param {number} limit */
	function call(op, body, limit) {
		if (!worker) return Promise.reject(new Error('the parametric worker is not running'));
		const id = ++seq;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				stats.timeouts++;
				kill(`the recipe took longer than ${limit >= 1000 ? Math.round(limit / 1000) + ' s' : limit + ' ms'} and was stopped`);
			}, limit);
			pending.set(id, {
				resolve: (v) => (clearTimeout(timer), resolve(v)),
				reject: (e) => (clearTimeout(timer), reject(e))
			});
			/** @type {Worker} */ (worker).postMessage({ id, op, ...body });
		});
	}

	async function start() {
		const scriptUrl = api.assetUrl('assets/parametric-worker.js');
		const wasmUrl = api.assetUrl('assets/sculta.wasm');
		if (!scriptUrl || !wasmUrl) throw new Error('the worker or wasm file is missing from the module');
		// re-wrap as JavaScript: a zip asset's blob may carry no type, and a worker script must be JS
		const text = await (await fetch(scriptUrl)).text();
		const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
		worker = new Worker(url, { name: 'parametric-modelling' });
		URL.revokeObjectURL(url);
		worker.onmessage = (event) => {
			const msg = event.data ?? {};
			const p = pending.get(msg.id);
			if (!p) return;
			pending.delete(msg.id);
			if (msg.ok) p.resolve(msg);
			else p.reject(new Error(msg.error));
		};
		worker.onerror = (event) => {
			event.preventDefault?.();
			kill(String(event.message ?? 'the parametric worker stopped'));
		};
		stats.started++;
		await call('init', { wasmUrl }, 30000);
	}

	function ensure() {
		if (dead) return Promise.reject(new Error('parametric-modelling unloaded'));
		if (worker && !starting) return Promise.resolve();
		starting ??= start().then(
			() => void (starting = null),
			(error) => {
				kill(String(error?.message ?? error));
				throw error;
			}
		);
		return starting;
	}

	api.onUnload(() => {
		dead = true;
		kill('parametric-modelling unloaded');
	});

	return {
		stats,
		/** @param {string} code a sculta script @param {string} [name]
		 * @returns {Promise<{glb: Uint8Array, tris: number, closed: boolean, check: any, uv: boolean, parts: number, min: number[], max: number[]}>} */
		async build(code, name) {
			await ensure();
			stats.builds++;
			try {
				return await call('build', { code, name }, timeoutMs);
			} catch (error) {
				stats.errors++;
				stats.lastError = String(/** @type {any} */ (error)?.message ?? error);
				throw error;
			}
		},
		/** @param {string} code @param {'step' | '3mf' | 'stl'} format @returns {Promise<{bytes: Uint8Array}>} */
		async exportAs(code, format) {
			await ensure();
			try {
				return await call('export', { code, format }, timeoutMs);
			} catch (error) {
				stats.errors++;
				stats.lastError = String(/** @type {any} */ (error)?.message ?? error);
				throw error;
			}
		}
	};
}
