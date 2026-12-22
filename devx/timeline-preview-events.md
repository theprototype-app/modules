---
number: null
title: "Timeline events while scrubbing or exporting, for a module"
status: open
gap: "`api.timeline.previewEvents()`"
blocks: "`build-effects` started by On Sequence Event in an exported video"
workaround: "yes: animate a value into the node's Progress input"
filed: "2026-12-22"
---

**Found in:** `modules/build-effects`. A build that starts on a Timeline event (On Sequence Event) runs in
a game, but not while the playhead is dragged and not in an exported video: the export poses the
Timeline frame by frame, and a preview fires no graph events on purpose.

**What breaks:** the module cannot learn that a playhead is posing the scene, where it stands, or which
events lie behind it, so the exported video shows the finished object.

**Ask:** `api.timeline.previewEvents()`: `null` when no playhead poses the scene, else
`{id, name, events: [{name, ago}]}`, the sequence shown and every event before the playhead with the
seconds since it. About twenty lines in the sequence player, read only. An effect drawn as a function of
`ago` is then exact on every exported frame.

**Meanwhile:** the module asks for exactly that call when it exists. Without it the Progress input does the
job: a Timeline track moves a helper object, a Distance node measures it, and that number is the progress.
