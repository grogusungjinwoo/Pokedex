# Local 3D Models

Place licensed or original `.glb` files in this folder using four-digit National Dex IDs:

- `0001.glb`
- `0025.glb`
- `0448.glb`

The app attempts to load `/models/<dex-id>.glb`. When a file is unavailable, it renders a procedural type-and-stat sculpture instead of bundling copyrighted game assets.

After adding a model, list it in `manifest.json`:

```json
{
  "models": ["0448.glb"]
}
```
