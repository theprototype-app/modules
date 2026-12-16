# Sculpt part

A flow node that builds a solid part from a short recipe and places it in the scene.

```
box | bevel 0.05 | shell 0.02
cyl 0.3 1 | cut sphere 0.35
torus | rotate 90 0 0
p = box(1, 2, 0.2) | bevel(all, 0.02)
```

- **Shapes:** box, sphere, cyl, cone, torus, icosphere (sizes optional: `box 2 1 0.5`).
- **Steps** after `|`: bevel, shell, cut, union, intersect, move, rotate, scale, subsurf.
  A step can take a shape: `cut sphere 0.35`.
- **Sculta code:** anything with `(` is passed to sculta as it is (sculta is Z-up; the placed part is Y-up).

**Live.** The recipe is the part. Every peer that has this module builds the part itself from
the recipe (sculta compiled to WebAssembly, in a Web Worker), so only the recipe travels between
peers and saves with the scene. Each number in a shorthand recipe is a slider in the node's
Properties panel: dragging previews on your screen (the newest value wins, older builds are
dropped), and letting go sends the new recipe to everyone as one undo step. A change replaces
the part in place. A bad recipe keeps the last good part and shows sculta's own hint ("did you
mean 'box'?") on the node and in a toast; a build over 15 s is stopped. A recipe written as
sculta code has no sliders (edit its text).

**Bake.** Turn on "Bake to a mesh" (or set `bake: true`): one peer places the part with
`api.placeModel` as an ordinary mesh that every peer sees, with or without this module, and the
node stops rebuilding it. Undo the bake and the live part comes back.

A peer without this module sees no live part until it is baked.

The assistant can add the node, change its recipe and bake it with the ordinary flow tools
(`create_flow_nodes`, `update_flow_nodes`).

## Licence

This module is licensed **GPL-3.0-or-later** (see `LICENSE` in this folder), because it bundles
[sculta](https://github.com/wrong-nebula/sculta) (npm `sculta-3d` 0.4.7, GPL-3.0-or-later). The rest
of this repository stays MIT. The app's core does not include sculta: it only loads this module's
files when a person installs it.

Build: `npm run build:parametric-modelling`. Tests: `npm run test:parametric-modelling`.
