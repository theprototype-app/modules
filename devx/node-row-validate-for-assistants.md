---
number: null
title: "Values an assistant sets on a module node are not checked against the row"
status: answered
gap: "number ranges, colours and unknown names in create/update_flow_nodes; a `def.validate(patch)` hook"
blocks: "`build-effects`: an assistant that writes a recipe gets no reason for a wrong value"
workaround: "answered in core: `hardMin` / `hardMax`, `dataDocs` objects, `def.validate(patch, data)`"
filed: "2026-12-22"
---

**Found in:** `modules/build-effects`. `describe_node_types` already passes a module row's type, options, `min`,
`max`, default and `doc` on. On the way back only a choice outside its options and a switch that is no boolean are
refused with a reason. A number out of range, text in place of a number, a colour that is none and a name the node
does not have are taken or dropped without a word, so the assistant believes it worked.

**Ask:** (1) refuse a number that is none and one outside a row's hard range, a colour that is not `#rrggbb`; (2) name
the keys that were dropped; (3) an optional `def.validate(patch, data)` on a module row that returns the reasons, asked
before anything is written; (4) `hardMin` / `hardMax` on a range row, since `min` / `max` are only the slider's ends.

**Answered:** core checks numbers, colours, choices and switches, names unknown settings, and asks
`def.validate(patch, data)` before it writes (MODULES.md, "Settings an assistant can fill"). `build-effects` uses all of
it. An older app ignores the new fields: it reads name, type and default of a setting described by an object.
