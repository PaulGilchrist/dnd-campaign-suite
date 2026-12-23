# fixpass #1180 — S109: the AURA-TE BUNDLE (stale-te cleanup lane + threaded badge tooltip)

**Lane:** LOCAL. **Queue line:** `test-maintain-bugs.md:15` (S109, surfaced by #1172 follow-on [2]).
**Owner ruling:** 29=A (2026-12-22) — thread the tooltip to the live stores; the semantics-fork half is PRE-ADJUDICATED (did not stop for it).
**Scope (fence):** the aura-of-purity cleanup-lane file (`concentrationService.js`) + `ConditionEffectBadges.jsx` + their test files. Other dispatches' files (MonsterCardHelpers.js, wizard handlers) untouched. No data edits (code-only lane).

## Leaf-executor discipline

No subagents spawned. Git read-only. SCOPED verification only (per-file vitest + per-file eslint; the orchestrator owns the checkpoint sweep). No campaign data touched.

---

## Root cause — the two reachable lies (item 29)

The `aura_of_purity` badge (`ConditionEffectBadges.jsx` BADGE_SPECS, the :557 cite — VERIFIED PRESENT at current bytes, :555-558, no drift) is **te-driven** (`findDirect(ctx, 'aura_of_purity')`) and its tooltip was a **static hardcoded book list** ("Resistance to Poison damage, Advantage on saves vs Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, Stunned"). The enforcement faces live in TWO sibling stores that DIVERGE BY DESIGN (#905):

1. `resistanceTypes` on the target's **buff row** (`activeBuffs[].resistanceTypes`) — cast lane: the validated 2024/5e disk-row faces, lowercase (auraOfPurityHandler.js `resolveAuraOfPurityResistanceTypes` + buff entry); manual-add lane: `['Poison']` (createEffectAdderHandlers.js `applyAuraOfPurityManualAdd`).
2. `auraOfPuritySaveAdvantageConditions` runtime key (per-target) — cast-lane ONLY; the manual-add deliberately writes NO conditions leg ("a manual-add enforces the resistance leg but NOT the condition save-advantage list" — #905).

**Lie 1 (manual-add overclaim):** the static tooltip claimed the 7-condition save-advantage leg for EVERY aura — the manual-add lane never writes the key, so the leg it claimed was never enforced.

**Lie 2 (stale-te dead-leg claim):** the te OUTLIVED both stores. `clearAuraOfPurityBuffs` (concentrationService.js) cleared the buff + the conditions key but LEFT the te, and NO lane removed an `aura_of_purity` te: the generic duration sweep (`clearCasterConcentrationTargetEffects`, `source === caster && duration === 'concentration'`) drains only the CAST-lane row (registerTargetEffect stamps `duration: 'concentration'`), while the MANUAL-ADD te carries NO clock (buildEffectEntry — B5-13 never fabricates one) and had no dedicated cleaner. After concentration loss the badge persisted claiming two dead enforcement legs.

---

## Census of sibling-cleaner shapes (the Half-1 template)

Content-grepped `clearAuraOfPurityBuffs` + all sibling spell cleaners in `concentrationService.js` (current bytes):

| Cleaner | te removal leg | buff/key legs |
|---|---|---|
| `clearProtectionFromPoison` | `removeTargetEffectsByEffect('protection_from_poison', casterName, campaignName)` — FIRST line, before the cs guard | buff filter by `sourceCharacter === casterName` |
| `clearFaerieFire` | `removeTargetEffectsByEffect('faerie_fire', casterName, campaignName)` — FIRST line | buff filter by `source === casterName` |
| `clearAuraOfPurityBuffs` (PRE-FIX) | **NONE** — the gap | buff filter by `sourceCharacter === casterName`; conditions key cleared for EVERY roster creature (documented T9 quirk) |
| `cleanupHolyAuraEffects` | inline `te.effect === 'holy_aura' && te.source === casterName` filter | buffs + caster keys (dirty-guarded) |

**The proven shared helper** — `removeTargetEffectsByEffect(effectKey, source, campaignName)` (concentrationService.js, SP-014): reads the campaign te bucket, filters `te.effect === effectKey && (te.source === source || te.caster === source)` (dual-channel), dirty-guarded write via `writeTargetEffectsBucket(filtered, campaignName, true)` — zero matching rows = zero writes.

**Seam census:** `cleanupConcentrationEffects` is the ONE concentration-loss seam every entry point funnels through (break lane — createConcentrationHandlers/useLoggedDiceRollEventHandlers; rest seam — `clearAllConcentrations`:47; applyDamage :1167/:1675; spellPreparationService :1362; expiration lane — clearExpirationEffects.js:477 `handleBreakConcentration`). Adding the te removal inside `clearAuraOfPurityBuffs` covers all of them.

---

## Fix per half

### HALF 1 — the cleanup lane (Class C family extension; LANDED)

`concentrationService.js` — `clearAuraOfPurityBuffs` now opens with the proven sibling line, byte-shape-identical to `clearProtectionFromPoison`/`clearFaerieFire`:

```js
removeTargetEffectsByEffect('aura_of_purity', casterName, campaignName);
```

- Same caster-scoped, dual-channel (source||caster), dirty-guarded helper — NO new mechanism, NO fabricated clock (the manual-add te keeps its no-clock shape; removal happens at the seam the siblings use).
- Caster-scoped exactly like the siblings: an unattributed manual te (GM left source blank) stays the GM's badge-× removal — same scoping boundary the PFP/FF siblings have.
- Idempotent against the generic sweep (the cast-lane row is already drained upstream by `clearCasterConcentrationTargetEffects`; the helper's dirty guard makes the second pass a zero-write no-op). T9/T13/T14 (no aura te seeded) verified unaffected — the lane is inert there.
- Census comment above the line documents the family extension + the #905 no-clock rationale.

### HALF 2 — the tooltip threading (owner ruling 29=A; LANDED)

`ConditionEffectBadges.jsx` — the aura_of_purity spec's `build` now reads the TWO LIVE enforcement stores at render time instead of the static book list:

- Resistance leg: `ctx.activeBuffs.find(b => b.effect === 'aura_of_purity')?.resistanceTypes` (the ctx.activeBuffs roster channel — the same channel the warding_bond spec reads, :917).
- Conditions leg: `getRuntimeValue(ctx.creatureName, 'auraOfPuritySaveAdvantageConditions', ctx.campaignName)` (the per-target key the handler writes).
- Each face validated with the SAME predicate as the handler's apply-lane resolvers (Array + non-empty + all non-blank strings — the #1131 shape, mirrored per the #1172 surface-[1] `auraOfPurityPopupDescription` precedent); values VERBATIM (S19 — the disk rows author lowercase; no re-capitalization); the handler-log join idiom (`Resistance to ${types.join(' and ')} damage` / `Advantage on saves vs ${conditions.join(', ')} conditions` — auraOfPurityHandler.js log lines).
- **Absence is honest, not fabricated:** an unusable/absent face is simply NOT claimed (no `||` fallback tails — B5-13: zero value-fabrication). A manual-add badge claims the resistance leg only (#905 divergence displayed, design unchanged); a badge whose stores are cleared claims NOTHING (base framing only). No console.error: the absent-conditions-key state is the DESIGNED manual-add shape (#905), not a data hole — erroring on it would false-fire by design; the validated producers cannot emit corrupt faces.
- `ctx.te.source || 'unknown'` KEPT — the family-wide pinned display idiom (~15 sibling badges; the ruling targets the enforcement legs, not source attribution).
- The #905 divergence design is UNCHANGED — only the display became honest ("it displays what each source actually wrote").

---

## Pins flipped / added

**Flipped:** NONE — census-verified no test pinned the stale-te persistence (no test seeds an `aura_of_purity` te through the cleanup lane; T9/T13/T14 seed none) and no test pinned the static tooltip string (grep: "Aura of Purity from" existed only in the source file; the auras test pins registry label/icon/cls bytes + badge presence only; the dc-absent/target-effect-removal/effect-removal/drain-to-evict badge tests carry no aura-tooltip pins).

**Added (strongest form — exact bytes):**

1. `cleanupConcentrationEffects.test.js` — **T15** (new, after T9): BOTH producer shapes of the breaking caster's aura te die at the seam — `AURA_CAST` (source + duration 'concentration', drained by the generic sweep) + `AURA_MANUAL` (NO duration — the manual-add shape ONLY the aura lane can see) — while a foreign caster's `AURA_FOREIGN` aura te survives byte-intact. Pins exact final te (`[AURA_FOREIGN]`) AND the exact two write sequences in lane order (`[['campaign','targetEffects',[AURA_MANUAL,AURA_FOREIGN],CAMPAIGN,true], ['campaign','targetEffects',[AURA_FOREIGN],CAMPAIGN,true]]`) + campaign-pinned on every write. Header map line added.
2. `ConditionEffectBadges.auras.test.jsx` — new describe (4 pins):
   - **cast lane:** exact `title` = `Aura of Purity from Cleric: Resistance to poison damage, Advantage on saves vs blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions` (the production row faces, lowercase verbatim — S19).
   - **manual-add (#905 divergence):** exact `title` = `Aura of Purity from Cleric: Resistance to Poison damage` + falsifiers `not.toMatch(/Advantage/)` / `not.toMatch(/saves/)` — Lie 1 dead.
   - **cleared stores (stale-te residual window):** exact `title` = `Aura of Purity from Cleric` + falsifiers `not.toMatch(/Resistance/)` / `not.toMatch(/Advantage/)` — Lie 2 dead (the badge claims nothing when the enforcement stores are gone).
   - **variant faces:** `['poison','psychic']` + `['charmed','frightened']` → `Resistance to poison and psychic damage, Advantage on saves vs charmed, frightened conditions` — the copy follows the data (joins pinned, no re-capitalization).

**One pin defect caught during verification (mine, not the implementation's):** the first cast-lane pin's expected string dropped the trailing " conditions" (the handler-log idiom); the RECEIVED bytes were correct — the pin was fixed to the exact received string (run 2 → run 3 below).

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `cleanupConcentrationEffects.test.js` (T15 new) | 1 | 15 | 0 |
| 2 | `ConditionEffectBadges.auras.test.jsx` (first pass — pin-expected-string defect, see above) | 1 | 8 | 1 |
| 3 | `ConditionEffectBadges.auras.test.jsx` (post pin-fix) | 1 | 8 | 0 |
| 4 | concentration-family controls: `concentrationService.test.js` + `.cla107-hex-purge` + `.sp128-er-purge` | 3 | 17 | 0 |
| 5 | badge-family controls: `ConditionEffectBadges.test.jsx` + `.target-effect-removal` + `.dc-absent` + `.effect-removal` + `.drain-to-evict` | 5 | 35 | 0 |
| 6 | producer controls: `auraOfPurityHandler.test.js` + `createEffectAdderHandlers.test.jsx` + `targetEffectDefinitions.test.js` | 3 | 251 | 0 |

- Final-state totals (unique): **13 files / 326 tests / 0 failed** (15+8+17+35+251).
- **Lint:** `npx eslint` on all four touched files (`concentrationService.js`, `ConditionEffectBadges.jsx`, `cleanupConcentrationEffects.test.js`, `ConditionEffectBadges.auras.test.jsx`) → **exit 0, zero errors/warnings.**
- Full suite NOT run (leaf-executor SCOPED clause; orchestrator owns the checkpoint sweep). Sweep delta if counted: +1 test in cleanupConcentrationEffects.test.js (14→15), +4 tests in ConditionEffectBadges.auras.test.jsx (4→8); file count unchanged (no new files).

---

## Follow-ons (REPORTED, not touched — outside the fence)

1. **EXPIRY-seam stale-te window (purity) — the sibling SP-008 entry is MISSING for 'Aura of Purity'.** `clearExpirationEffects.js` `ACTIVE_BUFF_NAME_CLEANUP` (:192-217) carries the SP-008 'Aura of Life' entry that strips the aura_of_life te + flags when the buff expires — there is NO 'Aura of Purity' entry. The purity handler registers a `remove_active_buff` expiration (:128-130), so when that entry fires the buff is stripped but the te (+ the conditions key, gated off by `isAuraOfPurityActive`'s buff requirement) SURVIVE — a second stale-te window at a DIFFERENT seam than the one S109 named. Files: `clearExpirationEffects.js` (shared expiration lane) + `auraOfPurityHandler.js` — outside this fence. Class C family-extension candidate (SP-008's adjudicated shape → identical instance), but entangled with follow-on 2 → needs a dedicated pass, not a bolt-on.
2. **The purity handler still carries the SP-008-RETIRED caster-anchor expiration shape — pinned by its own test.** `auraOfPurityHandler.js:128-130` registers `{ rounds: undefined, expireOnCreatureName: casterName }` — the exact shape SP-008 retired for aura_of_life ("the anchor leg expired at the caster's next turn-start, truncating the aura to ~1 round" — auraOfLifeHandler.js:101-104, replaced by `rounds: 100` + no anchor + the SP-008 cleanup legs). The entry lands on the CASTER's pendingExpirations and `expireForCreature` (expirationQueue.js:201-214, called from expireStaleEffects.js:102) fires it at the caster's next turn start (`currentRound > appliedRound`, activeName === caster). If that truncation reachability holds for purity, the aura's enforcement dies at the caster's next turn start while concentration/te/key survive — a behavior question in the HANDLER lane, currently pinned by `auraOfPurityHandler.test.js:362` (the pin would flip WITH a fix — no-legacy law). NOT auto-dispatchable into this bundle: handler lane owned by landed passes (#1162/#1131) + a semantics/behavior reachability verification is required first. OWNER SHORT-LIST candidate.
3. **Unconditional conditions-key clear in `clearAuraOfPurityBuffs` (:317-320).** `auraOfPuritySaveAdvantageConditions` is cleared for EVERY roster creature holding a stored list on ANY caster's break — the documented T9 "Quirk" (pre-existing; #990-fix(c) made the BUFF filter caster-scoped but left the key clear unscoped). Cross-caster semantics call → observation/owner short-list. NOTE: my te lane is caster-scoped (sibling shape) and does NOT interact with this quirk.
4. **Unattributed manual-add te (no source at all).** The caster-scoped sibling lane (same boundary the PFP/FF siblings have) cannot match a te with no source/caster stamp; removal stays the GM's badge-× lane. Informational — the sibling scoping IS the ruling; documented in the T15 census comment.

---

## Net change summary

- `src/services/combat/concentration/concentrationService.js`: `clearAuraOfPurityBuffs` opens with `removeTargetEffectsByEffect('aura_of_purity', casterName, campaignName)` (the clearProtectionFromPoison/clearFaerieFire sibling shape) + census comment.
- `src/components/initiative/ConditionEffectBadges.jsx`: the aura_of_purity badge `build` threads the tooltip to the two live enforcement stores (validate-first predicate, verbatim values, absence-honest) + census comment. find/guard/removable/removeAction/effectType UNCHANGED.
- `src/services/combat/concentration/cleanupConcentrationEffects.test.js`: T15 + header map line.
- `src/components/initiative/ConditionEffectBadges.auras.test.jsx`: new describe — 4 tooltip-threading pins.
- No data edits. No fence violations. No subagents. Git untouched by me.
