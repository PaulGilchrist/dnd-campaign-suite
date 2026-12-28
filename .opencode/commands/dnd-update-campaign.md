---
description: Expand an existing story-driven campaign — reads every lane, the story bible, session states, and the party's real levels, then builds the next chunk of sessions top-down toward the arc's goals, reusing existing content and advancing the antagonist reveal. Use when the party has progressed and the next few sessions need to exist.
agent: dnd-campaign-writer
---

## Arguments
- **campaign_name** (string, required): the campaign folder under `public/campaigns/`
  (e.g. "Shadows of the Shattered Crown"). Stop and ask if missing or ambiguous; write
  ONLY to the named folder.
- **current_level** (number, required): the level the party is at NOW (e.g. 4).

## Behavior

### 1. Read the campaign as it actually is
- Every lane: `design-notes.json` (storySummary — the spine), `notes.json` (arc plan,
  foreshadowing seeds), `quests.json`, `npcs.json`, `factions.json`, `settlements.json`,
  `encounters.json`, `dungeons.json`, `sessions.json`, and the `maps/` inventory.
- The party's REAL state: character files at `public/campaigns/<campaign_name>/*.json`
  (levels, classes, magic items they already carry — treasure you author must not duplicate
  what the party has).
- Session states: which sessions are `planned`, which are `played` (and their summaries —
  what actually transpired may differ from the plan; the played record is canon).
- If the chunk built by /dnd-create-campaign is thinner than the party's level suggests
  (party out-ran the content), say so in the report and expand toward the real level.

### 2. Close out the finished session
- If a session matching the level the party is LEAVING (current_level - 1 band) is still
  `status: "planned"`, set it to `"played"` with `playedAt: <ISO now>` and fold any known
  recap into its `summary`. Never mark a session played that the user says was not played.

### 3. Plan the next chunk against the spine
- Re-read the story bible's reveal ladder: what rung should the party be on at
  current_level? Name the threads the chunk must advance (from the arc plan in notes.json
  and the played-session summaries) BEFORE writing files.
- Reuse existing content wherever the story calls for it (the same lieutenant returns, the
  same faction acts, the same town is the staging point) — new entities only where the
  story needs them.

### 4. Build the chunk (the agent's top-down build order, Steps 2–11)
Expand roughly 3 sessions ahead of the party at the new tier band, per location-beat:
outdoor map growth (extend or add boards — directional resize is the app's law, so new
geography may be a NEW board rather than a bigger one) → settlements (+ town boards via
`settlement-generator.mjs`) → NPCs → quests → quest-tied POIs → dungeons (with `dungeons.json`
rooms anchored to markers) → dungeon POIs → encounters → encounter bindings
(`dungeonId`/`roomId`, ambush pins, `fromEncounter` tokens) → treasure (chest `loot` at the
new tier, plot-relevant, not duplicating party inventory; quest `rewards` name the items).

### 5. Sessions (Step 12)
- Create/flesh one `sessions.json` entry per new session: links by exact name (notes by
  id — reference only existing objects), 2–3 If→then contingencies, the complete
  auto-checklist (baseline + per-link items, `auto: true`, `done: false`).

### 6. Report
- List the sessions expanded, the new beats (maps/settlements/dungeons/encounters), which
  spine threads advanced, what the reveal ladder learned, and the open threads left for the
  next expansion.

## Goals
- The @dnd-campaign-writer agent file is the authority for canonical shapes, binding laws,
  generator CLIs, data sources, and story craft — follow it exactly.
- Consistency is a feature: match the campaign's established voice, theme, and consequences.
  A settlement's rumors must still be true after two sessions of play.
- Every new entity is woven (bindings, no orphans); every new treasure is deliberate
  (tier + plot); every new session ends on a seam the next expansion can pay off.

## Assumptions
- The campaign follows the structure /dnd-create-campaign writes (story bible in
  `design-notes.json`, woven lanes, chunked sessions). If the folder predates that shape,
  adapt: read what exists, extend it, and bring the story bible up to date as part of the
  chunk — never restructure content the GM has played.
- Unless the user states otherwise: Toril/Faerûn, classic high fantasy, exploration and
  encounters over role playing.
