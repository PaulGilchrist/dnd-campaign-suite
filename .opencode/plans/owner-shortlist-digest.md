# OWNER SHORT-LIST DIGEST — batch ruling document

> **⛔ SUPERSEDED / RESOLVED HISTORY (2026-12-21) — NOT a live queue.** Every item here (#1–#58) was adjudicated 2026-12-20 (wave 77) and has since LANDED or been dispositioned. The few items whose premises later broke or whose follow-up traces raised new sub-questions are carried into **`owner-rulings-2026-12-21.md`** (the LIVE implementation queue) with the owner's 2026-12-21 rulings. This file is retained as resolved history — do NOT implement from it and do NOT re-adjudicate anything in it.

Generated 2026-12-20 (SESSION 29, post wave 68). **58 decision points: #1–#58 — wave-recorded (#1–#45), post-re-sort (#46–#50), #51 B1-2, #52–#54 B2-8, #55 Athlete, #56–#57 B1-3, #58 B5-1 (2026-12-20).**

**LEDGER PROVENANCE:** the #1–#12 re-sort ledger was conversation-local and lost to compaction — RECOVERED VERBATIM from the session database (opencode.db, message 12:08:26) and PERSISTED in this file + the handoff record so it survives future compaction. #13–#45 are wave-recorded. Items #46–#50 were filed after the re-sort without a number assigned; they take the next free numbers here.

**RULINGS STATUS (2026-12-20 — owner adjudicated this digest in one window; the authoritative record is handoff WAVE 77).** **UPDATE 2026-12-20 (handoff wave 80):** #15 RULED — fix #2 ONLY (death-save clear on stabilize; #1 book-faithful no-change, #3 leave/inert). #31 RULED — FIX (Withdraw self-target row). #46 RULED — owner retracted; proceed per book (remove the `attack_type` stamp, data fix). RULED: **#53** (owner agreed 2026-12-20 — align the 5e Aura-of-Warding automation to the categorical SPELL-damage resistance (CLA-324 spellOrigin); the description is already 2014-correct; leave the self-consistent 2024 row; queued as a data micro). RULED: **#1b** (owner confirmed 2026-12-20 — DO THE FULL SYMBOL BUILD; ordered into W-BUILDS) + **#41** (owner ACCEPTED — add 'Monk' to the shared Scimitar row, accept the negligible 5e side-effect, update the pinned invariant; data+code micro queued). **ALL ITEMS RULED (#1–#58).** #56 ALIGN (data micro) · #57 EXTEND (W-SAVEADV — all three save seams, Bless parity) · #58 LEAVE (no work) — the owner agreed all recommendations 2026-12-20. The digest is FULLY RESOLVED; the new session opens at the handoff SESSION 29 CLOSE resume-routing. **"Nothing is deferred"** — every item whose recommendation said "defer/accept" is now ordered active (incl. #19's families, #24, #25, #12, #47, #48, and reads as ordering the FULL Symbol build #1b alongside the misfire-strip #1a — flagged for confirmation). **#5/#6 are confirmations** (no action). **#40 + Appendix B** stay parked per their EARLIER standing rulings (not part of this decision set). Dispatch waves are queued in handoff wave 77; slots fill as in-flight waves land.

## How to rule

- Each item: plain description → the options → a recommendation → an evidence pointer (wave # / file:line).
- Fastest path: reply **"all as recommended"** (or per theme), then override individual items by number.
- Items marked **[BUNDLE]** contain 2 sub-questions — rule them together or split by sub-letter.
- **[AUTO] items** (appendix A) need NO ruling — charter-covered; awareness only.

## Priority flag

**#18 is TOP PRIORITY** — a LIVE false grant: two magic items currently give flat save bonuses the books do not grant.

---

## THEME A — Magic items (live false grants + data shape)

### #18 — Two magic items give saves bonuses they shouldn't. [TOP PRIORITY]
**What's wrong:** A landed fix (B1-7) made magic items' `saving_throw_bonus` fields actually apply. Six of eight rows match RAW. TWO DO NOT:
- **Robe of the Archmagi** (`saving_throw_bonus: 2`): RAW grants **advantage on saves against spells and magical effects** — not +2 to all saves.
- **Rod of Alertness** (`saving_throw_bonus: 1`): RAW is the **conditional Protective Aura** (plant the rod, Bright Light, once per dawn, 10 min, ally-shared) — not a flat bonus.

The app now applies both as flat unconditional +2/+1 — a live, wrong mechanical grant.
**Options:** (a) DATA FIX — remove the misleading field from those two rows (honest absence until advantage/conditional lanes exist; the other 6 rows stay). (b) BUILD the advantage + conditional-aura lanes (feature-sized). (c) Leave (not recommended).
**Recommendation: (a)** — markers-only data fix now; (b) only if you want the real RAW implemented later.
*Evidence: handoff line 2033; adjudications B1-7 stamp.*

### #19 — Magic-items data-shape bundle (completeness + inexpressible grants)
**What's wrong:** (1) RAW-missing numeric bonuses — Staff of Power lacks `spell_attack_bonus: 2`, Robe of the Archmagi lacks `spell_save_dc_bonus: 2`, Rod of the Pact Keeper's `spell_save_dc_bonus` is non-numeric; (2) advantage-shaped grants (like #18's Robe) are **inexpressible** in the numeric `bonuses.*` family; (3) three zero-consumer data families nothing reads — `ability_score_increase` (24 rows: Amulet of Health, tomes, Ioun Stones, Gauntlets of Ogre Power), `proficiency_bonus` (Ioun Stone of Mastery), `strength_check_bonus` (Rod of Lordly Might family); (4) scope encodings (Demon Armor / Bracers) need investigation; (5) structural: the cast-stat recompute bypasses cached toHit/saveDC, so any future attack-bonus modifier would miss the dominant cast lane (feature-sized).
**Recommendation:** approve (1) as a markers-only data wave; defer (2)(3)(4)(5) individually ("document, don't build") unless you want the ability-score family implemented — it's the biggest RAW gap (24 items that do nothing).
*Evidence: handoff line 2033.*

---

## THEME B — Data defects with wrong handlers / wrong abilities

### #1 — Symbol: casting it runs Hypnotic Pattern. [BUNDLE — build ruling]
**What's wrong:** In BOTH rulesets the Symbol row has `automation.type: "hypnotic_pattern"` — a copy-paste trace; casting Symbol dispatches the HP handler + charm effect today. Symbol has no handler of its own; its single `saveType` can't express per-glyph saves (5e CON×3/WIS×3/CHA×1/INT×1; 2024 CON×2/WIS×4); the 5e row shows `dc: null`.
**Options:** (a) MINIMAL HONEST — strip the automation block (GM-adjudication row, the Enthrall precedent); per-glyph saves become a separate build; (b) BUILD a full Symbol lane (feature-sized: glyph chooser + per-glyph saves).
**Recommendation: (a)** — stop the misfire now; defer (b).
*Evidence: adjudications B2-3 stamp; handoff wave 14 ("candidate #1 STANDS").*

### #2 — Elemental Attunement's data row doesn't match the 2024 PHB.
**What's wrong:** The app's row describes zones + DEX/CON saves; the 2024 PHB describes reach-extension + Elemental-Strikes (STR). Recorded in test-maintain-bugs.md per the Data Authority law; a rewrite needs your ruling.
**Recommendation: your call** — rewrite the row to the book, or document the divergence as intentional.
*Evidence: adjudications B2-6 follow-ons.*

### #3 — Maneuver attack-rider save DCs use the target's save ability.
**What's wrong:** 2024 rider rows (Menacing/Goading/Disarming/Pushing/Trip) author `saveAbility` = the TARGET's save type (WIS/STR), and it feeds the DC builder — Menacing Attack resolves DC 8+WIS+PB, while the class definition (B2-7-verified: 8+PB+STR-or-DEX) says otherwise. The target's save belongs in the save field, not the DC-ability field.
**Recommendation: DATA FIX** — rider rows author the class maneuver DC ability (the B2-7 shape), target save stays in `saveType`.
*Evidence: adjudications B2-7 stamp.*

### #26 — Bait-and-Switch's open row claims an effect before it resolves.
**What's wrong:** The spend-claim removal (#866) dropped false "Expend 1 Superiority Die" rows, but the Bait row still carries a DECLARATIVE effect claim that flushes when the picker OPENS — before the maneuver resolves.
**Recommendation: drop the declarative claim from the open row** (outcome rows record what landed — the #866 honesty precedent).
*Evidence: adjudications B4-4 stamp.*

### #29 — Know Enemy's log copy puts the roll value in the die-size slot.
**What's wrong:** "Rolled d3 for 3" — a d4 roll of 3 renders as "d3". Pre-existing display-copy quirk; NOT value fabrication.
**Recommendation: fix the copy** (die-size slot = actual die; value slot = roll).
*Evidence: handoff wave 50.*

### #13 — Topple cleanup never fires in production (producer gap).
**What's wrong:** The cleanup lane reads an `appliedRound` stamp NO producer writes → its early-return always fires → zombie te rows accumulate. The producer-side stamp fix is a behavior change (hard gate 4).
**Recommendation: approve the producer stamp** (one-line shape fix — makes the adjudicated cleanup lane work).
*Evidence: adjudications B7-A stamp; handoff wave 13.*

### #14 — Expertise die-count parser matches no disk row.
**What's wrong:** The digit parser matches NONE of the 9 disk grant rows — they all fall through to `return 2`, the SOLE live counting path (pinned). Deleting the "default" would zero Expertise; teaching word-numbers is a semantics call.
**Recommendation: keep `return 2` canonical (pinned) and CLOSE** — no parser extension unless you want word-numbers as a feature.
*Evidence: adjudications B7-A stamp.*

### #15 — Reaction-lane heal write-budget gaps (consistency question).
**What's wrong:** The converted reaction-heal row (C3) carries three pre-existing quirks the interceptor sibling doesn't: no value clamp, no death-bucket clear, non-eager listener teardown. All dormant/documented.
**Recommendation: close-as-accepted** (dormant, documented) unless you want alignment (feature-sized).
*Evidence: handoff wave 24.*

### #7 — falseLifeHandler's temp-HP row isn't in the heal sign-stamp family.
**What's wrong:** B3-5's follow-on: the false-Life (false resurrection/heal) lane's temp-HP row was never asked whether temp-HP grants belong in the `hp_change` sign-stamp family (the family the rest of the death-prevention heals converted to).
**Recommendation: close as by-design** — a temp-HP grant is not a heal; the sign-stamp family governs healing rows, not temp-HP.
*Evidence: handoff wave 1 follow-on; recovered re-sort ledger.*

---

## THEME C — Save-advantage census (what grants advantage on saves)

### #20 — Four sub-decisions: Foresight / Bolster / Protection from Poison / Death Ward. [BUNDLE]
**What's wrong:** A trace (C7) found the save-prompt lane's advantage census disagrees with the books in BOTH directions:
- **Foresight** (RAW: advantage on attack rolls, ability checks AND saving throws — "D20 Tests" in 2024): the canonical census LACKS it → no automatic save advantage.
- **Empyrean Bolster** (RAW: advantage on D20 Tests): same question.
- **Protection from Poison** (RAW-scoped: advantage on saves AGAINST POISON): the app's face is blanket-while-poisoned.
- **Death Ward conflation:** Death Ward grants NO save advantage in either edition (its true lane — the 0-HP intercept — is modeled correctly), yet the prompt lane conflates an advantage OR with no book basis; a sibling conflation (contextBuilder-sync.js:588) stamps attacker DISADVANTAGE on attack rolls, also not in the book.
**Recommendation:** extend the canonical census for Foresight + Bolster (RAW-backed); scope PfP to poison saves (RAW); REMOVE both Death-Ward conflations (no book basis).
*Evidence: handoff wave 36; C7 trace.*

### #21 — Heroism grants a save advantage no book grants.
**What's wrong:** A `wisdom_save_advantage` te rides Heroism; the handler's own comment contradicts the book (both editions grant none; the app's data agrees).
**Recommendation: remove the te.** *Evidence: handoff wave 36.*

### #22 — Four features can't get prompt-lane save advantage (producer gap).
**What's wrong:** Gnomish Cunning, Dungeon Delver, Danger Sense, War Caster (2024) grant advantage on specific save types — but no producer stamps the conditions the canonical census requires, so none has a working automatic face. Pre-existing canonical behavior.
**Options:** (a) build producer-side condition stamping (feature-sized); (b) accept GM-advisory (documented).
**Recommendation: (b)** — accept + document; revisit only if you want full automation.
*Evidence: handoff wave 36.*

### #16 — Heavy Armor Master vs magical weapons (semantics).
**What's wrong:** 5e HAM reduces B/P/S by 3 — RAW only against NON-magical weapons. The landed data markers don't encode the exclusion, and the resistance lane honors a "attacker is magical" flag while HAM's reduction lane doesn't.
**Recommendation: honor the flag** (parallel to the resistance lane's adjudicated behavior).
*Evidence: handoff wave 28.*

---

## THEME D — Reaction charges, opportunity attacks, rider semantics

### #24 — Reactions charge when the picker OPENS, not when it confirms.
**What's wrong:** The reaction host charges at dispatch, BEFORE pickers open; cancelling leaves the reaction charged (action-economy ON). Picker-less reactions legitimately charge on press; splitting is feature-sized. Enforcement-gated, economy-ON tables only.
**Recommendation: defer** (accept documented) unless you want charge-at-confirm for picker lanes (feature-sized build).
*Evidence: adjudications B4-3 stamp.*

### #33 — The "no opportunity attacks" effect key means two different things. [SEMANTICS — family-wide]
**What's wrong:** One te key is read two ways: reaction gates read it MOVER-side (correct for Disengage — "your movement doesn't provoke"), the OA engine reads it DEFENDER-side ("the holder cannot make OAs"). Net: a character who Disengages / uses Patient Defense / Evasive Footwork carries a self-row that BLOCKS THEIR OWN OAs when they later defend — RAW-wrong (Disengage governs the disengager's movement, not their later OAs). Family-wide, pinned by the engine's own tests.
**Options:** (a) SPLIT the key — mover-side denial vs defender-side denial (family rework; auto-dispatches after your semantics ruling); (b) accept the overloading (documented).
**Recommendation: (a) split** — a live RAW violation in a real play window; the rework is mechanical once ruled.
*Evidence: handoff wave 59; B4-7/B4-7b stamps.*

### #9 — Repeat-save design bundle. [BUNDLE]
**(a) Hold Monster double-fire:** the RAW repeat-save lane carries no round latch — a failed mid-turn manual retry AND the turn-end RAW repeat can both fire in one turn. Mirroring the latch edits the read-only RAW lane. **Recommendation: accept (documented).**
**(b) Synthetic condition badges:** the ConditionEffectBadges TE-badge reroll faces recognize NO repeat-save marker at all (pre-existing, whole face family) — B6-4 gated the other two faces. **Recommendation: extend marker recognition** (consistency with the landed gate — cheap).
*Evidence: adjudications B6-4 stamp; handoff wave 27.*

### #30 — Blinded attackers don't suffer on opportunity attacks / hit-cell rolls.
**What's wrong:** The CharReactions hit-cell + OA roll lanes deliberately pin `forcedMode: undefined` — a blinded attacker's rolls through those paths don't fold their conditions (blinded = disadvantage on ATTACK ROLLS, RAW, including OAs). The spell/reaction lanes DO fold.
**Options:** (a) fold (RAW-consistent); (b) leave (pins deliberate).
**Recommendation: (a) fold** — RAW says conditions apply to all attack rolls; the split is an honesty gap.
*Evidence: adjudications B4-10 stamp.*

### #31 — Withdraw stamps the wrong creature for its disengage protection.
**What's wrong:** The Withdraw rider stamps the event with the USER's name but writes the te onto the ATTACK TARGET — the user-side disengage protection is never written. Ambiguous intent.
**Recommendation: add a self-target row** (user-side protection — the Disengage family pattern), or confirm target-side intent.
*Evidence: handoff wave 59.*

### #32 — Primal Companion's disengage event uses a name that doesn't exist on the board.
**What's wrong:** The event stamps the bare type "Beast of the Land" while the board name is "Primal Companion (Beast of the Land)". The Guardian's range check resolves the unplaced name FALSE on tokened maps (Guardian never fires on a companion Disengage) / TRUE gridless. The stamp is pinned as-is — changing it flips pins.
**Recommendation: fix the stamp to the board name** (Guardian fires correctly; the pin flip is the ruling's consequence).
*Evidence: handoff wave 59.*

### #27 — Rider lane: no-allies face discards the rolled die (UX).
**What's wrong:** Post-fix, a rider with no valid ally discards the rolled die with ZERO spend (honest, but the player sees "you rolled X" then nothing). The Rally precedent (MN-016) gates ally availability BEFORE the roll in its own executor.
**Options:** (a) executor-level ally gate (prevents the wasted roll — behavior change); (b) accept (current state is honest).
**Recommendation: (a)** — mirrors Rally and is better UX; both defensible.
*Evidence: adjudications B4-4 stamp.*

### #28 — Cancel/no-ally on maneuver riders: does the die's damage still land? [TRACE FIRST]
**What's wrong:** Unknown whether the skip/no-allies face LANDS the rider die's damage bonus without a spend (free-damage over-grant) or only the confirm path lands it.
**Recommendation: authorize a READ-ONLY trace dispatch first; rule after the evidence lands.**
*Evidence: adjudications B4-4 stamp.*

### #23 — Heightened disadvantage never reaches dominate/crown NPC dice.
**What's wrong:** Upcasting for save-disadvantage never forwards to the Dominate Monster / Crown of Madness NPC dice. Whether it SHOULD is a rules question; the twins pin the asymmetry as gate doctrine.
**Recommendation: confirm the asymmetry stands** (as pinned) unless you rule upcast-disadvantage should propagate.
*Evidence: adjudications B4-2 stamp.*

### #10 — Interception grants a Disadvantage effect neither book supports. [SHARED LANE — hard gate 5]
**What's wrong:** The interception handler grants a 2014 Protection-style Disadvantage te; the VERIFIED 2024 **and** 2014 Interception texts are damage-reduction-only — the grant has no book basis in either edition. The lane is SHARED with the fighting-style lane, so a change ripples to both.
**Options:** (a) REMOVE the grant (the recovered-ledger recommendation); (b) ruleset-gate it; (c) keep.
**Recommendation: (a) remove the grant** — both books verified damage-reduction-only. (Your call is required because the lane is shared.)
*Evidence: recovered re-sort ledger #10; adjudications B2-2 stamp.*

### #38 — Two subclass features strand their flow after damage (feature-sized wiring).
**What's wrong:** Two pause-subclass features (the tactical-master resume family + the shield-bash rider) fire AFTER damage resolution, and wiring them into the pause/resume UI is a feature-sized build (documented plan exists). They are reachable with real shipped data (NOT inert) — real features currently strand mid-flow.
**Recommendation:** build the wiring (shipped data means real tables hit it) or defer (accept the documented gap) — owner call; lean BUILD.
*Evidence: adjudications B4-8 FACET 1; handoff wave 63.*

### #50 — Unknown-trigger fail-open default (B2-2 scope).
**What's wrong:** The interception lane's trigger matcher keeps a fail-open default for unrecognized trigger strings — moved verbatim per the original ruling's scope bar, but filed as an owner-awareness candidate.
**Recommendation: accept** (the ruling scoped it) — or rule fail-closed if you want strictness.
*Evidence: adjudications B2-2 stamp.*

### #52 — Contact Patron's forced-success lane crashes on a null character list. [NEW — B2-8 follow-on]
**What's wrong:** The save-lane trace found a latent crash: the Contact Patron forced-success path passes a null character list into a resolver that throws on null. Masked in tests by mocks. Pre-existing, outside the traced lane's fence.
**Recommendation (code governs — crash → honest refusal):** fix with a cheap validate-first guard (loud refusal, zero writes — the standing no-fallback shape). One-word ruling.
*Evidence: adjudications B2-8 stamp follow-on 1; handlePlayerSaveDamage.js:328 → applyDamage.js:1233.*

### #54 — Elemental Attunement modal: target player's resistances unreachable. [NEW — B2-8 follow-on — feature-sized]
**What's wrong:** The save-lane fold now reaches aura/buff/epitome/silence sources for most lanes, but ElementalAttunementModal's player lane still can't reach the target player's baked resistances + live passives (the modal has no target full-stat reach). Closing needs a new data path — feature-sized.
**Recommendation (book governs — resistance should apply):** build the reach, or defer (documented gap). Owner call; lean DEFER (the dominant monster-facing face is enforced).
*Evidence: adjudications B2-8 stamp follow-on 4.*

---

## THEME E — Charm immunity extensions (B2-4 follow-ons)

### #34 — Mass Suggestion's PLAYER path bypasses the charm gate.
**What's wrong:** The charm gate landed on the registered service handler, but a player casting Mass Suggestion goes through the modal, which resolves saves inline with NO gate. The dominant player path is ungated.
**Recommendation: approve — gate the modal path** (component edit). *Evidence: handoff wave 61.*

### #35 — The player roster isn't threaded to charm gates (honest degradation).
**What's wrong:** Charm enforcement works on the MONSTER face; the player-face roster isn't threaded, so player-cast charms degrade to normal saves for immune targets (same honest degradation as Sleep). Threading = orchestrator-lane edits.
**Recommendation: approve threading (low priority) or defer.** *Evidence: handoff wave 61.*

### #36 — Should 2024 honor the GENERAL condition-immunity rule?
**What's wrong:** The 2024 PHB moved condition immunities to a GENERAL RULE (p.28) — charm-immune creatures are immune regardless of spell text. The app's ruleset branch skips the per-spell charm gate in 2024 (mirroring the Sleep ruling).
**Recommendation: your call** — I lean yes (the book's general rule), but the current branch was a deliberate mirror.
*Evidence: handoff wave 61.*

### #37 — Otto's Irresistible Dance gives 5e targets an initial save the 5e book doesn't.
**What's wrong:** Pre-existing: the handler implements the 2024 initial-save behavior for 5e rows; 5e RAW has no initial save (the charm clause is separate and correctly honored).
**Recommendation: approve ruleset-gating the initial save** (5e: none; 2024: keep). *Evidence: handoff wave 61.*

---

## THEME F — Data-authority re-rulings + one-word confirms

### #4 — Ancient Copper's mud-lair duration re-attribution. [one-word confirm]
**What's wrong:** The queue misattributed the truncated "until hardened (advisory)" duration — it belongs to ANCIENT Copper (monsters.json :4093), not Young Copper; the fix is a one-line convergence when confirmed. Adjacent data questions: (1) Young Copper's Spike Growth / Sprouting Spikes rows are byte-identical duplicates; (2) Ancient vs Adult mud-zone `radius_ft` mismatch (5 vs 10 — both advisories say "10-foot square").
**Recommendation: confirm the re-attribution** (converge Ancient's row) **+ approve deduping the Young Copper duplicates + rule radius_ft = 10** (both advisories say 10-foot square).
*Evidence: adjudications B1-6 stamp.*

### #5 — Standing re-confirm: Elemental Burst's DC token override.
**What's wrong:** B2-6 changed the row's token to `"ability"` + `saveAbility: "DEX"` — the only shape that can express your ruled DEX ability (the canonical token resolves to a CHA fallback for a Monk, which could never honor the ruling). Supersedes the Wave-4 sub-ruling for 1-of-10 rows; one-hunk revert available; code correct under either call.
**Recommendation: re-confirm (keep the override).** *Evidence: adjudications B2-6 stamp; gated.md:98.*

### #6 — Superior Hunter's Prey legitimately bypasses crit-doubling — confirm.
**What's wrong:** B2-1 doubled crit damage on 6 of 7 rider lanes; lane 4 was STOP+REPORTed with THREE independent proofs it legitimately bypasses the crit path (its extra damage spreads to a DIFFERENT creature never attacked — no RAW hook doubles damage to an unattacked target). Your "all seven" ruling is honored for the six.
**Recommendation: confirm 6-of-7 (no-action on lane 4).** *Evidence: adjudications B2-1 stamp.*

### #41 — 2024 Scimitar is missing from the monk-weapon list.
**What's wrong:** The 2024 SRD monk set = Simple Melee + Light martial melee — including Scimitar. The disk's `'Monk'` property omits it → a 2024 Scimitar monk closes the Martial Arts gate (zero ability impact — finesse already maxes — but the gate/die mechanics misfire).
**Recommendation: approve the data add.** *Evidence: adjudications B2-5 stamp.*

### #42 — 5e unarmed strikes aren't gated by the Martial Arts conditions.
**What's wrong:** An armored/shielded 5e Monk still receives DEX unarmed rows; 2014 RAW gates the benefit. The 2024 lane gates correctly (B2-5's canonical gate); the 5e unarmed builder was deliberately left as-is.
**Recommendation: approve gating the 5e unarmed rows** (extend the canonical gate — RAW-correct). *Evidence: adjudications B2-5 stamp.*

### #43 — 5e has no Martial Arts damage-die swap at all.
**What's wrong:** 2014: "roll a d4 in place of the normal damage" + the ladder (d4@1, d6@5, d8@11, d10@17 — 2014 CAPS AT d10; Perfect Self does not raise it; the d12 is the 2024 ladder's top — B1-2's web-verify corrected this). The app always uses the weapon's own die for 5e — a legal reading, but it misses the mechanic (the 2024 lane DOES implement the swap).
**Options:** (a) build the 5e swap (feature-sized); (b) defer (legal reading stands).
**Recommendation: (a) build** for rules-fidelity parity; (b) defensible. *Evidence: adjudications B2-5 stamp.*

### #44 — The 5e Trickery Cleric feature is unimplemented.
**What's wrong:** The 5e row has no automation — a 2014 Trickery Cleric's Stealth-advantage touch (other than yourself) does nothing. Only the 2024 row is wired; the 5e RAW differs (touch, no-self), so implementing needs its own lane.
**Options:** (a) build the 5e lane; (b) document the gap.
**Recommendation: your call** — build (feature-complete) or defer. *Evidence: adjudications B7-E stamp.*

### #45 — Trickster Blessing's "already active" check reads the wrong bucket.
**What's wrong:** The guard checks the CASTER's buffs but the confirm writes the TARGET's bucket → the "already active" popup never fires for ally targets, and re-use TOGGLES the ally's buff OFF. RAW's "or you use this feature again" reads as re-grant, not revoke. The toggle is pinned as designed.
**Recommendation: fix the bucket read + rule re-use = re-grant (not toggle-off)** per RAW. *Evidence: adjudications B7-E stamp.*

### #17 — The resourceKey fallback class ruling (three sub-questions). [BUNDLE]
**What's wrong:** A census (A2) proved the `resourceKey || <default>` family is NOT a pack of dead wrong-key defaults — three live sub-classes need one ruling:
**(a)** dead correct-key paths (tireless/naturesVeil) → loud refusal + zero writes (the no-fallback law), or retained rule-mirroring defaults?
**(b)** alive canonical-key fallbacks (warPriest/actionSurge/bardicInspiration/psionicEnergy shapes) → ratify the contracts (+ intent comments), or migrate the disk rows to declare `resourceKey` (data-authority path)?
**(c)** initiative wildShapeUses (Evergreen Wild Shape, shared-pool alias) → confirm close-as-by-design, or fold into (a)?
**Recommendation: (a) loud refusal · (b) ratify + comment (cheapest honest) · (c) close as by-design.**
*Evidence: handoff wave 31.*

### #25 — Corrupt-max-with-absent-stored face.
**What's wrong:** A corrupt max ('abc'/NaN) + an absent stored bucket flows defaultMax into currentUses unguarded → a NaN−1 spend write. Pre-existing; all three A10 twins shipped the same accepted two-operand shape. A family-wide shape change = hard gate 4.
**Recommendation: defer** (low priority — the filed recommendation).
*Evidence: handoff wave 45.*

### U→#47 — Race spell-source extraction is subrace-blind. [FLAG: confirm]
**What's wrong:** `applyRaceSpellSource` reads only `race.name` (never the CHOSEN subrace), and the unfiltered lineage parse captures BOTH lineages' grants → a Rock Gnome's allowed-spell set includes the Forest Gnome's "Speak with Animals" (and vice versa). Real latent defect (validation surface only).
**FLAG:** it was in the charter-proposal's predicted list but ABSENT from the recovered 12-item ledger — likely closed as report-only in the re-sort. Confirm the closure or re-open.
**Recommendation if re-opened: fix** (thread the chosen subrace). *Evidence: adjudications B3-6 stamp.*

### #53 — 5e "Aura of Warding" row: description and automation disagree. [NEW — B2-8 follow-on]
**What's wrong:** The 5e Paladin subclass level-7 row's description says "resistance to damage from spells" while its automation grants Necrotic/Psychic/Radiant resistance (the 2024 row is self-consistent). Which is book-correct couldn't be verified at trace time.
**Recommendation (book-silent at trace → owner):** supply the book text or rule which field is canonical; the data fix follows.
*Evidence: adjudications B2-8 stamp follow-on 2; public/data/classes.json Paladin subclass level-7 row.*

### #55 — 5e Athlete feat row: automation is inert + partially over-authored vs 2014 RAW. [NEW — Athlete micro-wave]
**What's wrong:** The 5e Athlete row's single feat-level automation is broken against 2014 RAW three ways: (1) it carries `effect: "climbing_speed"`, but the 2014 feat grants NO climb speed — it grants "climbing doesn't cost you extra movement" (a movement-cost exemption, vacuous in an app with no per-terrain movement-cost tracking). Aligning the spelling would activate a stat the book doesn't grant (", climb X ft." in CharSummary). (2) The row's OTHER two book benefits — stand up from prone for 5 feet, running jump after 5 feet — have live consumer code (CharSheet.jsx:208/:213) that reads ONLY the 2024 spellings (`stand_from_prone`, `reduced_running_jump_requirement`), so they never fire from 5e data. (3) Net: the whole feat-level automation is inert in executable lanes (its only effect is UI surfacing). The 2024 row correctly has per-benefit automations.
**Options:** (a) restructure the 5e row to mirror the 2024 per-benefit shape for the two live-consumer benefits (stand_from_prone + reduced_running_jump_requirement), drop the inert climbing_speed effect, and document the climbing cost exemption as vacuous/GM-adjudicated (no lane needed — the app doesn't track terrain cost). (b) rule "climbing doesn't cost extra movement" ≡ climb speed = walk speed behaviorally → align the spelling + regression pin (a stretch — the book text is a cost exemption, not a speed grant).
**Recommendation (book governs):** (a) — mirror the 2024 shape for the two live benefits, drop the inert effect, document the cost exemption as vacuous. The book is explicit: the 2014 Athlete grants no climb speed.
*Evidence: Athlete micro-wave report (2014 PHB Athlete web-verified ×4 sources + the 2024 climb-speed grant); feats.json:72; CharSheet.jsx:198/:208/:213; 2024/feats.json:110-137.*

---

## THEME G — UI copy / product polish

### #8 — Barkskin design bundle. [BUNDLE]
**(a) GM manual-add enforcement gap:** the GM's manual-add effect tool writes `targetEffects`, but the barkskin enforcement leg reads `activeBuffs` → a manually-added barkskin is display-only, enforcing nothing. **Recommendation: accept + document** (power-user surface) unless you want the route changed (behavior change).
**(b) Edition-blind registry copy:** the effect registry says "Target's AC becomes 17" — 5e's floor is 16, 2024's is 17; no runtime ruleset signal exists in that lane. **Recommendation: edition-neutral static copy** ("can't be lowered below Barkskin's floor — 16 in 2014, 17 in 2024") — cheap, no ripple.
*Evidence: adjudications B5-7 stamp.*

### #11 — Fresh Fighter's Second Wind badge says 1/1 but the engine reads zero.
**What's wrong:** The badge resolves the seeded tracked-resources (1/1 — RAW-correct: a level 1 Fighter has Second Wind); the engine reads the unseeded runtime bucket as null→zero and refuses. One lies; the badge is the RAW truth.
**Recommendation: seed the bucket** (the W1(a) family shape) so engine and badge agree; keep the gate.
*Evidence: adjudications B6-6 stamp.*

### #39 — Sculpt Spells chooser button still says "Soulstitch".
**What's wrong:** After the data rename, the chooser header reads "Sculpt Spells" but the button hardcodes "Apply Soulstitch (N chosen)".
**Recommendation: approve — align the button copy** (trivial product copy). *Evidence: adjudications B1-1 stamp.*

### #12 — Counterspell-vs-Maze rollback gap.
**What's wrong:** A Counterspell interaction with Maze leaves an empty `affectedTargets` rollback state. Pre-existing, unnamed, low.
**Options:** defer, or authorize a read-only audit first.
**Recommendation: defer** (the recovered-ledger framing) unless you want the audit.
*Evidence: adjudications B2-3b follow-ups.*

### #46 — Sacred Flame is stamped as an attack in both rulesets; RAW is a DEX save only.
**What's wrong:** `attack_type: "ranged"` in both files, but Sacred Flame (both editions) is a DEX-save cantrip — no attack roll exists. Live impact inert (consumers DC-gated; no shipped monster authors it), but a CUSTOM monster authoring it would resolve as an attack roll, never a save.
**Recommendation: approve null/removing `attack_type` in both files** (data fix; kills the latent misfire).
*Evidence: adjudications B4-8 FACET 3; filed post-re-sort (wave 63) — takes #46 here.*

### #48 — Conditional-save-bonus token can't carry per-token ability scope.
**What's wrong:** B3-12 STOP+REPORT: aligning the warding-bond token lane needs per-token ability scope the token shape `{source, expression}` doesn't carry; every in-scope path is forbidden-or-fabrication. A recommended shape is documented in the adjudications (producer scope expansion + per-token skip; 4 files + regression). LATENT — zero `conditional_save_bonus` rows on disk.
**Options:** (a) approve the recommended shape now; (b) defer until data authors such a row.
**Recommendation: (b) defer** — latent on all current data.
*Evidence: adjudications B3-12 stamp; filed post-re-sort — takes #48 here.*

### #49 — Two modals keep slot-flavored refusal copy.
**What's wrong:** B6-1 genericized the shared refusal tail, but two sibling local copies still carry slot-flavored tails (MagicMissileTargetPopup.jsx:49, TruePolymorphPathModal.jsx:15). Both lane-accurate TODAY (slot-only lanes); consistency question.
**Recommendation: align both to the generic tail** (single vocabulary — cheap Class-C extension) or leave.
*Evidence: adjudications B6-1 stamp; filed post-re-sort — takes #49 here.*

### #51 — Missile-throw modal copy shows the raw token expression.
**What's wrong:** The Deflect-Missiles missile-throw modal's `featureDescription` interpolates the row's RAW authored expression (the landed #615 idiom), and B1-2's newly declared row now surfaces `1d[martial_arts_die] + DEX modifier` in player-facing copy. Cosmetic; the handler was outside B1-2's fence.
**Options:** (a) fold the token in the display copy (resolved `1d6 + DEX modifier` shape — the B2-6 resolved-copy precedent); (b) leave the raw-token display.
**Recommendation: (a)** — resolved values in player-facing copy is the fleet direction; low priority.
*Evidence: adjudications B1-2 stamp follow-on 2; filed 2026-12-20.*

---

## THEME H — Post-landing owner candidates (B1-3 + B5-1, filed 2026-12-20)

### #56 — 5e Resistance row: automation still carries the 2024 shape. [NEW — B1-3]
**What's wrong:** B1-3 built the ruleset-aware lane (the live cast path routes by `rules` + inline synthesis), but the 5e Resistance row's automation block (spells.json:8636-8642) still carries the 2024 damage-reduction shape. It is inert on the live target-present lane, but it IS the dispatch token for the degenerate no-target fallback (HANDLER_MAP.damage_reduction). Aligning it to the 2014 mechanic = a markers-only data edit needing owner sanction (and it would change that fallback face).
**Recommendation (book governs):** align the row's automation to the 2014 save-bonus mechanic (data fix) — low priority (inert on the live path).
*Evidence: adjudications B1-3 stamp; spells.json:8636-8642.*

### #57 — Resistance d4 folds only at the save-prompt modal seam. [NEW — B1-3]
**What's wrong:** B1-3's 2014 d4 save bonus folds at the SavePromptModal seam (the dominant player-save face, per the ruling's "save-prompt integration"). Two narrower seams do NOT fire it: quickRollPlayerSave (the GM Leading-Evasion quick-roll) + processNpcSave (inline NPC saves). The 2014 Bless d4 folds at ALL THREE. Extending to the two more seams = a broader sweep beyond the enumerated ruling.
**Recommendation (book governs — parity with Bless):** extend the d4 fold to all three seams for 2014 Resistance — or accept the modal-only scope. Low priority.
*Evidence: adjudications B1-3 stamp follow-on 2.*

### #58 — MA-0013 monster-reaction latch family (bare scalar shape). [NEW — B5-1]
**What's wrong:** B5-1's census found the monster-reaction latch family (monsterBurstOfIngenuity:200 · monsterGuardianProtection:177 · monsterJinx:272 · monsterRedirectAttack:220 · monsterSpellReflection:252) carries bare scalar round stamps + bare pure gates. LEFT (not converged) because: (1) not in B5-10's verified remaining list; (2) the server guard DOCUMENTS the scalar shape as an intentional passing class; (3) convergence = a 5-writer + caller + 5-exported-gate-function refactor (not a template mirror); (4) GM-single-writer monster lanes have no cross-client TOCTOU the record shape protects.
**Options:** (a) dispatch a follow-on convergence wave (align to the {round, activeCreature} record); (b) leave (internally consistent, documented).
**Recommendation (code governs — internally consistent + no TOCTOU exposure):** leave (b) — the convergence is a larger refactor with no safety benefit on single-writer monster lanes.
*Evidence: handoff wave 84; B5-1 report follow-on 1.*

---

## APPENDIX A — [AUTO] items — NO ruling needed (charter-covered; awareness only)

- **E6** — healingPoolHandler.js:102 inner dead `: null` leg (Class E).
- **E1** — log-utils.js:25 dead `'save-maze'` icon entry (Class E).
- **C11** — Aura-of-Protection effect-string trace (E-retire if inert).
- **B5-6 follow-on** — `pending.saveAdvantage` dead-stamp audit (Class E — trace-then-retire).
- **B5-11 follow-on** — CLA-004 adjacent unthreaded sites (weaponMasteryHandler Vex/Sap appliedRound vs toppleCleanup + executeManeuver:258 + executeActionManeuvers:197). Filed pre-charter as "owner-window"; charter **Class C** now covers it (B5-11's landed shape, identical instances, fences clear) — **re-triaged to AUTO** unless you object.
- **A15 (DISPOSITIONED 2026-12-21 — see handoff #926/#929/#930: resolveMartialArtsDie return-4 + MonsterCardModal:337 `|| 1` FIXED (#926); initiativeHandler:120 bardic_die `|| 6` + auraOfLifeHandler:116 concentrationBonus `|| 0` REPORTED owner/rules-true (#926); ElementalBurstModal martial_arts_die `|| 4` → owner Options 1/2/3 (#929 STOP+REPORT — SaveAttackAoeModal silent-zero divergence); the 6 inline siblings → #930 triage; avengingAngel/HexMap3D → owner/📌)** — the B7-B-surfaced `|| default` faces: initiativeHandler:120 `bardic_die || 6` (pinned corrupt-face d6 fallback) + auraOfLifeHandler:116 `concentrationBonus || 0` (Class A validate-first guards); the avengingAngel cross-activation window (Class C — the #22 chain shape); the HexMap3D init-error copy (📌); PLUS the B1-2-surfaced `resolveMartialArtsDie` no-data `return 4` default (pinned at automationExpressions.test.js:302 — but the psionic-token precedent (B6-8 #3) converted this exact face in this exact file; verify-first: if the pin documents intent → STOP+REPORT, else flip to loud refusal per Class A); PLUS MonsterCardModal:337 `Number(...) || 1` laundering (B5-14 follow-on — silently launders a missing/invalid paralyzed_minutes into 1, defeating the service's loud-refusal contract + inconsistent with its own sleep twin; book-true value so benign on current disk; ⚠ HOT file — legendary-row hunks).
- **📌 comment-hygiene batch** — isRageActive header · B1-5 stale census/L-refs · reactionDebuffHandler:436-438 · restRules-shortRest:190-197 · forcecageService:14-15 + test:50-51 · raceBuffService:263 · B7-E cosmetic "As a Action" · mazeService.test.js:12 · docs-manifest stale notes (orchestrator docs-pass) · the B7-A run2#3312 fragile-contract note (close as informational).

## APPENDIX B — No action (rulings already given)

- **B7-D deferred (6):** POIContextMenu picker geometry (browser-check) · rules.js:497 legacy-placeholder (low confidence) · the DEAD-ARG family (tied to the #1520/#1531 registry-key ruling you DEFERRED).
- **B7-B #49/#51 (ElementalAttunementModal):** CLOSED-SUPERSEDED (audit#928 false-positive check 2026-12-21) — fixpass#744 (W10(a)) ALREADY FIXED BOTH faces at current bytes (#51 map-load-catch → error screen ElementalAttunementModal.jsx:845-856 setMapLoadError; #49 resolve chain → :645-658 discriminated outcome, no rejection path); the FG-gate lanes (ranks 56/57/58/68) all landed. DO NOT re-dispatch — superseded (was: FG-GATED, dispatch when those lanes clear).
- **#40 (seam-test import fragility):** parked low-priority; the boundary-mock repair holds; a structural fix = shared-test-infra change — say the word if ever wanted.
