# Magic-item bonus consumer BUILD plan — #19 BUILD wave (STOP+REPORT, dispatch #920)

**Status: STOP+REPORT — zero code changes.** All three zero-consumer families hit
structural blockers; each needs an owner ruling before an honest consumer can exist.
Dispatched 2026-12-21 to the #920 leaf executor; rules-verified + traced at current
bytes. Evidence below is quotable RAW; the trace is file:line exact.

## 1. Gap re-verification (current bytes — CONFIRMED zero-consumer)

Only ONE runtime reader of `item.bonuses.*` exists in the entire codebase:

- `src/services/rules/rules-magicItems.js:79` — `item.bonuses?.saving_throw_bonus`
  (the `applyMagicItemSaveBonuses` precedent, called from `rules.js:545`).

Zero readers anywhere (src/ + server/) for:

| Family | Rows in `public/data/magic-items.json` | Nearest same-name concept (NOT a consumer) |
|---|---|---|
| `bonuses.ability_score_increase` `{ability, amount, maximum}` | 24 | FEATS family `feat.ability_score_increase.max_value` — read by `src/config/utils.js:49` (wizard ability-cap validation). Different parent, different shape. NAME-COLLISION HAZARD for any future consumer. |
| `bonuses.proficiency_bonus` (number) | 1 (Ioun Stone of Mastery) | Expression token `'proficiency_bonus'` resolved via `playerStats.proficiency` (automation `uses_expression`, damage expressions); class per-level proficiency tables; monster action fields. None read the item key. |
| `bonuses.strength_check_bonus` (number) | 2 (Ring of the Ram, Rod of Lordly Might) | Nothing. |

Also confirmed (not this dispatch's scope, reported): `spell_attack_bonus` /
`spell_save_dc_bonus` — the #919 DATA wave's OWN fields — are documented zero-consumer
by the audit test itself (`src/services/rules/magicItemsRawBonusAudit.test.js:23`:
"read by NO…"). `MonsterCardHelpers.js:646` reads `action.spell_attack_bonus`, but
that is the monster-action concept, not the magic-item key. Its consumer needs the
cast-lane hook = #19 structural item (5).

## 2. Trace (the lanes a consumer would integrate with)

PlayerStats trunk (`src/services/rules/rules.js`, `getPlayerStats`):

- `:437` `playerStats.proficiency = Math.floor((playerSummary.level - 1) / 4 + 2);`
- `:446` `playerStats.inventory.magicItems = getMagicItems(allMagicItems, ...)` —
  the resolved catalog-item list (rules-magicItems.js `getMagicItems`).
- `:540` `playerStats.abilities = await rules.getAbilities(...)` — abilityCalc.js (5e)
  / abilityCalc2024.js. Per ability row: `totalScore = min(base + featIncrease +
  backgroundIncrease + miscIncrease (+racial), 20)` (Barbarian/Monk 19+ exceptions to
  24/25); `bonus = floor((totalScore - 10) / 2)`; `save = proficient ? bonus +
  proficiency : bonus` (proficiency = the SAME inline level ladder, abilityCalc.js:9 /
  abilityCalc2024.js:8); `skills[].bonus` derived the same way.
- `:545` `applyMagicItemSaveBonuses(playerStats)` — THE PRECEDENT: post-getAbilities
  fold of `bonuses.saving_throw_bonus` into every `ability.save`; one shared consumer,
  no ruleset gate, reads the same resolved `inventory.magicItems`.
- `:552` `getHitPoints` reads the CON `bonus` from the computed abilities.
- `:558-559` spellAbilities / attacks computed after.

## 3. Family 1 — `ability_score_increase` (24 rows): HARD DATA-SHAPE BLOCKER

### 3a. RAW semantics per row (verified; SET vs INCREASE differ per item)

**SET family — "score IS X, no effect if already ≥ X" (SRD 5.1 verbatim for the first
three; 2024 SRD identical):**

| Item | RAW | Data row | Match? |
|---|---|---|---|
| Amulet of Health | "Your Constitution score is 19 … no effect … if your Constitution is already 19 or higher" | `{ability:"Constitution", amount:19, maximum:20}` | SET 19 ✓ semantics; `maximum:20` meaningless for a SET |
| Gauntlets of Ogre Power | "Your Strength score is 19 …" | `{Strength, 19, 20}` | same |
| Headband of Intellect | "Your Intelligence score is 19 …" | `{Intelligence, 19, 20}` | same |
| Hand of Vecna | "Your Strength becomes 20 unless it is already 20 or higher" (data description) | `{Strength, 20, 20}` | SET 20 |
| Thunderous Greatclub | "your Strength is 20 unless your Strength is already equal to or greater than that score" (data description) | `{Strength, 20}` (NO maximum) | SET 20 — misfiled under an INCREASE-named field with amount=20 (an INCREASE read would grant +20!) |
| Belt of Giant Strength | "your Strength changes to a score granted by the belt … no effect if your Strength … is equal to or greater than the belt's score"; table Hill 21 / Frost-Stone 23 / Fire 25 / Cloud 27 / Storm 29 (EDITION-NEUTRAL — verified 2014+2024 SRD) | `{Strength, amount:"varies by belt type", maximum:29}` | **UNRESOLVABLE** — variant table exists only in prose; single row, non-numeric amount |
| Potion of Giant Strength | same table; "your Strength score changes for 1 hour" | `{Strength, amount:"varies by potion type", maximum:29}` | **UNRESOLVABLE** + 1-hour duration (no item-duration lane exists) |

**INCREASE family — "score +2, capped" (SRD 5.1 ≡ 5.2 for the Ioun stones):**

| Item | RAW | Data row | Match? |
|---|---|---|---|
| Ioun Stones ×6 (Agility/Fortitude/Insight/Intellect/Leadership/Strength) | "Your [DEX/CON/WIS/INT/CHA/STR] score increases by 2, to a maximum of 20, while this … orbits your head" (SRD 5.1+5.2 verbatim) | `{ability, 2, 20}` ×6 | ✓ |
| Belt of Dwarvenkind | "Your Constitution increases by 2, to a maximum of 20" (data description) | `{Constitution, 2, 20}` | ✓ |
| Axe of the Dwarvish Lords | "Your Constitution increases by 2, to a maximum of 20" (data description, "Fortitude of Stone") | `{Constitution, 2, 20}` | ✓ |
| Book of Exalted Deeds | "your Wisdom increases by 2, to a maximum of 24" (data description, "Divine Wisdom") | `{Wisdom, 2, 24}` | ✓ |
| Manual of Bodily Health / Quickness of Action / Gainful Exercise; Tome of Clear Thought / Leadership and Influence / Understanding | **EDITION-SPLIT:** 2014 SRD: "increases by 2, **as does your maximum for that score**" (cap → 22, per Crawford/Rules-expat consensus); 2024 SRD: "increases by 2, **to a maximum of 30**" | descriptions are the 2014 text; `maximum` present ONLY on Gainful Exercise (30 — the 2024 cap); the other five have NO maximum field | **DATA-AUTHORITY MESS** — inconsistent across siblings AND across editions; a shared file cannot hold two edition-specific caps without a shape decision |
| Book of Vile Darkness | "One ability score **of your choice** increases by 2, to a maximum of 24. **Another** ability score **of your choice** decreases by 2, to a minimum of 3" (data description, "Adjusted Ability Scores") | `{ability:"varies", 2, 24}` | **UNRESOLVABLE** — player choice + paired −2 side not expressed; not a passive grant |
| Deck of Many Things | "Balance" card: "You **can** increase one of your ability scores by 2, to a maximum of 22, **provided you also decrease another** by 2 … Alternatively, you can choose not to adjust … no effect" (data description) | `{ability:"varies", 2, 22}` | **UNRESOLVABLE** — optional, choice, paired; a card effect, not a passive item bonus |

### 3b. Why no consumer can be built honestly on this data shape

1. **One field name, two RAW operations, no discriminator.** The same
   `ability_score_increase {ability, amount, maximum}` shape covers SET items
   (amount 19/20 = the score they SET to) and INCREASE items (amount 2 = the delta).
   There is no `mode`/`set`/`operation` field.
2. **No unified numeric reading satisfies RAW (proven):**
   - INCREASE reading `min(current + amount, maximum)`: Amulet → CON 20 (RAW: 19) ✗;
     Gauntlets → STR 20 ✗; Headband → INT 20 ✗; Thunderous (no maximum) → STR+20 ✗.
     A consumer built on the field NAME alone would ship LIVE FALSE GRANTS on the
     headline items the digest named.
   - SET reading `max(current, amount)`: nullifies ALL 17 INCREASE rows ✗
     (Ioun Stone of Agility on DEX 15 → 15, RAW: 17).
3. **Three rows are unresolvable from data alone** (Belt/Potion `amount:"varies by
   … type"`; BoVD/Deck `ability:"varies"`), and the `maximum` field's meaning is
   inconsistent (Amulet 20 = meaningless; Belt 29 = variant max; Manuals missing vs
   Gainful Exercise 30).
4. Any mode-guessing consumer (name list, amount threshold) is inference — forbidden
   by the constitution (data is authority; one canonical shape per concept; no
   legacy-tolerance branches). A subset-only INCREASE consumer misapplies to the SET
   rows sitting in the same field. The family is zero-consumer FOR A STRUCTURAL
   REASON: the data shape predates any ruling on what it means.

### 3c. Owner rulings needed (blocking)

- **R1a — family split:** `ability_score_set {ability, score}` (Amulet/Gauntlets/
  Headband/Hand of Vecna/Thunderous Greatclub) vs `ability_score_increase
  {ability, amount, maximum}` (the +2 family). [Or a `mode` discriminator — same
  ruling either way.]
- **R1b — Belt/Potion of Giant Strength:** explode into variant rows
  ("Belt of Giant Strength (hill)" … `ability_score_set {Strength, 21}`) vs a
  structured `variants` table on one row. Potion additionally carries a 1-hour
  duration — rule whether potions ride item consumers at all (no item-duration lane).
- **R1c — Manuals/Tomes cap:** 2014 "maximum rises to 22" vs 2024 "to a maximum of
  30" vs one ruling for both editions (the file is shared; `is2024()` exists in the
  lane if per-ruleset caps are ruled acceptable). Normalize the six `maximum` fields
  to the ruling (currently only Gainful Exercise carries one).
- **R1d — BoVD / Deck of Many Things:** rule them OUT of the passive family
  (choice/optional/paired effects need a choice-prompt lane — separate feature) or
  rule the shape that expresses them.

### 3d. Post-ruling build plan (file-level, minimal, precedent-consistent)

1. `public/data/magic-items.json` — cold-disk migration per R1a-R1d (owner-gated).
2. `src/services/rules/rules-magicItems.js` — new `applyMagicItemAbilityScoreBonuses(playerStats)`,
   the twin of `applyMagicItemSaveBonuses` (:75): same guard idiom (null inventory →
   return; non-numeric → `console.error` + skip, no silent fallback), reads the same
   resolved `playerStats.inventory.magicItems`.
   - SET: `totalScore = max(totalScore, score)`. INCREASE:
     `totalScore = min(totalScore + amount, maximum)`; the row `maximum` overrides
     the lane's hard 20 cap ONLY where declared (Belt 29, Manual 30/22).
   - Re-derive EXACTLY as abilityCalc does: `bonus = floor((totalScore-10)/2)`;
     `save = proficient ? bonus + proficiency : bonus` (same inline level-ladder
     proficiency the lane uses); `skills[].bonus` likewise.
3. `src/services/rules/rules.js` — call it between `:540` (getAbilities) and `:545`
   (applyMagicItemSaveBonuses): the ability-score fold re-derives `save` from scratch,
   then the save-bonus fold stacks on top (order matters); `getHitPoints` at `:552`
   reads the CON bonus, so an Amulet-of-Health CON fold flows into HP automatically
   (RAW-correct).
4. Tests (`rules-magicItems` consumer tests, strongest form): SET — Amulet CON 18→19,
   CON 20 stays 20 (no-effect clause); INCREASE — Ioun Stone DEX 15→17; cap clamp at
   the row maximum (DEX 19 + Ioun → 20, not 21); HP flow-through for a CON item;
   save-bonus fold stacks without clobber (Cloak of Protection + Amulet of Health
   together); refusal leg for a malformed row (loud console.error, zero writes).

## 4. Family 2 — `proficiency_bonus` (Ioun Stone of Mastery): BLOCKED by dual proficiency representation

### 4a. RAW (verified — clean, EDITION-NEUTRAL)

SRD 5.1 AND 5.2, verbatim identical: "Mastery. Your proficiency bonus increases by 1
while this pale green prism orbits your head." Data row `{proficiency_bonus: 1}`,
description matches RAW verbatim, `requiresAttunement: true` ✓. The DATA is honest;
the blocker is lane architecture.

### 4b. The blocker — the app has TWO proficiency representations

- **`playerStats.proficiency` readers (~40 sites):** automation `uses_expression`
  resolver (`automationInfoBuilder/temp.js:2`), `buffHandler.js:562/:760/:1000`,
  save prompts (`savePrompt.js:45/:52`), healing handlers, auras, rest rules,
  spell-DC fallbacks (`8 + playerStats.proficiency`), etc. — ALL would see a fold.
- **Inline `Math.floor((level-1)/4 + 2)` recomputers — would NOT see a fold:**
  - `abilityCalc.js:9` + `abilityCalc2024.js:8` — ability SAVES + skill bonuses
  - `attackCalc.js:559` + `attackCalc2024.js:655` — weapon attack toHit (verified:
    `getAttacks` builds the attack ctx from the inline value)
  - `spellCastService/execution/helpers.js:208` — spellcasting (**the fenced cast
    lane — #19 structural item (5) territory**)
  - `CharAbilities.jsx:213/:229/:244/:379`, `useCharActionsBaseActions.js:30/:143`,
    `SpellDetailPopup.jsx:584` — sheet display + manual rolls
  - `ai/actorStats.js:66`

A fold of `bonuses.proficiency_bonus` into `playerStats.proficiency` (after rules.js:446)
would be visible to the ~40 readers and INVISIBLE to the inline lanes → the stone would
raise saves/skills/automation but NOT weapon attacks, NOT spell DCs, NOT the sheet's
own roll buttons — a live half-grant / visible inconsistency. RAW says the proficiency
bonus increases EVERYWHERE it is used.

### 4c. What an honest build requires (feature-sized, owner-gated)

- **R2 — proficiency-lane unification:** migrate ALL inline recomputers to read
  `playerStats.proficiency` (12+ sites across abilityCalc ×2, attackCalc ×2,
  spellCastService helpers.js, CharAbilities.jsx ×4, useCharActionsBaseActions.js,
  SpellDetailPopup.jsx, actorStats.js), THEN fold the item bonus at the trunk.
  `spellCastService/execution/helpers.js:208` sits in the cast lane that #19 item (5)
  fences (computeSpellStats recompute bypass) — the unification COUPLES to that
  structural item and cannot land inside this dispatch's edit fence.
- Until R2 lands, the Ioun Stone of Mastery stays zero-consumer (report, don't
  half-apply).

## 5. Family 3 — `strength_check_bonus` (2 rows): BLOCKED — action-conditional, not passives

### 5a. RAW (verified)

- **Ring of the Ram** (2024 SRD verbatim; data description matches): "you can expend
  1 to 3 of the ring's charges as a Magic action to try to break a nonmagical object…
  **The ring makes a Strength check with a +5 bonus for each charge you spend.**"
  → (a) the RING makes the check, not the wearer; (b) per-charge scaling
  (+5/+10/+15); (c) scoped to the break-object action only; (d) 3-charge economy
  (regains 1d3/dawn) — no charge lane exists for items in the app.
- **Rod of Lordly Might** (data description, Button 5): "The rod transforms into a
  handheld battering ram and grants its user a **+10 bonus to Strength (Athletics)
  checks made to break through doors, barricades, and other barriers**." → gated on
  one of SIX mutually exclusive button modes (the app models no weapon-mode state at
  all), Athletics-skill-scoped, break-scoped.

### 5b. Why the flat idiom is wrong here

A fold into any "strength check bonus" stat would inflate EVERY Strength check
(grapples, escapes, forced doors, Athletics everything) — a live false grant on both
items. An honest consumer = an item-ACTION lane (charge state + button-mode state +
dedicated roll actions) = feature-sized, outside the magic-item-bonus consumer idiom.
Zero-consumer for a structural reason. **R3 — rule whether item-action lanes are a
tracked build; do not fold these rows.**

## 6. Follow-ons (report, don't touch)

1. `spell_attack_bonus` / `spell_save_dc_bonus` (#919 DATA wave's own fields) are
   documented zero-consumer by `magicItemsRawBonusAudit.test.js:23` — the BUILD half
   of #919 is also incomplete; its consumer needs the cast-lane hook (#19 item 5).
2. Manual/Tome data-authority: descriptions are 2014 text; 2024 RAW is "to a maximum
   of 30" for all six; `maximum` field exists only on Gainful Exercise (R1c).
3. Field-name collision: FEATS `ability_score_increase.max_value`
   (`src/config/utils.js:49`) — future consumers must read ONLY
   `item.bonuses.ability_score_increase`.
4. Thunderous Greatclub row is a SET item misfiled under the INCREASE-named field
   with `amount: 20` (R1a evidence).
5. Belt/Potion variant tables (Hill 21 / Frost-Stone 23 / Fire 25 / Cloud 27 /
   Storm 29 — edition-neutral, verified) exist only in prose; Potion carries a 1-hour
   duration with no item-duration lane (R1b).

## 7. Verification state

Zero files changed → `npx vitest` / `npx eslint` not applicable (no affected files).
All evidence above is at current bytes (grep/read verified 2026-12-21).
