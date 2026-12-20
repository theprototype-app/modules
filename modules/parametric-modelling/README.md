# Parametric modelling

**Add ▸ Parametric part** places a real scene object made from a short recipe: select it, move it
with the gizmo, find it in the Objects tree and `list_scene`. The recipe lives on the object (it saves
with the scene); change it and the mesh rebuilds in place (same object, same position). Built on [Sculta](https://github.com/wrong-nebula/sculta), an
independent pure-Rust alternative to headless Blender, compiled to WebAssembly and run in a Web Worker.

## Recipes (Y-up, like the app)

A shape, then steps after `|`. Shapes sit centred on the object's origin.

| Shape | Numbers |
|---|---|
| `box` | width height depth (one number = a cube) |
| `sphere` | radius [segments] |
| `icosphere` | radius |
| `cyl` | radius height [segments] [axis x, y or z; default y = upright] |
| `cone` | bottom-radius top-radius height [segments] [axis] |
| `torus` | ring-radius tube-radius (lies flat) |
| `pipe` | outer-radius inner-radius height (upright tube) |

Any shape can take `at x y z` (where it sits) and `rot x y z` (degrees, applied x, then y, then z),
also inside a `cut` or `union`: `box | cut cyl 0.2 2 rot 90 0 0 at 0 0.25 0`.

| Step | Numbers |
|---|---|
| `bevel` | amount [segments] (2 or more = rounded) |
| `shell` | thickness |
| `inset` | amount |
| `cut`, `union` (`add`, `plus`), `intersect` | a shape |
| `move` | x y z |
| `rotate` | x y z degrees |
| `scale` | x [y z] |
| `mirror` | x, y or z |
| `array` | count step-x step-y step-z |
| `subsurf` | levels [`crease` keeps hard edges] |
| `unwrap` | (UVs for textures) |
| `decimate` | keep, 0 to 1 (fewer triangles) |
| `off` | before any step (`off bevel 0.05 2`): kept in the recipe, left out of the build |

Anything with `(` is passed to Sculta as its own script, which is **Z-up** (Sculta's axes).

**Limits** (every build, typed or loaded with a scene): at most 2000 characters and 32 steps, 256 segments
per shape, 16 bevel segments, 4 subsurf levels and 400 array copies in one recipe. A build that runs longer
than 15 seconds is stopped.

**Status** (the assistant's answer): triangles, `closed` or `NOT closed` (our own edge check on the mesh: every
edge shared by exactly two faces, no flat faces), size and world bounds. A bevel after a boolean
can leave flat (zero-area) faces, shown in the status: bevel the shape before the `union`.

## Templates

```
mug        cyl 0.4 0.9 48 | union torus 0.22 0.05 rot 90 0 0 at 0.45 0 0 | cut cyl 0.35 0.9 48 at 0 0.08 0
bolt       cyl 0.18 0.12 6 | bevel 0.01 | move 0 0.56 0 | union cyl 0.08 1 24
pipe       pipe 0.3 0.25 2 | rotate 0 0 90
frame      box 1 1.4 0.06 | cut box 0.8 1.2 0.2 | bevel 0.01 2
table leg  cone 0.05 0.035 0.72 24 | union box 0.14 0.06 0.14 at 0 0.33 0
blank box  box 1 1 1 | bevel 0.02 2
```

## The part

- **Add ▸ Parametric part ▸** Mug, Bolt, Pipe, Frame, Table leg or Blank box (also in the Add
  search box). Its bottom rests on the point you clicked; after that you move it, and a recipe
  change never moves it.
- **Inspector buttons** on the object: **Edit recipe** opens the recipe in the Code tab (Save
  applies it, one undo step, errors shown in place); **Unwrap UVs** adds `| unwrap`; **Simplify**
  adds `| decimate 0.5` (press again to halve it); **Export STEP / 3MF / STL** downloads the part;
  **Convert to mesh** makes it a normal editable mesh and keeps the recipe with the object;
  **Restore parametric** rebuilds a converted mesh from the kept recipe (mesh edits since the
  convert are replaced; Ctrl+Z brings them back).
- **Recipe steps** (Inspector ▸ Model, app 2.5 and later): one card per step with its sliders.
  Drag a slider and the part follows on your screen; let go and it is rebuilt for everyone (one undo
  step). Each card can move its step up or down, switch it off (`off` in the recipe) or remove it;
  **Add step** appends a bevel, subsurf, shell, inset, array, cut or union. A recipe written as Sculta
  code has no cards (edit it in Code).
- **Handles** (same section): dots on the part in the viewport for the shape's width, height, depth
  or radius; drag one, let go to apply, Esc puts it back. No handles while the shape is placed with
  `at` / `rot`, turned on its side, or moved by a later step.
- **Peers without this module** see the part as a normal mesh, always the latest one. The peer
  that edits the recipe builds the mesh; everyone receives it.

## Set part value (logic)

The one node. At play time it sets number N of a part's recipe (1 = the first number, in reading
order) to its `value` or the wired value: a lid that opens, a bar that grows. Every playing peer
rebuilds its own copy; Stop puts the saved mesh back. The saved recipe never changes. The play-time
mesh is drawn only on the peer that built it and is never sent or saved: a peer without the module
sees the saved part.

## The assistant

`create_part {recipe | template, name, position}` makes a part and answers its uuid and status
(triangles, closed, size, world bounds). `set_geometry {uuid, recipe}` rebuilds it in place;
`{uuid, parametric: "convert" | "restore"}` converts it or brings the recipe back. `list_scene`
shows each part's recipe. `what_can_you_do {recipe: "parametric-part"}` has the whole syntax.
Exports stay a person's click.

## Licence

This module is licensed **GPL-3.0-or-later** (see `LICENSE` in this folder), because it bundles
Sculta (npm `sculta-3d` 0.4.7, GPL-3.0-or-later). The rest of this repository stays MIT. The app's
core does not include Sculta: it only loads this module's files when a person installs it.

Build: `npm run build:parametric-modelling`. Tests: `npm run test:parametric-modelling`.
