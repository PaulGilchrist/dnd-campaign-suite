# fixpass #1273 — Rider-Face Divergences + Class E Dead-Code Completion (S235)

**Queue line:** S235 · **Scope:** bounded census fixpass · **Date:** 2026-12-23
**Executor:** LEAF (no subagents) · **Git:** READ-ONLY (no commits) · **Campaign:** none touched (no server interaction)
**Source exposure:** `.opencode/plans/fixpass-1266-namekey-gate-exposure.md` rows 5/6/11/12 (F1–F3 rider faces, F6/F8 Class E)

Two work streams:
1. **Book-verify 3 rider-face divergences** from the #1266 gated family per edition → F1 Holy Aura, F2 Sleet Storm, F3 Dominate Monster.
2. **Complete 2 Class E dead-code traces** at the 100%-sure bar → F6 Resistance dead leg, F8 dead-export trace → DELETE + honest pin handling.

**Verdicts:** F1 OWNER MATERIAL · F2 OWNER MATERIAL · F3 KEEP-WITH-EVIDENCE (premise stale) · F6 DELETED · F8 DELETED.

---

## PART 1 — Rider-face divergences (book-verify per edition)

### F1 — Holy Aura blinded duration → **OWNER MATERIAL (no edit)**

**Book answers (text-level, both editions):**
- **2014/5e:** a creature that fails the save is *"blinded until the spell ends."* (dnd5e.info SRD + 7 mirrors). The blinded condition is tied to the **spell's duration** — and the one who chose the target's *attacker* is the third party here.
- **2024:** *"Blinded condition until the end of its next turn."* (roll20 + 6 mirrors). A **fixed 1-round** clock.

**App rows match the books** (5e row has NO dc; 2024 row dc CON + `status_effects:['Blinded']`). The divergence is in the **enforcement clock**, not the data row.

**Why not auto-fixed:**
- The **2024** clock IS derivable: "until the end of its next turn" = the `rounds: 2` idiom (saveProcessing.js:1325 "MA-0073 shape"; openHandTechniqueHandler.js:309).
- The **2014** "until the spell ends" tie for a **THIRD-PARTY condition (the attacker)** has **no landed app idiom**: `holyAuraDamageService.js:56` `addCondition` arms NO clock; `holyAuraHandler.js:141` popup stamps the **2024** copy for BOTH editions; `holyAuraDamageService.test.js:21-22` documents a "No-clock policy" whose premise ("lifetime stamped by addCondition/its expiry lanes") is **false** — `addCondition` takes no duration.
- A **partial fix** (2024 only) would leave the **2014 face book-wrong**; **guessing** the 2014 third-party clock model violates do-NOT-guess.

**Recommendation (owner short-list):** rule the 2014 third-party-condition clock model (spell-duration tie vs. a fixed window), then land both editions in one change. Do NOT paper over with a fabricated clock.

### F2 — Sleet Storm concentration-loss → **OWNER MATERIAL (no edit)**

**Book answers:**
- **2024:** DEX save fail → **Prone + lose Concentration** (dd2024.fr / Shieldmaiden / Fandom / roll20 mirrors). The **2024 app face is book-true**.
- **2014/5e:** DEX fail → **prone**, PLUS a **SEPARATE CON save vs. the spell DC** to keep concentration (silvariansnotes.com SRD 5.1 full text). The **app 5e row matches the book verbatim**.

**Why not auto-fixed:**
- The **2014 CON-save trigger is book-ambiguous** ("If a creature is concentrating in the spell's area…" — no explicit trigger seam), and per #1266 it is **"unimplemented in any lane."**
- The **5e "prone only" correction IS derivable** but is **multi-site**: 8 prose faces stamp the 2024 "Prone and loses Concentration" copy (`sleetStormHandler.js:159/:188/:193/:309/:321/:420/:474/:491`) + `:279` `breakConcentration`. Correcting 5e alone would leave the **CON-save gap** and touch many faces.

**Recommendation (owner short-list):** rule (a) the 2014 CON-save trigger seam and (b) whether to implement the CON save or correct 5e to "prone only," then land the multi-site copy correction in one change.

### F3 — Dominate Monster re-save note → **KEEP-WITH-EVIDENCE (premise STALE)**

**The #1266 premise (a missing repeat-save clause) is FALSE — the clause IS in both editions:**
- **2014/5e:** *"Each time the target takes damage, it makes a new wisdom saving throw against the spell. If the saving throw succeeds, the spell ends."* (rpgstack.com SRD 5.1 p.138; angrygolem-games.com full text; dandwiki; cantrips.org). **Matches the app 5e row verbatim.**
- **2024:** *"Whenever the target takes damage, it repeats the save, ending the spell on itself on a success."* (roll20; dndbeyond; dd2024.fr; 8 mirrors). **Matches the app 2024 row.**
- **All 6 rows** (Dominate Person / Beast / Monster × both editions) carry the clause. **No edition divergence. No edit.**

**INCIDENTAL FINDING — report only, NOT fixed (out of scope: not an edition divergence; #1266 scoped F3 to the re-save clause; the log text is shared across the 3 dominate spells):**
`dominateHandler.js:123` log note contains **TWO fabricated claims absent from every book text AND all 6 data rows** (verified present at current bytes this pass):
- **(a)** *"The spell ends if {caster} or allies deal damage to the target"* — the book requires **damage + a successful save**, never damage alone.
- **(b)** *"regards them as a friendly acquaintance"* — not in any book text for these spells.
- Git provenance: commit `7945c6825` ("Lowest risk refactor from analysis report") — **no owner ruling**.
- **Disposition:** **Class D log-honesty candidate** (same row class → same book-true claims). Follow-on; NOT an edition divergence, so out of this pass's fence.

---

## PART 2 — Class E dead-code traces (100%-sure bar → DELETE + honest pin handling)

### F6 — Resistance name-chain leg → **DELETED**

**Trace (verified at current bytes this pass, 100%-sure):**

1. **Every production Resistance shape carries automation** → consumed EARLIER by the generic-automation arm:
   - 5e row `automation:{type:'resistance_save_bonus', casting_time}` (spells.json:8756); 2024 row `{type:'damage_reduction', reductionExpression:'1d4', damageTypes:[11], trigger:'damage_taken_of_chosen_resistance_type'}`.
   - Spellbook rows are full disk clones (remapSpellRow spellCalc2024.js:776 / finalizeSpellList spellCalc.js:557); Divine Intervention passes loadSpells disk rows.
   - **`'resistance' is NOT in SERVICE_HANDLED_SPELLS`** (triggerSpells.js:37-66 — verified this pass) and the rows carry **no `effects.fail/success`** → the generic arm (`handleGenericAutomation` triggerSpells.js:468-484, called at index.js:1187) dispatches them and returns `{handled:true}` → **the chain leg is never reached with real automation.**

2. **The only shape that ever reached the leg is automation-free, and it produces NOTHING:**
   - The leg built `automation: spell.automation ?? {}` → for a lightweight `{name, level, baseLevel}` payload that is `{}`.
   - `executeHandler` (automation/index.js:693) → `resolveHandler({})` → `HANDLER_MAP[undefined]` → `null` (resolveHandler dispatches **by `auto.type` only**, :690). **Pure no-op swallow** — identical to the fix#121(c) retired MHW/POH legs ("the forwarded services resolved null and produced nothing").

3. **The lightweight producer is unreachable for Resistance in production:**
   - The only automation-free producer is `castNoSpellAttack` (useActionSpellMetamagic.js:166-191), called at `:241` **only when `!spell`** (spellbook lookup fails).
   - `resolveSpellDamage` (the path to `castNoSpellAttack`) is gated by `CharActions.jsx handleActionSpellDamageClick` on **`:267 isSpellAtk && spell.saveDc`** or **`:269 resolvedDamage`**. **Resistance is a buff — no damage, no saveDc, not a spell attack — so it never reaches `castNoSpellAttack`.** (The healing-test header's "reachable ONLY via lightweight" line describes *structural* possibility, not actual production for a buff.)

4. **The LIVE Resistance lane is separate:** `gateResistance` (spellGates.js:852, ruleset-aware B1-3/#1188) → `useTwoStageHandlers.js:140-145 applyResistanceSaveBonusEffect` / `:187 applyResistanceEffect` (direct calls). The executeSpellCast chain leg was a **dead twin**.

**Family note (follow-on, NOT this pass):** `handleProtectionFromEnergy` (triggerSpells.js:567-578) and `handleProtectionFromPoison` (:580-591) use the **identical** `spell.automation ?? {}` structure, their disk rows carry `automation.type` with no effects (PFE verified spells.json:8396-8409), and they are likewise buffs (unreachable lightweight) → **also dead legs.** #1266 F6 scoped Resistance only; PFE/PfP are **Class C family-extension candidates** for a future sweep. NOT edited here (out of fence).

**Deletion (landed, uncommitted):**
- `triggerSpells.js`: deleted `handleResistance` fn + export entry + (with F8) 5 service imports.
- `index.js`: removed `handleResistance` from the :33 import; deleted the :542-543 chain leg (`runNoDamagePath` now ends `runDispelMagicFallback → return { handled: false }`).

### F8 — 5 dead triggerSpells.js exports → **DELETED**

**Trace:** `handleConfusion`, `handleHypnoticPattern`, `handleMassSuggestion`, `handleMassHealingWord`, `handlePrayerOfHealing` in triggerSpells.js — the **only production importer of triggerSpells.js is execution/index.js** (:33 + aliases :43-46), which **never imports them**; **no test imports them directly** (verified by grep this pass).

**#1266 inaccuracy CORRECTED:** #1266 claimed "modal/healing lanes ride … their own services." **Inaccurate** — verified: `modalSpells.js` imports no services for these; `HypnoticPatternModal` is self-contained; the healing handlers use `massHealUtils`. The forwarders were dead **regardless** of which lane rides the services.

**`handleMassSuggestion` disambiguation:** the **LIVE** producer is `modalSpells.js handleMassSuggestion` (index.js:30 imports it; tested by `modalSpells.massSuggestion-pay-at-confirm.test.js`). The deleted triggerSpells.js forwarder was a **dead twin** — its deletion does not touch the live modalSpells producer.

**CASCADE (follow-on, OUT of fence — 4 orphaned service trigger functions):** deleting the forwarders orphans `triggerHypnoticPattern`, `triggerMassSuggestion`, `triggerMassHealingWord`, `triggerPrayerOfHealing` (definition + dead forwarder were the only non-test references). **`triggerConfusion` STAYS LIVE** via index.js:23/:1172 + modalSpells.js:201. The 4 orphaned services + their stale-comment test headers are a **future Class E sweep** item.

**Convention note:** fix#121(c)/fix#109 "byte-stable forwarder" convention is **superseded** by the Class E charter + S235 dispatch (#1266 F8 itself anticipated "a future Class E sweep").

**Deletion (landed, uncommitted):** triggerSpells.js — 5 forwarder fns + 5 export entries + 5 service imports (`triggerConfusion`, `triggerHypnoticPattern`, `triggerMassSuggestion`, `triggerMassHealingWord`, `triggerPrayerOfHealing`).

---

## PART 3 — Honest pin handling (Class E fixture migration)

### 3a. `earlyReturns-noDamage-healing.test.js` — UNANTICIPATED live pin, MIGRATED

**Discovery this pass:** the file carried a **live `rows` entry** pinning the Resistance leg as a LIVE tail arm ("lightweight Resistance intercepts … swallows undefined … as the final arm"), plus the fix#121(c) fall-through census asserting `TAIL_ARMS` ×1. Deleting the leg broke **2 tests** (census `:533` TAIL_ARMS×1 got 0; Resistance row `:428` expected `undefined`, got `null` from the no-save-tail fall-through). This pin was **NOT in the original #1273 plan** (which expected only the self-contained factories to stay green).

**Migration (mirrors the in-file fix#121(c) MHW/POH precedent EXACTLY):**
- Removed the Resistance `rows` entry + the now-unused `objRes` tuple helper.
- `TAIL_ARMS` dropped `mockResistance` → `[PFE, PfP, RemoveCurse]`; added **`RETIRED_TAIL_LEGS = [mockResistance]`** with a full provenance comment.
- `runRow` landmine: `for (const m of RETIRED_TAIL_LEGS) expect(m).toHaveBeenCalledTimes(0)` (mirrors `RETIRED_HEAL_LEGS`).
- Describe title + file header updated (Resistance retired; disk rows consumed at the generic arm; lightweight shape a no-op).
- **Factory key `handleResistance: mockResistance` KEPT** — it makes the landmine a **valid regression guard** (re-adding the leg re-wires the mock and trips `times(0)`).
- The explicit `after:[…, mockResistance]` arrays on the PFE/PfP/RemoveCurse rows remain (assert `times(0)`) — consistent with the MHW/POH precedent (retired legs stay in `after` + landmine).

**Fall-through behavior is the ACCEPTED post-retirement state** (proven by the existing fix#121(c) census): a lightweight retired-name cast bypasses the removed leg, reaches the no-save tail (`handleNoSavePath` ×1, inert), produces **zero** effect, returns `null`. The Resistance leg produced **zero** effect too — so swallow-vs-fall-through is observably identical in production (both `showCastPopup(null|undefined)` no-op).

### 3b. `spellCastService.noformula-utility.test.js` — ROUTING row removed, disk-fate audit KEPT

- Removed the ROWS `Resistance` routing entry (Class E migration) + updated describe title ("protections/resistance" → "protections") + header `:23` (dropped "/resistance").
- **`AUDIT_NAMES` KEEPS `'Resistance'`** (folded-heal-names precedent) so the S1/S2 **disk-fate census** (strip-class, RAW-hijacked) still audits the disk row — the S1/S2 pins stay GREEN (the generic lane is untouched).

### 3c. #1266 control factories — UNTOUCHED (per fence)

`earlyReturns-modal.test.js`, `earlyReturns-noDamage.arm-reachability.census.test.js`, `earlyReturns-noDamage.test.js` mock factories carry **stale `handleResistance`/F8 keys** — **inert** (the factory replaces the module; index.js no longer imports them). **NOT edited** (#1266 controls). The arm-reachability census `ts.handleResistance` pin (`:451 mockClear` / `:459 not.toHaveBeenCalled`) stays green — now **trivially-true but valid** regression protection (factory supplies the mock; the leg never dispatches).

### 3d. Inert factory keys + stale comments (~19 + 4 files) — LEFT UNTOUCHED

~19 test files carry inert `handleResistance:` mock-factory keys; 4 service-test files carry **stale comments** naming the deleted forwarders (`prayerOfHealingService*.test.js`, `massSuggestionService.test.js`, `hypnoticPatternService.test.js`, `massHealingWordService.test.js`). Factory mocks are self-contained (tests pass regardless); the service-test comments are **out of fence** (not Resistance/rider lane files). Both are **follow-on cleanup** notes, not breakers.

---

## PART 4 — Verification (RAW numbers)

**ESLint (`--max-warnings 0`) on all 4 edited files: EXIT 0** (zero warnings).

**Scoped vitest (RAW):**
| Batch | Scope | Files | Tests |
|---|---|---|---|
| 1 | edited + gate-family + real-import neighbors | 7 | **135 passed** |
| 2 | #1266 controls + rider lanes + Resistance family | 12 | **148 passed** |
| 3 | execution/ real-import neighbors (inert factory keys) | 13 | **70 passed** |
| 4 | service/modal files mentioning deleted symbols | 6 | **62 passed** |
| 5 | **sibling `spellCastService.*.test.js` facade tests** (real `executeSpellCast` — incl. base barrel-surface pin `spellCastService.test.js`) | 7 | **31 passed** |
| — | **FULL `spellCastService/` tree (safety net)** | **57** | **490 passed** |
| — | healing test alone (post-migration) | 1 | **11 passed** (was 12; −1 = removed Resistance row) |

**Pre-migration failure (captured, then fixed):** healing test `2 failed | 10 passed (12)` → census `:533` (TAIL_ARMS×1 got 0) + Resistance row `:428` (`null` ≠ `undefined`). Post-migration: `11 passed (11)`.

**Mutant / regression evidence:**
- Deletion clean: grep shows **zero production references** to all 6 deleted symbols; only inert factory keys + stale comments remain (documented above).
- Healing-test landmine (`RETIRED_TAIL_LEGS` ×0) is a **valid guard** (factory key keeps `mockResistance` wired; re-adding the leg trips it).
- noformula-utility S1/S2 disk-fate census GREEN (AUDIT_NAMES retains Resistance).
- Arm-reachability census `:459` pin GREEN (#1266 control, unedited).

---

## PART 5 — Follow-ons (recorded, NOT actioned — out of fence)

1. **Class C family extension:** `handleProtectionFromEnergy` + `handleProtectionFromPoison` legs are **identical dead twins** of F6 (same `automation ?? {}` no-op, disk consumed by generic, buffs unreachable lightweight). Future Class E sweep.
2. **Class E cascade (F8):** 4 orphaned service trigger functions (`triggerHypnoticPattern`, `triggerMassSuggestion`, `triggerMassHealingWord`, `triggerPrayerOfHealing`) + their stale-comment test headers.
3. **Class D log-honesty:** `dominateHandler.js:123` fabricated note clauses (a) damage-alone-ends-spell + (b) "friendly acquaintance" — book-true rewrite required (shared across the 3 dominate spells).
4. **#1264 data rows:** Holy Aura 5e row missing `dc`; Sleet Storm 5e row missing `dc`/`automation` (owner-ruling gated — F1/F2 outcomes feed these).
5. **Cleanup:** ~19 inert `handleResistance:` factory keys + 4 stale service-test comments.
6. **Owner short-list:** F1 (Holy Aura 2014 third-party clock) + F2 (Sleet Storm 2014 CON-save trigger) — both need an owner ruling before a book-correct fix.

---

## Files edited this pass (4 — all uncommitted, git READ-ONLY honored)

1. `src/services/rules/spells/spellCastService/execution/triggerSpells.js` (−65: F6 `handleResistance` + F8 5 forwarders + 6 exports + 5 imports)
2. `src/services/rules/spells/spellCastService/execution/index.js` (−`handleResistance` import + :542 chain leg)
3. `src/services/rules/spells/spellCastService.noformula-utility.test.js` (ROWS entry, title, header, AUDIT_NAMES)
4. `src/services/rules/spells/spellCastService/execution/earlyReturns-noDamage-healing.test.js` (Resistance Class E migration)

**No data rows edited** (F1/F2 are owner-material; no census-proven correction). **No campaign/server interaction.**