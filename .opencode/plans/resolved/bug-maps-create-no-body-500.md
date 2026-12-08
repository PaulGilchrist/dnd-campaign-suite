# POST /api/campaigns/:c/maps with no body 500s on an unguarded `req.body` access

### Summary
The map-create route reads `req.body.name` without a `|| {}` guard, so a `POST /api/campaigns/<c>/maps` that arrives with **no body** (Express leaves `req.body` undefined) throws `TypeError: Cannot read properties of undefined (reading 'name')` and answers **HTTP 500** with the raw JS message — instead of the named **400** `Map name is required` (+ `write_rejected` audit row) that every other refusal on this lane returns. The same file's whole-doc PUT lane already guards correctly (`const body = req.body || {}`), so this is an inconsistent oversight, not a design choice.

### Steps to reproduce
1. With the dev server running (any campaign, e.g. `test-campaign`), send a map-create POST with **no request body** but a JSON content type:
   `curl -s -X POST http://localhost/api/campaigns/test-campaign/maps -H 'Content-Type: application/json' -w '\nHTTP:%{http_code}\n'`
2. Compare with the same lane given an empty JSON object body:
   `curl -s -X POST http://localhost/api/campaigns/test-campaign/maps -H 'Content-Type: application/json' -d '{}' -w '\nHTTP:%{http_code}\n'`

### Expected behavior
Both should answer the lane's named refusal — **400** `{"error":"Map name is required"}` — and stamp one `write_rejected` row (the lane's refusal-audit law, `bug-carve-create-refusals-unaudited`). A missing body is a client error (400), never a server crash (500), and the raw `TypeError` message should not leak.

### Actual behavior
- No body → **HTTP 500** `{"error":"Cannot read properties of undefined (reading 'name')"}` (raw TypeError, no `write_rejected` row).
- Empty object `{}` → **HTTP 400** `{"error":"Map name is required"}` (correct — reaches the name validation).
- `{type:"indoor"}` (no name) → **HTTP 400** `Map name is required` (correct).
- `{name:"X"}` (no type) → 201 (documented default-to-indoor law, correct).

So only the no-body case crashes; every other malformed shape is handled. This is reachable from any real client that POSTs with `Content-Type: application/json` and an empty/absent body, not just curl.

### Likely location
**Confident.** `server/routes/maps.js:886-896`:
```js
router.post('/api/campaigns/:campaign/maps', asyncHandler((req, res) => {
  const { campaign } = req.params;
  const body = req.body;                 // :888  — NO `|| {}` guard
  ...
  if (!refuseUnlessGm(req, res)) {
    auditWriteRejected(refusalAuditTarget(campaign, body?.name), ...);   // :893 uses body?.name (guarded)
    return;
  }
  const name = body.name;                // :896  — THROWS when req.body is undefined
```
The GM-guard audit two lines above already uses the safe `body?.name`, and the sibling whole-doc PUT lane at `:1116` uses `const body = req.body || {}` — only `:888` is unguarded.

### Suggested fix
One-line guard matching the PUT lane: `const body = req.body || {};` at `:888`. The no-body case then falls through to the existing `!name` check at `:898` and returns the named 400 + `write_rejected` row like every other refusal. (Optionally sweep the other `router.post`/`router.put` handlers for the same unguarded `req.body.<field>` head-access pattern — but `:888` is the confirmed face.)

### Severity
**Minor UX / robustness issue (data-integrity-adjacent).** No map is created and no state is corrupted (the crash happens before any write), and the UI's Create-Map button always sends a proper body so real users never hit it. But it is a genuine unhandled exception: a 500 + internal `TypeError` leak on a client error, inconsistent with the lane's own named-400 + refusal-audit standard and with the guarded twin PUT lane. Trivial to fix, worth fixing for API hygiene.

## Resolution

**FIX: FIXED.** The black-box diagnosis was correct.

### What was actually wrong
`server/routes/maps.js:888` read `const body = req.body;` with no `|| {}` guard, then dereferenced `body.name` at `:896/:900`. When `req.body` is `undefined` the handler threw `TypeError: Cannot read properties of undefined (reading 'name')` → HTTP 500 with the raw JS message and **no** `write_rejected` row (the crash precedes the audit). The sibling carve lane (`:1116`) already guarded with `req.body || {}`; the create lane was the lone outlier.

**Exact trigger (refined during the fix):** `req.body` is `undefined` only when body-parser never sets it. body-parser 2.3.0 `read.js:51` skips parsing when `!hasBody(req)`, and type-is 2.1.0's `hasBody` is `transfer-encoding !== undefined || !isNaN(content-length)`. So a request with **no `Content-Length` and no `Transfer-Encoding`** (close-delimited framing — exactly what `curl -X POST -H 'Content-Type: application/json'` with no `-d` sends) leaves `req.body` undefined → crash. A client that sends `Content-Length: 0` (browsers' `fetch`, supertest, Node's `http.request`) does **not** crash: body-parser `json.js:77` special-cases an empty JSON body to `{}`, which reaches the `!name` 400 correctly. The GM-only crash face: a visitor is refused at `refuseUnlessGm` (which already used the safe `body?.name`) *before* the unguarded `body.name`, so only a localhost/GM no-body POST 500s.

### Files changed
- `server/routes/maps.js` — one-line guard at the create handler: `const body = req.body || {};` (mirrors the carve sibling `:1116`), with a comment naming the bug. The no-body case now falls through to the existing `!name` check → named **400** `Map name is required` + one `write_rejected` row (refusal-audit law preserved). For any present body, `req.body || {}` is byte-identical to `req.body`, so the success/`{}`/malformed shapes are unchanged.
- `server/routes/maps.create-no-body-500.test.js` — NEW regression test (3 cases). The no-body face is driven over a **raw `net.Socket`** (JSON content-type, no body, no `Content-Length`, half-close) because supertest and Node's `http.request` both force `Content-Length: 0`, which body-parser parses to `{}` and would MASK the crash (a false-negative test). Cases: (1) no-body localhost → 400 + one `server-validator` row, never 500/TypeError **[the lock]**; (2) no-body visitor → 403 + one `gm-guard` row (guard branch preserved); (3) `{}` body → 400 (adjacent face unchanged). Harness mirrors `maps.carve-create-write-rejected-audit.test.js` (mock-fs + `./log.js` mocked, audit appender asserted directly).

### Sweep (reported, not changed — minimal scope)
Swept every `req.body` head-access in `maps.js`. Confirmed faces: `:888` create (FIXED), `:1116` carve (`|| {}`, safe), whole-doc PUT `:1448-1500` (optional-chaining + `!body`/`incomingData?.` guards throughout, safe). **Two same-family unguarded destructures remain, left unchanged** (different lanes, no `write_rejected` audit law, outside this bug's confirmed face): `:1692` rename `const { newName } = req.body;` and `:1849` description `const { description } = req.body;` — both would 500 on a no-`Content-Length` no-body PUT. Flagged for the owner; not fixed here to keep the change minimal and scoped to the filed bug.

### Verification
- **Live repro re-run** (throwaway `PORT=8123 CAMPAIGN_LOCK=test-campaign node server.js`, fixed code): no-body POST → **HTTP 400** `{"error":"Map name is required"}` (was 500 raw TypeError) + one `write_rejected` row; `{}` → 400; `{type:"indoor"}` → 400; `{name:"Zz Live Check"}` → **201** `Map created successfully` (default-to-indoor unchanged) then DELETEd (maps dir restored to the 7 baseline files). Zero TypeError rows in the campaign log across the battery.
- **True-lock proof:** the new test was run against the fix temporarily reverted — case 1 FAILED `expected 500 to be 400` (the raw `TypeError: Cannot read properties of undefined (reading 'name')` reproduced), cases 2/3 passed; with the fix re-applied all 3 pass. The test genuinely locks the bug.
- `npx vitest run server/routes/maps.create-no-body-500.test.js` → 3 passed.
- `npx vitest run server/routes/maps` (full maps route suite) → **33 files / 439 tests passed**.
- `npm run lint` → zero warnings.
- Cleanup: throwaway map deleted, Admin `clear-log` + `clear-change-data` GET-verified (`[]` / 0 keys), throwaway server killed (port 8123 dark), no stray processes.
