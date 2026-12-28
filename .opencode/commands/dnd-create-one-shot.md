---
description: Create a single-session D&D adventure through the same top-down, story-woven pipeline as the campaign commands — outline, maps, NPCs, quests, encounters, treasure, one session entry. Players do not level during a one-shot.
agent: dnd-campaign-writer
---

## Arguments
- **campaign_name** (string, required): the campaign folder under `public/campaigns/`
- **party_level** (number, required)
- **party_size** (number, required)

## Behavior

### 1. Confirm inputs
- Confirm **campaign_name** (list `public/campaigns/` folders; stop and ask if missing).
  Write ONLY to the named folder.
- Confirm **party_level** / **party_size** from the character files in the campaign folder;
  if none exist, ask the user.
- Read existing campaign content so the one-shot is DISTINCT from what's there (different
  location, different antagonist shape, different core mystery) and so it can optionally
  echo the campaign's world (a one-shot set in the same region may reference real places —
  but never contradict canon).

### 2. Story bible lite
- A `notes.json` row (`isPrivate: true`) carrying the one-shot's spine: premise, the
  single big reveal, the emotional beat it lands on, and the hooks that make it personal
  to the party. One session = one arc: a clear goal, a rising middle, a satisfying end.
- Do NOT overwrite `design-notes.json` `storySummary` — that file belongs to the
  campaign's main arc; a one-shot's spine lives in its note row.

### 3. Build the adventure (the agent's top-down build order, compressed)
One self-contained location-beat, no leveling:
1. A focused outdoor map (or skip it for a fully indoor story — the app supports both; an
   outdoor map earns its place when travel itself is part of the story)
2. One settlement (or a single large site — a temple, a keep, a cut-off farmstead) with
   `settlements.json` row + optional `settlement-generator.mjs` town board
3. The cast: 3–6 custom NPCs in `npcs.json` (roleplay depth for the people the party meets;
   full stat blocks only for the ones that fight)
4. The quest line: 1 main quest + 1–2 side quests (`quests.json`), each step pointing at
   places/NPCs that exist
5. Quest-tied POIs on the map (bindings: `questIds`, `settlementId`, `npcIds`)
6. The dungeon/complex: generator geometry → authored story layer, `dungeons.json` row with
   anchored `rooms[]` (this is where the reveal lands)
7. Encounters (`encounters.json` — real bestiary rows, XP-budgeted so the climax is a
   real fight, not a wipe) + bindings (`dungeonId`/`roomId`; an outdoor ambush pin if the
   approach should hurt)
8. Treasure: chest `loot` objects at the party's tier — one centerpiece item the players
   will remember, chosen for the story's ending; quest `rewards` name it
9. The session: exactly ONE `sessions.json` entry — links by exact name, 2–3 contingencies
   covering the main decision points, the complete auto-checklist, `status: "planned"`,
   `playedAt: null`

### 4. Report
Summarize the adventure: the spine, the beats, the centerpiece treasure, and the single
session entry the GM runs.

## Goals
- The @dnd-campaign-writer agent file is the authority for canonical shapes, binding laws,
  generator CLIs, data sources, and story craft — follow it exactly.
- A one-shot is a STORY first: the app's printable handouts, session planner, and chest
  award lane all hang off the same woven data — build it like the campaign commands do.
- Players do not level during the one-shot: budget treasure and encounters for a fixed
  level (the tier band table still applies).

## Assumptions
- Unless the user states otherwise: Toril/Faerûn, classic high fantasy, exploration and
  encounters over role playing.

## Style
- High fantasy tone. Player-centric storytelling. Rich sensory detail. A complete arc in
  one sitting: hook, escalation, reveal, resolution — and an epilogue line the GM can read
  aloud.
