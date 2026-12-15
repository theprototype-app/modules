// waves — THE NODE FAMILY (group "Waves").
//
//   waves        VALUE (the current wave). Owns the run: `name` (the enemies' health
//                name), `waves`, `sizeStart`/`sizeStep` (the size curve), `interval`
//                (seconds between waves), `speed`/`stagger` (the walk), `reach`,
//                `spawnPrefix` (objects named Spawn… are the spawn points). Input `goal`
//                (an object the enemies walk to). Enemies = every health node carrying
//                the name; the wave is derived from their hit counters.
//   wavesvalue   VALUE. `wave` / `left` (alive in this wave) / `size` / `waves` / `done`.
//   wavesevent   EVENT out. `start` / `wave` / `over`, fired locally on every peer from
//                the same derived edge — wire `over` into Set Game State (over).

import { DEFAULTS } from './curve.js';
import { nodeTable } from './rows.js';

export const READS = ['wave', 'left', 'size', 'waves', 'done', 'level'];
export const EVENTS = ['wave', 'over', 'start', 'level', 'breach'];
/** 30b: what THIS player's own state reads — LOCAL values (each peer shows its own) */
export const PLAYER_READS = ['ability', 'heat', 'score', 'best'];

// the node table: what each node is. Their functions are set in registerNodes() and fx.js (see rows.js)
export const nodes = nodeTable('Waves', [
	{
		type: 'waves',
		out: 'number',
		inputs: { goal: 'object' },
		label: 'Waves',
		params: { ...DEFAULTS, spawnPrefix: 'Spawn', goal: '' },
		controls: [
			{ key: 'name', kind: 'text', placeholder: DEFAULTS.name, maxLength: 40 },
			{ key: 'waves', kind: 'range', min: 1, max: 50, step: 1 },
			{ key: 'sizeStart', kind: 'range', min: 1, max: 50, step: 1 },
			{ key: 'sizeStep', kind: 'range', min: 0, max: 20, step: 1 },
			{ key: 'interval', kind: 'range', min: 0, max: 60, step: 0.5 },
			{ key: 'speed', kind: 'range', min: 0.1, max: 20, step: 0.1 },
			{ key: 'stagger', kind: 'range', min: 0, max: 10, step: 0.1 },
			{ key: 'reach', kind: 'range', min: 0.5, max: 10, step: 0.5 },
			{ key: 'spawnPrefix', kind: 'text', placeholder: 'Spawn', maxLength: 40 },
			// 30b: levels (every N waves; 0 = none), their speed-up, and the breach
			{ key: 'perLevel', kind: 'range', min: 0, max: 10, step: 1 },
			{ key: 'levelSpeed', kind: 'range', min: 0, max: 0.5, step: 0.01 },
			{ key: 'breach', kind: 'toggle' }
		]
	},
	{
		type: 'wavesvalue',
		out: 'number',
		label: 'Waves Value',
		params: { name: DEFAULTS.name, read: 'wave' },
		controls: [
			{ key: 'name', kind: 'text', placeholder: DEFAULTS.name, maxLength: 40 },
			{ key: 'read', kind: 'select', options: READS }
		]
	},
	{
		// 30: the goal's crystal glows with a 0..1 value (fx.js) — the player's health
		type: 'wavescore',
		run: true,
		inputs: { value: 'number' },
		label: 'Goal Core',
		params: { value: 1, floor: 0.15, spin: 0.6 },
		controls: [
			{ key: 'floor', kind: 'range', min: 0, max: 1, step: 0.05 },
			{ key: 'spin', kind: 'range', min: 0, max: 4, step: 0.1 }
		]
	},
	{
		// 30b: THIS player's gun and ability, for the HUD's bars (a local value: each
		// peer shows its own charge and heat)
		type: 'wavesplayer',
		out: 'number',
		label: 'Waves Player',
		params: { read: 'ability' },
		controls: [{ key: 'read', kind: 'select', options: PLAYER_READS }]
	},
	{
		type: 'wavesevent',
		out: 'event',
		label: 'Waves Event',
		params: { name: DEFAULTS.name, event: 'wave' },
		controls: [
			{ key: 'name', kind: 'text', placeholder: DEFAULTS.name, maxLength: 40 },
			{ key: 'event', kind: 'select', options: EVENTS }
		]
	}
]);

/**
 * @param {any} api @param {ReturnType<import('./engine.js').createWavesEngine>} engine
 * @param {Record<string, () => number>} [player] the local reads, filled in once the gun and the
 *   ability exist (30b)
 */
export function registerNodes(api, engine, player = {}) {
	nodes.value(
		'waves',
		(/** @type {any} */ _data, /** @type {number} */ _time, /** @type {any} */ ctx) => engine.stateOf(ctx?.id)?.wave ?? 0
	);
	nodes.value(
		'wavesvalue',
		(/** @type {any} */ data) => {
			const s = engine.read(String(data?.name ?? '').trim() || DEFAULTS.name);
			if (!s) return 0;
			switch (String(data?.read ?? 'wave')) {
				case 'left':
					return s.alive;
				case 'size':
					return s.size;
				case 'waves':
					return s.curve.waves;
				case 'done':
					return s.done ? 1 : 0;
				case 'level':
					return s.level ?? 1;
				default:
					return s.wave;
			}
		}
	);
	nodes.value(
		'wavesplayer',
		(/** @type {any} */ data) => {
			const fn = player[String(data?.read ?? 'ability')];
			return typeof fn === 'function' ? Number(fn()) || 0 : 0;
		}
	);
}
