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
