# 3D Pokedex Lab

Double-click `Launch 3D Pokedex.vbs` to open the app in its own Windows UI window.

The launcher starts the local Node server when needed, then opens Chrome or Edge in app mode at `http://127.0.0.1:5173/`. If no app-capable browser is found, it falls back to the default browser.

Image-backed local artwork is loaded from `assets/pokemon-art/manifest.json` first. If an entry is not in that manifest, 3D model files are loaded from `models/` when listed in `models/manifest.json`. Without either one, the viewer shows a procedural 3D type/stat sculpture.

Pokemon `0001` through `1025` use local image-backed 3D standees from `assets/pokemon-art/`. Refresh or extend that private local artwork cache with:

```powershell
node scripts/sync-pokemon-art.mjs --next
node scripts/sync-pokemon-art.mjs --start=11 --end=20
node scripts/sync-pokemon-art.mjs --all-remaining
node scripts/sync-pokemon-art.mjs --resume
```

Add `--dry-run` to preview the selected batch without downloading, or `--force` to redownload entries that already have valid local PNG files.
