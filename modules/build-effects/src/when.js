// When an effect runs: which moment wins, how far it is, what is left standing afterwards.
// Pure, so two devices that know the same moments agree without a message.

import { builtAt, secondsSince } from './core.js';

/** outside Play a broken object comes back after this many seconds */
export const COME_BACK = 1;
/** a stamp may be this far ahead of our clock (two devices never agree exactly) */
const EARLY = 2;

/**
 * The newest moment a node was told to run.
 * @param {{stamp: number, age: number}[]} moments
 */
export function newest(moments) {
	let best = null;
	for (const m of moments) {
		if (!m || !Number.isFinite(m.age)) continue;
		// "just ahead of us" reads as almost a day ago after the midnight wrap
		const age = m.age > 86400 - EARLY ? 0 : m.age;
		if (!best || age < best.age) best = { stamp: m.stamp, age };
	}
	return best;
}

/**
 * A moment's place in time.
 * @param {{age: number} | null} moment
 * @param {{seconds: number, direction: string, hideFirst: boolean}} s
 * @param {{playing: boolean, since: number | null, wired: boolean}} world `since` = seconds since this Play (or
 * round) began or since Play stopped here: older moments do not count
 * @returns {{elapsed: number, built: number | null, running: boolean}} built null = the object as it is
 */
export function stateOf(moment, s, world) {
	const m = moment && (world.since === null || moment.age <= world.since) ? moment : null;
	if (!m) {
		const wait = world.playing && world.wired && s.hideFirst && s.direction === 'build';
		return { elapsed: Infinity, built: wait ? 0 : null, running: false };
	}
	const elapsed = m.age;
	if (elapsed < s.seconds) return { elapsed, built: builtAt(elapsed, s), running: true };
	const gone = s.direction === 'break apart' && (world.playing || elapsed < s.seconds + COME_BACK);
	return { elapsed, built: gone ? 0 : null, running: false };
}

/**
 * Several nodes may name one object: the newest moment decides, a waiting "hide first" comes last.
 * @template {{elapsed: number, built: number | null}} T @param {T[]} claims @returns {T | null}
 */
export function winner(claims) {
	let best = null;
	for (const c of claims) {
		if (!best || c.elapsed < best.elapsed || (c.elapsed === best.elapsed && best.built === null && c.built !== null)) best = c;
	}
	return best;
}

/**
 * Seconds since the last thing that makes older moments stale.
 * @param {number} now @param {(number | null)[]} cuts @returns {number | null}
 */
export function sinceCut(now, cuts) {
	let out = null;
	for (const cut of cuts) {
		if (cut === null || !Number.isFinite(cut)) continue;
		const d = Math.max(0, secondsSince(now, cut));
		if (out === null || d < out) out = d;
	}
	return out;
}
