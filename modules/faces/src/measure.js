// What a few clicks on a head tell: where the eyeballs are, how big the head is, which way it looks, where the mouth is cut.
// Pure maths on plain arrays, no three and no api, so node can test it. A point is [x, y, z]; a mesh is {P, I}: positions and triangle indices.
export const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
export const nrm = (a) => { const l = len(a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** the head the face was drawn on: where its marks are */
export const DRAWN = { eye: [0.422, 0.485], corner: [0.415, 0.4320], lip: [0.502, 0.414], nose: [0.530, 0.444], R: 0.0093 };

/** least squares ball through points: centre + radius */
export function ball(P) {
	const n = P.length, c = [0, 1, 2].map((r) => P.reduce((a, p) => a + p[r], 0) / n);
	const M = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
	for (const p of P) { const d = sub(p, c), row = [2 * d[0], 2 * d[1], 2 * d[2], 1], y = dot(d, d); for (let i = 0; i < 4; i++) { for (let k = 0; k < 4; k++) M[i][k] += row[i] * row[k]; M[i][4] += row[i] * y; } }
	for (let i = 0; i < 4; i++) { let b = i; for (let k = i + 1; k < 4; k++) if (Math.abs(M[k][i]) > Math.abs(M[b][i])) b = k; [M[i], M[b]] = [M[b], M[i]]; if (Math.abs(M[i][i]) < 1e-18) return null; for (let k = 0; k < 4; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let q = i; q < 5; q++) M[k][q] -= f * M[i][q]; } }
	const s = M.map((r, i) => r[4] / r[i]), R = Math.sqrt(Math.max(0, s[3] + s[0] ** 2 + s[1] ** 2 + s[2] ** 2));
	const at = [c[0] + s[0], c[1] + s[1], c[2] + s[2]], off = Math.sqrt(P.reduce((a, p) => a + (len(sub(p, at)) - R) ** 2, 0) / n) / R;
	return { at, R, off };
}

/** loose pieces of a mesh, points at the same place joined; -> list of point lists */
export function pieces(P, I) {
	const n = P.length / 3, g = Int32Array.from({ length: n }, (_, i) => i), f = (i) => { while (g[i] !== i) i = g[i] = g[g[i]]; return i; };
	const at = new Map(); for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((r) => Math.round(P[3 * i + r] * 1e6)).join(); at.has(k) ? (g[f(i)] = f(at.get(k))) : at.set(k, i); }
	for (let t = 0; t < I.length; t += 3) { g[f(I[t])] = f(I[t + 1]); g[f(I[t + 1])] = f(I[t + 2]); }
	const o = new Map(); for (let i = 0; i < n; i++) { const r = f(i); (o.get(r) ?? o.set(r, []).get(r)).push(i); } return [...o.values()];
}

/**
 * The eyeball under a click: the loose round piece nearest to it.
 * meshes = [{ P, I }]; `mesh` in the answer = the one it is in; null when there is no ball there (a painted eye).
 */
/** size = how far the eyes are apart, or the nose from them: a ball is no wider than that */
export function eyeball(meshes, click, size) {
	const least = (L, f) => L.reduce((a, p) => Math.min(a, f(p)), Infinity); // a loop: a big piece has more points than a call takes arguments
	let best = null;
	for (const m of meshes) for (const ids of pieces(m.P, m.I)) {
		if (ids.length < 24) continue; const pts = ids.map((i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]]);
		const lo = [0, 1, 2].map((r) => least(pts, (p) => p[r])), hi = [0, 1, 2].map((r) => -least(pts, (p) => -p[r])); if (len(sub(hi, lo)) > size * 1.75) continue;
		const b = ball(pts); if (!b || b.off > 0.12 || b.R * 2 > size) continue; // a lid is round too: it has a hole under the click, and is a small cap of a ball where an eyeball is half of one or more
		if (least(pts, (p) => len(sub(p, click))) > b.R * 0.5 || len([0, 1, 2].map((r) => pts.reduce((a, p) => a + p[r], 0) / pts.length - b.at[r])) > b.R * 0.68) continue;
		const d = Math.abs(len(sub(click, b.at)) - b.R); if (d < b.R * 0.6 && (!best || d < best.d)) best = { ...b, d, n: ids.length, mesh: m };
	}
	return best;
}

/**
 * The cut mouth: the open edge of the skin (a loop of edges with a triangle on one side only) nearest to the click on the lip.
 * The eye holes are loops too, but further off. -> [[x,y,z]]; [] when the skin has no cut there.
 */
export function mouthLine(P, I, lip, far) {
	const n = P.length / 3, id = new Map(), w = new Int32Array(n), first = []; for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((r) => Math.round(P[3 * i + r] * 1e6)).join(); if (!id.has(k)) { id.set(k, id.size); first.push(i); } w[i] = id.get(k); }
	const E = new Map(), m = id.size; for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const u = Math.min(w[I[t + a]], w[I[t + b]]), v = Math.max(w[I[t + a]], w[I[t + b]]); if (u !== v) E.set(u * m + v, (E.get(u * m + v) ?? 0) + 1); }
	const g = new Map(), f = (i) => { while (g.get(i) !== i) { const up = g.get(g.get(i)); g.set(i, up); i = up; } return i; }; for (const [k, c] of E) if (c === 1) { const u = Math.floor(k / m), v = k % m; for (const q of [u, v]) if (!g.has(q)) g.set(q, q); g.set(f(u), f(v)); }
	const L = new Map(); for (const i of g.keys()) { const r = f(i), p = [0, 1, 2].map((q) => P[3 * first[i] + q]); (L.get(r) ?? L.set(r, []).get(r)).push(p); }
	let best = null; for (const l of L.values()) { if (l.length < 12) continue; const d = l.reduce((a, p) => Math.min(a, len(sub(p, lip))), Infinity); if (d < far && (!best || d < best.d)) best = { d, l }; } return best?.l ?? [];
}

/** the head's own axes from the marks: x = forward (level through eyes and nose), y = up, z = to one side */
export function axes({ eyes, nose }) {
	const mid = eyes[0].map((v, r) => (v + eyes[1][r]) / 2), up0 = [0, 1, 0]; let z = nrm(sub(eyes[1], eyes[0])); z = nrm(sub(z, up0.map((v) => v * dot(z, up0))));
	let x = nrm(cross(up0, z)); if (dot(x, sub(nose, mid)) < 0) { x = x.map((v) => -v); z = z.map((v) => -v); } return { x, y: up0, z, mid };
}

/** the turn + size that lays this head's marks on the drawn head's (seen from the side, best fit) -> { to(p), dir(v), back(p), backDir(v), s } */
export function layOn(m) {
	const a = axes(m), f = (p) => { const d = sub(p, a.mid); return [dot(d, a.x), dot(d, a.y), dot(d, a.z)]; };
	const pairs = [[f(m.balls ? m.balls[0].at.map((v, r) => (v + m.balls[1].at[r]) / 2) : a.mid), DRAWN.eye, 2], [f(m.corner), DRAWN.corner, 1], [f(m.lip), DRAWN.lip, 2], [f(m.nose), DRAWN.nose, 1]];
	const W = pairs.reduce((s, p) => s + p[2], 0), c = [0, 1].map((r) => pairs.reduce((s, p) => s + p[2] * p[0][r], 0) / W), d = [0, 1].map((r) => pairs.reduce((s, p) => s + p[2] * p[1][r], 0) / W);
	let re = 0, im = 0, q = 0; for (const [p, t, w] of pairs) { const x = p[0] - c[0], y = p[1] - c[1], u = t[0] - d[0], v = t[1] - d[1]; re += w * (x * u + y * v); im += w * (x * v - y * u); q += w * (x * x + y * y); }
	re /= q; im /= q; const s = Math.hypot(re, im); // turn + size as one complex number
	const dir = (v) => { const p = [dot(v, a.x), dot(v, a.y), dot(v, a.z)]; return [re * p[0] - im * p[1], im * p[0] + re * p[1], s * p[2]]; };
	const backDir = (v) => { const x = (re * v[0] + im * v[1]) / (s * s), y = (-im * v[0] + re * v[1]) / (s * s), z = v[2] / s; return [0, 1, 2].map((r) => a.x[r] * x + a.y[r] * y + a.z[r] * z); };
	const o = [d[0] - (re * c[0] - im * c[1]), d[1] - (im * c[0] + re * c[1]), 0], to = (p) => dir(sub(p, a.mid)).map((v, r) => v + o[r]), back = (p) => backDir(sub(p, o)).map((v, r) => v + a.mid[r]);
	return { to, dir, back, backDir, s, turn: Math.atan2(im, re), miss: pairs.map(([p, t]) => Math.hypot(re * p[0] - im * p[1] + o[0] - t[0], im * p[0] + re * p[1] + o[1] - t[1])) };
}

/** the mouth line as two curves in the drawn space: SEAM = height by x, line = half the outline seen from above (z falling to 0) */
export function curves(M, step = 0.006) {
	if (M.length > 5000) return { SEAM: [], line: [] }; // no mouth is cut that fine
	const front = Math.max(...M.map((p) => p[0])), back = Math.min(...M.map((p) => p[0])), mean = (L, r) => L.reduce((a, p) => a + Math.abs(p[r]), 0) / L.length;
	if (!((front - back) / step < 200)) return { SEAM: [], line: [] }; // ten times the drawn mouth, or not a number
	const SEAM = []; for (let x = back; x <= front + 1e-9; x += step) { const L = M.filter((p) => Math.abs(p[0] - x) < step * 0.75); if (L.length) SEAM.push([x, L.reduce((a, p) => a + p[1], 0) / L.length]); }
	// by angle round a point well behind the front, so the front of the arc is one value per step too
	const o = front - 0.045, bins = new Map(); for (const p of M) { const a = p[0] < o ? null : Math.round(Math.atan2(Math.abs(p[2]), p[0] - o) / 0.12); const k = a === null ? 'x' + Math.round((o - p[0]) / step) : 'a' + a; (bins.get(k) ?? bins.set(k, []).get(k)).push(p); }
	const line = [...bins.values()].map((L) => [L.reduce((a, p) => a + p[0], 0) / L.length, mean(L, 2)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
	const ang = (q) => (q[0] < o ? 100 + (o - q[0]) : Math.atan2(q[1], q[0] - o)); line.sort((a, b) => ang(b) - ang(a)); line[line.length - 1] = [front, 0]; return { SEAM, line };
}

/** a blink needs less: both eyes and the nose tip. The size comes from the eyeballs, the turn from eye to nose. Same answer as layOn */
export function layOnEyes(m) {
	const a = axes({ eyes: m.balls.map((b) => b.at), nose: m.nose }), f = (p) => { const d = sub(p, a.mid); return [dot(d, a.x), dot(d, a.y), dot(d, a.z)]; };
	const n = f(m.nose), s = (2 * DRAWN.R) / (m.balls[0].R + m.balls[1].R);
	const t = Math.atan2(DRAWN.nose[1] - DRAWN.eye[1], DRAWN.nose[0] - DRAWN.eye[0]) - Math.atan2(n[1], n[0]), re = s * Math.cos(t), im = s * Math.sin(t), o = [...DRAWN.eye, 0];
	const dir = (v) => { const p = [dot(v, a.x), dot(v, a.y), dot(v, a.z)]; return [re * p[0] - im * p[1], im * p[0] + re * p[1], s * p[2]]; };
	const backDir = (v) => { const x = (re * v[0] + im * v[1]) / (s * s), y = (-im * v[0] + re * v[1]) / (s * s), z = v[2] / s; return [0, 1, 2].map((r) => a.x[r] * x + a.y[r] * y + a.z[r] * z); };
	return { to: (p) => dir(sub(p, a.mid)).map((v, r) => v + o[r]), dir, back: (p) => backDir(sub(p, o)).map((v, r) => v + a.mid[r]), backDir, s, turn: t };
}
