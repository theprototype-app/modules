// How the lids of ONE eye close. The two corners of the eye stay where they are; between them every point of a lid runs along its own way across the eye,
// and all these ways meet in the corners (bipolar coordinates on the ball: t = along the eye, s = across it, 0 on the straight line between the corners).
// The skin slides over the head's own surface: the brow and the cheek do not move.
import { sub, dot, len, nrm, cross } from './measure.js';

const ss = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
const G = 145, SPAN = 1.9, STEP = (2 * SPAN) / (G - 1), SKIN = 1.05, BINS = 31, TMAX = 2.6;

/** a flat map of the directions round `m` (stereographic: arcs stay arcs) */
const flat = (m, ex, ey) => ({ m, to: (d) => { const f = 2 / (1 + dot(d, m)); return [dot(d, ex) * f, dot(d, ey) * f]; }, back: ([x, y]) => { const q = x * x + y * y; return m.map((v, r) => (v * (4 - q) + 4 * (x * ex[r] + y * ey[r])) / (4 + q)); } });

// what one map may cost: real heads take about 0.2 million steps and 6 layers of skin in one place
const STEPS = 3e6, LAYERS = 64;
// along the arcs, from the edge of a lid: what counts as the edge, where the skin above folds, how far the cheek helps
const EDGE = 0.2, FOLD = 0.75, CHEEK = 0.9;

/** how far out the skin stands (in ball radii) in each direction; 0 = the ball shows there. null = more work than any real eye needs */
function survey(F, near, c, R) {
	const H = new Float32Array(G * G), hits = []; let left = STEPS;
	for (const T of near) {
		const V = T.map((p) => p.map((v, r) => (v - c[r]) / R)), D = V.map(nrm); if (D.some((d) => dot(d, F.m) < -0.3)) continue;
		const Q = D.map(F.to), n = cross(sub(V[1], V[0]), sub(V[2], V[0])), k = dot(n, V[0]), box = [0, 1].map((r) => [Math.min(...Q.map((q) => q[r])), Math.max(...Q.map((q) => q[r]))].map((v) => (v + SPAN) / STEP));
		const [x0, x1, y0, y1] = [Math.max(0, Math.floor(box[0][0]) - 1), Math.min(G - 1, Math.ceil(box[0][1]) + 1), Math.max(0, Math.floor(box[1][0]) - 1), Math.min(G - 1, Math.ceil(box[1][1]) + 1)];
		left -= 1 + Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1); if (!(left > 0)) return null;
		for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
			const d = F.back([x * STEP - SPAN, y * STEP - SPAN]), w = dot(n, d); if (Math.abs(w) < 1e-12) continue; const l = k / w; if (l < 1 || l > 3) continue;
			const p = d.map((v) => v * l), side = [0, 1, 2].map((i) => dot(n, cross(sub(V[(i + 1) % 3], V[i]), sub(p, V[i])))), e = -1e-6 * dot(n, n); if (!side.every((v) => v >= e)) continue; const L = (hits[y * G + x] ??= []); if (L.length === LAYERS) return null; L.push(l);
		}
	}
	hits.forEach((L, i) => { H[i] = Math.min(...L); }); H.hits = hits;
	return H;
}

/** the cells of the opening: what shows round the middle, all in one piece. null = it runs off the map or is hardly there */
function opening(H, far = 1.5) {
	const clear = (i) => !H[i] || H[i] > far; // the side of a nose may stand in front of a corner: it does not close the eye
	const mid = (G - 1) / 2; let at = -1, best = 0.8 / STEP; for (let i = 0; i < G * G; i++) { const l = Math.hypot((i % G) - mid, Math.floor(i / G) - mid); if (clear(i) && l < best) { best = l; at = i; } } if (at < 0) return null;
	const on = new Uint8Array(G * G), list = [at]; on[at] = 1; for (let k = 0; k < list.length; k++) { const i = list[k], x = i % G, y = Math.floor(i / G); if (!x || !y || x === G - 1 || y === G - 1) return null; for (const j of [i - 1, i + 1, i - G, i + G]) if (!on[j] && clear(j)) { on[j] = 1; list.push(j); } }
	return list.length < 60 ? null : { on, list };
}

/** the OUTSIDE of the skin, followed cell by cell from the rim of the opening: not the lining behind the lid, not the nose further out */
function outside(H, O) {
	const L = new Float32Array(G * G), seen = Uint8Array.from(O.on), list = []; let from = O.list;
	const step = (i, j) => { const h = H.hits[j]; if (seen[j] || !h) return; const at = L[i] || H[j] + 0.1, ok = h.filter((l) => l <= at + 0.09); if (!ok.length) return; L[j] = Math.max(...ok); seen[j] = 1; list.push(j); };
	for (const i of from) for (const j of [i - 1, i + 1, i - G, i + G]) step(i, j); for (let k = 0; k < list.length; k++) { const i = list[k], x = i % G, y = Math.floor(i / G); if (x) step(i, i - 1); if (x < G - 1) step(i, i + 1); if (y) step(i, i - G); if (y < G - 1) step(i, i + G); }
	return L;
}

/** c = the middle of the ball, R its radius, w = where the eye looks. -> (point, k) => how far it moves when the lids are k shut, or null: no opening found */
export function lids(X, I, c, R, w) {
	const P = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]], near = []; for (let t = 0; t < I.length; t += 3) { const T = [P(I[t]), P(I[t + 1]), P(I[t + 2])]; if (T.some((p) => len(sub(p, c)) < R * 3.2)) near.push(T); }
	const frame = (m, side) => { const ex = nrm(sub(side, m.map((v) => v * dot(side, m)))), ey = cross(m, ex); return flat(m, ey[1] < 0 ? ex.map((v) => -v) : ex, ey[1] < 0 ? ey.map((v) => -v) : ey); };
	let F = frame(w, cross([0, 1, 0], w)), M = survey(F, near, c, R), O = M && (opening(M) ?? opening(M, 9)); if (!O) return null;
	// the corners: the two places of the opening that are furthest apart, sideways counts more than up and down
	const rim = O.list.filter((i) => [i - 1, i + 1, i - G, i + G].some((j) => !O.on[j])).map((i) => [(i % G) * STEP - SPAN, Math.floor(i / G) * STEP - SPAN]);
	let far = 0, C = null; for (const a of rim) for (const b of rim) { const l = (a[0] - b[0]) ** 2 + 0.4 * (a[1] - b[1]) ** 2; if (l > far) { far = l; C = [a, b]; } }
	C = C.map(F.back); F = frame(nrm(C[0].map((v, r) => v + C[1][r])), sub(C[1], C[0])); const H = survey(F, near, c, R); O = H && (opening(H) ?? opening(H, 9)); if (!O) return null;
	const end = Math.abs(F.to(C[0])[0]), a = end + 0.09; // a little outside what is open, so that the lids are shut before they stop
	const TS = ([x, y]) => [Math.log(((x + a) ** 2 + y * y + 1e-12) / ((x - a) ** 2 + y * y + 1e-12)) / 2, Math.atan2(2 * a * y, a * a - x * x - y * y)], XY = (t, s) => { const q = Math.cosh(t) + Math.cos(s) + 1e-9; return [(a * Math.sinh(t)) / q, (a * Math.sin(s)) / q]; };
	// the edge of the upper and the lower lid along the eye
	const place = (t) => Math.max(0, Math.min(BINS - 1.001, ((t + TMAX) / (2 * TMAX)) * (BINS - 1))), hi = new Array(BINS).fill(null), lo = new Array(BINS).fill(null);
	for (const i of O.list) for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const [t, s] = TS([((i % G) + dx) * STEP - SPAN, (Math.floor(i / G) + dy) * STEP - SPAN]); if (Math.abs(t) > TMAX || Math.abs(s) > 2.6) continue; const b = Math.round(place(t)); hi[b] = Math.max(hi[b] ?? s, s); lo[b] = Math.min(lo[b] ?? s, s); }
	const fill = (L) => { const k = L.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0); return L.map((v, i) => { if (v !== null) return v; const j = k.reduce((p, q) => (Math.abs(q - i) < Math.abs(p - i) ? q : p)); return L[j]; }); };
	const even = (L, d) => L.map((_, i) => { let v = 0, n = 0; for (let k = -6; k <= 6; k++) { const g = Math.exp(-(k * k) / d); v += g * L[Math.max(0, Math.min(BINS - 1, i + k))]; n += g; } return v / n; });
	if (!hi.some((v) => v !== null)) return null; const mid = (L) => [...L].sort((p, q) => p - q)[L.length >> 1];
	const up = even(fill(hi), 6), dn = even(fill(lo), 6), low = mid(dn), shut = even(up.map((v, i) => { const n = Math.max(dn[i], low); return n + (Math.min(v, mid(up)) - n) * 0.2; }), 12); // the line they meet on does not sag into a hollow beside the eye (a tear duct)
	const read = (L, t) => { const b = place(t), i = Math.floor(b); return L[i] + (L[i + 1] - L[i]) * (b - i); };
	// the surface the lids slide on: the skin, and over the opening a sheet that hangs between the rims and rests on the ball
	const T = outside(H, O), S = Float32Array.from(T, (v) => v || SKIN), none = []; for (let i = 0; i < G * G; i++) if (!T[i] && i % G && i % G < G - 1 && i > G && i < G * G - G) none.push(i); for (let n = 0; n < 160; n++) for (const i of none) S[i] = Math.max(SKIN, (S[i - 1] + S[i + 1] + S[i - G] + S[i + G]) / 4);
	for (let n = 0; n < 6; n++) { const Q = S.slice(); for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) { const i = y * G + x; S[i] = (4 * Q[i] + Q[i - 1] + Q[i + 1] + Q[i - G] + Q[i + G]) / 8; } }
	const high = ([x, y]) => { const u = Math.max(0, Math.min(G - 1.001, (x + SPAN) / STEP)), v = Math.max(0, Math.min(G - 1.001, (y + SPAN) / STEP)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * G + i; return (S[k] * (1 - f) + S[k + 1] * f) * (1 - g) + (S[k + G] * (1 - f) + S[k + G + 1] * f) * g; };
	const move = (p, k) => {
		const d = sub(p, c), l = len(d) / R; if (l > 2.4 || l < 0.6) return [0, 0, 0]; const q = d.map((v) => v / (l * R)); if (dot(q, F.m) < 0.05) return [0, 0, 0];
		const xy = F.to(q), near = (1 - ss(0.35, 0.6, l - high(xy))) * (1 - ss(1.5, 1.75, l)); if (!near) return [0, 0, 0]; // what stands out in front of the lids is a nose, not a lid
		const [t, s] = TS(xy), u = read(up, t), n = read(dn, t), line = read(shut, t), top = s > (u + n) / 2, off = top ? s - u : n - s; // off = how far from the edge of its own lid, < 0 inside the opening
		const lap = (0.06 + 0.16 * ss(0.7, 2, Math.abs(t))) * (1 - ss(end - 0.05, end + 0.02, Math.abs(xy[0]))), own = (top ? -0.6 : 0.6) * off * (1 - ss(0.05, 0.2, Math.abs(off))), go = ((top ? line - lap - u : line + lap - n) + own) * (1 - ss(0.2, top ? FOLD : CHEEK, off)) * (1 - ss(end, end + 0.06, Math.abs(xy[0]))) * near * ss(0.05, 0.3, dot(q, F.m)) * (1 - ss(1.7, 2.4, l)) * (1 - ss(1.4, 1.8, Math.hypot(...xy))), over = off < 0 ? (top ? -0.7 : 0.7) * off : 0; // what starts inside the opening ends just past the line
		const s2 = s + (go + over * (off < 0 ? 1 : 0)) * k, xy2 = XY(Math.max(-6, Math.min(6, t)), s2), still = Math.abs(s2 - s) < 1e-7, lift = near * k * (1 - ss(-0.02, 0.12, off)) * (1 - ss(0.4, 0.9, -off)) * (1 - ss(a, a + 0.25, Math.abs(xy[0])));
		if (still && !lift) return [0, 0, 0]; const gap = l - high(xy), h2 = high(xy2) + (top ? 0.012 * k : 0), skin = ss(-0.12, -0.03, gap);
		// the skin slides on the surface and never sinks into the ball; the lining behind it slides on the ball and stays behind the skin
		const out = Math.min(Math.max(h2 + gap, SKIN), Math.max(l, SKIN + 0.01) + 0.06), slid = out * skin + Math.min(l, h2 - 0.03) * (1 - skin), ball = Math.min(h2, SKIN + 0.04), r = (still ? l : slid) + Math.max(0, ball - (still ? l : slid)) * lift, e = still ? q : F.back(xy2);
		return e.map((v, i) => v * r * R - d[i]);
	};
	/** whose move is it? 'free' = skin between the edge of a lid and the fold above it (or the cheek below): it follows its neighbours. 'still' = the skin past the fold and past the corners. '' = as move() says */
	move.kind = (p) => {
		const d = sub(p, c), l = len(d) / R; if (l > 2.4 || l < 0.6) return 'still'; const q = d.map((v) => v / (l * R)); if (dot(q, F.m) < 0.05) return 'still';
		const xy = F.to(q), [t, s] = TS(xy), u = read(up, t), n = read(dn, t), top = s > (u + n) / 2, off = top ? s - u : n - s, gap = l - high(xy); if (gap > 0.6 || l > 1.75) return 'still'; if ((gap < -0.06 && l < 1.07) || off < EDGE / 2) return ''; // '' = also the lining behind the lids, close to the ball
		return Math.abs(xy[0]) > end || off > (top ? FOLD : CHEEK) ? 'still' : 'free';
	};
	/** how firmly a free point keeps to move(): 1 at the edge of the lid and at the fold, 0 between them, so that the edge and what is painted on it move as one */
	move.firm = (p) => { const d = sub(p, c), l = len(d) / R, [t, s] = TS(F.to(d.map((v) => v / (l * R)))), u = read(up, t), n = read(dn, t), top = s > (u + n) / 2, off = top ? s - u : n - s, last = top ? FOLD : CHEEK; return Math.max(1 - ss(EDGE / 2, EDGE + 0.3, off), ss(last - 0.2, last, off)); };
	/** skin that would sink into the ball rests on it, a little higher in the middle of the upper lid (firm = 0), where the triangles get long */
	move.rest = (p, firm) => { const d = sub(p, c), l = len(d) / R, [t, s] = TS(F.to(d.map((v) => v / (l * R)))), low = SKIN + 0.03 + (s > read(shut, t) ? 0.05 * (1 - firm) : 0); return l < low ? d.map((v, i) => c[i] + (v / l) * low) : p; };
	return move;
}

/** the moves D, where the free points hang between their neighbours like a stretched cloth. weld = one number per place; lid(p) = the lids that p belongs to */
export function stretch(X, I, { w, size }, D, lid, tries = 160) {
	const n = w.length, d = new Float64Array(3 * size), at = new Float64Array(3 * size), free = new Uint8Array(size), firm = new Float64Array(size), goal = new Float64Array(3 * size), own = new Array(size);
	for (let i = 0; i < n; i++) { const j = w[i], p = [X[3 * i], X[3 * i + 1], X[3 * i + 2]], L = lid(p), k = L.kind(p); own[j] = L; free[j] = k === 'free' ? 1 : 0; if (free[j]) firm[j] = Math.min(0.98, L.firm(p)); for (let r = 0; r < 3; r++) { at[3 * j + r] = p[r]; d[3 * j + r] = goal[3 * j + r] = k === 'still' ? 0 : D[3 * i + r]; } }
	const near = new Map(), add = (u, v) => { if (!free[u]) return; let L = near.get(u); if (!L) near.set(u, (L = new Map())); L.set(v, 1 / Math.max(1e-9, Math.hypot(at[3 * u] - at[3 * v], at[3 * u + 1] - at[3 * v + 1], at[3 * u + 2] - at[3 * v + 2]))); };
	for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const u = w[I[t + a]], v = w[I[t + b]]; if (u !== v) { add(u, v); add(v, u); } }
	let links = 0; const list = [...near].map(([u, L]) => { links += L.size; return [u, [...L.keys()], [...L.values()]]; }), rounds = Math.min(tries, Math.ceil(3e7 / (links + 1)));
	for (let z = 0; z < rounds; z++) for (const [u, V, K] of list) { let a = 0, b = 0, c = 0, m = 0; for (let i = 0; i < V.length; i++) { const v = 3 * V[i], k = K[i]; a += k * d[v]; b += k * d[v + 1]; c += k * d[v + 2]; m += k; } const o = 3 * u, h = (m * firm[u]) / (1 - firm[u]); a += h * goal[o]; b += h * goal[o + 1]; c += h * goal[o + 2]; m += h; d[o] += 1.6 * (a / m - d[o]); d[o + 1] += 1.6 * (b / m - d[o + 1]); d[o + 2] += 1.6 * (c / m - d[o + 2]); }
	for (const [u] of list) { const o = 3 * u, q = own[u].rest([at[o] + d[o], at[o + 1] + d[o + 1], at[o + 2] + d[o + 2]], firm[u]); for (let r = 0; r < 3; r++) d[o + r] = q[r] - at[o + r]; }
	const o = new Float32Array(D.length); for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) o[3 * i + r] = d[3 * w[i] + r]; return o;
}
