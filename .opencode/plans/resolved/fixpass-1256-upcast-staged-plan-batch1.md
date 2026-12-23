# fixpass #1256 — S225 upcast staged-plan BATCH 1 (producer prerequisite + the cleanest lanes)

**Queue line:** S225 (staged-plan batch 1 of the #1253 payment-seam trace's plan). The trace
(#1253) proved the exposure: the economy charges the upcast slot (`createConfirmHandler` →
`prepareSpellCast` at `pending.spell.upcastLevel`, SP-005 unpaid-refusal, paid-level skip
refund) while the stamp-side context resolves BASE. This batch lands (1) THE PREREQUISITE —
the `storeSpellLastAttack` producer level face — and (2) the two cleanest lanes: ANIMAL
FRIENDSHIP (2024, SP-002/CLA-086 carrier) and DOMINATE ×3 (5e, both payment lanes).

**VERDICT: LANDED.** The producer carries an optional `overchannelSpellLevel` config face;
AF + Dominate (one shared handler — see §2 correction) thread the PAID level into the stamp.
7 new pins (3 producer + 4 lane falsifiers), ZERO flipped, ZERO deleted. Every falsifier is
mutant-proved (6/6 red on revert; §5). The unthreaded byte-identity criterion is PROVED
static + empirically (§1) — and the batch's literal `?? null` glyph was EMPIRICALLY REJECTED
at the producer: it stamps a `null`-valued key onto every row and reddens the fence-external
exact-row pin `stinkingCloudHandler.test.js:365`; the conditional face is the unique shape
that satisfies the batch's byte-identity criterion inside the fence (§1.3 — full evidence).

Verify-first at current bytes throughout. In-flight lanes untouched (#1254: d20RollComputation.js,
giantAncestryTraits.js, counterSpellHandler.js, MassSuggestionModal.jsx; #1255: Precision
Attack). Git read-only (status/diff only). Code-only lane — no campaign data, no data files,
no timers (guard run: OK).

---

## 1. THE PREREQUISITE — `damageRollback.js` `storeSpellLastAttack` + the byte-identity proof

### 1.1 The change (damageRollback.js:173-203)

- JSDoc: `@param {number} [config.overchannelSpellLevel]` — the PAID slot level, threaded by
  upcast-aware lanes; the Counterspell resolver's priority-2 face.
- Config destructure: `overchannelSpellLevel` added.
- Row: `...(overchannelSpellLevel != null ? { overchannelSpellLevel } : {}),` stamped after
  `attackName` — the #1214 honest-null LAW in conditional form: the `!= null` guard lets an
  authored 0 (cantrip) ride, never collapses (#495/#613 law); an unthreaded caller's config
  carries no level → the key stays ABSENT → the resolver's `!= null` read makes absence the
  same honest fall-through to the attackName lookup.

### 1.2 Why the literal `?? null` glyph was rejected (empirical, not argued)

The batch's bracket — "`overchannelSpellLevel ?? null` [the #1214 honest-null idiom —
byte-identical for the ~34 unthreaded call sites; verify with the control batch — every
unthreaded caller's stamp stays byte-identical]" — carries TWO clauses that CONFLICT at the
row-shape level, and the fence makes the conflict resolvable only one way:

- The literal glyph (unconditional `overchannelSpellLevel: overchannelSpellLevel ?? null`,
  exactly #1214's handleNpcSaveDamage.js:682 form) puts a `null`-valued key on EVERY
  spell-save row. `toEqual` ignores `undefined` properties but NOT `null` — so every
  exact-shape row pin reddens.
- **Census (content-grep at current bytes):** exactly ONE test file pins a real producer row
  with exact equality — `stinkingCloudHandler.test.js:365-367` ("commit censuses" →
  `expect(writesFor('campaign', 'lastAttack')).toEqual([['campaign', 'lastAttack',
  lastAttackStamp, campaignName]])`, real damageRollback through the mocked store). The other
  6 real-producer files are `toMatchObject`/`objectContaining`/key-extraction safe (all
  checked at current bytes: damageRollback.test.js, slowHandler, hypnoticPatternHandler,
  mazeHandler, mazeHandler.edgeCases, greaseAreaSaveHandler.handle; the 2 remaining
  real-damageRollback importers — empoweredSpellService, truePolymorphService.apply — never
  touch a lastAttack row).
- **The glyph reddens it — measured:** with the literal glyph in place,
  `stinkingCloudHandler.test.js` → **1 failed | 66 passed (67)**, the failure diff showing
  `+ "overchannelSpellLevel": null` against the pinned row. That file is FENCE-EXTERNAL
  ("NEVER edit any other file") — the pin cannot be flipped here (#1214's flip precedent
  requires the edit in-fence).
- The batch states the byte-identity criterion TWICE (the bracket above + the final-summary
  requirement "the prerequisite byte-identity proof"), and the criterion is the END the glyph
  was a MEANS for. Criterion + fence → the conditional face governs. The `!= null` guard
  preserves every law the glyph carried: 0 rides (cantrip falsifier pin), absence = honest
  absence (never fabricated — B5-13), resolver fall-through unchanged.

### 1.3 The byte-identity proof for the unthreaded call sites

**Census (content-grep `storeSpellLastAttack\(` at current bytes):** 42 matches = 1 producer
definition + 2 test call sites (damageRollback.test.js) + **39 production callers** — 31
handler-lane (command, fear, holdMonster, friends, fleshToStone, sleep, hypnoticPattern,
tashasLaughter, massSuggestion, prismaticSpray, charmSpellUtils, faerieFire,
animalFriendship, slow, stinkingCloud, maze, rayOfEnfeeblement, crownOfMadness, suggestion,
imprisonment, compulsion, calmEmotions, powerWordStun, sleetStorm, confusion,
resilientSphere, banishment, otto'sDance, compelledDuel, dominate, webAreaSave) + 8 UI
(EyebiteEffectModal ×2, AOEConditionModal, TashasLaughterModal, SaveAttackAoeModal,
AreaEffectSaveFlow.utils, CalmEmotionsModal, MassSuggestionModal). The trace/batch said
"~34"; the current count is 39 callers. **2 threaded here (animalFriendship, dominate); 37
unthreaded remain byte-identical.**

**(a) Static:** none of the 37 unthreaded callers was edited (git diff = exactly the 8 fence
files, §6). Their configs carry no `overchannelSpellLevel` key → the destructure yields
`undefined` → `undefined != null` is false → the conditional spread adds NOTHING → the row is
byte-identical: no new key, in memory AND in the serialized/persisted JSON. (The literal
glyph would have added a `null` key — the measured red pin above.)

**(b) Consumer equivalence (all row-level readers inventoried by grep — none changes
behavior for an absent key):** `resolveGatedSpellLevel` (MonsterCardModal.jsx:1985) reads the
face with `!= null` → absence falls through to `isCantrip` → the attackName lookup = today's
behavior exactly; the helper-default resolver (MonsterCardHelpers.js:3101, TEST-ONLY) reads
`?? 0` → absence and null both yield 0. No consumer does a key-presence check
(`'overchannelSpellLevel' in row` / `hasOwnProperty` / `Object.keys` — grep-verified absent;
every other `overchannelSpellLevel` reference in src is the spell-cast CONTEXT surface —
savePath.js, noSavePath.js, handlePlayerSaveDamage.js, attackPostProcessing.js,
useLoggedDiceRollAttack.js — a different surface this change does not touch).

**(c) Empirical (the control batch):** the 7 real-producer test files — the COMPLETE
observable set (only 9 test files run the real damageRollback; 2 never touch the row; the
other 30 unthreaded callers MOCK `storeSpellLastAttack` as `vi.fn`, so the producer body
never executes in their tests and their pins pin the unchanged caller cfg by construction) —
all pass BYTE-IDENTICAL, including `stinkingCloudHandler.test.js`'s exact `toEqual` row pin
(the canary that reddened under the glyph — proving it discriminates and that the conditional
face passes it). Plus the named controls: #1214's stamping pins (handleNpcSaveDamage +
aoe-overlay), #1248's 12-file control scope, the SP-002/CLA-086 lanes
(useSimpleSpellHandlers.animalFriendship, cla086-upcast-slot, sp007-paid-slot-thread,
cla033-rider, skip-paid-gate) — ALL GREEN (§5).

## 2. The per-lane threads

**Producer face in scope:** `storeSpellLastAttack(campaignName, config)` now stamps
`overchannelSpellLevel` when the config carries one (§1.1). Both lanes below thread the
PAID level the services already resolve.

**(2) ANIMAL FRIENDSHIP (2024) — animalFriendshipHandler.js:156-168:** cfg gains
`overchannelSpellLevel: slotLevel` — the local `slotLevel` = `action.spellSlotLevel`, already
validate-first guarded at :149-152 (Class A #1077: loud refusal, zero writes on a slotless
row — a legal 0 flows through). The paid level rides the CLA-086 carrier: `runAnimalFriendship`
(useSimpleSpellHandlers.js:276-285, SP-002) reads `pending.metaCtx?.slotLevel ||
pending.spellLevel` and forwards it as `metaCtx.slotLevel` → the service
(animalFriendshipService.js:69) resolves it → `action.spellSlotLevel` = PAID. The trace's
in-family exception — the proven shape the gated five lack.

**(3) DOMINATE ×3 (5e) — dominateHandler.js:197-211:** cfg gains
`overchannelSpellLevel: action.spellSlotLevel`. **Trace correction:** the trace's seam table
said "cfg line ×3 — three handler files"; at current bytes ALL THREE spells share ONE handler
(automation/index.js:542-544 maps `dominate_beast`/`dominate_monster`/`dominate_person` →
`handleDominate`) — ONE cfg line covers the trio (cleaner than the trace assumed).
`action.spellSlotLevel` is the service-resolved PAID level in BOTH payment lanes (trace §2
table): generic lane (b) — SP-007 stamps `metaCtx.slotLevel` before onExecute →
dominatePersonService.js:64-70 `resolveSlotLevel` returns it; metamagic lane (c) —
`modifiedSpell.level` IS the effective level (the dead `useMetamagicHandler` :58-60 stamp is
NOT relied on, per the trace's risk #2). A slotless dispatch row (no producer in any current
lane — the three services throw validate-first when both slot faces are missing) yields
`undefined` → the producer's honest-absent face → resolver fall-through — never fabricated.

**Selector-upcastability data backing (read-only disk dump at current bytes):** Animal
Friendship 2024 level 1, ladder {1..9 "N targets"}; Dominate Beast 5e level 4, ladder
{4..9}; Dominate Person 5e level 5, ladder {5..9}; Dominate Monster 5e **level 8**, ladder
{8,9} (note: the monster row's base is 8, not 9 — its upcast rung 9 is a real production
state). All four selectors arm; paid > base is reachable on every threaded lane.

## 3. Pins — flipped / added (nothing deleted, nothing flipped)

**Added (7):**

- `damageRollback.test.js` — new describe `overchannelSpellLevel stamp (#1214 honest-null
  law)`:
  1. **upcast falsifier** — a threaded config (`overchannelSpellLevel: 5`) rides the row at
     the PAID level (`toBe(5)`). MUTANT-A RED on producer revert.
  2. **cantrip falsifier** — an authored 0 rides, never collapses (`toBe(0)` — the `!= null`
     guard, the `||`-tail falsifier).
  3. **unthreaded control** — no config level → `'overchannelSpellLevel' in entry` is
     `false` — the row stays byte-identical for the 37 unthreaded call sites (the
     byte-identity law pinned; also documents WHY the literal glyph is not the shape).
- `animalFriendshipHandler.test.js` — 4. **upcast falsifier**: an upcast action (paid
  `spellSlotLevel: 2` + spell face carrying the disk-true base `level: 1`) stamps
  `overchannelSpellLevel: 2` — a `spell.level` read would stamp 1 and redden. MUTANT-B RED.
- `dominateHandler.person.test.js` — 5. **upcast falsifier**: `makeServiceShell(6)` (paid 6)
  vs the REAL 5e disk row's base (level 5) stamps 6. MUTANT-C RED.
- `dominateHandler.beast.test.js` — 6. **upcast falsifier** (exact cfg, the file's idiom):
  paid 6 vs the fixture spell face's base 4 stamps 6. MUTANT-C RED.
- `dominateHandler.monster.test.js` — 7. **upcast falsifier** (exact cfg): `makeServiceShell(9)`
  (paid 9) vs the real disk row's base (level 8) stamps 9. MUTANT-C RED.

**Controls — byte-identical, unmodified, run, all green:** the producer suite's 2 existing
pins (`toMatchObject`); AF 'stores spell last attack with aoe scope' (`objectContaining`);
person :181 (`objectContaining`); beast :194 + monster :166 (EXACT cfg pins — they pass
unmodified because vitest's `toHaveBeenCalledWith` uses `toEqual` semantics, which ignore
`undefined` properties: the slotless fixtures thread `overchannelSpellLevel: undefined`, and
the producer's `!= null` guard makes that honestly absent — verified empirically, not
assumed); `stinkingCloudHandler.test.js:365` (the exact-row canary — the byte-identity proof
itself); #1214's stamping pins + #1248's 12-file scope + the SP-002/CLA-086 lanes (§5).

## 4. The resolver composition (controls — unchanged, read-only)

`resolveGatedSpellLevel` (MonsterCardModal.jsx:1982-1989) priority: `spellLevel` →
`overchannelSpellLevel != null` → `isCantrip === true` → attackName lookup. A threaded
upcast row now resolves at priority 2 = the PAID slot (a Dominate Person cast at 6th level is
a 6th-level spell for Counterspell — SRD 5.1's upcast leg, #1214 §2's book cite); an
unthreaded row resolves at the lookup = base = today. The #1209/#1211 guards stay armed
(a genuinely missing level still refuses loudly); the #1211 boundary comment's
"no production lastAttack writer stamps spellLevel" remains true — `overchannelSpellLevel`
is the canonical stamped face (MonsterCardModal.jsx:1971-1972).

## 5. RAW vitest numbers (scoped, never the full suite)

```
1. BASELINE (pre-edit — 28 files: 6 affected + #1214 pins + #1248 12-file scope +
   SP-002/CLA-086 lanes + 6 real-producer canaries):
    Test Files  28 passed (28)
         Tests  399 passed (399)
      Duration  2.21s

2. LITERAL GLYPH CANARY (producer with the unconditional `?? null` — stinkingCloud +
   damageRollback):
    Test Files  1 failed | 1 passed (2)
         Tests  1 failed | 66 passed (67)
   → stinkingCloudHandler.test.js "successful saves: zone + lastAttack commits…" RED;
     diff: + "overchannelSpellLevel": null  (the fence-external exact-row pin — the
     glyph's rejection evidence, §1.2)

3. CONDITIONAL FACE — affected + canaries (12 files: producer suite + AF + dominate ×4 +
   stinkingCloud/slow/hypnoticPattern/maze/maze.edgeCases/greaseAreaSave):
    Test Files  12 passed (12)
         Tests  207 passed (207)
      Duration  1.10s

4. MUTANT RUN (all three mutants applied at once — producer spread reverted [A],
   AF cfg line reverted [B], dominate cfg line reverted [C]; 5 files):
    Test Files  5 failed (5)
         Tests  6 failed | 103 passed (109)
   → exactly the 6 falsifiers RED: producer upcast + cantrip (A); AF falsifier (B);
     person + beast + monster falsifiers (C). The unthreaded byte-identity control
     stayed GREEN (it pins absence, not the stamp). All three mutants restored
     byte-identical (git diff verified — §6).

5. FINAL FULL SCOPE (same 28 files as the baseline, post-fix):
    Test Files  28 passed (28)
         Tests  406 passed (406)      [+7 = the 3 producer pins + 4 lane falsifiers]
      Duration  1.94s

6. npx eslint <the 8 edited files> --max-warnings 0
   → LINT_CLEAN (0 errors, 0 warnings)

7. node .opencode/plans/no-timers-guard.mjs
   → OK — 53 timer sites, all benign UI categories (no timers added).
```

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

1. **[DOCUMENTED DECISION — this pass] The producer's row face is CONDITIONAL, not the
   literal `?? null` glyph.** The glyph empirically reddens the fence-external exact-row pin
   (`stinkingCloudHandler.test.js:365`, §1.2 measured) and the batch's byte-identity
   criterion governs. If the owner later wants the unconditional-null surface (the #1214
   literal shape), the treatment is the #1214 §4 precedent: flip the producer to
   `overchannelSpellLevel: overchannelSpellLevel ?? null` + flip the stinkingCloud pin to the
   new row shape — a FENCE-EXTERNAL edit, so it needs its own dispatch + ruling. Until then
   the conditional face is the landed law; the resolver reads both forms identically
   (`!= null`).
2. **[TRACE CORRECTION — informational] "Dominate ×3 — cfg line ×3 / three handler files" is
   stale:** at current bytes one shared handler (`dominateHandler.js`,
   automation/index.js:542-544) covers all three — one cfg line landed for the trio. The
   later-batch checklists that count handler files should re-census before dispatch.
3. **[DATA NOTE — informational] Dominate Monster 5e's disk row is level 8** (ladder
   {8:'1_hour', 9:'8_hours'}) — its paid-9-vs-base-8 falsifier is a real production state.
   No data question raised (the row matches the 5e book); noted only so later passes do not
   mis-cite it as a 9th-level spell.
4. **[LATER BATCHES — the trace's checklist, NOT touched here]** (batch directive + trace §7):
   - **Step 3 — Tasha's modal face:** `TashasLaughterModal.jsx:228` cfg from the in-scope
     `spellSlotLevel` prop (the payload always carries it — the service throws validate-first
     upstream; trace §3/§6.1 — Tasha's is NOT gated). The handler lane
     (`tashasLaughterHandler.js:173`) gets NOTHING — no upcast producer exists there
     (honest absence; trace §5).
   - **Step 4 — SaveAttackAoeModal face:** cfg from the in-scope `overchannelSpellLevel` prop
     (`SaveAttackAoeModal.jsx:2000-2008`; the payload already carries the resolved level —
     savePath.js:167, trace §6.2; the monster-card rows opt out via `storeLastAttack: false`).
     The prop's `= 1` default floor (:1836) is a separate Class A follow-up, NOT this plan.
   - **Step 5 — the gated five/six:** charm ×2 (`charmSpellUtils.js:262`), holdMonster
     (`holdMonsterHandler.js:165` — carries BOTH Hold Monster and 2024 Hold Person),
     banishment (`banishmentHandler.js:278`), confusion (`confusionHandler.js:161`) — handler
     cfg from `action.spell.upcastLevel ?? action.spell.level` (the CLA-312 face rides every
     one of these actions; NO runner changes required — trace §5/§7 step 5's recommended
     route). Confusion's non-gated leg stamps the same cfg and resolves via the same
     `action.spell` face (trace risk #5).
   - The prerequisite (this batch) unblocks all of them: the producer face is landed + pinned.
5. **[INFORMATIONAL — out of fence] Confusion's non-gated leg** (`confusionService.js:30`)
   still carries the silent `|| spell.level` idiom with no validate-first throw (trace risk
   #5 — reported by the trace, unchanged here; the G-lane runner is the live path).
6. **[INFORMATIONAL — control surface] The beast/monster exact cfg pins** pass unmodified
   only under vitest's `undefined`-ignoring `toHaveBeenCalledWith` semantics — a pinned
   behavior of the test framework, verified empirically this pass. If a future vitest major
   changes that, those two pins (and any future exact cfg pin on a threaded lane with a
   slotless fixture) are the canaries.

## Files touched (fence audit)

- `src/services/automation/common/damageRollback.js` — JSDoc + destructure + the row face
  (the prerequisite). Nothing else in the file.
- `src/services/automation/common/damageRollback.test.js` — 3 new pins (new describe). No
  existing pin modified or deleted.
- `src/services/automation/handlers/spells/animalFriendshipHandler.js` — ONE cfg line.
- `src/services/automation/handlers/spells/animalFriendshipHandler.test.js` — 1 falsifier.
- `src/services/automation/handlers/spells/dominateHandler.js` — ONE cfg line (covers ×3).
- `src/services/automation/handlers/spells/dominateHandler.person.test.js` — 1 falsifier.
- `src/services/automation/handlers/spells/dominateHandler.beast.test.js` — 1 falsifier.
- `src/services/automation/handlers/spells/dominateHandler.monster.test.js` — 1 falsifier.
- **EIGHT files, all in-fence.** Nothing else edited (git diff verified — the working tree's
  other changes belong to sibling passes). In-flight lanes untouched (#1254, #1255).
  MonsterCardModal.jsx / MonsterCardHelpers.js / the runner specs NEVER edited (controls).
  Git read-only (status/diff only — no commit/checkout/stash). No campaign data (code-only
  lane — test-campaign not needed). No timers, no data files.
