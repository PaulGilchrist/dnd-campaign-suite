# Test-Maintain ADJUDICATION RECORD — owner-ruled, READY TO IMPLEMENT

**Purpose:** the owner adjudicated the full ⚠ backlog (101 items) on 2026-12-20 so the NEXT session implements without re-adjudicating or skipping. Each entry: plain description → OWNER RULING → implementation notes. Status is either `READY TO IMPLEMENT` (code/data work remains) or `CLOSED` (adjudicated, no action — do not re-open, do not skip-past-as-open).

**Resume contract:** the next session reads THIS file as the authoritative implementation queue. The backlog ⚠ lines it superseded are marked here by slug + original filing cite (line numbers drift — content-locate by the cite). Tree baseline at adjudication: SWEEP #139-VERIFY GREEN (4027/4027 files · 38,873/38,873 tests · lint clean).

---

## BATCH 1 — Data / book-authority (ruled 2026-12-20; owner: "all as recommended" EXCEPT item 3 overridden to BUILD)

### B1-1. `soulstitch-misnomer` — READY TO IMPLEMENT
- **Issue:** the 2024 Evocation-wizard feature is named "Soulstitch Spells" in `public/data/2024/classes.json:13497` — a name in NO official D&D source (6 web-verified). The book's feature is **Sculpt Spells**; the row's effect TEXT already matches the book, only the NAME + effect KEY (`soulstitch_spells`) are wrong, and it lacks a count formula. (Cite: fixpass#870 STOP+REPORT.)
- **RULING:** rename to match the book.
- **Implement:** name → "Sculpt Spells"; effect key `soulstitch_spells` → `sculpt_spells_allies_auto_save`; add `count_expression: "1 + spell_level"`. ⚠ TRACE the cross-cutting code lane: the `soulstitch_spells` key has its own handler/HANDLER_MAP/modal/rider/router lane, AND #870 registered `sculpt_spells_allies_auto_save` → `handleSculptSpells` for the 5e row (name-agnostic modal + stamp-driven consumption). After the rename the 2024 row routes to `handleSculptSpells` — VERIFY that handler serves the 2024 row ruleset-correctly (or migrate the legacy soulstitch key onto the shared handler). Data Authority: owner-sanctioned by this ruling; cold-disk + JSON-validity + markers-only.

### B1-2. `deflect-data-declaration` + `martial-arts-die-token` — READY TO IMPLEMENT
- **Issue:** the 2014 Deflect-Missiles "spend 1 ki → throw the caught missile as a ranged attack" mechanic was BUILT + synthetic-proven this session (#872) but the data row was never told to use it, and its damage formula's `martial_arts_die` token resolves to a flat **1d4 at every monk level** for 2014 characters (should scale d4→d6→d8→d10→d12). (Cite: fixpass#872 DATA DIFF REPORT.)
- **RULING:** approve the data declaration AND fix the dice token.
- **Implement:** (a) add `redirectAttack: { range: "20/60 ft.", damage: "1d[martial_arts_die] + DEX modifier" }` to the 5e Deflect Missiles row (`public/data/classes.json:6592-6596`). NOTE the book gives NO throw-damage formula — this is the "counts as a monk weapon" reading (the literal caught-missile die is unknowable to the app). (b) fix the 5e `martial_arts_die` token resolution: `automationExpressions.js:107` reads the flat 2024-shape field, but 5e rows carry `class_specific.martial_arts {dice_count, dice_value}` — make the token resolve the 5e scaling dice. Data Authority: owner-sanctioned; cold-disk + JSON-validity.

### B1-3. `resistance-ruleset-aware` — READY TO IMPLEMENT (ENGINE BUILD — largest item; OWNER OVERRIDE: build, not strip)
- **Issue:** the Resistance cantrip's 5e TEXT is correct 2014 ("roll a d4, add it to one saving throw of its choice, before or after, once, then the spell ends" — 7-source web-verified), but the app's MECHANIC implements the 2024 redesign ("reduce damage by 1d4 + a damage-type chooser") for EVERY caster regardless of ruleset. 2014 casters read the right text and get the wrong effect. (Cite: fixpass#844 STOP+REPORT + GATED :1084.)
- **RULING (owner override):** BUILD the ruleset-aware mechanic.
- **Implement:** an engine build — the 5e row gets the 2014 effect (d4 added to one chosen save, then the spell ends), the 2024 row keeps damage-reduction. Requires: a ruleset-aware cast lane (`gateResistance` at spellGates.js:594-605 currently sends EVERY caster through the 2024 chooser), a NEW automation dispatch for the 2014 "d4-to-one-save" effect (no such type exists today — the closest sibling, 2014 Bless, carries NO automation), save-prompt integration, the once-then-ends lifecycle, + tests. Treat as a scoped feature build (the no-latch-duplication law + registry-first effect keys). The disk rows' TEXT is already correct — no data edit needed for the text.

### B1-4. `hold-text-typos` — READY TO IMPLEMENT (typos only; verbatim rewrite = optional polish, NOT required)
- **Issue:** Hold Monster's turn-end sentence was fixed to verbatim book text this session (#843). Remaining: the `higher_level` field has two outright typos — "level 6 or higher LOCATION" and "30 feet O F each other". Hold Person (:5768) carries lowercase "wisdom". (Cite: fixpass#843 follow-on.)
- **RULING:** fix the typos (objective data errors). The broader full-verbatim description rewrite + the lowercase-"wisdom" carry-note are OPTIONAL polish — not required by this ruling.
- **Implement:** `public/data/spells.json:5734` higher_level field — "LOCATION"→"levels", "O F"→"of". Data Authority: owner-sanctioned; cold-disk + JSON-validity + markers-only.

### B1-5. `seven-feats-surfacing` — READY TO IMPLEMENT
- **Issue:** the SAME "feat is invisible because its data lacks a `benefits` array" defect fixed this session for Inspiring Leader/Charger/Defensive Duelist (#779) affects SEVEN more 5e feat rows: elemental-adept · lucky · savage-attacker · tough (carry automation that never surfaces) + magic-initiate · ritual-caster · skilled (gate-blocked in popups/validators). The `featBuffService.js:546` entry gate returns an empty envelope for a benefits-less row. (Cite: fixpass#779 follow-on.)
- **RULING:** apply the same proven fix.
- **Implement:** add verbatim book `benefits` text to all seven rows in `public/data/feats.json` (the #779 shape — verbatim text, zero invented words; the per-row marker set grounded in the vocabulary readers + book text). Data Authority: owner-sanctioned; cold-disk + JSON-validity; rules-verify each row's text against its 2014-era book description FIRST (STOP+report any text divergence).

### B1-6. `dragon-lair-duration` — READY TO IMPLEMENT
- **Issue:** Adult Copper and Young Copper have IDENTICAL rules text for a mud lair action, but the Young row's duration field is truncated ("until hardened (advisory)") vs. the Adult's full book text. (Cite: fixpass#726 follow-on.)
- **RULING:** converge the truncated row.
- **Implement:** `public/data/monsters.json` Young Copper lair_mud row — duration → the full Adult Copper text ("until the dragon uses this lair action again or dies; mud hardens at initiative count 20 next round (advisory)"). Data Authority: owner-sanctioned; cold-disk + JSON-validity.

### B1-7. `cloak-ring-save-bonus` — READY TO IMPLEMENT
- **Issue:** Cloak/Ring of Protection declare `saving_throw_bonus: 1` in magic-items.json, but ZERO code reads the field — the +1 save is silently dropped for both rulesets (RAW grants +1 AC AND +1 saving throws). (Cite: fixpass#694 follow-on.)
- **RULING:** wire the field up (RAW grants it).
- **Implement:** CODE fix — add the consumer that reads `saving_throw_bonus` and applies +1 to saving throws for these items, both rulesets (mirror the AC-gate lane the W2(a) ruling landed). The data field already exists; no data edit.

### B1-8. `unknown-tokens-harmless` — CLOSED (adjudicated, no action)
- **Issue:** scrollCheckDC "10 + spell_level" + Arcane Ward wardHpExpression use vocabulary the engine can't resolve. (Cite: fixpass#755 follow-on.)
- **RULING:** close as harmless — ALREADY covered by the Q8/#781 ruling (scrollCheckDC is GM-adjudicated prose by design; Arcane Ward computes numerically at five consistent sites, the expression strings are inert pass-through cargo; the engine's unknown-token contract is sound + pinned). Optional inert-field hygiene DEFERRED (non-blocking).
- **Implement:** NONE. Do not re-open; do not skip-past-as-open.

### B1-9. `pp60-inert-fields` — READY TO IMPLEMENT (low priority)
- **Issue:** seven inert never-read data fields (song_of_rest_die ×4 · half_max_hp · bonusExpression speed ×2) + inert damageExpression strings (Thought Shield "RAW damage" ×2 · Mage Slayer "weapon_attack") — confirmed never-read, zero behavior either side. (Cite: fixpass#712 residual.)
- **RULING:** retire them (no-dead-code hygiene).
- **Implement:** remove the inert fields from the data rows (cold-disk + JSON-validity + markers-only). LOW PRIORITY. Re-confirm inert at current bytes before deleting (the features work via trigger-routed lanes that never read the strings).

### B1-10. `frostfall-divergence` — CLOSED (adjudicated, no action)
- **Issue:** the frozen Frostfall demo campaign has 4 player rows whose row heads diverge from their hydrated buckets. (Cite: fixpass#768 trace-adjacent.)
- **RULING:** awareness only — NO action. It is a frozen pre-law production demo; the owner's rebake law declares non-skeleton rows "advanced/engine truth … NEVER touched" (initiativeService.js:219-220). Campaign lockdown (test-campaign only) also applies.
- **Implement:** NONE. Do not re-open; do not skip-past-as-open.

---
*(Batches 2–9 appended as the owner rules them.)*
## BATCH 2 — Rules-fidelity (ruled 2026-12-20; owner: "6: DEX. all remaining as recommended" — item 9 findLastAttack-residual HELD, see note)

### B2-1. `fleet-rider-crit` — READY TO IMPLEMENT
- **Issue:** 7 additive-damage "rider" lanes roll plain `rollExpression` and never crit-double (RAW: extra damage dice double on a crit). Lanes: buildTargetEffectsStep (attackRollDamageCalc.js:233 GM manual damage_bonus) · huntersMarkDamage.js:47 · hexDamage.js:19 · superiorHuntersPrey.js:73 · assassinate.js:39 · epitomeEmpoweredStrikes.js:22 · colossusSlayer.js:21. (Cite: fixpass#833 follow-on.)
- **RULING:** extend crit-doubling to all seven.
- **Implement:** the #833 Enhanced Unarmed Strike machinery is the proven template (`rollExpressionDoubled` + the '*2' formula stamp + the dice-only doubling). Per-lane: the rider die joins the crit-doubling. Verify each lane's damage flows through the crit path.

### B2-2. `interception-feat-routing` — READY TO IMPLEMENT
- **Issue:** the 2024 Interception FEAT (2024/feats.json:1634-1656) authors `type:'damage_reduction'` → lands on the holder-only lane → REFUSES in its own trigger situation (an ALLY being hit); the Interception FIGHTING STYLE synthesizes `type:'interception'` → the correct ally lane (interceptionHandler). Plus case-less triggers still hit the matchesTrigger `return true` fail-open (damage_taken_of_chosen_resistance_type · nonmagical_bludgeoning_piercing_slashing · creature_hits_ally_within_5ft). (Cite: fixpass#709 follow-on.)
- **RULING:** fix the feat routing + close the trigger gap.
- **Implement:** route the FEAT to the ally lane (the row carries a `target:'ally'` marker a generalization can key on — or synthesize `type:'interception'` like the fighting style); add the missing matchesTrigger cases. Rules-verify the feat text first.

### B2-3. `save-contract-gaps` + `maze-no-save` — READY TO IMPLEMENT
- **Issue:** Hypnotic Pattern (5e+2024) · Symbol (5e+2024) · Maze (2024) force saving throws with NO saveDc contract → null-render + DC-10 last-resort. AND Maze's `saveType:"WIS"` is rules-WRONG — Maze allows NO saving throw at all. (Cite: fixpass#718 follow-on.)
- **RULING:** add the DC contracts to the three; remove Maze's save.
- **Implement:** author the saveDc contract for Hypnotic Pattern + Symbol (both rulesets); for Maze, REMOVE the save (the spell grants no save — a target that fails nothing) — rules-verify the Maze text + the saveType removal against the book. Data Authority: owner-sanctioned; cold-disk + JSON-validity.

### B2-4. `charm-immunity-service-law` — READY TO IMPLEMENT
- **Issue:** 7 five-see spell rows carry a charm-immunity clause ("a creature that can't be charmed automatically succeeds") that no service gate reads — GM-adjudicated. Compulsion is the clearest sibling (its own header documents the clause). (Cite: fixpass#704 follow-on.)
- **RULING:** convert all seven to service-law automatic enforcement (the W12(a) precedent).
- **Implement:** the 7 rows — Compulsion · Enthrall · Irresistible Dance · Magic Circle · Mass Suggestion · Protection from Evil and Good · Suggestion. Mirror the W12(a)/compulsionService conversion (charm-immunity → an automatic success gate in the service lane, not a reminder). Rules-verify each row's clause text.

### B2-5. `monk-weapon-dex` — READY TO IMPLEMENT
- **Issue:** Martial Arts should let a Monk use DEX for unarmed strikes AND monk weapons; the app swaps only the damage die, not the ability. #736 (this session) removed the buggy `max(STR,DEX)` that accidentally granted DEX, so monk weapons now honestly read STR — rules-wrong. (Cite: fixpass#736 follow-on.)
- **RULING:** implement the DEX substitution for monk weapons.
- **Implement:** the Martial Arts ability substitution (monk weapons + unarmed → DEX for attack AND damage), both rulesets (5e has the same structural gap). ⚠ VERIFY the interaction with the finesse property (MA-weapon vs finesse precedence) + the exact MA text scope per edition — the owner flagged "you know the MA text best." Rules-verify before dispatch.

### B2-6. `elemental-burst-dc` — READY TO IMPLEMENT (OWNER CALL: DEX)
- **Issue:** ElementalBurstModal.jsx:37 computes the save DC INLINE as 8+DEX+PB, never reading the row's saveDc token / buildSaveDc; a sibling "Manipulate Elements" text says the monk's elemental spells use WIS. (Cite: fixpass#721 follow-on.)
- **RULING (owner):** **DEX** is correct.
- **Implement:** align the modal to the row's saveDc token via buildSaveDc (stop the inline computation) with DEX as the ability — and reconcile the sibling WIS text if it diverges (rules-verify; the owner ruled DEX, so the WIS text is the suspect). Also add the missing 'spell_save_dc' token-passthrough pin to save.test.js's ABILITY_DC loop (:385-392, the #629-era coverage gap).

### B2-7. `commanding-presence-saveability` — READY TO IMPLEMENT
- **Issue:** the Commanding Presence maneuver save DC uses CHARISMA (maneuvers.js:165 hardcode + builder mirror; MN-004 pins Charisma DC 19) but the app's own 2024 classes.json defines maneuver save DCs as 8 + STR/DEX + PB. Code contradicts data. (Cite: fixpass#865 residual.)
- **RULING:** align to STR/DEX (matches the app's own data).
- **Implement:** change the maneuver save-DC ability to STR/DEX per the data; ⚠ this CHANGES the pinned DC value (MN-004's Charisma DC 19) — flip the pin honestly with a documenting comment. Rules-verify the maneuver save-DC ability against the book (the owner's data says STR/DEX).

### B2-8. `save-lane-resistance-fold` — READY TO IMPLEMENT (complex)
- **Issue:** the save lanes' local pre-reduction does NOT fold the other runtime resistance sources the attack lane's canonical pipeline folds (aura resistances · epitome/elemental-affinity/boon player channels · generic player buff resistanceTypes · silence thunder immunity). Pre-existing gap. (Cite: fixpass#740 follow-on.)
- **RULING:** extend the save lanes' fold to the canonical pipeline's full source list.
- **Implement:** trace the attack lane's canonical resistance-fold source list, then extend the save lanes' pre-reduction to match. Complex — verify each source applies correctly to a save (not just an attack). Rules-verify (resistance applies to save damage per RAW).

### B2-9. `findlastattack-ambiguous-residual` — HELD (needs the owner's specific per-lane call; "as recommended" does not resolve it — the recommendation WAS "your call")
- **Issue:** 2 hybrid reaction lanes whose 2014 vs 2024 book text differs + the handler implements one ruleset: (a) superiorHunterDefenseHandler.js:146 — 2014 Uncanny Dodge "hits you with an attack" vs 2024 "when you take damage" (handler is a halve+resistance hybrid, ruleset-blind); (b) beguilingDefensesHandler.js:148 — 2014 charm-reflection vs 2024 "hits you with an attack roll" (handler implements 2024 ONLY). Plus monster-side spell-attack admissibility (monsterJinx.js:81 + monsterRedirectAttack.js:81 accept attack||spell-attack). (Cite: fixpass#841 residual.)
- **STATUS:** HELD — the owner's "all as recommended" does not adjudicate this (the recommendation requested the owner's rules view). DEFAULT READ offered for confirmation: gate EACH hybrid lane PER RULESET using the app's dual-ruleset pattern (5e character → the 2014 trigger; 2024 character → the 2024 trigger); for beguilingDefenses the 2014 charm-reflection behavior is UNIMPLEMENTED → either build it for 5e or document the 5e gap; monster-side → LEAVE ungated (monsters aren't player characters; the attack-only gate was for player reaction lanes). AWAITING the owner's confirm/adjust OR a defer.

## BATCH 2 ITEM 9 — RESOLVED (ruled 2026-12-20; supersedes the B2-9 HELD entry above)
### B2-9. `findlastattack-ambiguous-residual` — READY TO IMPLEMENT
- **RULING (owner, per-lane):** (a) superiorHunterDefenseHandler.js:146 → gate PER RULESET — 5e character uses the 2014 "hit by an attack" trigger, 2024 character the 2024 "when you take damage" trigger (make the ruleset-blind hybrid ruleset-aware). (b) beguilingDefensesHandler.js:148 → BUILD the 2014 charm-reflection behavior for 5e characters (the handler is 2024-only today — close the 5e gap; it is real work, owner chose build over document). (c) monster-side (monsterJinx.js:81 + monsterRedirectAttack.js:81) → LEAVE AS-IS (ungated; monsters aren't player characters).
- **Implement:** (a) ruleset-aware trigger gate; (b) build the charm-reflection lane for 5e; (c) no change. Rules-verify each hybrid's 2014/2024 text first.

## BATCH 3 — Service-logic judgment calls (ruled 2026-12-20; owner: "Batch 3 item 11: change to hp_change. All other as recommended")

### B3-1. `corrupt-heal-refusal-console-only` — READY TO IMPLEMENT
- **Issue:** warMagicSpellHandler.js:352-366 + massHealUtils.js handle():94-99 surface a player-facing refusal (a campaign-log row / a popup) when the heal expression is CORRUPT (unresolvable). Family law: a corrupt store is a developer/data issue → console-only, NO W13=A row / popup on a corrupt face. (Cite: fixpass#394 follow-ons 1+2.)
- **RULING:** make both console-only on the corrupt face (suppress the player-facing refusal surfaces for corrupt data; the honest loud face stays for genuine game refusals).
- **Implement:** the corrupt face → console.error only (the #810/PP143 guard idiom); the lane's existing genuine-refusal surfaces stay for real game refusals. Structural change to the two lanes' corrupt path — verify the genuine-refusal path is untouched.

### B3-2. `cutting-words-uses-check` — READY TO IMPLEMENT
- **Issue:** reactionDebuffHandler.js (Cutting Words) gates its spend patch (:442) + refusal check (:850) on `effectiveUsesMax > 0` — the same "skip the uses check when max ≤ 0" fail-open shape #690 fixed for Mantle. The `usesMax || bardicUsesMax` fallback (:417) may already neutralize it; reachability UNVERIFIED. (Cite: fixpass#690 follow-on.)
- **RULING:** trace reachability; if reachable, apply the validate-first guard (fleet-consistent).
- **Implement:** trace whether CHA≤0 with a uses_expression produces the fail-open; if yes, guard it (#710/#361 idiom); if the fallback already neutralizes it, document + close.

### B3-3. `animal-shapes-vacuous-success` — READY TO IMPLEMENT
- **Issue:** animalShapesService.js:74-94 `continue`s past skipped targets without pushing a result — if EVERY target is skipped, `[].every(...)` returns true → `{ok:true}` over nothing attempted. (Cite: fixpass#830 follow-on.)
- **RULING:** return an honest failure when nothing was attempted.
- **Implement:** an all-skipped call returns `{ok:false, reason}` (or a per-target results contract — the lane's honest shape); the host lanes (#813/#830) already surface refusals. Service-lane ruling per the :1123 note.

### B3-4. `shapechange-chooser-teardown` — READY TO IMPLEMENT
- **Issue:** the cast-flow Shapechange chooser's `pendingShapechange` is armed by gateShapechange (spellGates.js:161) but NOTHING clears it — the local confirm runner doesn't and onCancel is a no-op → the modal never tears down on confirm/cancel. (Cite: fixpass#830 follow-on 3.)
- **RULING:** fix the lifecycle.
- **Implement:** clear `pendingShapechange` on BOTH confirm and cancel (the chooser's terminal seams); verify no other lane depends on the stale pending flag.

### B3-5. `is-healing-sign-stamp-intercepts` — READY TO IMPLEMENT
- **Issue:** relentlessEnduranceService.js + deathWardService.js hp_change rows lack `isHealing` while the #831 siblings (undyingSentinel/boonOfRecovery) carry `isHealing: newHp > 0`; the sign-stamp law (healingRoll.js:88) would govern the extension. (Cite: fixpass#832 follow-on 1.)
- **RULING:** extend the sign law to the intercept-rescue rows.
- **Implement:** add `isHealing: newHp > 0` to both rows (mirror the #831 siblings exactly).

### B3-6. `spell-validation-prepared-grant` — READY TO IMPLEMENT
- **Issue:** spellValidation.js:128-150 carries an independent prose parser LACKING the prepared-grant capture the #681 ruling added to the pre-select lane — the Forest Gnome's "Speak with Animals" grant is invisible to its race-source allowed-spell extraction. (Cite: fixpass#681 follow-on.)
- **RULING:** extend the same fix (family extension of the #681/W13(a) ruling).
- **Implement:** add prepared-grant capture to spellValidation.js's parser (mirror the #681 landed shape); flip the test pins (:103-128, :396) honestly.

### B3-7. `starry-fallback-collector` — READY TO IMPLEMENT
- **Issue:** automationInfoBuilder/starry.js:21 fallback `auto.resourceKey || 'starryFormUses'` is DEAD in production (disk rows always carry resourceKey) + defaults to the WRONG key; usesKey.test.js:49 blind spot — the disk cross-check collector requires `node.automation.resourceKey` to be a STRING, but Starry Form's automation is an ARRAY → the row is invisible to the derived-key-vs-disk law (how the dead byte survived). (Cite: fixpass#711 follow-on.)
- **RULING:** flip the fallback + its pin together; teach the collector to walk array automations.
- **Implement:** retire the dead fallback (+ flip starry.test.js:77 the pin-and-fallback unit together); extend the collector to walk array-shaped automations so the disk cross-check sees Starry Form.

### B3-8. `dark-ones-luck-axis-silent-face` — READY TO IMPLEMENT
- **Issue:** the 5e Dark One's Luck seed is exactly 1 use (fix#346, trackedResources.js:427) but the handler null-store fallback (darkOnesLuckHandler.js:21-25), the CharSheet dice-popup wrapper (:536-539) + the sheet UI maxGetter (CharClassFeatures.jsx:734) are all CHA-based → a 5e Fiend warlock's first press resolves CHA-mod uses. AND CharSheet.handlers.js:552 returns SILENTLY at zero uses (no popup/row) while the handler lane logs a W13 refusal. (Cite: fixpass#732 follow-on.)
- **RULING:** align the uses-axis to the rules-true seed; make the silent zero-uses face loud.
- **Implement:** the 5e uses-axis resolves the rules-true seed (1), not CHA-mod, on the first press; the silent zero-uses return → a W13 refusal + popup (mirror the handler lane's loud face). ⚠ NOTE: #814 (this session) already landed the DRL zero-uses loud refusal + the uses-axis convergence for the CharSheet handler — VERIFY what remains vs what #814 closed before dispatching (some of this may already be fixed).

### B3-9. `client-timestamp-documented-optional` — READY TO IMPLEMENT (close)
- **Issue:** 144 of 274 non-test addEntry call sites omit a client-side timestamp. The #783 trace PROVED it VESTIGIAL — the server overwrites timestamp/id/session unconditionally (anti-forgery design, log.js:99-116, pinned log.test.js:812-825); stamped ≡ unstamped rows byte-identical; zero pre-POST readers. (Cite: fixpass#65 census + #783 trace.)
- **RULING:** DOCUMENTED-OPTIONAL + a one-line comment at logService.addEntry; close the item (zero churn — the trace's recommended option; NOT the 134-site removal).
- **Implement:** add the one-line comment documenting the server-overwrite doctrine; close the ⚠ line. No code-behavior change.

### B3-10. `searing-vengeance-stamp` — CLOSED (owner confirmed 2026-12-20: heal-to-alive)
- **Issue:** searingVengeanceHandler.js:284-292 (logSearingHeal) writes an hp_change row without a resurrection stamp; the open question was whether its lane is a death→life crossing (stamp) vs a heal-to-alive (no stamp). (Cite: fixpass#831 follow-on 2.)
- **RULING (owner):** the lane is **heal-to-alive** — NOT a death→life crossing. Therefore NO resurrection stamp is correct; the current no-stamp row is right as-is.
- **Implement:** no code change. OPTIONAL: a one-line comment at logSearingHeal documenting "heal-to-alive — no resurrection stamp (owner ruling 2026-12-20)" so the question is not re-raised. Do not re-open; do not skip-past-as-open.

### B3-11. `relentless-rage-hp-change` — READY TO IMPLEMENT (OWNER OVERRIDE: change the row type)
- **Issue:** relentlessRageService.js:206-218 (the 4th ZERO_HP_INTERCEPTOR) clears the death bucket but logs `type:'ability_use'` (save-gated, hpGained) — NOT the hp_change resurrection family the BATCH-3 stamp ruling scoped. (Cite: fixpass#832 follow-on 3.)
- **RULING (owner):** change the row to `hp_change` (it IS a death-prevention HP change — 0→1 — so hp_change is the honest family; it then joins the resurrection:true stamp set per BATCH-3).
- **Implement:** change the row type ability_use → hp_change; add `resurrection: true` (mirror the #831/#832 intercept siblings); ⚠ VERIFY the row's fields render correctly as hp_change (LogHpHealingEntry + the audit lanes) + no consumer keyed on `ability_use` for this row breaks; note the save-gate semantics (a successful CON save vs an automatic intercept) in a comment.

### B3-12. `warding-bond-value-chip-align` — READY TO IMPLEMENT
- **Issue:** getSaveBonus gates the WHOLE expression on the ability list — a CON-only feature token makes Warding Bond's +1 (all saves) render 0 on non-CON saves in the column, while the chip lane (ability-blind) still shows it (value-vs-chip inconsistency). (Cite: fixpass#737 follow-on.)
- **RULING:** align the value lane's gate semantics with the chip lane.
- **Implement:** the value lane shows the +1 consistently with the chip (Warding Bond is a +1-to-ALL-saves feature — the ability-list gate shouldn't zero it on non-CON saves); OR ratify status quo if the owner prefers — the ruling is ALIGN.

## BATCH 4 — Family-sweep follow-ons (ruled 2026-12-20; owner: "Batch 4 all as recommended. B4-10: plumb")

### B4-1. `isnpc-routing-family-sweep` — READY TO IMPLEMENT
- **Issue:** the Eyebite routing quirk #728 fixed (`type === 'npc'` allowlist misroutes 'monster'/type-less targets to the PLAYER-prompt lane) exists in ~7 sibling modals: BlindnessDeafnessModal:82 · SaveAttackHealModal:170 · HypnoticPatternModal:93 · MassSuggestionModal:109 · AOEConditionModal:428 · ElementalAttunementModal:460 · TashasLaughterModal:195. (Cite: fixpass#728 follow-on.)
- **RULING:** extend the fix to the family (fleet canon keys on the PLAYER check — SetConditionModal:159 idiom; #728 inverted Eyebite to `type !== 'player'`).
- **Implement:** invert each sibling's allowlist to the PLAYER-check idiom. ⚠ SEQUENCE around ElementalAttunementModal (FG ×4 lanes — ranks 56/57/58/68). Report-only companions: SecondaryTargetModal:75 `isNpcOrMonster` (display concern) + EyebiteEffectModal handleSaveResult re-stores storeSpellLastAttack (fleet-outlier clobber hazard) — owner call if revisited, not in this sweep.

### B4-2. `restore-balance-save-lane-siblings` — READY TO IMPLEMENT
- **Issue:** the #858 armed-reaction extension covered two save lanes; same-class siblings remain: dominateHandler.js:198 + crownOfMadnessHandler.js:153 (NPC auto-resolved saves via the shared charmSpellUtils.rollNpcSave with advantage, never consult the armed flag — the helper was left PURE so their behavior is byte-unchanged) · applyDamage.js handleNpcConcentrationBreak:919 · ConcentrationPromptModal.jsx + concentrationPromptRoll.js (the player concentration PROMPT modal, distinct from the extended SavePromptModal). (Cite: fixpass#858 follow-on.)
- **RULING:** extend the armed-flag consult, per-lane triage.
- **Implement:** mirror #858's consumeArmedRestoreBalance 'save' idiom; SKIP any lane whose save presentation already routes through the extended SavePromptModal (report the routing proof); the player-branch routes are already covered.

### B4-3. `energy-redirection-pre-picker-spend` — READY TO IMPLEMENT
- **Issue:** reactionDamageHandler.js:748 — energyRedirection spends in handle() before its picker (the same W10(a) pre-picker class BATCH-5 items 5-7 fixed). (Cite: fixpass#864 observation.)
- **RULING:** extend spend-on-confirm.
- **Implement:** the #864 payRedirectCostOnConfirm + #821 four are the proven shapes (gate-at-handle, spend-at-confirm, fresh re-read, cancel spends nothing).

### B4-4. `pre-picker-spend-residual-siblings` — READY TO IMPLEMENT
- **Issue:** executeMovementManeuver Bait-and-Switch (ac_bonus_and_swap) + executeManeuver RUNNER_STEPS baitAndSwitchChoice + sweepingAttackTarget — the same W10(a) pre-picker waste class with pairable confirm legs. (Cite: fixpass#866 report.)
- **RULING:** extend spend-on-confirm.
- **Implement:** the #866 spendSuperiorityDieOnConfirm transport shape ports 1:1; the sweeping lane additionally needs the pendingSweepingAttack runtime stash to ride the payload or the confirm re-read.

### B4-5. `monster-cast-lane-stamp` — READY TO IMPLEMENT
- **Issue:** #789 landed the PC cast-event source; monster UTILITY/advisory casts stamp NOTHING (monsterUtilitySpellCast.js · MonsterCardModal CLA-325 advisory route · lair/legendary-advisory) → invisible to the cast-event gate (Mage Slayer etc.). Monster attack-roll + save-lane casts ARE visible via the lastAttack leg. (Cite: fixpass#789 follow-on.)
- **RULING:** extend the stamp (the Wave 19 "any creature" intent).
- **Implement:** stamp the cast-event record at the monster utility/advisory cast seams (mirror #789's lastSpellCast shape).

### B4-6. `feature-action-cast-stamp` — READY TO IMPLEMENT
- **Issue:** blessHandler.js 'bless:' rows + spellCastHandler.js free_spell — utility casts via FEATURE rows (not the spell-cast service) bypass executeSpellCast → invisible to the cast-event gate. The canonical utility-cast example (Bless) is exactly this shape via the feature handler. (Cite: fixpass#789 follow-on 2.)
- **RULING:** extend the stamp to those lanes.
- **Implement:** route the feature-action utility casts through (or stamp alongside) the cast-event seam.

### B4-7. `pd-ea-oa-enforcement-state` — READY TO IMPLEMENT
- **Issue:** the no_opportunity_attacks state-rider was scoped to the base Disengage click (#839); Patient Defense (both branches) + Escape Artist stamp the disengage EVENT but lack the te STATE that opportunityTrigger.js consumes for RAW OA enforcement. EA's feats.json even DECLARES noOpportunityAttacks:true which resolveDisengageLeg never realizes. (Cite: fixpass#839 follow-on.)
- **RULING:** extend the state-write rider to both faces.
- **Implement:** write the no_opportunity_attacks te row alongside the event stamp (the base-click rider shape); EA — realize the declared field.

### B4-8. `standalone-pause-subclass-census` — READY TO IMPLEMENT (trace-first)
- **Issue:** (1) the OTHER pause subclasses in the standalone lanes remain UNROUTED (damageTypeChoice/divineFury/cunningStrike/charger/attackRiderManeuvers/tacticalMaster/shieldBashRider — reachability from the standalone lanes UNTRACED). (2) The CharBonusActions tab is UNTRACED (hosts the 2024 bonus-action cantrips Produce Flame/Shillelagh; does NOT import useAttackDamageResolution — a different damage-lane shape). (3) Sacred Flame data observation. (Cite: fixpass#869 follow-ons.)
- **RULING:** trace reachability first.
- **Implement:** (1) trace each pause subclass's reachability from the standalone lanes — wire what's reachable (the #869 modal-host shape), close what's inert with the proof. (2) trace the CharBonusActions damage lane. (3) Sacred Flame attack_type → data census (owner data-ruling if divergent).

### B4-9. `external-stranding-census-gap` — READY TO IMPLEMENT
- **Issue:** TashasLaughterModal · CalmEmotionsModal · HypnoticPatternModal consume issuePlayerSavePrompt + the AreaEffectSaveFlow.utils useSaveResultListener/useSaveDismissedListener hooks and WAIT on the result lane — they strand on a GM clear and were MISSED by the :1127 census because they call issuePlayerSavePrompt directly, not sendSavePrompt. (Cite: fixpass#875 follow-on.)
- **RULING:** extend the retire-echo idiom.
- **Implement:** the #875 four-lane adoption template (per-modal detector + terminal face — a hook-level fix cannot carry the idiom faithfully; the terminal face is modal-owned).

### B4-10. `pp127-lucky-prop-plumbing` — READY TO IMPLEMENT (OWNER: plumb)
- **Issue:** the #873 hub-side fold folds forcedMode/advantageReason for EVERY spell-attack path, but the CLA-216 Lucky TRIPLE does NOT reach CharSpells/CharReactions (those lanes carry no `conditionEffects` prop — CharSheet.jsx owns the CE-pipeline prop); CharReactions also carries neither conditionAttackMode nor conditionEffects (the attacker-own-condition face, e.g. a blinded attacker, doesn't fold). (Cite: fixpass#873 follow-on.)
- **RULING (owner):** plumb the props.
- **Implement:** fence-widening — plumb `conditionEffects` (CharSpells + CharReactions) and `conditionAttackMode` (CharReactions) from CharSheet.jsx into those lanes' carriers so the Lucky triple + attacker-own-condition fold everywhere. The #873 lazy-carrier shape is the template. ⚠ CharSheet.jsx is a HOT FILE — verify the #829/#794/#873 hunks byte-undisturbed.

## BATCH 5 — Code-cleanup / dead-code + corruption-guard residuals (ruled 2026-12-20; owner: "1: re-census. 6: converge. 13: can't we remove the fallback? [→ remove the silent ||6, replace with a validate-first guard — family law] All others as recommended")

### B5-1. `latch-lane-recensus` — READY TO IMPLEMENT (re-census)
- **Issue:** an old census (fixpass#42) flagged ~35 self-contained numeric latch lanes not routed through the oncePerTurn helper (internally consistent, not dead-compat). OVERLAPS the three latch-convergence waves that landed this session (#822 FAM-LATCH 37 keys · #845/#847 non-census · #849-#860 round-latch 28 sites).
- **RULING (owner):** re-census.
- **Implement:** re-census the ~35 lanes at current bytes; converge ONLY what remains non-canonical onto the landed shape; close lanes the waves already addressed. Low priority (internally consistent).

### B5-2. `giantancestry-zero-consumer-retire` — READY TO IMPLEMENT
- **Issue:** getOptionByName (giantAncestryOptions.js) + makeAction (giantAncestry.test.setup.js) now have ZERO consumers (#838 census, current-source-proven). (Cite: fixpass#838 follow-on 1.)
- **RULING:** retire (no-dead-code law).
- **Implement:** delete both; verify GIANT_OPTIONS' fixture pin is not orphaned (it stays live).

### B5-3. `animalshapes-twin-retire` — READY TO IMPLEMENT
- **Issue:** useComplexSpellHandlers' handleAnimalShapesBeastConfirm is exported by useSpellMetamagicFlow but NO component destructures it — CharSheet.jsx:739's own twin is the production one (#813); #830 fixed both to the same honest-refusal shape. (Cite: fixpass#830 follow-on 2.)
- **RULING:** retire the dead export (no-legacy — ONE canonical twin).
- **Implement:** delete the flow-lane export + its index re-export; keep the CharSheet twin; verify no other consumer.

### B5-4. `item-name-grammar-unification` — DEFERRED (report-only)
- **Issue:** two item-name grammars coexist repo-wide — parseItemName (suffix-strip "Plate Armor ( +1 )") vs parseMagicItemName (prefix-strip "+1 Warhammer", the live-data form). (Cite: fixpass#610 follow-on 3.)
- **RULING (owner):** defer — report-only, no live defect; unification is a future family-sized refactor candidate.
- **Implement:** NONE now. Stays an open observation.

### B5-5. `rage-name-match-dedup` — READY TO IMPLEMENT
- **Issue:** four component-lane copies of `activeBuffs.some(b => b.name === 'Rage')` (createEffectAdderHandlers.js:74 · CharClassFeatures.jsx:51 · charSummaryCalc.js:158 · SpellDetailPopup.jsx:601) instead of the shared isRageActive helper (W15(a) kept the name-match canon; this is dedup only). (Cite: fixpass#743 follow-on.)
- **RULING:** dedup (extend the helper).
- **Implement:** replace the four inline copies with the isRageActive helper import.

### B5-6. `compute-save-advantage-converge` — READY TO IMPLEMENT (OWNER: converge)
- **Issue:** useLoggedDiceRollSaves.js:78 carries a FOURTH, differently-shaped computeSaveAdvantage (takes pending/saveType/targetEffects/targetChar; returns {saveAdvantage, circleOfPowerAdvantage, targetActiveBuffs}) — outside the three-copy census #746 consolidated. (Cite: fixpass#746 follow-on.)
- **RULING (owner):** converge onto saveRollAdvantage.js.
- **Implement:** trace the return-tuple's consumers, adapt the shape, converge onto the shared module (single-shape law). Shape change — verify every consumer.

### B5-7. `barkskin-ac-floor-ruleset` — READY TO IMPLEMENT
- **Issue:** six display/enforcement lanes hardcode the barkskin AC floor at 17 (the 2024 value) with NO caster-ruleset signal — so 5e barkskinned targets resolve at 17 (should be 16). #695 fixed the HANDLER; these are the siblings. Most consequential: targetAcComputation.js:67 (the HIT-RESOLUTION ENFORCEMENT leg, pinned targetAcComputation.test.js:60). (Cite: fixpass#695 follow-on.)
- **RULING:** fix the enforcement leg (rules-fidelity — 5e floors at 16, 2024 at 17).
- **Implement:** thread the caster's ruleset into the enforcement leg (5e→16, 2024→17); display lanes lower priority (thread where feasible). Rules-verify the barkskin floor per edition.

### B5-8. `damage-resistance-residual-converge` — READY TO IMPLEMENT
- **Issue:** race-rules/2024.js getResistances (:102-145) is STILL a second mechanism (Aasimar via its own prose tokenizer /Resistance to ([^.]+)/ :124; never reads race-level damage_resistance). The raceBuffService lane (4) stays as-is (zero consumers, BATCH-4 ruled). (Cite: fixpass#840 follow-on 1.)
- **RULING:** converge the 2024.js reader.
- **Implement:** race-rules/2024.js reads the structured damage_resistance field (mirror the #840 canonical reader); leave the zero-consumer raceBuffService lane.

### B5-9. `refusal-row-residual-close` — READY TO IMPLEMENT (close)
- **Issue:** three report-only residuals from #861: (a) executeActionManeuvers.js:222/611/799 batch logEntries lane (ALREADY fleet-tokened; conversion = a lane-architecture change), (b) prayerOfHealingLatch.js:28 target-side audit row ('Nothing spent.' would be FALSE for an upstream-spent cast), (c) giantAncestryUtils.js helpers (identity ambiguous — the iv-c/iv-d wave may have converted them). (Cite: fixpass#861 follow-on.)
- **RULING:** close all three.
- **Implement:** (a) accept-as-exemplar (already fleet-tokened — close, no change). (b) keep the honest audit row (correctly NOT a standard refusal — close). (c) close as report-only/ambiguous. Prune the backlog lines; no code change.

### B5-10. `fam-latch-skipped-lanes` — READY TO IMPLEMENT (retry/leave)
- **Issue:** #822 converged 37 latch keys but STOP+REPORTed 4 lanes (fence friction / behavior-change risk — not forced). (Cite: fixpass#822 follow-on.)
- **RULING:** retry if safe, else leave.
- **Implement:** re-attempt convergence on the 4 lanes now that the tree is clean/committed; if fence friction or behavior risk remains, LEAVE them (internally consistent) + document why.

### B5-11. `cla-004-unthreaded-round` — READY TO IMPLEMENT
- **Issue:** attackCalc.js:354 (5e Nick classifier — off-hand 'Action' only in round 1) + attackRollHousekeeping.js:54/:65 (HordeBreaker writer) + CharBonusActions.jsx:495-496 (HordeBreaker reader) call getCurrentCombatRound() WITHOUT campaignName → pinned to round 1. The 2024 twin (attackCalc2024.js:188) threads correctly. (Cite: fixpass#849 census adjacent.)
- **RULING:** thread the campaign through.
- **Implement:** pass campaignName into those getCurrentCombatRound() reads (mirror the 2024 twin's threading).

### B5-12. `clairvoyant-pact-slot-guard` — READY TO IMPLEMENT
- **Issue:** ClairvoyantCombatantModal.jsx:92-93 reads the pact-SLOT bucket unguarded (`Number(getRuntimeValue(...) ?? spellAbilities?.[slotKey] ?? 0)`) + writes `currentSlots - 1` → a corrupt slot bucket writes NaN−1 into the slot pool (the exact fence-B shape fixed for HurlThroughHell via readPactSlotSpend at HurlThroughHellModal.jsx:26-33). Narrower exposure (requires a separately corrupt slot bucket). (Cite: fixpass#859 cross-fence finding.)
- **RULING:** apply the fence-B twin guard.
- **Implement:** mirror HurlThroughHellModal's readPactSlotSpend finite-floor guard.

### B5-13. `caller-side-bi-die-fallback` — READY TO IMPLEMENT (OWNER: remove the fallback → guard)
- **Issue:** DiceRollResult.handlers.js:61 `parseInt(bardicInspirationDie, 10) || 6` — the silent `|| 6` would roll a d6 for a d12 bard on a corrupt stamp. #815 PROVED the live stamp is always a valid numeric string ('6'/'8'/'10'/'12' via resolveBardicDieSize) → the fallback is unreachable in-app. (Cite: fixpass#815 follow-on.)
- **RULING (owner: "can't we remove the fallback?"):** YES — remove the silent `|| 6` (no-fallback law: a d6 default is not rule-defined, it is a fabrication). BUT replace it with a validate-first guard rather than nothing — removing to nothing turns a corrupt stamp into a NaN roll (fabricated damage). Guard: a valid die is used as-is; a corrupt/missing die → loud console.error + honest refusal, zero writes. No d6 fabrication, no NaN. Defense-in-depth (#815 proved unreachable in-app), family-consistent.
- **Implement:** replace `|| 6` with a `Number.isFinite` guard + the loud refusal on the corrupt/missing face.

### B5-14. `paralyzing-breath-clock-shape` — READY TO IMPLEMENT
- **Issue:** paralyzingBreathService:161 escalate still stamps `paralyzedRounds ?? 10` (vestigial numeric surviving rehydrate); sleep/weakening sibling numeric clocks are same-class. Exact bytes documented in the fix#174 report. (Cite: fix#174 producer-done-half.)
- **RULING:** apply the canonical duration shape.
- **Implement:** apply the fix#127 canonical shape (the `until:combat` marker — NOT a wall-clock numeric clock, per the no-game-timers duration policy) + retire the :20 DEFAULT + the SaveAttackAoeModal:816 until-forward + the lane-pin flips (:85/:102/:177/:201/:357). The sleep/weakening siblings ride the same shape. VERIFY the exact shape against the landed fix#127/#174 bytes at dispatch.

## BATCH 6 — UI polish / wrapper honesty (ruled 2026-12-20; owner: "4: gate. All others as recommended")

### B6-1. `unpaid-refusal-note-generic-copy` — READY TO IMPLEMENT
- **Issue:** CreatureSelectionModal's shared UnpaidRefusalNote tail copy says "cast again once SLOTS are available" — slot-flavored wording on ~20 hosts including non-slot refusals (Channel Divinity / Breath Weapon). Cosmetic. (Cite: fixpass#863 owner-note.)
- **RULING:** genericize the wording.
- **Implement:** change the shared tail copy to a resource-neutral phrase ("once the resource is available" or similar); it is shared across ~20 hosts so the generic wording serves all. Cosmetic; verify no pin asserts the exact "slots" string (flip honestly if one does).

### B6-2. `pact-slot-copy-cluster` — READY TO IMPLEMENT
- **Issue:** HurlThroughHellModal.jsx:420 + ClairvoyantCombatantModal.jsx:337 exhaustion danger notes carry the "restore a use" falsehood W3(a) ruled false on five other surfaces — these two weren't in that enumeration; the branch is effectively UNREACHABLE in production (the handler opens the modal only when canUse is true). (Cite: fixpass#727 follow-on.)
- **RULING:** fix the copy for consistency (the ruling already settled the wording).
- **Implement:** 2-line copy fix + 2 pin flips (HurlThroughHellModal.test.jsx:131 LONG_NOTE · ClairvoyantCombatantModal.test.jsx:221).

### B6-3. `inline-style-sweep` — READY TO IMPLEMENT (go-forward policy; OWNER: opportunistic ride)
- **Issue:** the modal-class defect sweep (#456) — listener-leak sub-class CLOSED (not reproducing, #782 verified all 7 leak-free) + trap sub-class CLOSED (no live members); the INLINE-STYLE sub-class is REAL — 238 `style={{` sites / 51 non-test char-sheet JSX files. (Cite: fixpass#456 + #782 trace.)
- **RULING (owner):** opportunistic ride + go-forward-only (the #782 trace's recommendation — NOT a dedicated migration window).
- **Implement:** NO dedicated sweep. Going forward: any file touched for another reason converges its inline styles to the shared class / co-located CSS (the StepsOfTheFeyTaunt precedent); new code follows the no-inline-styles law. The 238 existing sites are NOT bulk-migrated. (Listener-leak + trap sub-classes: close — already adjudicated by #782.)

### B6-4. `hold-manual-retry-gate` — READY TO IMPLEMENT (OWNER OVERRIDE: gate)
- **Issue:** the RAW turn-end repeat-save lane for Hold IS enforced (#793); the MANUAL badge-click retry faces (CreatureCard.jsx ConditionBadgeRow + CharConditions.jsx) gate on the B/D `hasRepeatSaveMarker` ('repeatSave' field) but NOT the `holdRepeatSave` marker → the manual retry stays an ungated convenience. (Cite: fixpass#793 follow-on 1.)
- **RULING (owner):** GATE the manual retry (extend the gate to the holdRepeatSave marker).
- **Implement:** extend the manual-retry gate to recognize the holdRepeatSave marker (component-file edits outside #793's old fence — now sanctioned). Verify the manual retry refuses/mirrors the RAW lane's posture when the marker isn't eligible.

### B6-5. `dark-ones-luck-wrapper-return` — READY TO IMPLEMENT
- **Issue:** CharSheet.jsx:634-636 handleDarkOnesLuckWrapped awaits handleDarkOnesLuck WITHOUT `return` → the #814 refusal payload is dropped at the wrapper in production (mitigated by #828's live offer-gate, but the caller-chain-consumes-return contract isn't fully honest). (Cite: fixpass#828 follow-on 1.)
- **RULING:** add the `return`.
- **Implement:** one-line wrapper fix (`return handleDarkOnesLuck(...)`). ⚠ CharSheet.jsx HOT FILE — verify the #829/#794/#873/#828 hunks byte-undisturbed.

### B6-6. `tactical-mind-second-wind-popup` — READY TO IMPLEMENT
- **Issue:** the tacticalMind offer spec (DiceRollResult.jsx ~:637) never checks secondWindUses while the engine refuses 'No Second Wind uses remaining.' (CharSheet.handlers.js:506-510), and DRL handleTacticalMind (handlers.js:39-44) sets the boosted face synchronously before the engine runs → a refused declare leaves the face displayed. (Cite: fixpass#828 follow-on 2.)
- **RULING:** apply the #828 DRL template.
- **Implement:** gate the offer on remaining uses + don't set the boosted face on refusal (the #828 Dark-One's-Luck shape is the proven template).

### B6-7. `rolls0-log-arithmetic-residual` — READY TO IMPLEMENT
- **Issue:** SEVEN same-class sites remain after #827 fixed the BI-defense log face — CharSheet.handlers.js :152 handleBoonOfCombatProwess · :181 handleStrokeOfLuck · :214 BI check/offense · :472 extractTacticalMindRoll · :531 darkOnesLuckRollInfo · :658 Precision Attack CHECK face · :738 Psi-Bolstered Knack — each reads `rolls[0]` (the first die, possibly the discarded one) + `|| 0` fabrication; PLUS combatLoggingService.js:43 logConditionSave derives mode from array length + always takes Math.max (mode-blind — picks the higher die under disadvantage). (Cite: fixpass#827 follow-on.)
- **RULING:** apply the #827 template per-site.
- **Implement:** per site — read the mode-selected die via computeFinalRoll + drop the `||0` fabrication (the dice-less honest-omission face); content-locate each (cites may have drifted). combatLoggingService.js:43 — make the mode selection ruleset/mode-aware (not length-derived Math.max). Close any single-die-normal-only face as by-design with the proof.

### B6-8. `psi-bolstered-knack-canonical-roll` — READY TO IMPLEMENT
- **Issue:** DiceRollResult.jsx:1178 + the BI lanes in DiceRollResult.handlers.js — the Psi-Bolstered Knack benefit face still rolls CLIENT-SIDE (Math.random), the same defect class Q12/#791 fixed for Combat Superiority (the executor should roll through the canonical lane; dice-log rows land like the automated lane's). (Cite: fixpass#791 follow-on 2.)
- **RULING:** apply the canonical-lane treatment (parity with the maneuvers fix).
- **Implement:** the #791/Q12 shape — the executor rolls through the canonical lane, no client-side Math.random; the log row lands like the automated lane's.

## BATCH 7 — Latent / unreachable / cosmetic (ruled 2026-12-20) + the DEAD-CODE-REMOVAL POLICY
- **OWNER POLICY (governs this batch + any future "non-issue" disposition):** "If code is not reachable and you are 100% sure, then that code should be REMOVED, not just considered a non-issue. In the past, AI models have extended or modified unreachable code thinking it was working code. This would not happen if that code was properly removed." → The old "CLOSE as non-issue" disposition is SUPERSEDED: truly-unreachable dead code is DELETED (after a verification trace confirms unreachability at current bytes — the "100% sure" bar), NOT closed-with-a-note. Owner is FINE with the DEFER + VERIFY recommendations.
- **THE THREE-WAY SPLIT (delete only fits the first):** (A) TRULY DEAD/UNREACHABLE code (branches that never execute) → DELETE after a verify-trace. (B) LATENT BUGS (code that RUNS but is wrong/racy/leaky) → not dead; FIX (cheap ones) or close-as-accepted. (C) WORKING CODE + COSMETIC + REPORT-ONLY (functions correctly today) → CLOSE, nothing to delete. The per-item verification trace is the DEFINITIVE arbiter of which bucket an item falls in (the pre-sort below is best-effort from the filings).

### B7-A. DELETE — dead code (verify-unreachable-then-remove, 9 items)
- [#14] buffAllyHandler.js:9-26 uses-branch (no uses-bearing buff_ally row exists) · [#25] animalFriendshipHandler.js:127/:168 metamagic threading (service never sets metaCtx) · [#26] healing.js:12 / healingPoolHandler.js:82 `auto.dieType` string passthrough (sole disk row authors numeric) · [#29] skillValidation/expertise.js:144 word-number parser default (no disk instance) · [#30] slowHandler.js:191 `heightenTarget` (no producer stamps it) · [#39] toppleCleanup.js:42 0-appliedRound guard (rounds start at 1) · [#40] clearExpirationEffects.js:558 inline dragon-wings expiry (no producer writes the row) · [#46] createCreatureHandlers.js:557 `overlay-` exclusion (defensive dead branch — ally lists hold creature names only) · [#47] useTravelManagement.js:891 / useSyncedState.js:100 `typeof === 'function'` defensive branch (unreachable dead code).
- **Implement:** per item — trace-confirm unreachable at current bytes (the "100% sure" bar), then DELETE the dead branch/code + its dead test pins (flipping pins honestly where a test asserted the dead face). Where a latent handler was written for a FUTURE data shape (e.g. [#14] uses-bearing rows), deletion is correct per policy (implement when the data lands, not before) — note the removed-shape in the commit so the future implementer knows.

### B7-B. FIX-OR-CLOSE — latent bugs (code RUNS but is wrong; 10 items)
- [#16] useConfirmableFlow.js:190 targetless-heal pays slot (UI-unreachable) · [#19] auraOfLifeHandler.js:115 missing-await (harmless while sync) · [#22] avengingAngelHandler.js:252/:284 write-race · [#23] initiativeHandler.js:72 BI-spend-before-roll · [#28] 2024.js:78 Object.assign shared-reference · [#44] useSyncedState.js:34 function-default leak (admin-clear edge) · [#45] HexMap3D.jsx:44 renderer-leak-on-late-init-throw · [#48] LevelUpCelebration.jsx:181 copy-outside-guard · [#49] ElementalAttunementModal.jsx:426 unguarded-async · [#51] ElementalAttunementModal.jsx:443 map-load-catch-abandons.
- **Implement:** NOT dead code — these execute. Per item: FIX the cheap ones (the missing-await, the leak, the copy-guard) or close-as-accepted where the fix is disproportionate to a latent/unreachable exposure. ⚠ [#49]/[#51] are ElementalAttunementModal — FG-GATED (ranks 56/57/58/68 lanes) — sequence around those.

### B7-C. CLOSE — working code / cosmetic / report-only (nothing to delete, 4 items)
- [#13] PolymorphSelectionModal double-dispatch (report-only, NOT pinned — would ossify; base-lane document at its turn) · [#24] initiativeHandler max-BI resolution (equivalent for contiguous level data — works) · [#43] spellLimits.js:341 null-cap (production impact limited — WizardStepSpells always passes abilityScores; honestly pinned) · [#54] usePoiManagement.js:34 isRoadConnectable same-type (works under current rules).
- **Implement:** close (prune the backlog lines); no code change (they function correctly today).

### B7-D. DEFER (6 — owner-approved, stay open, no action)
- [#15] POIContextMenu picker geometry (needs BROWSER verification — cosmetic) · [#41] rules.js:497 legacy-placeholder cleanup (LOW CONFIDENCE — unconfirmed from disk) · the DEAD-ARG family [#17] choiceStorage · [#50] getRuntimeValue 3rd-arg · [#53] setRuntimeValue 5th-arg · [#55] the 1,532-site census — all "callers pass an argument the function ignores" (behavior identical today), TIED to the #1520/#1531 registry-key ruling the owner already DEFERRED. A 1,532-site mechanical sweep for zero behavior change is not worth it.

### B7-E. VERIFY (1 — owner-approved)
- [#20] buffHandler.js:747 handleTricksterBlessing — the ally-target list admits ALL creature types + does NOT exclude the caster, UI passes it unfiltered. A quick TRACE to confirm whether a player can actually mis-target (real) or it's harmless downstream. Verify-then-rule (the owner did not blanket-close it).

## STALE ITEMS — CLOSED (already complete by this session's waves or a prior ruling; no adjudication needed, mark CLOSED + prune at cleanup)
- [#52] EA non-atomic-persist — CLOSED by the prior-session EA leg-1 ruling (ACCEPT the disclosed residual). [#61] Sculpt Spells execution-lane build — LANDED #870. [#66] Deflect ki→ranged CODE leg — LANDED #872 (the data DECLARATION is B1-2, active). [#70] standalone-lane cantrip-picker stranding — LANDED #869 (the residual subclasses are B4-8, active). [#86] NaN-GATE tier-2 wave tracker — WAVE COMPLETE (#846-#860). [#88] round-latch wave tracker — WAVE COMPLETE (#852-#860). [#89] Stone's Endurance round-latch — LANDED #860. ([#58] 5e Resistance text-vs-automation is covered by B1-3 — build ruleset-aware.)
