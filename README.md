# Iron Undertow

A browser stealth game inspired by early-2000s overhead infiltration games. Board the cargo ship *Corvina Star* in a storm, photograph the machine in her hold, and get out. Characters, story and names are original.

## Run it

It is a static site with no build step, but it needs a web server because browsers block modules opened straight from disk:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser with WebGL 2. It loads three.js and its fonts from public CDNs, so it needs an internet connection.

## Files

| Path | What it holds |
|---|---|
| `js/game.js` | Main loop, player, cameras, mission, menus |
| `js/guard.js` | Guard sight, hearing, radio calls, combat, searching |
| `js/level.js` | The three ship areas, collision, pathfinding |
| `js/core.js` | Materials, asset loading, character rig |
| `js/fx.js` | Lights, rain, sea, particles, footprints |
| `js/audio.js` | Synthesised sound and music |
| `js/hud.js` | On-screen display and radar |
| `m/` | 3D models, packed as base64 JSON |
| `data/`, `tex/` | Animation clips and textures |

## Credits

- Props and textures: [Poly Haven](https://polyhaven.com), CC0
- Animations: [Quaternius Universal Animation Library](https://quaternius.com), CC0
- Soldier model: Adobe Mixamo, taken from the [three.js examples](https://github.com/mrdoob/three.js). Not CC0; Adobe's terms apply.
- Rendering: [three.js](https://threejs.org), MIT
