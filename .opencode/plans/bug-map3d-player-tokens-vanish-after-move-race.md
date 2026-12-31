# bug-map3d-player-tokens-vanish-after-move-race

**Status: OPEN — filed 2026-12-31 by the 3D-GAMEPLAY Phase 5 engagement investigation (indoor ride, test-campaign).**

## Symptom

After a committed click-to-move in indoor 3D, the WebGL scene can silently lose
EVERY player-token group: census `players: 0` while the header still reads
"11 players", zero console errors. The map document on disk is correct
(players[] intact, mover at its destination). The tokens stay gone until
something else re-runs the token patch lane.

## Evidence (live, test-campaign, Test Map, 2026-12-31)

- After the first committed move (FeyRanger (6,14)→(8,14)): census `players: 0`;
  a scene traverse found ZERO player-tagged groups (only the 2 NPC avatars
  remained); the document on disk held all 11 players with the mover at
  (8,14); console: 0 errors. Screenshots: `.playwright-mcp/page-2026-12-31T18-57-54-192Z.png`
  (board with no tokens) vs `…T18-57-24-720Z.png` (same board selected, tokens
  present a moment earlier).
- Three subsequent moves (the first wrapped with a `buildMap`/`updateTokens`
  call logger, two plain): tokens survived every time (census 11 before and
  after). NOT reproducible on demand.
- The instrumented surviving run shows the benign ordering: `buildMap` and
  `updateTokens` fire in the SAME tick with build first (Map3D.jsx effect
  order), so the seed lands after the synchronous clear and survives.

## Race window (code analysis)

- Map3D.jsx's build effect (deps `ready, gridSize, walls, placedItems, fog,
  isLocalhost, npcImages, bgFill, floorStyle, wallStyle, ghostCells`) calls
  `scene.buildMap`, which clears the graph SYNCHRONOUSLY (map3dScene.js:956,
  before any await) and rebuilds WITHOUT players — players were deliberately
  dropped from this lane in Phase 2 so a committed move never tears down the
  board.
- The token patch lane (`updateTokens` effect, deps `ready, built, mapData,
  playerAvatars, fog, isLocalhost`) re-seeds from `mapData.players`.
- A commit that changes a BUILD-ONLY dep (`walls`/`placedItems`/`ghostCells`/
  `npcImages`/…) clears the graph while the patch lane's deps are unchanged —
  and nothing re-seeds afterwards: `built` stays `true` across rebuilds
  (buildMap's `.then` only ever sets `true`), so the `updateTokens` effect
  never re-fires. Any interleaving where a seed lands BEFORE the clearing
  build (stale effect order, or a build continuation resolving after a seed)
  produces the empty board. The exact interleaving is UNPROVEN — the repro is
  open; the window is structural.

## Proposed fix shape (small, owner-instructable)

Make the patch lane re-seed after EVERY completed build: bump a build
generation counter when buildMap resolves and include it in the
`updateTokens` effect deps (or call `scene.updateTokens` inside buildMap's
`.then`). Pins: census `players === mapData.players.length` after a
build+move sequence, and a build-only dep change mid-move must never empty
the players bucket.

## Repro status

OPEN — wiped once (the first move of the session), survived 3 attempts
including a wrapped run. Do not close without a live repro or the fix landing.
