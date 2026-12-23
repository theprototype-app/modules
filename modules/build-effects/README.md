# Build effects

One node, **Build effect**, that makes an object or a whole group build itself in front of you, or come
apart: when a player clicks it, when a door unlocks, when a level is revealed, or in a video.

## Try it

1. Select an object.
2. Right-click it and choose **Build effect** (or open **Modules**, **Build effects** on the module's card), then
   press **Add to the selected object**.
3. Press **Play** in the window, or drag the bar next to it to look at any moment. Both are for you alone. For
   everyone: click the object in Interact or Play.

By hand: add the node (Effects ▸ Build effect), wire any event into **Trigger** and the node into an
**Object Selector**.

## Settings

The window has them all. The node shows the main ones, its Properties the others. Each one appears only when it
does something for the style you chose. An older node looks as it always did: everything new starts switched off.

<!-- table from src/recipe.js: node modules/build-effects/test/table.mjs --write -->
| Setting | Name in a recipe | Takes | Default | What it does |
|---|---|---|---|---|
| style | `style` | voxels, pieces, hologram | voxels | What it is built from: small cubes, its own parts, or see-through blocks. |
| direction | `direction` | build, break apart | build | Build it, or the exact same backwards. |
| motion | `motion` | fly in, rain down, rise, swirl, layers, pile, grow | fly in | How cubes or parts reach their place. |
| motion higher up | `motionTop` | same, fly in, rain down, rise, swirl, layers, pile, grow | same | Another motion for the upper part, so the bottom can swirl while the top flies in. same: one motion for all. |
| change height | `changeAt` | 0 to 1 | 0.5 | Where the second motion begins: 0 is the bottom of the object, 1 the top. |
| soft change | `changeSoft` | 0 to 1 | 0.4 | How gradually one motion turns into the other. 0 is a hard line. |
| order | `order` | bottom up, top down, from the middle, left to right, random, all at once | bottom up | What comes first. |
| seed | `seed` | 0 to 1000000 | 1 | Another number, another shuffle. |
| hidden until built | `hideFirst` | on, off | off | In Play the object is not shown until the trigger fires. |
| seconds | `seconds` | 0.1 to 60 s | 3 | How long the whole effect takes. |
| easing | `easing` | soft landing, smooth, snap, bounce, even | soft landing | How each one slows down or springs. |
| overlap | `overlap` | 0 to 1 | 0 | How many move at the same time: low is one by one, 1 is all together, 0 lets the effect choose. |
| uneven start | `uneven` | 0 to 1 | 0.08 | How ragged the front of the build is. The layers motion keeps it straight. |
| take over | `takeover` | 0.1 to 3 s | 0.35 | How long the real object takes to come through the cubes at the end. |
| take over style | `takeoverStyle` | shrink, sink in | shrink | shrink: cubes get smaller on the real object. sink in: they slide straight into it, so no cracks open. |
| take over direction | `leaveOrder` | same, bottom up, top down, from the middle, left to right, random, all at once | same | Where the real object comes through first. same: in the order it was built. |
| take over wave | `leaveWave` | 0 to 0.9 | 0.3 | 0: the real object comes through everywhere at once. Higher: one part after another, as a wave. Give it time with take over. |
| breath | `breath` | 0 to 1 | 0 | The object breathes once: its cubes swell outwards as the wave passes, then sink into the real surface. 0 is off, 1 is deep. |
| breath length | `breathLength` | 0.2 to 0.9 | 0.6 | How much of the wave is breath and how much is sinking in. High is a slow breath and a quick change. |
| cube size | `size` | 0.01 to 5 m | 0.12 | Edge of a cube. With a size mix it is the smallest cube; the larger ones are 2, 3 and 4 times as big. |
| size mix | `mix` | 0 to 1 | 0 | 0: all cubes the same. 1: large ones fill flat areas, small ones keep edges and details. |
| most cubes | `cubes` | 50 to 6000 | 2000 | The limit for one object. With too many cubes for it they grow until they fit. |
| size in flight | `flying` | 0.2 to 1.5 | 0.94 | Size on the way, 1 is the size they land with. |
| colour | `colour` | own colours, grey to colour | own colours | Cubes in the colours of the object, or grey first. |
| colour moment | `colourMoment` | when it lands, wave after the build | when it lands | Each cube as it locks, or the whole thing stands grey and colour spreads over it. |
| darkest grey | `greyFrom` | a colour | #6b6b6b | Cubes start between this and the lightest grey. Any colour works. |
| lightest grey | `greyTo` | a colour | #9c9c9c | The other end of the greys. |
| colour fade | `fade` | 0 to 5 s | 0.4 | How long one cube takes from grey to its colour, inside the seconds. |
| wave time | `waveTime` | 0.05 to 0.8 | 0.35 | The share of the seconds kept for the colour wave. |
| wave order | `waveOrder` | bottom up, top down, from the middle, left to right, random, all at once | bottom up | Where the colour starts. |
| block colour | `blockColour` | a colour | #3aa0ff | The see-through outline blocks. |
| fill colour | `fillColour` | a colour | #9fdcff | What rises inside the blocks. |
| distance | `distance` | 0 to 5 | 1 | How far away they start. 1 is about the size of the object. |
| tumble | `turn` | 0 to 5 | 1 | How much each one turns on its way. 0 is not at all. |
| swirl turns | `swirlTurns` | -5 to 5 | 0.5 | Turns around the object, about. Below 0 is the other way round. |
| curve | `curve` | -3 to 3 | 1 | How bent the flight is. 0 is straight, below 0 bends the other way. |
| jump height | `jump` | 0 to 4 | 1 | How high they jump from the pile. |
| landing kick | `kick` | 0 to 1 | 0 | Each one swells for a moment just before it locks. |
| use own code | `useCode` | on, off | off | The code below moves the cubes. If it fails or is too slow, the motion above runs and a line says why. |
| code | `code` | a text | empty | Runs per cube. In: x y z (metres, y up) size r g b random order index count progress seconds. Out: out.x .y .z .rx .ry .rz .scale .r .g .b. Has Math, mix clamp smooth ease hash. Example: const k = ease(progress); out.y = y+(1-k)*6; |
<!-- end of table -->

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

## Cubes of many sizes

**size mix** joins small cubes into larger ones, 2, 3 and 4 times as long. Large ones go where the surface is flat
and of one colour, small ones stay at edges, round shapes and details. A larger cube only ever takes the place of
cubes that belong to the object, so nothing overlaps, nothing is left open and nothing sticks out of a thin wall;
there it becomes a flat tile. **cube size** is then the smallest cube, so make it smaller than you would without
a mix. The cube limit counts what is drawn: with a mix the same limit gives finer detail.

## Grey first

With **grey to colour** the cubes start in the greys between the two you pick. **when it lands**: each cube takes
its colour as it locks. **wave after the build**: the whole thing stands grey, then colour spreads over it. Both
fit inside the seconds. The colour is complete before the real object takes over, and breaking apart shows the
same backwards.

## A breath before it becomes real

With **sink in**, **take over wave** lets the real object come through part by part, **take over direction** says
from where. **breath** makes the cubes swell outwards as the wave passes and then sink in, so the object breathes
once and is real behind the breath. **breath length** is how much of the wave is breath. Give it one to two
seconds of **take over**. Breaking apart shows the same backwards.

## Own code

**use own code** lets a small text decide where every cube is. It runs once per cube and moment:

```js
const k = ease(clamp(progress * 2 - order));
out.y = y + (1 - k) * 6;
```

It gets `x y z` (the cube's place in metres, from the middle of the object's bottom, y up), `size`, `r g b` (0 to 1),
`random` (its own number, 0 to 1), `order` (its turn, 0 to 1), `index`, `count`, `progress` (0 to 1) and `seconds`.
**uneven start** is not in `order`: add a little `random` for a ragged front. It sets any of `out.x y z`, `out.rx ry rz` (radians), `out.scale` and `out.r g b`. It can use `Math` and `mix`, `clamp`,
`smooth`, `ease`, `hash`. The window has three examples with comments to start from.

- It runs in the app's sandbox: only numbers in and out, no page, no network, no storage, no scene, no clock and no
  chance. Everybody sees the same.
- In the last part of the way every cube goes home by itself, so the real object always takes over cleanly.
- If the code is wrong or too slow, the set motion runs instead and a line says why. On a slow device that can happen
  to one person only. Fewer cubes help.
- When the code sets colours, **grey to colour** waits. With reduced motion the code does not run.
- It needs a version of the app that has the sandbox for modules.

## Two motions in one

**motion higher up** gives the upper part a motion of its own: the bottom can swirl while the top flies in.
**change height** is where the second one begins, **soft change** how gradually. The preset **Swirl and fly** does it.

## When the real object takes over

**take over style** decides how the cubes leave. **shrink**: they get smaller on the real object. **sink in**: every
cube slides straight into it, so a wall drops evenly and no cracks open, and cubes on a slope get as light as the
slope on the way. Where a wall is too thin to slide into, a cube gets thinner instead, so nothing comes out of the
back. The presets with grey or mixed sizes use it, with **take over** at 0.6 s.

## Presets and recipes

The window has ready presets and saves your own by name on your device. **Recipe as text** copies the whole
effect as JSON, to send to somebody or to keep. Paste one and press **Use this text**: a recipe with a mistake is
refused with the reason, and nothing changes. What you leave out takes its default.

```json
{ "recipe": "build-effects", "version": 1, "motion": "swirl", "seconds": 6, "mix": 0.8, "colour": "grey to colour" }
```

Copying the node works too: it carries its settings and saves with the scene.

## For an assistant

`describe_node_types {types: ["buildeffect"]}` lists every setting with its limits. A wrong value is refused with the
reason, and nothing is written.

Look at a moment (0 is the start, 1 the finished object):

1. `create_flow_nodes {graph: "scene", nodes: [{ref: "p", type: "number", data: {value: 0.5}}], edges: [{from: "p", to: "<the Build effect's id>", toHandle: "progress"}]}`
2. `screenshot`. For another moment change the number: `update_flow_nodes {graph: "scene", updates: [{id: "<id of p>", data: {value: 0.8}}]}`.
3. `update_flow_nodes {graph: "scene", remove: ["<id of p>"]}`. Its wire goes with it and Trigger counts again. Everyone
   sees the held moment until then.

Read the recipe and change one part:

1. `list_scene {flow: "scene"}` prints the node with the settings that differ from their defaults.
2. `update_flow_nodes {graph: "scene", updates: [{id: "<the Build effect's id>", data: {seconds: 5}}]}` writes only what it
   names.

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
- With reduced motion switched on nothing flies: cubes fade in where they belong, parts appear in order. The change
  from grey to colour stays, it is a slow fade.
- A size mix needs a grid of at most 4 million cells; a longer or larger object keeps cubes of one size.

## For developers

`npm run build:build-effects`, `npm run test:build-effects`, `npm run pack -- build-effects`, then
`npm test -- build-effects` for the browser flight.

`src/recipe.js` holds the one table of settings. The node's rows, the window, the table above, both checks and what
an assistant reads come from it. After a change run `node modules/build-effects/test/table.mjs --write`.
`test/frames-1.0.0.json` holds frames of version 1.0.0; the test compares every motion with them.

The real object is left out by `src/stage.js`: `scene.onBeforeRender` takes it out for one render call and
`scene.onAfterRender` gives it back. Setting `visible = false` in the node's `run` would be simpler and wrong:
an undo snapshot, a copy or a bake reads the live object and would store it hidden.

Every device works the picture out by itself from the settings, the seed and the moment in the trigger log.
MIT, no third-party code.
