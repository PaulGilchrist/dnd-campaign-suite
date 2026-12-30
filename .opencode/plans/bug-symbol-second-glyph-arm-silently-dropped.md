# bug-symbol-second-glyph-arm-silently-dropped

### Summary
Arming a SECOND (or any later) Symbol glyph on a caster who already has a standing symbol record is SILENTLY DROPPED: `armSymbolGlyph` writes `activeBuffs` through the scoped-PATCH slice lane, the server's named-records merge SKIPS the new record (200 OK with `skipped:["Symbol (Fear)"]`), `patchCharacterBucket` ignores the `skipped` field, and `armSymbolGlyph` returns `{armed:true}` + logs a `symbol_armed` row. Net: the campaign log claims the glyph was inscribed, but the server bucket holds only the first record and the GM board shows no badge — the second glyph never exists. The first glyph arms fine (the stored side has no named records yet → wholesale REPLACE).

### Steps to reproduce
1. In test-campaign, arm any Symbol glyph on a fixture caster (DivinationWizard) — e.g. Pain. Verify the badge appears ("Symbol: Pain — Armed") and the bucket holds the record. (First-record arm rides REPLACE — works.)
2. Re-open the sheet → Symbol → Cast Spell → pick a DIFFERENT glyph (e.g. Fear).
3. Observe the log: `material_consumed` + `spell` + `symbol_armed` ("DivinationWizard inscribes a Symbol (Fear)…") all land — the cast LOOKS successful.
4. Observe the board: NO Fear badge appears.
5. GET `/api/campaigns/test-campaign/change-data` → `DivinationWizard.activeBuffs` = `[Symbol (Pain)]` ONLY — the Fear record is absent.
6. Network census: the arm's `PATCH /api/campaigns/test-campaign/DivinationWizard` returned **200** with body `{"message":"Data patched successfully","applied":1,"appliedFields":1,"skipped":["Symbol (Fear)"],"staleArmDropped":[]}`. The server console logged (invisibly to the browser): `PATCH DivinationWizard (test-campaign) skipped unmatched record(s): Symbol (Fear) — structural writes ride the full POST.`

Reproduced live 2026-12-30 (Fear dropped behind a standing Pain record); the reverse control (dispel Pain → arm Fear as the FIRST record → badge appears, record lands) proves the first-record path works.

### Expected behavior
Either (a) the second glyph arms and stands beside the first (the handler's own comment: "different glyphs arm side by side, RAW-legal"), or (b) the cast refuses loudly (console.error + refusal row + "Nothing was inscribed" copy) with zero optimistic claims. What must NOT happen: a `symbol_armed` log row claiming inscription while no record exists — the log lies, and the GM has no feedback that the glyph failed to stand.

### Actual behavior
Silent server-side loss with a lying log row. The client's optimistic mirror briefly held `[Pain, Fear]`, then the merged-bucket SSE echo (`[Pain]`) replaced it — the tab converges to the server truth with no error, no refusal, no badge. `armSymbolGlyph` had already returned `{armed:true}` and logged before/independently of the merge verdict (it awaits `setRuntimeValue`, which resolves on any 2xx).

### Likely location
Three files conspire (all code-confirmed):
1. `server/routes/campaigns-changedata.js` `mergeNamedRecords` (:819-830): a patch record whose name has no stored match is `stats.skipped.push`-ed — the pinned doctrine (:793-799) says "structural writes (join/remove/clear) keep riding the full POST". The server half is BY DESIGN and honest (it reports `skipped` + console-warns).
2. `src/hooks/runtime/useRuntimeState.js` `patchCharacterBucket` (:280-299): handles ONLY the 404 creation fallback — it never inspects the response body's `skipped` field, so a merge-refused structural write reads as success to every caller. The doc comment at :261-264 is factually wrong for this family: "Writes carrying arrays (deathSaves, **activeBuffs**, selectedAllies) ride this same lane: the PATCH merge REPLACES non-named-record array fields wholesale" — `activeBuffs` entries ARE string-named records, so once one stands, additions are skipped, not replaced.
3. `src/services/automation/handlers/spells/symbolHandler.js` `armSymbolGlyph` (:267-286): reads `activeBuffs`, appends the new record, `await setRuntimeValue(...)` — then unconditionally returns `{armed:true}` + logs `symbol_armed` without checking whether the record landed.

Family risk (same merge semantics, same slice lane): ANY additive write to an existing named-records array via `setRuntimeValue` — e.g. dispelling ONE of several standing records (`updateSymbolRecord` `__remove` patches the remaining array; stored records not in the patch "survive untouched", so the removal also never lands — only a LAST-record dispel works, via the empty-array REPLACE). `selectedAllies`/`deathSaves` are safe ONLY if their entries are not `{name}` records (plain strings/unnamed objects ride REPLACE).

### Suggested fix
The server console message names the intended contract: "structural writes ride the full POST." The cleanest general fix is in `patchCharacterBucket`: after the PATCH resolves, parse the body and when `skipped?.length > 0` (or the write was a known structural lane), re-ship the writer's intended bytes as the whole-mirror POST (`postCharacterBucketMirror` — the lane structural writes already own; the combatSummary join lane rides it today with its first-write-wins guard). That heals the whole family at once (Symbol arms/dispels, any future named-records additive writer) without touching the pinned merge doctrine. Narrower alternative: `armSymbolGlyph` (and `updateSymbolRecord` remove path) detect the skip (read the PATCH receipt) and either fall back to the full POST or refuse loudly — but that fixes one family, not the lane. Whatever ships, pin: a second-glyph arm behind a standing first record must end with BOTH records on the server (or a loud refusal + zero claims), and a one-of-many dispel must actually remove.

### Severity
Broken feature (data integrity risk). The app's own log asserts an inscription that does not exist — an audit-trail lie — and the GM gets zero feedback (no badge, no error, no refusal). Multi-glyph Symbol boards (RAW-legal per the handler's comment) are impossible, and the same lane shape breaks multi-record dispels. Compounding: it blocks testing/setup of the trigger lane (a second glyph cannot be armed to test alongside a first).
