# fixpass #1151 — S67: the casting_time tail family

**Queue item:** S67 (`.opencode/plans/test-maintain-bugs.md:77`), surfaced by #1131 §5.1/§5.2.
**Scope (MAY TOUCH):** protectionFromEvilAndGoodHandler.js · buffHandler.js · blessService.js · baneService.js + co-located tests + this plan file.
**False-lead correction rides (do not re-litigate):** the queue's old "pEAG:145 casting_time" cite was an abbreviation error — casting_time NEVER existed in protectionFromEnergyHandler (#1131 face 2; `git log -S` empty). The real twins are the faces below.

---

## 1. Face [a] — the buff-row faces: INERT CENSUS (#1092 discipline)

### The two faces (verified at current bytes)
- **pEAG:** `protectionFromEvilAndGoodHandler.js:201` — `casting_time: spell.casting_time || '1 action'` inside the `computeToggledBuffs` auto-object in `activateProtection` → the PfE&G buff row.
- **buffHandler:** `buffHandler.js:1297` — `casting_time: auto?.casting_time || '1 action'` inside the `buffAuto` object in `confirmPsychicWhispers` → `relinkTelepathicTargets` → `toggleBuff` → the telepathic_speech buff row.

### Producer path
Both faces feed `buffToggle.computeToggledBuffs` (`buffToggle.js:24`), which maps the buff row's field as `castingTime: auto.casting_time || ''` — note the field is **camelCase `castingTime`** on the stored buff row (the `|| '1 action'` tails fabricate the INPUT; buffToggle's own `|| ''` is the already-honest empty mapping).

### Consumer-by-consumer census (exhaustive, non-test src, `castingTime` + `casting_time` + bracket-access + destructuring greps)
| Consumer lane | Reads buff-row `castingTime`? | Verdict |
|---|---|---|
| `LogSpellEntry.jsx:25` (`entry.castingTime`) | NO — reads LOG-row `castingTime` (a different lane: face [b]'s) | not a consumer |
| `useConfirmableFlow.js:288/341`, `useTwoStageHandlers.js`, `useCustomHandlers.js`, `useMultiTargetHandler.js`, `useSimpleSpellHandlers.js:375` (`pending.castingTime`) | NO — reads the metamagic PENDING shape (stamped from the spell row's `casting_time`) | not a consumer |
| `useSpellMetamagicGates.js:104/121/381/422`, `spellGateHelpers.js:119`, `useActionSpellMetamagic.js:269/368` | NO — read the DISK spell row's `casting_time` (snake_case, separate field) | not a consumer |
| `contextBuilder-sync.js` (the activeBuffs advantage/immunity scanner) | NO `castingTime` reference at all (reads `effect` keys) | not a consumer |
| Badge/condition display lanes — `ConditionEffectBadges.jsx`, `CharConditions`, `CreatureCard`, `CharSummary.jsx` | NO `casting` reference of any kind | not a consumer |
| `CharBonusActions.jsx` / `CharActionSpellPopups.jsx` (activeBuffs readers) | read `name`/`effect`/`constellation`/`type`/`cursed` only | not a consumer |
| Expiration/concentration lanes (`expirations.js`, `concentrationService.js`, `pendingExpirations`) | duration/rounds/until-driven — no castingTime read (#1131's "no mechanic byte" finding re-verified) | not a consumer |
| Bracket access `['castingTime']` / destructuring `{ castingTime }` | ZERO matches repo-wide | not a consumer |
| Producers (writers, for completeness): `buffToggle.js:24`, `stonecunningHandler.js:113` — both map to honest `''` when the input is absent | — | writers |

**Census verdict: INERT — ZERO consumers of a buff row's `castingTime` anywhere.** The fleet's own buff-row producers already treat the absent field as honest `''`.

### Per-face decisions: **RETIRE** (valve: inert → honest absence or retire)
- **pEAG (:201): RETIRED** — the fabricated `casting_time` line DELETED from the computeToggledBuffs auto-object; `spell` removed from `activateProtection`'s object-param set (its ONLY read was the retired line — dead-param removal per the no-dead-code law) and from the call site. The buff row now carries buffToggle's honest `castingTime: ''`. `buffToggle.js` UNTOUCHED (out of fence; its `|| ''` is the honest mapping, not a fabrication).
- **buffHandler (:1297): RETIRED** — the fabricated `casting_time` line DELETED from `buffAuto`; it now carries EXACTLY `{ effect: 'telepathic_speech', duration }`. `auto` remains used elsewhere in `confirmPsychicWhispers` (verified — no unused-var).

### Pin flips (old → new, strongest-form — never delete-to-pass)
`protectionFromEvilAndGoodHandler.test.js`:
1. **SP-094 merged-write pin (was :289):** `castingTime: '1 action'` → `castingTime: ''`. Old-pin evidence: `makeAction()`'s spell fixture carries NO casting_time (`{ range: 'Touch', duration }`) — the old pin was satisfied ONLY by the fabricated tail (a fabrication blessing). New pin: the honest empty mapping, with the census comment in place.
2. **Pass-through pin (was :516-548, title "uses spell.duration and spell.casting_time from action.spell"):** `castingTime: '1 bonus action'` → `castingTime: ''`; title re-written to record the retire. The fixture KEEPS `casting_time: '1 bonus action'` — a deliberate **deletion falsifier**: the value exists on the row and provably no longer rides the buff row.
3. File header: #1151 retire record added.

`buffHandler.psychic-whispers.test.js`: no old pin blessed the tail (existing pins are `objectContaining({ effect, duration })`). **ADDED** a strongest-form exact-shape falsifier in the first-use test: `expect(casterCall[2]).toEqual({ effect: 'telepathic_speech', duration: '8 hours' })` — buffAuto carries EXACTLY those two keys.

---

## 2. Face [b] — the log-row tails

### Disk-authorship census (verified by script against both datasets)
| Row | 5e `public/data/spells.json` | 2024 `public/data/2024/spells.json` |
|---|---|---|
| Bless | `casting_time: "1 action"` ✓ | `casting_time: "Action"` ✓ |
| Bane | `casting_time: "1 action"` ✓ | `casting_time: "Action"` ✓ |
| Protection from Evil and Good (face [a] context) | `"1 action"` ✓ | `"Action"` ✓ |

**Both rulesets author casting_time on both rows → the tails are corrupt-only ON THE ENVELOPE contract** — but the two services' production lanes differ (below).

### The confirm-lane envelope trace (the entanglement discovery)
`applySpell` (`useSimpleSpellHandlers.js:98`) calls the service with the envelope `{ name: pending.spellName, spell: pending.spell, ...bodyOf(pending) }` — the service's `spell` param IS the envelope; the disk row rides nested at `envelope.spell` and the SP-011 ruling (`baneService.sp011-save-dc.test.js:112-113`, "nested spell object, which applyBaneEffect must not read") forbids reading it.
- **BANE spec (`useSimpleSpellHandlers.js:403`)** stamps `casting_time: p.castingTime` — pending.castingTime is the BARE disk passthrough on the picker lane (`spellGateHelpers.js:119`, `useSpellMetamagicGates.js:104/121/381/422`; Bless/Bane are not attack spells, so the attack lane's `|| 'Action'` tails don't apply). Production-envelope pin: `useSimpleSpellHandlers.bless-bane-sp011.test.js:195-201` (`casting_time: '1 action'` from disk). → **corrupt-only**.
- **BLESS spec (`:404`)** stamps NO casting_time. Production-envelope pins (`:99-106`, `:168-170`) prove the envelope carries only `level`/`automation`/`spell`. → the service's `spell.casting_time` read is **structurally undefined on EVERY healthy bless cast** → the `|| '1 action'` tail is **LOAD-BEARING on the healthy lane**. End-to-end proof: `useSimpleSpellHandlers.bless-bane-sp011.test.js:109-163` feeds the REAL envelope to the REAL service and the pinned `castingTime: '1 action'` (:148/:159) is satisfied by the tail. **Class D note:** on 2024 (disk authors 'Action') the healthy bless log claims '1 action' — a live false-claim defect, but the fix is fence-external (below).

### Per-face decisions
- **baneService.js (:94 const + :160 summary twin): GUARDED** per the no-fallback idiom — validate-first + loud `console.error` + honest absence, zero fabrication. The retired tails: the `|| '1 action'` on the const (fed the per-target cast row :121) AND the summary row's own inline copy (:160 — now shares the guarded const; dedup per the code-simplicity law). Healthy rows: disk value verbatim (byte-identical). Corrupt rows: cast + summary log rows omit `castingTime` (the key carries `undefined` — the fleet's bare-passthrough log shape, `execution/index.js:364` precedent; JSON-serializes away; `LogSpellEntry.jsx:25` renders an empty slot); the cast itself is unaffected (effects/saves proceed — the log field is display-only, and refusing the whole cast over a log display field would be disproportionate).
- **blessService.js (:97/:109 — now :114/:126): REPORTED, not forced** (valve: load-bearing-on-healthy → report). A guard today would (1) blank `castingTime` on every healthy bless cast and (2) fire the loud guard on every healthy cast — a healthy-lane behavior change + crying-wolf logging. The honest end-state needs the envelope stamp FIRST: add `casting_time: p.castingTime` to the bless spec's bodyOf (the bane spec's own one-token shape) in `useSimpleSpellHandlers.js` — **outside this fixpass's fence** — after which the tails become corrupt-only and guardable per the #1151 bane shape. A comment-only record of the entanglement (PENDING-FIX status, not a blessed contract) was added at the tail site; the bless code + its pins are UNCHANGED.

### Pin flips (old → new, strongest-form)
`baneService.test.js` (was :337-349 — the queue's :330/337 cites had line-drift; current bytes located):
1. **Old it.each case 1** (`{ name: 'Bane', level: 1, range: '30 feet' }` → expected `spell.casting_time || '1 action'`): the pin MIRRORED the tail (`expect(castLog[1].castingTime).toBe(spell.casting_time || '1 action')` — a fabrication blessing inside the assertion itself). **FLIPPED**: split into (a) a verbatim-passthrough test asserting `castingTime` toBe `'Bonus Action'` (no mirroring), and (b) a NEW corrupt-row test: exact `console.error` message pin + BOTH spell rows (cast + summary) assert `castingTime` toBeUndefined + the cast still applies (te `bane_penalty` lands + popup description intact).
2. **Old it.each case 2** (verbatim 'Bonus Action'): preserved as the healthy half of the split.

`blessService.test.js`: **UNCHANGED** — its direct-row fixture shape (`{ ...DISK_BLESS }` as the service arg) becomes production-real once the fence-external envelope stamp lands; the :253-291 pins (incl. the :256 fallback case) stay true until then. #1131's landed envelope pins (`blessService.test.js:87-95`, `baneService.test.js:73-92`) untouched and green as controls.

---

## 3. RAW verification numbers (every run)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | pEAG family + buffToggle control | 2 | 31 | 0 |
| 2 | buffHandler family (psychic-whispers + modal-delegation + basic-effects + psychic-veil) | 4 | 76 | 0 |
| 3 | bless/bane families + sp011 control + bless-bane-sp011 envelope-contract control (#1131 pins) | 4 | 66 | 0 |
| 4 | FULL buffs/ directory (all 8 buffHandler.* families + #1139 in-flight lanes + pEAG) + `earlyReturns-generic.test.js` canary | 47 | 776 | 0 |

- `npm run lint` (full): **clean — zero warnings, zero errors** (no foreign transients observed this run).
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no timers added).
- Full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).
- Fence audit: `git diff --stat` confined to the 7 fenced files (4 source + 3 tests), 101 insertions / 16 deletions; the 4 target files had ZERO pre-existing uncommitted diff at read time (the buffs/ directory's other uncommitted changes belong to other lanes — untouched).

## 4. Follow-ons triaged per the charter

1. **F1 — bless confirm-lane envelope stamp + tail guard → queue (Class C family extension of the #1151 bane shape; the entanglement proof is in this record).** Add `casting_time: p.castingTime` to the bless spec's bodyOf (`useSimpleSpellHandlers.js:404` — the bane spec's own shape), then guard the blessService tails per the bane shape + migrate the bless test pins (the :256 fallback case flips to honest-absence; the end-to-end sp011 pins keep '1 action' on 5e and become 'Action'-true on 2024 rows). ALSO closes the live Class D false-claim (2024 bless logs claiming '1 action'). Fence-external (useSimpleSpellHandlers.js) → cannot ride this fixpass.
2. **F2 — the attack-lane `castingTime` synth tails `useActionSpellMetamagic.js:269` (`attack.castingTime || 'Action'`) + `:368` (`spell.casting_time || 'Action'`) + `MassSuggestionModal.jsx:470` (`castingTime || 'Action'`) → queue (Class A/C census-first siblings of this family).** NOT censused here (out of fence); they are the same fabrication shape on the pending/log lane and could mask corrupt rows upstream of service guards. Triage: verify-first per face (disk authors casting_time on spell rows → likely corrupt-only) — do NOT auto-assume; the `attack.castingTime` read-shape on :269 needs its own trace.
3. **F3 — `passWithoutTraceService.js:48` `castingTime: spell.casting_time || '1 action'` → queue (Class C exact twin of the bane/bless log-row shape, surfaced by this pass's family grep).** Not in the S67 cite set or this fixpass's fence; identical shape, identical census method applies.
4. **Informational — no follow-on:** buffToggle.js's fleet of `|| ''`/`|| false`/`|| 0` mappings (:24) are the honest empty mappings (zero-fabrication), not fallback violations — examined and excluded. The `stonecunningHandler.js:113` `castingTime: auto.casting_time || ''` writer is the same honest shape — excluded.

## 5. Landed-shape compliance
- No-fallback law: face [a] retires fabrications to honest absence; face [b]-bane guards validate-first + loud + honest absence; face [b]-bless reports the load-bearing entanglement instead of forcing (valve honored).
- No backward-compatibility branches added; no dual readers; the retired faces are gone (not branched).
- Class D log honesty: the bane log rows now stamp the disk truth or honestly omit — never a fabricated claim; the bless false-claim is documented as PENDING-FIX with its fence-external path.
- Reused the landed idioms in these very files (#1110 validate-first comments, #1125/#1131 retire-comment shape, #1067 loud-guard prefix shape).
- Zero game-state timers; zero campaign-data touches; git read-only throughout.
