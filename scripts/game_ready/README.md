# game_ready

Any OBJ in, a finished FiveM resource out. Nothing leaves a builder without going through this.

    npm ci
    node game_ready.mjs my_rims ../../out/my_rims --front=+y rim_a.obj rim_b.obj

What it does to every model:

1. Merges duplicate points and removes empty triangles.
2. Removes faces nobody can see, such as the bottom of a stone inside its setting.
3. Makes up to four detail levels. The aim is a shape error of about one screen pixel where a level takes over
   (1.2, 4 and 12 m). A level that would save too little is left out.
4. Keeps at least 70% of each material's surface, so small stones and thin hoops do not vanish.
5. Orders the triangles for the graphics card and packs the files small.
6. Writes `.ydr`, `.ytd` and `.ytyp`, loads each one back, and stops if anything differs.

A builder can also call `optimizeModel` directly and hand over its own levels. It must do that when stones and metal
are separate models: simplified apart, the metal covers the stones.

## Without any other program

`pipeline.mjs` does the same from raw shapes and writes the `.ydr` itself, in plain JavaScript (`ydr.mjs`): no CodeWalker, no .NET.
It works in small steps, so a running game server can do it between frames. On top of the list above it

- holds a triangle budget for each kind of item and refuses what cannot be brought near it, with a plain message,
- makes a light solid shape (at most 256 triangles, with its search tree) for things that stand in the world,
- shrinks pictures to a power of two and compresses them, and turns equal materials into one.

    npm test                 # needs dotnet: CodeWalker opens every file and the numbers are compared
    npm run test:fast        # without dotnet

Not tried in the game itself yet.

Limits: static props only. Car wheels that bolt onto a vehicle (`.yft`), clothing and skinned models are not covered.
Pictures must be square PNGs with a power-of-two size.

Uses CodeWalker.Core, meshoptimizer, three.js, three-mesh-bvh and pngjs, fetched at build time.
