# fixpass #1156 — S90: the casting_time log-row family completion (bless envelope stamp + bless-tail guard + PWT twin)

**Queue item:** S90 (`.opencode/plans/test-maintain-bugs.md:100`) — #1151's F1 + F3 bundled. Closes the LIVE log-honesty defect #1151 reported-not-forced (the 2024 bless false-claim).
**Scope (MAY TOUCH):** useSimpleSpellHandlers.js [bless-spec envelope area ONLY] · blessService.js + tests · passWithoutTraceService.js + tests · useSimpleSpellHandlers.bless-bane-sp011.test.js · this plan file.
**Pre-existing-diff audit at read time:** blessService.js carried exactly #1151's comment-only +17/−0 PENDING-FIX record (verified via `git diff`); the other 5 target files had ZERO pre-existing uncommitted diff. The foreign working-tree churn (#1155/#1157/landed lanes) untouched.

---

## 1. The envelope verify-first [what the bless confirm payload actually carries]

**Question:** can the bless confirm-lane envelope stamp `casting_time` HONESTLY (the task's honesty gate)?

- **Picker lane (where `pending.castingTime` is born):** `gateBless` (spellGates.js:414-420) arms the pending via `makePending('bless', spell, ...)` → spellGateHelpers.js:119 stamps `castingTime: spell.casting_time` — the BARE disk passthrough, NO tail (byte-identical to `gateBane` at spellGates.js:400-408). `makePending` validate-firsts the row's level (:111-114) but forwards casting_time bare — a corrupt row yields `castingTime: undefined`, which the service guard then catches loudly (no fabrication at the stamp: the stamp copies whatever the disk face carries).
- **Confirm runner:** `applySpell` (useSimpleSpellHandlers.js:98) builds `{ name: pending.spellName, spell: pending.spell, ...bodyOf(pending) }` — the bodyOf spread lands casting_time at the envelope TOP LEVEL, exactly where the bane spec's stamp (:403) lands and exactly where the service's `spell.casting_time` read looks.
- **Sole production caller of `applyBlessEffect`:** the bless spec (grep-verified: automation/index.js re-export + useSimpleSpellHandlers.js import; no other callers — blessService.test.js + the sp011 file call it directly with disk rows/envelopes).

**Verdict: the payload CARRIES the field → the stamp is honest. Honesty gate PASSED.** The one-token change mirrors the bane spec's EXACT shape (`casting_time: p.castingTime` as the last bodyOf key).

## 2. The sequencing (envelope FIRST, guard SECOND — #1151's mandated order)

**[1] The envelope stamp** (useSimpleSpellHandlers.js bless spec): added `casting_time: p.castingTime` to the bless bodyOf + a #1156 comment block. Pre-fix the bless spec stamped NOTHING (the bane spec does) — WHY the blessService tail fired on every healthy cast.

**[2] The blessService guard** (blessService.js): the #1151 PENDING-FIX comment (lines 90-106, +17/−0 comment-only) is **RETIRED WITH THE FIX** (comment honesty) and replaced by the #1156 fix record. The `|| '1 action'` tails on BOTH log rows DELETED → one guarded const (`const castingTime = spell.casting_time` + loud `console.error` on absence), shared by the cast row AND the summary row (its inline twin retired; dedup per code-simplicity — the exact #1151 bane shape, baneService.js:94-106/:172-175). Corrupt rows: both log rows omit castingTime (honest absence — the key carries `undefined`, JSON-serializes away, LogSpellEntry renders an empty slot); the cast itself proceeds (te write + popup unaffected — the log field is display-only). Healthy rows: disk value verbatim (byte-identical).

**De-entanglement verified BEFORE guarding** (#1151's bless lesson): the stamp lands first, so the guard only fires on corrupt rows — never a blank + cry-wolf on the healthy lane.

## 3. The live false-claim closure evidence [2024 'Action' passthrough]

- **Disk census (verified at current bytes, both rulesets):** Bless — 5e `"1 action"` / 2024 `"Action"`; Pass Without Trace — 5e `"1 action"` / 2024 `"Action"`. Both rows author casting_time in both datasets → the tails are **corrupt-only ON THE ENVELOPE CONTRACT** (bless, post-stamp) and **corrupt-only on the bare-row contract** (PWT, below).
- **The closure proof** — `useSimpleSpellHandlers.bless-bane-sp011.test.js` new falsifier: feeds the pending `castingTime: 'Action'` (the 2024 disk byte) through the REAL bless spec runner → REAL `applyBlessEffect` → both log rows must say `'Action'`. Pre-fix this exact scenario logged `'1 action'` (the tail firing on the unstamped envelope — the live 2024 false-claim), so the falsifier structurally bites (git read-only: the pre-fix tree cannot be re-run; the argument is structural — pre-fix the envelope carried NO casting_time key → service read undefined → tail fabricated '1 action' ≠ 'Action' → pin fails). It also proves the SP-011 envelope-face contract: a nested-row read (`envelope.spell.casting_time`) would yield the 5e '1 action' and fail the pin.
- **5e end-to-end pin unchanged in value:** the sp011 :148/:159 `castingTime: '1 action'` pins keep their value (5e disk truth) — now satisfied by PASSTHROUGH, not the tail (annotated in-file). The #1151 prediction held: "the end-to-end sp011 pins keep '1 action' on 5e".

## 4. The PWT twin (passWithoutTraceService.js:48)

**Verify-first — the lane shape differs from bless/bane and it matters:** the sole production caller is `useCustomHandlers.handlePassWithoutTraceConfirm` (useCustomHandlers.js:222-228), which passes **`pending.spell` — the BARE DISK ROW by reference** (pinned: useCustomHandlers.passWithoutTrace.test.js:142 `expect(arg[0]).toBe(pwtSpell)`). `passWithoutTraceHandler.js` does NOT call the service (it returns the target-selection popup). So the service's `spell.casting_time` read is a bare disk read — healthy rows pass the disk value verbatim; the tail is **corrupt-only → valve: corrupt-only → GUARD** (no envelope leg needed here; the row IS the disk face).

**The guard:** same bane shape — validate-first + loud `console.error` + honest absence. The message honestly names the PWT row class (SINGLE cast log row — the automation log row never carried castingTime): `'[passWithoutTrace] applyPassWithoutTraceEffect: spell row carries no casting_time — cast log row omits castingTime (honest absence; no fabricated "1 action").'` (contrast bane's "cast + summary log rows" — same shape, honest content per the row class). The cast proceeds (te fan-out + automation log + popup unaffected).

## 5. Pin migrations (strongest-form — never delete-to-pass)

**blessService.test.js:**
1. **RETIRED** the it.each case 3 (`{ name: 'Bless', level: 1 }` → expected `'1 action'` — a fabrication blessing inside the assertion's expectation; #1151 F1's predicted :256 flip). Replaced by a **dedicated corrupt-row test** mirroring baneService.test.js:353-370: exact `console.error` message pin + BOTH spell rows `castingTime` toBeUndefined + the te effect lands at the real slot level + popup intact.
2. The :197 hand-built fixture (`{ name: 'Bless', level: 2 }`) now carries `casting_time: '1 action'` — it mirrors the PRODUCTION wrapper shape (the envelope stamps the field), keeping that full-set-write test on the healthy lane; the corrupt face has the dedicated test above.

**useSimpleSpellHandlers.bless-bane-sp011.test.js:**
1. **Header comment retired:** the #1340-era "casting_time stays unblessed-forwarded: blessService ... '1 action' fallback matches the disk RAW row" claim is now FALSE → replaced with the #1156 record.
2. lv3 test: ADDED `expect(action.casting_time).toBe(DISK_BLESS.casting_time)` (disk-derived — the envelope byte-identical to the disk face).
3. **NEW falsifier test** (the §3 closure proof).
4. Annotated the end-to-end castEntry pin (passthrough, not tail).

**passWithoutTraceService.test.js:**
1. **FLIPPED** the :227 multi-leg test's leg 3 (the `'1 action' fallback` blessing): now pins the exact guard message + `castingTime` toBeUndefined on the cast row + the te/slotLevel/no-name-gate legs intact; test title re-written ("corrupt casting_time gets honest absence + loud guard — #1156").
2. Header (:13): "casting_time fallback" → "casting_time guard (#1156 — corrupt-only honest absence)".
3. The healthy pins are untouched and green as controls: 5e `'1 action'` (:170) and 2024 `'Action'` (:194 — "read from the passed spell, not hardcoded", now doubly true).

**blessService.js:** the #1151 PENDING-FIX comment (+17/−0) retired with the fix — replaced by the #1156 guard record (the queue's comment-honesty requirement).

## 6. RAW verification numbers (every run)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | bless/bane service families + sp011 save-DC control + bless-bane-sp011 envelope-contract proof (#1151 run-3 set + the new falsifier) | 4 | 67 | 0 |
| 2 | PWT family (passWithoutTraceService.test.js + useCustomHandlers.passWithoutTrace.test.js) | 2 | 23 | 0 |
| 3 | useSimpleSpellHandlers confirm-lane family (#1131's pins as controls: simple-handlers spec-sweep incl. the bless dispatch row + confirm-targets-sweep + one-cast-row + auraOfVitality-cast-log) | 4 | 81 | 0 |
| 4 | `earlyReturns-generic.test.js` canary | 1 | 5 | 0 |

- Run 1 delta vs #1151's run 3 (66 → 67): +1 = the new falsifier; the blessService corrupt-row test REPLACED the retired it.each case (net 0 there). Consistent.
- `npm run lint` (full): **clean — zero warnings, zero errors** (no foreign transients observed; #1155/#1157 lanes quiet at lint time).
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no timers added).
- Full suite NOT run (orchestrator owns the checkpoint sweep; baseline sweep #154 GREEN 4083/40,518/0).
- Fence audit: `git diff --stat` confined to the 6 fenced files, +137/−18. No foreign file touched.

## 7. Landed-shape compliance

- **No-fallback law:** all three fabrication tails DELETED (not branched); validate-first + loud + honest absence; the cast proceeds on corrupt rows (display-field disproportionality rule, per #1151 bane).
- **Class D log honesty:** cast + summary rows agree (shared const); the healthy lane passes the disk truth verbatim (2024 'Action' / 5e '1 action'); the live 2024 false-claim is CLOSED.
- **Reused the landed bane shape verbatim** (#1151[b] guard idiom + shared-const dedup + corrupt-row test shape + sp011 envelope-face contract). No parallel systems.
- **No backward-compatibility branches**; no dual readers; git read-only throughout; zero campaign-data touches; zero timers.
- Honesty gate honored (envelope stamp verified honest BEFORE the guard landed); sequencing honored (envelope FIRST, guard SECOND).

## 8. Follow-ons triaged per the charter

1. **F1 (bless envelope stamp + bless-tail guard) — CLOSED by this pass** (the queue item itself).
2. **F3 (PWT twin) — CLOSED by this pass.**
3. **F2 (the attack-lane `castingTime` synth tails — useActionSpellMetamagic.js:269/:368 + MassSuggestionModal.jsx:470) — remains S91** (queued, census-first). Untouched here; out of fence.
4. **Informational — no follow-on (comment staleness, unrelated to the casting_time family; noted for the next pass that touches these files):**
   - passWithoutTraceService.test.js:28-33 — the `vi.mock('../../automation/index.js')` comment claims "the service statically imports executeHandler for the dead trigger forwarder"; the service no longer imports that module (the dead `triggerPassWithoutTraceSpell` export is gone — the test header :8-10 already records it). The mock is now vestigial-but-harmless; comment + mock deletion is a trivial hygiene ride, not dispatch-worthy alone.
   - blessService.test.js:17-21 — the "Live cross-lane note (reported, not fixed here): ... the bless spec (:288) does not [forward the paid slot]" is stale twice over (#1340 landed the level forward; line numbers drifted to :403/:404). Comment-only, level lane (not this family).
5. **Excluded after examination — no violation:** the bless spec's `level: p.metaCtx?.slotLevel || p.spellLevel` is NOT a fabrication tail (no constant fallback — both operands are honest sources; a both-nullish corrupt row flows `undefined` into the service's LOUD level guard, which refuses). Byte-identical to the landed bane shape. No action.
