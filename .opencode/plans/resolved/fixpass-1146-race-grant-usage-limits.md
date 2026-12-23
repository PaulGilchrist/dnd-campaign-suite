# fixpass #1146 — S75 race-grant usage limits: trackedResources ride-assessment → STOP+REPORT

**Date:** 2026-12-22 · **Queue:** S75 (test-maintain-bugs.md:85) · **Ruling:** #7→(a) "build the usage-limit encoding + enforcement, trackedResources ride-assessment FIRST [investigate-first]" (test-maintain-gated.md FINAL RULINGS stamp; items 7+8 short-list block, gated.md:29)
**Verdict: STEP 1 = NEW CONCEPT — the trackedResources machinery CANNOT ride the race-grant faces. STEP 2 NOT BUILT. Per the dispatch's HARD-GATE DISCIPLINE [trackedResources cannot ride → STOP+REPORT, hard gates 2/3], the assessment + options go to the OWNER SHORT-LIST. Zero source/data files touched.**

---

## 1. Step-1 assessment — the RIDE-vs-NEW-CONCEPT call

### 1.1 The question

Can the EXISTING trackedResources machinery ride the race-grant faces (Dark Elf Drow Magic, Earth Genasi Merge With Stone, 5e Tiefling Infernal Legacy — the book's 1/long-rest legs), authoring the usage encoding on the grant face and enforcing it at the cast/press seam with the long-rest seam as reset?

### 1.2 The machinery's shape (evidence at current bytes)

`src/services/rules/trackedResources.js` (read in full):

- **SEED** — `computeTrackedResources(playerStats)` (:754-777): code-side ownership predicates per key; pools are `{current, max}`. Catalogs are HAND-MAINTAINED lists: `ALL_TRACKED_RESOURCES` (:4-82, ~100 keys), `GATED_TRACKED_KEYS` (:126-179, owned-only seed + long-rest guard), `HANDLER_OWNED_LATCH_KEYS` (:187-204, never seeded, null-as-available). Race-trait seeds exist ONLY via `hasAncestralTrait` (:664-686) — Stonecunning / Stone's Endurance / Storm's Thunder — and every one of those traits carries an `automation` face on disk (2024/races.json: `uses: 'proficiency_bonus', recharge: 'long_rest'`).
- **CONSUME** — automation handlers at the HANDLER-PRESS seam read `playerStats._trackedResources[key]` / the same-named runtime key: healingHandler.js:675-701 (`gateSelfHealingUses`: `maxFromTracked ?? auto.usesMax ?? auto.uses ?? 1` + finiteness refusal), tirelessHandler.js:13, naturesVeilHandler.js:32, combatStanceHandler.js:334, psychicTeleportationHandler.js:38, guardedMindHandler.js:43… **No spell-cast-lane consumer of trackedResources pools exists.**
- **RESET** — `SHORT_REST_RESOURCES` / `LONG_REST_RESOURCES` (restRules-constants.js:101-336) null the keys; owner-gating via GATED_TRACKED_KEYS in restRules-longRest.js; `resetPerSpellFreeCastCounters` (restRules-longRest.js:597-620) re-arms the per-spell free-cast latches — which are RUNTIME-STORE keys (`_<Feature>_<Spell>_freeCastCount`), NOT trackedResources pools.

**The spell-cast lane's uses economy is a DIFFERENT system** — the per-spell free-cast latch family:
- CHECK: `FREE_CAST_CHECKS` (spellPreparationService.js:519-573) → `isFreeCastAuthorized` (:575-582).
- CONSUME: `consumeFreeCast`/`decrementFreeCastResource` (:868-918, :1165-1191) → `consumePerSpellFreeCastCounter` (:622-639) decrements `_<Prefix>_<Spell>_freeCastCount` + writes the `ability_use` log row (the Class D honesty shape already exists).
- RESET: `resetPerSpellFreeCastCounters` + the LONG_REST_RESOURCES batch safety net.
- The landed exemplars: **CLA-308 Shadow Arts** ("slotless free casts … once per Long Rest each", :550-556 + :878-880) and **CLA-252 Phantasmal Creatures** (:546-548). The 2024 comment at spellCalc2024.js:629-631 states the architecture explicitly: "no spell_slots_level_* keys, so the cast flow never expends slots; **the free-cast gate lives in spellPreparationService**."
- The ONLY trackedResources-adjacent cast-lane read is Mystic Arcanum (`mysticArcanumLevel6-9`, decrementFreeCastResource:882-906) — and that lane carries its OWN dedicated FREE_CAST_CHECKS authorization (`arcanumFreeCast`, :537). Even that precedent required a new cast-lane authorization channel; the pool economy alone never authorized a cast.

### 1.3 The faces' shape (evidence at current bytes)

- **DISK:** the structured grant face is `trait.spells: [{ name, min_character_level? }]` (canonical reader `subraceSpellGrants.js`, Ruling 5.5(2)). **No usage face exists on ANY race-grant face in EITHER edition** — 5e (Drow Magic / Merge With Stone / Natural Illusionist / Infernal Legacy) and 2024 (elfish_lineage / gnomish_lineage / fiendish_legacy options carry `{name, spellcastingAbility, cantrip, level3Spell, level5Spell}` only).
- **CONSUME seam = the spell-cast lane:** `prepareSpellCast` (spellPreparationService.js:1390) → `resolveFreeCastPayment` (:600-606, intersection of caller flag + live `isFreeCastAuthorized`) → `consumeSpellResource` (:1257-1282) → `consumeBaseSlot` (:1193-1217).
- **DECISIVE PREMISE — verified at the byte level:** `FREE_CAST_ENTRY_TYPES = ['free_spell', 'fey_reinforcements', 'misty_wanderer', 'dragon_companion']` (:9); `checkFreeCastEntry` returns `undefined` for EVERY other entry type (:131) — the lineage types (`elfish_lineage`/`gnomish_lineage`/`fiendish_legacy`) included. No other FREE_CAST_CHECKS entry reads race traits (runtime selections, `_ritualOnly`/`_telekineticMasterFreeCast` row stamps, mastery/savant, arcanum, Ritual Adept, phantasmal/shadow_arts passives, WGB, Mantle of Majesty, aura-of-vitality, concentration-recast). **⇒ NO existing free-cast channel authorizes a race-grant cast.** Race-granted leveled spells are castable UNLIMITED today: slotless hosts pay nothing (both editions create a slotless container for race-only hosts — 5e `newSpellcastingContainer` spellCalc.js:51-59; 2024 `SLOTLESS_CONTAINER` spellCalc2024.js:662-668), class casters pay slots. That is the permissive gap gated.md item 7 recorded ("players get more casts than the book allows").
- **Book shape:** the limit is PER SPELL LEG (Faerie Fire 1/LR and Darkness 1/LR are independent latches within Drow Magic; Hellish Rebuke casts AS A 2ND-LEVEL spell 1/LR), and the 2024 text adds a second economy leg ("You can also cast the spell using any spell slots you have").

### 1.4 The verdict — FOUR independent mismatches (any one alone is disqualifying)

| # | Mismatch | Evidence |
|---|---|---|
| (a) | **SEAM** — pools are consumed at handler-press; the race-grant seam is the spell-cast lane. A cast-lane read/write channel for trackedResources pools does not exist; adding one is NEW machinery, and it would sit as a PARALLEL system beside the per-spell latch family — the ruling's own "no parallel systems" clause forbids it. | trackedResources.js consumers (handlers only) vs spellPreparationService latch family; arcanum precedent needed its own FREE_CAST_CHECKS channel |
| (b) | **GRANULARITY** — the book limit is per spell LEG; trackedResources keys are per-FEATURE pools. Per-leg keys would be a NEW key family across three registries (ALL_TRACKED_RESOURCES + GATED_TRACKED_KEYS + LONG_REST_RESOURCES) that NO existing consumer reads — a dead-key situation until new cast-lane code exists (gated.md:29 single-shape law: "adding a `uses` field no code reads would be a dead field"). | Drow Magic = two independent 1/LR legs; the existing per-leg family (free-cast latches) is NOT a trackedResources key |
| (c) | **AUTHORIZATION** — any enforcement, trackedResources or latch, first needs a NEW FREE_CAST_CHECKS channel that reads the race trait's spells face. No existing channel reads race traits (byte-verified above). trackedResources has no authorization concept at all. | spellPreparationService.js:9/:131/:519-573 |
| (d) | **DISK ENCODING** — the usage limit must be authored on the grant face (single-shape law). The machinery is code-driven; no disk usage face exists on any race row. Authoring one + a code predicate that reads it = new schema. | races.json census (§2): zero usage faces, both editions |

**VERDICT: NEW CONCEPT. The trackedResources machinery cannot ride the race-grant faces. Per the hard-gate discipline — STOP before building; this record + the options below go to the owner short-list [hard gate 2: feature-sized build; hard gate 3: semantics questions].**

### 1.5 What the evidence points to instead (the shape any build must take)

The app's EXISTING enforcement for "one free cast PER SPELL per Long Rest, slotless" is the **per-spell free-cast latch family** (Shadow Arts CLA-308 / Phantasmal Creatures CLA-252 / FT-070 per-spell-tracking). The **2024 book text is exactly this shape** ("You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have" — free cast + slot casts coexist). A build riding THAT family still requires, at minimum:

1. **New disk usage encoding** on the grant face (shape decision: a `uses` field on the `spells` rows — keeps the single canonical reader — vs an `automation` face on the trait — matches the 2024 lineage automation shape; each has different consumer implications).
2. **New FREE_CAST_CHECKS race-grant authorization channel** (reads the race trait via `readSubraceSpellGrants`; the shared list every free-cast feature rides — a shared-lane semantic extension, hard-gate-5 family).
3. **New consume leg + latch family + reset registration** (`resetPerSpellFreeCastCounters` + LONG_REST_RESOURCES; the `ability_use` log row per enforcement event — Class D honesty, the family's existing shape).
4. **Edition-semantics rulings** (hard gate 3): 2014 "cast once with this trait" is slotless-ONLY and RAW-ambiguous on whether class slot casts are additionally allowed (the granted spells are not on any class list; theroleplayersguild's reading: "They do not expend class spell slots"); 2024 is explicitly free-cast + slot-cast. Whether a slot cast consumes the leg; the 2024 Forest Gnome PB-times variant (a different count shape); the per-leg independence.

That is feature-scale — exactly what the lane subagent assessed before the ruling (gated.md:29: "the lane subagent assessed it feature-scale"), and exactly what the ride-assessment was meant to test. The ride failed; the build is feature-scale; the owner re-decides with this evidence.

---

## 2. Sibling-face census (face → book usage text → cites)

**Method:** multi-source web verification per face (2014 faces: PHB/EEPC text via wikidot + stackexchange PHB cites + roll20/freevtt comps; 2024 faces: the official 2024 SRD + D&D Beyond BR-2024 + wikidot 2024 + comps). Disk faces read at current bytes.

### 5e faces (public/data/races.json)

| Face | Book usage text | Cites | Disk face (current bytes) |
|---|---|---|---|
| **Dark Elf / Drow Magic** (races.json:428-446) | "You know the dancing lights cantrip. When you reach 3rd level, you can cast the **faerie fire** spell **once with this trait** and regain the ability to do so when you finish a **long rest**. When you reach 5th level, you can cast the **darkness** spell **once with this trait** and regain the ability to do so when you finish a long rest. Charisma is your spellcasting ability." — FF 1/LR @3, Darkness 1/LR @5, DL at-will | PHB 2014 (Drow Magic): dnd5e.wikidot.com/lineage:elf · rpg.stackexchange.com/q/141158 · worldanvil.com (Elf species) · blackcitadelrpg.com/elven-rogue-guide-5e · aestusguides.com | `spells: [Dancing Lights, Faerie Fire@3, Darkness@5]` — NO usage field |
| **Earth Genasi / Merge With Stone** (races.json:496-506) | "You can cast the **pass without trace** spell **once with this trait**, requiring no material components, and you regain the ability to cast it this way when you finish a **long rest**. Constitution is your spellcasting ability." — PWT 1/LR, no material components, CON | Elemental Evil Player's Companion (2015): dnd5e.wikidot.com/lineage:genasi-earth (section labeled "Elemental Evil Player's Companion") · dnddata.wikidot.com/genasi · blackcitadelrpg.com/genasi-race-guide-5e · gmbinder.com Genasi Variants. (MotM 2022 revision DIFFERS — Blade Ward cantrip + PWT @5 1/LR + slots; the disk matches the EEPC text.) | `spells: [Pass Without Trace]` — NO usage field |
| **Tiefling / Infernal Legacy** (races.json:1124-1142) | "You know the thaumaturgy cantrip. When you reach 3rd level, you can cast the **hellish rebuke** spell **as a 2nd-level spell once with this trait** and regain the ability to do so when you finish a **long rest**. When you reach 5th level, you can cast the **darkness** spell **once with this trait** and regain the ability to do so when you finish a long rest. Charisma is your spellcasting ability." — HR 1/LR @3 (as 2nd level), Darkness 1/LR @5, Thaumaturgy at-will, CHA | PHB 2014 p.42/43: roll20.net/compendium (Tiefling Infernal Legacy) · freevtt.com/compendium/2014/races/tiefling-2014 · rpg.stackexchange.com/q/141158 (PHB p.43 cite) · ceramicdice.com/tiefling · theroleplayersguild.com (FAQ: "They do not expend class spell slots") | `spells: [Thaumaturgy, Hellish Rebuke@3, Darkness@5]` — NO usage field (#1121 authored this face; its test header, spellCalc.tieflingInfernalLegacy.test.js:20-26, records the usage gap as "a lane-wide follow-on question … reported, not built here") |
| Forest Gnome / Natural Illusionist (sibling — VERIFIED, NOT in scope) | "You know the **minor illusion** cantrip. Intelligence is your spellcasting modifier for it." — at-will cantrip, **NO usage limit** (PHB 2014 p.37) | rpg.stackexchange.com/q/141158 (PHB p.37) · dnd5e.wikidot.com/lineage:gnome-forest · theroleplayersguild.com Gnome guide | `spells: [Minor Illusion]` — no limit to encode |
| High Elf / High Elf Cantrip (sibling — VERIFIED, NOT in scope) | "You know **one cantrip of your choice** from the wizard spell list. Intelligence is your spellcasting ability for it." — at-will, **NO usage limit** (PHB 2014 p.24) | rpg.stackexchange.com/q/141158 (PHB p.24) · theroleplayersguild.com cantrips guide (racial-cantrip table) | `trait_specific.spell_options {choose:1, from:[14 cantrips]}` — choice menu, no limit |

### 2024 faces (public/data/2024/races.json — the twin sweep; texts DIFFER per edition)

| Face | Book usage text | Cites | Disk face (current bytes) |
|---|---|---|---|
| **Elf / Elfish Lineage** (Drow / High Elf / Wood Elf) | "When you reach character levels 3 and 5, you learn a higher-level spell… You always have that spell prepared. **You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have** of the appropriate level." — lv3/5 spells: 1 free cast/LR + slot casts | 2024 SRD: 5e24srd.com/character-origins · D&D Beyond BR-2024: dndbeyond.com/sources/dnd/br-2024/character-origins · dnd2024.wikidot.com/species:elf · theroleplayersguild.com Elf guide · wastedwizardgames.com · dungeonsanddragonsfan.com | options `{name, spellcastingAbility, cantrip, level3Spell, level5Spell}` — NO usage field. SAME GAP: the free-cast leg is unenforced (slotless container, spellCalc2024.js:662-668; no FREE_CAST_CHECKS channel). |
| **Gnome / Gnomish Lineage** (Forest / Rock / Deep) | Same trait-text pattern (1 free cast/LR + slots) | D&D Beyond BR-2024 · 5e24srd.com · extradimension.al/compendium/2024/species/gnome · roll20.net Gnome · tableforge.gg | options same shape — NO usage field. SAME GAP. |
| **Tiefling / Fiendish Legacy** (Abyssal / Chthonic / Infernal) | Same trait-text pattern | D&D Beyond BR-2024 · 5e24srd.com · raw.githubusercontent.com/lyoei/dnd-5e-2024/species/tiefling.md · ceramicdice.com/tiefling-sorcerer · extradimension.al | options same shape — NO usage field. SAME GAP. |
| 2024 Forest Gnome — Speak with Animals (variant-count sibling) | "You can cast it **without a spell slot a number of times equal to your Proficiency Bonus**, and you regain all expended uses when you finish a Long Rest. You can also use any spell slots you have." — **PB-times/LR** (a DIFFERENT count shape) | extradimension.al Gnome · roll20.net Gnome · tableforge.gg | base Forest Gnome subrace-row description (prose only, no automation face); Gnomish Lineage option carries it as level3Spell. Different count (PB, not 1) — a semantics variant for any build. |
| Aasimar / Healing Hands (boundary case — heal lane, NOT a spell grant) | "**Once per Long Rest** as a Magic action, you touch a creature and roll a number of d4s equal to your Proficiency Bonus… Once you use this trait, you can't use it again until you finish a Long Rest." (PHB 2024 p.186) | dnd2024.wikidot.com/species:aasimar · roll20.net Aasimar · dungeonsanddragonsfan.com · ceramicdice.com/aasimar-cleric · D&D Beyond char sheets ("1 / Long Rest") | `automation: {type: 'healing', healExpression: 'proficiency_bonus_d4', uses: 1, recharge: 'long_rest'}` — book-true AND **ENFORCED**: healingHandler.js:675-701/:1016-1053 uses-lane (trackedResources max ?? auto.uses + finiteness refusal + W13=G12c refusal-log row) + handler-owned latch `healingHandsUses` (trackedResources.js:191) + LONG_REST_RESOURCES re-arm (:152). **The contrast precedent: a race trait WITH a disk uses face, enforced at its handler-press seam.** Spell grants have no handler-press seam — their seam is the cast lane. |

**Census conclusion:** the 1/long-rest spell-leg gap is lane-wide exactly as gated.md item 7 recorded — 5e: Drow Magic (2 legs) + Merge With Stone (1 leg) + Infernal Legacy (2 legs) = **5 unenforced legs across 3 faces**; 2024: the same gap on the three lineage faces (free-cast leg unenforced) + the PB-times variant. No face in either edition carries any usage encoding. The two no-limit siblings (Forest Gnome Minor Illusion, High Elf cantrip menu) are verified out of scope.

---

## 3. STOP+REPORT — options for the owner short-list

**The build was NOT executed** (hard-gate discipline: trackedResources cannot ride → new schema concept → owner). Options:

- **Option A — full latch-family build (the evidence's shape).** Per-spell free-cast latches for race-grant faces, Shadow Arts (CLA-308) shape: (1) disk usage encoding on the grant faces [shape decision owed]; (2) new FREE_CAST_CHECKS race-grant channel; (3) consume leg + latch family + `resetPerSpellFreeCastCounters`/LONG_REST_RESOURCES registration + `ability_use` log per enforcement event; (4) edition-semantics rulings. Scope decision owed: 5e-only (the queue's named faces) vs both editions (the census shows the 2024 twins carry the identical gap). **Feature-scale; touches the shared cast lane.** Grounded lean IF the owner wants it built: anchor the semantics on the 2024 text (free cast + slot casts coexist — unambiguous, and it matches the app's landed Shadow Arts architecture); the 2014 slot-cast question ("cast once with this trait" — RAW-ambiguous whether class slots additionally pay) needs its own ruling, because the app currently lets class casters slot-cast these grants and a narrowing would be a behavior change beyond the limit.
- **Option B — 2024-only narrow build.** The 2024 lineage lane already carries the slotless container with the comment "the free-cast gate lives in spellPreparationService" (spellCalc2024.js:629-631) — implement the gate for the three 2024 lineage types only; the 2014 faces (slotless-only semantics, RAW-ambiguous slot interaction) stay deferred pending their own ruling. Still feature-scale + shared lane, but the smallest book-unambiguous first step.
- **Option C — accept the permissive gap (do nothing).** The gap is player-favoring (unlimited casts vs 1/LR) but a rules deviation under the never-defer rules-compliance clause — which is why the owner ruled (a) build. Informational only.
- **Option D — trackedResources pool build.** RULED OUT by §1.4 — parallel system + dead-key family + no authorization channel + no disk face; strictly worse than A/B on every axis.

**Grounded lean:** A or B (owner's call on scope + the 2014 slot-cast semantics). D is not viable. C contradicts the standing ruling.

---

## 4. Data diffs + census-scan

**NONE.** Zero source files, zero data files touched. Consequently: no cold-disk `lsof` check was required (no disk edit); the data-consuming census scan (#1129/#1135 lesson) is N/A — but for the record, the races.json consumer set the eventual build's blast radius would cover: `spellCalc.js` (applyTraitSpellGrants — FENCED by #1140's landed uncommitted edits), `spellCalc2024.js` (applyLineageFeatureSpells + ensureSpellAbilitiesContainer), `spellValidation.js` + `getPreSelectedSpells.js` (the #1127 canonical-reader mirror), `subraceSpellGrants.js` (the canonical reader), `trackedResources.js` (hasAncestralTrait — race traits with automation), and the cast lane (`spellPreparationService.js` FREE_CAST_CHECKS + consume/reset).

## 5. Verification — RAW numbers

- **Scoped vitest baseline (the assessment's premise check — race-grant family [#1121/#1127 pins] + trackedResources machinery family + long/short-rest family + earlyReturns-generic canary):** `npx vitest run` over 9 files (spellCalc.tieflingInfernalLegacy · spellCalc · spellValidation · race-rules/index · trackedResources · trackedResourcesSubclass · restRules-longRest · restRules-shortRest · earlyReturns-generic) → **Test Files 9 passed (9) · Tests 229 passed (229) · 0 failed** (924ms). Green at assessment time — the premises rest on a stable tree.
- **`npm run lint` (baseline):** **3 errors, 0 warnings — ALL pre-existing in #1144's IN-FLIGHT lane** (`CharSpecialActions.elementalEffects.test.jsx:72/:95/:105` — `'STRIDE' is not defined`, the in-flight Stride/WOtE wave; git status confirms that file + the deleted StrideOfTheElementsModal files are the other pass's uncommitted work). **ZERO lint errors attributable to this fixpass (zero files changed).** The orchestrator's checkpoint sweep owns #1144's lane.
- **No full-suite run** (per dispatch — the orchestrator runs the checkpoint sweep).

## 6. Follow-ons (charter triage at filing)

| # | Follow-on | Class |
|---|---|---|
| F1 | The S75 build itself (usage-limit encoding + enforcement for the race-grant faces — §3 options A/B/C) | **OWNER SHORT-LIST** (hard gate 2 feature-scale + hard gate 3 semantics; the ride-assessment verdict is the new evidence the owner rules on) |
| F2 | The 2024 twin faces (elfish/gnomish lineage + fiendish legacy) carry the IDENTICAL free-cast-leg gap (§2 census) — scope decision for F1 (5e-only vs both editions) | **OWNER SHORT-LIST** (part of F1's scope ruling) |
| F3 | The 2024 Forest Gnome Speak with Animals PB-times/LR variant — a different count shape any F1 build must either cover or explicitly defer | **OWNER SHORT-LIST** (semantics variant within F1) |
| F4 | Aasimar Healing Hands — verified ENFORCED (healing lane, §2 boundary case); contrast precedent recorded, no action | Informational (no follow-on) |

No Class A-E auto-dispatch items: the gap is not a no-fallback tail, not a book-text data error (the faces are book-true as far as they go — they simply carry no usage encoding), not a family-extension of a landed fix, not a log-row issue, and not dead code. Everything routes to the owner short-list per the hard gates.
