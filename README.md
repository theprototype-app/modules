# theprototype-app/modules

Optional/community modules for [theprototype.app](https://theprototype.app) — one
monorepo, one module per folder under `modules/`, each versioned independently of
app releases via its `manifest.json`. Core modules that ship in the app bundle
live in the main repo (`theprototype-app/core`, `src/modules/`); this repo is for
everything installable through **Modules ▸ Install** (zip upload or URL).

**Writing one?** [AUTHORING.md](AUTHORING.md) is the single entry point — the
rules, the API digest and the testing recipe. Known SDK gaps are tracked in
[DEVX-REQUESTS.md](DEVX-REQUESTS.md) — one file each under [devx/](devx/README.md).

```bash
npm install
npm run new -- my-module "My Module"   # scaffold from modules/_template
npm run pack -- my-module              # -> my-module.zip, ready to install
```

## Modules

| Module | What it does |
|---|---|
| [_template](modules/_template/) | The starting point: a working clickable beacon demonstrating primitives, click handling, replication and late-joiner state in ~120 commented lines. |
| [door-keypad](modules/door-keypad/) | A combination-lock keypad that opens an actuated door. Code entry checked locally, unlock replicated as one timestamp (the door animation is deterministic from it), late joiners arrive at the right door state. Desktop clicks and the VR trigger, one handler. |
| [sabers](modules/sabers/) | Hand-held glowing blades: a tool posed per frame from the pointer hand in VR and the mouse ray on desktop, with hit sparks and attachment state shared with peers. |
| [fps-player](modules/fps-player/) | Walk mode: mouse look, camera-relative WASD with sprint/jump/crouch, ground and wall raycasts, input claims that pause the editor's own WASD, one undo entry per ride. True first person where the app offers it (probed via `api.possessModes`), third-person chase otherwise. |
| [tutorial-room](modules/tutorial-room/) | An in-scene onboarding room built from one menu button: signs teaching select/move/gizmo, connect/invite, flow basics and VR entry, plus clickable demo interactables. Asset-free (primitives + canvas text). |
| [flow-toolkit](modules/flow-toolkit/) | Reference for flow v2: code-editable nodes shipped as `provides.nodes` rows whose `run` is text (Wobble + Breathe) that pair with per-object flows and embedded Object Flow nodes. |
| [football](modules/football/) | VR football on the knock: a floating ball, two team gates, last-touch attribution read from `api.onHit` on every peer, duel / teams / free-for-all / practice modes, per-player goals / touches / own goals in `peerVars` rows and a match log saved with the scene — every rule a flow node, the physics the template's data. The Football game in the scenes feed installs it. Needs core ≥ 1.13 (`api.onHit`, `api.hitLog`). |
| [build-effects](modules/build-effects/) | **Build effect** node: an object or group builds itself out of cubes (one size or many, in its own colours or grey first), its own parts or a hologram, or comes apart, on a trigger. Seven motions, six orders, one draw call for the cubes, a window with a time bar, presets and recipes as text, own code per cube in the app's sandbox, the same picture for everyone and for late joiners. The object itself never changes: it is left out of the picture inside the render call only. |
| [captions](modules/captions/) | Speech to captions on this device: Moonshine (English) runs in the browser for the Timeline's auto-captions and for live captions, so no audio leaves it. Downloads about 40 MB once. |
| [collectible](modules/collectible/) | ONE node where core needed a seven-node recipe: click or walk into an object and it hides, counts and respawns. Shared or per-player scoring (the per-player half is `fireNodeTrigger(…, {replicate:false})` — the pulse never leaves the collector), a counting checkpoint that never hides, a manager toolbox that builds the graph as one undo entry, and a count node that also reads legacy chains. Needs the R3a game SDK seams (`api.game` / `api.peerVars` / `api.flow`). |
| [health](modules/health/) | Hit points for objects and players. An object's hp is DERIVED from core Counters fed by `damage`/`heal` pulses (one trigger-log entry per pulse, the count riding the DEVX #18 handshake, so two peers and a late joiner read ONE number with no authority); a player's own hp rides their own `peerVars` row with regen derived from the clock. Sources: a wired event, click, touch, a zone, the knock feed (speed-scaled); death hides or respawns; a manager toolbox; HUD actions. Needs the R3a game seams. |
| [waves](modules/waves/) | 2.0 (30b): a VR wave shooter — a gun in hand (Blaster / Scatter / Beam), an ability on the grip (Shield / Slow-mo / Pulse), five levels of grunts, runners and tanks, the crystal breached, a menu reachable in VR. Wave survival composed on `health`: pre-placed enemies with health chains, the wave derived from their hit counters (each wave heals them back with local pulses), enemies walking spawn point → goal on the synced clock, `over` → the game shell, kills on each player's own row, the run log in `gameState.vars`. A late joiner lands on the same wave. Needs `health`. |
| [navigation](modules/navigation/) | Enemies that walk (core roadmap 61). A navmesh baked in a worker (recast-navigation-js 0.43.1, MIT, WASM) from the static colliders + terrain, moving solids as temporary obstacles, a debounced rebake on edit; Move To / Chase / Patrol (reads a 78 Path object, so editing the path changes the patrol) / Flee / Wander nodes on a crowd; a guard that SEES (cone + range + walls) and HEARS (louder reaches further), alerts, chases, attacks, gives up and walks back; an honest "unreachable" (stops at the closest point, says off mesh / blocked / too far); a navmesh overlay and an NPC debug view (never in exports); device caps. One peer steps the crowd (the lowest-id peer in Play) and every peer eases between its snapshots. Right-click an object, Make this an enemy (the same recipe as `game_setup {npc}`). Only scenes with navigation nodes download the recast half. Needs core 61-nav seams (`api.colliderGeometry`, `api.paths`, `api.players`, `api.registerObjectAction`, `api.registerViewToggle`, `api.flow.removeNodes`). |
| [untangle](modules/untangle/) | The 190 test-flight GAME: drag the dots until no edges cross. Procedural guaranteed-solvable puzzles (seed-deterministic — determinism IS the netcode), desktop+VR drag via `api.pointerRay()`, replicated moves, lockstep win/level advance, generative WebAudio pad + SFX. Needs app ≥ the `api.pointerRay` SDK (core PR #37). |
| [parametric-modelling](modules/parametric-modelling/) | **Add ▸ Parametric part**: a real scene object built from a recipe (`box 1 0.5 1 \| bevel 0.05 3`, or sculta code) by [sculta](https://github.com/wrong-nebula/sculta) (sculta-3d 0.4.7, WASM) in a Web Worker. Inspector ▸ Model shows one card per recipe step (sliders, move, switch off, remove, add) and viewport drag handles for the shape's size; Edit recipe opens it in Code. The peer that edits builds the mesh; peers without the module see it as a normal mesh. **Licence: GPL-3.0-or-later** (this folder only; sculta-3d is GPL, this module is GPL, core does not include it). Step cards and handles need core 2.5 (`api.registerObjectControls`). |
| [faces](modules/faces/) | **Make a face** in the Inspector: a blink and a snarl for the model you selected, from a few clicks on its head. The points it has are moved, so there are no new teeth. |
| [mesh-booleans](modules/mesh-booleans/) | **Mesh booleans**: Union, Subtract and Intersect that always give a closed, clean mesh, from [Manifold](https://github.com/elalish/manifold) compiled to WebAssembly (Apache-2.0). The app asks to load it the first time you run a boolean; its built-in boolean stays as the fallback. |
| [smart-unwrap](modules/smart-unwrap/) | **Smart (xatlas)** in the UV editor's Unwrap menu: automatic seams, flattened charts and an overlap-free packed atlas from [xatlas](https://github.com/jpcy/xatlas) compiled to WebAssembly. The 177 kB `.wasm` ships inside the zip and loads through `api.assetUrl` on the first unwrap — no network, no CSP change. Charts come out unmirrored; peers without the module still receive the unwrapped mesh. Needs core ≥ 1.3 (`api.registerUnwrapBackend`). |

## Module format

A module is a folder with:

- `manifest.json` — `{ id, name, version, format, description, entry, files }`
  (`entry` defaults to `module.js`)
- `module.js` — **self-contained** (no `import` statements; everything comes from
  the `api` argument): `export default { id, name, version, description, register(api) }`

Full contract: [AUTHORING.md](AUTHORING.md) §2–§3 and the docs site's
[module-package](https://docs.theprototype.app/module-package/) page. The `api`
surface is documented in the core repo's `MODULES.md` and on the docs site's
[module-sdk](https://docs.theprototype.app/module-sdk/) page.

## Build a zip to install

`npm run pack -- <id>` writes `<id>.zip` with `manifest.json` at the zip **root**
(what the manager expects) and refuses a module with a top-level `import`:

```bash
npm run pack -- door-keypad     # one
npm run pack -- --all           # every module
```

Do **not** use `Compress-Archive` on the folder — it nests the directory inside
the zip and the manager rejects it with "zip has no manifest.json at its root".

Then in the app: burger menu ▸ **Modules ▸ User ▸ Install from zip** (or serve
the folder and install by URL).

## Installing does NOT install for your peers

Each peer installs modules themselves. What actually crosses the wire is:

- the `{id, version}` **list** of loaded modules, exchanged on connect — a
  mismatch (missing module, or a different version) raises a toast on both sides
  and nothing else;
- your module's own `api.send()` messages, and its `registerStateSync` state for
  late joiners.

The module's **code and assets never travel**. A peer without the module simply
drops its messages, and only sees whatever plain scene objects it created
through `/create`. Share the zip (or a URL) with the people you session with.

## Testing

Every module ships a Playwright test-flight that installs the real zip through
the real manager and drives the app — see [tests/README.md](tests/README.md).

```bash
npx playwright install chromium                    # once
npm run pack -- --all
APP_URL=https://localhost:5188/ npm test
```

## Testing the flow-toolkit example (batch H demo)

1. Install the zip, create a Box.
2. Select the Box → Flow editor shows "Box has no flow yet" → **Create flow**.
3. Add **Wobble (toolkit)** from the palette's Custom section — the Box wobbles
   (no Object Selector needed inside an object flow).
4. Open the def in the **Node Designer** and edit the formula — your edit sticks.
5. Add a **Flow Input** named `amount` (number) wired into a **Breathe** node's
   `amount`, then right-click the Box → **Add flow to Scene graph** — the Scene
   graph gets an Object Flow node whose `amount` socket drives the breathing.

## Versioning / compatibility

- Bump a module's `manifest.json` version per change; the app toasts on version
  mismatches between peers.
- When the main repo's module SDK changes shape, this repo's modules are updated
  in the same sitting (see the maintenance contract in the cloud repo's
  MAINTAINING.md — same principle: the `api` surface is the API).

## Licence

MIT, see [`LICENSE`](LICENSE).

The MIT License covers the code, not the names "theprototype" and "theprototype.app" or the logo and app
icons; see [TRADEMARKS.md](https://github.com/theprototype-app/core/blob/main/TRADEMARKS.md) in the core
repository.
