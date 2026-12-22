---
number: null
title: "The moment a wired event fired, for a module node"
status: open
gap: "`ctx.fired(handle)` in a node row's `run` / `eval`, and an `at` for `api.fireNodeTrigger`"
blocks: "nothing; `build-effects` works around it"
workaround: "yes: walk `api.flow.edges()` and ask `api.flow.triggerStamp(source)`; a pulse without a stamp is caught on its rising edge"
filed: "2026-12-22"
---

**Found in:** `modules/build-effects`. A node that plays something over time needs to know WHEN the
event on its input fired, the same moment on every device and for someone who joins later.

**What breaks:** `ctx.trigger` is the node's OWN log entry. For a wired input a module has to walk the
edges and read `api.flow.triggerStamp(source)`. That works for clicks, keys, timers and Delay, but
the outputs of a Script or behaviour (their log entries are kept per output) and the later steps of a
Sequence have no moment a module can read. The module then starts on the rising edge of the pulse: right
for everyone present to within a frame or two, and it has to send joiners the moment itself.
The other direction has the same hole: an effect that ends knows its exact end, but
`api.fireNodeTrigger(..., {replicate: false})` stamps "now", so each device logs a slightly
different moment.

**Ask:** `ctx.fired(handle)` returning `{stamp, age} | null` for a declared event input (core already
works this out for its own nodes), and an optional `at` (seconds, the trigger clock) in
`api.fireNodeTrigger`'s third argument.

**Meanwhile:** the module uses `ctx.fired` and passes `at` when they exist and works without them.
