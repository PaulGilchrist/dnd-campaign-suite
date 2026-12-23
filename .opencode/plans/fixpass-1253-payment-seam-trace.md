# fixpass #1253 — S222 payment-seam trace [#1248 §8.1a — the blocking first step]

**Queue line:** S222 — payment seam trace: for each selector-upcastable SAVE lane, where is the
slot PAID on upcast, does the charge carry the slot level, what would threading it into the
storeSpellLastAttack stamp require per lane, what does the Tasha's modal transport gap drop, and
why do the gated-lane services resolve BASE. Output: per-lane payment-seam map + threading-
feasibility verdicts — the owner scope call's input (§8.1: staged plan vs record the limitation).

**VERDICT: SEAM TRACED — #1248's BLOCKING QUESTION IS ANSWERED. Gated-lane upcasts ARE PAID at
the upcast slot (the economy charges the higher slot; the stamp-side context is what loses the
level). ZERO lanes are hard-blocked: every selector-upcastable lane is threadable-now, one
producer change (damageRollback.js config+row) plus per-lane config lines. TWO #1248 CLAIMS ARE
STALE (§6.1 Tasha's "G"/"= base"; §6.2 SaveAttackAoeModal "only action.spell.level = base") and
ONE CENSUS GAP IS FOUND (§6.3 — 2024 Hold Person is an 11th selector-upcastable spell, missing
from #1248's 10-spell list).**

Verify-first at current bytes throughout (content-grep + file reads + one data dump — no memory
adjudications). ZERO source/test/data/campaign edits — record-only, per the fence. Git untouched.
In-flight lanes #1251 (attackRiderHandler:802, saveAttackHandler:50, InlineChoiceModals) and
#1252 (giantAncestryTraits.js) are NOT storeSpellLastAttack callers (#1248 §5 repo-wide caller
scan) — this trace read none of them and wrote nothing.

---

## 1. The payment machinery (controls — read-only, current bytes)

**The producer face (CLA-312 H):** SpellDetailPopup.jsx:591-602 — `isUpcast = isUpcastable &&
Number(selectedUpcastLvl) !== spell.level`; `upcastLevel = isUpcast ? Number(selectedUpcastLvl)
: undefined`; `onCast({ ...spell, isUpcast, upcastLevel, ... }, metaCtx)`. The upcast selector
arms on the table faces only (computeIsUpcastable :130-139 — damage/heal/upcast_at_slot_level
tables + summon HP ladder; NEVER `higher_level` — same face as useSpellUpcastFlow.isUpcastable
:55-64). lookupFullSpell (execution/index.js:219-238) preserves the faces
(`{ ...spell, ...lookup }` — disk rows carry no isUpcast/upcastLevel keys, the spell-side wins).

**The three PAYMENT lanes — all pay through ONE face, `prepareSpellCast`
(spellPreparationService.js:1390-1471):**

- **(a) GATED CONFIRM** — createConfirmHandler (useConfirmableFlow.js:256-335). Sequence at
  confirm: `stampPaidSlotLevel(pending)` (CLA-086, :20-26 — stamps
  `pending.metaCtx.slotLevel = pending.spell.upcastLevel` when set and spell.level ≠ 0) →
  `prepareSpellCast(pending.spell, {}, { isUpcast, upcastLevel: pending.spell.upcastLevel,
  freeCastAuthorized })` (:274-281) → SP-005 unpaid-refusal gate (:288-292 —
  `resolveUnpaidConfirmRefusal`: an explicit `slotConsumed === false` refuses, zero writes,
  picker stays open) → `pending.slotConsumed = true` (:299) → applyFn → riders with
  `{ ...pending.metaCtx, slotLevel: paidSpellLevel(pending) }` (:109). The Skip lane refunds at
  the PAID level (`pending.spell?.upcastLevel || pending.spellLevel`, :380). Gates arm UNPAID
  (makePending — spellGateHelpers.js:100-122: `{ spell, spellName, spellLevel: spell.level,
  castingTime, ...extra }` — no metaCtx, no slotLevel; validates spell.level, throws on nullish).
- **(b) GENERIC NON-SORCERER** — handleNonSorcererCast (useSpellMetamagicGates.js:283-327):
  `prepareSpellCast(spell, metaCtx, { isUpcast, upcastLevel: spell.upcastLevel, ... })`
  (:308-321) → **SP-007 stamps BOTH carriers** (`stampPaidSlotLevelOn(metaCtx, upcastLevel)` +
  `stampPaidSlotLevelOn(result.metaCtx, upcastLevel)`, :322-323; helper :140-143 — stamps only
  when `!carrier.slotLevel && upcastLevel`) → `onExecute(result.modifiedSpell, result.metaCtx)`
  (:325). `modifiedSpell` = `{ ...spell, level: effectiveSpellLevel, baseLevel: spell.level }`
  when upcast (spellPreparationService.js:1449-1451) — **the paid level rides the spell's own
  `level` field**.
- **(c) SORCERER METAMAGIC** — useMetamagicHandler.handleConfirm → prepareMetamagicCast
  (:44-64): prepareSpellCast pays at `pending.spell.upcastLevel` (:45-57); the `:58-60`
  `metaCtx.slotLevel = upcastLevel` stamp lands on the LOCAL metaCtx — **dead for onExecute
  purposes** (prepareSpellCast snapshots `result.metaCtx = { ...metaCtx }` at :1393 BEFORE any
  caller-side stamp — the SP-007 comment at useSpellMetamagicGates.js:135-139 names exactly
  this). `onExecute(result2.modifiedSpell, result2.metaCtx)` (:96) — the paid level reaches
  downstream via `modifiedSpell.level` (lane (b)'s rewrite), NOT via metaCtx.slotLevel.

**The charge face:** consumeSpellResource (spellPreparationService.js:1257-1270) →
`isUpcast && !isFreeCast && !result.metaCtx._psionicUsed && effectiveSpellLevel !== spell.level`
→ `consumeUpcastSlot` (:1135-1143) — pays `spell_slots_level_${effectiveSpellLevel}`, decrements,
returns boolean → `result.slotConsumed`. Base casts pay `consumeBaseSlot` (:1193-1217) at
`spell_slots_level_${spell.level}`. **The charge carries the slot level in its KEY** (the
`spell_slots_level_N` bucket), and `effectiveSpellLevel = isUpcast && upcastLevel ? upcastLevel
: spell.level` (:1409) is the single resolution. `executeSpellCast` (execution/index.js:1114)
NEVER pays — payment is caller-side only, in all three lanes.

**DORMANT fourth face (census note):** useSpellUpcastFlow.handleUpcastConfirm (:112-127) — a
direct slot-decrement (`setRuntimeValue(playerName, slotKey, currentSlots - 1)`) +
`modifiedSpell = { ...pending.spell, level: upcastLevel }`. Its arming face `gateUpcast` has
ZERO production callers (repo grep: hook file + tests only), so `pendingUpcast` is never set in
production and SpellTargetPopups.jsx:55's `pendingUpcast &&` face never mounts. CharSpells.jsx:205
destructures it but only `buildUpcastLevels` is consumed (the slot-radio rows for
SpellDetailPopup). **The sole live upcast payment surface in the app is prepareSpellCast.**

**The stamp + resolver (controls — unchanged since #1248/#1214):** storeSpellLastAttack
(damageRollback.js:174-218) — config destructure (:175) has NO level face; the row (:182-215)
carries NO `spellLevel`/`overchannelSpellLevel`/`isCantrip`. resolveGatedSpellLevel
(MonsterCardModal.jsx:1982-1989) — priority `spellLevel` → `overchannelSpellLevel` →
`isCantrip === true` → `findMonsterSpell(attackName)?.level` (5e-then-2024 EXACT-MATCH) =
**BASE** for every storeSpellLastAttack row. Consumer: the GM Counterspell press lane
(MonsterCardModal.jsx:3247 `deps.resolveSpellLevel` → resolveMonsterGatedReaction);
MonsterCardHelpers.js:3101 default resolver reads `spellLevel ?? overchannelSpellLevel ?? 0`.
The #1214 stamped-row template: `overchannelSpellLevel: <resolved> ?? null`
(handleNpcSaveDamage.js:679-682 buildCounterspellStampFields; handleAoeDamage.js:117) — the
#1211 comment (MonsterCardModal.jsx:1971-1972) records that NO production lastAttack writer
stamps `spellLevel` (corrupt-row-only face) — **`overchannelSpellLevel` is the canonical stamped
face** for the staged plan.

## 2. Per-lane payment-seam map (lane → entry → payment face → context at the stamp call)

Lanes = the selector-upcastable SAVE spells at current bytes (§6.3 adds Hold Person-2024 as the
11th). Transport classes per #1248 §3: **(G)** gated picker lane, **(H)** CLA-312
`action.spell.upcastLevel` rides the action, **(M)** metamagic lane, **(X)** no face.

| Lane (spell · ruleset) | Entry (gate) | Payment face | Context AT the storeSpellLastAttack call | Paid level in scope? |
|---|---|---|---|---|
| **Charm Person** (5e+2024) | gateCharmPerson (spellGates.js:286) → pending 'charmPerson' | (a) createConfirmHandler → prepareSpellCast @ pending.spell.upcastLevel | charmSpellUtils.js:262 (via charmPersonHandler shell). action = charm service's: `spell` = pending.spell (**upcastLevel rides**, level=base); `spellSlotLevel` = **base** (service :174 `metaCtx?.slotLevel \|\| spell.level`; runner metaOf :556 spreads `p._metaCtx` — undefined on gated pendings); `metaCtx` = { characters, metamagicHeighten } — NO slotLevel | YES — via `action.spell.upcastLevel` (H). NO via metaCtx.slotLevel (runner drops the CLA-086 carrier) |
| **Charm Monster** (5e+2024) | gateCharmMonster (spellGates.js:303) | (a) same | charmSpellUtils.js:262 (via charmMonsterHandler shell). charmMonsterService.js:93 same idiom; runner :557 same `_metaCtx` shape | YES — via `action.spell.upcastLevel`. NO via metaCtx.slotLevel |
| **Hold Monster** (2024) / **Hold Person** (2024 — §6.3) | gateHoldMonster (spellGates.js:148) / gateHoldPerson (:196) | (a) same | holdMonsterHandler.js:165. action = holdMonsterService.js:19-31: `spell` = pending.spell (upcastLevel rides); `spellSlotLevel` = **base**; `metaCtx` = { holdMonsterTargets } — runner :549/:550 build bare objects (no slotLevel, no _metaCtx) | YES — via `action.spell.upcastLevel`. NO via metaCtx.slotLevel |
| **Banishment** (2024) | gateBanishment (spellGates.js:320) | (a) same | banishmentHandler.js:278. action = banishmentService.js:14-26: `spell` (upcastLevel rides); `spellSlotLevel` = **base**; `metaCtx` = { banishmentTargets } — runner :558 | YES — via `action.spell.upcastLevel`. NO via metaCtx.slotLevel |
| **Confusion** (5e+2024) | gateConfusion (spellGates.js:961) — extra carries spellSaveDc + metamagicHeighten, NOT slotLevel | (a) same | confusionHandler.js:161. action = runConfusion's areaAction (useSimpleSpellHandlers.js:197-203, :137-144): `spell` = pending.spell (upcastLevel rides); `metaCtx` = { targets, metamagicHeighten } — **pending.metaCtx.slotLevel dropped at the runner**; NO spellSlotLevel (no service on the G lane — executeHandler direct). Non-gated leg (handleConfusionEarly modalSpells.js:194-207 → confusionService.js:30 `metaCtx?.slotLevel \|\| spell.level`) fires ONLY when the gate refused (zero targets → handler refuses "No creatures"); there the generic-lane stamp makes it resolve paid | YES — via `action.spell.upcastLevel`. NO via metaCtx.slotLevel |
| **Animal Friendship** (2024) | gateAnimalFriendship (spellGates.js:1015) | (a) same | animalFriendshipHandler.js:156. action = animalFriendshipService.js:69-80: `spellSlotLevel` = **PAID** — runAnimalFriendship (useSimpleSpellHandlers.js:276-285) READS the CLA-086 carrier (`pending.metaCtx?.slotLevel \|\| pending.spellLevel`, SP-002) and forwards it as metaCtx.slotLevel into onExecute → executeSpellCast → handleAnimalFriendship (triggerSpells.js:291-293) → service. Handler validate-first guard :149-152 already reads `action.spellSlotLevel` for maxTargets | YES — `action.spellSlotLevel` IS the paid level (validate-first guarded) |
| **Dominate Beast/Monster/Person** (5e) | **NO gate** (absent from spellGateMap :1287-1351) → gateMetamagic fallthrough | (b) generic: prepareSpellCast + SP-007 both-carrier stamp; (c) metamagic: prepareSpellCast + modifiedSpell.level | dominateHandler.js:197. action = dominate*Service (e.g. dominatePersonService.js:64-70, :96-106): `resolveSlotLevel = metaCtx?.slotLevel \|\| spell.level` — (b): metaCtx.slotLevel = **paid** (SP-007); (c): undefined → `spell.level` = modifiedSpell.level = **paid** (effective rewrite). `action.spellSlotLevel` = **PAID both lanes**; `action.spell.upcastLevel` + `action.spell.level` (effective) also ride | YES — `action.spellSlotLevel` IS the paid level |
| **Tasha's Hideous Laughter** (2024) | **NO gate** (absent from spellGateMap — #1248's "G" class is WRONG, §6.1) | (b)/(c) same as dominate | **TashasLaughterModal.jsx:228** (the MODAL stamps itself — the service always returns a modal; the handler lane tashasLaughterHandler.js:173 is registry/GM-dispatch only, no upcast producer). payload.spellSlotLevel (tashasHideousLaughterService.js:7, :26) = **PAID both lanes** ((b): stamped metaCtx.slotLevel; (c): modifiedSpell.level). Modal prop `spellSlotLevel` in scope at the stamp; the cfg (:228-234) OMITS it. payload.action = { name, automation } — **NO spell face** (§3) | YES — the `spellSlotLevel` prop IS the paid level (at the modal stamp call) |
| **SaveAttackAoeModal family** (Fireball-family AoE save-damage; #1248 §5 deferral) | no gate — executeSpellCast → handleSavePath → handleAoE (savePath.js:197-227) | (b)/(c) same | **SaveAttackAoeModal.jsx:2000-2008** cfg (casterName/spellName/saveType/saveDc/attackScope/spellSchool) — NO level face. BUT the payload NOW carries `overchannelSpellLevel: slotLevel` (savePath.js:167 — slotLevel = `metaCtx?.slotLevel \|\| spell.level` :206 = **PAID** in the player upcast lane, both payment lanes); modal prop at :1836 (`= 1` default — fabricating floor, §7 risk). `action.spell` = fullSpell (disk row — BASE; the bewitching leg :49 reads `action.spell.level` = base — rider-side inconsistency, noted not stamp) | YES — the `overchannelSpellLevel` prop IS the resolved/paid level (payload work ALREADY DONE, §6.2) |

**Condition-only AoE family** (buildConditionOnlyAoePopup savePath.js:109-138 → AOEConditionModal,
#1248 table #37): payload carries NO slot face — but no family member is selector-upcastable
(Tasha's-2024 rides its own modal). No work, no exposure.

## 3. The Tasha's modal transport gap — what it drops, where the level rides instead

**Drops:** `payload.action` = `{ name, automation: { type: 'tashas_laughter' } }`
(tashasHideousLaughterService.js:13) — **NO `spell` key**. Any consumer of the payload action
cannot read `action.spell.upcastLevel`/`level`; the only slot face in the payload is
`spellSlotLevel` (:26).

**Where the level rides instead:** `payload.spellSlotLevel = metaCtx?.slotLevel || spell.level`
(service :7) — and at current bytes that resolves **PAID** in both payment lanes: (b) the
generic lane stamps `metaCtx.slotLevel` (SP-007) before onExecute; (c) the metamagic lane's
`result2.metaCtx` lacks the stamp (pre-stamp snapshot, §1c) but `spell` = modifiedSpell whose
`level` IS the effective (paid) level. The modal consumes it ONLY for the target cap
(TashasLaughterModal.jsx:168-169 — `safeSlotLevel` → `maxTargets`); the modal's OWN stamp
(:228-234) omits the in-scope prop. **The remaining gap is not the transport — it's the modal
stamp line.**

**#1248 §8.1d correction:** "the true slot never reaches the modal" / "spellSlotLevel prop (=
base)" held only under #1248's gated ("G") classification of Tasha's — and Tasha's is NOT gated
(no key in the exhaustive spellGateMap, spellGates.js:1287-1351; the G class in #1248 §3 covered
charm/hold/banishment/confusion/animalFriendship only). The base reading was a mis-classification
artifact, not a live gap. What DOES remain true: the spell-face drop (§3 above) — which matters
only for a hypothetical handler-lane consumer of the payload action; the live handler lane
(tashasLaughterHandler.js:173, registry dispatch — GM/monster card) has NO upcast producer
(monster casts pay no selector level), so its level-face-free stamp is an honest base row
(the resolver's attackName lookup is CORRECT there), not an under-level.

**Class A note (not this pass's fence):** the modal's `safeSlotLevel` floor
(TashasLaughterModal.jsx:168 — `Number.isFinite(spellSlotLevel) ? spellSlotLevel : 1`) fabricates
level 1 for maxTargets on a missing prop; unreachable in production (the service throws
validate-first when both slot faces are missing, tashasHideousLaughterService.js:3-6). The
:167 comment's "producer floor in tashasHideousLaughterService.js:3" reference is stale — the
producer now throws, it has no floor.

## 4. Why the gated-lane services resolve BASE

One idiom across the family — every gated-lane service synthesizes
`slotLevel = metaCtx?.slotLevel || spell.level`: charmPersonService.js:174,
charmMonsterService.js:93, holdMonsterService.js:19, banishmentService.js:14,
confusionService.js:30 (non-gated leg), dominatePersonService.js:69 (family twin),
animalFriendshipService.js:69. **The services synthesize from the metaCtx their CALLER hands
them — and the gated confirm runner's `metaOf` builders never forward the CLA-086 carrier:**

- The confirm lane stamps the paid level onto `pending.metaCtx.slotLevel`
  (useConfirmableFlow.js:20-26, before applyFn).
- The runner specs (useSimpleSpellHandlers.js) then build the service metaCtx FRESH:
  - charmPerson (:556) / charmMonster (:557): `{ ...(p._metaCtx || {}), charmPersonTargets,
    characters }` — **`_metaCtx` (underscore) is a DIFFERENT KEY**, set only by
    queueSorceryMetamagic on 'metamagic' pendings (useSpellMetamagicGates.js:443); gated
    pendings (makePending — spellGateHelpers.js:115-121) never carry it → the spread is empty.
  - holdMonster (:549) / holdPerson (:550): `{ holdMonsterTargets: toArray(r) }` — bare.
  - banishment (:558): `{ banishmentTargets: toArray(r) }` — bare.
  - confusion (runConfusion :197-203): `{ targets, metamagicHeighten }` — bare.
- `pending.spell` IS the original spellbook row — `level` = base; `upcastLevel` rides it
  (CLA-312) but **no service reads `spell.upcastLevel`** — the `|| spell.level` leg resolves
  base.

So: **the economy CHARGED the upcast slot** (prepareSpellCast at `pending.spell.upcastLevel`,
§1a) **while the stamp-side context resolved base** — the payment and the resolution disagree on
the gated lanes, and the disagreement is exactly the under-level exposure #1248 §8.1 named.
**Animal Friendship is the in-family exception**: runAnimalFriendship (:276-285) reads the CLA-086
carrier (`pending.metaCtx?.slotLevel || pending.spellLevel`, SP-002 — the fix#341 comment names
the double-drain it prevents) and forwards it as `metaCtx.slotLevel` into onExecute → its service
resolves PAID → `action.spellSlotLevel` = paid. It is the proven shape the other five lanes lack.

## 5. Per-lane feasibility verdicts

**Producer prerequisite (ALL lanes):** damageRollback.js:174-218 — the config destructure (:175)
and the row (:182-215) carry NO level face, so NO caller can carry one today (#1248 §8.4
confirmed). Threading requires ONE additive producer change: an optional `overchannelSpellLevel`
config field stamped onto the row as `?? null` (the #1214 honest-null idiom —
handleNpcSaveDamage.js:682; `overchannelSpellLevel` is the canonical stamped face per the #1211
comment, MonsterCardModal.jsx:1971-1972; the resolver reads it at priority #2, :1985). Additive
= byte-identical for the ~34 unthreaded call sites (absent → null → resolver falls through to the
attackName lookup = today's behavior). Cantrip 0 would ride honestly (all 11 lanes are level 1+,
but the shape must not fabricate).

**Per-lane:**

| Lane | Verdict | Source at the stamp call | Seam work required |
|---|---|---|---|
| Animal Friendship | **threadable-now** | `action.spellSlotLevel` (PAID; validate-first guarded handler-side :149-152) | cfg line only |
| Dominate ×3 | **threadable-now** | `action.spellSlotLevel` (PAID both payment lanes) | cfg line ×3 |
| Tasha's (modal stamp) | **threadable-now** | `spellSlotLevel` prop (PAID, in scope at :228) | cfg line in the modal |
| SaveAttackAoeModal family | **threadable-now** | `overchannelSpellLevel` prop (resolved/paid; payload work ALREADY DONE — §6.2) | cfg line in the modal |
| Charm Person / Charm Monster | **threadable-now** | `action.spell.upcastLevel ?? action.spell.level` (CLA-312 face rides the action; the producer sets upcastLevel iff upcast, so the `??` chain IS the paid level — the #1248 §8.1b-named handler-lane established face, blockChecks.js:322 / counterSpellHandler.js:49 convention) | cfg line ×2 — **OR** blocked-on-seam if threading via `metaCtx.slotLevel` instead: the runner metaOf reads `p._metaCtx` (wrong key) — a runner fix (forward `pending.metaCtx?.slotLevel`) would be required first |
| Hold Monster / Hold Person | **threadable-now** | `action.spell.upcastLevel ?? action.spell.level` (same) | cfg line — same runner-seam alternative as charm |
| Banishment | **threadable-now** | same | cfg line — same alternative |
| Confusion | **threadable-now** | same | cfg line — same alternative |
| Tasha's (handler lane, tashasLaughterHandler.js:173) | **no-op — honest absence** | registry/GM-dispatch lane; no upcast producer exists (monster casts pay no selector level) | nothing — the base row is correct there; do NOT thread a face that no producer pays |

**No lane is hard-blocked-on-seam.** The only seams that BLOCK a threading route are the
metaCtx-carrier routes on the five gated lanes (charm ×2, hold, banishment, confusion) — and the
CLA-312 `action.spell.upcastLevel` face bypasses every one of them, because the service's
`spell,` passthrough carries the producer face untouched from pending.spell to the handler.

## 6. Corrections to #1248 (verify-first findings at current bytes)

### 6.1 Tasha's is NOT gated — the "G" class and the "= base" claim are stale
#1248 §3 #23 classified Tasha's context as "G" and §8.1d concluded "the true slot never reaches
the modal (spellSlotLevel = base)". The exhaustive gate map (spellGates.js:1287-1351) has NO
Tasha's key — the spell rides the generic (b) / metamagic (c) lanes, where the service resolves
`metaCtx?.slotLevel || spell.level` = PAID in both lanes (§3 above). The modal receives the paid
level today; what it omits is putting the in-scope prop into its own stamp cfg.

### 6.2 SaveAttackAoeModal — the caller-side payload work is ALREADY DONE
#1248 §5/§8.1e characterized the lane as "context carries only `action.spell.level` = base,
armed from savePath.js:146" with threading = "caller-side payload work at the arming producer".
At current bytes the arming producer (buildSaveAttackAoePopup, savePath.js:140-171) carries
`overchannelSpellLevel: slotLevel` (:167) where `slotLevel = metaCtx?.slotLevel || spell.level`
(:206) — the resolved/paid level for every player-lane cast — and the modal receives it as the
`overchannelSpellLevel` prop (:1836). The `action.spell` face is still base (fullSpell disk row;
the bewitching leg :49 reads it), but the LEVEL face the stamp needs now rides the payload.
Remaining work: one cfg line at the modal's stamp (:2000-2008) + the producer change (§5). The
#1248 deferral is moot — the seam it named no longer exists.

### 6.3 CENSUS GAP — 2024 Hold Person is an 11th selector-upcastable spell
Data dump at current bytes (public/data/2024/spells.json): Hold Person (2024) authors
`upcast_at_slot_level: { "2": "1 target", "3": "2 targets", … "9": "8 targets" }` — a real
ladder (>1 keys → computeIsUpcastable arms the selector). #1248's 10-spell list (5e: Confusion,
Dominate ×3, Charm ×2; 2024: Animal Friendship, Banishment, Confusion, Tasha's, Hold Monster,
Charm ×2) OMITS it. 5e Hold Person is text-only (no table → not upcastable in-app — correct).
The 2024 Hold Person rides the SAME gated lane as Hold Monster (gateHoldPerson → the
triggerHoldMonster service → holdMonsterHandler.js:165; runner spec `holdPerson`
useSimpleSpellHandlers.js:550, bare metaOf) → **same verdict as Hold Monster: threadable-now**.
Whether its table is book-faithful is a §8.2c-family data question (the 2024 PHB Hold Person does
scale targets on upcast, so unlike the §8.2c candidates this table may be correct — owner/data
lane to confirm); the payment-seam census is table-face-agnostic: the selector arms, the payment
is real (§1a), the exposure is real.

## 7. Staged-plan sketch + risk faces (the owner scope call's input)

**The plan (per #1248 §8.1's shape, now unblocked — payment proven first, stamp second):**

- **Step 0 — producer (the only shared-file edit):** damageRollback.js storeSpellLastAttack —
  add optional `overchannelSpellLevel` to the config destructure + the row, stamped
  `?? null` (#1214 honest-null; cantrip 0 rides; absent → null → resolver falls through =
  byte-identical for unthreaded lanes). Pin: damageRollback.test.js (the stamper's own suite).
- **Step 1 — Animal Friendship** (the proven shape): cfg `overchannelSpellLevel:
  action.spellSlotLevel` — the paid level, already validate-first guarded handler-side.
- **Step 2 — Dominate ×3**: cfg from `action.spellSlotLevel` (service-resolved = paid in both
  payment lanes). Three handler files, one idiom.
- **Step 3 — Tasha's modal**: cfg from the in-scope `spellSlotLevel` prop (the payload always
  carries it — the service throws validate-first upstream). The handler lane gets NOTHING (no
  upcast producer — honest absence, §5).
- **Step 4 — SaveAttackAoeModal**: cfg from the in-scope `overchannelSpellLevel` prop. The
  player lane always passes the resolved level (savePath.js:167); monster-card rows opt out of
  the stamp (`storeLastAttack: false`, MA-0031 comment SaveAttackAoeModal.jsx:1840-1842).
- **Step 5 — the gated five** (charm ×2, hold monster, hold person, banishment, confusion):
  handler cfg from `action.spell.upcastLevel ?? action.spell.level` — the CLA-312 face that
  already rides every one of these actions (#1248 §8.1b's handler-lane established face). NO
  runner changes required. **Owner's alternative** (same outcome, more shared-lane churn): fix
  the five `metaOf` builders to forward `pending.metaCtx?.slotLevel` (the CLA-086 carrier) — the
  services' existing idiom then resolves paid, and the handler cfg reads `action.spellSlotLevel`
  (the Animal Friendship shape). The CLA-312 route touches 6 handler files; the carrier route
  touches 6 runner specs + 6 handler files. Recommend the CLA-312 route (less churn, no shared
  runner-spec surface).
- **Step 6 — controls:** the resolver + #1211/#1209 guards stay armed (stamped rows are read at
  priority #2; unthreaded lanes unchanged). Per-lane pins at the fixed lanes' test files.

**Risk faces:**

1. **Shared producer file** (damageRollback.js) — 39 call sites ride it; the change is additive
   and honest-null, but it is THE single point where a mistake reaches every lane. The
   damageRollback.test.js suite is the pin.
2. **The metamagic lane's dead stamp** (useMetamagicHandler.js:58-60) — the staged plan must NOT
   rely on it (pre-stamp snapshot, §1c); lane (c)'s paid level arrives via `modifiedSpell.level`.
   Lane (b)'s SP-007 both-carrier stamp is the live metaCtx carrier. If a future pass "fixes" the
   dead stamp by moving it pre-prepare, the carriers change shape — note, don't touch.
3. **SaveAttackAoeModal prop default `= 1`** (:1836) — a fabricating floor for any future
   stamping producer that omits the prop (Class A candidate, validate-first family). The cfg
   threading reads the prop as-is; the floor is a separate follow-up, NOT this plan's work.
4. **Tasha's modal `safeSlotLevel` floor** (:168) + **counterSpellHandler.js:49/:162 `|| 3`
   tails** (#1248 §8.3a — still present at current bytes) + **MassSuggestionModal `|| 6`**
   (#1248 §8.3b — Mass Suggestion is not upcastable in-app, no exposure): all reported, none
   fixed here (out of fence).
5. **Confusion's dual path** — the G-lane runner is the live path; the non-gated
   handleConfusionEarly → confusionService leg fires only on a zero-target gate refusal (the
   handler then refuses "No creatures"). confusionService.js:30 has NO validate-first throw (the
   silent `|| spell.level` idiom the rest of the family grew guards against) — noted, out of
   scope; if Step 5 threads the handler cfg, the non-gated leg stamps the same cfg and resolves
   correctly via the same `action.spell` face (the service's `spell,` passthrough carries
   upcastLevel there too).
6. **Gated skip/refund consistency** — createSkipHandler already refunds at the paid level
   (useConfirmableFlow.js:380); stamping the paid level makes the ledger and the chronicle agree.
   No refund changes.
7. **In-flight fences** — #1251 (attackRiderHandler, saveAttackHandler, InlineChoiceModals) and
   #1252 (giantAncestryTraits.js) own copy faces, not stamp faces; disjoint from every file this
   plan touches. No overlap.
8. **The 2024 upcast-table data candidates** (#1248 §8.2c — Animal Friendship/Banishment/Tasha's/
   Hold Monster/Charm ×2 tables vs singular descriptions; + the new Hold Person-2024 table, §6.3)
   — if any table is ruled fabricated, the selector disarms for that spell and its lane drops out
   of the exposure (the base row becomes correct). That ruling is the DATA lane's; this plan's
   threading is harmless either way (it stamps what the selector offered the player, which is what
   the economy charged).

**§8.1's binary, answered:** BUILD THE STAGED PLAN. The blocking seam is traced and clean — the
gated lanes pay real upcast slots (SP-005 refuses unpaid; the skip lane refunds at the paid
level), the charge carries the level in its bucket key, and every lane's paid level is in scope at
its stamp call (four via `action.spellSlotLevel`/prop faces already, five via the CLA-312
`action.spell.upcastLevel` face that rides untouched). No lane's selector is cosmetic; the
limitation-recording branch (§8.1's alternative) has no factual basis left.

## Files touched (fence audit)

**NONE** beyond this record. Zero source, zero test, zero data, zero campaign data. Git read-only
(no git commands run — all verification was content-grep + file reads + one read-only data dump
of public/data/*/spells.json for the §6.3 table check). Controls cited (resolver/producer/stamper
faces) were read at current bytes, not run — the #1248 §7 control run (228/228) pinned them green
at the pass before last; no file changed since in a way this trace touches.
