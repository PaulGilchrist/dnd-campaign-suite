# fixpass #1207 — S182 MA-0013 Counterspell check-boundary adjudication census

**Queue line:** S182 — MA-0013 Counterspell-boundary adjudication census [#1203 follow-on ①]
(census-first): MA-0013's check boundary ["<3 auto / ≥3 check"] disagrees with SRD 5.1
["3rd level or lower fails; 4th+ checks" — the app checks one level early]; a prior CLA-322
adjudication exists [content unknown at filing]. Read CLA-322's record: if it adjudicated the
boundary WITH book reasoning → close-as-record; if it did NOT → the book governs → boundary fix
per SRD unless behaviorally ambiguous → owner.

## VERDICT: FIX — CLA-322 did NOT adjudicate the boundary; the book governs; boundary fixed.

CLA-322 is a **PC-lane Spell Breaker feature audit** (2026-09-06) that never touched
`MonsterCardHelpers.js`; the monster lane (MA-0013, 2026-09-13) landed a week later and borrowed
only CLA-322's **check arithmetic** (DC 10+level, single ability mod, no PB — the "dispel shape"),
not its level boundary. CLA-322's own incidental Counterspell note cites the **correct book
boundary** ("auto-counter ≤lv3 / ability check ≥lv4") — the monster lane's `<3/≥3` split
contradicts CLA-322's quote, the SRD, AND the app's own 5e data row. No behavioral ambiguity
(the mod face from #1203 is orthogonal to the level boundary; the PC-lane CON-save precedent is a
different lane). Fix applied: `level < 3` → `level <= 3` + comment/message/pin migration.

---

## 1. The CLA-322 adjudication record — quote + analysis

**Record location:** the adjudication file `.opencode/plans/bug-CLA-322-spell-breaker.md` was
DELETED by the fix commit itself; recovered verbatim via
`git show 53cf1973a^:.opencode/plans/bug-CLA-322-spell-breaker.md` (read-only).
Commit: `53cf1973a` — "fix(CLA-322): Spell Breaker: dispel ability check never resolves, PB
double-counted, dispel refund unreachable" (2026-09-06).

**CLA-322's scope (feature row):** "Always have Counterspell + Dispel Magic prepared; Dispel
Magic cast as BONUS action with +Proficiency Bonus added to the ability check; when casting
either spell with a spell slot, the slot is NOT expended if the spell fails to stop a spell."
— the 2024 Abjurer lv10 Spell Breaker feature. Its three adjudicated clauses: (1) auto-prepare
PASS, (2) bonus-action + PB on the **dispel** check FAIL→fixed, (3) slot refund MIXED.

**CLA-322's ONLY Counterspell-boundary text (exact quote, "Canonical vs row" section):**

> "Canonical Counterspell 2024 app data models it as attacker CON save (no save in printed RAW;
> **auto-counter ≤lv3 / ability check ≥lv4**) — app-specific model accepted by precedent; row
> stays silent on mechanism."

**Analysis — three independent reasons CLA-322 did not adjudicate THIS boundary:**

1. **Different lane, different file.** CLA-322's commit touches `counterSpellHandler.js` (the
   PC-lane Counterspell CON-save handler), the dispel-magic helpers, and the spell UI —
   `git show 53cf1973a --stat` confirms **MonsterCardHelpers.js is not in the commit**. The
   MA-0013 monster lane was introduced a week later by `74e4892e3` (2026-09-13, "fix(MA-0013):
   Aberrant Cultist Counterspell (2/Day) inert — gated reaction row, spell-origin trigger, RAW
   check vs 10+level, uses tracked"). CLA-322 could not have adjudicated a boundary in a lane
   that did not exist yet.
2. **The quoted boundary is the BOOK's, not the app's.** CLA-322's parenthetical cites
   "auto-counter ≤lv3 / ability check ≥lv4" — the SRD-correct split. What the app's monster lane
   implemented (`<3 auto / ≥3 check`) matches NEITHER CLA-322's quote NOR the book. The
   "app-specific model accepted by precedent" clause is about the **PC-lane CON-save mechanism**
   (a different model entirely — saves, not checks) in the 2024 data row; it is not a ruling on
   the monster lane's level boundary, and the monster lane's ability-check model is the book
   model, not the app-specific one.
3. **The "CLA-322 dispel shape" references in the monster lane are arithmetic, not boundary.**
   `MonsterCardHelpers.js` cites CLA-322 at three spots (registry comment, `resolveCounterspellCheck`
   comment, resolver comment) — all for the **check arithmetic** borrowed from CLA-322's dispel
   fix: DC 10 + spell level, single ability modifier, never PB stacked. The level split was the
   MA-0013 author's own choice and was never CLA-322's subject.

**Conclusion:** the close-as-record branch does not apply. Book governs → FIX.

## 2. SRD cites (multi-source boundary verification)

SRD 5.1, Counterspell (identical text across all sources):

> "You attempt to interrupt a creature in the process of casting a spell. If the creature is
> casting a spell of **3rd level or lower, its spell fails and has no effect**. If it is casting
> a spell of **4th level or higher, make an ability check using your spellcasting ability. The
> DC equals 10 + the spell's level.** On a success, the creature's spell fails and has no effect."

Sources:
1. 5esrd.com/database/spell/counterspell (SRD 5.1 mirror) — verified live this pass.
2. dnd5e.info/spellcasting/spell/counterspell (5e SRD) — verified live this pass.
3. 5thsrd.org/spellcasting/spells/counterspell — verified live this pass.
4. dndbeyond.com/spells/2051-counterspell — verified live this pass.
5. **The app's own canonical 5e data row** — `public/data/spells.json:2318` Counterspell
   description (read-only census): "If the creature is casting a spell of 3rd level or lower,
   its spell fails and has no effect. If it is casting a spell of 4th level or higher, make an
   ability check using your spellcasting ability. The DC equals 10 + the spell's level." — the
   app's DATA already states the correct boundary; only the monster-lane CODE diverged.
6. #1203's record §3 cite 1 (SRD 5.1 PDF, media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf).

Boundary truth: **level ≤ 3 → auto-counter (no roll); level ≥ 4 → check (d20 + spellcasting mod
vs DC 10 + level).** The app checked one level early (level 3 rolled a check instead of
auto-failing the target spell).

Note (out of fence, informational): the 2024 data row (`public/data/2024/spells.json:3073`)
models Counterspell as a CON save — the app-specific 2024 model CLA-322 recorded as "accepted by
precedent". That is the PC lane's data/semantics question, untouched by this pass; the monster
lane's ability-check model is the 5e RAW model and is what the boundary fix operates within.

## 3. Current-boundary census (at current bytes, pre-fix)

**The boundary itself — `MonsterCardHelpers.js:1725-1734` `resolveCounterspellCheck`:**
```js
const level = Number(spellLevel) || 0;
if (level < 3) return { auto: true, countered: true, spellLevel: level };   // ← the boundary
// ≥3: d20 + abilityMod vs targetDC = 10 + level
```
**Level-3 target spell TODAY: CHECK path** (d20+mod vs DC 13) — one level early vs the book
("3rd level or lower … fails and has no effect" = AUTO). Levels 0-2: auto ✓. Levels 4+: check ✓.

**Boundary faces located (all in the MA-0013 lane):**
| Face | Location (pre-fix) | Pre-fix text/behavior |
|---|---|---|
| The boundary | MonsterCardHelpers.js:1727 | `if (level < 3)` auto |
| Registry comment | MonsterCardHelpers.js:1414-1415 | "spell level <3 auto-countered; ≥3 ability check …" |
| Pure-check comment | MonsterCardHelpers.js:1722-1724 | "level <3 auto-countered (no roll); ≥3 d20 …" |
| Resolver comment | MonsterCardHelpers.js:3071 | "(level <3 auto; ≥3 d20+ability mod vs DC 10+level)" |
| Auto log message | MonsterCardHelpers.js:3454 | "(spell level X < 3) — auto-countered" |
| Modal comment | MonsterCardModal.jsx:3200 | "level <3 auto; ≥3 d20+spellcasting mod …" |
| Test block comment | gated-reaction.test.js:152-156 | "RAW level <3 auto, ≥3 d20+WIS(+4) …" |
| Test mock | gated-reaction.test.js:188 | `resolveSpellLevel: la => (la?.isCantrip ? 0 : 3)` |
| Pure-check pin | gated-reaction.test.js:223-233 | level 3 → check (hit/miss vs DC 13) |
| Resolution pin | gated-reaction.test.js:246-269 | "auto (<3) and check (>=3)"; fail case level 3, DC 13 |

**Consumer census:** `resolveCounterspellCheck` has exactly ONE consumer —
`resolveMonsterCounterspell` (:3101). `buildCounterspellMessage` has one caller (:3115) + one
test (`usage.test.js:69-77`, which asserts only the At-Will tail label — its `outcome` fixture
is injected directly, boundary text not asserted). No other lane, service, or test reads the
boundary. The other Counterspell-lane suites (ma0300 arcanaloth / ma0305 arch-hag / ma0314
archmage / ma1120 mage) exercise only `spellLevel: 0` (auto, cantrip) + usage economy — no
boundary pins. #1203's s121 pins assert the mod derivation only — no boundary pins. The
ma0314:17 "≥3" mention is a historical note (the #517-removed self-ref leg), not a live pin.

**In-flight context respected:** #1203's fresh mod face (`monsterSpellcastingMod` derivation +
missing-face refusal + guard, MonsterCardModal.jsx) — untouched (one comment rewrap only); its
s121 pins run as controls. #1205 (Slumber/ConditionEffectBadges.jsx) and #1206 (Stone Skin)
lanes — not touched.

## 4. Fix details (FIX branch)

**The boundary (one token):** `MonsterCardHelpers.js` `resolveCounterspellCheck` —
`if (level < 3)` → `if (level <= 3)`. Level 3 now auto-counters (no roll); levels ≥4 still
check vs DC 10+level. B5-13-clean (no fallback added; the auto path keeps its
rollD20-never-called thunk shape).

**Comment/message migration (stale-doc hygiene, same lane):**
- Registry comment (:1414-1418): "≤3 auto-countered; ≥4 ability check …" + SRD 5.1 cite +
  "#1207, the retired <3/≥3 split checked one level early".
- Pure-check comment (:1724-1729): SRD boundary quote + the #1207 note (incl. that CLA-322
  itself cited the correct ≤3/≥4 split).
- Resolver comment (:3077): "level ≤3 auto; ≥4 … — SRD 5.1 boundary, #1207".
- Auto log message (:3460): "(spell level X ≤ 3) — auto-countered" (user-facing GM log copy
  now states the book boundary).
- MonsterCardModal.jsx:3200-3203: comment rewrap to "≤3 auto; ≥4 … — SRD 5.1 boundary #1207"
  (COMMENT ONLY — #1203's derivation, refusal, and guard byte-untouched).

**Pin migration (no-legacy policy — fixtures updated with the migration, strongest form):**
- Mock `resolveSpellLevel` now honors the stamped level (`Number(la?.spellLevel ?? 0)`) instead
  of the hardcoded "non-cantrip = 3" — pins test the resolver against the level they claim.
- Pure-check pin: title → "≤3 auto-counters no roll; ≥4 d20+WIS vs DC 10+level (SRD 5.1,
  #1207)". **Level-3 falsifier BOTH directions:** level 3 → `auto:true, countered:true` with a
  `vi.fn` roll spy asserted `not.toHaveBeenCalled()` (falsifies the retired `<3` boundary AND
  pins auto-never-rolls at the new boundary); level 4 hit (10+4=14 vs DC 14 → countered) +
  level 4 miss (9+4=13 vs DC 14 → not countered) (falsifies any overshoot).
- Resolution pin: title → "auto (≤3) and check (≥4) outcomes"; NEW resolver-level level-3
  auto case (countered, rollD20 never called, "auto-countered" log, stamp
  `counterspellCheckFailed:false`); fail case migrated level 3→4, DC 13→14
  ("d20 (1) + 4 = 5 vs DC 14").
- Nothing deleted; every pre-existing assertion face preserved at its migrated level.

## 5. RAW vitest numbers

```
npx vitest run src/components/encounter/MonsterCardHelpers.gated-reaction.test.js
 Test Files  1 passed (1)
      Tests  55 passed (55)
   Duration  793ms

npx vitest run <gated-reaction> <usage> <s121-spellcasting-mod> <ma0300-arcanaloth> \
               <ma0305-arch-hag> <ma0314-archmage> <ma1120-mage>
 Test Files  7 passed (7)
      Tests  89 passed (89)
   Duration  1.22s

npx eslint src/components/encounter/MonsterCardHelpers.js \
           src/components/encounter/MonsterCardModal.jsx \
           src/components/encounter/MonsterCardHelpers.gated-reaction.test.js --max-warnings 0
 → LINT_CLEAN (0 errors, 0 warnings)
```

Controls: #1203's s121 pins (15 tests) pass — the fresh mod face is not regressed. usage.test.js
(buildCounterspellMessage At-Will tail) passes — the message text change is tail-inert. The
ma0300/ma0305/ma0314/ma1120 lane suites pass unchanged. Scoped only (per discipline — no full
suite). No timers added (no-timers guard untouched by this change).

## 6. Follow-ons (report — not touched)

1. **[INFORMATIONAL — Class A candidate, orchestrator triage]** `resolveCounterspellCheck`
   opens with `const level = Number(spellLevel) || 0` (MonsterCardHelpers.js:1726): a corrupt
   non-numeric `spellLevel` (NaN) launders to 0 = cantrip = AUTO-counter. The caller's
   `resolveSpellLevel` default (`Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0)`)
   admits NaN for a garbage stamped level. Pre-existing shape across the lane (the #1174
   zero-gates family touched this file's OTHER gates, not this face); out of S182's boundary
   scope — flagged for the no-fallback charter's Class A intake, not fixed here (minimal-fix
   discipline: this pass's pins pin the boundary, not the coercion semantics).
2. **[INFORMATIONAL — PC-lane model, out of fence]** The PC-lane Counterspell (counterSpell-
   Handler.js) uses the CON-save model CLA-322 recorded as "app-specific model accepted by
   precedent" (`counterSpellHandler.test.js:378`: "handle() never compares spell levels"). That
   is a separate lane/semantics question (owner-accepted precedent per CLA-322's record); this
   pass did NOT touch it and does not propose to — the monster lane's ability-check model is the
   5e RAW model and is self-consistent post-fix.
3. **[CLOSED by this record]** S182's filing uncertainty ("prior CLA-322 adjudication exists
   [content unknown at filing]") — resolved: CLA-322's record is the deleted
   `bug-CLA-322-spell-breaker.md`, recovered from `53cf1973a^`; it did not adjudicate the
   boundary (three independent reasons in §1). The owner may still reopen the fix below.

## Files touched (fence audit)

- `src/components/encounter/MonsterCardHelpers.js` — the boundary (`level <= 3`) + 4 lane
  comment/message faces (Counterspell region only; the file's other uncommitted hunks — #1195
  Animal Spirit, #1184 Parry/Shield/Split/EA/Portent guards — are other passes' work, untouched).
- `src/components/encounter/MonsterCardModal.jsx` — COMMENT ONLY (:3200-3203 rewrap); #1203's
  derivation/refusal/guard byte-untouched.
- `src/components/encounter/MonsterCardHelpers.gated-reaction.test.js` — pin migration +
  strongest-form falsifiers (block comment, mock, pure-check pin, resolution pin).
- No other file edited. In-flight lanes (#1205 Slumber/ConditionEffectBadges.jsx, #1206 Stone
  Skin) untouched. No data file edited. No campaign data touched (test-campaign not needed).
  Git read-only throughout (show/log/grep/diff only).