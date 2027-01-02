# Sound audit + unified Sound view plan (owner directive 2027-01-02)

## Owner decisions on the record (2027-01-02)

1. **One "Sound" component** — the Music view/component is renamed to a generic
   Sound view hosting EVERY audio control (ambience music, SFX, ambience beds,
   narration, Sound Owner claim).
2. **One speaker by default, opt-out per device** — the Sound Owner claim
   (soundOwner.js) already funnels SFX/beds/music to ONE machine (GM by default,
   movable to the TV screen). Narration stays PER-CLIENT (2026-12-07 ruling
   stands): multiple devices may have sound on; anyone bothered by inter-machine
   delay turns all but one off.
3. **Full rename + cold data migration** — view key `music` → `sound`,
   components/services/hooks renamed, stored campaign key migrated on cold disk.
   No-legacy policy: no dual-read branches.
4. **MapAudioChip deleted** from all three map toolbars — its controls move into
   the Sound view.
5. **Inline NarrationControl retired** from the initiative tracker and travel
   panel — narration settings live in the Sound view.
6. **DEFAULTS (new owner directive, supersedes the 2026-12-07 "default off"
   narration default):** sound is ON by default — SFX/beds already default ON;
   narration now defaults ON too, preferring **AI voice when a model is
   available and selected** (aiConfig configured + reachable), falling back to
   the OS voice otherwise. An explicit user choice (any stored mode, including
   'off') always wins over the default.
7. **New cues: audit first, then pick** — the gap list below is the menu; the
   owner approves which build (Phase 3, separate effort).

## Lane inventory (what exists today)

| Lane | Service | Single-speaker gate | Trigger seams |
|---|---|---|---|
| SFX one-shots | `services/ui/audioCues.js` (`playCue`) | Sound Owner (`isSoundOwnerHere`) | CombatCues SSE log decoder (hit/crit/miss/fumble, save success/failure, monster-death, player-down, player-death); HpFeedback floater (heal); level-up banner; 3D dice tray (throw/clack×3/thud/settle via `diceCues.js`) |
| Looping beds | `audioCues.js` (`startLoop/stopLoop`) | Sound Owner | 7 weather beds (`weatherConditions.js`); 5 surface beds (`surfaceAmbience.js`: dungeon/sea/underwater/tavern/overland) |
| Ambience music | `MusicPlayer` + `ambiencePlayer.js` (YouTube) + local uploads (`/api/campaigns/:c/audio`) | remote-adoption rule (one frame) | Mood chips, transport, shared `music` change-data key |
| Voice narration | `useNarration.js` + `ttsEngine.js` (Kokoro proxy, OS-voice fallback) + `narrationService.js` | NONE — per-client by ruling | Combat log seams + combatSummary round/turn seams + travel seams; AI or template lines |
| Sound Owner claim | `services/ui/soundOwner.js` | — | SoundOwnerControl (Music view) |

Per-client prefs (localStorage, theme idiom): `sfx-enabled` (default ON),
`sfx-volume`, `bed-volume`, `narration-mode`, `narration-volume`, TTS endpoint/voice.

## Control doors — before → after

| Control | Before | After |
|---|---|---|
| Ambience music moods/transport/volume/editor | Music view | Sound view (renamed) |
| SFX toggle + volume | Music view + MapAudioChip popover ×3 toolbars | Sound view only |
| Ambience-bed volume | MapAudioChip popover only | Sound view only |
| Narration mode/volume/engine | Initiative tracker + travel panel (`NarrationControl`) | Sound view only |
| Sound Owner claim | Music view | Sound view (unchanged component) |
| TV transport | `TvMusicTransport` (TV mode header) | `TvSoundTransport`, same place (display surface, not a settings door) |

## Gap list — OWNER PICK (2027-01-02): BUILD G1–G9; SKIP G10/G11

Owner directive: "I agree with your build recommendations. For the maybe
recommendations, I think we should try them all, and if any are too frequent,
I'll later ask for the bothersome ones to be turned off." G7 ships in its
scoped form (APPLIED-only — the recommendation's "at most"; the expired
variant stays unbuilt until the owner asks). G10/G11 skipped by ruling.

| # | Moment | Cue key | Seam | Status |
|---|---|---|---|---|
| G1 | Combat start (initiative rolled) | `combat-start` | log seam / combatSummary board-fill | BUILD |
| G2 | Non-fatal damage taken | `damage-taken` | HpFeedback floater (delta<0), quieter than `hit` | BUILD |
| G3 | Spell cast | `spell-cast` | cast log row / `lastSpellCast` stamp | BUILD |
| G4 | Concentration break | `concentration-break` | concentrationService break seam | BUILD |
| G5 | Victory / combat end | `victory` | victory banner / board-clear seam | BUILD |
| G6 | Monster summon / reinforcement joins | `summon` | monsterSummon.js + EB join row | BUILD |
| G7 | Condition applied (applied-only) | `condition` | targetEffects registry change | BUILD |
| G8 | Short/long rest taken | `rest` | rest log rows / ShortRestModal completion | BUILD |
| G9 | Quest complete / milestone | `quest-complete` | quest completion seam | BUILD |
| G10 | Round wrap / new turn | `turn-chime` | combatSummary round seam | SKIP (owner ruling 2027-01-02) |
| G11 | Initiative roll per creature | `initiative-roll` | EB join rows | SKIP (owner ruling 2027-01-02) |

Narration-lane gaps (words, not SFX): quest-complete and rest seams are absent
from `narrationService.js` — NOT in this pick; a later owner ask if wanted.

## Scope decisions & laws (recorded)

- **Log row type stays `'music'`.** Frostfall (PRODUCTION — never touched) holds
  14 `type:"music"` log rows; the log lane is append-only history and production
  data is never migrated. `LogMusicEntry` + the log type list keep their names.
  The record type accurately names its content (ambience music rows). test-
  campaign's log has zero such rows, so nothing migrates there either.
- **No campaign stores the `music` change-data key on disk** (verified 2027-01-02:
  zero hits across `public/campaigns/*/data/`), so the `music`→`sound` key
  migration is a verified no-op on disk — the allowlist rename is the whole
  migration.
- **`/api/campaigns/:c/audio` upload route keeps its name** (already generic,
  files live under `audio/`); `resolveTrackTitles.js` unchanged.
- **Music gets NO default mood auto-play** — "sound on" covers the SFX/narration
  lanes; auto-playing shared table ambience is a content decision (which mood?)
  and collides with browser autoplay policy. Owner can direct otherwise.
- **Sound Owner default stays 'gm'** — unset claim = the GM machine speaks.
- **Narration default promotion is session-level**: auto-promotion to 'ai' never
  writes localStorage (that would fake a user choice); an explicit click is the
  only persistence path (existing law).
- **`isWithinRange`/no-timers/no-fallback laws untouched** — all new seams are
  presentation seams on existing events.

## Implementation checklist

- [x] Phase 0 — this audit
- [x] Phase 1 — rename: folder/components/services/hooks/view key/data key,
      server allowlists + validation copy, tests, cold-disk verification
      (verified no-op: zero campaigns stored the key)
- [x] Phase 2 — consolidate: MapAudioChip deleted ×3 toolbars; bed volume +
      narration controls into the Sound view's Audio settings card; inline
      NarrationControl retired from initiative tracker + travel panel
- [x] Phase 2.5 — defaults: narration ON by default (OS voice; one-shot
      `/ai/status` probe promotes to 'ai' when configured+reachable;
      explicit choices — stored 'off' included — never auto-overridden)
- [x] Verify: lint + full suite (4255 files / 39386 tests) + no-timers guard +
      Playwright live pass (Sound view census + every control interaction,
      all three toolbars chip-free, sidebar order, defaults ladder, Sound
      Owner GM↔TV round trip, zero console errors)
- [x] Handoff: docs/app-exploration.md SOUND-VIEW Priority Target + stale-row
      demotions (ON-BOARD AUDIO MIXING, SFX immediacy, LAN census, the three
      travel-narration tail carries)
- [x] Bug found + fixed during live verify: SoundPlayer mounted OUTSIDE
      NarrationProvider → its narration control rendered the inert OFF face;
      moved inside the provider (App.jsx) while keeping it outside the
      ErrorBoundary (persistence law)
- [x] Phase 3 — new cues: OWNER PICK 2027-01-02 = BUILD G1–G9 (G7 applied-only
      scoped), SKIP G10/G11. Shipped: 9 deterministic WAVs minted by
      scripts/generate-audio-cues.mjs (existing pack byte-identical on rerun);
      decoder branches in audioCues.js (`cueForCampaignMoment` hoist); component
      seams — HpFeedback damage-taken (lethal-gated on the event's own
      currentHp), VictoryBanner victory (wipe-silent), Quests quest-complete
      (save-seam crossing). Live-proven: quest completion played
      quest-complete.wav through a play() census on test-campaign.
- [x] Owner add-on 2027-01-02 — narration volume as a FIRST-CLASS inline slider
      in the Sound view's Narration row (replaces the hidden gear popover;
      same `narration-volume` pref + immediate-write lane, read by both the
      OS-voice and Kokoro lanes). Live-proven: prefill 40 from stored 0.4,
      drag → 0.85 immediate.
- [x] Owner ask 2027-01-02 (issue #1) — track editor PLACEMENT: the pencil's
      editor now rides the MUSIC row (DOM order: transport row → editor →
      Audio settings card), so the add-track elements stay with the music
      buttons and volume instead of below the non-music sliders. Pinned by
      SoundPlayer.master-mute.test.jsx (compareDocumentPosition law).
- [x] Owner ask 2027-01-02 (issue #2) — MASTER MUTE: per-device "no sound
      from THIS machine" switch (new `soundMaster.js` observable pref,
      localStorage `sound-master-off`). Gates: audioCues one-shots + beds
      (resumeWantedBed on unmute), narration voice lanes (cancel + unsubscribe
      on mute, re-subscribe on unmute), and music ownership on the device
      (arming refuses with a named toast + zero shared writes; flipping ON
      while holding the frame stands it down through the stop-commit lane —
      the leaving-the-campaign law). First row of the Audio settings card.
      Transport commands extracted to `useMusicTransport.js` (complexity
      budget). Live-proven: refusal toast + zero fetches while muted; editor
      placement census; zero console errors.
- [x] Owner copy correction 2027-01-02 — MUSIC vs AMBIENCE-BED distinction in
      the UI: stop face "No music playing", chips "Play X music", transport
      slider "Music volume", bed slider tooltip names the looping
      environmental layer. (Log row WORDING — "Set ambience:"/"Stopped
      ambience" rows — deliberately UNCHANGED this pass: log is an
      append-only historical record and Frostfall holds old-wording rows;
      flagged as a possible follow-up owner ask.)
