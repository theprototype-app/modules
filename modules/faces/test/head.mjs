// a small made-up head: two eyeballs with lids, and if asked a mouth that is cut open
export const nrm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a surface from f(u, v), u and v from 0 to 1 */
export const sheet = (f, n, m) => { const P = [], N = [], I = []; for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) { const [p, q] = f(a / n, b / m); P.push(...p); N.push(...q); if (a && b) { const i = a * (m + 1) + b; I.push(i, i - 1, i - m - 1, i - 1, i - m - 2, i - m - 1); } } return { P, N, I }; };
export const join = (L) => { const o = { P: [], N: [], I: [] }; for (const s of L) { const k = o.P.length / 3; for (const v of s.P) o.P.push(v); for (const v of s.N) o.N.push(v); for (const i of s.I) o.I.push(i + k); } return { P: Float32Array.from(o.P), N: Float32Array.from(o.N), I: o.I }; };
export const R = 0.012, EYES = [[0, 0, -0.045], [0, 0, 0.045]], NOSE = [0.14, -0.053, 0];
/** two eyeballs, and round each a skin with an almond slit. `move` puts the whole head elsewhere */
export function head({ move = (p) => p, turn = (v) => v, jaw, fine = [24, 16] } = {}) {
	const at = (c, l, a, e) => { const w = nrm([0.5, 0, Math.sign(c[2])]), u = nrm(cross([0, 1, 0], w)), v = cross(w, u), d = [0, 1, 2].map((r) => Math.cos(e) * Math.cos(a) * w[r] + Math.cos(e) * Math.sin(a) * u[r] + Math.sin(e) * v[r]); return [move(c.map((x, r) => x + d[r] * l)), turn(d)]; };
	const lid = (c, s) => sheet((x, y) => { const a = (x - 0.5) * 2.4, open = 0.62 * Math.sqrt(Math.max(0, 1 - (a / 1.0) ** 2)), e = open + (1.35 - open) * y; return at(c, R * (1.1 + 0.5 * y), a, s * e); }, ...fine);
	const eyes = join(EYES.map((c) => sheet((x, y) => at(c, R, x * 2 * Math.PI, (y - 0.5) * Math.PI), 20, 14))), skin = join(EYES.flatMap((c) => [lid(c, 1), lid(c, -1)])); if (jaw) skin.jaw = new Float32Array(skin.P.length / 3).fill(1);
	return { skin, parts: [{ name: 'Eyes', ...eyes }], clicks: { eyes: EYES.map((c) => at(c, R, 0, 0)[0]), nose: move(NOSE) } };
}

/** two lips that meet along one line, each a closed ring (flat at the back) so that its other edge is no part of the cut; the lower one on the jaw: joined to the skin of a head() */
export function withMouth(h, fine = 80, deep = 8) {
	const lip = (s) => sheet((t, k) => { const a = 2 * Math.PI * (t === 1 ? 0 : t), x = -0.009 + 0.112 * Math.max(0, Math.sin(a)); return [[x, -0.068 - 0.024 * Math.max(0, Math.sin(a)) + s * (0.0002 + 0.03 * k), 0.035 * Math.cos(a)], nrm([Math.sin(a), 0, Math.cos(a)])]; }, fine, deep);
	const up = lip(1), low = lip(-1), skin = join([h.skin, up, low]), n = skin.P.length / 3; skin.jaw = new Float32Array(n).fill(1, n - low.P.length / 3);
	return { ...h, skin, clicks: { ...h.clicks, corner: [-0.009, -0.068, 0.035], lip: [0.103, -0.092, 0] }, low: n - low.P.length / 3, up: (h.skin.P.length) / 3 };
}
