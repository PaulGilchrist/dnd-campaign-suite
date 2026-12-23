# Fixpass #1188 — Resistance End-State Bundle (S116 wiring + S154 trigger token)

**Executor:** LOCAL subagent, fixpass #1188. **Date:** 2026-12-22/23.
**Authority:** Class A/B charter (B5-13 no-fallback · B1-4 book-text corrections) + standing data-authorization (gated.md 2026-12-22). LEAF EXECUTOR (no subagents, git read-only, scoped vitest only).
**Queue lines:** S116 (O-5 gateResistance disk-menu wiring — #1176 follow-on #1) + S154 (Resistance cantrip trigger token [PP114]). The two halves are INDEPENDENT; both shipped this pass.
**Fence honored:** edited EXACTLY 3 source files — `src/hooks/combat/spellGates.js` + its 2 gate-lane test files (`useSpellMetamagicFlow.gate.test.js`, `useSpellMetamagicFlow.gate-two-stage.test.js`) — + this record. **ZERO data edits** (HALF 2 verdicts required none). In-flight lanes untouched: aura-of-purity/ConditionEffectBadges (#1180), spell.js/spellPreparationService (#1186), everything else in `git status`.

---

## HALF 1 (S116 — code wiring: gate reads the authored disk menu)

### Census (verify-first, current bytes)

- `gateResistance` (spellGates.js:820 pre-fix) armed the 2024 chooser with a **hardcoded** 11-type `damageTypes` constant (:832). #1176 S59[b] authored the byte-identical book-true menu onto the 2024 disk row (`public/data/2024/spells.json:11057-11069`), making the constant a laundering branch: a corrupt row lacking the authored face would still arm with the constant's menu.
- **Reuse shape located** (per dispatch): the #1131 PfE gate-lane twins in the SAME file — `resolveGateProtectionFromEnergyDamageTypes` (:759 pre-fix: `spell?.automation?.damageTypes`, non-empty array of non-blank strings, null = corrupt) + `refuseMissingGateProtectionFromEnergyDamageTypes` (:772 pre-fix: console.error + `logFeatureRefusal` W13=A row + popup, returns true = handled, ZERO writes, no-fallthrough). PfE's pending.damageTypes IS the primary production chooser menu (TargetSpellPopups renders it) — identical role for Resistance's pending.
- **pending.damageTypes consumers:** `TargetSpellPopups.jsx:518` → `SingleResistanceSelectionModal` (renders the menu). The two-stage lane (`useTwoStageHandlers.js:162`) synthesizes its OWN apply automation (`damageTypes: []` hardcoded — #1176-recorded, handler reads the `chosenDamageType` arg) — the gate menu feeds the CHOOSER, not the apply payload. Constant and disk menu are byte-identical (same 11 types, same order) → production behavior unchanged for the real disk row.
- **host-audit probe** (`spellGates.host-audit.test.js:277-284`): probes every gate with `playerStats` carrying NO `rules` field → 5e branch → no menu required → **stays green with zero edits** (no probe widening needed; the PfE #1131 probe-widening precedent applies only because PfE validates on ALL lanes — Resistance's validation is 2024-branch-only).
- **5e lane:** B1-3 owner ruling (2026-12-20) — save_bonus, NO chooser; the 5e disk row carries no damageTypes by design (#56 disk-token pin, `spellCastService.noformula-utility.test.js:521-533`). Validation is therefore 2024-branch-only.

### Fix (spellGates.js — post-edit line numbers)

1. **`resolveGateChooserDamageTypes`** (:763) — the PfE resolver GENERALIZED (renamed from `resolveGateProtectionFromEnergyDamageTypes`; body byte-identical; file-local, not exported — no external reference possible). Single implementation shared by BOTH chooser gates (no duplication — Code Simplicity law). Comment lineage: #1131 history + S116 wiring note (the retired :832 constant "laundered a corrupt row past the same law"; the disk row is the sole menu source, #1092 row-is-author lineage).
2. **`refuseMissingGateChooserDamageTypes`** (:779) — the PfE refusal GENERALIZED with a `fallbackName` parameter (popup copy ONLY — the display name for a nameless corrupt row; never menu data). PfE call site passes `'Protection from Energy'` → PfE refusal behavior BYTE-IDENTICAL (same console.error prefix, same `reason: 'damage_types_missing'`, same popup text, same `return true`). Resistance passes `'Resistance'` → refusal slug `resistance_refused` (refusalLog.js `featureSlug`).
3. **`gateProtectionFromEnergy`** (:798) — call sites updated to the shared names; behavior unchanged (its 2 pins at gate.test.js:381-398 pass unmodified).
4. **`gateResistance`** (:835) — the :832 hardcoded constant **RETIRED** (dead after rewiring — Code Simplicity). New shape: `is2024` hoisted above the target face; the 2024 branch resolves the disk menu through the shared validator **BEFORE** `getCsAndTargets` (PfE shape) so a corrupt 2024 row refuses unpaid on BOTH target faces — the no-fallthrough law (a corrupt row never falls through to the slot-spending generic lane); refusal returns true (handled, zero writes, loud console.error). The 5e save_bonus branch reads no menu and validates nothing (its row carries no damageTypes by design). B1-3 ruleset-awareness (rules-ABSENT defaults 5e, rules-helpers.js:8) unchanged.

### Pins (flipped to the FIXED behavior — strongest form, none deleted)

- **`useSpellMetamagicFlow.gate.test.js`** B1-3 block (:409-467 post-edit):
  - The old 2024 pin (row with NO automation → expected the constant's 11 types) would FAIL under the new wiring — flipped: the row now carries the disk face (`DISK_DAMAGE_TYPES`, mirroring `public/data/2024/spells.json`) and asserts the pending reads it.
  - **NEW** S116 row-read proof: a row whose authored menu is `['Fire', 'Cold']` (differs from the retired constant) → pending.damageTypes equals the row's array — proves the gate reads THE ROW, not a constant.
  - **NEW** S116 B5-13 refusal: 2024 row lacking the authored face → `pendingResistance` falsy + one `resistance_refused` / `damage_types_missing` W13=A row (the #1131 PfE twin idiom).
  - The two 5e pins (rules-ABSENT + explicit 5e → save_bonus, no damageTypes property) pass UNCHANGED — behavior identical.
- **`useSpellMetamagicFlow.gate-two-stage.test.js`** (3 flips, the PFE #1131 fixture idiom):
  - New `RESISTANCE_DAMAGE_TYPES` constant (mirrors the disk row) beside `PFE_DAMAGE_TYPES`.
  - Resistance two-stage flow fixture (:291-316 post-edit): `spellExtras: { automation: { damageTypes: RESISTANCE_DAMAGE_TYPES } }` — the fixture now carries the disk face the gate validate-first requires (same comment shape as the PfE fixture).
  - "Resistance has no stage-1 guard" test (:385 post-edit): same spellExtras threading.
  - The 5e-lane misfire pin (:402 post-edit) passes UNCHANGED (5e branch reads no menu).
- **Untouched & verified green:** `spellGates.host-audit.test.js` (dynamic probe — 5e branch), `useTwoStageHandlers.resistance.test.js` (lane owner — rigs pending directly, no gate access), `useSpellMetamagicFlow.handler-guards.test.js` (rigs pending directly).

---

## HALF 2 (S154 — data: trigger token book-verify, per row)

**Cold-disk probe (for the record):** `curl --max-time 2 http://localhost:80/` → **connection refused (exit 7)** — window OPEN. Moot: **zero data edits** resulted (both verdicts below), so no data half was blocked or shipped.

### Row 1 — 5e (`public/data/spells.json:8713-8743`) — **VERDICT: ALREADY CORRECT, NO EDIT (resolved-by-#56)**

**Current bytes:** `automation: { type: 'resistance_save_bonus', casting_time: '1 action' }` — **NO trigger field**, no damageTypes, no reductionExpression.

**S154 premise is STALE for this row:** the claim "both Resistance rows carry the trigger on their damage_reduction automation" describes the PRE-#56 state. Git evidence (read-only): `221c07a7d` ("Add automations to 5e json") added the token to the 5e file; **`b2fd2e1da` (#56, owner ruling — data-micros wave-85, 2026-12-20) removed it** and migrated the row to `resistance_save_bonus`. The migration is PINNED at `spellCastService.noformula-utility.test.js:521-533` — including `expect(row5e.automation.trigger).toBeUndefined()` and "The 2024 damage-reduction fields must NOT ride the 5e row". S154 was filed 2026-12-22 (PP114 conversion), AFTER #56 landed — the PP-audit worked from stale bytes.

**Book cite (2014 PHB p.272 / SRD 5.1, web-verified this pass — 10 sources byte-identical):** "You touch one willing creature. Once before the spell ends, the target can roll a d4 and add the number rolled to one saving throw of its choice. It can roll the die before or after making the saving throw. The spell then ends." — a SAVE BONUS, not damage reduction. Sources: DungeonLib (2014), justroll (SRD 5.1), farreachco (SRD), dndtoolkit (SRD 5.1), rpgstack, 5e-spellbook (2014), 5etools (PHB'14 p.272), dnd-wiki (SRD5), dnd5e grimoire, DDB (Basic Rules 2014 p.272). The row's own description matches the book byte-for-byte; the dndtoolkit 2014-vs-2024 table corroborates ("2014: adds to one saving throw … once, then the spell ends" vs "2024: reduces incoming damage … up to once per turn").

**Outcome:** the row is book-true as-is (save-bonus token, no trigger). No markers-only correction applies (there is no trigger to correct). No pin migration (the #56 pin asserts exactly this face).

### Row 2 — 2024 (`public/data/2024/spells.json:11027-11073`) — **VERDICT: KEEP-WITH-EVIDENCE (token is book-true, NOT a mis-tag)**

**Current bytes:** `automation: { type: 'damage_reduction', reductionExpression: '1d4', damageTypes: [11 book types — #1176 S59[b]], trigger: 'damage_taken_of_chosen_resistance_type', casting_time: '1 action' }`.

**Book cite (PHB 2024 p.312, web-verified this pass — 10 sources byte-identical):** "You touch a willing creature and choose a damage type: Acid, Bludgeoning, Cold, Fire, Lightning, Necrotic, Piercing, Poison, Radiant, Slashing, or Thunder. **When the creature takes damage of the chosen type before the spell ends, the creature reduces the total damage taken by 1d4. A creature can benefit from this spell only once per turn.**" Sources: DungeonLib (2024), DDB (PHB 2024 p.312), 5e-spellbook, yorkbot/dnd-2024-player-references, aidedd (BR 2024), d20s (SRD 5.2.1 p.158), justroll (SRD 5.2.1), World Anvil, dd2024.fr, Roll20.

**Why the token is book-true (5 legs of evidence):**

1. **Semantic match:** `damage_taken_of_chosen_resistance_type` literally encodes the book's trigger condition — "damage taken of the chosen resistance type" — for the row's actual mechanic (damage_reduction on chosen-type damage taken). There is NO better token in the `damage_reduction` vocabulary (`damageReductionHandler.js:70-79` KNOWN_TRIGGER_STRINGS — 8 members; this is the only chosen-type-taken token).
2. **Actively consumed — NOT inert** (the filing's "inert / the registry routes the type elsewhere" claim is FALSIFIED by the census):
   - `damageReductionHandler.js:77` — KNOWN_TRIGGER_STRINGS member (the validate-first guard's single source of truth; an out-of-set trigger is a loud data defect); `:164-173` — dedicated matcher case (B2-2 family: closes the zero-damage fail-open; its comment names the Resistance cantrip).
   - `applyDamage.js:516-523` — `markChosenResistanceUsed` keys the once-per-turn `resistanceUsedThisTurn` flag on EXACTLY `type === 'damage_reduction' && trigger === 'damage_taken_of_chosen_resistance_type'` — the book's "only once per turn" clause is enforced through this token.
   - `automationPassives.js:464-466` — `reductionApplies` routes the trigger to `chosenResistanceGateAllows` (chosen-type byte match + used-flag); `:478` — labels the reduction source **'Resistance'** (the token's canonical association is the Resistance MECHANIC, not only the feat).
   - `useTwoStageHandlers.js:162` — the LIVE 2024 Resistance lane synthesizes the SAME token for the applied effect — disk row and live lane agree byte-for-byte.
3. **Not feat-exclusive property:** the Energy Redirection feat (`public/data/2024/feats.json:332-346`) shares the token on its `reaction_damage` automation — the token is the mechanic's shared ROUTING VOCABULARY ("chosen-type damage"), with its own dedicated case in the damage_reduction lane. Sharing ≠ mis-tagging.
4. **Existing owner-era pin asserts the keep state:** `spellCastService.noformula-utility.test.js:530-532` pins `row2024.automation.trigger === 'damage_taken_of_chosen_resistance_type'` with the comment "(book-correct) damage-reduction block" (#56, 2026-12-20). Flipping it would contradict a landed owner-ruling-era pin with no book basis.
5. **The filing's "saveType class" framing fits the PRE-#56 5e row** (which carried a damage_reduction block on a 2014 save-bonus spell — the real mis-tag #56 fixed), not the 2024 row (no saveType field; damage-reduction IS its book mechanic).

**Outcome:** no edit, no pin migration (the pin asserts the kept face). The row remains data-fidelity metadata in the live lane (the lane synthesizes its own apply automation — #1176-recorded) — the token there is equally book-true (leg 2, fourth bullet).

### HALF 2 summary

| Row | Current trigger state | Book mechanic | Verdict | Edit |
|---|---|---|---|---|
| 5e `spells.json:8713` | NONE (saved bonus token; #56-migrated, pinned) | save bonus (PHB'14 p.272) | already correct | **none** |
| 2024 `2024/spells.json:11027` | `damage_taken_of_chosen_resistance_type` on damage_reduction | chosen-type damage reduction 1d4, once/turn (PHB'24 p.312) | **keep-with-evidence** (book-true, 5-leg census) | **none** |

---

## VERIFICATION — RAW NUMBERS (scoped only; full suite NOT run — orchestrator owns the checkpoint sweep)

| Check | Command | Result |
|---|---|---|
| Lint (3 changed files) | `npx eslint src/hooks/combat/spellGates.js src/hooks/combat/useSpellMetamagicFlow.gate.test.js src/hooks/combat/useSpellMetamagicFlow.gate-two-stage.test.js` | **exit 0, zero warnings** (one transient: an apostrophe in a NEW test title broke the single-quoted string — parsing error at gate.test.js:434 — reworded, re-run clean) |
| Vitest (6 affected files, one run) | `npx vitest run useSpellMetamagicFlow.gate.test.js useSpellMetamagicFlow.gate-two-stage.test.js spellGates.host-audit.test.js useTwoStageHandlers.resistance.test.js useSpellMetamagicFlow.handler-guards.test.js spellCastService.noformula-utility.test.js` | **6 files passed · 72 tests passed · 0 failed** (898ms, vitest 5.1.2) |
| JSON validity | N/A — **zero data edits** this pass (both data files untouched by #1188) | — |
| Cold-disk probe | `curl --max-time 2 http://localhost:80/` | connection refused (exit 7) — window open; moot (no data half) |

Files changed (exactly 3 + record — all in-fence):
- `src/hooks/combat/spellGates.js` (HALF 1 — the wiring)
- `src/hooks/combat/useSpellMetamagicFlow.gate.test.js` (HALF 1 — B1-3 block flipped + 2 new S116 tests)
- `src/hooks/combat/useSpellMetamagicFlow.gate-two-stage.test.js` (HALF 1 — 3 fixture flips, PFE idiom)
- `.opencode/plans/fixpass-1188-resistance-end-state.md` (this record)

---

## FOLLOW-ONS (report, don't touch)

1. **[Informational — comment staleness, OUT OF FENCE] `damageReductionHandler.js:165`** — the matcher-case comment attributes the trigger to "Resistance cantrip (public/data/spells.json + 2024/spells.json)"; stale for the 5e file since #56 (only the 2024 row carries the trigger now). Comment-only — the set membership + matcher case + B2-2 fail-open closure are all correct. No behavior impact; candidate for a future comment-touching pass.
2. **[Informational — fixture staleness, OUT OF FENCE] `useTwoStageHandlers.resistance.test.js:70-86`** — the lane-owner fixture mirrors the PRE-#1176 2024 row shape (`damageTypes: []`). No pin drift: the lane test never reads that field (the lane synthesizes its own apply automation; `resistanceHandler.applyResistance` reads the `chosenDamageType` arg — #1176-recorded). The fixture's trigger byte matches the kept verdict, so no migration is owed.
3. **[Reference — already recorded by #1176] `useTwoStageHandlers.js:162`** — the live lane's synthesized apply automation hardcodes `damageTypes: []` (the handler ignores it). Data-fidelity observation only; #1176 S59[b] note stands; out of fence (not a spellGates/data file).

**No owner short-list items:** HALF 1 is Class A/B data-authority wiring of a book-true menu (no semantics fork — the #1176 follow-on #1 classification stands); HALF 2's keep-verdicts rest on book cites + the landed #56 pin (no new law).

---

## SUMMARY OF OUTCOMES

- **S116 (HALF 1):** `gateResistance` now READS the 2024 disk row's authored `damageTypes` menu through the SHARED chooser validator (the #1131 PfE shape generalized — single implementation, PfE behavior byte-identical). The :832 hardcoded 11-type constant is RETIRED. Validate-first per B5-13: a 2024 row lacking the authored face refuses unpaid (loud console.error + `resistance_refused` W13=A row + popup, zero writes, no-fallthrough on both target faces). The 5e save_bonus lane reads no menu (B1-3). 4 pin flips + 2 new pins; host-audit probe green untouched.
- **S154 (HALF 2):** BOTH rows verified against the book this pass (10 sources per edition). 5e row: already correct — the trigger was removed by #56 (`b2fd2e1da`, owner-ruling-era, pinned) — the filing's "both rows" premise was stale. 2024 row: **KEEP-WITH-EVIDENCE** — the token is book-true (encodes the PHB'24 p.312 trigger condition literally), actively consumed by 4 code paths + the live lane's own synthesis, and pinned by #56. **Zero data edits; zero pin migrations.**
- **RAW: lint exit 0 · 6 files / 72 tests / 0 failed · 3 in-fence source files changed · no data edits.**
