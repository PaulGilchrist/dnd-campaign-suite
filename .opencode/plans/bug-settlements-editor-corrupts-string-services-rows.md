# Settlements editor corrupts string-shape `services` rows (AI-draft shape) — twin of the fixed notableNPCs bug

## Summary
The `services` field of a settlement carries the SAME two-shape split that `notableNPCs` had before `e4c166693` fixed it: the AI-authoring schema authors settlement draft rows with `services` as a **string list** (`server/services/ai/authoring/entitySchemas.js:112` — `services: STRING_LIST`), while the Settlements editor binds `{type, name, description}` object inputs (`src/components/settlements/Settlements.jsx` — `handleAddNPC`- twin `handleAddService` seeds `{ type: 'tavern', name: '', description: '' }` at ~line 690) and the generator produces objects (`settlementGenerator.js` `SERVICE_TYPES_BY_SIZE`). Editing a string-shape row spreads the string into char-indexed keys (`services[index] = { ...services[index], [field]: value }`, `Settlements.jsx:697`) — the exact corruption shape fixed for `notableNPCs`. Witnessed during the 2026-12-02 e2e-fix run of the notableNPCs twin: the repro row's `services:["blacksmith"]` rendered a **blank service row with a defaulted `inn` select** in the editor.

## Steps to reproduce
1. In `test-campaign`, seed a settlement draft row in the AI-schema shape:
   `PUT /api/campaigns/test-campaign/settlements/RunS%20StrSvc` with body
   `{"name":"RunS StrSvc","size":"village","description":"probe","services":["blacksmith","innkeep"],"notableNPCs":[],"rumors":[],"draft":true}` → 200.
2. GM tab (localhost, http://localhost:5173): sidebar **Settlements** → open the row in the editor (no Approve needed — any string row shows the face).
3. Census the Services section: rows render with empty name/description inputs and a defaulted type select — the stored strings are invisible.
4. Type into the first row's name input, press **Save**.
5. `GET /api/campaigns/test-campaign/settlements` → `services[0]` is a character-indexed corrupted object (`{"0":"b","1":"l",…,"name":"<typed>"}`) — original text destroyed.

## Expected behavior
One canonical shape per concept (no-legacy law): the editor shows the stored values for string-shape rows (or normalizes them at the service seam) and saving preserves/edits the text losslessly — never a character-indexed object. The AI-authoring schema should author the canonical shape.

## Actual behavior
Blank service rows (silent display loss, defaulted type select) and a persisted corrupted object on first edit+save.

## Likely location
- `src/services/campaign/settlementsService.js` — the `notableNPCs` normalization seam (`normalizeNotableNpc`/`normalizeSettlementRow`, lines 18–31) does NOT cover `services`; extend it the same way once the canonical mapping for strings is ruled.
- `src/components/settlements/Settlements.jsx:697` — `handleServiceChange` char-index spread (same defect the notableNPCs seam neutralized upstream).
- `server/services/ai/authoring/entitySchemas.js:112` — `services: STRING_LIST` (producer side of the split).
- Consumer evidence for the object shape: `src/services/campaign/seededCampaign.js:359` reads `settlement.services?.[0]?.name`.

## Suggested fix
Mirror the `e4c166693` notableNPCs program: canonical = object `{type, name, description}`; normalize legacy string rows at the `settlementsService` read/write seams; re-stamp the AI schema to an object item schema (the `SETTLEMENT_TIE` machinery added there is the template); re-stamp fixtures; regression tests in the `settlementsService.notableNpcShape.test.js` / `Settlements.stringNotableNpcRows.test.jsx` family.

**OWNER RULING NEEDED (why this was not folded into the notableNPCs fix):** a bare AI-authored string like `"blacksmith"` is ambiguous — does it mean a service **TYPE** (the `SERVICE_TYPES_BY_SIZE` prompt vocabulary, mapping to `{type:'blacksmith', name:'', description:''}`) or a business **NAME** (`{type: <default?>, name:'blacksmith', description:''}`)? The type-vs-name choice changes stored meaning, so the fixer deliberately did not guess.

## Severity
Data integrity risk (same class as the fixed notableNPCs twin): a normal GM edit silently corrupts stored campaign content and hides data in the UI.
