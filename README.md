# Azalea walkthrough

Run it on your own computer:

    cd webapp
    python3 -m http.server 8000

Then open http://localhost:8000 (it needs internet for three.js).

After changing the Blender model:

1. `blender -b Azalea_TypeA3_Mirrored.blend -P webapp/build/export_webapp.py` writes `webapp/raw` (needs `build/rooms.json`).
2. In `webapp`: `python3 build/pack_light.py raw`, then copy `raw/scene.bin` and `raw/scene.json` into `data/`.

If walls move, also update `build/rooms.json` and `data/nav.json`.
