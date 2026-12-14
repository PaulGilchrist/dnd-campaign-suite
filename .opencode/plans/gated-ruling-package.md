# Gated Ruling Package — Owner Ruling Record (opened + RULED 2026-12-14)

> **DURABLE RECORD + HANDOFF ARTIFACT.** The 🔴 fix-pass queue is COMPLETE and verified:
> fixpass #67–#103 = 37 dispatches — **34 FIXED + #72 PARTIAL + #98 REPORTED-CORRECT + #103 CENSUS-STOPPED**;
> cumulative with the SESSION-3 baseline: **87 FIXED** (#1–#103). **Sweep #16 = verified green baseline
> (lint 0 warnings; 3919 files / 36,531 tests / 0 failures; 156.7s).** ALL work is UNCOMMITTED (git read-only;
> no commit authority). Per-item evidence quotes live in `.opencode/plans/test-maintain-bugs.md` stamps
> (authoritative); tier context in `.opencode/plans/test-maintain-backlog.md`; dispatch-grouping + the
> SESSION-4 handoff in `.opencode/plans/bug-fix-handoff-notes.md`.
>
> **Tier-phase go-ahead: RECORDED 2026-12-14** — owner answered "Proceed per recorded rulings"
> (🗑 blanket-approved → ⚠ Cat1 FIX ALL → Cat2 FIX per no-fallback → Cat5 FIX ALL minus coverage-gaps →
> 📌 fix-all → residuals live-code-side). Gated items do NOT block the tiers.
>
> **RULINGS: ALL 13 RECORDED 2026-12-14** (owner ruled one at a time; verbatim quotes below + the ruling
> log at the foot). Item 7 is **RULED 2026-12-14** (owner answer: reading **(A)** — 1d6 + 4 + the target's
> maximum number of Hit Dice — plus benefit 1 (kit-stabilize also regains 1 HP) IN SCOPE; separate-subagent
> split allowed; dispatch-authorized — see its section). Items 11/12 flags **RESOLVED 2026-12-14**
> (owner: 11=A confirmed; 12 ruled — ADD the three delete banners; copy normalization stays skipped). Owner data-side rulings (items 2, 6, 8, 9) constitute the
> Data-Authority sanction for those SPECIFIC public/data edits — quote the ruling verbatim in the
> dispatch prompt; everything else in public/data stays read-only.

---

## 1. CLA-023 — nonmagical-resistance gating architecture (run #1182; fix#356/#366 censuses)

**Defect/facts:** The 5e rules prose grants resistance ONLY against nonmagical weapons
(classes.json:3676 "resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons"),
but the implementation lane halves ALL B/P/S ungated. The 2024 Avatar-of-Battle row ("Resistance to
Bludgeoning, Piercing, and Slashing damage.") is correctly ungated — the gap is 5e-side only.
fix#356's full census proved the magic-weapon signal is ABSENT at the applyDamage chokepoint:
(1) applyDamageToTarget options across all 72 call sites carry isSpellDamage ONLY, zero weapon-identity
keys; (2) the lastAttack stamp (applyDamage.js:192-215) carries weaponType melee/ranged/unarmed +
isUnarmedStrike, NO magic flag; (3) equipment.json property tokens = Ammunition..Versatile, no 'magic';
(4) magic-items.json is a catalog never joined to attack payloads; (5) the 'counts as magical' prose
(5e classes.json:5455/6708/11547 — Pact of the Blade family) has ZERO flag-producers. Guessing magic
from damage type is forbidden.

**Why gated:** the fix requires ARCHITECTURE (plumbing a signal that does not exist anywhere on disk);
prose-vs-impl gating reconciliation is the owner's (Data Authority).

**Options:**
- **(A) Payload magic-flag** — attack lanes (useAttackDamageResolution.js:117-129 normalized attack +
  properties; attackPostProcessing/handlePlainDamage context) thread `isMagicalWeapon` through options
  into the compute seam (consumer-contract-safe via `...options`). Full automation, BUT the flag still
  needs a SOURCE: equipment data has no magic tokens and the 'counts as magical' features have no
  producers — those would need owner data authoring too.
- **(B) Source-tagged resistances** — the collector tags Avatar-of-Battle-class emissions
  `fromNonmagicalOnly` and the classify loop consults the tag. Clean rules-mapping for the RESISTANCE
  side, but the ATTACK-magicality determination still needs (A)'s plumbing or GM input.
- **(C) GM-advisory manual toggle** — a runtime flag mirroring the existing `wrathOfTheSeaActive` gate
  idiom: the GM declares "this weapon is magical" (per attack/character), the lane suppresses the
  halving when set. Default-off preserves today's behavior exactly (opt-in correction). No data
  authoring, no invented signal — the GM IS the signal source.

**Recommendation: (C) now, (A) later if ever.** Rationale: the census proved the signal exists nowhere
on disk, so any code-only fix must take the magic determination from the GM or invent it (forbidden).
(C) is the only option that honors Data Authority without waiting on data authoring, mirrors a landed
in-repo idiom, and is behavior-safe by default. (A)/(B) become feasible only if the owner authors magic
tokens on equipment / flag-producer prose rows first (owner-only lane) — at which point (A) is the
full-automation endgame.

**RULING (2026-12-14): C** — GM-advisory manual toggle (verbatim: "1: C"). DISPATCH-AUTHORIZED
(code-side). Implementation directives: census the `wrathOfTheSeaActive` gate idiom + the 5e
nonmagical-only halving lane FIRST; mirror the idiom (runtime flag, GM authority lane per the existing
pattern); DEFAULT-OFF = today's behavior BYTE-IDENTICAL (opt-in correction); granularity per the
idiom's precedent (per-attack weapon declaration vs per-character — follow what the census shows the
wrath gate does); suppress the halving only for the declared-magical weapon's B/P/S damage; loud, no
silent fallbacks; constitution lanes (no timers, server-first) unchanged.

---

## 2. Deep Gnome / Magic Stone data gap (run #1268; fix#337S + fixpass#70 byte-confirmed LIVE)

**Defect/facts:** The 2024 races.json Gnome "Gnomish Lineage" trait table offers a 'Deep Gnome' inline
option granting the 'Magic Stone' cantrip — but (a) Magic Stone is ABSENT from BOTH
public/data/spells.json and public/data/2024/spells.json (byte-verified twice: fix#337S census AND
fixpass#70's grep -c), and (b) there is NO Deep Gnome subrace entry (only Forest/Rock Gnome). Selecting
the option today → levelless row / failed cast-lookup; the (now-fixed) spellValidation extractor drops
the grant LOUDLY via console.error by design until the data exists. The ladder also depends on
resolveLineageName reading race.subrace.name (spellCalc2024.js:173-185).

**Why gated:** public/data authoring + builder persistence are BOTH owner-only lanes (Data Authority).

**Options:**
- **(a) Author the data** — add a Magic Stone row to BOTH spells.json files + a Deep Gnome subrace row
  to 2024 races.json (three edits across owner-only files). Completes the option as presented.
- **(b) Remove the option** — strike the Deep Gnome inline option from the Gnomish Lineage table.
  Removes BOTH dangling references (missing subrace row AND missing spell) in one edit.
- **(c) Leave as-is** — the loud console.error drop is documented and honest; the option stays
  selectable-but-broken.

**Recommendation: (b) unless Deep Gnome is a wanted feature — then (a).** Rationale: one option line
carrying two dangling references is the minimal-consistency fix; (a) is only worth its three-edit cost
if the owner actually wants Deep Gnome playable (in which case the spell text/level is also the owner's
call). (c) leaves a known-broken selectable path.

**RULING (2026-12-14): B** — remove the option (verbatim: "2: B"). DISPATCH-AUTHORIZED (owner-sanctioned
public/data edit): strike the Deep Gnome inline option from the 2024 races.json Gnomish Lineage table.
Directives: cold-disk census (public/campaigns/** + the full data tree) for dangling references
('Deep Gnome', 'Magic Stone') BEFORE the edit; quote this ruling verbatim in the dispatch prompt (Data
Authority sanction); verify the Gnomish Lineage table's remaining options are byte-intact; no
builder-persistence change expected (option removal) — if the census finds one, STOP-REPORT.

---

## 3. draconicFlightService 'one chokepoint' fiction (runs #1357/#1358; fix#351(d) re-census)

**Defect/facts:** draconicFlightService (and its dragonWings twin) presents a single-chokepoint
architecture, but `endDraconicFlightBuff`'s expired/incapacitated legs have ZERO production callers
(production callers = CharSummary.jsx:320 + buffHandler.js:216 ONLY, both 'retracted'). The real
seams inline-duplicate the logic with ALREADY-DIFFERING copy, and the two legs differ in shape:
- turnStartEffects.js:102-116 `endDraconicFlightIfIncapacitated` (incapacitation seam): copy
  byte-IDENTICAL to the service's END_LOG_TEXT.incapacitated → delegation would be behavior-preserving.
- clearExpirationEffects.js:130-158 `handleFlySpeedEqualsWalkSpeed` (expiration seam): copy DIFFERS
  ('duration has expired.' vs service '10 minutes have elapsed.') AND it filters by EFFECT only — the
  fly_speed_equals_walk_speed effect is SHARED with celestialRevelationHandler.js:89 /
  strideOfTheElementsHandler.js:6 / combatStanceHandler.js:313+323 flight buffs, so delegating to the
  NAME-strict chokepoint would MIS-SCOPE the multi-source lane; the inline leg also stamps a timestamp
  the service entries omit.
Census verdict: zero functional gap today — both raw end-legs exist and WORK inline.

**Why gated:** the wiring choice spans TWO seam files + log-copy reconciliation = architectural (owner).

**Options:**
- **(a) Delegate + delete-dupes** (the original filing's recommendation): route both seams through the
  service chokepoint, delete the inline copies, reconcile the copy + timestamp gaps — requires solving
  the shared-effect scoping (the chokepoint is NAME-strict; the expiration lane must stay EFFECT-scoped
  across 4+ sources).
- **(b) Delete the dead entries** — remove the zero-caller expired/incapacitated legs from the service
  (+ the dragonWings twin pattern), keep the working inline legs; re-document the service for what it
  actually covers (the retract path). Dead-code law applied to the fiction.
- **(c) Status quo + honest re-documentation** — no deletions; correct the "one chokepoint" claims so
  the code stops promising an architecture it doesn't have.

**Recommendation: (b).** Rationale: the census proved the dead legs are zero-caller (no-legacy/dead-code
law favors deleting fiction over building its promise); (a) is real work across a shared-effect scoping
hazard with zero behavioral benefit today — defer it unless the owner wants single-point maintenance;
(c) leaves dead code in place. If the owner prefers zero deletions, (c) is the safe floor.

**RULING (2026-12-14): B** — delete the dead entries (verbatim: "3: B"). DISPATCH-AUTHORIZED (code-side).
Directives: re-verify zero-caller census at current bytes before deleting (the fix#351(d) census stands,
re-confirm); delete the zero-caller expired/incapacitated legs from draconicFlightService AND the
dragonWings twin if it carries the identical dead pattern (verify per-twin); re-document the service
header for its ACTUAL coverage (the retract path via CharSummary.jsx:320 + buffHandler.js:216); the
inline seam legs (turnStartEffects/clearExpirationEffects) STAY untouched (they work); zero functional
change — pins of the dead legs (if any) retire in the same change per the no-legacy law; report, don't
touch, any further twin-pattern finds.

---

## 4. Bardic-Inspiration offense hit ownership (fix#338b; attackRollRiders.js:167)

**Defect/facts:** attackRollRiders.js:167 passes `ctx.playerStats.name` (a STRING) into the
object-contract reader bardicInspirationState.js:23 (reads `playerStats.name` :24 /
`playerStats.class?.name` :32) → `hasBardicInspirationOffense` is structurally ALWAYS false → the
BI-offense pipeline step NEVER fires (masked dead lane; found by fix#69's census). Sibling consumers
pass OBJECTS correctly (handlePlainDamage:321, useLoggedDiceRollAttack:271). The one-token shape-fix
would RE-ARM a dormant prompt+consume lane — but meanwhile the POPUP-lane substitute is LIVE today
(handlePlainDamage:321 → DiceRollResult.handlers:86 → CharSheet.handlers:147 spends uses + applies
damage), while the mounted modal (BardicInspirationReactionModal, App:694) consumes NO uses. Fixing
:167 without choosing an owner arms BOTH = 2 dice, 2 spends, one hit. The region is BI-FROZEN pending
this arbitration (attackRollDamageSteps:13 is the pipeline step in question).

**Why gated:** owner arbitration — which lane owns the hit. No safe code-only fix exists.

**Options:**
- **(a) Modal-owns-hit** — shape-fix :167 (pass the object), retire the popup-lane substitute (the
  popup button yields when biPrompt is settled); the modal becomes the single consumer of the use.
  The "intended UX" path if the modal is the future, but it CHANGES live behavior.
- **(b) Popup-owns-hit** — shape-fix :167, then dead-code the pipeline step (attackRollDamageSteps:13)
  so only the proven popup lane fires. Zero live-behavior change; the architecture becomes honest
  (one lane, one owner).
- **(c) Leave frozen** — status quo: the pipeline step stays masked-dead, the popup substitute keeps
  working, the arg-shape bug stays on the books.

**Recommendation: (b).** Rationale: the popup lane is the proven live path today; the modal currently
consumes nothing for this feature; (b) converges the architecture on reality with zero player-facing
change. (a) is correct ONLY if the owner wants the modal to become the BI experience (a product
direction, not a bug fix). (c) leaves a known masked-dead lane.

**RULING (2026-12-14): B** — popup-owns-hit (verbatim: "4: B"). DISPATCH-AUTHORIZED (code-side).
Directives: the BI-FROZEN region is UNFROZEN by this arbitration — but the ruling's shape is exact:
(1) shape-fix attackRollRiders.js:167 to pass the OBJECT (the reader's contract; sibling-call idiom
handlePlainDamage:321 / useLoggedDiceRollAttack:271); (2) dead-code the BI-offense pipeline step
(attackRollDamageSteps:13) so the pipeline NEVER consumes the use — the popup lane (handlePlainDamage
→ DiceRollResult.handlers → CharSheet.handlers) remains the SOLE owner of the spend+damage;
(3) ZERO player-facing behavior change (the popup lane's live bytes are the status quo — its pins must
pass unmodified); (4) census every other consumer of hasBardicInspirationOffense before the shape-fix
lands (the reader becoming honest may re-arm other dormant callers — if any, STOP-REPORT before
arming); (5) retire the frozen-region comments/pins honestly (the freeze is discharged by this ruling);
no modal changes (BardicInspirationReactionModal keeps consuming no uses — that is the ruling's shape).

---

## 5. CharClassFeatures badge token 'hour' → '1_hour' (run #3346; item self-gates as data-authority)

**Defect/facts:** CharClassFeatures.jsx:184-187's `MULTI_MINUTE_DURATIONS` set contains a bare
`'hour'` — NEVER written by any handler nor present in public/data or public/campaigns (0 grep hits) —
while the canonical `'1_hour'` token (9 data occurrences; peerlessAthleteHandler.js:57 writes it as the
default buff duration) is NOT a member → **1-hour buffs never badge**. The file's own W11=A comment
(lines 194-203) lists `'1_hour'` as canonical. CROSS-FILE: CharClassFeatures.bard.test.jsx:208 pins
`1_hour` being FILTERED from badges — it must be updated together with any source fix.

**Why gated:** the item self-gates ("needs an owner ruling before fixing — data-authority law"). The
practical concern: badge-display semantics are product-visible, and a GM-authored campaign row outside
the repo could theoretically carry 'hour' (the repo scan found none).

**Options:**
- **(a) Replace** — swap the dead `'hour'` for canonical `'1_hour'` in the set (no-legacy law: 'hour'
  has zero producers — keeping it is a legacy artifact), flip the bard pin (filtered → badged).
- **(b) Add only** — add `'1_hour'` to the set, keep `'hour'` (tolerates hypothetical GM-authored rows).
- **(c) Status quo** — 1-hour buffs stay unbadged.

**Recommendation: (a).** Rationale: the file's own comment already names '1_hour' canonical; 'hour' is
proven-dead within the repo (0 hits across data + campaigns + handlers), so the no-legacy law says
delete rather than tolerate; (b) keeps a dead token alive on a speculation. The owner's data-authority
concern is addressed by the 0-hit census — if the owner KNOWS of GM-authored 'hour' rows in live
campaigns, (b) is the tolerant variant.

**RULING (2026-12-14): A** — replace (verbatim: "5: A"). DISPATCH-AUTHORIZED (code-side). Directives:
replace the dead 'hour' with '1_hour' in MULTI_MINUTE_DURATIONS; flip CharClassFeatures.bard.test.jsx:208
(the pin cements '1_hour' being FILTERED — it flips to badged, strongest form); re-run the 0-hit census
(data + campaigns) before the edit and quote it in the stamp; the W11=A comment needs no change (it
already names '1_hour' canonical); badge-display faces other than the duration-token membership stay
byte-identical.

---

## 6. Cosmic Omen `uses_expression` min-1 (run #3360; public/data edit)

**Defect/facts:** 2024 classes.json:4421 (Cosmic Omen) declares `uses_expression: "WIS modifier"` while
its OWN description says "a number of times equal to your Wisdom modifier (minimum of once)"; the
sibling entry at :4392 uses `"WIS modifier_min_1"` (the min-1 suffix resolves upstream per
automationExpressions.js:190). With WIS mod ≤ 0 the handler's `usesMax > 0` guards
(cosmicOmenHandler.js:16,28) silently make the feature UNLIMITED (gate AND spend both skipped) instead
of the rules-mandated 1 use.

**Why gated:** the fix is a public/data edit (owner-only lane).

**Options:**
- **(a) Data fix** — change :4421's `uses_expression` to `"WIS modifier_min_1"` (aligning the row with
  its own description + the :4392 sibling's canonical token). One-token edit; the upstream resolver and
  handler guards then do the right thing with no code change.
- **(b) Code fix** — make cosmicOmenHandler enforce min-1 regardless of data. REJECTED on Data
  Authority: the row's description and uses_expression contradict each other; code cannot satisfy both
  and inventing the rule in code is forbidden.
- **(c) Leave as-is** — the WIS-mod ≤ 0 edge stays unlimited.

**Recommendation: (a).** Rationale: the sibling row already establishes the canonical token and the
upstream resolver already supports it; this is the single cleanest data alignment in the package — the
row's own description is the authority and uses_expression simply forgot the suffix.

**RULING (2026-12-14): A** — data fix (verbatim: "6: A"). DISPATCH-AUTHORIZED (owner-sanctioned
public/data edit): change 2024 classes.json:4421 `uses_expression` → `"WIS modifier_min_1"`.
Directives: verify the row + the :4392 sibling token at current bytes first; one-token edit, nothing
else on the row; cold-disk census (public/campaigns/**) for any persisted Cosmic Omen uses state that
would need the no-legacy migration (likely none — uses resolve from disk at runtime; verify); quote this
ruling verbatim in the dispatch prompt.

---

## 7. Healer feat `healer_kit` token (run #3417; public/data or token resolution)

**Defect/facts:** public/data/feats.json:268 Healer feat authors `healExpression: '1d6 + 4 + healer_kit'`
— the `healer_kit` token is ABSENT from buildDiceTokenPairs (automationExpressions.js:140-177), so the
expression is UNROLLABLE and the feat REFUSES instead of healing.

**Why gated:** the token's intended semantics are rules/data territory; both fix directions touch
owner-only lanes or invent rule values.

**Options:**
- **(a) Code-side token** — add `healer_kit` to buildDiceTokenPairs resolving to the RULES-DEFINED
  value (requires the owner to state what healer_kit resolves to — a fabricated default violates the
  no-silent-fallbacks constitution).
- **(b) Data-side fix** — edit the disk expression(s) to drop/replace the token (owner's call on the
  intended formula).
- **(c) Leave as-is** — the feat stays refusing (loud, but dead).

**Recommendation: owner states the intended semantics first — then (a) if the rules define a value
(e.g. a kit-presence bonus), else (b).** Rationale: the defect is real (the feat never heals) but the
correct target formula is unknowable from the repo alone; a code-side token with an invented value would
violate Data Authority. If the owner says "healer_kit was vestigial when written," (b) is a one-token
data edit.

**RULING (2026-12-14): A (conditional) — ⛔ BLOCKED PENDING ONE CLARIFICATION.** Verbatim:
> "7: A but only when used as the rules describe = 'As a Utilitize action, you can expend one use to
> stabilize an Unconscious creature that has 0 Hit Points, with no Wisdom (Medicine) check needed.'
> It does not add any actual hit points and is used instead of a healing potion or spell not in
> addition to."

**DISK EVIDENCE ADDENDUM (orchestrator grep, 2026-12-14, read-only):**
- 5e `public/data/feats.json:268` — the ONLY expression carrying the token: `'1d6 + 4 + healer_kit'`.
- `public/data/2024/feats.json` — a STANDALONE `"healer_kit"` at :1484 (array context unread — the
  dispatch must read the full row); the 2024 **Battle Medic** feat (a DIFFERENT feat, :1453-1463)
  authors its own kit-based heal `'ally_hit_die + proficiency_bonus'` with a Healer's Kit requirement.
- `public/data/equipment.json:2100` — the "Healer's Kit" item row exists.
- NOTE: the original filing cited "feats.json:268 (+ public/data/2024/feats.json)" — the grep found no
  2024 healExpression carrying the token; the 2024 side's relationship needs reading at dispatch.

**THE AMBIGUITY (why blocked):** the owner's ruling says the usage "**does not add any actual hit
points**" and is "used instead of a healing potion or spell not in addition to" — but the disk
expression `'1d6 + 4 + healer_kit'` plainly suggests a HEAL amount (1d6+4). The quoted rules text
(describe-the-stabilize-usage) does not state what the TOKEN resolves to numerically, so option (a)'s
precondition ("the owner states what healer_kit resolves to") is not yet satisfied. Three readings:
- **(i)** the token resolves to **+0** (a kit-usage CONDITION marker — the expression's heal is the
  feat's 1d6+4; the stabilize quote describes when the kit benefit applies) → (a) with a documented 0
  + the usage-condition semantics the owner stated.
- **(ii)** the DISK EXPRESSION IS WRONG per the rules quoted (the feat adds no hit points at all) →
  the ruling shifts to data-side (b): fix/restructure the expression(s) — a different dispatch.
- **(iii)** the token resolves to a stated numeric value the owner has in mind → (a) with that value.

**OWNER FOLLOW-UP (2026-12-14, recorded verbatim):**
> "Item 7 has two exceptions to normal use of the healer's kit when the player has the following 5e
> feats: Stabilize and heal: When you use a healer's kit to stabilize a dying creature, that creature
> also regains 1 hit point. Battle Medic: As an action, you can spend one use of a healer's kit to tend
> to a creature and restore 1d6 + 4 hit points to it, plus additional hit points equal to the creature's
> maximum number of Hit Dice. The creature can't regain hit points from this feat again until it
> finishes a short or long rest."

**DISK GROUNDING (orchestrator read, 2026-12-14):** The owner's two quoted texts are the 5e **HEALER
feat's OWN two benefits verbatim** — public/data/feats.json:263 (benefit 1: "When you use a healer's
kit to stabilize a dying creature, that creature also regains 1 hit point." = the "Stabilize and heal"
text) and :264 (benefit 2: "As an action, you can spend one use of a healer's kit to tend to a creature
and restore 1d6 + 4 hit points to it, plus additional hit points equal to the creature's maximum number
of Hit Dice. The creature can't regain hit points from this feat again until it finishes a short or long
rest." = the "Battle Medic"-labeled text — the citation matches 5e Healer benefit 2 exactly). The feat's
automation block (:266-273): type 'healing', healExpression '1d6 + 4 + healer_kit', action: 'action',
uses: null, recharge: 'short_rest'. The **2024 catalog's Healer feat** (2024/feats.json, index 'healer',
ending :1487) is the Battle Medic + Healing Rerolls feat: its healExpression is 'ally_hit_die +
proficiency_bonus' (:1463) with `requiresHealersKit: true` (:1465) and "healer_kit" as a **TAG** (:1484)
— the unresolvable expression is **5e-side ONLY** (the original filing's "(+ 2024 twin)" claim is WRONG
about the expression; the 2024 side's relationship to the kit is the tag + requires-flag). Mapping: the
expression's '1d6 + 4' ↔ benefit 2's "1d6 + 4 hit points"; the 'healer_kit' token ↔ NOTHING in the
expression — benefit 2's only unmapped addend is "additional hit points equal to the creature's maximum
number of Hit Dice".

**OWNER ANSWER (2026-12-14, recorded verbatim):**
> "A, and yes 1 HP versus just stabalizing is part of the fix if they have that feat. It is fine to make
> it a separate fix (subagent), but it is in scope either way."

**RULING (2026-12-14): A — DISPATCH-AUTHORIZED.** The Healer tend heal computes
`1d6 + 4 + (the TARGET creature's maximum number of Hit Dice)` per the disk benefit-2 text; benefit 1
(kit-stabilize also regains 1 HP, when the character has the feat) is IN SCOPE; the work MAY be split
into separate subagent fixes (owner: "fine to make it a separate fix (subagent)… in scope either way").
Directives for the dispatch(es):
1. **CENSUS FIRST:** whether creature data (monsters.json rows + runtime creature/bucket shapes) tracks
   Hit Dice counts — the owner's formula needs the target's maximum number of Hit Dice. If the data does
   NOT exist, STOP-REPORT (the addend becomes a data-authority problem — do not invent a Hit Dice source).
2. **Formula path (minimal, Data-Authority-consistent):** the disk expression `'1d6 + 4 + healer_kit'`
   is canonical — prefer resolving the `healer_kit` token in buildDiceTokenPairs (automationExpressions.js)
   to the target-derived max-Hit-Dice addend per the owner's formula ruling (a NEW target-derived token
   binding; census the resolver's token idiom first). A data-side expression rename was NOT authorized
   (the owner ruled the formula, not a disk edit) — if the census proves the token name cannot carry
   target-derived semantics, STOP-REPORT rather than editing disk.
3. **Benefit 2's per-creature rest latch** ("The creature can't regain hit points from this feat again
   until it finishes a short or long rest") is part of the disk benefit text — census whether the healing
   lane has an existing per-target restriction idiom; implement within it, or REPORT if it needs new
   machinery (don't invent).
4. **Benefit 1 (stabilize + 1 HP):** the kit-stabilize interaction when the character has the feat —
   may be a separate subagent fix (owner-sanctioned); census the stabilize/kit lane first.
5. **5e-side ONLY** (the 2024 Healer feat's expression is already resolvable — 'ally_hit_die +
   proficiency_bonus'; its "healer_kit" tag is categorization). The original filing's "(+ 2024 twin)"
   claim is recorded as WRONG about the expression.
(The earlier three-reading question + the narrowed A/B question are SUPERSEDED by this answer; both
recorded for provenance.)

---

## 8. Crusher 2024 push-rider data (run #3474)

**Defect/facts:** public/data/2024/feats.json Crusher "Push" authors
`effect:'push', distance:'5 ft', sizeLimit:'one_size_larger'` with NO options/effects array;
resolveAttackRiderOptions (automationInfoBuilder/attack.js:88-92) synthesizes options ONLY from effects
arrays or reduce_speed/push_or_prone defaults → a bare `effect:'push'` collects `options: []` →
crusher.js:38 (`!crusherFeat.options?.length`) REFUSES → the real feat's push NEVER fires. (The removed
feats-test fixture masked this with a hand-built options array.)

**Why gated:** filed as a data-authority item (the original fix direction was data authoring); however
a code-side synthesis extension is also conceivable.

**Options:**
- **(a) Data-side** — author an effects array on the Crusher push row (matching the shape the other
  working push feats carry). Minimal, but patches one row while the synthesizer stays narrow.
- **(b) Code-side** — extend resolveAttackRiderOptions to synthesize options from the bare
  effect/distance/sizeLimit shape (honors "JSON canonical, code follows" — the disk authoring IS
  rules-correct; the code just doesn't recognize the shape). Needs a census of how many disk rows carry
  the bare shape (more beneficiaries, bigger rider-contract surface).
- **(c) Leave as-is** — Crusher's push stays dead (loud refuse).

**Recommendation: (b) with a census, if the owner wants the feat working as authored; (a) as the
minimal alternative.** Rationale: the disk text is rules-correct (Crusher's push is real), so the
code-side extension is the Data-Authority-consistent direction; but it touches the rider-options
contract, so the census first. If the owner prefers minimal surface, (a) unblocks the feat today.

**RULING (2026-12-14): A** — data-side effects array (verbatim: "8: A"; owner chose (a) over the
recommended (b) — recorded as ruled, the narrow-synthesizer tradeoff accepted). DISPATCH-AUTHORIZED
(owner-sanctioned public/data edit): author an effects array on the Crusher push row in
public/data/2024/feats.json. Directives: CENSUS the shape other WORKING push feats author first
(match their effects-array structure exactly — field names, value shapes); the Crusher row's authored
effect/distance/sizeLimit values stay byte-intact (the effects array ADDS the recognized shape, it does
not rewrite the rules text); verify crusher.js:38's gate then passes + the push fires end-to-end in a
test face (add the regression pin — the deleted fixture's shape was masking this; pin the LIVE row now);
no code changes (the synthesizer stays narrow per the ruling); quote this ruling verbatim in the
dispatch prompt.

---

## 9. ancient-blue Sonic Boom area-token strip (run #2697; MA-0174 re-pin obligation)

**Defect/facts:** the prose-hygiene strip (commit c8e8ee73c) REMOVED the area token from the
ancient-blue dragon's Sonic Boom row; the description is now only "…cast Shatter (level 3 version). GM
positions the center." — no N-foot-radius/sphere/cone/line/cube token, no range/zone field. Therefore
breathAoeShape (MonsterCardModal.jsx:145 → sphereRadiusFeet :61) returns null: the AoE picker can NEVER
open and the row degrades to the inline single-target save lane (empirically confirmed in run2#2697:
click → spend + stamp + spend log + inline rollSavingThrow('CON', …, {saveDc:22, dcSuccess:'half',
autoDamageFormula:'4d8'}), zero .sp-overlay). Shatter is a 20-foot-RADIUS sphere spell (2024 PHB) and
the row's own "GM positions the center" is only meaningful WITH an area — the strip LOST RULES
MEANING. MA-0174 pins the degraded reality with an explicit re-pin obligation (when the owner restores
the area clause, re-pin that leg to the picker face). ADULT-blue Sonic Boom ("GM picks targets.") is
flagged same-family — whether it was ever area-authored is an owner data question.

**Why gated:** public/data edit (owner-only).

**Options:**
- **(a) Restore the area clause** — owner supplies/approves the exact area text (per Shatter: 20-foot
  radius sphere); the picker re-opens; MA-0174's leg re-pins to the picker face in the same change
  (the obligation is pre-documented). Recover the original token from c8e8ee73c's diff as evidence.
- **(b) Leave degraded** — single-target inline lane; MA-0174's pin stays honest.
- **(c) Restore + investigate adult-blue** — (a) plus the owner's answer on whether adult-blue ever
  carried an area ("GM picks targets." suggests targeted, which may be correct as-is).

**Recommendation: (a) — ideally via (c)'s evidence path.** Rationale: the current row is internally
incoherent ("GM positions the center" with no area), the rules text is unambiguous (Shatter = 20-ft
sphere), and the re-pin obligation is already documented — restoring is the coherence fix. Adult-blue
should only change if the owner confirms it was area-authored.

**RULING (2026-12-14): A** — restore the area clause (verbatim: "9: A"). DISPATCH-AUTHORIZED
(owner-sanctioned public/data edit + the pre-documented test re-pin). Directives: (1) PRIMARY EVIDENCE —
recover the ORIGINAL area clause from the c8e8ee73c diff (git show/read-only) and restore THAT text
(it is the owner's own prior authoring); (2) FALLBACK — if the original is not cleanly recoverable,
draft per Shatter's rules (20-foot-radius sphere centered on a point the GM positions) and REPORT the
draft for visibility; (3) re-pin MA-0174's leg to the PICKER FACE in the same change (the obligation
is pre-documented — the picker opens, the AoE shape parses, the inline single-target pin retires);
(4) ADULT-BLUE UNCHANGED — the owner ruled A (not C): no confirmation it was ever area-authored, so
its "GM picks targets." row stays as-is (report its status in the stamp); (5) quote this ruling
verbatim in the dispatch prompt.

---

## 10. Divination Savant free-cast lane — keep or remove (fixpass#72 facet-a OWNER RESIDUAL)

**Defect/facts:** The app carries a Savant FREE-CAST lane (`_Divination_Savant_selection` +
`_Divination_Savant_<Spell>_used` latch; authorize branch in spellPreparationService's
masteryOrSavantFreeCast) — but NEITHER disk row grants a free cast: 5e classes.json:13644 ("The gold
and time you must spend to copy a divination spell into your spellbook is halved") and 2024
classes.json:13417 (Diviner L3: "Choose two Wizard spells from Divination school (no higher than level
2), add to spellbook for free… whenever you gain access to a new level of spell slots, add one Divination
school spell for free") are SPELLBOOK-COPY features. The lane is an app EXTENSION WITH ZERO DISK
BACKING. The only level wording on disk ("no higher than level 2") governs the initial spellbook
selection (producer SavantHandler.js:13 enforces it); the 2024 level-up addition is explicitly UNCAPPED.
Live consequence (the filed facet-a): the Savant authorize branch has NO level gate — a Savant-selected
spell rides FREE at lv4-9. fixpass#93 logged the lane's stamps (factual note, no fabricated rules
text); the keep-vs-remove question was explicitly deferred to the owner.

**Why gated:** owner product decision + (if kept) a level law the disk doesn't supply.

**Options:**
- **(a) Remove the lane** — selection key, latch, authorize branch, SavantHandler producer, its test
  faces (dead-code law applied to an unbacked mechanic; also removes the lv4-9 free-ride defect class
  entirely).
- **(b) Keep as-is** — free casts at ANY level (the filed defect stays live; the lane contradicts both
  rulesets' text).
- **(c) Keep + owner-defined level law** — the owner states the governing restriction (e.g. cap at the
  selection level, or uncapped per the 2024 addition wording), the code follows, and ideally the owner
  ALSO authors a disk row granting the free cast (giving the lane rules backing).

**Recommendation: (a) — unless the owner values the convenience, then (c) with an explicit law + disk
authoring.** Rationale: the census proved the app invented the mechanic; keeping it without a law leaves
a real rules deviation (free lv4-9 divination casts) shipping in the app. Removal is the
no-legacy/dead-code-consistent choice and the only option that fixes the defect by elimination.

**RULING (2026-12-14): A** — remove the lane (verbatim: "10: A"). DISPATCH-AUTHORIZED (code-side).
**PRECISE BOUNDARY (critical):** remove the FREE-CAST EXTENSION lane ONLY — the
`_Divination_Savant_selection` key, the `_Divination_Savant_<Spell>_used` latch, the Savant authorize
branch in spellPreparationService's masteryOrSavantFreeCast, the #93 Savant log row(s), and the lane's
test faces. **KEEP** the rules-backed spellbook-copy producer (SavantHandler.js — the "no higher than
level 2" selection cap + free-add automation ARE disk-backed rules and stay). **DO NOT REGRESS:**
#72's facet-b work (the options-object decrementFreeCastResource + effectiveSpellLevel threading) or
#73's Signature log row/censuses (both live in the same file — the dispatch must re-run the full
spellPreparationService family green). The removal eliminates the lv4-9 free-ride defect class by
deletion; update the #72/#93 stamps' residual references in the same change.

---

## 11. Encounter REPLACE-lane canon (fixpass#103 adjudication item)

**Defect/facts:** #103's census (premise refuted → CENSUS-STOPPED, zero edits) established: the
replace lane (commitReplacedBoard → autoEncounterService.autoStartEncounterFromEvent → HexMap accept
chain) logs plain-HTTP board-write rejections EXACTLY ONCE via HexMap.jsx:864-870's
`console.error('[handleEventAccept] auto-encounter failed:', e)` — by design since the lane's first
commit (492da131c, carried through 4573023fe/2de32a3e0); commitReplacedBoard's own doc comment (:229-232)
names the chain as the loud catcher. The JOIN lane differs: its UI catches are console-silent BY CANON
(c5d784d1f/fixpass#74), which is what made #99's join plain-HTTP class a true zero-logger needing the
service line. The replace lane's chain PRE-DATES the canon sweep. Under the no-double-log law the
replace lane is NOT a defect (1 logger, not 0). ONE visibility nuance: the chain line carries the
Error, and the thrown Error has NO HTTP status — the service-level gated lines (#99 join shape) show
status; the chain line doesn't.

**Why gated:** any change is a chain restructure (HexMap's catch also covers map-spawn failures — same
catch) = architectural, owner's call.

**Options:**
- **(a) Status quo** — chain-owned single line stands; not a defect (#103's verdict). Zero work.
- **(b) Chain-side canon restructure** — make HexMap's catch console-silent per the family canon, then
  land the gated service line in commitReplacedBoard's writeFailed (with HTTP status). Changes logging
  for map-spawn failures too (same catch) — needs its own census + pin flips.
- **(c) Status-tag the thrown Error** — narrow visibility fix: commitReplacedBoard attaches
  `error.status = result.status` before throwing so the EXISTING chain line can print it; no
  double-log risk, no restructure; touches the throw shape (pin flips on the Error identity census).

**Recommendation: (a).** Rationale: the census proved the lane is loud; the restructure (b) has real
blast radius (map-spawn logging) for a nicety; (c) is the only cheap visibility improvement IF the
owner wants HTTP status in the message. Default: leave the verified status quo.

**RULING (2026-12-14): A — status quo, CONFIRMED.** The owner first wrote "11: AA" (recorded
VERBATIM; flagged as ambiguous — interpreted as A per the recommendation, #103's verdict stands) and
then CONFIRMED explicitly (verbatim: "Item 11: A"). Flag RESOLVED: **A = status quo** — the replace
lane's chain-owned single line stands (#103's verdict); zero work; DISCHARGED.

---

## 12. Copy-normalization bundle (fixpass#95/#100 report-only observations)

**Defect/facts:** (i) Factions service copy `'Error deleting Faction:'` (factionsService.js:102) and
`'Error saving Factions:'` (:42) use a capital F + plural lane word, inconsistent with every sibling
lane's lowercase idiom ('Error deleting note:'/'Error saving quests:' family); the #95/#100 census
rigs now PIN these copies verbatim (a copy fix = pin flips). (ii) Banner fallback idioms differ
(Factions.jsx:266 `'Failed to save factions'` plural-no-colon — dead-ish since plainSaveError always
yields a message, but byte-identical shared fallback copy). (iii) DELETE-FAILURE UX GAP: Factions/
Settlements/NPCs delete catches NEVER raised a banner (binding-less catches) — a failed delete shows
the user only the control re-arm, no error copy (Notes/Sessions/Quests DO show banners). User-facing
unchanged by the console work — this is pre-existing product shape.

**Why gated:** product/copy decisions + the rigs pin current copy (changes = pin churn); the UX gap is
a product call, not a defect with a canonical target.

**Options:**
- **(a) Full normalization lane** — one pass: service copy → lowercase idiom (delete + save legs),
  banner fallbacks unified, delete banners ADDED to the three silent panels; flips the verbatim-copy
  pins + adds banner pins.
- **(b) Status quo** — copy stays as pinned; the silent-delete UX stays as-is.
- **(c) Partial** — normalize service copy only (no UX change), or UX-only (add the three delete
  banners, leave copy).

**Recommendation: split the decision — (c) UX-only for the delete-banner gap IF silent failures bother
the owner (it's the only user-visible piece); skip the copy normalization unless family consistency is
worth the pin churn.** Rationale: zero functional impact from (i)/(ii); the pins keep current copy
honest; the delete-banner gap is a genuine product question (silent re-arm vs banner) that the owner
should answer on UX grounds, not bug grounds.

**RULING (2026-12-14): SUPERSEDED + COMPLETED by the owner's follow-up answer.**
- Earlier input (verbatim; TRUNCATES mid-sentence — the orchestrator's recommendation read "…unless family consistency IS WORTH THE PIN CHURN"): "12: (iii) on UX grounds (silent re-arm vs banner is a product question; it's the only user-visible piece), and skip the copy normalization unless family consistency." The interpretation recorded from it (copy normalization skipped; UX gap parked) is REPLACED.
- Follow-up (verbatim): "Item 12: Add the three silent delete banners"

**Final ruling: ADD the three delete banners** (Factions/Settlements/NPCs delete-failure faces).
**Copy normalization remains SKIPPED** — the owner named only the banners; the capital-F service copy
+ its verbatim census pins stay untouched. DISPATCH-AUTHORIZED (code-side; owner-approved product UX
change). Directives: (1) census the three banner panels' delete idiom first (Quests.jsx:491 /
Notes.jsx:497 / Sessions.jsx:375 — showError(err.message || 'Failed to delete <noun>') family) + each
silent panel's existing SAVE banner idiom/noun; (2) #101's plainDeleteError transform already
normalizes transport errors upstream in the funnel (server errors stay verbatim) — the new banners
ride that; (3) NO console.error additions — the service remains the sole console logger (#95/#100
convergence intact); banner-only change; (4) this is an owner-approved USER-FACING change — the three
panels' delete-failure faces intentionally change (the #95 byte-identity law governed the console
convergence, not this ruling); (5) census + flip the panels' delete-failure pins (their rigs document
the no-banner shape — #95: binding-less catches never raised a banner); assert exact banner copy,
strongest form; (6) copy normalization NOT authorized — don't touch service copy, its pins, or
fallback idioms beyond what the new banners need.

---

## 13. Restore-side silence ×8 + shared-pool/recharge counters (fixpass#93 report-only + D1/D3)

**Defect/facts:** #93's fresh completeness scan (33 write paths in spellPreparationService.js) found
the ONLY zero-coverage write class = the RESTORE/INCREMENT (cancel/rollback) side — 8 sites
(restorePerSpellFreeCastCounter, restoreBewitchingArm, restoreSignatureLatch, favored/NR/Savant/arcanum
restores) — a symmetric cancel channel with zero log rows, consistent with #73's "restore lanes log
nothing by design" characterization. Separately, the shared-pool/recharge counter consumes
(FREE_CAST_CONSUME_OPS.shared + adjustRechargeCounter) decrement with no log row — but are PINNED-AS-
INTENDED by tests D1/D3 (explicit owner-ruling class in #73's report).

**Why gated:** the every-automation-must-log norm targets automation TRIGGERING; whether refunds/cancels
and shared-pool decrements belong in the campaign log is an auditability-policy call the owner reserved.

**Options:**
- **(a) Confirm status quo** — restore side logs nothing by design; shared-pool stays pinned-as-intended.
- **(b) Log the restore side** — add cancel-channel rows (refund auditability) to the 8 sites.
- **(c) Log the shared-pool consumes** — flips the D1/D3 pins (they currently assert zero rows).

**Recommendation: (a).** Rationale: restores are symmetric unwinds, not automation triggers (the
norm's target); D1/D3 pin the shared-pool silence deliberately — changing it would flip intentional
pins for a debatable audit gain. If the owner wants refund auditability, (b) is additive and safe;
(c) is the one that fights existing intent.

**RULING (2026-12-14): A** — status quo confirmed (verbatim: "13: A"). NO ACTION; DISCHARGED. The
restore-side silence (×8) stands by design; the shared-pool/recharge counters stay pinned-as-intended
(D1/D3). Both observations are discharged from the backlog.

---

## Ruling log (RECORDED 2026-12-14)

| # | Item | Ruling | Date | Notes |
|---|---|---|---|---|
| 1 | CLA-023 gating architecture | **C** — GM-advisory toggle | 2026-12-14 | Code-side dispatch authorized; census wrathOfTheSeaActive idiom first; default-off = byte-identical |
| 2 | Deep Gnome / Magic Stone | **B** — remove the option | 2026-12-14 | Owner-sanctioned DATA edit (2024 races.json); cold-disk dangling-ref census first |
| 3 | draconicFlightService fiction | **B** — delete dead entries | 2026-12-14 | Code-side; re-verify zero-caller census; inline seam legs stay; re-document |
| 4 | BI-offense hit ownership | **B** — popup-owns-hit | 2026-12-14 | Code-side; shape-fix :167 + dead-code pipeline step :13; zero player-facing change; BI freeze DISCHARGED |
| 5 | 'hour'→'1_hour' badge token | **A** — replace | 2026-12-14 | Code-side; flip bard pin :208; re-run 0-hit census |
| 6 | Cosmic Omen min-1 | **A** — data fix | 2026-12-14 | Owner-sanctioned DATA edit (one token, 2024 classes.json:4421) |
| 7 | healer_kit token | **A** — target max-Hit-Dice addend + benefit 1 in scope | 2026-12-14 | Owner answer verbatim + dispatch directives in section; census-first (Hit Dice data availability → STOP-REPORT if absent); separate-subagent split allowed; 5e-side only; per-creature rest latch per benefit-2 text |
| 8 | Crusher push rider | **A** — data-side effects array | 2026-12-14 | Owner-sanctioned DATA edit (2024 feats.json); census working push-feat shape; synthesizer stays narrow |
| 9 | Sonic Boom area token | **A** — restore clause | 2026-12-14 | Owner-sanctioned DATA edit + MA-0174 re-pin same change; recover original from c8e8ee73c diff; adult-blue UNCHANGED (ruled A, not C) |
| 10 | Savant lane keep/remove | **A** — remove the lane | 2026-12-14 | Code-side; PRECISE BOUNDARY: free-CAST lane only; KEEP rules-backed copy producer SavantHandler.js:13; don't regress #72 facet-b / #73 rows |
| 11 | Replace-lane canon | **A** — status quo, CONFIRMED | 2026-12-14 | Owner: "11: AA" recorded verbatim + flagged, then explicitly confirmed "Item 11: A" — flag resolved; #103 verdict stands; zero work; DISCHARGED |
| 12 | Copy-normalization bundle | **ADD the three delete banners**; copy normalization SKIPPED | 2026-12-14 | Owner follow-up ("Item 12: Add the three silent delete banners") supersedes the truncated quote: add Factions/Settlements/NPCs delete-failure banners (banner panels' idiom; NO console additions; owner-approved UX change); copy + verbatim pins untouched |
| 13 | Restore-side + shared-pool silence | **A** — status quo, RE-CONFIRMED | 2026-12-14 | Owner re-confirmed "Item 13: A"; DISCHARGED (both observations closed) |

---

## Remaining fix work — dispatch queue (for the next session)

**Authorized now (one subagent at a time, scoped verification per lane, full sweep in background every
~5 fixes gating the next dispatch):**
1. Item 5 (badge token) — smallest code dispatch; good first lane.
2. Item 3 (draconic dead entries).
3. Item 10 (Savant lane removal — precise boundary; re-run the spellPreparationService family).
4. Item 4 (BI popup-owns-hit — BI freeze discharged; census other reader consumers first).
5. Item 1 (GM magic-weapon toggle — largest build; census the wrathOfTheSeaActive idiom first).
6. Data-side owner-approved edits (quote each ruling verbatim in its dispatch prompt): items 2, 6, 8,
   9 — each with its cold-disk census directive; item 9 carries the MA-0174 re-pin obligation.
7. Item 7 — RULED (A: 1d6 + 4 + target max Hit Dice; benefit 1 stabilize+1HP IN SCOPE; census-first on
   Hit Dice data availability; may split into separate subagent fixes per the owner's sanction —
   directives in its section). Queue after item 1, or run its two facets as their own dispatches.
8. Item 12 (ADD the three delete banners — Factions/Settlements/NPCs; owner-approved UX change; small
   + independent — may slot anywhere in the order; directives in its section).

**Dispatch log (resume-session 5, 2026-12-14; per-item stamps authoritative in test-maintain-bugs.md):**
- fixpass#104 — item 5: **FIXED** (badge token 'hour'→'1_hour'; 0-hit/9-occurrence census exact; bard pin
  flipped strongest form; scoped 95 tests green + eslint clean). Next per order: item 3.
- fixpass#105 — item 3: **FIXED** (both twins' dead expired/incapacitated legs + END_LOG_TEXT tables +
  reason-param façade deleted; retracted path byte-identical; headers re-documented retract-only; all
  insurance lanes passed unmodified; 8 files/40 tests + eslint green). Next per order: item 10.
- fixpass#106 — item 10: **FIXED** (free-cast machinery removed; selection key + SavantHandler producer +
  disk-backed always-prepared consumer KEPT per the boundary resolution — census-confirmed; facet-b vehicle
  → Natural Recovery, production threading byte-identical; 25 files/242 tests green). Next per order: item 1.
- fixpass#107 — item 1: **FIXED** (GM-advisory `magicalWeaponAttacks` toggle mirroring the wrath idiom;
  5e-only faithful suppression via holder-`rules` provenance — envelopes indistinguishable, provenance is;
  per-character flag, persistent-until-GM-removes lifecycle, default-off byte-identical; new 17-face
  regression coverage; 40 files/355 tests green). Sweep #17 launched in background after this 4th fix
  (gating the next dispatch). Next per order: item 7 benefit-2 (healer_kit formula + per-creature latch).
- **SWEEP #17 GREEN** (after 4 fixes: #104-#107 + item-4 triage): lint 0 warnings; 3921 files /
  36,544 tests / 0 failures; 162.26s — verified baseline (the +2 files/+13 tests vs #16 are exactly the
  two new CLA-023 lanes). Next dispatch unblocked: fixpass#108 (item 7 benefit-2).
- fixpass#108 — item 7 benefit-2: **FIXED** (healer_kit token = target max-Hit-Dice addend via a contained
  optional extraTokens binding; Hit-Dice data census PASSED — monsters.json hit_dice + monsterIndex lane,
  PC=level per PHB; per-creature latch within the Prayer-of-Healing idiom, both rest seams; info lane +
  2024 lane + disk untouched; 16 new tests + 1 retargeted; all scoped families green). Next per order:
  item 7 benefit-1 (#109, stabilize +1 HP), then data-side items 2/6/8/9.
- fixpass#109 — item 7 benefit-1: **STOP-REPORTED (ZERO edits, census branch (b))** — NO kit-stabilize
  lane exists for benefit 1 to ride (full census table in the test-maintain-bugs.md item-7 stamp): every
  stabilize write is self-attributed death saves / Spare the Dying (different feature) / feature-GM resets;
  no Medicine lane; zero stabilize automation rows on disk; a fix = lane construction (new disk row =
  data authoring) beyond handler-side authority. **NEW OWNER-ADJUDICATION ITEM:** options recorded —
  (i) build a kit-stabilize automation lane (new disk row needs a data-authority ruling on shape),
  (ii) GM-advisory toggle mirroring the item-1 magicalWeaponAttacks idiom, (iii) status quo (benefit 1
  documented as unmodeled). Item 7 CLOSES as benefit-2 FIXED + benefit-1 pending-owner. Next per order:
  data-side item 2 (fixpass#110).
- fixpass#110 — item 2: **FIXED** (Deep Gnome option struck in BOTH manifestations — description `<tr>` +
  automation.options; campaign-persistence census ZERO; Forest/Rock byte-intact proven vs git HEAD;
  spellValidation + gnomishLineage pins flipped; 8 files/156 tests green). Code-side residue REPORTED
  (handler hardcoded list + 2024.js Darkvision branch — now unreachable; follow-on purge candidate for
  the owner). Next: data-side item 6 (fixpass#111).
- fixpass#111 — item 6: **FIXED** (one-token data edit — :4421 "WIS modifier" → "WIS modifier_min_1";
  mechanism trace proves the min-1 clamp resolves upstream (evaluateAutoExpression :265-268 + CLA-229
  re-bake); campaign-persistence ZERO → no migration; 3 test files updated, 6 files/98 tests green).
  Follow-ons reported: trackedResources.js:643 stale comment cite; Moonlight Step row-vs-code 1-floor
  divergence (owner/data-lane question). Next: data-side item 8 (fixpass#112).
- fixpass#112 — item 8: **FIXED** (effects array authored on the Crusher Push row matching the Charge
  Attack push shape exactly; live-row end-to-end pin proven revert-sensitive; tree-wide bare-push census
  found NO additional candidates; zero code changes; 29 files/431 tests green core+data lanes). Next:
  data-side item 9 (fixpass#113) — sweep #18 becomes due after it (5 fixes since #17).
- fixpass#113 — item 9: **FIXED** (area clause restored at :3502 — **drafted at 10-foot-radius** per
  book + repo-canonical evidence with an OWNER-VETO flag; MA-0174 re-pinned to the picker face; 2 lanes
  flipped; 9 files/163 tests green; adult-blue unchanged per ruling). **TWO CORRECTIONS RECORDED in the
  test-maintain-bugs.md item-9 stamp: (1) the stripping commit is 904314a00, NOT c8e8ee73c (which never
  touched this row); (2) this package's "20-foot-radius sphere (2024 PHB)" parenthetical is factually
  WRONG — 2024 Shatter = 10-foot-radius sphere (PHB p.316/SRD 5.2.1, 5 web sources; the repo's own
  2024/spells.json:11564 authors "10-foot-radius"; the owner's prior authoring + the stripped token were
  both 10-ft; likely conflated with Adult Bronze Thunderclap). Owner: a 20-ft house-rule buff, if truly
  wanted, is a one-token follow-up.** Sweep #18 launched in background (5 fixes since #17: #108/#110/
  #111/#112/#113). Next after sweep: item 12 (the three delete banners — last ruling-authorized dispatch).
- **SWEEP #18 GREEN** (after fixes #108/#110/#111/#112/#113): lint 0 warnings; 3924 files /
  36,564 tests / 0 failures; 159.45s — verified baseline (+3 files/+20 tests vs #17 = exactly the
  healerKit + restRules-latch + crusher.liveData lanes). Item 12 (fixpass#114) unblocked.
- fixpass#114 — item 12: **FIXED** (three delete banners added — Factions/Settlements/NPCs, save-idiom
  single-arg showError, plainDeleteError rides as-is, ZERO console additions, exact-copy pins flipped
  ×5 rigs, 302 scoped tests green).

## 🏁 RULING-AUTHORIZED QUEUE COMPLETE (2026-12-14, session 5)

All 13 gated items are now resolved or adjudicated-pending: items 1/2/3/4/5/6/8/9/10/12 LANDED
(fixpass#104–#114 + the item-4 triage ALREADY-FIXED); item 7 = benefit-2 FIXED + benefit-1
STOP-REPORTED (owner adjudication pending: kit-stabilize options i/ii/iii — see the item-7 stamp);
items 11/13 = no-action/discharged (owner-confirmed). **TIER PHASES NOW BEGIN** per the recorded
go-ahead ("Proceed per recorded rulings"): 🗑 (blanket-approved; phase triage stamped in
test-maintain-backlog.md 🗑 section — 5 entries ALREADY-DELETED via orchestrator existence triage,
~44 live items dispatch per-item in list order + the gating-package named additions) → ⚠ Cat1 FIX ALL
→ ⚠ Cat2 FIX per no-fallback → ⚠ Cat5 FIX ALL minus the two coverage-gap items → 📌 fix-all →
residuals (live code-side). Session-5 tally so far: 10 FIXED + 1 ALREADY-FIXED (triage) + 1
STOP-REPORTED (owner adjudication pending) + sweeps #17/#18 GREEN. ALL work remains UNCOMMITTED.
- **SWEEP #19 GREEN** (after 🗑 fixes #115–#119): lint 0 warnings; 3924 files / 36,556 tests / 0 failures; 173.74s — verified baseline (−8 tests vs #18 = the retired dead-export pins from #117/#118/#119). 🗑 phase continues: next fixpass#120 (applyTelekineticLeap).
- **SWEEP #20 GREEN** (after 🗑 fixes #120–#125): lint 0 warnings; 3922 files / 36,524 tests / 0 failures; 160.21s — verified baseline (−2 files = arcaneWardRestore + arcaneWardBonusActionRestore deleted in #122; −32 tests = the retired dead-export pins from #120/#121/#122/#124/#125). 🗑 phase continues: fixpass#126 (portent trio) dispatched.
- **SWEEP #21 GREEN** (after 🗑 fixes #126/#127/#129/#130/#133): lint 0 warnings; 3921 files / 36,480 tests / 0 failures; 162.51s — verified baseline (−1 file = saveAttackHandler.exhausted.test.js deleted in #130; −44 tests = the retired orphan pins from #126 portent trio / #129 applyFastHands / #130 isExhausted / #133 isCompelledDuelActive). 🗑 phase continues: fixpass#134 (commandHalt) dispatched.

## 🏁 SESSION 5 END STATE (2026-12-14, owner-directed stop — dispatch-only orchestrator)

- **RULING-AUTHORIZED QUEUE: COMPLETE (13/13 resolved).** Items 1/2/3/5/6/8/9/10/12 = FIXED (fixpass#104–#114); item 4 = ALREADY-FIXED (triage — ruling-B shape landed via the 2026-11-18 owner decision 1a308c928); item 7 = benefit-2 FIXED (#108) + benefit-1 STOP-REPORTED (#109 — OWNER ADJUDICATION PENDING: options i/ii/iii in the test-maintain-bugs.md item-7 stamp); items 11/13 = no-action (owner-confirmed). Item 9 carries the radius correction + owner-veto flag (10-ft drafted per book + repo-canonical evidence; the package's "20-ft (2024 PHB)" gloss is disproven).
- **🗑 TIER PHASE: MID-PROGRESS** — fixpass#115–#143 (29 dispatches): 24 deletions/demotions landed + 5 stale STOP-REPORTs + triage consumptions; full inventory + resume points in bug-fix-handoff-notes.md SESSION 5 HANDOFF.
- **SWEEPS #17–#21 ALL GREEN.** Last verified baseline: **SWEEP #21** (3921 files / 36,480 tests / 0 failures; lint 0 warnings). **9 fixes (#134–#143) landed after it → SWEEP #22 OVERDUE — next session's first action.**
- **Owner adjudications pending (collected):** item-7 benefit-1 kit-stabilize lane (i/ii/iii); #139 summonCreatureFromObject demotion (#1985 lane surgery); item-9 radius veto flag; report-only observations in the session stamps (CLA-023 prose family, Fiendish Resilience provenance, Moonlight Step floor, client-unreachable server legs).
- **ALL work remains UNCOMMITTED** (no commit authority; git read-only).
- triage (no dispatch spent) — item 4: **ALREADY-FIXED** (ruling B's popup-owns-hit shape landed wholesale
  via the 2026-11-18 owner decision 1a308c928: rider step deleted, biPrompt modal lane deleted, 24-step
  pipeline census has zero BI steps, both reader consumers pass objects, popup lane
  CharSheet.handlers.js:212 is the sole spend+damage owner; evidence stamped in test-maintain-bugs.md).
  Next per order after item 3: item 10.

**No action:** items 11 (status quo — owner CONFIRMED "Item 11: A"; flag resolved), 13 (discharged —
owner re-confirmed "Item 13: A").

**Then the tier phases** (go-ahead recorded 2026-12-14): 🗑 (blanket-approved; zero-consumer
re-verification per deletion; list = backlog 🗑 section + healingName candidate + getHighestMajorLevel
dead export + #87's usePlayerDragging handlePointerLeave dead export + #89's 3 dead druid exports +
warMagic 🗑 dead-auto-hit-branch + #85's 🗑 :213 unreachable string fallback) → ⚠ Cat1 FIX ALL
(unlogged-refusals ×10+, injection-audit ×3, abilities-ARRAY ×3, ||-chain ×4, EA residual ×3,
regenerateHandler lane-verification, ArcaneWard dead UI, tempHpBuffHandler wiring, seededCampaign PUT,
maps.js:1614 + map-lane fallback sweep, case-strict triage list, + #84's ⚠ logFeatureRefusal facet) →
⚠ Cat2 FIX per no-fallback (NaN-GATE family ×4 + ~20 census, useCustomHandlers twins, postCastHeal/
massHeal healer-frame, checklistProgress, travel-hook {q,r} fixtures, + #71's bare-.bonus siblings:
rules-armorClass ~15 sites, attackCalc ×2, execution/index.js:249-267) → ⚠ Cat5 FIX ALL minus the two
coverage-gap items → 📌 fix-all (backlog + session stamps: stale comments/cites, #84's 📌 dead
trailing fallbacks, #92's display-only faces + attackRollPostDamage.js:232 double-count smell, #95's
stale-header items, etc.) → residuals (fix live code-side ones). Read
`.opencode/plans/test-maintain-backlog.md` SECTION-BY-SECTION — never wholesale.

**Final-tally obligations (carried):** fixed / skipped-by-choice / already-fixed + the gated-ruling
outcomes + the reminder that ALL work is uncommitted. (The item-12 UX question is RESOLVED — ruled:
add the three delete banners; it is now in the dispatch queue.)
