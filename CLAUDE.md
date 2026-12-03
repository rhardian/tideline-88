# AGENTS.md

## Overview

TIDELINE 88 is an entry for the make.fun bounty `best-racing-game-20261202-2000`: a browser arcade
racer written as plain ES modules on a 2D canvas, with no build step and no runtime dependency.
Node 22.18+ (or 26.x) is needed only to serve the game and to run the hand-in program; the game
itself runs in desktop Chrome straight from `game/index.html`.

## Commands

```sh
# serve game/ locally (development only)
node serve.ts                 # http://localhost:8080
node serve.ts --port 8099     # when 8080 is taken

# build the hand-in output and the dossier
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

# syntax-check every module (there is no test framework)
for f in game/src/*.js; do node --check "$f"; done

# screenshot a staged scene (headless Chromium via Playwright)
python3 tools/shoot.py "game/index.html?shot=play&seed=7" out.png
```

## Conventions

- No build step, no bundler, no framework. If it cannot run from a static file, it does not ship.
- One module, one job: `config` is data, `road` is geometry, `world` is rules, `render` is paint,
  `hud` is the DOM, `shots` is screenshot staging, `main` is the loop.
- Numbers that a designer would tune live in `config.js`, never inline in a loop.
- Everything drawn comes from the fixed 1280x720 logical frame and is scaled once per draw:

```js
scale = Math.min(canvas.width / W, canvas.height / H);
ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
```

## Boundaries

- **NEVER** let a module load anything from the network: no CDN, no remote font, no `http(s):` in a
  `src`, `href`, import specifier or `fetch`.
- **NEVER** edit `vendor/makefun-game.ts` or `main.ts`'s dossier caps; the gate re-builds the
  dossier with the kit's own copy and compares it byte for byte.
- **NEVER** commit `out/`, `.makefun/claim-code.txt`, or any wallet or API credential.
- **ALWAYS** keep `game/index.html` under 1 MiB and `game/` under 993 files and 48 MiB.

## Dependencies

None at runtime. Development uses Node 22.18+ (type-stripped `serve.ts`) and Playwright's Chromium
for screenshots. The kit supplies `vendor/makefun-game.ts` and `main.ts`.

## Config

No environment variables at runtime. The hand-in program reads one:

- `MAKEFUN_OUTPUT_DIR` — output directory, `/output` inside the grader, `out` locally.

## Error Handling

The simulation clamps rather than throws: speed is clamped to the car's ceiling, lateral offset to
the shoulder, and the fixed-step accumulator drops a frame longer than 0.25 s instead of replaying
it. `main.ts` catches `DossierError` and prints every refusal with the cap it broke, then exits 1.

## Troubleshooting

- **Blank canvas** — open the page from a server, not `file://`; ES modules need an origin.
- **Screenshots never settle** — `?shot=` scenes set `window.__shotReady` after three frames; wait
  for that flag, not for `networkidle`.
- **Car sits in the wrong place on the road** — `project()` divides by camera z, so a segment with a
  negative camera z is skipped on purpose; check the lap wrap before the projection.
- **Hand-in fails on dossier size** — four screenshots at 1280x800 as JPEG q88 keep it near 80 KiB
  each; PNG of the same frame can exceed the 256 KiB per-file cap.