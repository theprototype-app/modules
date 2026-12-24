// node modules/faces/test/run.mjs: the face maths on a small made-up head, without the app
import { makeFace, blinkWeights } from '../src/shapes.js';
let bad = 0, good = 0; const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); ok ? good++ : bad++; };
import { nrm, cross, sheet, join, R, EYES, head } from './head.mjs';
/** how wide the slit is in the middle of each lid pair, in eyeball radii */
const gap = (h, D, k, D2, k2 = 0) => { const p = (i) => [0, 1, 2].map((r) => h.skin.P[3 * i + r] + (D ? D[3 * i + r] * k : 0) + (D2 ? D2[3 * i + r] * k2 : 0)), n = 25 * 17; return Math.max(...[0, 1].map((e) => { const a = p(2 * e * n + 12 * 17), b = p((2 * e + 1) * n + 12 * 17); return a[1] - b[1]; })); };
/** the deepest any skin point sits inside an eyeball, in radii */
const deep = (h, D, k, D2, k2 = 0) => { let m = 0; for (let i = 0; i < h.skin.P.length; i += 3) for (const c of EYES) m = Math.max(m, 1 - Math.hypot(...[0, 1, 2].map((r) => h.skin.P[i + r] + D[i + r] * k + (D2 ? D2[i + r] * k2 : 0) - c[r])) / R); return m; };

const A = head(), f = makeFace(A), B = f.shapes.blink?.skin, H = f.shapes.blinkMid?.skin;
check(!!B && !!H && !f.shapes.snarl, 'three clicks give a blink and no snarl');
check(/not ready yet/.test(f.why.snarl) && !f.why.blink, 'and say that a snarl is not ready');
check(gap(A) > R * 1.0, 'premise: the slit is open: ' + (gap(A) / R).toFixed(2) + ' R');
check(gap(A, B.D, 1) < R * 0.12, 'shut, the lids meet: ' + (gap(A, B.D, 1) / R).toFixed(2) + ' R');
const w = blinkWeights(0.5), mid = gap(A, B.D, w.blink, H.D, w.blinkMid) / gap(A);
check(mid > 0.2 && mid < 0.8, 'half way it is half open: ' + mid.toFixed(2));
check(deep(A, B.D, 1) < 0.02 && deep(A, B.D, w.blink, H.D, w.blinkMid) < 0.03, 'no skin inside the eyeball, shut or half way');
check(B.D.length === A.skin.P.length && B.N.length === A.skin.N.length && [...B.D, ...B.N, ...H.D, ...H.N].every(Number.isFinite), 'a move and a normal for every point, all finite');
check(JSON.stringify(blinkWeights(0)) === '{"blink":0,"blinkMid":0}' && blinkWeights(1).blinkMid === 0, 'open and shut need no bend');
// the same head ten times as big, turned round and somewhere else gives the same faces
const c = Math.cos(2.1), s = Math.sin(2.1), rot = (v) => [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]], B2 = makeFace(head({ move: (p) => rot(p).map((v, r) => v * 10 + [3, 1, -2][r]), turn: rot })).shapes.blink.skin;
let worst = 0; for (let i = 0; i < B.D.length; i += 3) { const v = rot([B.D[i], B.D[i + 1], B.D[i + 2]]); for (let r = 0; r < 3; r++) worst = Math.max(worst, Math.abs(B2.D[i + r] / 10 - v[r])); } check(worst < R * 0.04, /* the eye is measured on a map with steps of 0.026 R */ 'bigger, turned and moved: the same blink, off by ' + (worst / R).toFixed(4) + ' R');
// what it says no to
const no = (h, k = 'blink') => makeFace(h).why[k] ?? '';
check(/round eyeball/.test(no({ ...A, parts: [] })), 'a painted eye is refused');
const rough = head(), few = join(EYES.map((c) => sheet((x, y) => { const a = x * 2 * Math.PI, e = (y - 0.5) * Math.PI, d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]; return [c.map((v, r) => v + d[r] * R), d]; }, 6, 4))); check(!!makeFace({ ...rough, parts: [{ name: 'Eyes', ...few }] }).shapes.blink, 'a coarse eyeball is still an eyeball');
const front = join(EYES.map((c) => sheet((x, y) => { const w = nrm([0.5, 0, Math.sign(c[2])]), u = nrm(cross([0, 1, 0], w)), v = cross(w, u), a = x * 2 * Math.PI, e = y * Math.PI / 2, d = [0, 1, 2].map((r) => Math.cos(e) * w[r] + Math.sin(e) * (Math.cos(a) * u[r] + Math.sin(a) * v[r])); return [c.map((q, r) => q + d[r] * R), d]; }, 16, 8))); check(!!makeFace({ ...rough, parts: [{ name: 'Eyes', ...front }] }).shapes.blink, 'so is one that has only its front half');
check(/same eye/.test(no({ ...A, clicks: { ...A.clicks, eyes: [A.clicks.eyes[0], A.clicks.eyes[0]] } })), 'both clicks on one eye are refused');
const five = { ...A.clicks, corner: [0.02, -0.07, 0.03], lip: [0.12, -0.08, 0] }, F = makeFace({ ...head({ jaw: true }), clicks: five }); check(/not cut open/.test(F.why.snarl) && !!F.shapes.blink, 'a closed mouth gives no snarl, the blink stays');
{ const s = makeFace({ ...A, clicks: { ...A.clicks, nose: [0.03, -0.012, 0] } }); check(!!s.shapes.blink || !/round eyeball/.test(s.why.blink), 'a flat face, the nose close to the eyes: its eyeballs are found ' + (s.why.blink ?? '')); }
// the same head as a model in a scene: rigged, lying in its file (z up), its head bone turned by a pose, the eyes hanging on that bone
const THREE = await import('three'), { faceRows, restSpace, spotUnder, meshesOf } = await import('../src/model.js');
function scene(pose) {
	const root = new THREE.Group(), up = new THREE.Matrix4().makeRotationX(Math.PI / 2), lie = head({ move: (p) => new THREE.Vector3(...p).applyMatrix4(up).toArray(), turn: (v) => new THREE.Vector3(...v).applyMatrix4(up).toArray() });
	const geo = ({ P, N, I }) => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)).setAttribute('normal', new THREE.BufferAttribute(N.slice(), 3)).setIndex(Array.from(I));
	const arm = new THREE.Group(); arm.rotation.x = -Math.PI / 2; const hips = new THREE.Bone(), skull = new THREE.Bone(); hips.name = 'Hips'; skull.name = 'Head'; skull.position.set(-0.05, 0, 0); hips.add(skull); arm.add(hips); root.add(arm);
	const g = geo(lie.skin), n = g.attributes.position.count; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n).fill([1, 0, 0, 0]).flat(), 4)).setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n).fill([1, 0, 0, 0]).flat(), 4));
	const coat = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); coat.name = 'Coat'; arm.add(coat); hips.updateMatrixWorld(true);
	const inv = (b) => { const m = new THREE.Matrix4(); for (let o = b; o && o !== arm; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); } return m.invert(); }; coat.bind(new THREE.Skeleton([hips, skull], [inv(hips), inv(skull)]), new THREE.Matrix4());
	const ball = new THREE.Mesh(geo(lie.parts[0]).translate(0.05, 0, 0), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); ball.name = 'Eyes'; skull.add(ball);
	if (pose) { skull.rotation.set(0.3, 0.5, -0.2); root.position.set(4, 1, 2); root.rotation.y = 1.2; root.scale.setScalar(3); } root.updateMatrixWorld(true); return { root, coat, ball, lie };
}
const S0 = scene(false), S1 = scene(true), R0 = faceRows(THREE, S0.root, A.clicks), R1 = faceRows(THREE, S1.root, A.clicks);
check(R0.made.join() === 'blink' && R0.rows.length === 1 && R0.rows[0].mesh === 'Coat' && R0.rows[0].shapes.map((q) => q.name).join() === 'blink,blinkMid', 'a rigged model gives rows for its skin');
const off = (P, Q) => { let m = 0; for (let i = 0; i < P.length; i++) m = Math.max(m, Math.abs(P[i] - Q[i])); return m; };
check(off(R0.rows[0].shapes[0].position, R1.rows[0].shapes[0].position) < 1e-5 && off(R0.rows[0].shapes[0].normal, R1.rows[0].shapes[0].normal) < 1e-3, 'posed, moved and bigger in the scene: the same rows');
const lay = new THREE.Matrix4().makeRotationX(Math.PI / 2), want = new Float32Array(B.D.length); for (let i = 0; i < want.length; i += 3) new THREE.Vector3().fromArray(B.D, i).applyMatrix4(lay).toArray(want, i); check(off(want, R0.rows[0].shapes[0].position) < 1e-5, 'and the moves lie the way the file lies');
// a click on the posed model lands on the same spot as at rest
const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100), eye = S1.ball.localToWorld(new THREE.Vector3(...new THREE.Vector3(...A.clicks.eyes[1]).applyMatrix4(lay).toArray()).add(new THREE.Vector3(0.05, 0, 0))), mid1 = S1.ball.localToWorld(new THREE.Vector3(...new THREE.Vector3(...EYES[1]).applyMatrix4(lay).toArray()).add(new THREE.Vector3(0.05, 0, 0)));
cam.position.copy(eye).add(eye.clone().sub(mid1).normalize().multiplyScalar(1)); cam.lookAt(eye); cam.updateMatrixWorld(true); const hit = spotUnder(THREE, S1.root, cam, [{ x: 0, y: 0 }]);
check(hit?.mesh === S1.ball && Math.hypot(...hit.at.map((v, r) => v - A.clicks.eyes[1][r])) < R * 0.1, 'a click on the posed eye is the spot at rest: ' + (hit ? (Math.hypot(...hit.at.map((v, r) => v - A.clicks.eyes[1][r])) / R).toFixed(3) + ' R off' : 'no hit'));
// a part that moved since it was first looked at: three keeps the old bounds, and a ray outside those finds nothing
{ const S = scene(false), look = () => { const P = S.coat.geometry.attributes.position, i = 200, p = S.coat.localToWorld(S.coat.getVertexPosition(i, new THREE.Vector3())), n = new THREE.Vector3().fromBufferAttribute(S.coat.geometry.attributes.normal, i).transformDirection(S.coat.matrixWorld); const c = new THREE.PerspectiveCamera(30, 1, 0.001, 100); c.position.copy(p).addScaledVector(n, 0.02); c.lookAt(p); c.updateMatrixWorld(true); return spotUnder(THREE, S.root, c, [{ x: 0, y: 0 }]); };
	const first = look(), bone = S.coat.skeleton.bones[1]; S.coat.computeBoundingSphere(); S.coat.computeBoundingBox(); bone.position.x += 3; S.root.updateMatrixWorld(true); const then = look(); check(first?.mesh === S.coat && then?.mesh === S.coat && Math.hypot(...then.at.map((v, r) => v - first.at[r])) < 1e-4, 'a head that moved since the last click is still hit, at the same spot'); }
// a rig a hundred times smaller than its file, the eyes beside the bones
const S2 = scene(false); S2.root.children[0].scale.setScalar(0.01); S2.root.children[0].add(S2.ball); S2.ball.geometry.translate(-0.05, 0, 0); S2.root.updateMatrixWorld(true); const R2 = faceRows(THREE, S2.root, A.clicks);
check(R2.made.join() === 'blink' && off(R0.rows[0].shapes[0].position, R2.rows[0].shapes[0].position) < 1e-5, 'a rig with a size of its own, the eyes on no bone: the same rows ' + (R2.why.blink ?? ''));
S1.coat.visible = false; check(meshesOf(S1.root).length === 1, 'hidden meshes are left alone');
// a cut mouth with a jaw: the snarl, through the front door; and heads made to keep the tab busy, one after the other, each in a process of its own with a time limit
const { spawn } = await import('node:child_process'), CASES = ['snarl', 'far point', 'long cut', 'many pieces', 'big piece', 'too many points', 'no place', 'stretched', 'no point', 'odd point', 'many parts', 'many bones', 'wide triangles', 'a pile', 'dense lids', 'biggest'];
const runs = []; for (const c of CASES) runs.push(await new Promise((ok) => { const p = spawn(process.execPath, [new URL('./limits.mjs', import.meta.url).pathname, c]); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); const t = setTimeout(() => { out += 'still busy after 10 s'; p.kill('SIGKILL'); }, 10000); p.on('exit', (code) => { clearTimeout(t); ok([c, code, out]); }); }));
for (const [c, code, out] of runs) check(code === 0, 'limits, ' + c + ': ' + out.trim().split('\n').at(-1).slice(0, 160));
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
