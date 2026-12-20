# Mesh booleans

Union, Subtract and Intersect that always give a closed, clean mesh. The engine is
[Manifold](https://github.com/elalish/manifold) compiled to WebAssembly (the `manifold-3d` build, Apache-2.0).

## What it does

The app's Boolean tool (object menu, Edit and add, Boolean; the AI's `edit_shape` boolean) has a built-in
engine that always works but can leave slivers or open seams on hard shapes. With this module loaded the
same tool uses Manifold instead: the result of two closed meshes is always a closed mesh.

Nothing else changes. Materials, textures, vertex colours, polygons, undo and what other people in the
session receive are the app's and work the same. An open mesh (one with holes) has no inside, so Manifold
declines it and the app's built-in engine answers, as before.

## Loading

The app asks to load this module the first time you run a boolean without it. It is an official module.
The download is about 0.7 MB, once.

## How it is built

- `module.js`: the loader from `manifold-3d` (between the VENDORED markers, do not edit) and about 100
  lines of our own that turn the app's triangle lists into a Manifold and back.
- `assets/manifold.wasm`: the binary, unchanged from the package.
- `vendor.mjs`: refreshes both from a `manifold-3d` package folder. The pinned version and the tarball
  hash are in its header.
- `test/run.mjs`: `npm run test:mesh-booleans`, pure node, the real wasm.

The wasm starts on the first boolean, not when the app opens. The module makes no network request.

## Licence

This module's own code: MIT, like the rest of this repo. Manifold: Apache-2.0, see
`THIRD_PARTY_LICENSES.txt`.
