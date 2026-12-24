# Faces

A blink and a snarl for the model you selected, from a few clicks on its head.

1. Select the model, then **Make a face…** in the Inspector.
2. Click on one eye, the other eye and the tip of the nose. That is enough for a blink.
3. For a snarl, go on: the corner of the mouth, then the upper lip in front.
4. **Make the blink** writes the shapes into the model. It is one undo step, and everyone in the session gets it.
5. Move a slider to try a face on your own screen, or keep it for everyone.

## What it can and cannot do

- On your own model you get a blink, and a snarl **without teeth**: the points it has are moved, new ones such as teeth and gums cannot be added.
- A blink needs round eyeballs with skin round them. A painted eye cannot blink.
- A snarl needs a mouth that is cut open and a jaw bone.
- The model stays under 12 MB. A VRM character keeps its own expressions.

`npm run build:faces` bundles `src/`, `npm run test:faces` runs the maths without the app.
