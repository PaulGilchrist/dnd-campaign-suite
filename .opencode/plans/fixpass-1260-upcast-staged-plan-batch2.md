# fixpass #1260 — S225 upcast staged-plan BATCH 2 (the gated six + the modal faces — thread completion)

**Queue line:** S225 (staged-plan batch 2 of the #1253 payment-seam trace's plan). Batch 1
(#1256) landed the producer prerequisite (`storeSpellLastAttack` conditional `overchannelSpellLevel`
face) + the two cleanest lanes (Animal Friendship, Dominate ×3). This batch completes the
threading: the **gated six** (Charm Person, Charm Monster, Hold Monster, 2024 Hold Person,
Banishment, Confusion) via the CLA-312 face, **Tasha's modal** via the in-scope prop, and
**SaveAttackAoeModal** via the payload-carried prop.

**VERDICT: LANDED — S225 COMPLETE.** All 11 selector-upcastable save lanes (#1248's 10 + the
#1253 §6.3 census-gap Hold Person 2024) now thread the PAID slot level into the stamp. 11 new
pins + 1 flipped, ZERO deleted. Every thread mutant-proved (6/6 cfg-line reverts → exactly the
10 falsifiers red; §4). Two verify-first corrections to the trace's literal glyph reported
(§2) — the derivation is unchanged, the glyph shape is not.

Verify-first at current bytes throughout. In-flight lanes untouched (#1257: spells.json data —
all new pins are FIXTURE-LEVEL, zero disk-row reads; #1259: classes.json Paladin/CD-charge).
Git read-only (status/diff/show only). Code-only lane — no campaign data, no data files, no
timers (guard run: OK, 53 sites unchanged).

---

## 1. The per-lane threads (shape at the stamp call)

**Producer face (landed #1256, UNCHANGED here — fence honored):** `storeSpellLastAttack`
(damageRollback.js:178-234) destructures `overchannelSpellLevel` and stamps it conditionally
(`...(overchannelSpellLevel != null ? { overchannelSpellLevel } : {})` at :202) — the #1214
honest-null law in conditional form. No producer change was needed by this batch.

**The paid-level derivation (the gated six):** `action.spell?.upcastLevel ?? action.spell?.level`
— the CLA-312 face. `action.spell` carries the producer's faces untouched from `pending.spell`
(SpellDetailPopup.jsx:592/:602 verified at current bytes: `upcastLevel = isUpcast ?
Number(selectedUpcastLvl) : undefined` — set IFF upcast; `level` = the disk base). The base cast
IS at base level, so the `??` chain IS the paid level — the DERIVATION, not a fallback. NO
runner changes (the face rides every action untouched — trace §5/§7 step 5's recommended route).

| Lane (spell · ruleset) | File · stamp | cfg line | `action.spell` carrier (verified at current bytes) |
|---|---|---|---|
| Charm Person (5e+2024) | charmSpellUtils.js:262 area (ONE shared utils handler — covers BOTH charms) | `overchannelSpellLevel: resolvePaidSpellLevel(action)` | charmPersonService.js:144 `spell,` |
| Charm Monster (5e+2024) | same (above) | same | charmMonsterService.js:117 `spell,` |
| Hold Monster (2024) | holdMonsterHandler.js:165 area (ONE shared handler — runner :549) | same | holdMonsterService.js:28 `spell,` |
| Hold Person (2024 — the #1253 §6.3 11th lane) | same (above — runner :550, bare metaOf) | same | same service (`HOLD_SPELL_NAMES` set :8) |
| Banishment (2024) | banishmentHandler.js:278 area | same | banishmentService.js:23 `spell,` |
| Confusion (5e+2024, GATED leg) | confusionHandler.js:161 area | same | runConfusion → areaAction (useSimpleSpellHandlers.js:140 `spell: pending.spell`) |
| Confusion (NON-GATED leg) | same handler — one face covers both legs | same | confusionService.js:29 `spell,` (trace risk #5 — resolved by design) |

Each of the 4 handler files gained a module-scope helper (see §2 correction B):

```js
function resolvePaidSpellLevel(action) {
    return action.spell?.upcastLevel ?? action.spell?.level;
}
```

**Honest absence (the spell-less shape):** a dispatch row with NO `spell` face (the GM/registry
lane — the handlers' own test fixtures pin that shape as contract) carries NEITHER face →
`undefined` → the producer's conditional face stamps NO key → the resolver's `!= null` read
falls through to the attackName lookup (base) — today's behavior exactly, never fabricated, never
a crash (correction A).

**Tasha's Hideous Laughter (2024) — the modal stamp:** TashasLaughterModal.jsx:228 area cfg gains
`overchannelSpellLevel: spellSlotLevel` — the prop IS in scope at the modal's own stamp (trace
cite :228 verified; prop destructured bare at :122, NO default → an absent prop stays undefined →
the producer's honest-absent face). The payload always carries it (the service throws
validate-first when both slot faces are missing — tashasHideousLaughterService, trace §3). The
HANDLER lane (tashasLaughterHandler.js:173) gets NOTHING — honest absence, no upcast producer
exists there (trace §5); unchanged.

**SaveAttackAoeModal family:** SaveAttackAoeModal.jsx:2000 area cfg gains the shorthand
`overchannelSpellLevel,` — the prop read AS-IS (trace risk #3's ruling). The payload always
carries the resolved/paid level (savePath.js:167 `overchannelSpellLevel: slotLevel` verified;
:206 `slotLevel = metaCtx?.slotLevel || spell.level`). Monster-card rows opt out of the stamp
entirely (`storeLastAttack: false`, MA-0031 — unchanged). The prop's `= 1` destructure floor
(:1836) is NOT touched — a separate Class A follow-up (trace risk #3; §6 follow-on 2). The
overchannel-ctx consumer (:2073-2078) is gated on `overchannelActive` — the prop is inert
everywhere else in the modal.

## 2. VERIFY-FIRST corrections (reported per method item 5 — the trace's verdicts held; the glyphs did not)

**A. The trace's literal glyph throws on real spell-less shapes → null-safe read.** The trace
prescribed `action.spell.upcastLevel ?? action.spell.level` (no optional chaining). Census at
current bytes: spell-less actions REACH every one of the four stamps — the GM/registry dispatch
lane (automation/index.js:528-529/:538-539/:579 register these types; feature/monster-card
actions carry `{ name, automation }` only) AND the lanes' own handler test fixtures
(charmPersonHandler.test.js:85-91, charmSpellUtils.metamagic-disadvantage.test.js:152-158,
holdMonsterHandler.test.js:100-106, banishmentHandler.handle.test.js:112-118,
banishmentHandler.edge-cases.test.js:134-140, confusionHandler.test.js:156-166 — all
automation-only). The literal glyph would TypeError (`Cannot read properties of undefined`) —
breaking the GM lane in production and every existing fixture pin. The landed shape is the
null-safe `action.spell?.upcastLevel ?? action.spell?.level`: the SAME derivation (paid IFF
upcast, base otherwise), with the spell-less shape resolving to honest absence instead of a
crash. No lane's verdict changed — every threadable-now verdict held.

**B. ESLint complexity: the inline glyph breaches the cap → module-scope helper.** Measured:
`?.`/`??` count as complexity branches; the inline glyph put charmSpellUtils 16,
holdMonsterHandler 18, banishmentHandler 16, confusionHandler 17 (max 15) — while the HEAD
baselines are lint-clean (verified: `git show HEAD:<file> | eslint --stdin` → exit 0, zero
warnings on all four). Fix: the derivation is hoisted to a module-scope
`resolvePaidSpellLevel(action)` helper in each of the 4 files (helper complexity 4; handle()
back to baseline). This is lane-local placement only — #1256's conditional cfg-face idiom
(the PRODUCER's row face) is untouched and reused exactly.

**C. Tasha's modal exhaustive-deps.** The cfg reads `spellSlotLevel` inside the
`resolveAllSaves` useCallback → the dep array (:368) gained `spellSlotLevel` (lint-verified).

**D. Pin-authoring lesson (measured, self-inflicted, corrected in-pass):** the first draft of
Tasha's honest-absence control asserted `'overchannelSpellLevel' in cfg` against the
MOCKED-producer cfg — RED: the caller's cfg literal carries the key with an `undefined` value
(the mock records what was passed); row-level absence is the PRODUCER's conditional-face
contract (pinned in damageRollback.test.js by #1256). The control now pins value honesty at the
modal seam (`expect(cfg.overchannelSpellLevel).toBeUndefined()` — falsifies any `|| 1`/`?? 1`
tail); the row-absence leg stays the producer's pinned contract.

**Charm `_metaCtx` wrong-key census (batch directive):** confirmed at current bytes —
useSimpleSpellHandlers.js:556-557 still read `p._metaCtx` (the underscore key; gated pendings
never carry it — the spread is empty). NOT papered over, NOT fixed (runner specs are outside
the fence; the batch forbids runner changes): the CLA-312 face is threaded instead, which does
not read metaCtx at all. The wrong-key read remains live for any FUTURE metaCtx-carrier route
(§6 follow-on 3).

## 3. Pins — added (11) / flipped (1) / deleted (0)

**Added — the upcast falsifier + the base-leg control, per gated lane** (each: an upcast action
`{ level: <base>, upcastLevel: <paid> }` stamps the PAID level — a `spell.level` read or a
missing cfg line reddens; a base action `{ level: <base> }` stamps the base — the `?? level`
derivation leg, which no other pin covers):

1. `charmSpellUtils.metamagic-disadvantage.test.js` — new describe `upcast threading
   (fixpass#1260, CLA-312 face)`: falsifier paid 6 vs base 5 → `overchannelSpellLevel: 6`;
   base control → `5`. (The file's existing exact stamp pin :319 — spell-less fixture — stays
   green unmodified: the falsifier lives beside it.)
2. `holdMonsterHandler.test.js` — same pair (6/5), new describe after the failed-save lane.
3. `banishmentHandler.handle.test.js` — same pair (5/4), new describe (makeBanishmentAction's
   `...rest` carries the spell face).
4. `confusionHandler.test.js` — same pair (5/4), inside the existing `spell last attack
   tracking` describe.
5. `TashasLaughterModal.npc-saves.test.jsx` — upcast falsifier (prop `spellSlotLevel: 3` →
   row 3, vs the spell's disk base 1) + honest-absence control (prop absent → cfg value
   `undefined`; correction D's shape).

**Flipped (1) — the SaveAttackAoeModal falsifier:** `SaveAttackAoeModal.damage-resolution.test.jsx`
— the stamp test's fixture now mirrors the REAL arming producer (`overchannelSpellLevel: 5` —
an upcast vs Fireball's disk base 3; savePath.js:167 always carries the resolved level) and the
exact pin demands it on the row. The pre-existing pin could not stay byte-identical: the prop's
`= 1` floor (:1836, deferred per trace risk #3) means a prop-less fixture's row would carry the
fabricated 1 — pinning THAT would pin a fabrication, so the fixture carries a real payload level
instead. Mutant-proved (§4). The file's other tests (no stamp pins — census) are unaffected.

**All falsifiers are FIXTURE-LEVEL (controlled action shapes / props) — ZERO disk-row reads** —
no exposure to #1257's in-flight spells.json ownership (batch directive honored).

**Controls — run, green, UNMODIFIED:** #1256's landed pins (damageRollback.test.js — the 3
producer pins incl. cantrip-0 + unthreaded-absence; animalFriendshipHandler.test.js;
dominateHandler.person/beast/monster.test.js); the byte-identity canaries (stinkingCloudHandler.
test.js exact-row; slow/hypnoticPattern/maze/maze.edgeCases/greaseAreaSave.handle); #1214's
stamping pins (handleNpcSaveDamage.test.js + useLoggedDiceRollDamage.aoe-overlay.test.js);
#1248's 12-file scope remainder (s186-level-tails, gated-reaction, s121-spellcasting-mod,
ma0300/ma0305/ma0314/ma1120 counterspell, usage, savePath-single-target); the SP-002/CLA-086
lanes (useSimpleSpellHandlers.animalFriendship, cla086-upcast-slot, sp007-paid-slot-thread,
cla033-rider, skip-paid-gate, spellGates.animalFriendship); the lanes' OWN pre-existing exact
pins — confusion :343, holdMonster :287, metamagic-disadvantage :319, banishment edge-cases
:252, Tasha's npc-saves :159 — ALL green unmodified (their fixtures carry no spell/prop →
undefined → the producer's conditional face adds no key: the byte-identity law for the
spell-less shape, empirically re-proved here); SaveAttackAoeModal.monster-cone.test.jsx
(the `storeLastAttack: false` opt-out), SaveAttackAoeModal.overchannel.test.jsx (the prop
carrier + its verbatim ctx pin), the 5 sibling TashasLaughterModal suites. Repo-wide census of
`.storeSpellLastAttack).toHaveBeenCalledWith` confirmed NO other exact stamp pin exists in the
threaded lanes (the remaining 5 — sleetStorm/webAreaSave/faerieFire/resilientSphere/
prismaticSpray — are unthreaded lanes, untouched, byte-identical).

## 4. Mutant evidence (6/6 — all reverts applied at once, exactly the falsifiers red)

Method: backup → exact-line deletion of each cfg line (perl, whole-line match) → run →
cp-restore → `cmp` ×6 byte-identical (all verified; the mutants-1260 temp dir removed).

```
MUTANT RUN (6 cfg lines reverted: charmSpellUtils, holdMonsterHandler, banishmentHandler,
  confusionHandler, TashasLaughterModal, SaveAttackAoeModal; 6 test files):
  Test Files  6 failed (6)
       Tests  10 failed | 85 passed (95)
```

RED — exactly the 10 falsifiers: charm upcast + base-leg (2); holdMonster upcast + base-leg
(2); banishment upcast + base-leg (2); confusion upcast + base-leg (2); Tasha's upcast (1);
SaveAttackAoeModal damage-resolution (1). GREEN discrimination checks: Tasha's honest-absence
control stayed green (it pins `undefined` — an absent cfg line also yields undefined; correct);
every pre-existing exact pin stayed green (spell-less fixtures → undefined under AND without
the thread — they pin the absence law, not the stamp). Restore: `cmp` byte-identical ×6, then
the full 50-file scope re-run green (§5.5) + lint clean.

## 5. RAW vitest numbers (scoped, never the full suite)

```
1. AFFECTED lanes, gated six (13 files — charm ×5, holdMonster, banishment ×5, confusion ×2):
     Test Files  13 passed (13)
          Tests  163 passed (163)
       Duration  1.07s

2. MODAL batch, first pass (15 files — Tasha's ×6 + SaveAttackAoeModal ×3 + #1256 canaries):
     Test Files  1 failed | 14 passed (15)
          Tests  1 failed | 179 passed (180)
    → the ONE failure was this batch's own first-draft absence control (correction D — the
      `in`-check against the mocked cfg); corrected to the value-honesty shape, re-run:
     Test Files  9 passed (9)
          Tests  54 passed (54)
       Duration  3.98s   (the 9 modal files; the 14-passed remainder of run 2 included
                          damageRollback/stinkingCloud/AF/dominate ×3 — all green there)

3. AFFECTED post-restructure (22 files — the §1 run + all 6 Tasha's + 3 SaveAttackAoeModal):
     Test Files  22 passed (22)
          Tests  217 passed (217)
       Duration  4.28s

4. CONTROLS (#1256 pins + canaries + #1214 + #1248 scope + SP-002/CLA-086 lanes; 28 files):
     Test Files  27 passed (27)   Tests  401 passed (401)   Duration  1.93s
     Test Files   1 passed (1)    Tests   3 passed (3)      (cla086-upcast-slot — a path
                                                              typo in the 28-path list; run
                                                              separately, green)

5. FINAL CONSOLIDATED SCOPE (50 files = 22 affected + 28 controls, single run):
     Test Files  50 passed (50)
          Tests  621 passed (621)
       Duration  4.39s

6. npx eslint <the 12 edited files> --max-warnings 0
    → LINT_CLEAN (0 errors, 0 warnings)   [pre-fix run: 5 warnings — correction B/C; both
      classes fixed, re-verified clean]

7. node .opencode/plans/no-timers-guard.mjs
    → OK — 53 timer sites, all benign UI categories (no timers added).
```

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

1. **[S225 COMPLETION STATE — the queue line is DONE]** Every lane of the #1253 trace's staged
   plan is now landed: batch 1 (#1256) — producer + Animal Friendship + Dominate ×3; batch 2
   (this pass) — the gated six (Charm ×2 via one shared utils handler, Hold Monster + 2024 Hold
   Person via one shared handler, Banishment, Confusion both legs) + Tasha's modal +
   SaveAttackAoeModal. All 11 selector-upcastable save lanes thread the PAID slot level; the
   Counterspell resolver's priority-2 face (`resolveGatedSpellLevel`, MonsterCardModal) now
   resolves the PAID level for every player-lane cast on every threaded lane. The
   limitation-recording branch of #1248 §8.1 has had no factual basis since the trace — and
   the build is now complete, not just unblocked.
2. **[CLASS A CANDIDATE — deferred by trace risk #3, now ROW-OBSERVABLE] SaveAttackAoeModal's
   `overchannelSpellLevel = 1` prop floor (:1836).** This pass made the floor observable on the
   stamp row for any producer that omits the prop (the damage-resolution flip exists precisely
   because pinning the floor's 1 would pin a fabrication). Production exposure today: ZERO —
   the real producer always carries the resolved level (savePath.js:167) and monster-card rows
   skip the stamp (`storeLastAttack: false`). The validate-first treatment (remove the default,
   refuse-or-absent loudly) is the follow-up dispatch; it touches the destructure + the
   overchannel-ctx consumer, both out of this batch's scope.
3. **[INFORMATIONAL — out of fence] The charm runner `_metaCtx` wrong-key read is LIVE**
   (useSimpleSpellHandlers.js:556-557, censused at current bytes). The CLA-312 route makes it
   irrelevant to the stamp, but the gated pendings' CLA-086 carrier (`pending.metaCtx.slotLevel`)
   is still dropped by the runner metaOf on all five gated families — if a future pass ever
   wants the Animal-Friendship metaCtx-carrier shape, that forwarding fix is the work (the
   trace's rejected alternative route; 6 runner specs + 6 handlers).
4. **[INFORMATIONAL — carried from #1256 follow-on 5] confusionService.js:30's silent
   `|| spell.level`** — unchanged (out of fence). Its practical exposure is now moot for the
   stamp: the handler cfg resolves via the `action.spell` face on BOTH legs (trace risk #5 —
   the non-gated leg stamps correctly through the same face), and the service's own
   `spellSlotLevel` synthesis remains a base-read for any non-stamp consumer of it.
5. **[INFORMATIONAL] Tasha's handler lane (tashasLaughterHandler.js:173) unchanged per trace
   §5** — no upcast producer exists there (registry/GM dispatch); its level-face-free stamp is
   an honest base row (the resolver's attackName lookup is correct). The modal's
   `safeSlotLevel` floor (:168) also unchanged (trace §3 Class A note — maxTargets-only, out of
   this batch).
6. **[DATA NOTE — informational, #1257-adjacent] Hold Person 2024's upcast table** (the #1253
   §6.3 census-gap lane, now threaded) — whether its table is book-faithful remains the
   §8.2c-family data question; the threading is harmless either way (it stamps what the economy
   charged — trace §7 risk 8). No disk row was read by any pin in this pass.

## Files touched (fence audit)

TWELVE files, all in-fence (git diff verified — the working tree's other changes belong to
sibling passes; #1257's data files and #1259's lanes NOT touched):

- `src/services/automation/handlers/spells/charmSpellUtils.js` — helper + ONE cfg line (covers
  Charm Person + Charm Monster).
- `src/services/automation/handlers/spells/holdMonsterHandler.js` — helper + ONE cfg line
  (covers Hold Monster + 2024 Hold Person).
- `src/services/automation/handlers/spells/banishmentHandler.js` — helper + ONE cfg line.
- `src/services/automation/handlers/spells/confusionHandler.js` — helper + ONE cfg line (covers
  both legs).
- `src/components/char-sheet/modals/shared/TashasLaughterModal.jsx` — ONE cfg line + the dep
  array (correction C). Stacks on a clean file (no sibling hunks).
- `src/components/char-sheet/modals/shared/SaveAttackAoeModal.jsx` — ONE cfg line. Stacks on
  sibling #1247's ac_penalty guard hunk (:1352 — verified disjoint from the :2005 stamp hunk).
- `src/services/automation/handlers/spells/charmSpellUtils.metamagic-disadvantage.test.js` — 2 pins.
- `src/services/automation/handlers/spells/holdMonsterHandler.test.js` — 2 pins.
- `src/services/automation/handlers/spells/banishmentHandler.handle.test.js` — 2 pins.
- `src/services/automation/handlers/spells/confusionHandler.test.js` — 2 pins.
- `src/components/char-sheet/modals/shared/TashasLaughterModal.npc-saves.test.jsx` — 2 pins.
- `src/components/char-sheet/modals/shared/SaveAttackAoeModal.damage-resolution.test.jsx` — 1
  flip (fixture + pin).

NEVER edited (controls/prerequisites): damageRollback.js (the producer face is LANDED — no
change needed, fence honored), useSimpleSpellHandlers.js + every runner spec, spellGates.js,
the six spell services, savePath.js, MonsterCardModal.jsx/MonsterCardHelpers.js, all
`public/data/**` files, all campaign data. Git read-only (status/diff/show only — no
commit/checkout/stash). No timers, no data files, no campaign data (code-only lane —
test-campaign not needed).