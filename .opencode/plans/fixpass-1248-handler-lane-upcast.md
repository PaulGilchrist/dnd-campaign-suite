# fixpass #1248 — S192 handler-lane upcast slot-level threading census [#1214 follow-on 4]

**Queue line:** S192 — handler-lane upcast slot-level threading census: storeSpellLastAttack
resolves via the attackName lookup → the spell's BASE level; its ~15 callers' configs carry
no slot level → an upcast cast through a handler lane UNDER-LEVELS for Counterspell. Census:
which handler lanes actually cast upcastable ATTACK spells; thread metaCtx.slotLevel where
the cast context carries it; per-lane verdicts.

**VERDICT: CENSUS COMPLETE — REACH EMPTY UNDER THE BINDING FILTER. ZERO FIXES. The sibling
exposure (10 selector-upcastable SAVE-based spells) is out of reach per the queue's own
filter and broad with an unresolved transport question → OWNER SCOPE CALL (§8.1).**

Verify-first at current bytes throughout (content-grep + data dumps + control test run —
no memory adjudications; two memory-based suspicions were falsified by the data before
filing — §8.2 note). Git untouched (no git commands needed — pure content verification).
NO FILES EDITED this pass (census-only outcome; the fence had no work to do).

---

## 1. The producer + the resolver (controls — read-only, current bytes)

**Producer** `storeSpellLastAttack` (damageRollback.js:174-218): stamps
`rollType: 'spell-save'` (:185), `attackName: spellName || null` (:184),
`spellSchool` (:188), `saveType`/`saveDc` (:189-190) + damage/rollback fields. The config
destructure (:175) is EXACTLY `{ casterName, spellName, saveType, saveDc, attackScope,
damageFormula, damageType, damageOnSuccess, damageOnFailure, spellSchool }` — **NO level
face and NO attack face exist in the config shape**. The lane is a SAVE-stamp lane by
construction (it loud-warns on missing saveType/saveDc — :179-180). Every row it stamps
carries NO `overchannelSpellLevel`/`spellLevel`/`isCantrip` face.

**Resolver** `resolveGatedSpellLevel` (MonsterCardModal.jsx:1982-1989 — #1211 landed
boundary, control): priority `spellLevel` → `overchannelSpellLevel` → `isCantrip === true`
→ `findMonsterSpell(lastAttack.attackName)?.level` (5e-then-2024 spells.json EXACT-MATCH,
:1992-1999). A storeSpellLastAttack row therefore resolves via the attackName lookup →
the spell's **BASE level** from disk. SRD 5.1's upcast leg (the level is the SLOT USED —
#1214 §2, web-verified there) makes that base-level read an UNDER-LEVEL for any upcast
cast — IF an upcast cast can reach the lane at all (§2).

## 2. The two data facts that decide the reach

**Fact 1 — the app's upcast selector surface** (SpellDetailPopup.jsx:130-138
`computeIsUpcastable`, identical face in useSpellUpcastFlow.js:56-64): the selector arms
ONLY on `damage.damage_at_slot_level` (>1 key) / `heal_at_slot_level` (>1) /
`upcast_at_slot_level` (>1) / summon HP ladder. **It NEVER reads `higher_level`.** A spell
with `higher_level` text but no table is NOT upcastable in-app (no selector → no upcast
cast → slot ≡ base → the base-level lookup is CORRECT, nothing to under-level).

**Fact 2 — attack faces in the caller lanes** (both rulesets' spells.json, dumped at
current bytes): of the ~39 caller-lane call sites' spells, exactly TWO carry an
`attack_type` byte — Ray of Enfeeblement (5e: `ranged`, book-correct for 2014; 2024:
`ranged` but its OWN description says "must make a Constitution saving throw" — internal
contradiction, §8.2) and Crown of Madness (2024-only row: `melee` but its OWN description
says "must succeed on a Wisdom saving throw" — internal contradiction, §8.2). **Neither
is upcastable in EITHER ruleset** (no `higher_level`, no damage/heal/upcast table, no
summon ladder). Every other caller-lane spell has NO `attack_type` (save-based or
no-save). And `storeSpellLastAttack` cannot stamp an attack row anyway (Fact: §1 — the
config shape has no attack face; rollType is hardcoded `'spell-save'`).

**→ The reach filter ("upcastable ATTACK spells — save-based or non-upcastable lanes are
out") has an EMPTY intersection: zero caller lanes cast an upcastable attack spell.**
Attack-spell casting (Fire Bolt et al.) lives in the no-save/attack pipeline
(noSavePath.js → attackPostProcessing `storeCampaignLastAttack`), which #1214's census row
#1 already stamps with `overchannelSpellLevel` — the handler lane is save-only by
construction, so the queue's hypothesized "upcastable attack spell through a handler lane"
does not exist at current bytes.

**The sibling exposure (save-based, EXCLUDED by the filter — §8.1):** 10 spells DO arm the
selector (tables at current bytes): 5e — Confusion, Dominate Beast, Dominate Monster,
Dominate Person, Charm Person, Charm Monster; 2024 — Animal Friendship, Banishment,
Confusion, Tasha's Hideous Laughter, Hold Monster, Charm Person, Charm Monster. ALL are
save-based (zero attack_type). For these, an upcast cast stamps a level-face-free row →
the resolver reads BASE → under-level (a slot-≥4 cast of a base-≤3 spell auto-counters
when it should be a check; or the check DC resolves 10+base instead of 10+slot). 5e
Banishment/Mass Suggestion/Sleep/Hold Monster/Command/Tasha's carry `higher_level` TEXT
but no table → not upcastable in-app → no exposure (their base-level rows are correct).

## 3. Caller census table (exhaustive — 39 sites / 38 files; the queue's "~15" undercounted)

Context-slot faces (verified transports):
- **(H)** handler-lane action carries `action.spell.upcastLevel` (CLA-312) on upcast casts
  — SpellDetailPopup.jsx:591-602 produces `isUpcast`+`upcastLevel` on the spell object;
  `lookupFullSpell` (execution/index.js:219-238) preserves it (disk rows lack the keys);
  `handleGenericAutomation` (triggerSpells.js:516-521) + `areaAction`
  (useSimpleSpellHandlers.js:137-144) + service passthrough (charmPersonService.js:117,
  :147 `spell,`) all ride it. `metaCtx.slotLevel` is NOT produced on these paths.
- **(M)** metamagic-confirm lane produces `metaCtx.slotLevel = upcastLevel`
  (useMetamagicHandler.js:58-59) + `modifiedSpell` effective level — the orchestrator's
  "existing context field" — but ONLY on the sorcerer metamagic-popup confirm path.
- **(G)** gated simple-flow lanes (charm/hold/banishment/confusion/animalFriendship):
  pending = `makePending` (spellGateHelpers.js:115-121 — NO metaCtx/slotLevel) → the
  service resolves `metaCtx?.slotLevel || spell.level` (charmPersonService.js:170,
  tashasHideousLaughterService.js:7 — same idiom) = **BASE** for upcast spell-list casts;
  `action.spell.upcastLevel` still rides the action (H) — EXCEPT the Tasha's MODAL payload
  (tashasHideousLaughterService.js:12-27 — `payload.action` has NO spell key; the upcast
  face is DROPPED at the service seam; only `spellSlotLevel` = base rides).
- **(X)** no slot face in context at all (see SaveAttackAoeModal — deferred, §5).

Upcastable-in-app column = selector surface per Fact 1 (5e / 2024 / text-only / no).

| # | Lane (file:line) | Spell | Attack? | Upcastable in-app | Context slot | Under-level? | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | handlers/spells/calmEmotionsHandler.js:303 | Calm Emotions | save | no | — | no | OUT — non-upcastable |
| 2 | handlers/spells/imprisonmentHandler.js:245 | Imprisonment | save | no | — | no | OUT — non-upcastable |
| 3 | handlers/spells/animalFriendshipHandler.js:156 | Animal Friendship | save | **2024** (table 1-9 targets — contradicts its own singular description, §8.2c) | G (+H) | yes on upcast | OUT — save-based → §8.1 sibling |
| 4 | handlers/spells/webAreaSaveHandler.js:271 | Web | save | no | — | no | OUT — non-upcastable |
| 5 | handlers/spells/compelledDuelHandler.js:27 | Compelled Duel | save | no | — | no | OUT — non-upcastable |
| 6 | handlers/spells/ottosDanceHandler.js:79 | Otto's Irresistible Dance (2024-only row) | save | no | — | no | OUT — non-upcastable |
| 7 | handlers/spells/banishmentHandler.js:278 | Banishment | save | **2024** (table — contradicts singular desc §8.2c); 5e text-only | G (+H) | yes on upcast | OUT — save-based → §8.1 |
| 8 | handlers/spells/resilientSphereHandler.js:182 | Resilient Sphere | save | no | — | no | OUT — non-upcastable |
| 9 | handlers/spells/confusionHandler.js:161 | Confusion | save | **5e+2024** (radius table — internally consistent w/ desc + 5e higher_level) | G (+H) | yes on upcast | OUT — save-based → §8.1 |
| 10 | handlers/spells/sleetStormHandler.js:53 | Sleet Storm | save | no | — | no | OUT — non-upcastable |
| 11 | handlers/spells/powerWordStunHandler.js:132 | Power Word Stun | save (row authors WIS… CON stamp; desc mentions save — internally consistent) | no | — | no | OUT — non-upcastable |
| 12 | handlers/spells/compulsionHandler.js:111 | Compulsion | save | no | — | no | OUT — non-upcastable |
| 13 | handlers/spells/suggestionHandler.js:27 | Suggestion | save | no | — | no | OUT — non-upcastable |
| 14 | handlers/spells/crownOfMadnessHandler.js:151 | Crown of Madness (2024-only) | **2024 `melee` — contradicts its own WIS-save description (§8.2a)** | no (neither ruleset) | — | no | OUT — attack-type but NON-upcastable |
| 15 | handlers/spells/rayOfEnfeeblementHandler.js:28 | Ray of Enfeeblement | **5e `ranged` (book-correct); 2024 `ranged` contradicts its own CON-save description (§8.2b)** — handler models a CON save (no attack roll anywhere in handle()) | no (neither ruleset) | — | no | OUT — attack-type but NON-upcastable |
| 16 | handlers/spells/mazeHandler.js:108 | Maze | no-save (B2-3 adjudicated: saveType null — pinned, documented) | no | — | no | OUT — non-upcastable |
| 17 | handlers/spells/stinkingCloudHandler.js:358 | Stinking Cloud | save | no | — | no | OUT — non-upcastable |
| 18 | handlers/spells/slowHandler.js:176 | Slow | save | no | — | no | OUT — non-upcastable |
| 19 | handlers/spells/faerieFireHandler.js:180 | Faerie Fire | save | no | — | no | OUT — non-upcastable |
| 20 | handlers/spells/charmSpellUtils.js:262 (handleCharmSpell → charmPersonHandler + charmMonsterHandler) | Charm Person / Charm Monster | save | **5e+2024** (tables — 2024 contradict singular desc §8.2c; 5e text+table internally consistent) | G/H via services | yes on upcast | OUT — save-based → §8.1 |
| 21 | handlers/spells/prismaticSprayHandler.js:499 | Prismatic Spray | no attack_type (rays auto-hit; per-ray saves) | no | — | no | OUT — non-upcastable |
| 22 | handlers/spells/massSuggestionHandler.js:89 | Mass Suggestion | save | 5e text-only (no table → no in-app upcast); 2024 no | — | no | OUT — non-upcastable in-app |
| 23 | handlers/spells/tashasLaughterHandler.js:173 | Tasha's Hideous Laughter | save | **2024** (table — contradicts singular desc §8.2c); 5e text-only | G; modal leg drops the spell face (§8.1d) | yes on upcast | OUT — save-based → §8.1 |
| 24 | handlers/spells/hypnoticPatternHandler.js:107 | Hypnotic Pattern | save | no | — | no | OUT — non-upcastable |
| 25 | handlers/spells/sleepHandler.js:127 | Sleep | save stamp (matches the row's OWN automation block — which contradicts the 5e row's HP-pool description, §8.2d) | 5e text-only (no table); 2024 no | — | no | OUT — non-upcastable in-app |
| 26 | handlers/spells/fleshToStoneHandler.js:236 | Flesh to Stone | save | no | — | no | OUT — non-upcastable |
| 27 | handlers/spells/friendsHandler.js:13 | Friends (2024: cantrip lvl 0) | save stamp (row descs mention a save — internally consistent) | no | — | no | OUT — non-upcastable |
| 28 | handlers/spells/holdMonsterHandler.js:165 | Hold Monster | save | **2024** (table — contradicts singular desc §8.2c); 5e text-only | G (+H) | yes on upcast | OUT — save-based → §8.1 |
| 29 | handlers/spells/fearHandler.js:114 | Fear | save | no | — | no | OUT — non-upcastable |
| 30 | handlers/spells/commandHandler.js:74 | Command | save | 5e text-only (no table); 2024 no | — | no | OUT — non-upcastable in-app |
| 31 | handlers/spells/dominateHandler.js:197 | Dominate Beast / Monster / Person (action.name) | save | **5e** (duration tables — internally consistent w/ higher_level); 2024 no table | H (no gated flow seen; direct executeSpellCast lane) | yes on upcast | OUT — save-based → §8.1 |
| 32 | modals/shared/MassSuggestionModal.jsx:123 | Mass Suggestion (modal) | save | 5e text-only → no in-app upcast | modal slotLevel prop (payment leg; `|| 6` tail — §8.3b) | no | OUT — non-upcastable in-app |
| 33 | modals/shared/CalmEmotionsModal.jsx:155 | Calm Emotions (modal) | save | no | — | no | OUT — non-upcastable |
| 34 | modals/shared/AreaEffectSaveFlow.utils.js:267 (resolveAllSavesPreamble — shared by the condition-AoE modal family: Fear, Hypnotic Pattern, Tasha's, Calm Emotions) | parameterized spellName | save | follows the spell's table face (family members: none upcastable except Tasha's-2024 via its own modal) | payload-dependent (no level face in the config shape — §1) | only via Tasha's-2024 modal leg | OUT — save-based → §8.1 (Tasha's leg) |
| 35 | **modals/shared/SaveAttackAoeModal.jsx:772/:2000** | AOE save picker (Fireball-family; upcastable AOE damage spells e.g. 5e Fireball damage table) | save | **yes — the picker's spell family IS selector-upcastable** (damage_at_slot_level) | **(X) NO upcast face — the modal reads no upcastLevel/slotLevel anywhere; its only slot face is `action.spell.level` = BASE (:49 bewitching leg); cfg (:2000-2008) carries no level face; armed from savePath.js:146 (handleAoE)** | yes on upcast (base-level row) | **DEFERRED — #1247 in-flight fence (§5); threading there = caller-side payload work at savePath.js handleAoE — beyond this census** |
| 36 | modals/shared/TashasLaughterModal.jsx:228 | Tasha's Hideous Laughter (modal) | save | **2024** (table §8.2c) | modal has `spellSlotLevel` prop (:122 — target-cap scaling) = service-resolved = **BASE for upcast spell-list casts (G)**; the true slot (upcastLevel) is DROPPED at the service seam (§8.1d) | yes on upcast | OUT — save-based → §8.1 (context gap noted) |
| 37 | modals/shared/AOEConditionModal.jsx:439 | shared AOE condition modal (parameterized condition-label/save family) | save | follows the spell's table face (family: none upcastable except via Tasha's-2024, which has its own modal) | payload-dependent (no level face in config shape) | only via a selector-upcastable family member | OUT — save-based → §8.1 (conditional) |
| 38 | modals/EyebiteEffectModal.jsx:53 + :466 | Eyebite (modal) | save (WIS stamp per effect) | no (neither ruleset) | — | no | OUT — non-upcastable |

**Table totals:** 39 call sites / 38 files (31 handler files + 7 component/modal files).
Caller scan was repo-wide (src/ + server/ + scripts/): callers live ONLY in src/ (the
dist/ hit is the minified build bundle, not source). Attack-spell lanes: 2 (#14, #15) —
both non-upcastable. Selector-upcastable lanes: 10 spells across #3/#7/#9/#20/#23/#28/
#31 (+ modal legs #34/#36/#37) — ALL save-based. Deferred: 1 (#35).

## 4. Fixes — NONE (zero edits)

Per the binding reach filter (§2): no lane casts an upcastable ATTACK spell → no
"proven under-level lane" exists to fix. The sibling exposure (§8.1) is (a) explicitly
excluded by the queue's own filter ("save-based … lanes are out") and (b) broad — 10
spells × multiple transports × an unresolved upcast-PAYMENT seam question (§8.1e) — which
is the task's step-5 STOP condition ("Broad reach → a staged plan or an owner scope call").
Fixing it without the owner scope call would both violate the filter and risk threading a
stamp onto casts whose slot economy is not yet proven (a stamped slot level on a cast that
was actually PAID at base would fabricate a level the economy never charged — the no-
fallback law cuts the other way here too). Minimal discipline: no edit is the correct fix
for an empty reach.

## 5. Deferrals (the #1247 in-flight fence)

- **SaveAttackAoeModal.jsx (#35) — the ONLY caller-lane ∩ #1247-fence overlap.** Deferred
  per the deferral clause (moot for this pass — no fix was needed anywhere — but the
  characterization stands for whoever owns it): the lane IS selector-upcastable (its AOE
  save-picker family carries damage_at_slot_level tables) and its stamped row carries no
  level face — BUT its context lacks any upcast face (no upcastLevel/slotLevel read
  anywhere in the file; `action.spell.level` = base is the only slot face, :49). Threading
  there requires caller-side payload work at the arming producer (savePath.js:146
  handleAoE — the #1214 context-builder family) → report-grade, not census-grade.
- The other #1247 fence files (saveProcessing.js, brutalStrikeGrants.js,
  giantAncestryTraits.js, attackRiderHandler.js, saveAttackHandler.js, conditionEffects.js)
  are NOT storeSpellLastAttack callers (repo-wide caller scan §3 — none appear). No
  deferral needed for them.
- In-flight lanes #1246 (featureCategories.js + Aasimar race-lane files): untouched — not
  callers, not read past the caller scan.

## 6. Pins — none flipped, none added

Zero fixed lanes → zero pins (the task's "pins strongest-form per fixed lane" has no
fixed lane to pin). Nothing deleted (no test touched). The census's factual basis is the
control run below (§7) — the #1214/#1209/#1211/#1207 landed faces are green at current
bytes, so the resolver/producer/stamper faces this census cites are live and pinned.

## 7. RAW vitest numbers (controls — scoped, never the full suite)

```
npx vitest run <12-file control scope: #1214 stamping pins (handleNpcSaveDamage +
  useLoggedDiceRollDamage.aoe-overlay) + #1211 s186 + #1207 gated-reaction +
  #1203 s121 + Counterspell lanes ma0300/ma0305/ma0314/ma1120 + usage +
  damageRollback (the stamper) + savePath-single-target (the context producer)>

 Test Files  12 passed (12)
      Tests  228 passed (228)
   Duration  1.42s
```

No eslint run — no file edited (nothing affected). No timers added (no-timers guard
untouched). No data file edited. No campaign data touched (code-only census lane;
test-campaign not needed). Git read-only (no git commands run — all verification was
content-grep + data dumps + the scoped test run above).

## 8. Follow-ons (report — orchestrator triages at filing per the charter)

### 8.1 OWNER SCOPE CALL — the sibling exposure (the real Counterspell gap)

The queue line's evidence ("an upcast cast through a handler lane UNDER-LEVELS for
Counterspell") is REAL — but for SAVE-based spells, not attack spells. Ten spells arm the
in-app upcast selector (§3 table): **5e — Confusion, Dominate Beast, Dominate Monster,
Dominate Person, Charm Person, Charm Monster; 2024 — Animal Friendship, Banishment,
Confusion, Tasha's Hideous Laughter, Hold Monster, Charm Person, Charm Monster.** An
upcast cast through any of their lanes stamps a level-face-free row → the Counterspell
resolver reads BASE → under-level (auto-counter where a check is owed; wrong check DC).
The queue's filter put save-based lanes OUT, and this pass honored that — but the owner
should rule on the sibling exposure explicitly. Staged plan IF scoped in:

- **(a) FIRST — resolve the upcast-payment seam (blocking).** Whether an upcast cast on
  a GATED lane (charm/hold/banishment/confusion/animalFriendship — makePending carries
  no slotLevel; the service resolves `metaCtx?.slotLevel || spell.level` = BASE) is ever
  PAID at the upcast slot is UNTRACED (the gated confirm wrapper's prepareSpellCast seam).
  If the gated lanes pay the BASE slot, their upcast selectors are cosmetic and the
  under-level exposure narrows to lanes with true upcast payment: the metamagic-confirm
  lane (produces metaCtx.slotLevel = upcastLevel — useMetamagicHandler.js:58) and the
  direct executeSpellCast lane (rides spell.upcastLevel; pays via prepareSpellCast at
  spellPreparationService.js:1409 `effectiveSpellLevel`). Threading a stamped slot level
  onto a cast the economy charged at base would FABRICATE a level (no-fallback law, other
  direction) — payment first, stamp second.
- **(b) Then per-lane threading** per #1214's producer idiom: a level face on the
  storeSpellLastAttack config + row, `?? null` (honest-null law — cantrip 0 rides),
  sourced from the lane's ESTABLISHED slot face — the handler-lane equivalent is the
  CLA-312 `spell.upcastLevel || spell.level` (blockChecks.js:322 convention;
  counterSpellHandler.js:49 reads the same face) or the save-lane
  `metaCtx?.slotLevel || spell.level` (savePath.js:256). Per-lane, not fleet-wide: the
  transports differ (H/G/M/X above).
- **(c) Control surface:** MonsterCardModal resolver + #1211/#1209 guards stay armed
  (controls, §7) — the fix makes the knowable knowable, removes no guard.
- **(d) Tasha's modal transport gap:** tashasHideousLaughterService.js:12-27 — the modal
  payload drops the spell face (`payload.action` has no `spell`), so TashasLaughterModal's
  `spellSlotLevel` prop (= base, §3 #36) is the ONLY slot face at its stamp — the true
  slot never reaches the modal. Caller-side payload work (service + modal prop), same
  family as (b).
- **(e) SaveAttackAoeModal (§5)** — deferred to #1247's owner; the threading face there
  is the savePath.js:146 handleAoE payload (context-builder family), not the modal cfg.

### 8.2 CLASS B data candidates (owner ruling required — public/data is outside every
fix fence; Data Authority law: markers-only fix + diff evidence at their turn)

- **(a) Crown of Madness 2024** — `attack_type: "melee"` contradicts the row's OWN
  description ("must succeed on a Wisdom saving throw" — no attack roll anywhere in the
  text). Internal contradiction; book-check before migration.
- **(b) Ray of Enfeeblement 2024** — `attack_type: "ranged"` contradicts the row's OWN
  description ("must make a Constitution saving throw" — no attack roll). The 5e row is
  consistent (2014 RoE IS a ranged spell attack). Note: the app's handler models RoE as a
  CON-save stamp in BOTH rulesets (rayOfEnfeeblementHandler.js — no attack roll in
  handle()), so the 5e `ranged` byte is the one that disagrees with the engine's own
  modeling — data-lane question, not this pass.
- **(c) 2024 upcast tables vs singular descriptions** — Animal Friendship ("Target a
  Beast" vs 1→9 targets), Tasha's ("One creature" vs 1→9), Banishment ("One creature" vs
  1→6), Hold Monster ("Choose a creature" vs 1→5), Charm Person ("One Humanoid" vs 1→9),
  Charm Monster ("One creature" vs 1→6) — the `upcast_at_slot_level` tables claim
  multi-target scaling the row descriptions never mention. (Confusion's radius table IS
  internally consistent — desc + 5e higher_level text agree.) If these tables are
  fabricated, the §8.1 exposure narrows for those spells (the selector shouldn't exist)
  AND the tables are data errors on their own — either way, book-check + owner ruling.
- **(d) 5e Sleep row internal contradiction** — description = the 2014 HP-pool model
  ("Roll 5d8 … hit points of creatures", no save mentioned — verified), automation block
  = the 2024 WIS-save model (`saveType: 'WIS'`, `effects.fail: incapacitated`,
  concentration duration). sleepHandler's WIS stamp matches the AUTOMATION block, not the
  description. One of the two faces is wrong for the 5e ruleset — data-lane adjudication.
- **(e) 5e `higher_level` texts** (Banishment, Charm Person, Charm Monster, Command,
  Hold Monster, Sleep, Confusion, Mass Suggestion, Dominate ×3, Tasha's) were read at
  current bytes; no internal contradiction found, but book-verification belongs to the
  data lane before any migration.

### 8.3 CLASS A candidates (B5-13 no-fallback family — auto-dispatch class; out of this
pass's fence, reported for triage)

- **(a) counterSpellHandler.js:49 + :162** — `(action.spell?.isUpcast &&
  action.spell?.upcastLevel) || action.spell?.level || 3` — the `|| 3` tail FABRICATES a
  level-3 fallback on a corrupt row (validate-first is the family law — the #1218
  sibling-tail census in useSimpleSpellHandlers.js:78-98 is the template).
- **(b) MassSuggestionModal.jsx:487** — `slotLevel: slotLevel || 6` — fabricates a
  level-6 (the spell's base) fallback on a falsy slotLevel prop. In THIS pass's fence
  (caller-lane file) but a different defect family than S192 — flagged, not fixed, per
  "fix only proven under-level lanes".

### 8.4 Notes / corrections to the queue line

- **"~15 callers" undercounted**: exhaustive census = 39 call sites / 38 files (§3).
- **"its ~15 callers' configs carry no slot level"** — CONFIRMED and stronger: the config
  SHAPE itself (damageRollback.js:175) has no level field, so no caller CAN carry one
  today; threading requires a config+row change in the producer (damageRollback.js —
  outside this pass's caller-file fence) + per-lane config sources (§8.1b).
- **Two memory-based suspicions were falsified by the data before filing** (verify-first
  payoff): (1) "Friends/PWS/Imprisonment stamp saves on no-save spells" — the row
  descriptions DO mention saving throws in both rulesets; no B2-3 finding. (2) "sleepHandler
  stamps a save the 5e spell lacks" — the 5e row's own AUTOMATION block authors the save
  (the description is the contradicting face — §8.2d, filed as data, not handler).
- #1214 follow-ons 1 (auto-miss trigger gate) and 2 (feat rows) remain open (control-file
  adjudications, untouched). The Maze no-save stamp shape is adjudicated + pinned
  (mazeHandler.js:108-131 comment) — no action.
- The deferral clause fired for exactly one lane (§5, SaveAttackAoeModal) — and even that
  one needed no this-pass fix.

## Files touched (fence audit)

**NONE.** Zero source files, zero test files, zero data files, zero campaign data. This
pass is a census whose binding-filter reach is empty: the honest output is the record
(§3 table + §8.1 owner scope call), not an edit. Git read-only (no git commands). Controls
green at current bytes (§7, 228/228). In-flight lanes #1246/#1247 untouched.