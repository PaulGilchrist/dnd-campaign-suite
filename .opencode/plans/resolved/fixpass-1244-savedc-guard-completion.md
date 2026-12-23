# fixpass #1244 — S218: savePrompt.js:42 CON-fallback B5-13 guard completion + the two pin legs (SEQUENCE COMPLETE: S211/S216/S218)

**Executor:** LOCAL subagent (leaf), fixpass #1244. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S218 — #1242's follow-on 1, the banked Class A auto-dispatch SHAPE (fence extended per the dispatch).
**Predecessor record read at current bytes:** `.opencode/plans/fixpass-1242-radiance-guard-completion.md` — the banked guard shape [step (2)'s probe evidence: the exact B5-13 shape, the dependency map — the :105 pin + the seam-parity pin :692-720 are the ONLY fallback dependencies; the falsifier passes under the guard] + the Radiance authoring [saveAbility:'WIS' landed, live roll 8+WIS+prof].
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run. The guard under B5-13; the fixture migration under the no-legacy law ("test fixtures that pin a legacy shape are updated with the migration").

---

## FENCE (honored — exactly 3 source files edited + this record)

`savePrompt.js` + `savePrompt.test.js` + `radianceOfDawnHandler.test.js` [the fence extension #1242's follow-on 1 names]. NEVER touched: conditionEffects.js + charSummaryCalc + openHandTechniqueHandler.js + the ma1569/ma1012 tests (#1241), CharBonusActions.jsx (#1243), `public/data/**` (#1242's classes.json authoring + the other in-flight passes' dirty files), `public/campaigns/**`.

---

## VERIFY-FIRST (current bytes, pre-edit)

- 5e Radiance row (`public/data/classes.json:2782`): `saveType:'CON'` + **`saveAbility:'WIS'`** + **NO `saveDc`** — #1242's authoring on disk. The 2024 twin (`2024/classes.json:2863`): `saveDc:'ability'` + `saveAbility:'WIS'`. Both read at current bytes.
- `savePrompt.js:41-47` — the `|| 'CON'` tail intact (the #1242 probe's revert held; git-diff CLEAN at pass start).
- `savePrompt.test.js:105` — the CON-default `it.each` row intact ("defaults to CON ability when saveAbility is not set", mod 2 → 13, 'CON').
- `radianceOfDawnHandler.test.js:692-720` — the seam-parity fixture intact: `makeAction({ saveDc: undefined, saveAbility: undefined })`, DC 9 (CON-fallback face), raw 9 → success → half 10.
- Git baseline: HEAD `9c3e252b6` (#1242's record); `savePrompt.test.js` carried #1238's +66 / #1242's +49 uncommitted (+115 total, preserved verbatim); the other two fence files CLEAN.

---

## THE THREE LEGS (landed in dispatch order, one pass)

### (a) Seam-parity fixture migrated to the POST-authoring disk shape — LANDED

`radianceOfDawnHandler.test.js` :692-720 (cites verified at current bytes pre-edit):

- `makeAction({ saveDc: undefined })` — the base fixture's `saveAbility:'WIS'` rides through; the fixture now MIRRORS THE CURRENT 5e ROW (no saveDc + WIS). The pre-authoring `saveAbility: undefined` override is DELETED (no-legacy: the fixture stops mirroring the removed shape).
- Modal-announce DC **13** = 8+WIS 2+prof 3. The asymmetric WIS+2/CON−2 stats now discriminate the OTHER direction: the retired CON-fallback face 9 AND the guard's sentinel 10 both fail the pin.
- Confirm leg: raw roll 9 (`Math.random` 0.42, unchanged) → 9 < DC 13 → **FAILED → full damage 20** (`success: false, roll: 9, total: 9, saveBonus: 0, damage: 20, newHp: 10`); description `'(9+0=9 vs DC 13)'`. The seam-parity INVARIANT holds: both seams feed buildSaveDc the SAME coerced input (WIS via the authored face) — and under the retired CON-fallback face (DC 9) the same roll would have SUCCEEDED (half 10): the outcome itself discriminates.
- The error-path console check (`not.toHaveBeenCalledWith('no saveDc defined')`) kept — the invariant's "never the error path" leg.
- Comments updated to the post-authoring truth (the row's PHB Channel Divinity DC rule; the discrimination map 13/9/10). The `makeAction` header comment (:99-102) fixed: "The 5e row omits saveDc but authors saveAbility 'WIS' (#1242)".

### (b) The B5-13 guard landed in savePrompt.js — LANDED (the EXACT banked shape)

`savePrompt.js` buildSaveDc, the `auto.saveDc === 'ability'` branch — the banked #1242 code block, byte-for-byte in code:

```js
if (!auto.saveAbility) {
    console.error(`[buildSaveDc] automation "${auto.type || 'unknown'}" declares saveDc 'ability' but authors no saveAbility — refusing to fabricate a CON default.`);
    return 10;
}
let ability = auto.saveAbility;
```

Validate-first + loud `console.error` + honest refusal with this function's own error-sentinel idiom (the trailing no-saveDc `console.error` + `return 10`) + ZERO writes (pure computation). The array-first leg stays live (combat_superiority `['STR','DEX']` rows — pinned at the it.each array row). The `|| 'CON'` tail is GONE (residue-grep verified). One comment-level deviation from the banked block, documented: the banked comment cited the sentinel idiom at "(:57-58)" — its line numbers AT BANK TIME; post-landing the idiom sits at :68-69 (verified by reading the landed file), so the cite reads "(:68-69)". Code shape unchanged from the bank; the probe-validated behavior is identical.

### (c) The savePrompt.test.js:105 pin flipped strongest-form — LANDED

The `it.each` row `['defaults to CON ability when saveAbility is not set', { saveDc: 'ability' }, 2, 13, 'CON']` REMOVED from the table (its shape is incompatible with the guard's contract — it asserted the fabricated face) and replaced by a standalone pin in its place:

```js
it('refuses a typeless row — sentinel 10 + loud console.error + ZERO ability lookups (the retired CON default is gone)', () => {
    ...
    expect(dc).toBe(10);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('no saveAbility');
    expect(getAbilityModifier).not.toHaveBeenCalled();
    ...
});
```

Strongest form — decisive against ALL THREE fabrication faces: the old CON face **13** (8+2+3 — and it ASKED for 'CON', failing the zero-lookups leg), any silent-0 fabrication (**a lookup returning 0 lands 11, not 10** — and every lookup-based number is excluded outright by the zero-lookups leg), and a silent return-10 (fails the console.error leg). The other three it.each rows (STR string / ['STR','DEX'] array / INT negative) kept unchanged — the authored-face contract. Test count net-unchanged (4 table rows → 3 rows + 1 standalone). #1216/#1238 precedent; the M1-proven falsifier shape banked in #1242.

---

## RE-CENSUS PROOF — the fallback now has ZERO dependencies (banked map, re-run at current bytes)

### Disk-row census (recursive node-walk of `public/data/**`, this pass)

**49** `saveDc:'ability'` blocks → **5 off-fallback** (no `saveAbility`) — IDENTICAL to #1242's census, each lane-verified at current bytes:

| Row | Lane that keeps it off the fallback |
|---|---|
| avenging_angel ×2 (`classes.json[6].subclasses[2].class_levels[4]` + `2024/classes.json[6].majors[3].features[3]`) | avengingAngelHandler.js:189 hardcodes `buildSaveDc({ saveDc:'ability', saveAbility:'Charisma' }, …)` — the disk row never reaches the branch |
| reaction_damage (`2024/classes.json[5].majors[0].features[0]` — Hand of Harm) | reactionDamageHandler.js:809 stamps `saveAbility` BEFORE buildSaveDc at :810 |
| resilient_sphere ×2 (`spells.json[262]` + `2024/spells.json[256]`) | resilientSphereService.js:21/:31 synthesizes a NUMERIC saveDc envelope — buildSaveDc receives the numeric branch, never the disk block |

The 5e Radiance row is absent from BOTH lists by design (authors no saveDc; the handler's `?? 'ability'` synth carries the authored WIS — verified on disk this pass).

### Code-synth census (every `saveDc:'ability'` producer in src/, non-test — all verified at current bytes)

All stamp `saveAbility` alongside (or never reach the ability branch): versatileTricksterHandler.js:91 (DEX) + :119-120 (DEX) · celestialRevelationHandler.js:129-131 (CHA — the CLA-239 picker lane) · postCastRiderService.js:125-127 (CHA) · rules-fightingStyles.js:225-227 (`['STR','DEX']`) · tempTeleportHandler.js:223 (WIS hardcoded) · avengingAngelHandler.js:189 (Charisma hardcoded) · reactionDamageHandler.js:809-810 (stamp) · telekineticShoveHandler.js:153 (stamp) · bonusAttacksHandler.js:683/:690 (`|| 'WIS'` stamp — S207 family, truthy) · massFearHandler.js:61 (`|| 'WIS'` stamp — S207 family, truthy; observed this pass) · the automationInfoBuilder envelopes (attack.js:55 `|| 'STR'`, :118 defaults, :186 `|| 'WIS'`; reaction.js / core-handlers.js `|| 'CHA'/'WIS'`; psionic.js:68 `|| 'INT'`; save.js:29/:150; sorcery.js:30 — all stamp truthy or resolve via `getSaveDc`, a DIFFERENT lane) · the attack_rider envelope (attack.js:159-160) keeps `saveDc: null` HONEST ABSENCE (error path, not the ability branch) · the combatSuperiority token passthroughs (dispatchers.js:116, combatSuperiorityQueries.js:136 — the rows author `['STR','DEX']`).

### Test fixtures reaching buildSaveDc with `'ability'` + NO saveAbility

ONLY the two this pass retired: savePrompt.test.js:105 (flipped — now asserts the refusal) and the pre-migration seam-parity fixture (migrated). The near-misses verified NOT dependencies: savePrompt.test.js:160 (`buildSaveDc({saveDc:'ability'}, null)` — the :37 playerStats-null guard fires BEFORE the ability branch) · 5e-traits.test.js:172 (the typeless Breath Weapon fixture reaches `raceRules.getTraits` ROUTING only — never buildSaveDc) · automationInfoBuilder/sorcery.test.js:230 (`dc` is the `getSaveDc` lane via automationExpressions.js — NOT buildSaveDc; the `|| 'CHA'` tail there is the S207 family, out of fence).

### Falsifier

The #1242 falsifier (savePrompt.test.js — the disk-canon Radiance row through the handler's exact synth input → 16 = 8+5+3, called with 'WIS' never 'CON') **PASSES under the guard** (43/43 run): the authored Radiance row is guard-independent — the authoring did its job, exactly as the banked map predicted.

---

## MUTANT EVIDENCE (all reverted; residue-grep clean)

| Mutant | State | Run | RAW | Reading |
|---|---|---|---|---|
| **M1** | Guard REVERTED (`\|\| 'CON'` tail restored), pins as landed | savePrompt + radianceOfDawn | **1 failed / 42 passed (43)** | The flipped :105 pin REDS (dc 13 ≠ 10; getAbilityModifier called with 'CON'; console.error never fires) — it is the guard's pin. The migrated seam-parity pin stays GREEN — guard-INDEPENDENT by design (#1242's authoring; 'WIS' rides the truthy leg either way). |
| **M2** | Fixture authored-leg REVERTED (`saveAbility: undefined` — the pre-authoring shape), guard ON | radianceOfDawn only | **1 failed / 25 passed (26)** | The seam-parity pin REDS (sentinel 10 + console.error vs expected 13; the description renders DC 10). The fixture's WIS leg is LOAD-BEARING: reverting to the pre-authoring shape reddens — the no-legacy migration is enforced (the fixture no longer mirrors the removed shape). |
| **M3** | COMBINED revert — guard reverted + fixture pre-authoring shape | savePrompt + radianceOfDawn | **2 failed / 41 passed (43)** | **EXACTLY the two named pins redden — nothing else in the 43-test set.** The dependency map holds: the :105 pin + the seam-parity pin are the only load-bearing pair of the guard/fixture complex; the fallback/guard has ZERO other dependencies. |

**Note on the dispatch's mutant sentence** ("reverting the guard reddens the :105 pin + the seam-parity pin"): under a GUARD-ONLY revert the migrated seam-parity pin stays green — the migration made it guard-independent (the dispatch's own re-census line: "the authored Radiance row is guard-independent"). The banked map's "both pins redden" was #1242's PROBE state (guard ON + both pins pre-migration: 2 failed / 41 passed, recorded there). The post-flip mirror of that probe is **M3**: reverting the guard + the pre-authoring shape the guard exists to protect reddens exactly those two pins. Both directions recorded raw above; the map holds in its evolved form (the only pin that now depends on the guard is the flipped :105 pin; the seam-parity pin depends on the post-authoring fixture shape under the guard).

**Residue:** post-mutant restore verified — `grep "saveAbility || 'CON'" savePrompt.js` EMPTY; `grep "saveDc: undefined, saveAbility: undefined" radianceOfDawnHandler.test.js` EMPTY; `git diff savePrompt.js` = exactly the banked guard (+11/−1); final consolidated re-run green (below).

---

## PINS flipped/added (strongest form — never delete-a-test-to-pass)

| # | File | Action |
|---|---|---|
| 1 | savePrompt.test.js :105 row (the "defaults to CON ability" it.each row) | **FLIPPED** — removed from the table, replaced by the standalone strongest-form refusal pin (sentinel 10 + console.error ×1 + `toContain('no saveAbility')` + ZERO ability lookups). Decisive against the old CON face 13, silent-0 fabrications (11 ≠ 10 + the zero-lookups leg), and a silent return-10. Test count net-unchanged. |
| 2 | radianceOfDawnHandler.test.js :692-720 (the seam-parity fixture) | **MIGRATED** — post-authoring disk shape (`makeAction({ saveDc: undefined })`, WIS rides through), DC 13 both seams, confirm leg raw 9 → FAILED → full 20, `'(9+0=9 vs DC 13)'`. The pre-authoring `saveAbility: undefined` override DELETED (no-legacy). |
| 3 | radianceOfDawnHandler.test.js :99-102 (makeAction header comment) | **COMMENT ACCURACY** — "The 5e row omits saveDc/saveAbility entirely" → "omits saveDc but authors saveAbility 'WIS' (#1242)". |
| 4 | savePrompt.test.js #1238 races-block comment tail | **COMMENT ACCURACY** — "The CON fallback itself STAYS … the guard is STILL blocked" → the fallback is RETIRED (#1244), the seam-parity fixture migrated with the guard, NO pin depends on the fallback. |
| 5 | savePrompt.test.js #1242 falsifier comment tail | **COMMENT ACCURACY** — "the behavioral leg falls back to CON (12, not 16)" → "now meets the #1244 B5-13 guard's refusal (sentinel 10 + console.error, zero lookups — not 16)". |
| — | savePrompt.js | **GUARD LANDED** — the banked B5-13 shape (+11/−1 vs HEAD; the comment's sentinel-idiom cite updated from the bank-time :57-58 to the landed-verified :68-69 — code shape byte-identical to the bank). |
| — | savePrompt.test.js :160 (`{saveDc:'ability'}, null` → 10) | **KEPT** — the playerStats-null guard (:37) fires BEFORE the ability branch; guard-independent by construction. |

Zero tests deleted-to-pass: the :105 it.each row became a standalone pin with MORE assertions (4 → 4 tests, stronger contract); the seam-parity fixture migrated with the same assertion count.

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Directly affected, landed state: savePrompt (flipped pin) + radianceOfDawnHandler (migrated fixture) | 2 | 43 | **0** |
| 2 | Consolidated controls — #1242's full 23-file set (#1238/#1242 landed pins + #1233 save-DC lanes: forcecageService/fleshToStoneService/spellThief/auto-resolved-save/consumerless-resolution/save-result-attribution + CLA-239 picker pins: necroticShroud/celestialRevelation/saveAttackHandler.handle/handle-2/spend-on-confirm/CharActions.automation + savePrompt siblings: drain-evict/drop-pending/dismiss-detach/log-save-dismissed/retire-echo-detector/savePromptConsequence + warpingImplosion/forcecageHandler + CharActions.spellDisplay) | 23 | 359 | **0** |
| M1 | MUTANT — guard reverted, pins as landed | 2 | 43 | **1** (the flipped :105 pin reddens as designed) |
| M2 | MUTANT — fixture authored-leg reverted, guard ON | 1 | 26 | **1** (the seam-parity pin reddens as designed) |
| M3 | MUTANT — combined revert (guard + fixture shape) | 2 | 43 | **2** (EXACTLY the two named pins; the map) |
| F | FINAL restored consolidated re-run (post-mutant-restore) | 23 | 359 | **0** |

- **Lint:** `npx eslint src/services/automation/common/savePrompt.js src/services/automation/common/savePrompt.test.js src/services/automation/handlers/class-cleric-paladin/radianceOfDawnHandler.test.js --max-warnings 0` → CLEAN (exit 0, run twice — pre-mutant and post-restore).
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged).
- **Files changed (exactly 3 — all in-fence):** `savePrompt.js` (+11/−1 — the guard) · `savePrompt.test.js` (the flip + 2 comment accuracies; stacks on #1238/#1242's preserved +115) · `radianceOfDawnHandler.test.js` (the migration + 1 comment accuracy).
- **Fence honored:** no other file touched; #1241's lanes (conditionEffects.js + charSummaryCalc + openHandTechniqueHandler.js + ma1569/ma1012 tests) UNTOUCHED; #1243's CharBonusActions.jsx UNTOUCHED; `public/data/**` UNTOUCHED this pass (classes.json's dirty state is #1242's authoring + the other in-flight passes'); `public/campaigns/**` never touched; git read-only.

## GIT STATE NOTE (for the orchestrator's checkpoint)

HEAD `9c3e252b6`. At pass start: `savePrompt.js` CLEAN (#1242's probe revert held) · `savePrompt.test.js` carried #1238's +66 / #1242's +49 UNCOMMITTED (preserved verbatim; this pass's hunks stack on top) · `radianceOfDawnHandler.test.js` CLEAN. The working tree carries other in-flight passes' changes — untouched; my 3 files are git-diff-verified distinct.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[S207 family — carried from #1242, unchanged] the stamp-tail fabrication family:** the guard landing does NOT close S207 — the producer tails fabricate BEFORE buildSaveDc's seam, so the guard never sees them. Members re-verified this pass: savePrompt.js `config.saveType || 'CON'` (now :76, line-drifted +11 by the guard) · reactionDamageHandler.js:809 · bonusAttacksHandler.js:683/:690 (`|| 'WIS'`) · **massFearHandler.js:61 (`|| 'WIS'`) — added to the census list this pass** · the builder envelopes (automationInfoBuilder/attack.js:55/:118/:186, reaction.js, core-handlers.js, psionic.js:68 `|| 'INT'`, save.js:29/:150, sorcery.js:30) + their downstream readers (useModalHandlers:481/:513/:537, psionicStrikeHandler:205, bonusAttacksHandler:424). S207's census must sweep them as one class.
2. **[Carried — #1242 follow-on 5, unchanged] CharBonusActions renders NO DC badge for automation rows** — display-completeness family; owner/future pass.
3. **[Observation — carried, #1238/#1242 records] the empty-array saveAbility edge** (`saveAbility: []` → `ability[0]` undefined → `getAbilityModifier(abilities, undefined)`) — pre-existing, zero disk rows, out of scope.
4. **[Queue note — orchestrator action] S218 COMPLETE** — the S211/S216 sequence (S216 authoring → S218 guard completion) is closed; `test-maintain-bugs.md` S218 can be marked done (the queue file is outside this fence).

---

## SUMMARY OF OUTCOMES

- **(a) LANDED** — the seam-parity fixture (:692-720) migrated to the POST-authoring disk shape: `makeAction({ saveDc: undefined })` (WIS rides through; mirrors the current 5e row), modal-announce DC 13, confirm leg raw 9 → FAILED → full damage 20, `'(9+0=9 vs DC 13)'` — the seam-parity INVARIANT (both seams feed buildSaveDc the SAME coerced input) holds on the book-true face; the pre-authoring `saveAbility: undefined` override deleted (no-legacy).
- **(b) LANDED** — the B5-13 guard in savePrompt.js in the EXACT banked shape: validate-first + loud `console.error` + honest refusal with the function's own error-sentinel idiom + ZERO writes; the `|| 'CON'` tail retired (residue-grep clean); the array-first leg live. The probe's zero-regression claim held under the full control battery (359/359).
- **(c) LANDED** — the :105 pin flipped strongest-form: sentinel 10 + console.error ×1 + ZERO ability lookups — decisive against the old CON face 13, silent-0 fabrications, and a silent return-10.
- **Re-census:** the fallback has ZERO dependencies (49/5 disk census identical to the bank; every code-synth producer stamps; the only typeless fixtures were the two retired this pass); the #1242 falsifier passes under the guard (the authored Radiance row is guard-independent).
- **Mutants:** M1 (guard-only revert) reddens the :105 pin; M2 (fixture-shape revert) reddens the seam-parity pin; M3 (combined) reddens EXACTLY those two and nothing else — the dependency map holds in its evolved form.
- **RAW: 6 scoped runs (2 landed + 2 consolidated 23/359 + 3 mutants) — 0 failed on every landed/final run · lint clean (3 files, --max-warnings 0) · no-timers OK · 3 in-fence files changed · zero tests deleted-to-pass · the S211/S216/S218 sequence COMPLETE.**