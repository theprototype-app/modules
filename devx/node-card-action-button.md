---
number: null
title: "A button on a module node's card"
status: open
gap: "a control `kind: 'action'` for a node row"
blocks: "`build-effects`: open its window, play a preview from the node"
workaround: "yes: a note on the card, and `api.registerObjectAction` on the object"
filed: "2026-12-22"
---

**Found in:** `modules/build-effects`. The node has 30 settings. The card shows the main ones and the module's
window the rest, but nothing on the card can open that window. A control row can be a slider, a list, a switch, a
colour or text, never a button, and a card of its own (`component`) has to be compiled with the app.

**Ask:** `{ key: 'open', kind: 'action', label: 'Open', icon: 'settings', run: (nodeId) => ... }` in `def.controls`,
drawn as a button on the card and in Properties, honouring `showIf`. It writes no node data and is left out of what
assistants may set.

**Meanwhile:** the row's `note` says where the window is, and the object menu has a row that opens it.
