# fixpass#1262 — S141: 5e Inspiring Leader multiTargetAlly gap (PP60 re-file) — Class A guard + data census

**Date:** 2026-12-23 · **Fixpass:** #1262 · **Queue line:** S141 (`.opencode/plans/test-maintain-bugs.md:24`)
**Verdict:** GUARD (B5-13 fallback retired) + CENSUS correction (the PP60 premise is PARTIALLY STALE) + DATA NO-OP (the 5e row's formula face is already authored and book-verified)
**Fence honored:** edited ONLY `resolveInspiringLeaderTempHp`'s lane file (`src/services/automation/handlers/buffs/tempHpBuffHandler.js`) + its two test files. NEVER touched: the in-flight #1260 upcast/modal lanes, #1261's combatSuperiorityUtils, #1259's landed CD-lane files (controls), any campaign data, the queue file, any other data row.

---

## 1. Census at current bytes (content-grep, 2026-12-23)

### The lane
`resolveInspiringLeaderTempHp` — `src/services/automation/handlers/buffs/tempHpBuffHandler.js:145` (private; sole consumer `handleMultiTargetAllyTempHp:205`, reached from `handle()` via the `auto.multiTargetAlly` dispatch at :62).

### The PP60 premise — RE-VERIFIED, PARTIALLY STALE
PP60 filed: *"resolveInspiringLeaderTempHp reads ONLY tempHpExpression + a hardcoded 2024 fallback [level + max(chaMod, wisMod)] and NEVER buffExpression."*

At current bytes the read order was:
1. `chosenAbility` (2024 ASI face): `resolveFeatChosenAbility(featName, featAbilityChoices)` → `level + modifier` — the book-correct 2024 shape.
2. `buffExpression` (5e row face): **PRESENT** — added by **fixpass#758** (commit `b054e94b7`, "backlog :376, gated ruling FIX THE CODE"), returns the evaluation as-is. → **the "NEVER buffExpression" premise is STALE.**
3. `tempHpExpression` (2024 row face): evaluated with a `typeof amount === 'number' && amount > 0` validity gate.
4. **Hardcoded fallback (the LIVE defect):** `level + Math.max(chaMod, wisMod)` — reached when the row carries no `buffExpression` and its `tempHpExpression` is absent/unresolvable/≤0. This fabricated the 2024 formula for ANY cast whose row face failed — a 5e cast could receive the 2024 formula's temp HP (B5-13 / charter Class A). Introduced by `79a525f82` ("Inspiring Leader - Bolstering Performance - Feat").

So the PP60 gap's *read* half was closed by #758; its *fabrication* half (the fallback) was still live at filing. The re-filed line's remedy — "Retire the hardcoded fallback [B5-13]" — is exactly the live residual. (#1259's S140 proved premises can go stale; this one is half-stale, reported per VERIFY-FIRST law.)

### The row shapes — both rulesets
| Ruleset | File · row | Amount face | Other automation faces |
|---|---|---|---|
| 5e | `public/data/feats.json:332-350`, index `inspiring-leader` | `buffExpression: "level + CHA modifier"` (:343) — NO `tempHpExpression` | `range: "30 ft"`, `targets: 6`, `multiTargetAlly: true`, `action: "action"`, `casting_time: "1 action"` |
| 2024 | `public/data/2024/feats.json:~1577-1631`, index `inspiring-leader` | `tempHpExpression: "level + Math.max(CHA modifier, WIS modifier)"` — NO `buffExpression` | `range: "30 ft"`, `targets: 6`, `includesSelf: true`, `multiTargetAlly: true`, `casting_time: "passive"` |

Both rows dispatch to `handleMultiTargetAllyTempHp` via `multiTargetAlly: true`. The engine resolves both authored strings through `buildDiceTokenPairs` (`\blevel\b`, `/CHA modifier/gi`, `/WIS modifier/gi` folds + `new Function` arithmetic incl. `Math.max`) — `automationExpressions.js:366-372, 478-482`.

### multiTargetAlly face re-verify (the PP60 "ally-targeting" ask)
The book-granted ally-targeting behavior is intact at current bytes and pinned: modal `bolsteringPerformanceTarget` payload (creatureTargets `{name}`-projected, maxTargets clamp to `auto.targets || 6`), per-target grants + per-target `temp_hp` log rows, caster self-grant via the merged latch write (replace-if-larger). The gap PP60 named was the AMOUNT face, not targeting. Observations (follow-ons, §8): the 5e row lacks the `includesSelf` marker its 2024 sibling carries (descriptive-only consumer — `automationInfoBuilder/temp.js:79`, zero behavioral consumers); the lane applies no 30-ft range check at grant time (the modal lists all combat creatures).

---

## 2. Book verification (cites, 2026-12-23)

### 2014 (5e) — PHB p.167, "Inspiring Leader"
> "You can spend 10 minutes inspiring your companions, shoring up their resolve to fight. When you do so, choose up to six friendly creatures (which can include yourself) within 30 feet of you who can see or hear you and who can understand you. **Each creature can gain temporary hit points equal to your level + your Charisma modifier.** A creature can't gain temporary hit points from this feat again until it has finished a short or long rest."
> Prerequisite: Charisma 13 or higher. **No ability score increase.**

Sources (all mirror the identical text): Internet Archive full PHB text (`archive.org/stream/dungeon-masters-guide/Player's%20Handbook_djvu.txt`); `dnd5e.wikidot.com/feat:inspiring-leader`; `aidedd.org/dnd/dons.php?vo=inspiring-leader`; assortedmeeples.com (cites "PHB, p.167"); pocketdm.com.br/feats/inspiring-leader-phb; tabletopcleric.com; explorednd.com; musedungeon.com; caverns-and-creatures.com.

→ **Formula: level + Charisma modifier.** The in-app 5e row's description text matches verbatim, and its authored face `buffExpression: "level + CHA modifier"` IS the book formula. ✓

### 2024 — PHB 2024, "Inspiring Leader" (General Feat)
> "**Ability Score Increase.** Increase your Wisdom or Charisma score by 1, to a maximum of 20. **Bolstering Performance.** When you finish a Short or Long Rest, you can give an inspiring performance: a speech, song, or dance. When you do so, choose up to six allies (which can include yourself) within 30 feet of yourself who witness the performance. **The chosen creatures each gain Temporary Hit Points equal to your character level plus the modifier of the ability you increased with this feat.**"
> Prerequisite: Level 4; Wisdom 13 or Charisma 13.

Sources: `dnd2024.wikidot.com/feat:inspiring-leader`; `roll20.net/compendium/dnd5e/Feats:Inspiring%20Leader` (Roll20 compendium); `cinket.com/feats/general/phb-2024/inspiring-leader`; wargamer.com/dnd/2024-feats; dungeonmister.com; wikiHow.com/One-Dnd-Feats; theroleplayersguild.com; dungeonsanddragonsfan.com.

→ **Formula: character level + the modifier of the ability increased with this feat** (the recorded ASI choice). The in-app 2024 row's description matches verbatim; the lane's `chosenAbility` path (`level + modifier` of the recorded choice) IS the book-correct 2024 face. ✓

**Which face the lane SHOULD read per ruleset (verified):** 2024 → the feat's own recorded ASI choice (`chosenAbility` path, first); 5e → the row's own `buffExpression` ("level + CHA modifier"). No code-side formula is book-true for either ruleset — the retired fallback was true for NEITHER (it approximated 2024 and fabricated for 5e).

---

## 3. The guard (B5-13 / charter Class A)

`resolveInspiringLeaderTempHp` rewritten (exact diff in git):
- **DELETED:** the hardcoded `level + Math.max(chaMod, wisMod)` tail (and the `typeof amount === 'number' && amount > 0` gate that fed it).
- **Validate-first:** an absent face (neither `buffExpression` nor `tempHpExpression`) → loud `console.error('[tempHpBuffHandler] Refusing Inspiring Leader — the row carries neither buffExpression nor tempHpExpression; no amount may be fabricated:', action.name)` + `NaN`.
- **Honest refusal:** a failed evaluation returns as-is; BOTH the absent face (NaN) and any failed evaluation (string/NaN/≤0) land on `handleMultiTargetAllyTempHp`'s existing `!Number.isFinite(amount) || amount <= 0` guard → "Could not calculate temp HP." popup, **zero writes** (no temp HP, no stamps, no log rows, modal never opens). A 5e cast can NEVER receive the 2024 formula's temp HP.
- **Kept (book-correct faces):** the `chosenAbility` 2024 path (comment now cites the 2024 PHB) and the `buffExpression` 5e read (comment now cites the 2014 PHB + the #758/#1262 history). The code now carries NO formula of its own.
- **Pinned idiom (reported, not edited):** `(playerStats.level || 1)` on the chosenAbility path — the house level idiom (the engine's own `\blevel\b` token is `ps.level || 1`, `automationExpressions.js:260`; `resolveUses:12`, `getSuperiorityDieSize:64` identical). Making the resolver strict here would diverge from the expression path it feeds; excluded per charter ("pinned intentional contracts are EXCLUDED — report them").

---

## 4. Authoring diff — NO-OP (data half required no edit)

The task's authoring mandate ("author the 5e row's face … the book-verified formula; mirror the 2024 row's authorship shape") is **already satisfied at current bytes**: the 5e row (`public/data/feats.json:343`) authors `buffExpression: "level + CHA modifier"` — the book-verified 2014 formula, in the same authorship shape as the 2024 sibling (the row authors its own amount face; the lane reads the row's field). fixpass#758 landed both the read AND the real-engine pin for this face. **No data edit was made; `public/data/feats.json` and `public/data/2024/feats.json` are untouched** (`git status` confirms — the data diffs in the worktree belong to #1257's spells/classes/races lanes). Cold-disk probe (per method): `curl --max-time 2 http://localhost:80/api/campaigns` → **SERVER DOWN** (cold-disk OK — moot, no edit). The S140 precedent applies: the census corrects the premise; work is not invented.

---

## 5. Pins flipped / added (strongest form)

### Flipped (were pinning the retired fabrication — never deleted-to-pass, each inverted into the honest contract)
`tempHpBuffHandler.multiTargetAlly.test.js`:
1. ~~"falls back to level + Math.max(CHA, WIS) when expression evaluation returns invalid result"~~ (expected modal tempHp 14) → **"refuses when the row expression does not resolve — NO fall-through to the retired max(CHA,WIS) fabrication"** (popup, zero writes).
2. ~~"falls back to level + 0 modifiers when no abilities array exists"~~ (expected tempHp 10) → **"refuses when the expression does not resolve with no abilities array — NO fall-through to the retired level+0 fabrication"** (popup, zero writes).
3. ~~"documents the fingerprint: without featName the fallback yields level + max(CHA,WIS) = 25"~~ → **"without featName the chosen-ability lookup misses — the ROW tempHpExpression drives the amount, never the retired max(CHA,WIS) code formula"** (modal 25 + `expect(evaluateAutoExpression).toHaveBeenCalledWith('level + Math.max(CHA modifier, WIS modifier)', ps)` — the pin now proves the SOURCE is the row's field; the retired fallback would have coincidentally yielded the same 25 on this CHA+5 face, so the source-assertion is the discriminator).
4. Stale comment above the NaN-refusal pin corrected ("the evaluator's own NaN can NOT reach this guard" arm is dead — the fallback that absorbed it is retired).

### Added (the 5e falsifier — real engine, `tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js`)
5. **"refuses loudly when the row carries NO readable expression — never fabricates the 2024 level + max(CHA,WIS) for a 5e cast"**: the disk row's own automation with BOTH expression faces deleted (the corrupt/edited-row face the pre-#758 lane silently fed with the 2024 formula), WIS>CHA discriminating character (CHA +2, WIS +5, level 7) → popup + `console.error` asserted (`expect.stringContaining('neither buffExpression nor tempHpExpression')`) + zero writes + modal never opens. Pre-#1262 this exact scenario granted **12 = 7 + max(2,5)** — the 2024 formula's temp HP to a 5e cast.

### Kept byte-identical (2024 controls)
- The FT-046 chosen-ability pins (`level 20 + WIS +0 = 20`, both ASI-choice formats) — unedited, passing.
- The 5e real-engine amount pin (`level 20 + CHA +2 = 22, NOT the 2024 max(CHA,WIS) = 25`) and the disk-row census pin — unedited, passing.
- The 2024 mock-lane pins (`tempHpExpression` evaluated, `evaluateAutoExpression` called with the row's string) — unedited, passing.
- `public/data/2024/feats.json` — untouched (control).

---

## 6. Mutant evidence

Mutant: the retired hardcoded tail restored verbatim after the `tempHpExpression` read (pre-#1262 shape: evaluate → `typeof number && > 0` gate → `level + Math.max(chaMod, wisMod)`), pins unchanged:

```
Test Files  2 failed (2)
Tests  3 failed | 26 passed (29)
 × refuses loudly when the row carries NO readable expression — never fabricates the 2024 level + max(CHA,WIS) for a 5e cast   [5eBuffExpression.test.js]
 × refuses when the row expression does not resolve — NO fall-through to the retired max(CHA,WIS) fabrication                [multiTargetAlly.test.js]
 × refuses when the expression does not resolve with no abilities array — NO fall-through to the retired level+0 fabrication [multiTargetAlly.test.js]
```

Exactly the three falsifiers reddened; the 2024 controls + the source-proving pin (#3, valid 25 short-circuits the mutant gate — expected) stayed green. Mutant reverted → all green (§7). The guard is verified live.

---

## 7. RAW vitest numbers

| Run | Scope | Result |
|---|---|---|
| Affected files (post-fix) | `tempHpBuffHandler.multiTargetAlly.test.js` + `…5eBuffExpression.test.js` | **Test Files 2 passed (2) · Tests 29 passed (29)** · 430ms |
| Mutant (fallback restored) | same two files | **Test Files 2 failed (2) · Tests 3 failed \| 26 passed (29)** |
| Lane family + engine (post-revert) | `src/services/automation/handlers/buffs/` (all 8 tempHpBuffHandler files + conditionHandler + aura/holyAura/stoneSkin lanes) + `automationExpressions.test.js` | **Test Files 47 passed (47) · Tests 888 passed (888)** · 3.09s |
| Controls (#1259 CD-lane batch + FT-046 latch) | `healingPoolHandler`, `sacredWeaponHandler`, `conditionHandler`, `vowOfEnmityHandler`, `peerlessAthleteHandler`, `holyNimbusHandler`, `autoRerollHandler`, `combatStanceHandler` + `restRules-shortRest.ft046-inspiring-leader` | **Test Files 9 passed (9) · Tests 192 passed (192)** · 879ms |
| Lint | the 3 touched files, `--max-warnings 0` | **CLEAN** |

Note: `spellCastHandler` (#1259 face #3) has no co-located test file — its charge-read is covered via the HealingPoolModal/InspiringSmite consumers; the 8 co-located CD files above are the batch. Full suite NOT run (scoped verification per operating discipline).

---

## 8. Follow-ons (triaged per the Defect Class Charter)

1. **(Class B — data candidate, owner data-authorization needed)** The 5e IL row (`public/data/feats.json:341-349`) lacks the `includesSelf: true` marker its 2024 sibling authors, while the 2014 book grants "(which can include yourself)". Consumer is descriptive-only (`automationInfoBuilder/temp.js:79` — zero behavioral consumers; self-grant works via the confirm merge-write), so this is a marker-accuracy fix, not a behavior gap. Markers-only edit candidate under standing authorization — NOT executed here (outside the formula-face mandate; reported per no-invented-work law).
2. **(Class B — book-text observation, 2024 row = control, untouched per task)** The 2024 row's `tempHpExpression: "level + Math.max(CHA modifier, WIS modifier)"` is an approximation of the book's "the modifier of the ability you increased with this feat" — they diverge when the non-increased ability later exceeds the increased one (e.g. increased WIS 16/+3, later CHA 18/+4 → row +4, book +3). The lane's `chosenAbility` path is the book-correct face and takes precedence for well-formed data; the row expression is read only when no ASI choice is recorded. Re-authoring the 2024 row is a separate Class B data call (the task pinned it byte-identical as a control).
3. **(Census observation — out of fence)** The lane applies no 30-ft range check at grant time (`handleMultiTargetAllyTempHp`/`confirmBolsteringPerformance` never call `isWithinRange`; the modal lists all combat creatures). Both rows author `range: "30 ft"` but it is not enforced in this lane. Behavior question → owner short-list candidate if the owner wants range enforcement on the ally-target lane (book: "within 30 feet of you").
4. **(Informational)** `(playerStats.level || 1)` retained on the chosenAbility path — the engine-wide pinned level idiom (§3). Report-only per charter's pinned-contract exclusion.
