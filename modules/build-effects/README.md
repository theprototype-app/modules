# Build effects

One node, **Build effect**, that makes an object or a whole group build itself in front of you, or come
apart: when a player clicks it, when a door unlocks, when a level is revealed, or in a video.

## Try it

1. Select an object.
2. Open **Modules**, choose **Build effects** on the module's card, press **Add to the selected object**.
3. Press **Play here** to see it, or click the object in Interact or Play.

By hand: add the node (Effects ▸ Build effect), wire any event into **Trigger** and the node into an
**Object Selector**.

## Settings

| Setting | What it does |
|---|---|
| style | **voxels**: small cubes in the object's own colours fly in, lock together, then the real object takes over. **pieces**: the object's own parts move into place one after another. **hologram**: see-through blue blocks fill up and leave the finished part |
| direction | **build**, or **break apart**: exactly the same, backwards |
| motion | **fly in** (from all around), **rain down**, **rise** (out of the ground), **swirl**, **layers** (one layer after another, each from another side), **pile** (it lies on the ground and jumps into place), **grow** (in place). The hologram has its own motion |
| order | **bottom up**, **top down**, **from the middle**, **left to right**, **random**, **all at once** |
| seconds | how long it takes, 0.1 to 60 (the slider goes from 0.5 to 20) |
| easing | **soft landing**, **smooth**, **snap** (a little too far and back), **bounce**, **even** |
| cube size | in metres. With too many cubes for the limit they grow until they fit |
| most cubes | the limit for one object |
| seed | another number, another shuffle |
| hidden until built | in Play the object is not shown until the trigger fires |

**Trigger** starts it. **Progress** (0 to 1) sets the moment by hand and takes over from Trigger when it
is wired. **Done** fires once at the end: count it, play a sound, start the next build.

When several Build effect nodes name one object, the newest trigger decides. So one node can build a bridge
and another can break it.

## What stays and what comes back

- After **build** you see the real object, as if nothing had happened.
- After **break apart** the object stays away until you leave Play, a new round starts, or another node builds
  it. Outside Play it comes back after a second, so you never lose sight of your work.
- It is a picture only. The object itself never changes: not in a save, not in undo, not for other people, and
  not for physics. **A broken wall still stops the player.** To open the way, wire Done to a node that moves
  the wall or switches its physics.

## Your own mixes

The window has ready mixes (Voxel storm, Brick by brick, Out of the rubble, Crumble, Drop in, Blueprint) and
saves your own by name. Mixes stay on your device. To pass one on, copy the node: it carries its settings, and
it saves with the scene.

## In an exported video

A video export poses the Timeline picture by picture, and graph events do not fire there. Drive **Progress**
instead:

1. Add a small helper object and a second one at the same place.
2. On the Timeline, move the helper 1 m away over the seconds the build should take.
3. Wire a **Distance** node between the two into **Progress**.

The same moment then always gives the same picture. (When the app lets modules see Timeline events, On Sequence
Event into Trigger will work in exports too; the module is ready for it.)

## Limits

- 6000 cubes for one object, 8000 for one node over all its objects, 1500 on a phone or headset. All cubes of
  an object are one draw call.
- 60,000 triangles are read per object; a denser one is read in even steps. Reading is spread over frames,
  about 3 ms each, ahead of time.
- 300 parts for pieces and hologram; past that, neighbours move together. 32 objects per node.
- Cubes take the material colour, vertex colours and the colour picture. A picture that cannot be read (from
  another site, or a compressed one) falls back to the material colour. A graph material falls back to its base colour.
- An animated character is read in the pose it has at that time.
- Lines, points and sprites have no surface: with voxels they simply appear half way.
- Far away, a group that the app draws as one simplified mesh shows that mesh while pieces move.
- With reduced motion switched on nothing flies: cubes fade in where they belong, parts appear in order.

## For developers

`npm run build:build-effects`, `npm run test:build-effects`, `npm run pack -- build-effects`, then
`npm test -- build-effects` for the browser flight.

The real object is left out by `src/stage.js`: `scene.onBeforeRender` takes it out for one render call and
`scene.onAfterRender` gives it back. Setting `visible = false` in the node's `run` would be simpler and wrong:
an undo snapshot, a copy or a bake reads the live object and would store it hidden.

Every device works the picture out by itself from the settings, the seed and the moment in the trigger log.
MIT, no third-party code.
