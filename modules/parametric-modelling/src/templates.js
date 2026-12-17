// parametric-modelling: starter recipes (Y-up), each checked closed by test/run.mjs on the real wasm.
// The same list is in the README and the agent-skills docs; keep them in step.
export const TEMPLATES = {
	mug: 'cyl 0.4 0.9 48 | union torus 0.22 0.05 rot 90 0 0 at 0.45 0 0 | cut cyl 0.35 0.9 48 at 0 0.08 0',
	bolt: 'cyl 0.18 0.12 6 | bevel 0.01 | move 0 0.56 0 | union cyl 0.08 1 24',
	pipe: 'pipe 0.3 0.25 2 | rotate 0 0 90',
	frame: 'box 1 1.4 0.06 | cut box 0.8 1.2 0.2 | bevel 0.01 2',
	'table leg': 'cone 0.05 0.035 0.72 24 | union box 0.14 0.06 0.14 at 0 0.33 0',
	'blank box': 'box 1 1 1 | bevel 0.02 2'
};
