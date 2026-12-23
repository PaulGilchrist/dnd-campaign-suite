# fixpass #1171 — S91: the casting_time synth-tail family (metamagic + MassSuggestion)

**Queue item:** S91 (`.opencode/plans/test-maintain-bugs.md:106`), the F2 remainder of #1151's casting_time family (#1151 F2 follow-on, `.opencode/plans/fixpass-1151-casting-time-tails.md:93`).
**Scope (MAY TOUCH):** `useActionSpellMetamagic.js` · `MassSuggestionModal.jsx` + co-located tests + this plan file.
**Family context reused:** #1151's INERT census method (face [a]), the bane guarded-const idiom (face [b]), and the bless envelope-first sequencing lesson. No parallel systems.

---

## 0. The three faces (verified at CURRENT bytes)

| # | File:line | Tail | Lane |
|---|---|---|---|
| F-a | `useActionSpellMetamagic.js:269` | `castingTime: attack.castingTime \|\| 'Action'` | `resolveSpellDamage` — sorcerer DAMAGE-click metamagic queue |
| F-b | `useActionSpellMetamagic.js:368` | `castingTime: spell.casting_time \|\| 'Action'` | `queueSpellAttackMetamagic` — sorcerer SPELL-ATTACK-click metamagic queue |
| F-c | `MassSuggestionModal.jsx:470` | `castingTime: castingTime \|\| 'Action'` | `handleCreatureSelectionConfirm` → `consumeMassSuggestionSlot` → the `type:'spell'` cast log row |

NOTE (per the dispatch): `useActionSpellMetamagic.js` carried #1137/S37's landed dead-prop removal — read at current bytes; the hook's destructure (:104-116) has neither `handleDamageClick`/`exhaustionPenalty`/`buildCtxSync`/`popupHtml` (CharActions.jsx:615-618 records the removal). Not attributed to this pass.

---

## 1. Per-face census

### The consumer graph of `pendingActionMetamagic` (F-a + F-b)

The `pendingActionMetamagic` shape (`{ spellName, spellLevel, castingTime, _currentSP, isPsionic, psionicCost, action }`) is a LOCAL `useState` in `useActionSpellMetamagic`. Its COMPLETE consumer graph:

- **Sole shape reader:** `ActionMetamagicHost` (`CharActionSpellPopups.jsx:104-115`) — forwards ONLY `spellName`→`spell.name`, `spellLevel`→`spell.level`, `_currentSP`→`_metamagicCurrentSP`, `isPsionic`→`_isPsionicSpell`, `psionicCost`→`_psionicCost` to `MetamagicPopup`. **It never reads `castingTime`.**
- **`MetamagicPopup`** (`popups/MetamagicPopup.jsx`) — receives `{ name, level }`; zero `castingTime` reference (grep-verified).
- **`handleActionMetamagicConfirm` / `handleActionMetamagicSkip`** — read `pending.psionicCost` / `pending.spellName` / `pending.action` only; never `castingTime`.
- The cast's own log row is stamped SEPARATELY by `logGenericSpellCast` (`execution/index.js:364`, `castingTime: spell.casting_time` — the bare passthrough off the cast row), a different lane entirely.

**Disambiguation from the picker lane:** the `pending.castingTime` READS in `useConfirmableFlow.js:288/341`, `useTwoStageHandlers.js`, `useCustomHandlers.js`, `useMultiTargetHandler.js`, `useSimpleSpellHandlers.js:375` read the **useSpellMetamagicFlow PICKER pending** (`useSpellMetamagicFlow/index.js:16` instantiates its own `useConfirmableFlow`; the picker pending is stamped from the DISK row bare at `spellGateHelpers.js:119` / `useSpellMetamagicGates.js:104/121/381/422` — no synth tail). That is a DIFFERENT pending object from `pendingActionMetamagic`. #1151's census table row ("metamagic hooks read pending.castingTime — separate lane") is re-confirmed: those readers are NOT consumers of `pendingActionMetamagic.castingTime`.

**Census verdict (F-a + F-b): INERT — ZERO consumers of `pendingActionMetamagic.castingTime` anywhere** (exhaustive non-test `castingTime` grep + `pending(\?)?\.castingTime` grep + bracket/destructure check). This is the #1151 face [a] census class (the buff-row `castingTime` was INERT → RETIRED).

### Upstream-producer check (the #1151 bless lesson) — F-a is ENTANGLED

- **F-b (`spell.casting_time`):** `spell` is the spellbook row from `playerStats.spellAbilities.spells`. Both enrichers — `finalizeSpellList` (5e, `spellCalc.js:530-548`) and `remapSpellRow` (2024, `spellCalc2024.js:771-812`) — do `cloneDeep(spellDetail)` of the DISK row, so a KNOWN spell's row carries `casting_time`. The tail therefore fires only on unknown/bare rows → **corrupt-only** on this face.
- **F-a (`attack.castingTime`, camelCase):** the production attack row is built by `resolveActionSpellRow` (`CharActions.jsx:56-70`): `attackItem = { ...spell, type:'Action', hitBonus, saveDc, saveType, saveSuccess, damage, damageType }`. The spread copies the disk clone's **snake_case `casting_time`** — camelCase `castingTime` is **NEVER stamped on any production attack row** (the weapon-attack twin `{ ...attack }` at :709 likewise carries no `castingTime`). Therefore **`attack.castingTime` is `undefined` on EVERY healthy damage-lane cast → the `|| 'Action'` tail fires on EVERY healthy cast.** This is the #1151 bless entanglement class (an upstream envelope that never stamps the field). The camelCase `castingTime` on the attack row exists ONLY in the test fixture (`useActionSpellMetamagic.test-utils.js:27 makeAttack`), a shape production never produces.

**Consequence:** GUARD is the WRONG valve for F-a — a guard would cry wolf (loud `console.error`) on every healthy cast and blank a field nobody reads. The field is INERT, so the #1151 face [a] valve governs: **inert → RETIRE** (delete the fabricated field; the honest-absence extreme — the field never exists). RETIRE also removes F-a's always-firing fabrication outright. F-b shares the same INERT shape → RETIRE both for a uniform pending shape (guarding one lane and retiring the other would leave the shape divergent).

### Disk-authorship census (F-c context + the family)

Verified by script against both datasets (read-only):
| Row | 5e `public/data/spells.json` | 2024 `public/data/2024/spells.json` |
|---|---|---|
| Mass Suggestion | `casting_time: "1 action"` ✓ | `casting_time: "Action"` ✓ |

Whole-file: 5e authors `casting_time` on **341/341** rows; 2024 on **393/394** (one row silent — a disk-data observation only, S59 territory, READ-ONLY, not acted on). The disk rows AUTHOR the field → any tail that fabricates it is masking a corrupt row upstream.

### F-c census — feeds a LOG ROW (display), producer always stamps the prop

- **What the tail feeds:** `consumeMassSuggestionSlot` stamps `castingTime` onto the `type:'spell'` cast log row (`MassSuggestionModal.jsx:52`) → `LogSpellEntry.jsx:25` renders `entry.castingTime` (display/audit only; `prepareSpellCast` never receives it — no mechanic byte).
- **Upstream producer check (the decisive valve):** the sole production producer of the `castingTime` prop is `modalSpells.js:77` — `castingTime: spell.casting_time || 'Action'` — stamped onto the chooser payload (`handleMassSuggestion`), transported via modal state (`CharActionModals.SecondaryModals.jsx:130-135`) into the prop. **The producer ALWAYS stamps the prop** (disk value on a healthy row), so the modal's `|| 'Action'` tail **never fires on a healthy cast** — the #1151 bless entanglement check **PASSES** (the envelope DOES stamp the field). Guarding is therefore SAFE (no blanking, no crying-wolf on the healthy lane); the tail only fires on payload-shape drift (a missing key).
- **The producer's OWN tail is the corrupt-row sibling:** `modalSpells.js:77` fabricates `'Action'` on a corrupt cast row, UPSTREAM of the modal guard — so a corrupt row still logs `'Action'` (a live Class D false-claim) that the modal's guard cannot see. Fixing the producer is fence-external (queued follow-on §4.1). The producer test already flags the tail: `modalSpells.massSuggestion-pay-at-confirm.test.js:244-245` ("The casting_time `|| 'Action'` tail is a DIFFERENT family — not slot-level, untouched here").

**Census verdict (F-c): corrupt-only / payload-drift-only, feeds a display log row, producer stamps the prop → GUARD per the landed idiom** (validate-first + loud `console.error` + honest absence; the slot spend + saves proceed — the #1151[b] bane valve: the log field is display-only, refusing the whole cast over it would be disproportionate).

---

## 2. The fixes

### F-a + F-b — RETIRE (the #1151 face [a] valve: inert → retire)

`useActionSpellMetamagic.js`: the `castingTime:` line DELETED from BOTH `setPendingActionMetamagic` shapes (resolveSpellDamage + queueSpellAttackMetamagic), each replaced by a census comment recording the INERT verdict + (for F-a) the always-firing entanglement. The pending shape now carries `{ spellName, spellLevel, _currentSP, isPsionic, psionicCost, action }` — no `castingTime`. No guard, no console noise: the field fed nothing, so its honest absence is total retirement, not guard-into-blankness.

### F-c — GUARD (the #1151[b] bane guarded-const shape)

`MassSuggestionModal.jsx:464-490`: the `castingTime || 'Action'` tail RETIRED → a validate-first guard (`if (!castingTime) console.error(...)`) + the bare passthrough `castingTime: castingTime`. Healthy payload (prop present): the disk value passes VERBATIM (byte-identity control). Missing-prop payload (drift): loud guard + the cast log row omits `castingTime` (the key carries `undefined` → JSON-serializes away → `LogSpellEntry` renders an empty slot — the fleet's bare-passthrough log shape, `execution/index.js:364` precedent); the slot spend + saves proceed. The out-of-scope `slotLevel || 6` sibling tail (:487, slot-level family, producer-guarded by `modalSpells.js:56-59`) is LEFT UNTOUCHED (scope discipline — S91 is the casting_time family).

---

## 3. Pin flips / additions (strongest-form; flip, never delete-to-pass)

### `useActionSpellMetamagic.castClick.test.js` (the F-a damage lane)
- **FLIP** `:181` — was `expect(pending.castingTime).toBe('1 Action')`, satisfied ONLY by the retired tail (the `makeAttack` fixture's `castingTime: '1 Action'` is now a **deletion falsifier**: the value exists on the attack row and provably no longer rides the pending). New: `expect(pending).not.toHaveProperty('castingTime')` + the flip record in a comment.

### `useActionSpellMetamagic.attackClick.test.js` (the F-b attack lane)
- **FLIP** the `it.each` pair (`:253-283`) — case 1's old expected `castingTime: '1 Bonus Action'` and case 2's old `castingTime: 'Action'` (**a fabrication blessing** — "castingTime falls back to 'Action' when the spell has no casting_time") both DELETED from the expecteds; a shared `expect(pendingActionMetamagic).not.toHaveProperty('castingTime')` added. Case 1's `spell.casting_time: '1 Bonus Action'` fixture is KEPT as a **deletion falsifier**; case 2 re-labelled to the retired truth (the pending carries NO castingTime even when the spell has none — never fabricated). Both cases now prove the field is gone regardless of input.
- **Header comment** (`:9-11`) updated — the stale "queues ... from the SPELL object (spell.level / spell.casting_time ...)" now records the retire (the field rode NEITHER spell.casting_time nor attack.castingTime; INERT).

### `useActionSpellMetamagic.confirm.test.js` — UNCHANGED
Its `:61` fixture (`castingTime: spell.casting_time` on the attack row) carries NO assertion on the pending's castingTime — it is a natural deletion falsifier; left as-is (minimal-diff discipline).

### `MassSuggestionModal.pay-at-confirm.test.jsx` (F-c)
- **HEALTHY control KEPT green:** the CONFIRM test's `castingTime: 'Action'` prop fixture (`:101`) → log-row pin (`:173`) is the byte-identity control (prop present → disk value verbatim). Untouched, green.
- **ADDED** a corrupt-payload face: `castingTime: undefined` prop → exact guard-message pin (`expect.stringContaining('carries no castingTime')`) + the cast log row's `castingTime` `toBeUndefined()` + the slot spend proceeds (`prepareSpellCast` called) + the save/charmed lane still resolves (`addExpiration` with the charmed effect). Proves honest absence + no fabricated "Action" + the cast is unaffected.

### Controls run green (the #1151 landed pins in adjacent lanes)
`blessService.test.js` · `baneService.test.js` · `baneService.sp011-save-dc.test.js` · `protectionFromEvilAndGoodHandler.test.js` · `useSimpleSpellHandlers.bless-bane-sp011.test.js` — all green (run 4). The `modalSpells.massSuggestion-pay-at-confirm.test.js` producer pin (disk value verbatim) green (run 4) — unaffected by the modal-side guard.

---

## 4. RAW verification numbers (every run; re-confirmed at the committed state)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | useActionSpellMetamagic family (aoeClick/attackClick/castClick/confirm/modalRouting/skip/base — #1137/S37 landed pins as controls) | 7 | 50 | 0 |
| 2 | MassSuggestionModal family (base/pay-at-confirm/saveResults/save-dismissed/retire-echo) | 5 | 24 | 0 |
| 3 | metamagic-lane spell-cast consumers (CharActionSpellPopups ×5 + MetamagicPopup + CharActions.spellRendering/spellDisplay real-hook) | 8 | 71 | 0 |
| 4 | MassSuggestion producer control + `earlyReturns-generic.test.js` canary + #1151/#1156 adjacent-lane controls (bless/bane/pEAG/sp011/bless-bane-sp011) | 7 | 98 | 0 |

- `npm run lint` (full): **clean — exit 0, zero warnings.** NOTE: the FIRST lint invocation hit a foreign transient — `ENOENT ... CreatureTargetPopups.aura-of-purity-copy.test.jsx` (a file that exists nowhere on disk, was never git-tracked, is referenced nowhere, and is NOT in this fence; `CreatureTargetPopups.jsx` shows modified by a foreign in-flight lane, dir mtime mid-lint). A file created+deleted during ESLint's directory enumeration. Re-run: clean. **Reported as foreign; not fixed.**
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no timers added; the modal's existing animation-close `setTimeout`s are pre-allowlisted).
- Full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).
- **Fence audit:** the orchestrator made a bulk checkpoint commit `bd8017f6b` ("Test bug fix", 254 files — all in-flight lanes' accumulated work) MID-FLIGHT, which captured this pass's 5 files. `git diff` against HEAD is therefore empty; verified instead by **disk == HEAD (0-line diff) for all 5 fenced files** + the commit's per-file stat (useActionSpellMetamagic.js +27, MassSuggestionModal.jsx +20, the 3 test files). No file outside the fence was touched by this pass. The only uncommitted items are the 2 orchestrator-owned plan files (`test-maintain-bugs.md` / `test-maintain-gated.md`), untouched here.

---

## 5. Follow-ons triaged per the charter

1. **F-1 — `modalSpells.js:77` producer tail → Class C (family extension), auto-dispatch candidate (fence-external).** The MassSuggestion PRODUCER's own `castingTime: spell.casting_time || 'Action'` tail is the corrupt-row sibling of this pass's F-c guard: it fabricates `'Action'` on a corrupt cast row UPSTREAM of the modal guard, so a corrupt row still logs `'Action'` (a live Class D false-claim the modal cannot see). Census DONE (this record): the disk rows author `casting_time` (both rulesets); the producer reads the cast row's `casting_time`; the tail is corrupt-only at the producer level. Fix shape = #1151/#1156 guarded-const (retire the tail → pass `spell.casting_time` bare → the payload's `castingTime` is `undefined` on a corrupt row → THIS pass's modal guard catches it → loud + honest absence). The producer test pins only the healthy face (disk verbatim — unaffected); no corrupt-row castingTime pin exists to migrate. `modalSpells.js` is OUTSIDE this fence → queued, not fixed here.
2. **F-2 — `beaconOfHopeHandler.js:62` `action.spell?.casting_time || '1 action'` → Class C candidate, census-first (queue, verify-first).** Surfaced by this pass's exhaustive family grep — the identical `|| '1 action'` synth-tail shape on a log row. Its envelope shape is UNVERIFIED (does the `action.spell` envelope carry `casting_time` on a healthy cast?). Per the charter, a divergent/ambiguous instance is not auto-dispatched: census-first — if the envelope carries the field (corrupt-only), auto-dispatch the guarded-const; if the envelope never stamps it (load-bearing on the healthy lane), REPORT per the #1151 bless lesson. Not acted on here (different handler lane, outside this fence).
3. **Informational — no follow-on (excluded, the #1151 informational pattern):**
   - `ArcaneVigorModal.jsx:77` `castingTime: 'Bonus Action'` and `execution/index.js:896` (Hex) `castingTime: '1 bonus action'` — hardcoded LITERAL stamps (known-value defaults), NOT `||` synth-tail fallbacks; a different shape, excluded.
   - `MassSuggestionModal.jsx:487` `slotLevel || 6` — the SLOT-LEVEL family (#1080, producer-guarded by `modalSpells.js:56-59` which refuses a level-less row), NOT the casting_time family; out of S91 scope, left untouched.
   - `buffToggle.js:24` / `stonecunningHandler.js:113` `casting_time || ''` — the honest empty mappings (zero-fabrication), re-confirmed excluded per #1151.

---

## 6. Landed-shape compliance

- **No-fallback law (Class A):** F-a/F-b retire the fabrications to total honest absence (the field never exists — INERT census); F-c guards validate-first + loud + honest absence. No silent value-fabricating fallback survives on any of the three faces.
- **No backward-compatibility branches / no dual readers / no dead code kept "just in case":** the retired `castingTime` field is GONE (not branched); the INERT verdict is recorded in the retire comments.
- **Class D log honesty:** the F-c cast log row now stamps the disk truth (healthy) or honestly omits `castingTime` (drift) — never a fabricated claim; the producer-side false-claim path is documented as the F-1 follow-on with its fence-external fix shape.
- **Reused the landed idioms:** #1151 face [a] INERT-census→retire (F-a/F-b), #1151[b]/#1156 bane guarded-const (F-c), #1151 bless envelope-first lesson (the F-c upstream-producer check + the F-1 sequencing).
- **Zero game-state timers; zero campaign-data touches; git read-only throughout** (the `bd8017f6b` checkpoint commit is the orchestrator's, not this pass's).