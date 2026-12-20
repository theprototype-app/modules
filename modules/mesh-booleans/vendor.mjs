// vendor.mjs: refresh the vendored manifold-3d build inside this module.
//
//   mkdir /tmp/mf && cd /tmp/mf && npm pack manifold-3d@4.0.0 --ignore-scripts && tar xzf *.tgz
//   node modules/mesh-booleans/vendor.mjs /tmp/mf/package
//
// manifold-3d ships the emscripten glue (manifold.js, one ES module) beside the binary
// (manifold.wasm). A module entry must be self-contained, so this script, WITHOUT running
// anything from the package (it is read as text and bytes):
//
//   assets/manifold.wasm        the binary, copied
//   THIRD_PARTY_LICENSES.txt    the package's LICENSE under a short header
//   module.js                   the glue spliced between the VENDORED markers with one edit:
//                               the trailing `export default Module;` is removed
//
// Pinned: manifold-3d 4.0.0, npm tarball sha256
// 156cb8f8e693d1b13bf3702618cd17ba0e3779133584d1160d4b3295ef4bfa65. A new version means a new
// module version.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = process.argv[2];
if (!source) {
	console.error('usage: node vendor.mjs <manifold-3d package dir>');
	process.exit(1);
}
const pkg = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
if (pkg.name !== 'manifold-3d') throw new Error('not the manifold-3d package: ' + pkg.name);

const TAIL = 'export default Module;';
let glue = fs.readFileSync(path.join(source, 'manifold.js'), 'utf8').trimEnd();
if (!glue.endsWith(TAIL)) throw new Error('the glue no longer ends with `' + TAIL + '`: read it before vendoring');
glue = glue.slice(0, -TAIL.length).trimEnd();
if (/^\s*(import|export)\s/m.test(glue)) throw new Error('the glue has another static import / export: read it before vendoring');
if (!glue.startsWith('async function Module(')) throw new Error('the glue no longer starts with `async function Module(`');

const BEGIN = '// ---- BEGIN VENDORED manifold-3d glue';
const END = '// ---- END VENDORED manifold-3d glue ----';
const modulePath = path.join(HERE, 'module.js');
const text = fs.readFileSync(modulePath, 'utf8');
const b = text.indexOf(BEGIN);
const e = text.indexOf(END);
if (b < 0 || e < b) throw new Error('VENDORED markers not found in module.js');
const beginLineEnd = text.indexOf('\n', b);
const head = text.slice(0, beginLineEnd + 1);
fs.writeFileSync(modulePath, head + '// manifold-3d ' + pkg.version + ' (Apache-2.0)\n' + glue + '\n' + text.slice(e));

fs.mkdirSync(path.join(HERE, 'assets'), { recursive: true });
fs.copyFileSync(path.join(source, 'manifold.wasm'), path.join(HERE, 'assets', 'manifold.wasm'));
fs.writeFileSync(
	path.join(HERE, 'THIRD_PARTY_LICENSES.txt'),
	'mesh-booleans bundles Manifold (https://github.com/elalish/manifold), as the npm package\n' +
		'manifold-3d ' + pkg.version + ': assets/manifold.wasm and the loader inside module.js.\n' +
		'Manifold is licensed under the Apache License, Version 2.0:\n\n' +
		fs.readFileSync(path.join(source, 'LICENSE'), 'utf8')
);
console.log('vendored manifold-3d ' + pkg.version + ': glue ' + glue.length + ' chars, wasm ' + fs.statSync(path.join(HERE, 'assets', 'manifold.wasm')).size + ' bytes');
