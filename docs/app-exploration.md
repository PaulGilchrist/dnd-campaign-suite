# App Exploration Map

**Generation started 2026-12-04 — FRESHLY FOLDED (fold stamp 2026-12-04, e2e-improve run, post `35b567ab3`).** Full prior map (generation 2026-11-25, runs P→AO + nine improve/fix runs, 291 lines) archived at `docs/app-exploration-archive-2026-12-04.md` — grep-only reference. **FRESHLY-FOLDED WARNING: every per-section detail below is a carried claim, NOT live-verified evidence for this generation — re-derive faces live; do not trust locators, DOM classes, copy bytes, or rig recipes from the archive without a live control leg.** Coverage starts empty: the first explore cycle of this generation rebuilds the Coverage table as it descends.

**Run header 2026-12-04 (this cycle, HEAD `f373d3568`, dev pair inline-lock `test-campaign,qa-arena,qa-starter`):** novelty: FIRST live descent of the heal-picker vacancy-cue surface (`9b9180169`) × thin-bucket interleave hostile class + first LAN-visitor fan-out ride of the `targetName`-stamped heal rows (`35b567ab3`) — 1 bug FILED (`bug-heal-picker-interleaved-hp-pair-fakes-wound-row.md`), reload-mid-heal-picker and LAN-echo legs CLEAN. Consumed stub tuples: heal-picker reload-mid-picker, LAN-visitor × heal-cue/CW-cast-row echo, QMS full-HP spawn × heal refusal-family discriminators.

## App map (live faces re-derived 2026-12-04)

- **Campaign select** (`/`): heading `Select a Campaign`; GM-origin shows quick-create trio `New Campaign` / `New Arena Battle` / `New Starter Adventure` (exact roles) + one `.campaign-button`-style card per campaign. **LAN-origin (isolatedContext tab at `http://<en0-ip>:5173`) select page hides the three quick-create buttons — cards only** (verified 2026-12-04).
- **Select seam**: campaign title becomes `test-campaign — <FirstChar>`; AasimarTest auto-mounts; change-data starts `{}` and the store stays near-empty until views mount (NO select-bake trio this boot — GET `change-data` after select showed only mounted-view keys; the select-baked 1/1 skeleton player rows appear when Initiative mounts).
- **Primary nav (GM origin)**: Campaigns, Characters (+ Add Character + 15 roster buttons), Chronicle, Drafts, Encounters, Factions, GM Screen, Help, Initiative, Inventory, Log, Maps, Music, Notes, NPCs, Quest Board, Quests, Rules, Sessions, Settlements, Admin, Sidebar, plus a dice roller strip (Roll d4…d100).
- **Visitor nav (LAN origin)**: NO Drafts/Encounters/Factions/GM Screen/Notes/NPCs/Quests(planner)/Settlements/Admin/Sidebar; `Maps` renders as `Map`; Quest Board, Inventory, Log, Initiative, Chronicle, Rules, Music, Help present. 2026-12-04 live census.
- **Initiative board**: per-card `input "<Name> name"`, spinbuttons `"<Name> current HP"/"<Name> max HP"/"<Name> initiative"`, target `combobox "<Name> target"`, buttons `Allies`/`Add`; footer `Clear Initiative Board` (label `Clear`), `+ NPC`, `+ Monster`, `Split Party`, `← Prev`/`Next →`, Loot section with `Generate Loot`.
- **QMS quick-spawn**: `+ Monster` → `dialog "Spawn monsters"`, `textbox "Search monsters"` (placeholder `Search by name, type, or subtype...`), row buttons `"<Name> CR <cr> · <type>"` (toggle aria-pressed), `spinbutton "Qty"`, CTA `Spawn 1× Goblin`, `Cancel`. Spawn lands a real-stat bare-name cs row + initiative/party_joined/encounter log trio.
- **Log view**: toolbar Search / Type / Character filter + `Showing N of N` strip; rows render hp-change as actor + `<Healed|No HP Change> (<source>)<Spell>` header segment, delta chip `+N HP`/`0 HP`, `N/M remaining`, formula. Spell rows render the **`→ <targetName>`** segment on picker-targeted casts (`35b567ab3` — verified GM tab AND LAN-visitor tab live 2026-12-04).

## Key UI patterns (verified this cycle)

- **Heal spell cast flow**: sheet spell row (`.left.clickable` name cell, title `Open spell details to cast`) → `.popup-overlay` detail popup with upcast ladder (`Level N — Xd8 + Y — K slots`, per-slot counts honest at 20th-level FLD) → `Cast Spell` → `SecondaryTargetModal` (`.sp-overlay`), radio rows `.secondary-target-row` with aria `Select <Name>[, N of M HP|N% HP][, At full HP]`, vacancy cue chip `.secondary-target-full-hp` (title `This creature is already at full HP — a heal committed here pays its cost and heals 0.`), footer buttons `Cast <Spell>` + `Skip`; Escape = unpaid cancel (re-verified: zero slot/log delta).
- **Full-HP refusal family (post-`0225c47c6` paid-honest idiom)**: committing a heal on an at-full candidate PAYS the slot, rolls, pops `X is already at full HP`, and logs spell row (with `targetName`) + `hp_change` row `delta:0`, message `X: no HP change (N/N HP)`. A wounded board MONSTER heals honestly: row HP rises, `X heals N HP (M/M HP)` row, popup `N healing applied to X` (300e39c24 fix lane re-lived 2026-12-04).
- **Heal-picker live re-anchor**: rows subscribe to the target's runtime buckets (`liveHp`); a remote scoped PATCH of a bucket or a cs-row change before open re-anchors aria correctly (4/7 → 3/7 witnessed across tabs). Monsters (no HP buckets) keep cs-row values.
- **Reload-mid-picker (heal lane)**: reload during a dwell is a clean zero-write escape — slot frozen unpaid, log frozen, NO ghost replay on re-entry (picker state is pure client state), console clean. Consistent with the AF/MM/FC reload-mid-picker laws.
- **LAN-visitor × heal fan-out (first ride)**: a mounted visitor Log tab adopts live `spell` (with `→ targetName`) and `hp_change` rows over the one shared SSE with no reload (9→11 rows witnessed during a GM-tab cast). Visitor console: zero errors/warnings.

## Coverage

| Feature/flow | Depth | Note + verified date + key paths |
|---|---|---|
| Heal spell lane (Cure Wounds picker, vacancy cue, refusal family, board-monster heal, reload-mid-picker, LAN echo fan-out) | **deep** | 2026-12-04: happy-path heal on thinned cs-row Goblin; full-HP refusals on PC (AasimarTest) AND QMS-spawned Goblin (both pay + heal 0 + honest rows); cue truth faces + suppression-when-wounded; upcast ladder; reload-mid-picker zero-write; LAN-visitor live fan-out. Thin-bucket interleave face FILED (`bug-heal-picker-interleaved-hp-pair-fakes-wound-row.md`). NOT yet: Healing Word/HoH/AoV faces of the cue, two-tab concurrent cast race on a heal target, mass-heal family. `src/components/char-sheet/modals/shared/SecondaryTargetModal.jsx`, `src/services/automation/handlers/healing/liveTargetHp.js`, `src/components/char-sheet/CharActionSpellPopups.jsx`, `src/components/char-sheet/char-spells/TargetSpellPopups.jsx` |
| QMS quick-spawn | shallow→med | 2026-12-04: search/toggle/spawn via real lane, bare-name real-stat row, join log trio; qty-suffix, ON-map token-stamp legs NOT re-ridden this gen *(carried deep from archive, unverified)*. `src/components/initiative/` |
| Initiative board mount/bake | med | 2026-12-04: select does NOT bake the board this boot (change-data stayed `{}` until Initiative mounted); mount bakes 15 player rows at 1/1 skeletons; spinbutton/combobox selectors re-derived. NOT: turn walk, bloodied/TV faces. `src/components/initiative/, src/App.jsx` |
| Campaign select seam + origin gating | med | 2026-12-04: GM vs LAN nav census (visitor hides quick-create + GM planner views); auto-mount first char. `src/App.jsx, server/utils/gmGuard.js` |
| Log view + SSE fan-out | med | 2026-12-04: filter toolbar, row shapes, targetName stamp, visitor live adoption. NOT: composer lanes, AI-audit types *(carried)*. `src/components/log/` |
| NPC / Quest / Encounter CRUD, maps + fog, party members, travel | **not explored** (this generation) | Prior-gen deep claims archived 2026-12-04 — re-derive before trusting. |
| TV mode, Victory banner, control delegation, Allies editor, friendly-fire | **not explored** (this generation) | carried notes only in archive. |
| Throwaway lanes (New Arena/Starter quick-create, first-session checklist, Regenerate adventure, typed-name delete) | **not explored** (this generation) | archived recipes exist; ride in qa-arena/qa-starter next cycle. |
| Drafts/CampaignBuilder, Sessions, Settlements, Factions, Inventory lanes | not explored (this generation) | archived deep claims, unverified. |

## Priority Targets / Depth Seeds (remaining from the fold stub — all carried, unverified)

- Consumed this cycle: heal-picker reload-mid-picker; LAN × heal-cue/CW echo; QMS full-HP × heal refusal-family. Remaining:
- Aura of Vitality hostile-dwell classes — mid-dwell slot drains, TWO-TAB recast race, reload-mid-picker *(carried — unverified; note: AoV now shares the heal-picker cue lane per `9b9180169` consumers — ride the cue faces there too)*.
- `SecondaryTargetModal` vacancy cue × ward cue co-rendering (`At full HP` + `Protected by …` same row, full-HP-AND-warded) *(probe class first-ever)*.
- `prismatic_spray` flagged-spec live face *(carried)*; LR-seam drain for STACKED identical charm clocks *(carried)*; Banishment/Compulsion/Dominate/CrownOfMadness/Imprisonment live faces on the `createAutoResolvedSave` lane *(carried)*; `1b9fb0447` True Polymorph unpaid leg + CLA-252 SPENT-grant face + Warlock fallback ladder + Shadow Touched non-warlock + Archdruid + Wild Companion consumption + Moonlight Step te REMOVAL under mounted combat *(carried)*; Quests planner row Show-more clamp face *(carried)*; CampaignBuilder drafts for encounter/map kinds *(carried)*.
- Dual-ruleset board × Admin clear mid-dwell *(never paired — good next-cycle floor)*.
- Stacked-clock LR-seam drain × `[eB, eA]` twin bookkeeping *(un-adjudicated at fold)*.
- AoV free-recast clause × hostile dwell *(first-ever)*.
- NEW this cycle: thin-bucket producer — find which sheet-mount seed lane writes `{hitPoints}` without `currentHitPoints` (bug file names the suspects) and ride the two-tab concurrent-heal race.

### Owner-gated carries (do not ride without a ruling)
- Spare-the-Dying MONSTER accept face; AI Refine SUCCESS legs (probe `http://localhost:8000/v1/models` first); advisory round-wrap sweep survival; targetName-only GATE-row stamp (PT#2); Faithful Hound bite; Tasha's subset handlers; Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`.

## Blocked / not verified (this cycle)

- Nothing infrastructure-blocked; healing-word & upcast-ladder adjacent lanes (Healing Word picker cue, Aura of Vitality dwell) were budget-trimmed, not blocked.

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->

- 2026-12-04 (heal descent): the select/mount-baked combatSummary player rows STAY `1/1` on the server (`GET /:c/combatSummary` showed all 15 player rows at currentHp 1 while every sheet/picker showed true HP from buckets) — any consumer reading cs-row HP instead of the bucket-first resolver paints near-dead faces (this is the fuel of `bug-heal-picker-interleaved-hp-pair-fakes-wound-row.md`; re-baking row HP when stats hydrate, or documenting rows as display-only-fallback, kills the whole interleave family). Likely: `src/App.jsx` re-seed + `src/components/initiative/` mount-merge.
- 2026-12-04 (Log view): hp_change row header segments concatenate as `Healed (FixtureLandDruid)Cure Wounds` / `No HP Change (FixtureLandDruid)Cure Wounds` in textContent (source badge glued to spell name, no separator) — AT hears a mashed string; use the established comma/space segment law (rowAriaLabel idiom). Likely `src/components/log/` hp-change entry component.
