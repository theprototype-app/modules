# Faces

A blink for the model you selected, from three clicks on its head.

1. Select the model, then **Make a face…** in the Inspector or the right-click menu.
2. Click on one eye, the other eye and the tip of the nose. 
3. **Make the blink** writes the shapes into the model. It is one undo step, and everyone in the session gets it.
4. Move a slider to try a face on your own screen, or keep it for everyone.

A mark is a click without a drag, so the view turns as always between two marks. It works with a mouse, a pen or a finger, not yet in a headset.

## What it can and cannot do

- It adds a blink: the points your model has are moved, no new ones are added. A snarl is **not ready yet**.
- A blink needs round eyeballs with skin round them. A painted eye cannot blink.
- At most 200,000 points in one mesh and 400,000 in the model; the file stays under 12 MB. A VRM character keeps its own expressions.

`npm run build:faces` bundles `src/`, `npm run test:faces` runs the maths without the app.
