# OWNER RULINGS — 2026-12-21 — READY TO IMPLEMENT

**Purpose:** The owner reviewed the deferred owner short-list (~35 items, presented in full plain-language detail on 2026-12-21) and approved **every recommendation across every theme** — verbatim: *"All your recommendations approved for all themes."* This file is the **authoritative implementation queue** for the next session. Each entry: description → RULING → implementation notes. Do NOT re-adjudicate; do NOT skip-past-as-open.

**Resume contract:** The next session reads THIS file FIRST — it is the queue. It supersedes the open/re-opened items in `owner-shortlist-digest.md` and `test-maintain-adjudications.md` (both now resolved history; banners added). Live file:line cites below are POINTERS — content-locate at current bytes before editing (line keys drift; this is standing law).

**Tree baseline at adjudication:** SWEEP #144 GREEN — **4052 files / 39,503 tests / 0 failed / 0 errors**; lint clean; no-timers OK. Committed at **`b2fd2e1da`**. 148 landings total. **Next free fixpass# = #935.** No in-flight subagents.

---

## Standing operating model (UNCHANGED — carries forward)

- **Concurrency:** 2 LOCAL (NO model param) + 1 REMOTE (EXPLICIT model `m5-64/Qwen4-35B-A3B-oQ4h-ngram-mtp`). Disjoint fences; same-file edits SERIALIZE (chain, never co-dispatch). **LEAF EXECUTOR clause on every dispatch prompt** (a subagent never spawns subagents). Memory-reset rule: any /compact event restores 2 LOCAL after a point-in-time drop.
- **Every fix:** verify-first at current bytes (content-grep, never filename-grep) → minimal fix → flip pins to STRONGEST form (never delete-to-pass) → scoped verification only (`npx vitest run --bail=1 <files>` + `npx eslint <files>`) → RAW vitest numbers in the report. ONE full-suite sweep at the end (and more frequently when many landings stack — scoped verify cannot see cross-lane drift; SWEEP #143 lesson).
- **Data edits (Data Authority law):** `public/data/**` is the single canonical authority and must match the books. Cold disk (server DOWN — re-probe `curl --max-time 2 http://localhost:80`; STOP if a server appears) → JSON-validity → markers-only → rules-verify against the book/SRD via web FIRST. Code follows corrected data, never the reverse. No dual-reading compat branches (no-legacy law).
- **Charter classes (auto-dispatch):** A no-fallback (validate-first + loud console.error + honest refusal, zero writes) · B book-text data corrections (objective, book known) · C family extension (proven shape → identical instances) · D log-row honesty families · E dead code (verify-trace at 100%-sure bar → DELETE). **Hard gates → owner only:** book-silent design · feature-sized · semantics · behavior-change-not-derivable · shared-lane · campaign/production data (Frostfall — never). **The owner has now ruled every gated item below, so the gated builds are SANCTIONED.**
- **Verify-first items:** several rulings authorize a cheap READ-ONLY rules-verify before the data/code change (R5-41 Scimitar · R5-22D War Caster · R6-B3 EAM row · R6-911 Restore Balance · R6-931-2 Trickster). This is Data Authority discipline, not hesitation: verify against the book, then apply the book-true fix or cancel. **No further owner interaction is needed unless a verify CONTRADICTS the ruling — then STOP+REPORT.**
- **Campaign lockdown:** `test-campaign` only. NEVER touch Frostfall/production. Git read-only (owner commits; orchestrator NEVER commits).

---

## THEME 1 — Martial Arts / Bardic die family (ONE ruling covers it)

**1.1 — Elemental Burst rolls silent 0-damage after the cost is paid.** *(#929; ElementalBurstModal.jsx:17)*
- **RULING: Option 1 — validate-first gate at the shared SaveAttackAoeModal component.**
- **Implement:** Add a `canRollExpression`/`evaluateAutoExpression`-style validation gate at SaveAttackAoeModal's three roll sites (:260/:373/:646) BEFORE any roll or spend — a missing/corrupt Martial Arts die → loud `console.error` + visible refusal + ZERO writes (no Focus-Point spend, no save prompts, no log row). Then DELETE the now-dead `|| 4` at ElementalBurstModal.jsx:17 in the same wave (no-legacy). Valid-die rolls stay byte-identical. Shared lane (hard gate 5) — owner has ruled, SANCTIONED. Tests: strongest-form refusal pins (absent die · corrupt die) + valid-die non-regression. **Class A + shared-lane owner sanction.**

**1.2 — Destructive Stride has the same silent-zero problem inside its own lane.** *(#930 B; destructiveStrideHandler:92)*
- **RULING: Fix the lane whole under B5-13.**
- **Implement:** Validate the die BEFORE any writes (guard-before-write ordering); loud refusal at :238 (the `rollResult?.total || martialArtsDie` fabrication); fix the silent-zero laundering through the destructiveStrideTarget modal / `applyTargetChoice`; migrate the two named "falls back" pins to strongest-form. **Class A.**

**1.3 — Two pinned-on-purpose defaults: FLIP them.** *(classRules2024.js:212 + epitomeEmpoweredStrikes:38)*
- **RULING: Flip to validate-first refusal; cover healingHandler:424 in the same change.**
- **Implement:** classRules2024.getMartialArtsDie (:210 `return 4` + :212 `|| 4`) → validate-first refusal; epitomeEmpoweredStrikes:38 → validate-first refusal; healingHandler.js:424 `martialArtsDie || 4` MUST be covered in the same change (the record requires it — splitting leaves a half-migrated family). Flip pins: classRules2024.test.js:52 ("Default kept as honest") + epitomeEmpoweredStrikes.test.js:155 ("0-byte truthiness→d4") → strongest-form refusal pins. **Class A (owner ruled to flip pinned-intentional).**

**1.4 — The two adjacent faces fold into 1.3.** *(healingHandler:424 + CharClassFeatures.jsx:495)*
- **RULING: Fold into 1.3, same wave.**
- **Implement:** healingHandler:424 is covered by 1.3; CharClassFeatures.jsx:495 `|| 0` display → honest absent/refusal state in the same wave. **Class A/C.**

**1.5 — Bardic Inspiration die: `|| 6` is never right where it fires.** *(#926 Face-1; initiativeHandler:125)*
- **RULING: Dual-key read + loud refusal; apply to the fleet `|| 6` reads; ratify concentrationBonus STAY.**
- **Implement:** initiativeHandler:125 `classLevel?.bardic_die || 6` → DUAL-KEY read (2024 `bardic_die` / 5e `class_specific.bardic_inspiration_die`) from the character's own class data + validate-first refusal when neither resolves (the data already holds the per-level die per ruleset — read the right key, never duplicate the ladder in code, never fabricate a flat d6). Fleet `|| 6` bardic reads → same shape, same wave. auraOfLifeHandler:122 `concentrationBonus || 0` → **ratify the rules-true STAY** (no change: 0 IS the honest floor, the field has no producer, the baseline is the only reachable path). **Class A.**

---

## THEME 2 — Magic items (#920 build questions; detail in `magic-item-ability-bonus-consumer-plan.md`)

**2.1 — R1a: split "set to X" from "increase by X".**
- **RULING: Split into `ability_score_set {ability, score}` vs `ability_score_increase {ability, amount, maximum}`.**
- **Implement:** Cold-disk migration of magic-items.json — reclassify SET items (Amulet of Health · Gauntlets of Ogre Power · Headband of Intellect/Vigor/Strength · Hand of Vecna · **Thunderous Greatclub**, currently misfiled under the INCREASE field with `amount: 20`) to `ability_score_set`; the +2 family to `ability_score_increase` with amount+maximum. Build `applyMagicItemAbilityScoreBonuses(playerStats)` in rules-magicItems.js (twin of `applyMagicItemSaveBonuses` :75 — same guard idiom, loud console.error + skip on non-numeric): SET → `totalScore = max(total, score)`; INCREASE → `min(total+amount, maximum)`, the row `maximum` overrides the lane's hard-20 cap ONLY where declared. Call in rules.js between getAbilities (:540) and applyMagicItemSaveBonuses (:545) — order matters (the score fold re-derives `save` from scratch, then the save-bonus fold stacks). HP flows through automatically (Amulet CON → getHitPoints :552). Tests strongest-form: Amulet CON 18→19 / CON 20 stays · Ioun DEX 15→17 · cap clamp at row maximum · HP flow-through · save-bonus stacking without clobber · malformed-row refusal leg. **Class B (data) + build. Data-authority: cold-disk + JSON-validity + markers-only reclassification.**

**2.2 — R1b: Belt/Potion of Giant Strength variants; potions ruled OUT.**
- **RULING: Variant rows for belts; potions OUT (documented gap).**
- **Implement:** Explode Belt of Giant Strength into five variant rows — Hill 21 / Frost-Stone 23 / Fire 25 / Cloud 27 / Storm 29 (edition-neutral, verified) — each `ability_score_set {Strength, N}`. Potions of Giant Strength: ruled OUT of item consumers (no item-duration lane exists — a "set to 21" that can never expire is a permanent false grant, worse than doing nothing); document the gap. **Class B (data).**

**2.3 — R1c: the ability cap differs by edition — encode both.**
- **RULING: Per-edition caps via `is2024()`; normalize all six `maximum` fields.**
- **Implement:** Manuals/Tomes rows — 2014 cap 22, 2024 cap 30; encode both via the existing `is2024()` helper in the consumer lane; normalize all six `maximum` fields (only Gainful Exercise carries one today — the other five are unclamped). **Class B (data) + build.**

**2.4 — R1d: Book of Vile Darkness / Deck of Many Things OUT of the passive family.**
- **RULING: Rule them OUT, documented.**
- **Implement:** No consumer build. Their effects are choice/random-draw/paired — expressing them needs a choice-prompt lane (a separate feature). Document the gap; they stay inert (honest absence). **Class C (close-as-documented).**

**2.5 — R2: proficiency-lane unification (Ioun Stone of Mastery).**
- **RULING: Approve the unification.**
- **Implement:** Migrate ALL 12+ inline proficiency recomputers to read `playerStats.proficiency` — abilityCalc.js:9 + abilityCalc2024.js:8 · attackCalc.js:559 + attackCalc2024.js:655 · spellCastService/execution/helpers.js:208 · CharAbilities.jsx:213/229/244/379 · useCharActionsBaseActions.js:30/143 · SpellDetailPopup.jsx:584 · ai/actorStats.js:66 — THEN fold `bonuses.proficiency_bonus` at the trunk (rules.js after :446). The spellCastService helpers.js:208 site COUPLES to 2.6 (cast-lane hook) — land together. Until then the Ioun Stone stays zero-consumer (report, don't half-apply). Tests strongest-form: the stone raises saves + skills + weapon attacks + spell DCs + sheet roll buttons UNIFORMLY (RAW: the bonus applies everywhere). **Build (feature-sized, SANCTIONED).**

**2.6 — R3 conditional items + the cast-lane hook.**
- **RULING: Ring of the Ram / Rod of Lordly Might — DO NOT fold, document (item-ACTION lane not a tracked build for now). spell_attack_bonus / spell_save_dc_bonus — BUILD the cast-lane hook.**
- **Implement:** (a) The Ring of the Ram (the RING makes the check, +5/charge, break-object only, 3-charge economy) + Rod of Lordly Might (+10 gated behind one of six button modes) — do NOT fold into a flat "strength check bonus" (would inflate EVERY Strength check = live false grant on both); document the gap (an honest consumer needs charge + button-mode state that doesn't exist). (b) Build the cast-lane hook so `computeSpellStats` respects cached toHit/saveDc modifiers → `spell_attack_bonus` / `spell_save_dc_bonus` (Staff of Power etc.) are read in the dominant cast lane (currently zero-consumer — an unread RAW claim is worse than absence). Combine with 2.5 (shared spellCastService site). Tests strongest-form. **Build (SANCTIONED) + C (documented gap).**

---

## THEME 3 — Symbol build (#1b; rules-verify already CLEAN — both data rows match the book glyph tables verbatim)

**3.1 — The dispatch chain needs four file edits outside the build's fence.**
- **RULING: Approve the four-file wiring.**
- **Implement:** Add Symbol to the chooser dispatch chain — automation/index.js HANDLER_MAP · useCharActionsAutomation.js:360 · useSpellCastExecutor.js:136 · CharActionModals.jsx:187-192 (traced via the Eyebite sibling — proven shape). Additive plumbing; without it a handler+modal is unreachable dead code. **Build.**

**3.2 — Three new effect-registry keys.**
- **RULING: Approve.**
- **Implement:** Add `symbol_discord` (both editions) · `symbol_hopelessness` (2014) · `symbol_insanity` (2014) to targetEffectDefinitions.js + their contextBuilder-sync.js consumers. Registry-first (every new effect lands in the registry). **Build.**

**3.3 — Armed-glyph persistence: GM-triggered resolution.**
- **RULING: Option (b) — GM-triggered resolution (NOT full spatial automation, NOT description-only).**
- **Implement:** Build Symbol as a GM-triggered mechanic — the armed glyph persists as state ("until dispelled or triggered"); the GM clicks trigger and selects the creatures in the 60-ft sphere; per-glyph saves resolve (2014: 8 glyphs / 4 save types — Death CON 10d10 necrotic · Discord CON · Fear WIS · Hopelessness CHA · Insanity INT · Pain CON · Sleep WIS · Stunning WIS; 2024: 6 glyphs / 2 save types — Hopelessness+Insanity removed, Discord CON→WIS, Fear "drops holding" clause removed, notice INT→WIS); the 10-minute duration runs on the round law (finite 100-round count, `until:'combat'`); once-per-turn via a round latch. **Documented approximation:** the app does NOT auto-detect late-entering creatures — the GM triggers and picks (matches the app's GM-adjudication precedent for area effects). Full spatial/LOS automation (option a) is NOT built — it would be a separate, larger project. Build the glyph chooser UI + per-glyph save resolution. **This is the largest build in the queue — scope as its own wave; rules-verify the glyph tables first (data already verified verbatim, so this is a formality).** **Build (feature-sized, SANCTIONED).**

---

## THEME 4 — Log honesty / row types

**4.1 — The Otto's "escape" message lies to 5e players.** *(#925 A; createRollConditionSaveHandler.js:63)*
- **RULING: Derive the escape text from the conditions the target ACTUALLY had (edition/spell-aware).**
- **Implement:** createRollConditionSaveHandler.js:63 — the escape-lane "Charmed and Speed 0 removed" hardcoded text → derive from the target's actually-active conditions at escape time (no per-spell hardcoding; can't drift). A 5e/2014 Otto's target (grants no Charmed, no initial save) gets no false Charmed claim; the 2024 face stays truthful. Shared escape lane (hard gates 3+5) — owner has ruled. Tests strongest-form per edition. **Class A/D.**

**4.2 — The Otto's badge tooltip says "Charmed" on a 5e face that grants none.** *(#925 B; targetEffectDefinitions.js:1009 + ConditionEffectBadges.jsx:192)*
- **RULING: Edition-aware display copy (the barkskin-badge C9 precedent).**
- **Implement:** The otos te definition + badge tooltip → edition-aware copy (5e: no Charmed claim; 2024: truthful), branching on the character/ruleset context the badge lane already has. **Class C.**

**4.3 — Confusion is modeled as Charmed + Speed 0; RAW is Incapacitated + Speed 0 + a behavior roll.** *(confusionHandler)*
- **RULING: Re-model to Incapacitated + Speed 0; the d10 behavior table is GM-adjudicated.**
- **Implement:** confusionHandler — REMOVE the Charmed modeling (a confused creature is NOT charmed; "Charmed" teaches the table wrong rules — charmed creatures won't attack their charmer, confused ones attack the nearest creature regardless). Apply Incapacitated + Speed 0 (RAW mechanical core, both editions). The per-turn d10 behavior table stays GM-adjudicated (documented; no automation — random per-turn behavior with no app precedent). Update downstream interactions (charm immunity no longer interacts; Incapacitated interacts with concentration/saves). Flip pins; tests strongest-form per edition. **Semantics (owner ruled).**

**4.4 — A refused reaction still spends the reaction.** *(#880 residual)*
- **RULING: Refusals do NOT charge.**
- **Implement:** Picker-less refusal faces (no valid target, etc.) → do NOT charge the reaction resource (align with the fleet "Nothing spent." refusal canon). Scope: REFUSAL faces only; successful-use and picker-based charging are unchanged. Behavior change — owner has ruled. Tests strongest-form (refusal → no charge). **Class D/behavior.**

**4.5 — Five temp-HP grants still log no row.** *(#881 residual)*
- **RULING: Convert the five; handle boundary composite rows case-by-case.**
- **Implement:** Locate the 5 no-row producers + boundary composite rows from the #881 census; convert each temp-HP grant to log a `temp_hp` row (per-target for multi-target — the #881 canonical shape, LogTempHpEntry.jsx:8). Composite rows: split so the temp-HP portion is visible WITHOUT losing context (don't force a context-losing split). **Class D (log honesty).**

**4.6 — The Martial Arts bonus-action row fires unconditionally.** *(#883 residual)*
- **RULING: Gate the row on the RAW conditions, both editions, using the landed #42/B2-5 gate as the template.**
- **Implement:** The MA bonus-action log row fires ONLY when the RAW conditions are met (both editions); mirror the already-landed 5e-unarmed gate (#42/B2-5 `canUseMartialArts`) as the template. **Class D/rules-fidelity.**

**4.7 — Three leftover opportunity-attack inconsistencies from the #33 key split.** *(#884 residuals)*
- **(a) RULING: Fix the display mapping.** conditionEffects.js:440-442 — stop mapping the mover-side (Disengage) row onto the `riderCannotOpportunityAttack` badge; the badge reflects defender-side denial ONLY (a Disengaging creature must not render a "No OA" badge). Display-only. **Class C.**
- **(b) RULING: Authorize a read-only trace first; implement the evidence-based honest fold; STOP+REPORT ONLY on genuine ambiguity.** CharReactions buildOpportunityAttackRollOptions:582 — trace the sheet OA-press Speedy-conditional fold entanglement with the defender-side Speedy fold; implement the honest fold the trace reveals; escalate to the owner only if the trace surfaces a real semantics ambiguity. **Trace-first.**
- **(c) RULING: Wire it to enforcement.** attackRiderHandler.js:601 + conditionEffects.js:677 — the `noOpportunityAttacks`/`noOAs` boolean field (a genuine defender-side OA denial) → wire to the new te key so the OA engine ENFORCES it (currently display-only — a denial that shows but isn't enforced is a lie). Behavior change (the engine starts enforcing) — owner has ruled. **Enforcement.**

---

## THEME 5 — Rules fidelity / data

**5.1 — Counterspell on Maze leaves a false "countered" claim.** *(#12; audit-confirmed)*
- **RULING: Producer-side — record the target so rollback can undo it (option a).**
- **Implement:** mazeHandler — record the target in the Counterspell-recognizable lastAttack stamp, shaped as an EFFECT record (Maze does affect — it imprisons), NOT a save claim (compatible with the B2-3 no-save-no-claim law); fix damageRollback.js:297 (the empty-`affectedTargets` `||` fallback defeated by a truthy `[]`) + the trailing "on ." log artifact so rollback actually undoes the Maze effect + the log is honest. RAW ALLOWS Counterspell on Maze — no rules downgrade (option b rejected). Tests strongest-form (Counterspell on Maze → rollback undoes the effect + honest log). **Class D/rules.**

**5.2 — Scimitar: the queued fix was built on a falsified premise.** *(#41)*
- **RULING: Cancel the queued edit pending a fresh read-only rules-verify; then apply-or-cancel based on the book text.**
- **Implement:** READ-ONLY verify: does the 2024 Scimitar (Martial Melee + Light + Finesse) qualify as a monk weapon under the 2024 monk-weapon rule? The wave-77 "add 'Monk'" premise was falsified (the 2024 Scimitar has NO Monk property and is Martial, not simple) — the queued one-line data edit was NEVER applied. If the verify confirms monk-eligibility → re-file the micro with CORRECTED reasoning (cold-disk + markers-only). If not → cancel. **Do NOT apply on a falsified premise.** **Class B (data, verify-first).**

**5.3 — Two features can't get automatic save advantage (the app lacks the underlying concept).** *(#22 / #916)*
- **(A) Danger Sense 2014 `visible_effect`: RULING — keep GM-advisory + document.** No visibility/LOS build (disproportionate to one feature's edge case); granting on the detectable-leg alone OVER-grants (a sniped-from-unseen trap would wrongly gain advantage) — advisory is the honest lane. The census stays honestly inert (pinned).
- **(B) Dungeon Delver `traps`: RULING — keep GM-advisory + document.** No trap entity / trap-save lane exists; building a trap model for one feat is feature-creep. Revisit if traps become a modeled concept.
- **(C) 2024 Dungeon Delver missing from 2024/feats.json: RULING — approve the data add** (book-true row, markers-only; a RAW-backed feat absent from data is a completeness gap). **Class B.**
- **(D) 2014 War Caster scope: RULING — re-verify the 2014 text, then fix to the book scope if confirmed.** concentrationPromptRoll.js:31-36 currently grants advantage on ALL concentration saves; the filed rules-verify says 2014 RAW scopes it to "when you take damage." Verify-first, then fix (the ruleset-split architecture supports per-edition semantics natively). **Rules-fidelity (verify-first).**

**5.4 — Sacred Flame is stamped as an attack in both files; RAW is a save-only cantrip.** *(#46)*
- **RULING: Approve removing the `attack_type` stamp in both files + a read-only sibling census.**
- **Implement:** Remove `attack_type: "ranged"` from Sacred Flame in BOTH spells.json + 2024/spells.json (markers-only; RAW = a Dexterity-save cantrip in both editions — no attack roll exists). Then census other save-only cantrips carrying an `attack_type` stamp; fix confirmed siblings under the same ruling (kills the latent custom-monster misfire where a save-only spell would resolve as an attack roll). NOTE: the owner's earlier description ("attack when cast, damage each turn") matched no edition — it resembles Moonbeam/Spirit Guardians; if a different spell was meant, that's separate, but for Sacred Flame the stamp comes off. **Class B (data).**

**5.5 — Two race-spell extraction problems.** *(#899)*
- **(1) Tiefling "Fiendish Legacies" over-grant: RULING — data-lane restructure to the selection-lane shape.** Every Tiefling's allowed set currently contains all three legacies' grants (Abyssal/Chthonic/Infernal). Give Fiendish Legacies the `automation.options` selection-lane shape other race features use (player picks ONE legacy; only that legacy's grants flow). NO prefix-matching (forbidden inference). The existing test pins the contaminated behavior honestly → flip with the fix. **Class B (data) + build.**
- **(2) 5e subrace spells never extracted: RULING — normalize into a structured data field code reads (NOT prose parsing).** 5e subrace spell text lives in `subraces[].racial_traits[].description`, never parsed → 5e subrace spell benefits silently don't work. Use the Genasi damage_resistance fix as the precedent (structured field > fragile prose tokenizer; structured data is canonical). Behavior change (5e subrace spells start working) — owner has ruled. **Build.**

**5.6 — Aura of Protection has a vestigial effect string.** *(GAP 2; classes.json:7468)*
- **RULING: Approve the removal.**
- **Implement:** Remove the vestigial `effect: 'saving_throw_bonus'` string from the Aura-of-Protection row (verified ZERO code readers at the 100%-sure bar — the only similarly-named hits are the magic-items `bonuses.*` FIELD family, a different path; the aura WORKS via the name-matched `hasAuraOfProtection` lane, untouched). Markers-only, behavior-neutral. Data-authority owner-sanctioned. A vestigial string that looks like a live contract misleads future audits. **Class E (dead data).**

**5.7 — Should 2024 honor the GENERAL condition-immunity rule?** *(GAP 5 / #36 — the "your call" never answered)*
- **RULING: YES — enforce the general rule for 2024.**
- **Implement:** Enforce the 2024 PHB p.28 GENERAL condition-immunity rule — a creature immune to a condition automatically succeeds on effects imposing that condition, REGARDLESS of spell text. Currently the 2024 branch skips per-spell charm gates WITHOUT enforcing the general rule → condition immunity is effectively unenforced in 2024 (a RAW violation). Ride the existing service-law pattern (the B2-4 charm-gate / `charmImmunity.js` shape) generalized to ALL conditions + gated to 2024. The 5e per-spell clauses stay as they are (additive for 2024). Semantics change — owner has ruled. **Semantics/build.**

---

## THEME 6 — Individual handler lanes

**6.1 — Banishment/Imprisonment ignore an armed Restore Balance reaction.** *(#911 observation)*
- **RULING: Add the consume seam (mirroring Compulsion) — after a rules-verify the feat text covers these saves.**
- **Implement:** Verify-first: rules-verify Restore Balance's text covers these saves. If yes → add the two-flag consume seam (mirror the compulsionHandler #907 shape — consult derives saveDisadvantage alongside saveAdvantage; gate `(!saveAdvantage && !saveDisadvantage)`; consume clears both) so an armed Restore Balance answers banishment/imprisonment NPC saves (which now carry Heightened disadvantage after #911). If the feat is scoped away from these saves → STOP+REPORT. **Build (SANCTIONED, verify-first).**

**6.2 — The GM initiative tracker collects concentration advantage, then discards it.** *(#916 follow-on; createConcentrationHandlers.js:83-96)*
- **RULING: Fix the threading (pass the collected sources to the dice).**
- **Implement:** createConcentrationHandlers.js:83-96 — thread the collected advantage sources into the roll (not log-only — a War Caster barbarian-caster rolled from the GM tracker currently gets advantage in the log but not on the roll). Flip the "pinned lane presentation" pin as the ruling's consequence. (If the trace shows the tracker is intentionally lightweight, the honest alternative is to STOP collecting — but collect-then-discard is the one clearly-wrong state; threading is preferred.) **Behavior/fix.**

**6.3 — Sweeping Attack with no valid sweep target.** *(#914 / #910)*
- **RULING: Do NOT add a proximity gate; leave as-is (optionally an informational note at confirm time).**
- **Implement:** No pre-roll proximity gate — the attack itself is RAW-legal regardless of sweep candidates, and the spend is deferred (PICKER_EFFECTS) so nothing is wasted; a hard gate would wrongly refuse a legal attack. Optionally add a one-line informational note at confirm time ("no creature within 5 ft of the target — no bonus damage") — behavior-free, low priority. **Class C (close / optional note).**

**6.4 — A silent skip when there's no attacker identity.** *(#901 residual; applyDamage.js:480)*
- **RULING: Close as by-design + document.**
- **Implement:** applyDamage.js:480 — the early return when there's no attacker identity (no attackerName) is the honest "nothing to check" face (without an identity there is no one to look up concentration for); making it a loud refusal would fire on legitimate identity-less flows (ambient/hazard damage) = noise without signal. Add a comment documenting the early-return as intentional. NO behavior change (the crash family is already fixed by #901). **Class E/close (documented).**

**6.5 — Elemental Attunement: the data row + a hardcoded DC that bypasses it.** *(digest #2 + #932 B-3)*
- **RULING: (1) Rules-verify the row against the 2024 PHB, then rewrite to the verified book text. (2) Fix computeAttunementSaveDc to read the row's saveDc contract via the canonical builder, with loud refusal when unresolvable — SAME wave as the row rewrite.**
- **Implement:** (1) READ-ONLY verify the Elemental Attunement 2024 PHB text (the digest: reach-extension + Elemental Strikes with a Strength save — the app row at public/data/2024/classes.json:6698-6748 describes zones + DEX/CON saves, which may be substantially wrong) → rewrite the row book-true (markers-only, cold-disk). (2) ElementalAttunementModal `computeAttunementSaveDc`:430-432 — replace the hardcoded `8 + Wisdom bonus + proficiency` with the canonical DC builder reading the row's `saveDc:'ability'` + `saveAbility:'WIS'`; validate-first refusal when unresolvable (kills the null→0 silent-success laundering — a missing DC would make every save silently succeed). Migrate the 10 fixtures that freeze token-less rows. ⚠ HOT fence: B4-1/B7-B #49/#51 — verify landed hunks byte-undisturbed. **Class B (data) + A (DC contract), verify-first.**

**6.6 — Two leftovers from the missile-throw + Trickster fixes.** *(#931 residuals)*
- **(1) The campaign log still shows the raw token expression. RULING: fold the token in the log row too (resolved values).** The missile-throw LOG leg (damageReductionHandler.js:1018 area) shows resolved "1d6 + DEX modifier" instead of the raw "1d[martial_arts_die] + DEX modifier" — logs are read by humans; consistency with the display fold (the landed #51/GAP-4 fix). Show-your-work, if wanted, belongs in a debug lane, not the campaign log. **Class C.**
- **(2) Re-using Trickster Blessing doesn't cleanly refresh its duration. RULING: fix re-grant to refresh (single row, duration reset).** Verify the exact stacking shape first (validate-first), then re-grant refreshes the duration instead of stacking rows with separate clocks (the #45 ruling established re-use = re-grant, not toggle; a re-grant that doesn't refresh makes the second use strictly worse than waiting). **Fix (verify-first).**

---

## THEME 7 — Defensive/hypothetical hardening (no live defects)

**7.1 — Avenging Angel reactivation race.** *(WAVE 70 f/u 2)*
- **RULING: Batch into a future defensive-hygiene wave (low priority).**
- **Implement:** The minuscule race (an in-flight aura append could re-enter a cleared key after reactivation clears it) — fix with the proven #22 chain shape when a defensive wave runs. NOT urgent; no live defect on current data. Closing as minuscule is also acceptable. **Class C (defensive).**

**7.2 — Hand-written duration markers vs the derived ladder.** *(WAVE 72)*
- **RULING: Defer + document (optionally a guard test).**
- **Implement:** The hand-written `until:'combat'` markers at the paralyzing/weakening escalate sites (vs deriving via sweepClassForRounds) are ladder-correct for ALL current data and only wrong for a hypothetical ≥1-hour row (none exists). Defer; optionally add a guard test that flags hand-written markers against the ladder. **Class C (defensive).**

---

## 📌 HYGIENE BATCH (approved as ONE docs/comment pass)

- **RULING: Approve all six as a single docs/comment-pass dispatch.**
- **Implement:**
  1. compulsionService.js:12-13 — stale header comment (made stale by the #932 B-2 dead-registration deletion; the cite had already drifted :548 vs :537).
  2. CharAbilities dead prop — DELETE the `onReroll`/`onStrokeOfLuck` pass at CharSheet.jsx:830-831 (CharAbilities.jsx:281 destructures `_onReroll`/`_onStrokeOfLuck` unused; zero readers verified — the same shape as the #924 B-1 dead-prop removal that landed cleanly). ⚠ CharSheet.jsx is HOT — single-hunk discipline, verify landed hunks byte-undisturbed.
  3. dominateHandler.restore-balance.test.js:23-25 — stale cross-ref comment (made false by the #911 Compulsion flip).
  4. HexMap3D init-error copy — "WebGL is not available" renders for ANY init failure → honest copy.
  5. The digest Appendix-A comment batch — isRageActive header · B1-5 stale census/L-refs · reactionDebuffHandler:436-438 · restRules-shortRest:190-197 · forcecageService:14-15 + test:50-51 · raceBuffService:263 · B7-E cosmetic "As a Action" · mazeService.test.js:12 · docs-manifest stale notes (the historical note stays — rewriting it would falsify history).
  6. #883 siblings — applyMartialArtsDie 5e/2024 dedupe (needs a fence lift) + the 2024 popup "(long_rest)" raw display (cosmetic).
- **Class:** docs/comment pass + one verified-zero-reader one-line dead-prop removal. Low risk, real clarity value.

---

## Dispatch sequencing (orchestrator judgement — owner did not mandate an order)

- **Quick wins first (small, disjoint, low-risk):** the 📌 hygiene batch · R5-GAP2 (Aura data removal) · R5-46 (Sacred Flame data) · R6-901 (document) · R6-931-1 (log-leg fold) · R4-LH-2 (Otto's badge copy) · the Theme-1 family (MA-1…MA-5 are one coherent fence-aware wave — serialize the shared-file faces).
- **Verify-first micros (read-only verify → apply-or-cancel):** R5-41 (Scimitar) · R5-22D (War Caster) · R6-B3 (EAM row + DC) · R6-911 (Restore Balance) · R6-931-2 (Trickster).
- **Feature-sized builds (own waves, scoped):** Theme 3 Symbol (largest — 3.1+3.2+3.3 together) · Theme 2 magic items (2.1/2.3 data+consumer, 2.5+2.6 combined unification+hook, 2.2/2.4 data) · R5-7 (2024 general immunity) · R5-899 (Tiefling + 5e subrace).
- **Behavior/semantics fixes:** R4-LH-1/3/4 · R4-LH-7 · R5-12 · R6-916.
- **Defer/low-priority:** Theme 7 (both) · R6-914 (optional note).
- Fence-disjointness + same-file serialization govern the actual slot plan (the standing model). ONE full-suite sweep at the end (and more frequently if many landings stack).

**Standing reminder:** NO commits (owner-only). Campaign lockdown (`test-campaign` only). Leaf-executor clause on every dispatch. REMOTE dispatches carry the explicit model param; LOCAL carries none.
