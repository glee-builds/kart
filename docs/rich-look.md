# The rich look test

An opt-in test: karts, drivers and savanna scenery drawn from models made in Blender, to see whether they look better than the code-made ones and what they cost in load time and frame rate.

## Turn it on

Add `?look=rich` to the address (`...?look=rich`, or `&look=rich` after other parameters). Without it nothing changes: no extra file is fetched and the game draws as before. It is not remembered; the next visit without the parameter is classic again.

The models load in the background, so the game can be played at once. Until they arrive, or if they cannot be fetched, the classic look is used (with a warning in the browser console). The first race after they arrive shows a short note.

## What is covered

- Savanna Loop only, and the menu backdrop when it shows that track. Other tracks stay classic.
- Karts and drivers: all eight racers. Three kart shapes have models (Leaf Buggy, Log Racer, Safari Jeep). As a test shortcut the other shapes are drawn with one of those: Banana Boat, Shell Racer and Seed Pod use the leaf; Coconut Cruiser and Drum Roller use the log; Ice Sled uses the jeep. Racing numbers are not changed. The table is `RICH_BODY` in `src/render/rich.js`.
- Scenery: acacias, baobabs, rocks, termite mounds, bushes and grass tufts. Everything stands where it does in the classic look.

Not covered: the road, fences, stands, crowd, animals, items, effects, sky and the pictures in the kart picker.

One difference in how rich karts are drawn: each front wheel steers about its own centre (the classic pair turns about the middle of the kart, which would swing the wheels out from under the mudguards). That is one more draw call per kart.

## Files

- `src/render/rich.js`: loads the files and turns them into the geometry the game uses.
- `rich/models/`: `karts.glb`, `drivers.glb`, `savanna.glb`.
- `rich/vendor/`: the glTF loader from three.js. See `rich/LICENSES.md`.
- `tools/blender/`: the scripts that make the models.

## Rebuild the models

With Blender as a Python module:

```
pip install bpy
python tools/blender/karts.py
python tools/blender/drivers.py
python tools/blender/scenery.py
```

Each script writes its `.glb` into `rich/models/`. `blender -b -P tools/blender/karts.py` also works.

## Model conventions

- Metres. Blender is Z up; the export turns that into the game's Y up: game (x, y, z) = Blender (x, z, -y). The front of a kart or driver faces Blender -Y.
- One vertex colour layer, "Col", with shading baked in. No textures.
- Material names: `fixed` (colour as made), `paint` (multiplied by the racer's team colour), `accent` (multiplied by the racer's pale colour). Paint and accent parts are made near white.
- Karts, for each shape: `body_<shape>`, `wheel_<shape>_fl|fr|rl|rr` (origin at the wheel centre, axle along X, centre height equal to the radius), empties `seat_<shape>` and `exhaust_<shape>`.
- Drivers, for each racer: `torso_<id>` (origin at the hips) and `head_<id>` (origin at the neck pivot). The driver is drawn 1.2 times its made size.
- Scenery: `acacia`, `baobab`, `rock_a`, `rock_b`, `mound`, `bush`, `tuft`, each with its origin on the ground.

`tests/render-rich.test.js` checks the names and materials in the files.

## Measure the cost

```
node tools/rich-measure.mjs out.json
```

It races classic and rich for 12 seconds each in a portrait phone window and prints extra download, load time, draw calls, triangles and frame times. The quality level is pinned to high for both. A headless browser draws in software, so its frame times only compare the two looks with each other.

## Known limits

- The files are not in the offline list, so the first use needs a network. The service worker may keep a copy of what it has fetched, but offline play with the rich look is not promised.
- A home screen install starts without the parameter, so it shows the classic look.
- Three kart shapes, Savanna Loop only.
- The quality governor thins rich scenery the same way as classic, but does not swap in simpler models.
- Not tried on a real phone.
