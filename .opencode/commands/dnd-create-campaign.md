---
description: Create a story-driven D&D campaign — write the arc's story bible, then build the first playable chunk top-down (outdoor map → settlements → NPCs → quests → POIs → dungeons → encounters → treasure → sessions), woven into the app's binding lanes. Use /dnd-update-campaign to extend the campaign toward the arc's goals as the party levels.
agent: dnd-campaign-writer
---

## Arguments
- **campaign_name** (string, required)
- **party_starting_level** (number, required)
- **party_size** (number, required)

## Behavior

### 1. Confirm inputs
- Confirm **campaign_name**: stop and ask if missing or ambiguous. List the folders under
  `public/campaigns/` as choices. Write ONLY to the named folder (Standing Law 9).
- Confirm **party_starting_level** and **party_size** by reading the character files in
  `public/campaigns/<campaign_name>/*.json`; if none exist, ask the user.
- Read everything already in the campaign folder (all `data/` lanes, `maps/`,
  `design-notes.json`). If content exists, build on it — never overwrite or contradict it
  (Standing Law 6).

### 2. GM story interview (before writing anything)
- Hold a SHORT dialog with the GM before any file exists — the campaign should carry THEIR
  ideas, not only yours. One focused round of open questions in plain conversation (or the
  question tool); at most one follow-up round to sharpen a vague answer. Never a
  questionnaire, and never block on a GM who waves it off.
- Cover the high level: any premise, plot, or scene they already want in the campaign;
  where it starts (region, city, frontier) and its tone; the big bad — a villain, faction,
  or force they have in mind, or should you choose; hooks that make it personal (a PC's
  home, a past deed, a returning face); anything they definitely want included AND
  anything they definitely want avoided.
- "Surprise me" / "you decide" is a full answer: proceed on the Assumptions below and
  your own story judgment. Otherwise everything the GM offers is canon input — their
  premise shapes `storySummary`, their hooks shape the personal stakes and the first
  chunk, their avoids are hard exclusions.
- Reflect the shape you heard back in ONE short paragraph ("here's what I'll build
  toward — …") and take the cheap nod before writing files, so a misread is caught while
  it is still free to correct.

### 3. Write the story bible (Step 1 of the build order)
- `data/design-notes.json` `storySummary`: the campaign spine in ≤400 words — premise, the
  TRUE antagonist and their want, the reveal ladder, the faction cast, the thematic
  question, the endgame, and the first chunk's goal. This file is canon the in-app AI
  reads too; keep it tight.
- A `notes.json` outline row (`isPrivate: true`): the full arc plan — per-tier-beat
  summaries toward level 20, the reveal schedule rung by rung, foreshadowing seeds with
  WHERE each one lands, and the open geographic threads the maps leave for
  /dnd-update-campaign to grow into.

### 4. Bootstrap the campaign folder (new campaigns only)
- Create the folder layout and canonical empty lane shapes exactly as the agent file's
  Campaign folder bootstrap specifies (`campaign-meta.json`, empty lanes,
  `design-notes.json`, `maps/`, `images/`).

### 5. Build the first chunk (Steps 2–11 of the build order)
Build ONE CHUNK — enough for roughly 3–5 sessions at the party's tier band (Incremental
Law). For every location-beat in the chunk, run the full top-down pipeline in order:

1. Outdoor map (`hex-terrain-generator.mjs`, or note the in-app Faerûn carve option)
2. Settlements (`settlements.json` + optional `settlement-generator.mjs` town boards)
3. Settlement NPCs (`npcs.json` — custom NPCs only; bestiary monsters live in encounters)
4. Quests (`quests.json`)
5. Quest-tied POIs (outdoor `pois[]` with `questIds`/`settlementId`/`npcIds`/`factionTags`
   /`linkedMap` — placed on the routes the story walks)
6. Dungeons (generator geometry → authored story layer: room jobs, markers, `dungeons.json`
   rows with anchored `rooms[]`, props/traps/chests by hand)
7. Dungeon POIs (outdoor `pois[]` with `dungeonId` + `linkedMap`; `lair` for the big bad)
8. Encounters (`encounters.json` — real bestiary `index`+`name`+`qty`, XP-budgeted to the
   tier band, combat/social/skill mix)
9. Encounter bindings (`dungeonId`+`roomId`, `placedEncounters` ambush pins on the routed
   hexes, `fromEncounter` monster tokens deployed on the maps)
10. Treasure (chest `loot` objects — real magic items chosen for tier AND plot; quest
    `rewards` name the same items)

Then write the chunk's sessions (`sessions.json`, Step 12): one entry per session with
links by exact name, 2–3 contingencies, and the complete auto-checklist.

### 6. Report
Summarize: the arc spine written, the chunk's beats (maps, settlements, NPCs, quests,
dungeons, encounters, treasure centerpieces), the foreshadowing planted, and the open
threads / next beats / suggested expansion points for /dnd-update-campaign.

## Scope (Incremental Law)
- Do NOT build all 20 levels. Build the outline + the first chunk. The remaining beats
  live in the notes.json arc plan and the story bible's tier bands; boards resize
  directionally in-app, so the geography grows with the party.
- Leave the chunk's outdoor board room to grow (story threads pointing off-map are a
  feature — name them in the arc plan).

## Goals
- The subfolders in `public/campaigns/` are the campaign list. Ask which campaign to build
  when the argument is missing.
- The @dnd-campaign-writer agent file is the authority for canonical shapes, binding laws,
  generator CLIs, data sources, and story craft — follow it exactly.
- Long-form string fields (descriptions, notes, personalities, rewards, secrets) support
  markdown.
- All JSON data goes in `public/campaigns/<campaign_name>/data/`; map JSON in
  `public/campaigns/<campaign_name>/maps/` with the file name matching the doc's `name`.
- Weave every entity: POIs carry their quests/NPCs/factions; encounters carry their
  dungeon/room/quests; sessions link everything they use. No orphans.
- Create NPCs with depth and long-term relevance; seed foreshadowing and hooks; make the
  story personal to the party.
- If the campaign folder already has content, tie it into the story or build on what has
  transpired.

## Assumptions
- Unless the user states otherwise: the story takes place on Toril, in Faerûn — use real
  cities, towns, and landmarks from `public/data/world-maps/` and the atlas whenever
  possible.
- Unless the user states otherwise: classic high-fantasy D&D with a focus on exploration
  and encounters over role playing.

## Style
- High fantasy tone. Player-centric storytelling. Rich sensory detail. Strong emotional
  and thematic cohesion. GM-facing secrets stay in `notes`/`isPrivate`/`description`-of-
  dungeon fields; player-facing text never leaks the twist.
