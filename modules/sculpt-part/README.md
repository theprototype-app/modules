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

One peer in the room runs the recipe (sculta compiled to WebAssembly, in a Web Worker) and hands
the `.glb` to the app with `api.placeModel`. The part is then an ordinary scene object: it is
shared with every peer (with or without this module), saved with the scene, and one undo step.
A bad recipe shows sculta's own hint ("did you mean 'box'?") on the node and in a toast; a build
over 15 s is stopped. A new recipe places a new part where the last one stood; the old part stays
(delete it by hand).

The assistant can add the node and set its recipe like any other node.

## Licence

This module is licensed **GPL-3.0-or-later** (see `LICENSE` in this folder), because it bundles
[sculta](https://github.com/wrong-nebula/sculta) (npm `sculta-3d` 0.4.7, GPL-3.0-or-later). The rest
of this repository stays MIT. The app's core does not include sculta: it only loads this module's
files when a person installs it.

Build: `npm run build:sculpt-part`. Tests: `npm run test:sculpt-part`.
