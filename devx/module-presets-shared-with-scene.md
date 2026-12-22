---
number: null
title: "Presets of a module that travel between scenes and people"
status: open
gap: "`api.presets` (kept with the person's account or library, readable in every scene)"
blocks: "`build-effects`: your own presets on another device, and for the people you build with"
workaround: "partly: copy the recipe as text, or copy the node"
filed: "2026-12-22"
---

**Found in:** `modules/build-effects`. People save effects by name. `api.storage` keeps them on one device, for one
browser. `api.registerStateSync` shares state, but only in the running session and it is not saved with the scene.
So a preset cannot be saved with the scene, seen by the others in it, or found again on a second device.

**What is missing, exactly:**

1. `api.presets.list(kind)`, `save(kind, name, json)`, `remove(kind, name)`: small JSON values (say 8 KB each, 100 per
   module) kept in the person's Explorer or account, the same in every scene and on every device they sign in on.
2. `api.sceneData.get(key)` / `set(key, json)`: a module's own small, replicated, undoable value that is written into
   the scene file, for presets that belong to a scene.
3. A place to hand one over: a preset as an Explorer item that can be sent, and read back through the module's
   own check (`validate(json)` returns the reasons, shown to the person).

**Meanwhile:** "Recipe as text" in the window copies a whole effect; pasted text goes through a strict check.
