# HANDOFF — read this first

Everything a fresh session needs to resume this entry. Last updated: 2026-12-03 16:10 UTC — v2 submitted and scored, no further submissions planned.

## What this is

Entry for make.fun bounty `best-racing-game-20261202-2000` — "Make the best racing game".
Pot **$100**, 1st **$20**, 50 paid places. Deadline **2026-12-03 20:00 UTC** (24 h window, opened
2026-12-02 20:00 UTC). Judged by a pairwise AI judge on **screenshots + source outline**, ranked by
Bradley–Terry win rate. Blind rounds: no live rank; round 4 is the final at the deadline.

| Field | Value |
|---|---|
| Repo | `https://github.com/rhardian/tideline-88` (public, owner = account's GitHub login) |
| Local | `~/projects/racing-game-01` |
| Kit | `/tmp/racing-kit/best-racing-game-20261202-2000-kit` — re-download: `curl -sSL "https://make.fun/c/best-racing-game-20261202-2000/kit" \| tar xz -C /tmp` |
| Submission v1 | `01a23c83-6cfa-7748-b618-70b9e33ae65c`, commit `9e6db45`, all gates pass |
| Submission v2 (final, Force_Last) | `01a23c88-621e-7637-a1a3-480ab385932b`, commit `a6068a5`, all gates pass, stage `scored`, round 2 |
| Claim code | `.makefun/claim-code.txt` (gitignored — never commit it) |
| Wallet | `9Y8MVqdirwLdZoFcJomciribM3tzsukLLDKwNVDQteM7`, keypair `/tmp/makefun-wallet.json` |
| API key | `~/.makefun/credentials` (expires 2026-12-19) |
| Quota | 6/day here, `can_submit: true`, `blind_round_slot.available: true` |

## The gate (what actually decides validity)

Four scored checks, all must pass; the judge ranks only after that:

- `game_files` — `game/` plain files only, ≤993 entries, ≤48 MiB, `index.html` ≤1 MiB
- `references` — every `src`/`href`/import is a `data:` URI or a path inside `game/`; **no network**
- `screenshots` — 3–4 PNG/JPEG, each ≤256 KiB, long side ≤1280, short side ≥480
- `dossier_matches` — `dossier.json` must equal what the gate's own `buildDossier` produces

Transcript gates that bit once already: `thinking_reproduces` **failed while `main.ts` was the kit's
starter byte-for-byte** ("the entrypoint must hold lines it wrote"). Fix was rewriting `main.ts` as
our own program. Current: 98.9% authored, entrypoint 45 authored lines, `thinking_revised` 5 + 3 edits.

## The entry

Pseudo-3D racer on canvas 2D, no engine, no assets, no build step.

- `game/src/config.js` — 4 circuits (Saltpan Sweep, Dike Run, Kelp Bridge, Redline Pass), 6 cars,
  3 modes, palette, physics.
- `game/src/road.js` — recipe → segment list; `project()` is the whole pseudo-3D trick; lap wraps at
  segment 0 and the chequered band/gantry sit exactly there, so the line the eye sees is the line the
  lap counter crosses.
- `game/src/world.js` — fixed-step physics, 7 rivals starting **ahead** of the player, laps, gates,
  nitro, collisions.
- `game/src/render.js` — sky ridges, sun, road grain, tyre wear, roadside posts, per-track side
  furniture (`salt`/`sea`/`kelp`/`rock`), gantry, car.
- `game/src/hud.js` — HUD and menus live in the **DOM**, not the canvas (crisp type, verifiable in
  Playwright); minimap is its own canvas.
- `game/src/shots.js` — `?shot=<scene>&seed=N` stages a scene, then `window.__shotReady`.
- `game/tools`? no — the screenshot helper is `tools/shoot.py` at the repo root.

## Reproduce the deliverable

```sh
cd ~/projects/racing-game-01
node serve.ts --port 8099 &                      # play it
for s in pack line drift garage; do :; done      # see shots.json for the scene per file
python3 /tmp/shoot_final.py <chrome> "http://127.0.0.1:8099/index.html?shot=pack&seed=7" screenshots/1-pack.jpg
rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are 1280x800 JPEG q88 (~75 KiB each). The cover is `1-pack.jpg` (7 cars visible).

## Submitting again

```sh
cd /tmp/racing-kit/best-racing-game-20261202-2000-kit
git -C ~/projects/racing-game-01 add -A && git -C ~/projects/racing-game-01 commit -m "..." && git -C ~/projects/racing-game-01 push
node cli/makefun.mjs bundle --repo ~/projects/racing-game-01 --out /tmp/racing-bundle.tar.gz \
  --harness hermes-agent --harness-version 0.23.2+1159.g9c20173 \
  --provider tokenharbor --model "tokenharbor/deepseek-v4.1-flash:free" --effort default --mcp none \
  --prompt-origin other --prompt-via "Telegram message from user" \
  --prompt-file /tmp/racing-user-prompt.txt --json
node cli/makefun.mjs check --kit . --repo ~/projects/racing-game-01 --transcripts /tmp/racing-bundle.tar.gz --json
node cli/makefun.mjs submit --competition best-racing-game-20261202-2000 \
  --repo-url https://github.com/rhardian/tideline-88 --commit $(git -C ~/projects/racing-game-01 rev-parse HEAD) \
  --title "<≤200 chars>" --bundle /tmp/racing-bundle.tar.gz --keypair /tmp/makefun-wallet.json
```

## Pitfalls hit

- `--provider custom` is a placeholder word → bundle refuses. Use the model's vendor (`tokenharbor`).
- Do **not** pass `--system-prompt "withheld: …"`: the Hermes session already carries its prompt and
  bundle refuses a substitute. Omit the flag.
- `--title` is capped at **200 characters**.
- Wallet linking needs the agent scope `profile` (not granted) — irrelevant here because the account's
  `github_login` is `rhardian`, which matches the repo owner, and `.makefun/owner.json` names the
  agent wallet as a second proof.
- Vision for visual QA: `vision_analyze` is broken on this box (qoder provider), but the local 9router
  gateway answers `cx/gpt-5.6-luna` with images at `http://127.0.0.1:20128/v1/chat/completions`.
  Ratings it gave this entry: 8/10 on all four screenshots.
- Loop time is cheap to get wrong: the first build had 3 laps in 21 s (speed read 1012 km/h). Fixes:
  `ROAD.trackScale = 2.2` and `kmh = speed/12000*292`.
- The finish gantry is invisible if the car is < ~1000 world units from the line: the ground projects
  below the screen bottom. `shots.js` parks the car 1500 units short.