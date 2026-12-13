// The module's flow nodes in the 2.0 form: rows for `provides.nodes` on the module's default export.
//
// Core reads the rows BEFORE register(api) runs, so a row cannot close over the game. Each row
// calls through to a function that register() sets later with nodes.run() / nodes.value().
//
// A table entry is the palette row plus what the node is:
//   { type, label, params: { ...defaults }, controls: [...], inputs: { name: socketType }, out: socketType, run: true }
//   `out`       a value node with one output of that type; its function is (data, time, ctx) => value.
//               Without a function it reads 0 (an event node: its pulses come from api.fireNodeTrigger).
//   `run: true` an effect node; its function is (object, base, data, time, ctx) => void.
//   `inputs`    typed, named input sockets; a wired value arrives in `data` under the same name.

/**
 * @param {string} group the palette group
 * @param {any[]} table
 */
export function nodeTable(group, table) {
	/** @type {Record<string, Function>} */
	const runs = {};
	/** @type {Record<string, Function>} */
	const values = {};
	const rows = table.map(({ type, params, controls, inputs, out, run, ...rest }) => {
		/** @type {any} */
		const def = { params: params ?? {} };
		if (controls) def.controls = controls;
		if (inputs) def.inputs = Object.fromEntries(Object.entries(inputs).map(([name, socket]) => [name, { id: name, type: socket }]));
		if (out) {
			def.outputs = { out: { id: 'out', type: out } };
			def.eval = (/** @type {any} */ _inputs, /** @type {any} */ data, /** @type {any} */ ctx) => ({ out: values[type] ? values[type](data, ctx?.time, ctx) : 0 });
		}
		if (run) def.run = (/** @type {any} */ _inputs, /** @type {any} */ data, /** @type {any} */ ctx) => runs[type]?.(ctx.object, ctx.base, data, ctx.time, ctx);
		return { type, group, ...rest, def };
	});
	return {
		rows,
		/** @param {string} type @param {Function} fn */
		run: (type, fn) => void (runs[type] = fn),
		/** @param {string} type @param {Function} fn */
		value: (type, fn) => void (values[type] = fn)
	};
}
