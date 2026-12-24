// The shapes themselves: how the skin of a head moves for a blink and for a snarl. Every point only MOVES; none is added.
// The maths was drawn once on one head and is laid on any other by the clicks (measure.js). All lengths below are in that drawn head's space.
// Plain arrays in, plain arrays out: no three, no api.
import { sub, dot, len, nrm, cross, pieces, eyeball, mouthLine, curves, layOn, layOnEyes, DRAWN } from './measure.js';

const ss = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
const curve = (K, x) => { if (x <= K[0][0]) return K[0][1]; for (let k = 1; k < K.length; k++) if (x <= K[k][0]) { const [a, c] = [K[k - 1], K[k]]; return a[1] + (c[1] - a[1]) * ss(0, 1, (x - a[0]) / (c[0] - a[0])); } return K.at(-1)[1]; };
const each = (P, fn) => { const D = new Float32Array(P.length); for (let i = 0; i < P.length / 3; i++) { const d = fn([P[3 * i], P[3 * i + 1], P[3 * i + 2]], i); if (d) D.set(d, 3 * i); } return D; };
/** one number per place: points that lie on each other are one, except where the two lips meet */
const weld = (P, jaw) => { const id = new Map(), w = new Int32Array(P.length / 3); for (let i = 0; i < w.length; i++) { const k = Math.round(P[3 * i] * 1e6) + ',' + Math.round(P[3 * i + 1] * 1e6) + ',' + Math.round(P[3 * i + 2] * 1e6) + (jaw && jaw[i] > 0.5 ? 'j' : ''); if (!id.has(k)) id.set(k, id.size); w[i] = id.get(k); } return { w, size: id.size }; };
/** smooth normals of a mesh whose points stand at `pos` */
const normals = ({ w, size }, I, pos) => { const a = new Float64Array(size * 3); for (let t = 0; t < I.length; t += 3) { const [x, y, z] = [0, 1, 2].map((k) => { const i = 3 * I[t + k]; return [pos[i], pos[i + 1], pos[i + 2]]; }), c = cross(sub(y, x), sub(z, x)); for (let k = 0; k < 3; k++) for (let r = 0; r < 3; r++) a[3 * w[I[t + k]] + r] += c[r]; } const o = new Float32Array(pos.length); for (let i = 0; i < w.length; i++) o.set(nrm([a[3 * w[i]], a[3 * w[i] + 1], a[3 * w[i] + 2]]), 3 * i); return o; };

/** the skin round the eyes. X, N = the skin in the drawn space, EYE = the two eyeball centres (z rising), R = their radius */
function eyes(X, N, EYE, R, I) {
	const ER = R / DRAWN.R;
	/** brows down and in */
	const brow = (p) => { const e = EYE[p[2] > 0 ? 1 : 0]; const d = [p[0] - (e[0] + 0.006 * ER), p[1] - (e[1] + 0.0125 * ER), p[2] - e[2] * 0.9]; const k = Math.exp(-(d[0] ** 2 + (d[1] * 1.15) ** 2 + d[2] ** 2) / (2 * (0.0095 * ER) ** 2)); const lo = [p[0] - e[0], p[1] - (e[1] - 0.012 * ER), p[2] - e[2]]; const k2 = Math.exp(-(lo[0] ** 2 + lo[1] ** 2 + lo[2] ** 2) / (2 * 0.007 ** 2)); return [0.0026 * k, -0.0080 * k + 0.0018 * k2, -Math.sign(p[2]) * 0.0036 * k]; };
	/** skin that moves keeps clear of the eyeball, also between its points */
	const outside = (p, q) => { const e = EYE[p[2] > 0 ? 1 : 0]; const v = q.map((x, r) => x - e[r]), l = Math.hypot(...v), l0 = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), go = ss(0.00005, 0.0004, Math.hypot(...q.map((x, r) => x - p[r]))); const min = l0 < R * 1.005 ? Math.min(l0, R) : Math.max(Math.min(l0, R * 1.17), R * 1.005 + R * 0.085 * go); return l < min ? v.map((x, r) => e[r] + (x * min) / l) : q; }; // skin that moves keeps clear of the ball, also between its points
	const EF = EYE.map((c) => { let w = [0, 0, 0]; const P = X; for (let i = 0; i < P.length / 3; i++) if (Math.hypot(P[3 * i] - c[0], P[3 * i + 1] - c[1], P[3 * i + 2] - c[2]) < R * 1.6) for (let r = 0; r < 3; r++) w[r] += N[3 * i + r]; w = nrm(w); const u = nrm(cross([0, 1, 0], w)); return { c, w, u, v: cross(w, u), front: Math.sign(u[0]) }; });
	/** the skin round the eye itself turns over the ball. ku, kd = how far the upper and the lower lid go to the closed line; tilt = inner end lower */
	const lidSkin = (p, ku, kd, tilt = 0) => { const e = EF[p[2] > 0 ? 1 : 0], d = p.map((x, r) => x - e.c[r]), l = Math.hypot(...d); if (l > R * 2.6) return [0, 0, 0]; const x = dot(d, e.u), y = dot(d, e.v), z = dot(d, e.w); if (z < -R * 0.2) return [0, 0, 0];
		const nose = x * e.front / R, shut = -0.17 - 0.24 * nose, el = Math.atan2(y, Math.max(z, 1e-5)), rad = Math.hypot(y, z), up = ss(shut - 0.06, shut + 0.06, el), side = 1 - ss(R * (nose > 0 ? 1.15 : 0.95), R * 1.9, Math.abs(x)), reach = up ? 2.4 : 2.1, near = 1 - ss(R * 1.15, R * reach, l), k = side * near * (up * ku * (1 + tilt * nose) + (1 - up) * kd); if (k <= 0) return [0, 0, 0];
		const to = shut + (up > 0.5 ? -0.05 : 0.02), el2 = el + (to - el) * Math.min(1, k), ball = Math.abs(x) < R * 1.07 ? Math.sqrt(Math.max(0, (R * (up > 0.5 ? 1.075 : 1.05)) ** 2 - x * x)) : 0, r2 = Math.max(rad, ball * ss(0, 0.35, k)), y2 = r2 * Math.sin(el2), z2 = r2 * Math.cos(el2); return [0, 1, 2].map((a) => e.v[a] * (y2 - y) + e.w[a] * (z2 - z)); };
	const cheek = (p) => { const e = EYE[p[2] > 0 ? 1 : 0]; return 0.0032 * Math.exp(-((p[0] - e[0]) ** 2 + (p[1] - e[1] + 0.014 * ER) ** 2 + (p[2] - e[2]) ** 2) / (2 * 0.007 ** 2)); };
	const lidFolds = (p, k) => { const e = EF[p[2] > 0 ? 1 : 0], d = p.map((x, r) => x - e.c[r]), l = Math.hypot(...d) / R, y = dot(d, e.v) / R; const a = 0.00055 * k * ss(0.2, 0.7, y) * ss(1.15, 1.35, l) * (1 - ss(2.0, 2.5, l)) * Math.sin((l - 1.2) * 15); return e.w.map((v) => v * a); };
	// the opening of THIS eye, measured: along the eye (a = sideways, in radii) the edge of the upper and of the lower lid, as angles over the ball
	const BINS = 33, place = (a) => ((a + 1.2) / 2.4) * (BINS - 1), OPEN = EF.map((e) => {
		const seen = Array.from({ length: BINS }, () => []), add = (p) => { const d = p.map((v, r) => v - e.c[r]), l = Math.hypot(...d); if (l > R * 2.4 || l < R) return; /* skin inside the ball covers nothing: the ball shows there */ const z = dot(d, e.w); if (z < R * 0.05) return; const b = Math.round(place(dot(d, e.u) / R)); if (b >= 0 && b < BINS) seen[b].push(Math.atan2(dot(d, e.v), z)); };
		for (let t = 0; t < I.length; t += 3) { const T = [0, 1, 2].map((k) => { const i = 3 * I[t + k]; return [X[i], X[i + 1], X[i + 2]]; }); if (Math.hypot(...T[0].map((v, r) => v - e.c[r])) > R * 3.2) continue; for (let i = 0; i <= 6; i++) for (let k = 0; k <= 6 - i; k++) add([0, 1, 2].map((r) => (T[0][r] * i + T[1][r] * k + T[2][r] * (6 - i - k)) / 6)); }
		// the widest gap in the skin is the opening; it has to go on from the middle of the eye to both sides
		const gap = seen.map((L) => { L.sort((a, b) => a - b); let g = [0, 0]; for (let i = 1; i < L.length; i++) if (L[i] - L[i - 1] > g[1] - g[0] && L[i] > -0.9 && L[i - 1] < 0.9) g = [L[i - 1], L[i]]; return g; });
		let m = -1; for (let i = 8; i < BINS - 8; i++) if (gap[i][1] - gap[i][0] > 0.2 && (m < 0 || gap[i][1] - gap[i][0] > gap[m][1] - gap[m][0])) m = i; if (m < 0) return null;
		const on = (i, j) => gap[i][1] - gap[i][0] > 0.05 && gap[i][0] < gap[j][1] && gap[i][1] > gap[j][0]; let lo = m, hi = m; while (lo > 0 && on(lo - 1, lo)) lo--; while (hi < BINS - 1 && on(hi + 1, hi)) hi++; if (hi - lo < 4) return null;
		const end = (i) => (gap[i][0] + gap[i][1]) / 2, raw = gap.map((g, i) => (i < lo ? [end(lo), end(lo)] : i > hi ? [end(hi), end(hi)] : g)), soft = (L) => L.map((g, i) => [0, 1].map((k) => (L[Math.max(0, i - 1)][k] + 2 * g[k] + L[Math.min(BINS - 1, i + 1)][k]) / 4));
		const O = soft(raw).map((g, i) => [Math.min(g[0], raw[i][0]), Math.max(g[1], raw[i][1])]); // never less than what is open
		// how far each lid's edge goes, and the same evened out along the eye: the skin away from the edge follows that one, so the ends of the lid keep no kink
		const wide = (L, s2) => L.map((_, i) => { let v = 0, w = 0; for (let k = -5; k <= 5; k++) { const c = Math.exp(-(k * k) / s2); v += c * L[Math.max(0, Math.min(BINS - 1, i + k))]; w += c; } return v / w; });
		// both lids go to ONE smooth line and a little past it: the corners of an eye are steep, there the lids need the overlap most
		const line = wide(O.map(([a, b]) => a + (b - a) * 0.3), 5), steep = O.map((g, i) => Math.max(...[-1, 1].flatMap((k) => (O[i + k] ? [Math.abs(O[i + k][0] - g[0]), Math.abs(O[i + k][1] - g[1])] : [0])))), lap = wide(steep, 3).map((v, i) => Math.min(0.28, 0.09 + 0.7 * v) * (1 - ss(1, 4, Math.max(lo - i, i - hi))));
		const go = O.map(([a, b], i) => [Math.max(0, line[i] + lap[i] - a), Math.min(0, line[i] - lap[i] - b)]);
		const [e0, e1] = [0, 1].map((q) => wide(go.map((g) => g[q]), 6)), even = e0.map((v, i) => [v, e1[i]]);
		return { O, go, even };
	});
	/** the lids close: both edges go to one line, the skin next to them stretches after them, the brow stays */
	const lidShut = (p, k) => { const n = p[2] > 0 ? 1 : 0, e = EF[n], O = OPEN[n], d = p.map((v, r) => v - e.c[r]), l = Math.hypot(...d), x = dot(d, e.u), y = dot(d, e.v), z = dot(d, e.w); if (l > R * 2.8 || z < -R * 0.3) return [0, 0, 0];
		const b = Math.max(0, Math.min(BINS - 1.001, place(x / R))), i = Math.floor(b), f = b - i, at = (L, q) => L[i][q] * (1 - f) + L[i + 1][q] * f, lo = at(O.O, 0), up = at(O.O, 1), el = Math.atan2(y, Math.max(z, 1e-5)), high = el > (lo + up) / 2, q = high ? 1 : 0, edge = high ? up : lo, off = high ? el - edge : edge - el;
		const m = ss(0, 0.6, off), even = at(O.even, q), go = at(O.go, q) * (1 - m) + even * m, t = Math.min(1, Math.max(0, off) / Math.max(0.3, 1.3 * Math.abs(go))), fade = (1 - ss(R * 2, R * 2.8, l)) * ss(-R * 0.3, R * 0.1, z), pull = (1 - t) ** 1.25 * fade;
		// skin that starts inside the opening ends just past the line, not far behind the other lid
		const to = el + (go + (off < 0 ? (high ? 0.7 : -0.7) * -off : 0)) * pull * k, rad = Math.hypot(y, z), ball = Math.sqrt(Math.max(0, (R * (high ? 1.075 : 1.05)) ** 2 - x * x));
		const far = Math.max(ss(0, 0.07, Math.abs(go) * pull * k), ss(0, 0.1, Math.abs(even)) * ss(0.3, 0.7, pull) * k), r2 = Math.max(rad + (Math.min(rad, Math.max(ball, R * 0.5) * 1.1) - rad) * pull * far, ball * far);
		return [0, 1, 2].map((a) => e.v[a] * (r2 * Math.sin(to) - y) + e.w[a] * (r2 * Math.cos(to) - z)); };
	const blinkAt = (p, k) => { if (OPEN[p[2] > 0 ? 1 : 0]) { const m = lidShut(p, k); return m; /* it lifts the skin onto the ball itself: at the corners the edge starts a little inside */ } const b = brow(p), s = lidSkin(p, k, k).map((v, r) => v + lidFolds(p, k)[r]); const o = outside(p, b.map((v, r) => p[r] + v * 0.5 * k + s[r] + (r === 1 ? cheek(p) * k : 0))); return o.map((v, r) => v - p[r]); };
	/** the look of a threat: the lids a third shut, on an eye that was measured */
	const squint = (p) => (OPEN[p[2] > 0 ? 1 : 0] ? lidShut(p, 0.3) : lidSkin(p, 0.07, 0.12, 0.6));
	return { ER, brow, outside, lidSkin, squint, blinkAt: (p, k) => (EYE.some((e) => len(sub(p, e)) < 6 * R) ? blinkAt(p, k) : null) };
}

/** the muzzle. C = curves() of the cut mouth, E = eyes() */
function muzzle(C, E, EYE, R, grain) {
	const { SEAM: S0, line } = C, { ER, brow, outside, lidSkin, squint } = E, JAWP = [0.40, 0.4465], OPEN = 0.004; // the mouth hardly opens: wide open without bared teeth reads as a laugh
	const jawMove = (p, k) => { const c = Math.cos(-OPEN * k), s = Math.sin(-OPEN * k), x = p[0] - JAWP[0], y = p[1] - JAWP[1]; return [x * c - y * s - x, x * s + y * c - y, 0]; };
	const SEAM = [...S0, [S0.at(-1)[0] + 0.03, S0.at(-1)[1] - 0.002]];
	// a place along the drawn mouth and the same place along THIS mouth: T there, TI back; TS = how big it is
	const T0 = line[0][0], TK = (line.at(-1)[0] - T0) / 0.087, T = (x) => T0 + (x - 0.415) * TK, TI = (x) => 0.415 + (x - T0) / TK; const halfAt = (x) => { for (let k = 1; k < line.length; k++) if (line[k][0] >= x) return line[k - 1][1]; return 0; }; const TS = Math.min(1, (TK + halfAt(T(0.4868)) / 0.0236) / 2);
	const lipY = (x) => { for (let k = 1; k < SEAM.length; k++) if (x <= SEAM[k][0]) { const [a, c] = [SEAM[k - 1], SEAM[k]]; return a[1] + (c[1] - a[1]) * Math.max(0, (x - a[0]) / (c[0] - a[0])); } return SEAM.at(-1)[1]; };
	/** how far the edge of the upper lip rises, by place along the mouth */
	const LIFT = [[0.425, 0], [0.44, 0], [0.458, 0.0004], [0.474, 0.0066], [0.488, 0.0138], [0.499, 0.0132], [0.51, 0.0128], [0.522, 0.0128]];
	const mid = (z) => 0.94 + 0.06 * ss(0.002, 0.014, Math.abs(z)); // the middle of the lip hangs on the nose
	const lipSide = (p) => { const h = Math.max(0, p[1] - lipY(p[0])), a = 0.46 * curve(LIFT, TI(p[0])) * mid(p[2]), k = (1 - ss(0.0, 0.036, h)) * ss(0.40, 0.43, p[0]), s = Math.sign(p[2]) * ss(0, 0.01, Math.abs(p[2])); const roll = Math.exp(-(((h - 0.017) / 0.008) ** 2)); return [0.0026 * roll * ss(0.46, 0.485, p[0]) - 0.0008 * k, a * k, ss(0.40, 0.43, p[0]) * s * (0.0010 * (1 - ss(0, 0.012, h)) + 0.0036 * roll * ss(0, 0.0132, a))]; };
	/** 1 on the nose pad: it is rigid */
	const nose = (p) => { const h = p[1] - lipY(p[0]); return Math.max(ss(0.4415, 0.4450, p[1]) * ss(0.512, 0.520, p[0]), ss(0.009, 0.015, h) * ss(0.514, 0.522, TI(p[0]))) * (1 - ss(0.020, 0.026, Math.abs(p[2]))); };
	const lipLift = (p) => { const k = nose(p), pad = [-0.0012, 0.0036, 0]; return lipFront(p).map((v, r) => v * (1 - k) + pad[r] * k); };
	const lipFront = (p) => { const s = lipSide(p), w = ss(0.496, 0.509, TI(p[0])), h = p[1] - lipY(p[0]); if (!w || h < -0.004) return s; const up = 0.0030 * (0.86 + 0.14 * ss(0.002, 0.012, Math.abs(p[2]))) * (1 - ss(0, 0.0265, h)), back = 0.7 * Math.max(0, p[0] - T(0.5100)) * (1 - ss(0.002, 0.026, h)), pad = 0.0004 * Math.exp(-(((p[0] - 0.513) / 0.010) ** 2) - (((p[1] - 0.441) / 0.007) ** 2)) * ss(0.008, 0.016, Math.abs(p[2])); return [s[0] * (1 - w) - back * w, s[1] * (1 - w) + up * w, s[2] * (1 - 0.7 * w) + Math.sign(p[2]) * pad]; };
	/** the corner of the mouth is pushed forward, both lips alike: a threat, not a grin */
	const corner = (p) => { const k = Math.exp(-(((p[0] - T(0.430)) / (0.017 * TK)) ** 2) - (((p[1] - lipY(T(0.430)) - 0.0015) / 0.012) ** 2)) * ss(0.35, 0.65, Math.abs(p[2]) / line[0][1]); return [0.0030 * TS * k, -0.0050 * TS * k, 0]; };
	const lineX = (z) => { for (let k = line.length - 1; k > 0; k--) if (z <= line[k - 1][1]) { const [a, b] = [line[k], line[k - 1]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); } return 1; };
	/** the front edge of the lower lip rolls in instead of standing out as a square shelf */
	const roll = (p, j) => { const k = j * ss(0.486, 0.502, TI(p[0])) * ss(-0.013, -0.0015, p[1] - lipY(p[0])), c = ss(0.006, 0.014, Math.abs(p[2])); const over = j * ss(0.4085, 0.4125, p[1]) * Math.max(0, p[0] - lineX(Math.abs(p[2])) - 0.0003) * (p[0] > 0.49 ? 1 : 0); return [-(0.0024 + 0.0030 * c) * k - over, -0.0010 * k, -Math.sign(p[2]) * 0.0020 * c * k]; };
	/** folds that fan out from beside the nose: [start x, start y, angle, length, depth, width] */
	const CR = [[0.498, 0.4445, 2.60, 0.050, 0.0040, 0.0080], [0.5015, 0.4545, 2.79, 0.060, 0.0050, 0.0094], [0.496, 0.4655, 2.90, 0.044, 0.0036, 0.0072]];
	/** short folds across the bridge, bent back like a V */
	const BR = [[0.4950, 0.0013, 0.0024], [0.4878, 0.0020, 0.0027], [0.4798, 0.0022, 0.0028], [0.4715, 0.0018, 0.0026], [0.4640, 0.0013, 0.0024]];
	/** a fold needs a few points across it: on a coarse skin it would be a row of bumps */
	const fine = (w) => 1 - ss(0.5, 1.1, grain / w);
	const crease = (p, n) => { let g = 0; for (const [x, y, a, L, d0, w] of CR) { const d = 1.35 * d0 * fine(w); if (!d) continue; const dx = p[0] - x, dy = p[1] - y, s = (dx * Math.cos(a) + dy * Math.sin(a)) / L, v = dx * Math.sin(a) - dy * Math.cos(a) - 0.0035 * s * s; if (s < -0.15 || s > 1.05) continue; const on = ss(-0.15, 0.3, s) * (1 - ss(0.5, 1.05, s)), t = v / w; g += on * d * (0.8 * Math.exp(-((t - 0.55) ** 2) / 0.13) + 0.5 * Math.exp(-((t + 0.55) ** 2) / 0.12) - 0.75 * Math.exp(-(t ** 2) / 0.12)); }
		const top = ss(0.25, 0.75, n[1]), q = p[0] + 0.55 * Math.abs(p[2]); for (const [x, d0, w] of BR) { const d = d0 * fine(w); if (!d) continue; const t = (q - x) / w; g += top * d * (0.8 * Math.exp(-((t - 1.1) ** 2) / 0.7) + 0.5 * Math.exp(-((t + 1.2) ** 2) / 0.6) - 0.6 * Math.exp(-(t ** 2) / 0.6)); } return g; };
	const skinSnarl = (p, j, n) => { const u = 1 - j; const l = lipLift(p), sl = squint(p), ey = EYE[p[2] > 0 ? 1 : 0], by = 0.15 + 0.95 * ss(R * 1.0, R * 1.75, Math.hypot(p[0] - ey[0], p[1] - ey[1], p[2] - ey[2])), c0 = corner(p), rl = roll(p, j), b = brow(p).map((v, r) => v * by * 1.3 + sl[r]), jm = jawMove(p, 1); const h = p[1] - lipY(p[0]); const g = n ? crease(p, n) * ss(0.010, 0.02, h) * ss(0.518, 0.5, p[0]) : 0; const inLip = h > -0.004 ? 1 : 0; const q = [0, 1, 2].map((r) => p[r] + c0[r] + rl[r] + u * (inLip * l[r] + b[r] + (n ? n[r] * g : 0)) + j * jm[r]); const o = outside(p, q); return o.map((v, r) => v - p[r]); };
	return { jawMove, skinSnarl };
}

/** the closed lid's shading: smoothed over the neighbours, and part of the open eye's shading kept */
function calm(X, I, EYE, R, q, b) {
	const { w, size: m } = weld(X), n = w.length, d = new Float64Array(3 * m), eye = new Uint8Array(m), E = [];
	for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) d[3 * w[i] + r] = q[3 * i + r] - b[3 * i + r];
	for (let i = 0; i < n; i++) if (EYE.some((c) => Math.hypot(X[3 * i] - c[0], X[3 * i + 1] - c[1], X[3 * i + 2] - c[2]) < R * 3)) eye[w[i]] = 1;
	for (let t = 0; t < I.length; t += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { const u = w[I[t + x]], v = w[I[t + y]]; if (eye[u] && eye[v]) E.push(u, v); }
	for (let s = 0; s < 6; s++) { const a = Float64Array.from(d), c = new Float64Array(m).fill(1); for (let e = 0; e < E.length; e += 2) { const u = E[e], v = E[e + 1]; for (let r = 0; r < 3; r++) { a[3 * u + r] += d[3 * v + r]; a[3 * v + r] += d[3 * u + r]; } c[u]++; c[v]++; } for (let i = 0; i < m; i++) if (eye[i]) for (let r = 0; r < 3; r++) d[3 * i + r] = a[3 * i + r] / c[i]; }
	const o = new Float32Array(q.length); for (let i = 0; i < n; i++) o.set(nrm([0, 1, 2].map((r) => b[3 * i + r] + 0.6 * d[3 * w[i] + r])), 3 * i); return o;
}

/** how far apart the points of the muzzle are (the middle one of all edges) */
const grainOf = (X, I) => { const L = []; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1]; if (X[a] > 0.45 && X[a] < 0.51 && X[a + 1] > 0.445 && X[a + 1] < 0.5 && Math.abs(X[a + 2]) < 0.04) L.push(Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2])); } L.sort((a, b) => a - b); return L.length ? L[L.length >> 1] : 1; };

/** ears laid back. ears = [weight per point, weight per point], one bone each */
function earsBack(X, ears) {
	const EB = [0, 1].map((e) => { let c = [0, 0, 0], w = 0; const P = X; ears[e].forEach((v, i) => { const y = P[3 * i + 1]; if (v > 0.3 && v < 0.6) { w++; for (let r = 0; r < 3; r++) c[r] += P[3 * i + r]; } }); return c.map((v) => v / w); });
	const earBack = (p, i) => { const d = [0, 0, 0]; for (const e of [0, 1]) { const w = ears[e][i]; if (!w) continue; const c = EB[e], sg = Math.sign(c[2]), a = 0.62, b = 0.28; let v = p.map((x, r) => x - c[r]); const v0 = v; v = [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]]; v = [v[0], v[1] * Math.cos(b) - sg * v[2] * Math.sin(b), v[2] * Math.cos(b) + sg * v[1] * Math.sin(b)]; for (let r = 0; r < 3; r++) d[r] += w * (v[r] - v0[r]); } return d; };
	return (p, i) => (ears[0][i] + ears[1][i] > 0 && p[1] > 0.5 ? earBack(p, i) : null);
}

/** 'blink' is one straight move, so half way the lid would cut through the ball: 'blinkMid' bends it. -> the weights of a blink that is k shut */
export const blinkWeights = (k) => ({ blink: k, blinkMid: 1 - Math.abs(2 * k - 1) });

/**
 * The shapes for one head, all in the space the points came in.
 * skin = { P, N, I, jaw?, ears? }: the skin's positions, normals, triangles, how much each point follows the jaw bone, and the two ear bones.
 * parts = [{ name, P, I, jaw? }]: the head's other meshes (eyes, tongue, whiskers).
 * clicks = { eyes: [p, p], nose: p, corner?: p, lip?: p }.
 * -> { shapes: { blink, blinkMid, snarl }, why: { blink?, snarl? } }: a shape is { skin: { D, N }, parts: { [name]: { D, N } } }; why = in plain words, what a missing shape needs.
 */
export function makeFace({ skin, parts = [], clicks }) {
	const shapes = {}, why = {}, size = Math.max(len(sub(...clicks.eyes)), len(sub(clicks.nose, clicks.eyes[0].map((v, r) => (v + clicks.eyes[1][r]) / 2)))); // a short face has its nose close by, a long one its eyes
	const balls = clicks.eyes.map((c) => eyeball([...parts, skin], c, size));
	if (balls.some((b) => !b)) { why.blink = why.snarl = 'There is no round eyeball under one of the eye clicks. A painted eye cannot blink.'; return { shapes, why }; }
	if (len(sub(balls[0].at, balls[1].at)) < balls[0].R) { why.blink = why.snarl = 'Both eye clicks are on the same eye.'; return { shapes, why }; }
	const five = !!(clicks.corner && clicks.lip), L = five ? layOn({ ...clicks, balls }) : layOnEyes({ ...clicks, balls });
	const lay = (A, fn) => { const o = new Float32Array(A.length); for (let i = 0; i < A.length; i += 3) o.set(fn([A[i], A[i + 1], A[i + 2]]), i); return o; };
	const X = lay(skin.P, L.to), N = lay(skin.N, (v) => nrm(L.dir(v))), jaw = skin.jaw ?? new Float32Array(X.length / 3);
	const EYE = balls.map((b) => L.to(b.at)).sort((a, c) => a[2] - c[2]), R = ((balls[0].R + balls[1].R) / 2) * L.s, E = eyes(X, N, EYE, R, skin.I);
	const turn = (v) => L.backDir(v).map((x) => x * L.s);
	/** a move in the drawn space -> the move and the change of the normals in the model's own */
	const done = (P, I, D, w, soft) => { const b = normals(w, I, P); let q = normals(w, I, P.map((v, i) => v + D[i])); if (soft) q = calm(P, I, EYE, R, q, b); return { D: lay(D, L.backDir), N: lay(q.map((v, i) => (Math.abs(v - b[i]) < 1e-5 ? 0 : v - b[i])), turn) }; };
	const wS = weld(X, jaw), shut = each(X, (p) => E.blinkAt(p, 1)), half = each(X, (p, i) => E.blinkAt(p, 0.5)?.map((v, r) => v - shut[3 * i + r] / 2));
	if (!shut.some((v) => Math.abs(v) > R * 0.2)) why.blink = 'There is no skin round the eyes that could close over them.';
	else { shapes.blink = { skin: done(X, skin.I, shut, wS, true), parts: {} }; shapes.blinkMid = { skin: done(X, skin.I, half, wS, true), parts: {} }; }

	if (!five) { why.snarl = 'A snarl also needs a click on the corner of the mouth and one on the lip in front.'; return { shapes, why }; }
	const cut = mouthLine(X, skin.I, L.to(clicks.lip), 0.02);
	if (!cut.length) { why.snarl = 'The mouth of this model is not cut open: its lips are one closed skin.'; return { shapes, why }; }
	if (!jaw.some((v) => v > 0.5)) { why.snarl = 'This model has no jaw bone that moves the lower lip.'; return { shapes, why }; }
	const C = curves(cut); if (C.SEAM.length < 4 || C.line.length < 4) { why.snarl = 'The cut of the mouth is too rough to follow.'; return { shapes, why }; }
	const M = muzzle(C, E, EYE, R, grainOf(X, skin.I)), back = skin.ears ? earsBack(X, skin.ears) : () => null, near = (p) => p[0] > 0.39 && p[1] > 0.38 && p[1] < 0.53 && Math.abs(p[2]) < 0.075;
	const D = each(X, (p, i) => back(p, i) ?? (near(p) || jaw[i] > 0 ? M.skinSnarl(p, jaw[i], [N[3 * i], N[3 * i + 1], N[3 * i + 2]]) : null));
	shapes.snarl = { skin: done(X, skin.I, D, wS), parts: {} };
	let loose = 2000; // pieces that may ride along, over all parts
	for (const part of parts) { // the tongue turns with the jaw; whiskers and the like ride on the skin at their root; the eyes stay
		if (balls.some((b) => b.mesh === part)) continue;
		const Y = lay(part.P, L.to); let G;
		if (part.jaw?.some((v) => v > 0.5)) G = each(Y, (p, i) => (part.jaw[i] > 0 ? M.jawMove(p, part.jaw[i]) : null));
		else { const all = pieces(Y, part.I); if (all.length > loose) continue; loose -= all.length; G = new Float32Array(Y.length); const left = [], held = []; for (const ids of all) { const root = ids.reduce((a, i) => (Math.abs(Y[3 * i + 2]) < Math.abs(Y[3 * a + 2]) ? i : a)); const [x, y, z] = Y.subarray(3 * root, 3 * root + 3); let far = 0.012 ** 2, at = -1; for (let k = 0; k < jaw.length; k++) { const a = x - X[3 * k], b = y - X[3 * k + 1], c = z - X[3 * k + 2], l = a * a + b * b + c * c; if (l < far) { far = l; at = k; } } if (at >= 0) { held.push(...ids); for (const i of ids) for (let r = 0; r < 3; r++) G[3 * i + r] = D[3 * at + r]; } else left.push(ids); }
			// a hair that is cut in two: the far half goes with the nearest half that is held
			if (left.length * held.length < 2e6) for (const ids of left) { let far = 0.012 ** 2, at = -1; for (const i of [ids[0], ids[ids.length >> 1], ids.at(-1)]) for (const k of held) { const l = (Y[3 * i] - Y[3 * k]) ** 2 + (Y[3 * i + 1] - Y[3 * k + 1]) ** 2 + (Y[3 * i + 2] - Y[3 * k + 2]) ** 2; if (l < far) { far = l; at = k; } } if (at >= 0) for (const i of ids) for (let r = 0; r < 3; r++) G[3 * i + r] = G[3 * at + r]; } }
		if (G.some((v) => Math.abs(v) > 1e-6)) shapes.snarl.parts[part.name] = done(Y, part.I, G, weld(Y));
	}
	return { shapes, why };
}
